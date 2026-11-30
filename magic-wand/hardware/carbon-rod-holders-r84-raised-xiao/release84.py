"""Publish the frozen single-holder instructions after both native slices and the fit checks pass. — GPT-6.2 Astra"""
from hashlib import sha256
from pathlib import Path
from shutil import copyfile
from zipfile import ZipFile
import sys

from design84 import HERE, OUT, HOLDER, R83_KEEPER, R83_KEEPER_SHA
from plate84 import read, write, digest
from sections84 import verify
from audit82 import v

PRINT = "R84-Raised-XIAO-Holder-A1-mini-PETG-print-only.3mf"
REPORTS = (
    "OP1-hinge.gcode.native.json",
    "separation-and-machine.json",
    "bases.json",
    "layers.json",
    "bed-and-ties.json",
    "working-routes.json",
    "structural-sections.json",
)


def publish(primary, reopened, measurements):
    layout = digest(primary / "layout.3mf")
    assert digest(R83_KEEPER) == R83_KEEPER_SHA
    assert digest(primary / "layout.frame.json") == digest(reopened / "layout.frame.json")
    frame = read(primary / "layout.frame.json")
    assert set(frame["parts"]) == {HOLDER} and frame["layout_sha256"] == layout
    holder = frame["parts"][HOLDER]
    assert holder["source_sha256"] == digest(OUT / holder["source"])
    service = read(measurements / "service.json")
    usb = read(measurements / "usb.json")
    assert service["passes"] and not service["conflicts"] and service["jacket_join_min_mm3"] > 0
    assert service["poses"] == 213 and min(row[0] for row in service["keeper_slide"].values()) > 0.70
    assert usb["plug_max_hit"] == 0 and usb["valid"] == 1202 and usb["plug_sweep_gap"] > 0.049
    assert len(usb["source_solids"]) == 24 and all(
        row[2] < 0.00001 for row in usb["source_solids"].values()
    )
    paths = [OUT / "assembly-guide.json", OUT / "raised84.json"]
    checks = {}
    for name, folder, prefix in [("primary", primary, ""), ("reopened", reopened, "reopened-")]:
        archive = folder / v.ARCHIVE
        native = digest(archive)
        receipt = read(folder / REPORTS[0])
        assert receipt["archive_sha256"] == native and receipt["return_code"] == 0
        assert len(receipt["plates"]) == 1 and not receipt["plates"][0]["warning_message"]
        assert receipt["slice_input_sha256"] == (
            layout if name == "primary" else checks["primary"]["archive_sha256"]
        )
        assert receipt["reopened_sliced_archive"] == (name == "reopened")
        for f in REPORTS:
            report = read(folder / f)
            assert report["archive_sha256"] == native
            if f == "layers.json":
                assert not report["parts"][HOLDER]["completely_unsupported_starts"]
            if f == "structural-sections.json":
                verify(report)
                for row in report["stop_roads"].values():
                    assert all(s["both_ends"] and s["length_mm"] < 1.50 for s in row["first_face_spans"])
            if f == "working-routes.json":
                rows = report["parts"][HOLDER]
                assert len(rows) == 51 and all(not row["obstructed_poses"] for row in rows.values())
                for k in (
                    "intact_10_by_3_jacket",
                    "USB_source_shell_guided_entry",
                    "carbon_rod_8mm",
                    "keeper_slide_and_release",
                    "USB_source_shell_all_play",
                ):
                    assert rows[k]["checked_in_combined_route"] > 100
            if f == "bed-and-ties.json":
                assert (
                    min(report["inset_from_all_bed_edges_mm"]) > 2.4
                    and len(report["ties"]["layers"][0]["crossings"]) == 6
                )
            dest = OUT / (prefix + f)
            copyfile(folder / f, dest)
            paths.append(dest)
        with ZipFile(archive) as z:
            gcode = sha256(z.read("Metadata/plate_1.gcode")).hexdigest()
        checks[name] = dict(archive_sha256=native, gcode_sha256=gcode)
    for f in ("layout.3mf", "layout.frame.json", v.ARCHIVE):
        copyfile(primary / f, OUT / f)
    for f in ("usb.json", "yaw-legal.json", "service.json"):
        dest = OUT / f
        copyfile(measurements / f, dest)
        paths.append(dest)
    preview = primary / "preview"
    receipt = read(preview / "print-only.json")
    assert receipt["source_sha256"] == checks["primary"]["archive_sha256"]
    assert receipt["sha256"] == digest(preview / PRINT) and receipt["parts"] == [HOLDER]
    assert receipt["gcode_sha256"] == checks["primary"]["gcode_sha256"]
    with ZipFile(preview / PRINT) as wrapper, ZipFile(primary / v.ARCHIVE) as native:
        assert wrapper.testzip() is None
        assert wrapper.read("Metadata/plate_1.gcode") == native.read("Metadata/plate_1.gcode")
        (OUT / "tray.png").write_bytes(native.read("Metadata/top_1.png"))
    copyfile(preview / PRINT, OUT / PRINT)
    guide = OUT / "assembly-guide.json"
    guide_sources = read(guide)["sources"]
    assert guide_sources["design_sha256"] == digest(HERE / "design84.py")
    assert guide_sources["generator_sha256"] == digest(HERE / "guide84.py")
    assert guide_sources["service_sha256"] == digest(HERE / "service84.py")
    assert all(digest(OUT / path) == expected for path, expected in guide_sources["meshes_sha256"].items())
    review = OUT / "review.json"
    write(
        review,
        dict(
            revision="R84",
            physical_fit_verified=False,
            print_trial_qualified=True,
            inventory=[HOLDER],
            assembly_guide_sha256=digest(guide),
            layout_sha256=layout,
            source_sha256=holder["source_sha256"],
            unchanged_keeper_sha256=R83_KEEPER_SHA,
            slices=checks,
            check_sources_sha256={p.name: digest(p) for p in sorted(HERE.glob("*.py"))},
        ),
    )
    paths.append(review)
    receipt["reviewed_reports_sha256"] = {p.name: digest(p) for p in paths}
    write(OUT / "print-only.json", receipt)


if __name__ == "__main__":
    publish(*map(Path, sys.argv[1:]))
