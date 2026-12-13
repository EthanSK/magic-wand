"""Find continuous deposited runs extending from the holder interior through each fixture neck."""
from pathlib import Path
from zipfile import ZipFile
import math, re, sys, json
import numpy as np

arc = Path(sys.argv[1])
text = ZipFile(arc).read("Metadata/plate_1.gcode").decode()
layers = {1, 2, 96, 97, 98, 99}
x = y = 0.0
layer = 0
feat = ""
paths = []
cur = []
moveid = 0


def flush():
    global cur
    if cur:
        paths.append((layer, feat, np.array(cur)))
        cur = []


for l in text.splitlines():
    if l.startswith("; Z_HEIGHT:"):
        flush()
        layer = round(float(l.split(":", 1)[1]) * 5)
        if layer > 99:
            break
    if l.startswith("; FEATURE:"):
        feat = l.split(": ", 1)[1]
    if not l.startswith(("G0 ", "G1 ", "G2 ", "G3 ")):
        continue
    words = {k: float(v) for k, v in re.findall(r"([XYEIJK])([-+.\d]+)", l.partition(";")[0])}
    u, v = words.get("X", x), words.get("Y", y)
    if words.get("E", 0) < 0 and (x, y) == (u, v):
        flush()
    if layer in layers and (u, v) != (x, y):
        if (
            words.get("E", 0) > 0
            and feat not in ("Brim", "Prime tower", "Custom", "Skirt")
            and not feat.startswith("Support")
        ):
            if not cur:
                cur.append((x - 94, y - 105))
            if l.startswith(("G2 ", "G3 ")):
                cx = x + words.get("I", 0)
                cy = y + words.get("J", 0)
                r = math.hypot(x - cx, y - cy)
                a = math.atan2(y - cy, x - cx)
                b = math.atan2(v - cy, u - cx)
                d = (b - a) % (math.tau) if l.startswith("G3 ") else -((a - b) % math.tau)
                n = max(1, math.ceil(abs(r * d) / 0.06))
                cur.extend(
                    (cx + r * math.cos(a + d * i / n) - 94, cy + r * math.sin(a + d * i / n) - 105)
                    for i in range(1, n)
                )
            else:
                n = max(1, math.ceil(math.hypot(u - x, v - y) / 0.06))
                cur.extend((x + (u - x) * i / n - 94, y + (v - y) * i / n - 105) for i in range(1, n))
            cur.append((u - 94, v - 105))
        else:
            flush()
    x, y = u, v
flush()
checks = {}
for n in layers:
    active = [p for level, feature, p in paths if level == n]
    tests = []
    if n <= 2:
        tests = [(1, x0, 6.99, 7.40, "lower") for x0 in (6.85, 8.75)]
    else:
        tests = [(0, 9.5, 29.80, 30.32, "right"), (0, 9.5, -30.32, -29.80, "left")]
    res = []
    for axis, lane, lo, hi, key in tests:
        runs = []
        for p in active:
            ok = (
                (abs(p[:, 1 - axis] - lane) < 1.0) & (p[:, axis] >= lo - 1.1) & (p[:, axis] <= hi + 1.1)
            )
            if not ok.any():
                continue
            inds = np.flatnonzero(ok)
            groups = np.split(inds, np.where(np.diff(inds) > 1)[0] + 1)
            for g in groups:
                coords = p[g, axis]
                if min(coords) < lo and max(coords) > hi:
                    runs.append(round(float(max(coords) - min(coords)), 3))
        res.append(
            dict(name=key, axis=axis, lane=lane, count=len(runs), longest_mm=max(runs, default=0))
        )
    checks[n] = res
out = Path(sys.argv[2])
out.write_text(json.dumps(checks, indent=2) + "\n")
print(json.dumps(checks))
