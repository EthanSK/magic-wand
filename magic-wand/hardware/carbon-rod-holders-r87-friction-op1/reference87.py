"""Reconstructed EGG-SP-U1 bought-part reference, not a fabrication drawing.

The source images show both faces of the kit. The two rectifications in
measure87.py are independent views of the vendor's rendered models, not two
physical measurements. No artwork or manufacturer CAD is redistributed.
"""
from hashlib import sha256
import json
import math
from pathlib import Path

import manifold3d as mf
import numpy as np
import trimesh

HERE = Path(__file__).resolve().parent
OUT = HERE / "exports"
MIDDLE_SOCKET_V = 1.95
SOCKET_PITCH = 5.08
SOCKET_V = tuple(MIDDLE_SOCKET_V + n * SOCKET_PITCH for n in (-1, 0, 1))
THICKNESS = 0.8
THICKNESS_INTERVAL = (0.6, 1.0)
# Keep the seated switch/plunger at the working R86 height. Only the bare
# board underside, and the plug and cable attached underneath, move upward.
TOP_Z = 11.0
SEAT_Z = TOP_Z - THICKNESS
CONNECTOR_SHIFT = (0.0, 0.0, 0.8)
EYE_UV = ((-0.15, -6.9), (-0.15, 11.25))
EYE_DIAMETER = 4.4
EYE_DIAMETER_INTERVAL = (4.0, 4.8)
NARROW_U = (-3.2, 3.0)
WIDE_U = (-3.9, 3.8)
SHORT_END = -10.3
CONNECTOR_END = 19.3
SHOULDER_START = 9.3
SHOULDER_END = 12.4
# The small-radius connector corners are a display approximation. The opposite
# corners have the substantially larger radius visible on both faces.
NOSE_RADIUS = 1.8
END_RADIUS = 0.2
BARREL_DEPTH = 3.3
HEADER_V = 17.0
HEADER_U = (-2.0, 0.0, 2.0)
HEADER_HEIGHT = 1.4


def arc(center, radius, start, end):
    return [(round(center[0] + radius * math.cos(math.radians(a)), 5),
             round(center[1] + radius * math.sin(math.radians(a)), 5))
            for a in np.linspace(start, end, 13)]


def perimeter():
    left, right = NARROW_U
    wide_left, wide_right = WIDE_U
    # Positive counterclockwise winding as viewed from the switch side.
    return (arc((left + NOSE_RADIUS, SHORT_END + NOSE_RADIUS), NOSE_RADIUS, 180, 270)
            + arc((right - NOSE_RADIUS, SHORT_END + NOSE_RADIUS), NOSE_RADIUS, 270, 360)
            + [(right, SHOULDER_START), (wide_right, SHOULDER_END)]
            + arc((wide_right - END_RADIUS, CONNECTOR_END - END_RADIUS), END_RADIUS, 0, 90)
            + arc((wide_left + END_RADIUS, CONNECTOR_END - END_RADIUS), END_RADIUS, 90, 180)
            + [(wide_left, SHOULDER_END), (left, SHOULDER_START)])


POLYGON = perimeter()


def cylinder(u, v, radius, lo, hi):
    return mf.Manifold.cylinder(hi - lo, radius, radius, 64).translate((u, v, lo))


def header_tail(u, lo, hi, clearance=0.0):
    # The actual tails are visible on the switch side. Their exact cross-
    # section and the solder fillets are not recoverable from an oblique render.
    width = 0.55 + 2 * clearance
    return mf.Manifold.cube((width, width, hi - lo)).translate(
        (u - width / 2, HEADER_V - width / 2, lo))


def make_board():
    board = mf.CrossSection([POLYGON]).extrude(THICKNESS).translate((0, 0, SEAT_Z))
    for u, v in EYE_UV:
        board -= cylinder(u, v, EYE_DIAMETER / 2, SEAT_Z - 0.1, TOP_Z + 0.1)
    for v in SOCKET_V:
        board -= cylinder(0, v, 0.81, SEAT_Z - 0.1, TOP_Z + 0.1)
        board -= cylinder(0, v, 1.06, TOP_Z - 0.10, TOP_Z + 0.1)
    for u in HEADER_U:
        board -= header_tail(u, SEAT_Z - 0.1, TOP_Z + 0.1, clearance=0.01)
    return board


def make_header_tails():
    return mf.Manifold.batch_boolean(
        [header_tail(u, SEAT_Z, TOP_Z + HEADER_HEIGHT) for u in HEADER_U], mf.OpType.Add)


def make_sockets():
    # The small top flange is flush with the switch datum. Do not use the
    # metal contact openings as a retention surface for the printed carrier.
    parts = [make_header_tails()]
    for v in SOCKET_V:
        body = cylinder(0, v, 0.76, SEAT_Z - BARREL_DEPTH, TOP_Z)
        body += cylinder(0, v, 1.20, SEAT_Z - 0.85, SEAT_Z)
        body += cylinder(0, v, 1.05, TOP_Z - 0.10, TOP_Z)
        body -= cylinder(0, v, 0.60, SEAT_Z - BARREL_DEPTH - 0.1, TOP_Z + 0.1)
        parts.append(body)
    return mf.Manifold.batch_boolean(parts, mf.OpType.Add)


def build():
    OUT.mkdir(parents=True, exist_ok=True)
    board, metal = make_board(), make_sockets()
    assert board.num_tri() > 0 and (board ^ metal).volume() < 1e-6
    hashes = {}
    for name, shape, components in [('board', board, 1), ('sockets', metal, 6)]:
        path = OUT / (name + '-local.stl')
        mesh = shape.to_mesh()
        trimesh.Trimesh(mesh.vert_properties[:, :3], mesh.tri_verts, process=False).export(path)
        reopened = trimesh.load_mesh(path)
        assert reopened.is_volume and len(reopened.split()) == components
        hashes[path.name] = sha256(path.read_bytes()).hexdigest()
    from measure87 import measurements
    report = dict(
        product='Endgame Gear OP1 Universal Switch Set', sku='EGG-SP-U1',
        barcode='4251442509279', status='Two-view dimensional reconstruction; physical fit unverified.',
        frame='Board-local u,v,z in mm, right-handed, v toward plug, z toward switch. '
              'Middle switch contact v=1.95. Use R53 board_matrix() only once.',
        polygon_uv=POLYGON, eye_uv=EYE_UV, hole_diameter=EYE_DIAMETER,
        thickness=THICKNESS, seat_z=SEAT_Z, top_z=TOP_Z, socket_v=SOCKET_V,
        narrow_u=NARROW_U, wide_u=WIDE_U, short_end_v=SHORT_END, connector_end_v=CONNECTOR_END,
        socket_underboard_depth=BARREL_DEPTH, connector_tail_u=HEADER_U,
        connector_tail_v=HEADER_V, connector_tail_height_above_top=HEADER_HEIGHT,
        existing_housing_plug_lead_translation_uvz=CONNECTOR_SHIFT,
        connector='Underside, opposite rounded nose. Existing housing and mated plug are swept '
                  'clearance envelopes; no exact header part number, cavity, solder fillet or cable bend measured.',
        sensitivity_mm=dict(eye_diameter=EYE_DIAMETER_INTERVAL, thickness=THICKNESS_INTERVAL,
                            eye_center_plus_minus_uv=(0.4, 0.5), side_edge_plus_minus=0.4,
                            short_and_connector_end_plus_minus=0.6, barrel_depth=(2.9, 3.7),
                            header_tail_height=(1.1, 1.8)),
        interpretation='Sensitivity bands allow for raster tracing, perspective, reference-plane selection '
                       'and approximate round lands. They are design trials, not guaranteed manufacturing tolerances. '
                       'Both supplied board faces are consistent with one footprint after reflection. '
                       'Identity of the two delivered variants and measured hole and edge size remain physically unverified.',
        sources=measurements(), meshes=hashes)
    (OUT / 'reference87.json').write_text(json.dumps(report, indent=2) + '\n')


if __name__ == '__main__':
    build()
