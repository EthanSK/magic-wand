"""Compare the OP1 board-edge guide from two saved print-only programs.

Sample above the bearing height. A negative edge clearance means the old
spring projects over the board. This is a nominal line envelope, not a
measurement of surface roughness, warping or retention force.
"""
import json
import re
from hashlib import sha256
from zipfile import ZipFile
from xml.etree import ElementTree as ET

from kit105 import OUT, SHIFTS
from guide105 import PRIOR
from audit103 import q, sha
from check103 import d
import numpy as np
import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.colors import LinearSegmentedColormap


def compare():
    out = {}
    fig, axs = plt.subplots(1, 2, figsize=(9.2, 5.3), facecolor="#f7f8fa")
    cmap = LinearSegmentedColormap.from_list(
        "key", ["#17293d", "#385374", "#b9d0df", "#64bbb1", "#088479", "#e0a254", "#c34621"]
    )
    cmap.set_bad("#edf0f3")
    pitch = 0.025
    us = np.arange(-7, -1.5, pitch)
    vs = np.arange(-8.8, 7.3, pitch)
    # The carrier kept its exact R104 orientation and bed position.
    tf = np.array(
        json.loads((PRIOR / "print-keys/qualification.json").read_text())["part"]["assembly_to_machine"]
    )
    assert SHIFTS["Key_Carrier"] == (0, 0)
    for ax, (tag, root) in zip(axs, [("R104", PRIOR / "print-keys"), ("R105", OUT / "print")]):
        receipt = json.loads((root / "print-only.json").read_text())
        archive = root / receipt["file"]
        assert sha(archive) == receipt["sha256"]
        board = np.asarray(d.base.stock._INV) @ np.linalg.inv(tf)
        with ZipFile(archive) as z:
            carrier = ET.fromstring(z.read("Metadata/slice_info.config")).find(
                "plate/object[@name='Key_Carrier']"
            )
            assert carrier.get("skipped") == "false"
            raw = z.read("Metadata/plate_1.gcode")
            assert sha256(raw).hexdigest() == receipt["gcode_sha256"]
            program = raw.decode()
            if "start printing object, unique label id:" not in program:
                program = re.sub(
                    r"^; OBJECT_ID: (\d+)$",
                    r"; start printing object, unique label id: \1",
                    program,
                    flags=re.M,
                )
            paths, labels, _ = q.extrusion_points(program, 0.045)
        ids = [
            i for i, n in enumerate(labels) if n.startswith(("Support", "Brim", "Prime tower", "Skirt"))
        ]
        keep = (paths[:, 6] == int(carrier.get("identify_id"))) & ~np.isin(paths[:, 5], ids)
        p = paths[keep]
        u, v, z = board @ np.array([p[:, 0], p[:, 1], p[:, 7] - p[:, 4] / 2, np.ones(len(p))])
        mask = (u > -7.75) & (u < -1) & (v > -9.4) & (v < 8) & (z > 7) & (z < 13.2)
        assert len(u[mask]) > 200
        us0, vs0 = u[mask], v[mask]
        zz, rr, hh = z[mask], p[mask, 3] / 2, p[mask, 4] / 2
        top = np.full((len(vs), len(us)), -np.inf)
        # Deposition width lies in bed XY, layer height along bed Z. Transform
        # grid offsets back into the two principal directions of each bead.
        A = board[:2, (0, 2)]
        assert np.allclose(A @ A.T, np.eye(2)) and board[2, 1] == 1.0
        for x, y, h, r, q0 in zip(us0, vs0, zz, rr, hh):
            r0 = r + q0
            i, j = np.searchsorted(us, [x - r0, x + r0])
            k, l = np.searchsorted(vs, [y - r0, y + r0])
            if i >= j or k >= l:
                continue
            dx = (us[None, i:j] - x) * A[0, 0] + (vs[k:l, None] - y) * A[1, 0]
            dz = (us[None, i:j] - x) * A[0, 1] + (vs[k:l, None] - y) * A[1, 1]
            valid = (abs(dx) <= r) & (abs(dz) <= q0 + 1e-6)
            a = top[k:l, i:j]
            a[valid] = np.maximum(a[valid], h + np.sqrt(r * r - dx[valid] ** 2))
        band = (vs > -7) & (vs < 5)
        region = band[:, None] & (us > -5.5) & (us < -2.8)
        left = band[:, None] & (us > -5.5) & (us < -3.75)
        indices = np.where((top[band] >= 10.4) & (us < -2.7), np.arange(len(us)), -1).max(1)
        assert (indices >= 0).all()
        edge = us[indices]
        values = top[left]
        r = {
            "archive": sha(archive),
            "peak_z": round(float(top[region].max()), 3),
            "guide_band_min_max": np.round([values.min(), values.max()], 3).tolist(),
            "edge_clearance_at_seat_plus_0p2_mm": np.round(
                [-3.2 - edge.max(), -3.2 - edge.min()], 3
            ).tolist(),
        }
        print(tag, r, flush=True)
        out[tag] = r
        im = ax.imshow(
            np.ma.masked_invalid(top - 10.2),
            origin="lower",
            extent=[us[0], us[-1], vs[0], vs[-1]],
            vmin=-2.4,
            vmax=2.4,
            cmap=cmap,
        )
        ax.axvline(-3.2, color="#161b2b", ls="--", lw=1.15)
        ax.spines[:].set_visible(False)
        ax.set_xticks([-6, -4, -2])
        ax.set_yticks([-8, -6, -4, -2, 0, 2, 4, 6])
        ax.set_title(
            tag + ("   ·   Hook and spring" if tag == "R104" else "   ·   Shallow guide"),
            fontsize=12,
            pad=11,
        )
        ax.tick_params(labelsize=9, colors="#405065")
        ax.set_aspect(0.63)
    fig.subplots_adjust(wspace=0.25, left=0.06, right=0.70, top=0.78, bottom=0.12)
    fig.text(0.055, 0.915, "OP1 board seat", fontsize=19, weight="bold", color="#15283d")
    fig.text(
        0.055,
        0.86,
        "Same area in both slices, viewed from the touchpad. Axes in mm.",
        fontsize=11,
        color="#374e63",
    )
    bar = fig.colorbar(im, cax=fig.add_axes([0.745, 0.27, 0.018, 0.38]), ticks=[-2, -1, 0, 1, 2])
    bar.ax.tick_params(labelsize=9)
    bar.outline.set_visible(False)
    fig.text(0.727, 0.718, "Height relative to\nthe board seat (mm)", size=11, color="#17293d")
    fig.text(0.727, 0.14, "Dashed line\n= board edge", size=10, color="#17293d")
    fig.text(
        0.055,
        0.035,
        "Estimated from deposited line widths. The light background is below the area sampled.",
        size=9,
        color="#546477",
    )
    new = out["R105"]
    lo, hi = new["edge_clearance_at_seat_plus_0p2_mm"]
    assert 0.2 < lo <= hi < 0.4
    assert new["guide_band_min_max"][0] > 11.10 and new["peak_z"] < 11.14
    assert out["R104"]["edge_clearance_at_seat_plus_0p2_mm"][0] < 0
    fig.savefig(OUT / "op1-side.png", dpi=150)
    (OUT / "edge-result.json").write_text(json.dumps(out, indent=2) + "\n")


if __name__ == "__main__":
    compare()
