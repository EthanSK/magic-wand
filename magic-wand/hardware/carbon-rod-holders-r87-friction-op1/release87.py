"""Package two checked native slices of the same one-part layout."""
from hashlib import sha256
from pathlib import Path
from shutil import copyfile
import sys
from zipfile import ZipFile

from plate87 import OUT, SOURCE, CARRIER, NAMES, REFERENCE, TRIAL, v

sys.path.insert(
    0, str(REFERENCE.parents[1] / "carbon-rod-holders-r84-raised-xiao/complete-kit")
)
from depositkit import native, deposited
import release61


def release(primary, reopened):
    mesh_hash = v.digest(OUT / SOURCE)
    layout_hash = v.digest(primary / "layout.3mf")
    assert layout_hash == v.digest(reopened / "layout.3mf")
    guide = v.read(OUT / "assembly-guide.json")
    assert set(guide["print_components"]["keys"]) == NAMES
    assert (
        v.digest(OUT / guide["modules"]["pin_hinge"]["actors"]["carrier"]["file"])
        == mesh_hash
    )
    assert guide["sources"]["meshes_sha256"][SOURCE.as_posix()] == mesh_hash
    hashes = {"assembly-guide.json": v.digest(OUT / "assembly-guide.json")}
    for name in ("design87.json", "motion87.json"):
        assert v.read(OUT / name)["carrier_sha256"] == mesh_hash
        hashes[name] = v.digest(OUT / name)
    reference = v.read(OUT / "reference87.json")
    for name, expected_hash in reference["meshes"].items():
        assert v.digest(OUT / name) == expected_hash
    hashes["reference87.json"] = v.digest(OUT / "reference87.json")
    expected_input = layout_hash
    for folder, prefix in [(primary, ""), (reopened, "reopened-")]:
        archive = folder / v.ARCHIVE
        archive_hash = v.digest(archive)
        structure = v.read(folder / "plate-structure.json")
        assert (
            structure["archive_sha256"] == archive_hash
            and structure["carrier_sha256"] == mesh_hash
        )
        receipt_name = "OP1-hinge.gcode.native.json"
        receipt = v.read(folder / receipt_name)
        assert receipt["archive_sha256"] == archive_hash
        assert receipt["slice_input_sha256"] == expected_input
        assert receipt["reopened_sliced_archive"] == bool(prefix)
        expected_input = archive_hash
        for name in (
            receipt_name,
            "plate-structure.json",
            "separation-and-machine.json",
            "layers.json",
        ):
            copyfile(folder / name, OUT / (prefix + name))
            hashes[prefix + name] = v.digest(OUT / (prefix + name))
    delta = {CARRIER: (0.0, 0.0)}
    comparison = deposited(
        native(primary, NAMES, delta)[CARRIER], native(reopened, NAMES, delta)[CARRIER]
    )
    release61.package(primary / v.ARCHIVE, primary / TRIAL, NAMES)
    for name in (
        "layout.3mf",
        "layout.frame.json",
        v.ARCHIVE,
        TRIAL,
        "print-only.json",
    ):
        copyfile(primary / name, OUT / name)
    with ZipFile(OUT / TRIAL) as package, ZipFile(primary / v.ARCHIVE) as original:
        code = package.read("Metadata/plate_1.gcode")
        assert package.testzip() is None and code == original.read(
            "Metadata/plate_1.gcode"
        )
        (OUT / "tray.png").write_bytes(package.read("Metadata/plate_1.png"))
    v.write(
        OUT / "plate-review.json",
        dict(
            revision="R87",
            printed_parts=sorted(NAMES),
            carrier_sha256=mesh_hash,
            layout_sha256=layout_hash,
            native_sha256=v.digest(primary / v.ARCHIVE),
            reopened_sha256=v.digest(reopened / v.ARCHIVE),
            deposition_comparison=comparison,
            reports_sha256=hashes,
            print_only=TRIAL,
            print_only_sha256=v.digest(OUT / TRIAL),
            gcode_sha256=sha256(code).hexdigest(),
            physical_fit_verified=False,
        ),
    )


if __name__ == "__main__":
    release(*map(Path, sys.argv[1:]))
