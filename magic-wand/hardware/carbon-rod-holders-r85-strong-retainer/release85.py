"""Release the two hash-matched Bambu outputs only after both native slices pass."""
from hashlib import sha256
from shutil import copyfile
from pathlib import Path
from zipfile import ZipFile
import sys

from plate85 import HERE, OUT, PADDLE, LID, CARRIER, NAMES, TRIAL, HARDWARE

sys.path.insert(0, str(HARDWARE / "carbon-rod-holders-r84-raised-xiao/complete-kit"))
from depositkit import native as deposited_samples, deposited
from audit82 import v
import release61

REPORTS = (
    "OP1-hinge.gcode.native.json",
    "separation-and-machine.json",
    "bases.json",
    "layers.json",
    "print-process.json",
    "retainer-sections.json",
    "mechanism-fit.json",
    "rail-noses.json",
)


def release(primary, reopened):
    guide = v.read(OUT / "assembly-guide.json")
    frame = v.read(primary / "layout.frame.json")
    layout = v.digest(primary / "layout.3mf")
    assert layout == frame["layout_sha256"] == v.digest(reopened / "layout.3mf")
    assert set(frame["parts"]) == set(guide["print_components"]["keys"]) == NAMES
    inventory = {}
    for name, actor in ((PADDLE, "cap"), (LID, "lid"), (CARRIER, "carrier")):
        row = frame["parts"][name]
        guide_file = guide["modules"]["pin_hinge"]["actors"][actor]["file"]
        assert (
            v.digest(OUT / guide_file)
            == v.digest(OUT / row["source"])
            == row["source_sha256"]
        )
        inventory[name] = dict(
            mesh=row["source"], mesh_sha256=row["source_sha256"], actor=actor
        )
    dual_source = v.read(OUT / "retainer85.json")
    assert dual_source["passes"] and dual_source["written"] == {
        p.name: v.digest(p)
        for p in (OUT / (LID + "-assembly.stl"), OUT / (CARRIER + "-assembly.stl"))
    }
    reports = {
        n: v.digest(OUT / n)
        for n in ("retainer85.json", "key-access.json", "seated-fit.json")
    }
    for source in ("key-access.json", "seated-fit.json"):
        assert v.read(OUT / source)["assembly_guide_sha256"] == v.digest(
            OUT / "assembly-guide.json"
        )
    results = {}
    for folder, label, prefix in [
        (primary, "primary", ""),
        (reopened, "reopened", "reopened-"),
    ]:
        arc = folder / v.ARCHIVE
        checksum = v.digest(arc)
        receipt = v.read(folder / REPORTS[0])
        assert receipt["return_code"] == 0 and not any(
            q["warning_message"] for q in receipt["plates"]
        )
        assert receipt["slice_input_sha256"] == (
            layout if not prefix else results["primary"]["archive_sha256"]
        )
        for filename in REPORTS:
            report = v.read(folder / filename)
            assert report["archive_sha256"] == checksum, filename
            copyfile(folder / filename, OUT / (prefix + filename))
            reports[prefix + filename] = v.digest(OUT / (prefix + filename))
        assert v.read(folder / "retainer-sections.json")["checks_passed"]
        nose = v.read(folder / "rail-noses.json")
        assert all(
            row["outer_bound"]["gap_mm"] > 0 and row["outer_bound"]["overlap_mm3"] == 0
            for row in nose["poses"].values()
        )
        mechanism = v.read(folder / "mechanism-fit.json")
        assert mechanism["checks_passed"]
        assert mechanism["assembly_guide_sha256"] == v.digest(
            OUT / "assembly-guide.json"
        )
        assert all(
            not r["obstructed_poses"]
            for group in mechanism["printed_parts"].values()
            for r in group.values()
        )
        with ZipFile(arc) as z:
            code = z.read("Metadata/plate_1.gcode")
        results[label] = dict(
            archive_sha256=checksum, gcode_sha256=sha256(code).hexdigest()
        )

    # Native Bambu runs may differ in progress commands or infill order. Both
    # above have passed every fit check. Compare actual deposited per-owner
    # sections, radii and layer heights with the existing R84 checker.
    zero = {n: (0.0, 0.0) for n in NAMES}
    first = deposited_samples(primary, NAMES, zero)
    second = deposited_samples(reopened, NAMES, zero)
    delta = {n: deposited(first[n], second[n]) for n in sorted(NAMES)}
    v.write(
        OUT / "reopen-deposition.json",
        dict(
            archives=[results[n]["archive_sha256"] for n in ("primary", "reopened")],
            parts=delta,
        ),
    )
    reports["reopen-deposition.json"] = v.digest(OUT / "reopen-deposition.json")
    for name in ("layout.3mf", "layout.frame.json", v.ARCHIVE):
        copyfile(primary / name, OUT / name)
    if not (primary / TRIAL).exists():
        release61.package(primary / v.ARCHIVE, primary / TRIAL, NAMES)
    prepared = v.read(primary / "print-only.json")
    assert prepared["source_sha256"] == results["primary"]["archive_sha256"]
    assert prepared["sha256"] == v.digest(primary / TRIAL)
    for name in (TRIAL, "print-only.json"):
        copyfile(primary / name, OUT / name)
    with ZipFile(OUT / TRIAL) as wrapper, ZipFile(OUT / v.ARCHIVE) as native:
        assert wrapper.testzip() is None and wrapper.read(
            "Metadata/plate_1.gcode"
        ) == native.read("Metadata/plate_1.gcode")
        (OUT / "tray.png").write_bytes(wrapper.read("Metadata/plate_1.png"))
    v.write(
        OUT / "review.json",
        dict(
            revision="R85",
            inventory=inventory,
            print_trial_qualified=True,
            editable_layout_sha256=layout,
            assembly_guide_sha256=v.digest(OUT / "assembly-guide.json"),
            source_sha256={p.name: v.digest(p) for p in sorted(HERE.glob("*.py"))},
            reports_sha256=reports,
            slices=results,
            print_only=TRIAL,
            print_only_sha256=v.digest(OUT / TRIAL),
            physical_fit_verified=False,
        ),
    )


if __name__ == "__main__":
    if sys.argv[1] == "wrap":
        folder = Path(sys.argv[2])
        release61.package(folder / v.ARCHIVE, folder / TRIAL, NAMES)
    else:
        release(*map(Path, sys.argv[1:]))
