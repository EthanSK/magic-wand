"""Trace actual load paths on every deposited layer, counting deliberate one-layer release air gaps.
With --landing-only, check just the four rear contact faces and the separate sacrificial riser.
"""
import argparse, hashlib, json, re, sys
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZipFile
import numpy as np

ap = argparse.ArgumentParser(description=__doc__)
for k in ("archive", "frame", "hardware", "out"):
    ap.add_argument("--" + k, type=Path, required=True)
ap.add_argument("--landing-only", action="store_true")
ap.add_argument("--layers", nargs="+", type=int, help="Inspect selected deposited layer numbers only")
args = ap.parse_args()
sys.path.insert(0, str(next(args.hardware.glob("*-r52-snap-seat"))))
from parts52 import digest
from footprint_mask import flags
from support51 import q, GRID, footprint, dilation, lost_islands, roofs51

with ZipFile(args.archive) as src:
    code = src.read("Metadata/plate_1.gcode").decode()
    cfg = json.loads(src.read("Metadata/project_settings.config"))
    xml = ET.fromstring(src.read("Metadata/slice_info.config")).find("plate")
ids = {o.get("name"): int(o.get("identify_id")) for o in xml.findall("object")}
frame = json.loads(args.frame.read_text())
landing = round((frame["raised_rear"]["new_y_mm"] - frame["raised_rear"]["old_y_mm"]) / 0.2)
selected_layers = set(args.layers or [])
if args.landing_only:
    selected_layers.add(landing + 1)
if selected_layers:
    needed = {lev - offset for lev in selected_layers for offset in (0, 1, 2)}
    lines = []
    zlevel = -1
    for line in code.splitlines():
        if line.startswith("; Z_HEIGHT:"):
            zlevel = round(float(line.split(":", 1)[1]) / 0.2)
        if zlevel > max(selected_layers):
            break
        if zlevel not in needed and line.startswith(("G0 ", "G1 ", "G2 ", "G3 ")):
            line = re.sub(r" E[-+.\d]+", "", line)
        lines.append(line)
    code = "\n".join(lines)
code = re.sub(r"^; FEATURE: (Prime tower|Skirt|Brim)$", "; FEATURE: Custom", code, flags=re.MULTILINE)
points, names, stats = q.extrusion_points(code, 0.12)
line_ids, sequence_ids, *_ = roofs51.map_moves(q, code, len(points), step=0.12)
points[:, :2] += np.fromstring(cfg["extruder_offset"][0], sep="x")
ticks = np.rint(points[:, 7] / 0.2).astype(np.int16)
support = np.isin(points[:, 5], [i for i, n in enumerate(names) if n.startswith("Support")])
pose = np.array(frame["parts"]["Key_Carrier"]["assembly_to_machine"])
if frame.get("print_only_supports"):
    xz = points[:, :2] - pose[:2, 3]
    support |= (points[:, 6] == ids["Key_Carrier"]) & flags(xz, ticks, frame)
reports = {}
for name, owner in ids.items():
    if args.landing_only and name != "Key_Carrier":
        continue
    rows = np.flatnonzero((points[:, 6] == owner) & ~support)
    own = points[rows]
    if not len(own) and selected_layers:
        continue
    origin = np.floor(own[:, :2].min(0)) - 2
    end = np.ceil(own[:, :2].max(0)) + 2
    shape = tuple(np.rint((end - origin) / GRID).astype(int)[::-1])
    inside = np.all((points[:, :2] > origin + 0.6) & (points[:, :2] < end - 0.6), axis=1)
    filt = np.flatnonzero(inside & support)
    supticks = ticks[filt]
    sup_cache = {}
    for top in np.unique(supticks):
        i, j = np.searchsorted(supticks, [top, top + 1])
        sup_cache[top] = dilation(footprint(points[filt[i:j]], origin, shape), 2)
    empty = np.zeros(shape, dtype=bool)
    prev = empty
    isolated = []
    suspect = []
    breaks = np.r_[0, np.flatnonzero(np.diff(ticks[rows])) + 1, len(rows)]
    for start, stop in zip(breaks, breaks[1:]):
        ix = rows[start:stop]
        cell = ticks[ix[0]]
        mat = footprint(points[ix], origin, shape)
        if cell > 1 and (not selected_layers or cell in selected_layers):
            back = dilation(prev, 2)
            one = sup_cache.get(cell - 1, empty)
            two = sup_cache.get(cell - 2, empty)
            for item in lost_islands(mat, back | one | two, origin):
                isolated.append(dict(layer=int(cell), **item))
            for issue in roofs51.inspect(
                int(cell), points[ix], origin, GRID, back, one, two, line_ids[ix], sequence_ids[ix]
            ):
                if name == "Key_Carrier":
                    mx, my = issue["midpoint_machine_xy"]
                    v = np.linalg.inv(pose) @ np.array([mx, my, 0.2 * cell, 1])
                    issue["assembly_midpoint_mm"] = np.round(v[:3], 2).tolist()
                suspect.append(issue)
        prev = mat
    reports[name] = dict(
        layers=int(ticks[rows[-1]]),
        completely_unsupported_starts=isolated,
        runs_requiring_review=suspect,
    )
out = dict(
    archive_sha256=hashlib.sha256(args.archive.read_bytes()).hexdigest(),
    landing_only=args.landing_only,
    parts=reports,
)
args.out.write_text(json.dumps(out, indent=2) + "\n")
print(
    json.dumps(
        {
            k: {kk: (len(vv) if isinstance(vv, list) else vv) for kk, vv in v.items()}
            for k, v in reports.items()
        }
    )
)
