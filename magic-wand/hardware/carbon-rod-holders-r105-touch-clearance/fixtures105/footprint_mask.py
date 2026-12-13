"""Classify deposited R100 print-only aids on their exact authored plate-local XZ contours."""
import numpy as np
from shapely import contains_xy, from_wkt


def flags(xz, level, frame):
    if not frame.get("print_only_supports"):
        return np.zeros(len(xz), dtype=bool)
    stop = round((frame["raised_rear"]["new_y_mm"] - frame["raised_rear"]["old_y_mm"]) * 5) - 1
    polys = frame.get("print_only_footprint_xz_wkt")
    if polys:
        matches = np.zeros(len(xz), dtype=bool)
        for val in polys:
            shp = from_wkt(val).buffer(0.24)
            x0, y0, x1, y1 = shp.bounds
            i = np.flatnonzero(
                (level <= stop)
                & (xz[:, 0] >= x0)
                & (xz[:, 0] <= x1)
                & (xz[:, 1] >= y0)
                & (xz[:, 1] <= y1)
            )
            matches[i] |= contains_xy(shp, xz[i, 0], xz[i, 1])
        return matches
    radius = np.linalg.norm(xz, axis=1)
    return (
        (radius > 4.0) & (radius < 6.0) & (level <= stop) & ~((abs(xz[:, 0]) < 1.42) & (xz[:, 1] > 0))
    )
