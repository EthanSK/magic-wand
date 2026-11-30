"""One connected, fixed-length wiring example used by both the assembly animation and its checks. — GPT-6.2 Astra"""
import numpy as np
import design84 as d
from wiring83 import routes, tube

top, bat = routes()
keys = [
    [-31, 2.15, 6, -31],
    [-20, 2.15, 6, -20],
    [-14, 1.25, 6, -14],
    [-10, 0.70, 6, -10],
    [-6, 0.35, 6, -6],
    [-3, 0, 6, -3],
    [-2, 0, 6, -2],
    [0.215, 0, 6, 0.12],
    [0.245, 0, 4.5, 0.12],
    [0.27, 0, 3, 0.12],
    [0.29, 0, 1.5, 0.12],
    [0.312, 0, 0, 0.12],
    [0.12, 0, 0, 0.12],
]
poses = []
for u, v in zip(keys, keys[1:]):
    u, v = np.array(u), np.array(v)
    steps = max(
        1, int(np.ceil(max(abs(v[0] - u[0]) / 0.18, abs(v[1] - u[1]) / 0.1, abs(v[2] - u[2]) / 0.20)))
    )
    poses += [u + (v - u) * t for t in np.arange(steps) / steps]
poses.append(np.array(keys[-1]))


def boardmat(y, z, theta):
    a = np.radians(-theta)
    c, s = np.cos(a), np.sin(a)
    R = np.array([[1.0, 0.0, 0.0], [0.0, c, -s], [0.0, s, c]])
    piv = np.array([0.0, 22.255, 8.80])
    return np.c_[R, piv - R @ piv + np.array([0.0, y, z + d.LIFT])]


def branch_paths(mat, sy):
    wires = {}
    lengths = {}
    for n, (name, pts) in enumerate(bat.items()):
        solder = np.array(pts[:2]) @ mat[:, :3].T + mat[:, 3]
        end = np.array([(-3.55, -5.35)[n], 4.15 + sy, 7.87 + d.LIFT - 0.40])
        # Adjacent insulated branches stay on opposite sides of the junction. The
        # first bend leaves the rigid solder relief, the last points into the sleeve.
        a = solder[-1]
        b = a + [(0.90, -0.30)[n], -2.0, -0.8]
        c = end + [0.0, 2.1, 0.25]
        ts = np.linspace(0, 1, 9)[:, None]
        line = (1 - ts) ** 3 * a + 3 * (1 - ts) ** 2 * ts * b + 3 * (1 - ts) * ts**2 * c + ts**3 * end
        # Add a smooth downward bow at shorter poses; neither soldered conductor
        # changes length or needs to slip inside the wrapped section.
        original = line.copy()
        target = (11.60, 10.00)[n]
        mode = np.sin(np.pi * ts[:, 0]) ** 2

        def adjust(bow):
            lane = original.copy()
            lane[:, 2] -= bow * mode
            path = np.vstack([solder[:1], lane])
            return path, np.linalg.norm(np.diff(path, axis=0), axis=1).sum()

        lo, hi = 0.0, 4.0
        assert adjust(lo)[1] <= target and adjust(hi)[1] >= target, (name, adjust(lo)[1], adjust(hi)[1])
        for _ in range(18):
            mid = (lo + hi) / 2
            if adjust(mid)[1] < target:
                lo = mid
            else:
                hi = mid
        points, _ = adjust((lo + hi) / 2)
        wires[name] = points
        lengths[name] = round(np.linalg.norm(np.diff(points, axis=0), axis=1).sum(), 3)
    return wires
