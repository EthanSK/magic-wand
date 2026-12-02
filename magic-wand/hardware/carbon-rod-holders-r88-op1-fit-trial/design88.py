"""One flat OP1 bench gauge. All dimensions are in millimetres."""
from pathlib import Path

import manifold3d as mf
import trimesh
from shapely.geometry import Point, Polygon, box
from shapely.geometry.polygon import orient
from shapely.ops import unary_union

HERE = Path(__file__).resolve().parent
OUT = HERE / "exports"
PART_NAME = "OP1_Four_Station_Fit_Gauge"
DIAMETERS = (3.8, 4.1, 4.4, 4.7)
STATIONS = (0., 16., 32., 48.)
SEAT = 1.6
BAND = .4
LEAD = .2
CHAMFER = .16
UPPER_EYE = 18.15
EDGE_MARKS = (23.70, 26.20)
SOCKET_X = .15
SOCKET_Y = (3.77, 8.85, 13.93)


def rounded_box(x0, y0, x1, y1, radius):
    return box(x0 + radius, y0 + radius, x1 - radius, y1 - radius).buffer(
        radius, resolution=10)


def slab(polygon, height):
    shape = orient(polygon, sign=1)
    rings = [shape.exterior, *shape.interiors]
    return mf.CrossSection([list(ring.coords)[:-1] for ring in rings]).extrude(height)


def station_foot(x):
    # A loose board has room to travel straight down. The barrels exit through
    # the middle; the white housing, plug and cable hang off the open end.
    seat = rounded_box(x - 5, -5.7, x + 5, 16.1, .8)
    barrel_slot = rounded_box(x + SOCKET_X - 2.05, 2.40,
                              x + SOCKET_X + 2.05, 17, .15)
    seat -= barrel_slot
    scale = rounded_box(x + 4.95, 13.4, x + 6.7, 27.4, .36)
    root = box(x + 3.4, 13.4, x + 6.1, 15.9)
    # Compare the actual board end to the two outline estimates without a
    # closed pocket or any printed lip that could decide the result for it.
    marks = [Polygon([(x + 5.5, y - .55), (x + 4.3, y),
                      (x + 5.5, y + .55)]) for y in EDGE_MARKS]
    return unary_union([seat, scale, root, *marks])


def build():
    handle = rounded_box(-6.5, -10, STATIONS[-1] + 6.7, -3.5, 1.8)
    # One through four scallops can be read by touch after the print is removed.
    for number, x in enumerate(STATIONS, 1):
        for index in range(number):
            handle -= Point(x + 2.3 * (index - (number - 1) / 2), -10).buffer(.86)
    base = slab(unary_union([handle, *map(station_foot, STATIONS)]), SEAT)
    for x, diameter in zip(STATIONS, DIAMETERS):
        # Broad and shallow, on a solid seat. Both circles are concentric and
        # the lower two 0.2 mm layers have full diameter. No sideways preload.
        r = diameter / 2
        base += mf.Manifold.cylinder(BAND, r, r, 96).translate((x, 0, SEAT))
        base += mf.Manifold.cylinder(LEAD, r, r - CHAMFER, 96).translate((x, 0, SEAT + BAND))
        # Recessed T visible through the second eye. Its tip points to the
        # assumed centre. It never enters that hole or locks the board pitch.
        stem = box(x + 2.5, 15, x + 3.7, UPPER_EYE + .5)
        witness = box(x - .55, UPPER_EYE - .5, x + 3.7, UPPER_EYE + .5)
        cross = box(x - .55, UPPER_EYE - 1.22, x + .55, UPPER_EYE + 1.22)
        base += slab(unary_union([stem, witness, cross]), .6)
    return base


def export():
    OUT.mkdir(exist_ok=True)
    shape = build()
    raw = shape.to_mesh()
    path = OUT / "op1-fit-gauge.stl"
    trimesh.Trimesh(raw.vert_properties[:, :3], raw.tri_verts, process=False).export(path)
    mesh = trimesh.load_mesh(path)
    assert mesh.is_volume and len(mesh.split()) == 1
    assert abs(mesh.bounds[1, 2] - (SEAT + BAND + LEAD)) < 1e-5
    print(path.name, round(mesh.volume / 1000, 3), "cm3", mesh.bounds.tolist())


if __name__ == "__main__":
    export()
