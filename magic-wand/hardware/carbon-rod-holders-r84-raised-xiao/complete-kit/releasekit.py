"""Bind the two native checks, current assembly sources and instructions-only delivery. — GPT-6.2 Astra"""
from pathlib import Path
from shutil import copyfile
import sys
from zipfile import ZipFile
from hashlib import sha256
from xml.etree import ElementTree as ET

import kit84 as kit

REPORTS = (
    "OP1-hinge.gcode.native.json",
    "bases.json",
    "layers.json",
    "separation-and-machine.json",
    "fit-kit.json",
    "joint-kit.json",
    "structural-sections.json",
    "donor-deposition.json",
)
ACTORS = {
    "Key_Carrier": ("pin_hinge", "carrier"),
    "Touch_Paddle": ("pin_hinge", "cap"),
    "OP1_Lid_Stop": ("pin_hinge", "lid"),
    "DFR_Clip_Left": ("pin_hinge", "clip_left"),
    "DFR_Clip_Right": ("pin_hinge", "clip_right"),
    "DFR_Post_Bar": ("pin_hinge", "post_bar"),
    "Hinge_Pin": ("pin_hinge", "hinge_pin"),
    "Pin_Clip": ("pin_hinge", "pin_clip"),
    "Pin_Clip_Spare": ("pin_hinge", "pin_clip"),
    "XIAO_Rod_Holder": ("xiao", "holder"),
    "XIAO_Near_Keeper": ("xiao", "keeper"),
    "Cable_Clip_12_Wire": ("cable", "clip"),
}


def release(primary, reopened):
    out = kit.EXPORTS
    out.mkdir(exist_ok=True)
    guide_dir = kit.HERE.parent / "exports"
    guide = kit.read(guide_dir / "assembly-guide.json")
    layout = kit.digest(primary / "layout.3mf")
    frame = kit.read(primary / "layout.frame.json")
    assert frame["layout_sha256"] == layout == kit.digest(reopened / "layout.3mf")
    inventory = {}
    for name, (module, actor) in ACTORS.items():
        binding = frame["parts"][name]
        mesh = kit.digest(out / binding["source"])
        guide_ref = guide["modules"][module]["actors"][actor]["file"]
        visible = kit.digest(guide_dir / guide_ref)
        if name == "Cable_Clip_12_Wire":
            clean = kit.read(
                kit.HARDWARE
                / "carbon-rod-holders-r51-guided-hinge/exports/reused-parts.json"
            )["parts"][name]
            assert (
                clean["volume_change_mm3"] == 0
                and visible == clean["clean_reference_sha256"]
                and mesh == clean["assembly_mesh_sha256"]
            )
        else:
            assert mesh == visible, (name, mesh, visible)
        assert mesh == binding["source_sha256"]
        inventory[name] = dict(
            installed_mesh=binding["source"],
            mesh_sha256=mesh,
            viewer_actor=[module, actor],
            viewer_mesh_sha256=visible,
            layout_donor=kit.PARTS[name][0],
        )
    assert set(inventory) == set(kit.PARTS)
    results = {}
    report_hashes = {}
    for label, folder, prefix in [
        ("primary", primary, ""),
        ("reopened", reopened, "reopened-"),
    ]:
        native = folder / kit.ARCHIVE
        actual = kit.digest(native)
        receipt = kit.read(folder / REPORTS[0])
        assert (
            receipt["return_code"] == 0 and not receipt["plates"][0]["warning_message"]
        )
        assert receipt["slice_input_sha256"] == (
            layout if not prefix else results["primary"]["archive_sha256"]
        )
        fits = kit.read(folder / "fit-kit.json")["parts"]
        assert sum(map(len, fits.values())) == 147 and all(
            not row["obstructed_poses"]
            for part in fits.values()
            for row in part.values()
        )
        diffs = kit.read(folder / "donor-deposition.json")["parts"]
        assert set(diffs) == set(inventory) | {"keeper_brim"}
        non_xiao = max(
            row["maximum_directed_sample_and_radius_delta_mm"]
            for n, row in diffs.items()
            if n != "XIAO_Rod_Holder"
        )
        assert non_xiao <= 0.12
        holder = diffs["XIAO_Rod_Holder"]["maximum_directed_sample_and_radius_delta_mm"]
        if prefix:
            same_roundtrip = kit.read(folder / "wide-holder-roundtrip.json")
            assert same_roundtrip["archive_sha256"] == actual
            holder = same_roundtrip["comparison"][
                "maximum_directed_sample_and_radius_delta_mm"
            ]
            copyfile(
                folder / "wide-holder-roundtrip.json",
                out / "reopened-wide-holder-roundtrip.json",
            )
            report_hashes["reopened-wide-holder-roundtrip.json"] = kit.digest(
                out / "reopened-wide-holder-roundtrip.json"
            )
        assert holder <= 0.001
        joints = kit.read(folder / "joint-kit.json")
        assert (
            len(joints["carrier_release_station_mm2"]) == 6
            and len(joints["newly_reviewed_spans"]) == 0
        )
        bases = kit.read(folder / "bases.json")
        assert (
            bases["minimum_base_gap_mm"] >= 3
            and min(joints["all_paths_bed_edge_mm"]) > 2
        )
        geometry = kit.read(folder / "structural-sections.json")
        assert all(
            geometry["faces"]["front_" + s]["deposited_mm2"] > 1.70
            for s in ("left", "right")
        )
        with ZipFile(native) as source:
            instructions = source.read("Metadata/plate_1.gcode")
            owners = (
                ET.fromstring(source.read("Metadata/slice_info.config"))
                .find("plate")
                .findall("object")
            )
            assert {o.get("name") for o in owners} == set(inventory) and not any(
                o.get("skipped") == "true" for o in owners
            )
        for file in REPORTS:
            report = kit.read(folder / file)
            assert report["archive_sha256"] == actual
            copyfile(folder / file, out / (prefix + file))
            report_hashes[prefix + file] = kit.digest(out / (prefix + file))
        results[label] = dict(
            archive_sha256=actual,
            gcode_sha256=sha256(instructions).hexdigest(),
            route_groups=sum(map(len, fits.values())),
            minimum_base_gap_mm=bases["minimum_base_gap_mm"],
            minimum_bed_edge_mm=min(joints["all_paths_bed_edge_mm"]),
            largest_other_donor_sample_delta_mm=non_xiao,
            wide_holder_matched_donor_sample_delta_mm=holder,
        )
    for file in (
        "layout.3mf",
        "layout.frame.json",
        kit.ARCHIVE,
        kit.PRINT,
        "print-only.json",
    ):
        copyfile(primary / file, out / file)
    with ZipFile(out / kit.PRINT) as wrapper, ZipFile(out / kit.ARCHIVE) as native:
        assert wrapper.testzip() is None and wrapper.read(
            "Metadata/plate_1.gcode"
        ) == native.read("Metadata/plate_1.gcode")
        (out / "tray.png").write_bytes(wrapper.read("Metadata/plate_1.png"))
    review = dict(
        assembly_revision="R84",
        physical_print_status_at_qualification="prepared",
        physical_fit_verified=False,
        assembly_guide_sha256=kit.digest(guide_dir / "assembly-guide.json"),
        inventory=inventory,
        native=results,
        editable_layout_sha256=layout,
        print_only_file=kit.PRINT,
        print_only_sha256=kit.digest(out / kit.PRINT),
        report_sha256=report_hashes,
        sources_sha256={p.name: kit.digest(p) for p in sorted(kit.HERE.glob("*.py"))},
    )
    kit.write(out / "review.json", review)
    print(review["print_only_sha256"], len(inventory), flush=True)


if __name__ == "__main__":
    release(Path(sys.argv[1]), Path(sys.argv[2]))
