"""Require the R140 mount checks, the full kit and the actual rib toolpaths."""
from pathlib import Path
import sys
import numpy as np

import plate141
from design141 import NEW, PART, sha, read
from audit140 import audit, grid, material
from audit139 import accessories, coordinates, PADDLE
from tracks137 import intervals


def face_backing(rows, x, y, side):
    """Check the board-facing overhang against the sacrificial pad below it."""
    u = side * x
    neck = (u > 3) & (u < 7.2) & (y > 29.90) & (y < 34.25)
    # First section of the arm on layer 5. Layer 4 must stay empty here
    # so the pad can be peeled off without loading the elbow.
    assert not (neck & (abs(rows[:, 7] - .8) < .001)).any()
    start = rows[neck & (abs(rows[:, 7] - 1.) < .001)]
    pad = rows[(abs(rows[:, 7] - .6) < .001) & (u > 1) & (u < 10.5) & (y > 24) & (y < 39)]
    assert len(start) and len(pad)
    # Include the full radius of all pad and arm beads at the raster edge.
    sample = np.concatenate((pad, start))
    margin = sample[:, 3].max() / 2 + 2 * grid.GRID
    origin = np.floor((sample[:, :2].min(axis=0) - margin) / grid.GRID) * grid.GRID
    extent = sample[:, :2].max(axis=0) - origin + margin
    shape = tuple(np.ceil(extent[::-1] / grid.GRID).astype(int))
    backed = grid.footprint(pad, origin, shape)
    face = grid.footprint(start, origin, shape)
    assert face.sum() * grid.GRID**2 > 12.0 and not (face & ~backed).any()


def details(v, roles, ids, parts, *, include_accessories=True):
    assert parts[PADDLE]["source_sha256"] == sha(PART)
    # A keys-only plate still needs the braced paddle measurements.
    result = accessories(v, roles, ids, parts) if include_accessories else {}
    x, y, z, r, h = coordinates(v, roles, ids, parts, PADDLE)
    # Sample the actual arm at the thin straight neck. Include bead radii
    # but exclude the pads and every support line.
    rows = material(v, roles, ids[PADDLE])
    track = {}
    for side in (-1, 1):
        face_backing(rows, x, y, side)
        for cut in (30.60, 32.10, 33.50):
            u = x * side
            near = (u > 3) & (u < 7.2) & (abs(y - cut) < r) & (z < 19.301) & (z > 14.7)
            widths = []
            for level in np.unique(z[near].round(3)):
                sample = near & (abs(z - level) < .001)
                half = np.sqrt(np.maximum(0., r[sample]**2 - (y[sample] - cut)**2))
                length, gap = intervals(u[sample], half)
                widths.append([length, gap, float(level)])
            print("Track", side, cut, len(widths), min(widths), max(a[1] for a in widths), flush=True)
            assert len(widths) >= 22 and min(widths)[0] > 2.30
            assert max(a[1] for a in widths) < .18
            assert max(np.diff([a[2] for a in widths])) <= .261
            track[f"{side}/{cut}"] = dict(layers=len(widths), width_min_mm=min(widths)[0],
                                          gap_max_mm=max(a[1] for a in widths))
    result["arms"] = track
    result["motion"] = sha(plate141.OUT / "motion.json")
    assert read(plate141.OUT / "fit.json")["motion"] == result["motion"]
    return result


if __name__ == "__main__":
    audit(Path(sys.argv[1]), plate=plate141, guide=NEW, supplement=details)
