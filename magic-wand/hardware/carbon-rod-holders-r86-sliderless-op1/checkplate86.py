"""Check the native carrier, removable base, tower, process and established fit routes."""
from pathlib import Path
import sys
import numpy as np
from build53 import board_matrix

from plate86 import CARRIER, NAMES, REFERENCE, OUT, SOURCE, v
from plate81 import verify_bases
from sections81 import line_section
from openings53 import paths
from zipfile import ZipFile
import json
from process83 import extract
import review78

sys.path.insert(
    0, str(REFERENCE.parents[1] / "carbon-rod-holders-r84-raised-xiao/complete-kit")
)
from fitkit import route_groups


def contact_layers(archive, pose):
    # Studio suppresses owner labels on a single-object plate. Keep every
    # carrier bead including its pad, excluding only the separate tower/skirt.
    with ZipFile(archive) as source:
        settings = json.loads(source.read("Metadata/project_settings.config"))
        program = source.read("Metadata/plate_1.gcode").decode()
    first = "; CHANGE_LAYER".join(program.split("; CHANGE_LAYER", 26)[:26])
    pts, names, _ = paths.extrusion_points(first, 0.05)
    pts = pts[
        ~np.isin(
            pts[:, 5],
            [i for i, name in enumerate(names) if name in ("Prime tower", "Skirt")],
        )
    ]
    pts[:, :2] += np.fromstring(settings["extruder_offset"][0], sep="x") - pose[:2, 3]
    levels = np.rint(pts[:, 7] * 5).astype(int)
    return [pts[levels == k] for k in range(1, 26)]


def spring_sections(points, labels, pose):
    """Measure deposited web, root and hook sections and test their two open release slots."""
    design = v.read(OUT / "design86.json")
    assert design["carrier_sha256"] == v.digest(OUT / SOURCE)
    board = np.eye(4)
    board[:3] = board_matrix()
    transform = pose @ board
    result = {}
    empty = {}
    from build53 import box, to_world

    for arm in design["arms"]:
        sign, tip, root = arm["side"], arm["tip_v"], arm["root_v"]
        name = "left" if sign < 0 else "right"

        def space(u0, u1, v0, v1, z0, z1):
            return to_world(box(*sorted((u0 * sign, u1 * sign)), v0, v1, z0, z1))

        # These inset gauges preserve a free path along the flexing portion
        # and across the travel needed to clear the purchased PCB edge.
        empty[name + "_floor_gap"] = [
            space(5.50, 6.50, tip + 0.15, root - 0.3, 8.13, 8.65)
        ]
        empty[name + "_outward_travel"] = [
            space(6.87, 7.62, tip + 0.1, root - 2.3, 8.84, 11.05)
        ]
        target = space(4, 8, tip - 0.7, root + 1.8, 8.4, 13.3).transform(pose[:3])
        low, high = np.asarray(target.bounding_box()).reshape(2, 3)
        local = points[
            np.all((points[:, :3] >= low - 1) & (points[:, :3] <= high + 1), axis=1)
        ]
        centres = local[:, :3].astype(float)
        centres[:, 2] -= local[:, 4] / 2

        def section(station, u0, u1, z0, z1):
            uu, zz = np.meshgrid(
                np.arange(u0 + 0.05, u1, 0.1), np.arange(z0 + 0.05, z1, 0.1)
            )
            uvz = np.column_stack(
                (sign * uu.ravel(), np.full(uu.size, station), zz.ravel())
            )
            xyz = uvz @ transform[:3, :3].T + transform[:3, 3]
            near = np.all(
                (centres >= xyz.min(0) - 0.7) & (centres <= xyz.max(0) + 0.7), axis=1
            )
            neighbours = centres[near]
            widths = (local[near, 3] / 2) ** 2
            heights = local[near, 4] / 2
            occupied = 0
            for batch in np.array_split(xyz, max(1, len(xyz) // 32)):
                delta = batch[:, None, :] - neighbours
                inside = (np.sum(delta[:, :, :2] ** 2, axis=2) <= widths) & (
                    np.abs(delta[:, :, 2]) <= heights
                )
                occupied += int(np.count_nonzero(inside.any(axis=1)))
            return round(occupied * 0.01, 3)

        web = [
            section(s, 5.34, 6.72, 8.75, 11.14)
            for s in np.arange(tip + 0.25, root + 1.01, 0.25)
        ]
        lip = [
            section(s, 4.25, 5, 11.05, 12.9)
            for s in np.arange(tip + 0.3, tip + arm["head_length"] - 0.2, 0.2)
        ]
        result[name] = dict(
            min_web_mm2=min(web),
            min_root_mm2=min(web[-4:]),
            min_overhanging_catch_mm2=min(lip),
            sample_pitch_mm=0.10,
        )
        assert min(web) > 2.1 and min(lip) > 0.25, result
    clearance = v.check_routes(empty, pose, points, labels)
    assert all(
        r["nearby_samples"] and not r["obstructed_poses"] for r in clearance.values()
    ), clearance
    return dict(sections=result, release_gaps=clearance)


def inspect(folder):
    archive = folder / v.ARCHIVE
    frames = v.read(folder / "layout.frame.json")
    assert frames["layout_sha256"] == v.digest(folder / "layout.3mf")
    assert set(frames["parts"]) == NAMES
    frame = frames["parts"][CARRIER]
    assert frame["source_sha256"] == v.digest(OUT / SOURCE)
    receipt = v.read(folder / "OP1-hinge.gcode.native.json")
    assert receipt["return_code"] == 0 and receipt["archive_sha256"] == v.digest(
        archive
    )
    assert all(not plate["warning_message"] for plate in receipt["plates"])
    assert "got warnings:" not in (folder / "native/slice.log").read_text()
    v.audit(
        archive, folder / "layout.3mf", folder / "separation-and-machine.json", NAMES
    )
    bases = v.bases(archive)
    reference_base = v.read(REFERENCE / "bases.json")["parts"][CARRIER]
    verify_bases(
        bases,
        minimum_base_mm2={CARRIER: 0.96 * reference_base["first_layer_total_mm2"]},
    )
    layers = v.inspect(archive)
    assert set(layers["parts"]) == NAMES and not layers["native_support_moves"]
    v.write(folder / "layers.json", layers)
    spans = review78.inspect(folder, baseline=REFERENCE)
    ref81 = REFERENCE.parents[1] / "carbon-rod-holders-r81-breakaway-base/exports"
    pose = np.array(frame["assembly_to_machine"])
    assert np.allclose(
        pose,
        v.read(ref81 / "layout.frame.json")["parts"][CARRIER]["assembly_to_machine"],
        atol=0.001,
    )
    cloud = contact_layers(archive, pose)
    ties = {}
    for station in v.read(ref81 / "release-contacts.json")["stations"]:
        ref = station["r81"]
        cut = line_section(cloud, ref["start_xy_mm"], ref["end_xy_mm"])
        assert abs(cut["area_mm2"] - ref["area_mm2"]) < 0.09
        assert cut["occupied_layers"] == ref["occupied_layers"]
        ties[station["station"]] = cut
    process = extract(archive)
    assert process["global_options"] == extract(REFERENCE / v.ARCHIVE)["global_options"]
    assert process["first_layer_targets_c"] == {"nozzle": 245.0, "bed": 60.0}
    assert process["ending_targets_c"] == {"nozzle": 0.0, "bed": 0.0}
    spaces, _ = route_groups()
    # The retired slider has no loading route in this assembly. The PCB edges
    # intentionally displace the two new spring heads during their descent.
    # Keep the rest of the entire board route and independent rigid seated fit.
    import design86 as design

    spaces.pop("lid_from_front")
    spaces.pop("actual_retainer_insertion_and_removal")
    springs = design.b.union(
        design.arm(sign, station) for sign, station in design.SIDES
    )
    board_paths = spaces.pop("op1_board_lowered_onto_seat")
    spaces["op1_board_drop_except_compliant_catches"] = [
        shape - springs for shape in board_paths
    ]
    rod = v.rod_bore(archive, pose)
    assert rod["min_radius_mm"] >= 3.75, rod
    points, labels = v.read_native(archive)
    fit = v.check_routes(spaces, pose, points, labels)
    assert all(not item["obstructed_poses"] for item in fit.values()), {
        key: item for key, item in fit.items() if item["obstructed_poses"]
    }
    v.write(
        folder / "plate-structure.json",
        dict(
            archive_sha256=v.digest(archive),
            carrier_sha256=frame["source_sha256"],
            bases=bases,
            rod_passage=rod,
            release_contacts=ties,
            changed_spans=spans,
            print_process=process,
            clearance_routes=fit,
            springs=spring_sections(points, labels, pose),
        ),
    )


if __name__ == "__main__":
    inspect(Path(sys.argv[1]))
