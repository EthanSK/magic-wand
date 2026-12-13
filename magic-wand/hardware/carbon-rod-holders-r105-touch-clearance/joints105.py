"""Check the inherited R100 print aids in the combined R105 plate coordinates."""
from pathlib import Path
import hashlib
import json
import subprocess
import sys

HERE = Path(__file__).resolve().parent
TOOLS = HERE / "fixtures105"
# The first two layers tie the base down, 53–55 cross the release gap,
# 96–99 join both side tabs, and the tall carrier bridges near 182.
LAYERS = (2, 3, 53, 54, 55, 94, 95, 96, 97, 98, 99, 100, 178, 179, 180, 181, 182, 183)


def run(name, *args):
    subprocess.run([sys.executable, TOOLS / name, *args], check=True)


def inspect(folder):
    archive = folder / "OP1-hinge.gcode.3mf"
    root = folder.parent if folder.name == "reopened" else folder
    original = root / "keys/layout.frame.json"
    if root == folder:
        run("withdrawal.py", root / "layout.3mf", root / "shape.json")
    run("ties.py", archive, original, folder / "ties.json")
    run("crossings.py", archive, folder / "cross.json")
    frame = json.loads(original.read_text())
    # Isolate the split support for the ring test. Leave its actual contours
    # and the original frame untouched for the independent load-path check.
    frame["print_only_supports"] = [
        s for s in frame["print_only_supports"] if s.startswith("External split rod-rim")
    ]
    ring = folder / "original-risers-only.json"
    ring.write_text(json.dumps(frame) + "\n")
    base = ["--archive", archive, "--hardware", HERE.parent]
    output = folder / "peel.json"
    run("riser.py", *base, "--frame", ring, "--out", output)
    run(
        "layers.py",
        *base,
        "--frame",
        original,
        "--out",
        folder / "load-paths.json",
        "--layers",
        *map(str, LAYERS)
    )
    proof = json.loads(output.read_text())
    proof["archive_sha256"] = hashlib.sha256(archive.read_bytes()).hexdigest()
    output.write_text(json.dumps(proof, indent=2) + "\n")


if __name__ == "__main__":
    inspect(Path(sys.argv[1]))
