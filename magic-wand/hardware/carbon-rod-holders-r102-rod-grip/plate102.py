"""Build one native R102 plate from a verified predecessor, then slice it and reopen it for comparison."""
from pathlib import Path
import argparse
import hashlib
from itertools import product
import json
import os
import subprocess
import sys
from xml.etree import ElementTree as ET
import zipfile

import numpy as np


def baseline(h, dest):
    src = next(h.glob("*-r100-*/exports"))
    prep = src.parent / "print-prep"
    models = src / "models"
    kit = Path(os.environ["AGENT_SCRATCH_DIR"]) / "base-kit"

    def run(tool, *args):
        subprocess.run([sys.executable, prep / tool, *args], check=True)

    run(
        "pack100.py",
        "--hardware",
        h,
        "--out",
        kit,
        "--carrier",
        models / "key-carrier.stl",
        "--paddle",
        models / "Touch_Paddle-assembly.stl",
        "--slider",
        models / "Lift_Stop_Bar-assembly.stl",
    )
    run(
        "paint_guard.py",
        kit / "layout-before-seam.3mf",
        kit / "layout-before-seam.frame.json",
        kit / "layout.3mf",
    )
    run(
        "carrier_stabilizer.py",
        "--hardware",
        h,
        "--models",
        models,
        "--layout",
        kit / "layout.3mf",
        "--frame",
        kit / "layout-before-seam.frame.json",
        "--out",
        dest,
    )
    original = json.loads((src / "print-carrier-stabilized/qualification.json").read_text())[
        "native_input_rebuild"
    ]["matched_member_sha256"]
    with zipfile.ZipFile(dest / "layout.3mf") as z:
        actual = {k: hashlib.sha256(z.read(k)).hexdigest() for k in z.namelist()}
    print("baseline:", actual == original, [k for k in actual if actual[k] != original.get(k)])
    assert original == actual


ROOT = Path(__file__).resolve().parent
HARDWARE = ROOT.parent
SOURCE = ROOT / "exports"
MODEL = "3D/3dmodel.model"
OPTIONS = "Metadata/model_settings.config"


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def vertices(path):
    records = np.dtype([("normal", "<f4", 3), ("xyz", "<f4", (3, 3)), ("flag", "<u2")])
    return np.fromfile(path, dtype=records, offset=84)["xyz"].reshape(-1, 3).astype(float)


def find_matches(q, t):
    # Map XML rounded vertices back to their source vertices in local coordinates.
    bins = {}
    for i, pt in enumerate(np.floor(t * 1000 + 0.5).astype(int)):
        bins.setdefault(tuple(pt), []).append(i)
    out = []
    offsets = list(product([-1, 0, 1], repeat=3))
    for v, b in zip(q, np.floor(q * 1000 + 0.5).astype(int)):
        k = tuple(b)
        if k in bins and len(bins[k]) == 1:
            out.append(bins[k][0])
            continue
        near = [j for dx, dy, dz in offsets for j in bins.get((b[0] + dx, b[1] + dy, b[2] + dz), ())]
        out.append(near[np.linalg.norm(t[near] - v, axis=1).argmin()] if near else 0)
    return np.linalg.norm(q - t[out], axis=1), np.array(out)


def layout(base, frame_file, source, replacement, target):
    """Apply only the new grip coordinates, preserving every support, seam and layer setting."""
    frame = json.loads(frame_file.read_text())
    with zipfile.ZipFile(base) as z:
        files = {name: z.read(name) for name in z.namelist()}
    model = ET.fromstring(files[MODEL])
    opts = ET.fromstring(files[OPTIONS])
    resource = model.find("{*}resources/{*}object[@id='1']")
    part = resource.get("name")
    assert part in ("XIAO_Rod_Holder", "Key_Carrier") and set(frame["parts"]) == {part}
    row = frame["parts"][part]
    assert digest(source) == row["source_sha256"]
    matrix = np.asarray(row["assembly_to_machine"])
    (build,) = model.find("{*}build")
    offset = np.fromstring(build.get("transform"), sep=" ")[9:]
    nodes = resource.find("{*}mesh/{*}vertices")
    xyz = np.array([[float(v.get(k)) for k in "xyz"] for v in nodes])
    local = (xyz + offset - matrix[:3, 3]) @ matrix[:3, :3]
    # The prior slicer input merged redundant facets. Require a bidirectional
    # match within the grip rather than assuming triangle numbers coincide.
    a, b = vertices(source), vertices(replacement)
    assert a.shape == b.shape
    src, first, inverse = np.unique(a, axis=0, return_index=True, return_inverse=True)
    delta = b[first] - src
    assert np.allclose(delta[inverse.reshape(-1)], b - a, atol=1e-7, rtol=0)
    changed = np.linalg.norm(delta, axis=1) > 1e-7
    assert changed.any() and np.hypot(*src[changed][:, [0, 2]].T).max() < 4.35
    selected = np.flatnonzero(np.hypot(local[:, 0], local[:, 2]) < 4.4)
    distance, ix = find_matches(local[selected], src[changed])
    changed_rows = np.flatnonzero(distance < 0.000012)
    reverse, _ = find_matches(src[changed], local[selected])
    assert reverse.max() < 0.000012 and len(changed_rows) > 0
    changed_deltas = delta[changed]
    for p in changed_rows:
        i = int(selected[p])
        shifted = xyz[i] + matrix[:3, :3] @ changed_deltas[ix[p]]
        for key, val in zip("xyz", shifted):
            nodes[i].set(key, f"{val:.9g}")
    title = "R102 " + ("XIAO holder" if part == "XIAO_Rod_Holder" else "key carrier")
    opts.find("plate/metadata[@key='plater_name']").set("value", title)
    ET.register_namespace("", model.tag.split("}")[0][1:])
    for name, xml in ((MODEL, model), (OPTIONS, opts)):
        files[name] = ET.tostring(xml, encoding="utf-8", xml_declaration=True)
    target.mkdir(parents=True, exist_ok=True)
    project = target / "layout.3mf"
    with zipfile.ZipFile(project, "x", zipfile.ZIP_DEFLATED) as out:
        for name, raw in files.items():
            out.writestr(name, raw)
    row.update(
        source=replacement.name, source_sha256=digest(replacement), source_relative_to="R102 exports"
    )
    frame.update(
        layout_sha256=digest(project),
        changed_vertices=len(changed_rows),
        max_registration_error_mm=float(reverse.max()),
    )
    (target / "layout.frame.json").write_text(json.dumps(frame, indent=2) + "\n")
    print(part, len(changed_rows), "updated coordinates", flush=True)


def prepare(folder, part, *, rebuilt=None):
    if part == "xiao":
        old = next(HARDWARE.glob("*-r99-*/exports"))
        src = "XIAO_Rod_Holder-assembly.stl"
        layout(
            old / "plate/compact-tower/layout.3mf",
            old / "plate/layout.frame.json",
            old / src,
            SOURCE / src,
            folder,
        )
    else:
        if not rebuilt:
            rebuilt = folder / "stabilized-r100"
            baseline(HARDWARE, rebuilt)
        old = next(HARDWARE.glob("*-r100-*/exports/models"))
        layout(
            rebuilt / "layout.3mf",
            rebuilt / "layout.frame.json",
            old / "key-carrier.stl",
            SOURCE / "key-carrier.stl",
            folder,
        )


def slice_twice(folder):
    script = next(HARDWARE.glob("*-r45-*/slice45.py"))
    project = folder / "layout.3mf"
    for target in (folder, folder / "reopened"):
        target.mkdir(exist_ok=True)
        output = target / "OP1-hinge.gcode.3mf"
        scratch = Path(os.environ["AGENT_SCRATCH_DIR"]) / (folder.name + "-" + target.name)
        scratch.mkdir()
        subprocess.run(
            [sys.executable, script, project, output],
            check=True,
            env={**os.environ, "AGENT_SCRATCH_DIR": str(scratch)},
        )
        receipt = json.loads(output.with_suffix(".native.json").read_text())
        assert receipt["return_code"] == 0 and receipt["archive_sha256"] == digest(output)
        assert len(receipt["plates"]) == 1 and not receipt["plates"][0]["warning_message"]
        assert "got warnings:" not in (scratch / "native/slice.log").read_text()
        project = output


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("part", choices=["xiao", "keys"])
    parser.add_argument("output", type=Path)
    parser.add_argument("--stage", choices=["prepare", "slice", "both"], default="both")
    args = parser.parse_args()
    if args.stage != "slice":
        prepare(args.output, args.part)
    if args.stage != "prepare":
        slice_twice(args.output)
