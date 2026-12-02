"""R91 integral OP1 seat. All working dimensions use the established board frame, mm."""
from hashlib import sha256
import json
from pathlib import Path
import sys

import manifold3d as mf
import numpy as np

HERE = Path(__file__).resolve().parent
OUT = HERE / "exports"
MODELS = OUT / "models"
TARGET = MODELS / "key-carrier.stl"
for sibling in HERE.parent.glob("carbon-rod-holders-r*"):
    sys.path.append(str(sibling))
import design87 as former
import design88 as gauge
import guide90 as specimen
import reference87 as footprint

b = former.b
SEAT = footprint.SEAT_Z
EYES = footprint.EYE_UV
DIAMETER = gauge.DIAMETERS[-1]
# Mounting-eye sensitivity example, NOT a measurement of either PCB hole.
# The R90 header is only 2.275 mm away from the upper hole centre in plan.
# The deposited connector-facing rim must clear it on a centred final descent.
EXAMPLE_BORE = 4.76
FINAL_APPROACH = 0.0
ENTRY_OFFSET = 0.60
CATCH_U = -4.27
CATCH_HEAD = -6.00
CATCH_ROOT = 6.00
CATCH_WEB = 1.42
CATCH_BOTTOM = 8.55
CATCH_TOP = 10.78
CATCH_MOTION = 0.66
# A rear-down carrier prints these circles sideways. The R88 peg stood upright.
# Offset by half a layer plus 0.01 mm in the layer-normal direction only.
# This keeps a circular TARGET for the deposited boundary and avoids the
# 4.89 mm stepped contour measured on the first nominal 4.70 mm slice.
LAYER_NORMAL_UV = -np.asarray(b.board_matrix())[1, :2]
LAYER_EDGE_ALLOWANCE = 0.11


def union(shapes):
    return mf.Manifold.batch_boolean(list(shapes), mf.OpType.Add)


def peg(u, v):
    # Ethan's “biggest one” and both “bumps” use the exact R88 band and lead.
    r = DIAMETER / 2
    band = mf.Manifold.cylinder(gauge.BAND, r, r, 96)
    lead = mf.Manifold.cylinder(gauge.LEAD, r, r - gauge.CHAMFER, 96)
    target = band + lead.translate((0, 0, gauge.BAND))
    along = np.append(LAYER_EDGE_ALLOWANCE * LAYER_NORMAL_UV, 0.0)
    compensated = target.translate(along) ^ target.translate(-along)
    if (u, v) == EYES[1]:
        # The PCB header front lip is 2.275 mm from this eye in the R90
        # specimen model. The deposited staircase extended to +v 2.324 mm.
        # Roll back only that small connector-facing arc before slicing.
        # The gauge diameter and its bearing height remain on the other arcs.
        relief_radius = 8.0
        rim = mf.Manifold.cylinder(1.0, relief_radius, relief_radius, 192).translate(
            (0, 2.12 - relief_radius, -0.1)
        )
        compensated = compensated ^ rim
    return compensated.translate((u, v, SEAT))


def edge_catch():
    # Only the little finger at the short end yields. The two round pegs are
    # backed separately. Lift the bare board at the existing short-end recess.
    # The release bevel begins above a 1.00-mm laminate and rises on withdrawal.
    a, c = CATCH_U - CATCH_WEB / 2, CATCH_U + CATCH_WEB / 2
    web = b.box(a, c, CATCH_HEAD - 0.8, CATCH_ROOT + 2.2, CATCH_BOTTOM, CATCH_TOP)
    profile = [
        (a, CATCH_BOTTOM),
        (c, CATCH_BOTTOM),
        (c, 10.93),
        (-3.34, 11.16),
        (-2.92, 11.47),
        (-2.92, 11.61),
        (-3.90, 12.50),
        (a, 12.50),
    ]
    head = b.prism_xz(profile, CATCH_HEAD - 0.83, CATCH_HEAD + 0.83)
    # From the rear-down build, the flange starts over the beam, opening
    # progressively towards the nose rather than creating a free first island.
    head += mf.Manifold.batch_hull(
        [
            head
            ^ b.box(a - 0.1, -2.85, CATCH_HEAD + 0.79, CATCH_HEAD + 0.85, 8.4, 12.55),
            b.box(
                a + 0.08,
                c - 0.08,
                CATCH_HEAD + 4.0,
                CATCH_HEAD + 4.08,
                CATCH_BOTTOM + 0.06,
                CATCH_TOP - 0.04,
            ),
        ]
    )
    anchor = b.box(a - 0.45, c + 0.40, CATCH_ROOT, CATCH_ROOT + 2.2, 7.80, CATCH_TOP)
    # Clip the printable run-in hull below the release throat. Accommodate
    # the entire 0.6–1.0 mm laminate range without preloading its top face.
    keepout = b.box(
        -3.28, -2.40, CATCH_HEAD - 2, CATCH_ROOT + 2.3, SEAT - 0.05, SEAT + 1.03
    )
    return web + head + anchor - keepout


def bend_catch(catch, stroke):
    def apply(vertices):
        moved = np.array(vertices, copy=True)
        x = np.clip((CATCH_ROOT - moved[:, 1]) / (CATCH_ROOT - CATCH_HEAD), 0, 1)
        moved[:, 0] -= stroke * x * x * (3 - x) / 2
        return moved

    return catch.refine_to_length(0.45).warp_batch(apply)


def carrier():
    config = former.config()
    config["outline"] = specimen.specimen_outline()
    body = former.old.frame(former.fixed_carrier())
    foot = mf.CrossSection([config["outline"]])
    deck = (
        foot.offset(0.68, mf.JoinType.Round).extrude(6).translate((0, 0, SEAT - 0.12))
    )
    # Keep the familiar three holes and working switch height. Enlarge just
    # the existing underside passage to receive the real-board header datum.
    u, v = specimen.pcb.HEADER_U, specimen.HEADER_ROW
    socket_clear = union(
        mf.Manifold.cylinder(9, 1.76, 1.76, 64).translate((0, y, 3.0))
        for y in footprint.SOCKET_V
    )
    plug_clear = b.box(u - 3.42, u + 3.42, v - 2.12, v + 5.9, 3.5, 14.0)
    upper_u, upper_v = EYES[1]
    # The connector-side pedestal has a little flat UNDER the circular boss.
    # Its full 4.70 mm diameter sits inside the laminate once seated. The
    # housing and the broader plug below it need separate clearance envelopes.
    header_clear = b.box(u - 3.07, u + 3.07, v - 1.67, v + 4.6, 7.32, SEAT + 0.002)
    plug_low = b.box(u - 3.42, u + 3.42, v - 1.99, v + 4.6, 4.0, 7.55)
    rear_wall = b.box(5.23, 6.71, 8.36, 12.52, 10.41, 11.41)
    board_front = min(y for _, y in config["outline"])
    nail = former.disk(
        config["nail_u"], board_front - 2.48, 2.95, SEAT - 0.81, SEAT + 4
    )
    space = b.box(
        CATCH_U - CATCH_WEB / 2 - 1.03,
        -2.70,
        CATCH_HEAD - 1.55,
        CATCH_ROOT,
        CATCH_BOTTOM - 0.73,
        12.82,
    )
    # Close the finger's relief gradually at its nose. A square end laid a
    # 1.83 mm curled perimeter with only 0.09 mm backed at its far end.
    # Both sides now grow in over 3.6 mm, with the floor rising underneath.
    mouth = CATCH_HEAD - 1.55
    tip = mouth - 3.60
    left = CATCH_U - CATCH_WEB / 2 - 1.03
    right = -2.70
    middle = (left + right) / 2
    plan = b.prism_xy(
        [
            (left, mouth + 0.08),
            (middle - 0.04, tip),
            (middle + 0.04, tip),
            (right, mouth + 0.08),
        ],
        CATCH_BOTTOM - 0.73,
        12.82,
    )
    ramp = b.prism_yz(
        [
            (mouth + 0.08, CATCH_BOTTOM - 0.73),
            (mouth + 0.08, 12.82),
            (tip, 12.82),
            (tip, 10.55),
        ],
        left - 0.01,
        right + 0.01,
    )
    space += plan ^ ramp
    # Floor relief remains open at the mouth of each electrical barrel. Only
    # the seating footprints for the two round pegs are restored and blended.
    shelf = former.bearing_platform(config, mf.Manifold())
    pedestals = union(
        former.disk(x, y, DIAMETER / 2 + 0.20, b.PCB_Z - 0.58, SEAT) for x, y in EYES
    )
    # Bulk clearance for the plug, retaining material under the upper locator.
    root_envelope = former.disk(upper_u, upper_v, 2.57, 7.50, SEAT + 0.01)
    opening = (plug_clear - root_envelope) + header_clear + plug_low
    body = body - (deck + opening + rear_wall + socket_clear + nail + space)
    seats = shelf + pedestals - socket_clear - space - opening - nail
    lands = union(former.edge_land(config, y, 1, 0.50) for y in (-1.65, 6.85))
    lands += former.nose_stop(config)
    lands -= (
        foot.offset(0.34, mf.JoinType.Round).extrude(5).translate((0, 0, SEAT - 0.001))
    )
    # In the first rear-down slice the narrow arcs at each side of the
    # plug window began on air. Carry the raised ledge from the existing
    # left wall across the connector approach. The lower terrace ends ahead
    # of the passing plug; the higher one stops before the header itself.
    sill = b.box(-4.70, 3.74, 11.95, 13.15, 7.04, SEAT)
    sill += b.prism_yz(
        [
            (12.04, 7.08),
            (13.15, 7.08),
            (13.15, 8.42),
            (13.42, 8.85),
            (13.42, SEAT),
            (12.04, SEAT),
        ],
        -4.70,
        3.74,
    )
    # The guide wall at the third socket had a .15 mm² unsupported point.
    # Carry its print-facing end out from under the board with a low bevel.
    side_foot = b.prism_xz(
        [
            (2.24, 9.12),
            (4.48, 9.12),
            (4.48, 10.80),
            (3.63, 10.80),
            (3.06, 10.13),
            (2.24, 10.13),
        ],
        5.35,
        8.50,
    )
    # The other loose edge guide has the same one-ended print-facing lip.
    # Grow both from the board's bearing, without reducing the socket bores.
    side_foot += side_foot.translate((0, -1.65 - 6.85, 0))
    side_foot -= (
        foot.offset(0.32, mf.JoinType.Round).extrude(5).translate((0, 0, SEAT - 0.015))
    )
    fixed = (
        body
        + seats
        + (lands - nail)
        + sill
        + side_foot
        + union(peg(*point) for point in EYES)
    )
    catch = edge_catch()
    return fixed, catch


def board_parts():
    # Keep the R90 coloured layers, exact outline, silkscreen, socket tracks,
    # short connector end and shell. Only the two provisional eye bores vary.
    void = union(former.disk(x, y, EXAMPLE_BORE / 2, -0.1, 1.0) for x, y in EYES)
    data = {}
    for name in specimen.pcb.PARTS:
        solid = b.load(specimen.OUT / (name + ".stl"))
        data[name] = solid - void if name in {"core", "mask", "silk"} else solid
    return data


def lower_offset(rise):
    # Route the bulk of the connected plug past the pegs first, with generous
    # room above them. Once it is below their roots the board comes straight
    # onto them; both mounting eyes centre before meeting the shallow bumps.
    return float(
        np.interp(
            rise,
            [0, 0.62, 1.25, 1.65, 16],
            [FINAL_APPROACH, FINAL_APPROACH, ENTRY_OFFSET, ENTRY_OFFSET, ENTRY_OFFSET],
        )
    )


def write_json(name, data):
    (OUT / name).write_text(json.dumps(data, indent=2, allow_nan=False) + "\n")


def main():
    MODELS.mkdir(exist_ok=True, parents=True)
    fixed, catch = carrier()
    final = b.to_world(fixed + catch)
    pieces = sorted(final.decompose(), key=lambda p: -p.volume())
    scraps = [p.volume() for p in pieces[1:] if p.volume() > 0.0001]
    if scraps:
        raise ValueError(f"Disconnected carrier geometry {scraps}")
    b.save_closed(TARGET, pieces[0])
    for name, mesh in board_parts().items():
        if name in {"core", "mask", "silk"}:
            b.save(OUT / (name + ".stl"), mesh)
    print(TARGET, sha256(TARGET.read_bytes()).hexdigest(), flush=True)


if __name__ == "__main__":
    main()
