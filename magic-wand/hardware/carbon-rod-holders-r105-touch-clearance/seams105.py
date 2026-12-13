"""Verify two tracks bridge the deck-to-foot neck even where a perimeter closes."""
import re
from math import dist


def lower_seam(gcode):
    # Coordinates in bed mm. One landing has the seam of a closed perimeter
    # in it. Counting only single runs misses the other side of that loop.
    x = y = width = 0.0
    layer = 0
    traces = {1: [], 2: []}
    path = []

    def close():
        if path:
            traces[layer].append(path.copy())
            path.clear()

    for line in gcode.splitlines():
        if line.startswith("; Z_HEIGHT:"):
            close()
            layer = round(float(line.split(":")[1]) * 5)
            if layer > 2:
                break
        if line.startswith("; LINE_WIDTH:"):
            width = float(line.split(":")[1])
        if not line.startswith(("G0 ", "G1 ", "G2 ", "G3 ")):
            continue
        words = {k: float(val) for k, val in re.findall(r"([XYE])([-+.\d]+)", line.partition(";")[0])}
        target = words.get("X", x), words.get("Y", y)
        if layer in traces and (x, y) != target and words.get("E", 0) > 0 and line.startswith("G1 "):
            if not path:
                path.append((x, y, width))
            path.append((*target, width))
        elif (x, y) != target or words.get("E", 0) < 0:
            close()
        x, y = target
    result = {}
    for level, loops in traces.items():
        matches = []
        for path in loops:
            a, b = path[0], path[-1]
            if not (101 < a[0] < 101.15 and 112.24 < a[1] < 112.34):
                continue
            gap = dist(a[:2], b[:2])
            # Both paths must terminate in this neck and overlap by at
            # least 0.3 mm at nominal width. No bridging a travel move.
            if gap > 0.08 or (a[2] + b[2]) / 2 - gap < 0.30:
                continue
            near = lambda p: 100.99 < p[0] < 101.26 and 111.5 < p[1] < 112.65
            if (
                near(path[1])
                and path[1][1] < 111.99
                and any(near(q) and q[1] > 112.40 for q in path[-4:])
            ):
                matches.append(
                    dict(
                        seam_centre_gap_mm=round(gap, 4),
                        min_width_mm=min(a[2], b[2]),
                        nominal_overlap_mm=round((a[2] + b[2]) / 2 - gap, 4),
                    )
                )
        assert len(matches) == 1, (level, matches)
        result[str(level)] = matches[0]
    return result
