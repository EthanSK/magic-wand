"""Frozen R95 guard curves, indexed in assembly coordinates. No CAD generation."""
import numpy as np


def centres():
    t = np.linspace(0, 1, 121)[:, None]

    def curve(pts):
        p, q, r, s = np.asarray(pts)
        return (
            (1 - t) ** 3 * p
            + 3 * t * (1 - t) ** 2 * q
            + 3 * t * t * (1 - t) * r
            + t**3 * s
        )

    pts = []
    towards = []
    for sign in [-1, 1]:
        for x in [14.2, 28.3]:
            xyz = curve(
                [(x, -6.60, 8.12), (x, -3.4, 8.04), (x, -1, 0.88), (22.1, 5.2, 0.88)]
            )
            xyz = xyz[xyz[:, 2] < 7.0] * [sign, 1, 1]
            pts.extend(xyz)
            towards.extend([sign * (1 if x == 14.2 else -1)] * len(xyz))
        for x in [15.1, 22.1, 28.1] if sign == 1 else [15.1, 22.1]:
            xyz = curve(
                [
                    (20.4, 10.2 if sign == 1 else 7.55, 0.88),
                    (x, 9.5 if sign == 1 else 6.85, 0.88),
                    (x, 6.6 if sign == 1 else 4.91, 0.88),
                    (22.1, 5.2 if sign == 1 else 4.15, 0.88),
                ]
            ) * [sign, 1, 1]
            pts.extend(xyz)
            towards.extend([sign * (1 if x < 20 else -1)] * len(xyz))
    return np.array(pts), np.array(towards)


def nearest(pts, refs):
    result = np.empty(len(pts), dtype=int)
    for start in range(0, len(pts), 128):
        batch = pts[start : start + 128]
        result[start : start + len(batch)] = np.sum(
            (batch[:, None, :] - refs[None, :, :]) ** 2, axis=2
        ).argmin(axis=1)
    return result
