"""Draw the actual end-face and Seeed socket sections for R83 and R84 at the same scale. — GPT-6.2 Astra"""
from pathlib import Path
import sys

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import PathPatch
from matplotlib.path import Path as PlotPath
import numpy as np

import design84 as d


def section(ax, solid, y, colour):
    projected = solid.transform([[-1, 0, 0, 0], [0, 0, 1, 0], [0, 1, 0, 0]]).slice(y)
    paths = []
    for polygon in projected.to_polygons():
        p = np.vstack([polygon, polygon[0]])
        paths.append(
            PlotPath(p, [PlotPath.MOVETO] + [PlotPath.LINETO] * (len(p) - 2) + [PlotPath.CLOSEPOLY])
        )
    ax.add_patch(PathPatch(PlotPath.make_compound_path(*paths), facecolor=colour, edgecolor=colour, lw=0.5))


def render(shell_file):
    shell = d.h.h22.read(shell_file)
    fig, axes = plt.subplots(1, 2, figsize=(8.6, 3.65), layout="constrained")
    for ax, folder, label, width, rise in zip(
        axes, [d.r83.OUT, d.OUT], ["R83", "R84"], [13.6, 10.14], [0, d.LIFT]
    ):
        body = d.h.h22.read(folder / (d.HOLDER + "-assembly.stl")).translate((0, 0, -rise))
        ax.set_aspect("equal")
        ax.set(xlim=(-12.5, 12.5), ylim=(-0.1, 16.6))
        ax.axis("off")
        section(ax, body, 22.99, "#c8b7a4")
        section(ax, body, 23.39, "#966a50")
        section(ax, shell, 23.77, "#174c67")
        ax.annotate(
            "",
            xy=(-width / 2, 8.1),
            xytext=(width / 2, 8.1),
            arrowprops=dict(arrowstyle="<->", color="#262525", lw=1.0),
        )
        ax.text(
            0,
            6.83,
            format(width, ".2f") + " mm opening",
            ha="center",
            fontsize=10,
            bbox=dict(facecolor="white", pad=2, edgecolor="none"),
        )
        ax.set_title(label, fontsize=14, loc="left")
    fig.suptitle("USB end with the board centred", fontsize=16, weight="bold")
    fig.supxlabel("Brown is the holder face. Blue is the 8.94 × 3.21 mm metal socket.", fontsize=10)
    fig.savefig(d.OUT / "usb-end.png", dpi=160)
    plt.close(fig)


if __name__ == "__main__":
    render(Path(sys.argv[1]))
