"""Bind both native nine-part slices to their installed meshes, the checked instructions and evidence. — GPT-6.2 Astra"""
from hashlib import sha256
from pathlib import Path
from shutil import copyfile
import sys
from xml.etree import ElementTree as ET
from zipfile import ZipFile

import keyplate84 as source
from keyplate84 import kit
from keycheck84 import timing

REPORTS = (
    "OP1-hinge.gcode.native.json",
    "separation-and-machine.json",
    "bases.json",
    "layers.json",
    "key-support.json",
    "key-fit.json",
    "key-deposition.json",
    "six-layer-clip.json",
    "clip-floor.json",
)


def release(primary, reopened):
    out = source.EXPORTS
    out.mkdir(exist_ok=True)
    old = kit.read(kit.EXPORTS / "review.json")
    guide_dir = kit.HERE.parent / "exports"
    guide = kit.read(guide_dir / "assembly-guide.json")
    assert kit.digest(guide_dir / "assembly-guide.json") == old["assembly_guide_sha256"]
    frame = kit.read(primary / "layout.frame.json")
    layout = kit.digest(primary / "layout.3mf")
    assert layout == frame["layout_sha256"] == kit.digest(reopened / "layout.3mf")
    inventory = {}
    for n in source.NAMES:
        actor = old["inventory"][n]["viewer_actor"]
        ref = guide["modules"][actor[0]]["actors"][actor[1]]["file"]
        mesh = kit.digest(guide_dir / ref)
        assert (
            mesh
            == frame["parts"][n]["source_sha256"]
            == kit.digest(out / frame["parts"][n]["source"])
        )
        inventory[n] = dict(
            mesh=frame["parts"][n]["source"], mesh_sha256=mesh, guide_actor=actor
        )
    assert set(inventory) == set(frame["parts"])
    checks = {}
    hashes = {}
    for label, folder, prefix in (
        ("primary", primary, ""),
        ("reopened", reopened, "reopened-"),
    ):
        native = folder / kit.ARCHIVE
        actual = kit.digest(native)
        receipt = kit.read(folder / REPORTS[0])
        assert (
            receipt["archive_sha256"] == actual
            and receipt["return_code"] == 0
            and not receipt["plates"][0]["warning_message"]
        )
        assert receipt["slice_input_sha256"] == (
            layout if label == "primary" else checks["primary"]["archive_sha256"]
        )
        data = kit.read(folder / "key-fit.json")
        assert sum(map(len, data["parts"].values())) == 79 and all(
            not r["obstructed_poses"]
            for groups in data["parts"].values()
            for r in groups.values()
        )
        assert min(data["minimum_all_path_bed_edges_mm"]) > 2
        bases = kit.read(folder / "bases.json")
        assert bases["minimum_base_gap_mm"] >= 3
        sections = kit.read(folder / "key-support.json")
        assert len(sections["carrier_tab_sections_mm2"]) == 6
        comp = kit.read(folder / "key-deposition.json")["parts"]
        assert set(comp) == set(inventory)
        worst = {
            n: r["maximum_directed_sample_and_radius_delta_mm"] for n, r in comp.items()
        }
        # The changed clip-pad fill is qualified spatially below. Every other owner uses the donor limit. — GPT-6.2 Astra
        assert all(worst[n] <= 0.12 for n in inventory if n not in source.CLIPS), worst
        floor = kit.read(folder / "clip-floor.json")
        assert floor["donor_sha256"] == kit.digest(kit.EXPORTS / kit.ARCHIVE)
        for n in source.CLIPS:
            assert all(
                layer == 1 for layer, delta in comp[n]["differences"] if delta > 0.12
            )
            assert (
                max(r["maximum_delta_mm"] for r in floor["parts"][n].values())
                == worst[n]
            )
            assert all(
                r["maximum_delta_within_0_7_mm_of_body_bounds_mm"] <= 0.12
                and (
                    r["nearest_outlying_sample_to_body_bounds_mm"] is None
                    or r["nearest_outlying_sample_to_body_bounds_mm"] >= 3.0
                )
                for r in floor["parts"][n].values()
            )
        clip = kit.read(folder / "six-layer-clip.json")["parts"]
        for n in source.CLIPS:
            assert (
                clip[n]["rows"][0]["actual_body_mm2"] >= 17.75
                and abs(clip[n]["six_layer_cut"]["section_mm2"] - 0.55) < 0.025
            )
            assert all(
                max(q["feed_range_mm_s"]) <= 35.01
                for r in clip[n]["rows"]
                for q in r["features"].values()
            )
        with ZipFile(native) as z:
            plate = (
                ET.fromstring(z.read("Metadata/slice_info.config"))
                .find("plate")
                .findall("object")
            )
            assert {o.get("name") for o in plate} == set(inventory) and not any(
                o.get("skipped") == "true" for o in plate
            )
            gcode = sha256(z.read("Metadata/plate_1.gcode")).hexdigest()
        for name in REPORTS:
            assert kit.read(folder / name)["archive_sha256"] == actual
            copyfile(folder / name, out / (prefix + name))
            hashes[prefix + name] = kit.digest(out / (prefix + name))
        checks[label] = dict(
            owners=len(inventory),
            clearance_route_families=79,
            archive_sha256=actual,
            gcode_sha256=gcode,
            minimum_base_separation_mm=bases["minimum_base_gap_mm"],
            minimum_bed_edge_mm=min(data["minimum_all_path_bed_edges_mm"]),
            deposited_max_difference_by_owner_mm=worst,
            **timing(native)
        )
    for name in (
        kit.ARCHIVE,
        "layout.3mf",
        "layout.frame.json",
        source.ARCHIVE_NAME,
        "print-only.json",
    ):
        copyfile(primary / name, out / name)
    with ZipFile(out / source.ARCHIVE_NAME) as wrapper, ZipFile(
        out / kit.ARCHIVE
    ) as native:
        assert wrapper.testzip() is None and wrapper.read(
            "Metadata/plate_1.gcode"
        ) == native.read("Metadata/plate_1.gcode")
        (out / "tray.png").write_bytes(wrapper.read("Metadata/plate_1.png"))
    kit.write(
        out / "review.json",
        dict(
            assembly_revision="R84",
            physical_trial_status_at_qualification="prepared",
            physical_fit_verified=False,
            assembly_guide_sha256=old["assembly_guide_sha256"],
            inventory=inventory,
            native=checks,
            prior_failed_complete_file_sha256=old["print_only_sha256"],
            failed_plate_timing=timing(kit.EXPORTS / kit.ARCHIVE),
            editable_layout_sha256=layout,
            print_only_file=source.ARCHIVE_NAME,
            print_only_sha256=kit.digest(out / source.ARCHIVE_NAME),
            report_sha256=hashes,
            sources_sha256={
                p.name: kit.digest(p) for p in sorted(source.HERE.glob("*.py"))
            },
        ),
    )


if __name__ == "__main__":
    release(Path(sys.argv[1]), Path(sys.argv[2]))
