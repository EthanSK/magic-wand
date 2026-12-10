"""Build one R100 candidate, preserve the native project, and run one isolated A1 mini slice.
Run under the repository's geometry lease with checked external scratch. No hardware commands.
"""
import argparse, hashlib, json, os, subprocess, sys
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZipFile
from inventory100 import native_plate

ap = argparse.ArgumentParser(description=__doc__)
ap.add_argument("--hardware", type=Path, required=True)
ap.add_argument("--models", type=Path, required=True)
ap.add_argument("--out", type=Path, required=True)
ap.add_argument("--stage", choices=["primary", "reopened"], required=True)
ap.add_argument("--no-support-trial", action="store_true")
ap.add_argument("--carrier-brim", type=float, default=16.0)
ap.add_argument("--tower-brim", type=float, default=12.0)
a = ap.parse_args()
local = Path(__file__).parent
out = a.out.resolve()
h = a.hardware.resolve()
out.mkdir(exist_ok=True, parents=True)


def run(cmd, env=None):
    subprocess.run([str(s) for s in cmd], env=env, check=True)


def sha(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()


def write(p, d):
    p.write_text(json.dumps(d, indent=2) + "\n")


layout = out / "layout.3mf"
frame = out / "layout.frame.json"
if a.stage == "primary":
    if layout.exists() or (out / "native").exists():
        raise FileExistsError(out)
    sources = {
        n: (a.models / f).resolve(strict=True)
        for n, f in [
            ("carrier", "key-carrier.stl"),
            ("paddle", "Touch_Paddle-assembly.stl"),
            ("slider", "Lift_Stop_Bar-assembly.stl"),
        ]
    }
    cmd = [
        sys.executable,
        local / "pack100.py",
        "--hardware",
        h,
        "--out",
        out,
        "--tower-brim",
        a.tower_brim,
        "--carrier-brim",
        a.carrier_brim,
    ]
    for key, p in sources.items():
        cmd.extend(["--" + key, p])
    if a.no_support_trial:
        cmd.append("--no-support-trial")
    run(cmd)
    rough = out / "layout-before-seam.3mf"
    rough_frame = rough.with_suffix(".frame.json")
    run([sys.executable, local / "paint_guard.py", rough, rough_frame, layout])
    f = json.loads(rough_frame.read_text())
    f["layout_sha256"] = sha(layout)
    write(frame, f)
    write(out / "source-hashes.json", {n: sha(p) for n, p in sources.items()})
    project = layout
    target = out
else:
    target = out / "reopened"
    target.mkdir()
    project = out / "OP1-hinge.gcode.3mf"
    if not project.is_file():
        raise FileNotFoundError(project)
run(
    [
        sys.executable,
        next(h.glob("*-r45-*/slice45.py")),
        project,
        target / "OP1-hinge.gcode.3mf",
    ],
    env={**os.environ, "AGENT_SCRATCH_DIR": str(target)},
)
with ZipFile(target / "OP1-hinge.gcode.3mf") as job:
    native_plate(ET.fromstring(job.read("Metadata/slice_info.config")))
receipt = json.loads((target / "OP1-hinge.gcode.native.json").read_text())
assert receipt["return_code"] == 0 and len(receipt["plates"]) == 1, receipt
native_log = (target / "native/slice.log").read_text()
assert (
    not receipt["plates"][0]["warning_message"] and "got warnings:" not in native_log
), receipt
print("Native job prepared for independent deposited-path audit.", flush=True)
