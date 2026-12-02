"""Display reference for the EGG-SP-U1, in millimetres with the underside at z=0."""
from pathlib import Path
import sys

import manifold3d as mf
import trimesh

HERE = Path(__file__).resolve().parent
OUT = HERE / "exports"
HARDWARE = HERE.parent
sys.path.insert(0, str(HARDWARE / "carbon-rod-holders-r87-friction-op1"))
import reference87 as footprint

# The two exact-kit views in measure87 place the tails about 1.5 mm apart.
# The dark faces, cut laminate, open eyes, socket rims/barrels and three
# connector tails must remain distinguishable even with the switch removed.
T = footprint.THICKNESS
SKIN = .025
TAIL_PITCH = 1.50
HEADER_U = -.35
HEADER_V = 17.20
TAIL_U = tuple(HEADER_U + index * TAIL_PITCH for index in (-1, 0, 1))
HEADER_WIDTH = 5.50
HEADER_LENGTH = 3.15
HEADER_HEIGHT = 2.75
TAIL_RISE = 1.75
SEGMENTS = 72
PARTS = {
    "core": ("Exposed laminate and mounting-hole walls", "#726d47", 1),
    "mask": ("Charcoal board faces", "#393736", 2),
    "silk": ("Printed switch and connector outlines", "#b0aaa2", None),
    "rims": ("Three silver switch-socket rims", "#ddd6c9", 3),
    "barrels": ("Three copper socket barrels", "#aa6955", 3),
    "terminals": ("Three soldered connector pins", "#b8b8b3", 3),
    "header": ("White board connector", "#e3e2d9", 1),
}


def join(parts):
    return mf.Manifold.batch_boolean(parts, mf.OpType.Add)


def tube(u, v, radius, bottom, top, top_radius=None):
    upper = radius if top_radius is None else top_radius
    return mf.Manifold.cylinder(top - bottom, radius, upper, SEGMENTS).translate((u, v, bottom))


def rectangle(u0, v0, u1, v1):
    return mf.CrossSection.square((u1-u0, v1-v0)).translate((u0, v0))


def raised(section, bottom, top):
    return section.extrude(top-bottom).translate((0, 0, bottom))


def board_sections(polygon=footprint.POLYGON, header_v=HEADER_V):
    section = mf.CrossSection([polygon])
    for u, v in footprint.EYE_UV:
        section -= mf.CrossSection.circle(footprint.EYE_DIAMETER / 2, 96).translate((u, v))
    for v in footprint.SOCKET_V:
        section -= mf.CrossSection.circle(.79, SEGMENTS).translate((0, v))
    for u in TAIL_U:
        section -= mf.CrossSection.circle(.225, SEGMENTS).translate((u, header_v))
    # Silver rings are seated flush in their counterbores on the switch face.
    face = section
    for v in footprint.SOCKET_V:
        face -= mf.CrossSection.circle(1.05, SEGMENTS).translate((0, v))
    core = raised(section, SKIN, T-.10) + raised(face, T-.10, T-SKIN)
    mask = raised(section, 0, SKIN) + raised(face, T-SKIN, T)
    return core, mask, section, face


def outline(u0, v0, u1, v1, width):
    return rectangle(u0, v0, u1, v1) - rectangle(u0+width, v0+width, u1-width, v1-width)


def silkscreen(bottom, top, connector_end=footprint.CONNECTOR_END, header_v=HEADER_V):
    # Silkscreen rectangles follow the actual component footprints on each face.
    front = outline(-3.10, -4.40, 2.66, 8.93, .16)
    for v in (-4.40, 8.85):
        front -= rectangle(-1.00, v-.24, 1.00, v+.32)
    # The connector outline and centre tick move with the solder row, cropped
    # against the new board where the fitted specimen has a shorter end.
    shift = header_v - HEADER_V
    back = outline(-3.38, 13.55 + shift, 3.74, connector_end, .15)
    back += rectangle(-.02, 13.6 + shift, .13, header_v - HEADER_LENGTH/2)
    return raised(front ^ top, T, T+.012) + raised(back ^ bottom, -.012, 0)


def socket_parts():
    rims, barrels = [], []
    lip_z = T-.10
    for v in footprint.SOCKET_V:
        # The dark bore runs all the way through the copper tube. A separate
        # annulus leaves a copper lip inside the pale, flush entry rim.
        flange = tube(0, v, 1.05, lip_z, T) - tube(0, v, .766, lip_z-.01, T+.01)
        rims.append(flange)
        depth = footprint.BARREL_DEPTH
        profile = [(.57, -depth), (.77, -depth), (.77, -.92), (1.09, -.48),
                   (1.20, -.16), (1.20, 0), (.77, 0), (.77, lip_z), (.766, lip_z),
                   (.766, T-.035), (.70125, T-.035), (.57, T-.28)]
        barrel = mf.CrossSection([profile]).revolve(SEGMENTS).translate((0, v, 0))
        barrels.append(barrel)
    return join(rims), join(barrels)


def connector(header_v=HEADER_V):
    # The purchased header mounts under the board and faces out of its plane.
    # The loose cable plug is removable. Its body and wires do not form part
    # of the bare PCB, nor should an old clearance block extend its silhouette.
    u0, u1 = HEADER_U-HEADER_WIDTH/2, HEADER_U+HEADER_WIDTH/2
    v0, v1 = header_v-HEADER_LENGTH/2, header_v+HEADER_LENGTH/2
    shell = raised(rectangle(u0, v0, u1, v1), -HEADER_HEIGHT, 0)
    shell -= raised(rectangle(u0+.38, v0+.37, u1-.38, v1-.37),
                    -HEADER_HEIGHT-.02, -.42)
    for u in (u0, u1-.22):
        shell -= raised(rectangle(u, v0, u+.22, v1), -HEADER_HEIGHT-.02, -HEADER_HEIGHT+.3)
    terminals = []
    for u in TAIL_U:
        shell -= tube(u, header_v, .224, -.45, .02)
        wire = tube(u, header_v, .215, -HEADER_HEIGHT+.62, T+TAIL_RISE-.12)
        wire += tube(u, header_v, .215, T+TAIL_RISE-.12, T+TAIL_RISE, .15)
        # Approximate the tapered solder at the root seen on the switch face.
        wire += tube(u, header_v, .46, T, T+.28, .31)
        wire += tube(u, header_v, .31, T+.28, T+.48, .215)
        terminals.append(wire)
    return shell, join(terminals)


def build(output=OUT, *, polygon=footprint.POLYGON, connector_end=footprint.CONNECTOR_END,
          header_v=HEADER_V):
    core, mask, bottom, top = board_sections(polygon, header_v)
    rims, barrels = socket_parts()
    header, terminals = connector(header_v)
    solids = dict(core=core, mask=mask, silk=silkscreen(bottom, top, connector_end, header_v),
                  rims=rims, barrels=barrels, terminals=terminals, header=header)
    output.mkdir(parents=True, exist_ok=True)
    for name, solid in solids.items():
        raw = solid.to_mesh()
        path = output / (name + ".stl")
        trimesh.Trimesh(raw.vert_properties[:, :3], raw.tri_verts, process=False).export(path)
        mesh = trimesh.load_mesh(path)
        expected = PARTS[name][2]
        assert mesh.is_volume and (expected is None or len(mesh.split()) == expected), name
    return solids
