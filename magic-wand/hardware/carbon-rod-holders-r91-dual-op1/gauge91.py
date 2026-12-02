"""Three successive OP1 friction tests on one handle, labelled by edge notches."""
from pathlib import Path
import sys

import manifold3d as mf
import numpy as np
from shapely.geometry import Point
from shapely.ops import unary_union
import trimesh

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "carbon-rod-holders-r88-op1-fit-trial"))
import design88 as original

# R88's four-notch peg "fits nicely". These three are comparison pieces only.
# Identify each station by counting the scallops directly in front of its peg.
PART_NAME = "OP1_Friction_Comparator_5_6_7_Notches"
WINNER = original.DIAMETERS[-1]
DIAMETERS = tuple(round(WINNER + step / 10, 2) for step in (1, 2, 3))
STATIONS = (0., 18., 36.)
NOTCH_COUNTS = (5, 6, 7)
PATH = HERE / "exports" / "op1-fit-comparator.stl"


def build():
    handle = original.rounded_box(-9, -10, STATIONS[-1] + 9, -3.5, 1.8)
    seats = []
    for x, count in zip(STATIONS, NOTCH_COUNTS):
        for index in range(count):
            notch_x = x + 2.3 * (index - (count - 1) / 2)
            handle -= Point(notch_x, -10).buffer(.86)
        # Keep exactly the R88 two-sided bearing surface and open slot below
        # the three socket barrels. The shorter connector end hangs free.
        seat = original.rounded_box(x - 5, -5.7, x + 5, 16.1, .8)
        seats.append(original.station_foot(x).intersection(seat))

    gauge = original.slab(unary_union([handle, *seats]), original.SEAT)
    for x, diameter in zip(STATIONS, DIAMETERS):
        # Only diameter varies. The lead-in, bearing height, segment count
        # and build direction match the four-notch peg on the printed gauge.
        radius = diameter / 2
        bearing = mf.Manifold.cylinder(original.BAND, radius, radius, 96)
        lead = mf.Manifold.cylinder(original.LEAD, radius, radius - original.CHAMFER, 96)
        gauge += bearing.translate((x, 0, original.SEAT))
        gauge += lead.translate((x, 0, original.SEAT + original.BAND))
    return gauge


def export():
    PATH.parent.mkdir(exist_ok=True)
    raw = build().to_mesh()
    trimesh.Trimesh(raw.vert_properties[:, :3], raw.tri_verts, process=False).export(PATH)
    mesh = trimesh.load_mesh(PATH)
    assert mesh.is_volume and len(mesh.split()) == 1
    assert np.allclose(mesh.bounds, [[-9, -10, 0], [45, 16.1, 2.2]])
    for z, reduction in ((original.SEAT + original.BAND / 2, 0),
                         (original.SEAT + original.BAND + original.LEAD / 2, original.CHAMFER)):
        segments = trimesh.intersections.mesh_plane(mesh, [0, 0, 1], [0, 0, z])
        points = segments.reshape(-1, 3)[:, :2]
        for x, diameter in zip(STATIONS, DIAMETERS):
            xy = points[np.abs(points[:, 0] - x) < 9]
            assert np.allclose(xy.min(axis=0) + xy.max(axis=0), [2 * x, 0], atol=1e-5)
            assert np.allclose(np.ptp(xy, axis=0), diameter - reduction, atol=1e-5)
    print(f"{PATH.name}: {mesh.volume / 1000:.3f} cm³; diameters {DIAMETERS} mm")


if __name__ == "__main__":
    export()
