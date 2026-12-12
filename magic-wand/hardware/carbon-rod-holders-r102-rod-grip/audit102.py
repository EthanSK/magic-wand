"""Measure the native rod openings relative to the actual rod axis, using every extrusion type."""
import json
import sys
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZipFile
from hashlib import sha256
import numpy as np

H = Path(__file__).resolve().parents[1]
sys.path.extend(str(d) for d in sorted(H.glob("carbon-rod-holders-r*")))
from tower_check52 import q, measure


def rod(archive, frame):
    with ZipFile(archive) as z:
        program = z.read("Metadata/plate_1.gcode")
        config = json.loads(z.read("Metadata/project_settings.config"))
        plate = ET.fromstring(z.read("Metadata/slice_info.config")).find("plate")
    (name,) = frame["parts"]
    (obj,) = plate.findall("object")
    (filament,) = plate.findall("filament")
    assert obj.get("name") == name and obj.get("skipped") == "false"
    assert filament.get("type") == "PETG" and config["printer_model"] == "Bambu Lab A1 mini"
    assert config["curr_bed_type"] == "Textured PEI Plate" and config["nozzle_diameter"] == ["0.4"]
    assert float(config["layer_height"]) == 0.2
    axis = np.asarray(frame["parts"][name]["assembly_to_machine"])
    assert np.allclose(axis[:3, :3], [[1, 0, 0], [0, 0, 1], [0, -1, 0]])
    points, names, counts = q.extrusion_points(program.decode(), 0.09)
    xy = points[:, :2] + np.fromstring(config["extruder_offset"][0], sep="x") - axis[:2, 3]
    axis_dist = np.hypot(*xy.T)
    inner = axis_dist - points[:, 3] / 2
    layers = np.rint(points[:, 7] * 5).astype(int)
    y = axis[2, 3] - (points[:, 7] - points[:, 4] / 2)
    # Resolve where the flexible arc grips. Measure radially at 1-degree increments.
    # A movable wall counts as plastic, including intentional squeeze on the rod.
    field = np.full((int(layers.max()) + 1, 360), 99.0)
    theta = np.rint(np.degrees(np.arctan2(xy[:, 1], xy[:, 0]))).astype(int) % 360
    near = inner < 4.55
    np.minimum.at(field, (layers[near], theta[near]), inner[near])
    auxiliary = np.isin(
        points[:, 5],
        [
            i
            for i, s in enumerate(names)
            if s.startswith(("Support", "Skirt", "Brim", "Prime tower", "Raft"))
        ],
    )
    assert len(points) > 1000 and near.sum() > 1000 and auxiliary.any()
    # A first-layer brim crosses the extended rod axis at the attachment foot on
    # the key carrier. Keep its obstruction in the report until physically removed.
    brim = (points[:, 5] == names.index("Brim")) if "Brim" in names else np.zeros(len(inner), bool)
    support = np.isin(points[:, 5], [i for i, k in enumerate(names) if k.startswith("Support")])
    assert not np.any(auxiliary & ~brim & (inner < 4))
    crossing = brim & (inner < 4)
    if name == "Key_Carrier":
        assert crossing.any() and set(layers[crossing]) == {1} and y[crossing].min() > 46
    else:
        assert not crossing.any()
    assert not np.any((inner < 3.8) & ~brim)

    def band(lo, hi):
        use = (y >= lo) & (y <= hi) & (inner < 4.08)
        samples = inner[use]
        if not len(samples):
            return None
        contact = field[np.unique(layers[use])]
        return dict(
            centre_y_mm=[lo, hi],
            layers=len(contact),
            inner_radius_min_mm=round(float(samples.min()), 4),
            median_contact_radius_mm=round(float(np.median(contact[contact < 4.08])), 4),
            contact_degrees_per_layer=round(float((contact < 4).sum() / len(contact)), 2),
        )

    zones = (
        [(-4.65, -2.96), (20.2, 23)] if name.startswith("XIAO") else [(9.4, 12.2), (12.7, 20.7), (29.4, 32)]
    )
    result = dict(
        gcode_sha256=sha256(program).hexdigest(),
        layers=int(layers.max()),
        PETG_g=filament.get("used_g"),
        classes=names,
        min_auxiliary_radius_mm=round(float(inner[auxiliary].min()), 4),
        brim_inside_rod_layers=np.unique(layers[crossing]).tolist(),
        support_clearance_mm=round(float(inner[support].min() - 4.0), 4) if support.any() else None,
        min_after_brim_removal_mm=round(float(inner[~brim].min()), 4),
        bands=[band(*z) for z in zones],
        raw_samples=len(points),
        nearby_samples=int(near.sum()),
        arc_moves=counts["arc_extruding_moves"],
    )
    return result, field


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit("Pass the build folder for each plate to check.")
    for path in sys.argv[1:]:
        folder = Path(path)
        key = folder.name
        frame = json.loads((folder / "layout.frame.json").read_text())
        # The previous plate uses the same build transform. Compare the same
        # axial bands in the actual G-code, including all arc segments.
        xiao = "XIAO_Rod_Holder" in frame["parts"]
        prior = (
            "*-r99-*/exports/plate/compact-tower" if xiao else "*-r100-*/exports/print-carrier-stabilized"
        )
        (original,) = H.glob(prior + "/*print-only.3mf")
        reference, _ = rod(original, frame)
        expected = [0.04, 0.04] if xiao else [0.02, 0.0, 0.0]
        for where in (folder, folder / "reopened"):
            plate = where / "OP1-hinge.gcode.3mf"
            result, field = rod(plate, frame)
            result["tower"] = measure(plate)
            assert result["tower"]["minimum_other_part_gap_first_two_layers_mm"] > 3
            assert result["layers"] == reference["layers"]
            result["baseline_gcode_sha256"] = reference["gcode_sha256"]
            for old, new, change in zip(reference["bands"], result["bands"], expected, strict=True):
                assert old["centre_y_mm"] == new["centre_y_mm"] and old["layers"] == new["layers"]
                new["previous_radius_mm"] = old["median_contact_radius_mm"]
                delta = old["median_contact_radius_mm"] - new["median_contact_radius_mm"]
                new["radial_step_in_mm"] = round(delta, 4)
                # Allow for seam placement, mesh rounding and resampling in the slicer.
                assert abs(delta - change) < 0.005, new
                assert abs(new["contact_degrees_per_layer"] - old["contact_degrees_per_layer"]) < 5
            print(
                key,
                where.name,
                result["min_after_brim_removal_mm"],
                result["support_clearance_mm"],
                [x["median_contact_radius_mm"] for x in result["bands"]],
                flush=True,
            )
            (where / "rod.json").write_text(json.dumps(result, indent=2))
            np.savez_compressed(where / "field.npz", field=field)
