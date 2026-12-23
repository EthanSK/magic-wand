"""R122. The XIAO slide stops at the bare end of the PCB, below the solder."""
import json
from pathlib import Path
import sys

HERE = Path(__file__).resolve().parent
H = HERE.parent
sys.path.extend(str(p) for p in sorted(H.glob("carbon-rod-holders-r*")))
from design121 import NEW as PREVIOUS, derive, register_assembly
from design107 import PLATE, LIFT, KEEPER, mf, h, r101, OUT as BEFORE
from guide107 import stl_vertices
from plate107 import digest, save

OUT = HERE / "exports"
NEW = OUT / "assembly-guide.json"
MESH = OUT / (KEEPER + "-assembly.stl")
LABEL = "R122 · XIAO edge stop"
PARENT = BEFORE / MESH.name
# R107 local coordinates. +Y is USB. The holder lifts this file by LIFT.
END = 1.21
CAP = 2.08
INNER = 5.47
FLOOR = PLATE[1] - 2.4


def pair(half):
    return half + half.mirror((1, 0, 0))


def rounded(x0, x1, y0, y1, z0, z1, radius):
    plan = mf.CrossSection.square((x1-x0-2*radius, y1-y0-2*radius))
    plan = plan.offset(radius, mf.JoinType.Round, 2., 32)
    return plan.extrude(z1-z0).translate((x0+radius, y0+radius, z0))


def make():
    """Keep the spring arms, lock faces, strap and wire channel from the fitted slide."""
    source = h.h22.read(PARENT)
    # Short roofs only limit lift. Stop before the first pad, away from the
    # microphone. No extra length along the soldered edges of the board.
    trim = h.box(5., 10., .45, 4., 8., 13.)
    base = source - pair(trim)
    roof = rounded(6.97, 8.84, -.80, CAP, PLATE[0], PLATE[1], .28)
    # Ethan's two downward arms. Lay the whole top face on the plate.
    # The outside of each step rises over the fixed V seat. The inside
    # ends beside the wire fan. Keep a broad flat face on the PCB end.
    jaw = rounded(INNER, 8.94, -1.78, END, FLOOR, PLATE[1], .20)
    profile = [(INNER-.1,FLOOR),(6.06,FLOOR),(6.72,PLATE[0]),
               (9.,PLATE[0]),(9.,12.),(INNER-.1,12.)]
    keep = mf.CrossSection([profile]).extrude(3.).rotate((90,0,0)).translate((0,END+.01,0))
    jaw = jaw ^ keep
    # Do not narrow the original wire passage under the crossbar.
    import design107 as strap
    jaw = jaw - strap.channel()
    return (base + pair(jaw + roof)).simplify(.00001)


def build():
    OUT.mkdir(exist_ok=True)
    keeper = make()
    assert keeper.status() == mf.Error.NoError and len(keeper.decompose()) == 1
    data = h.h22.export_new(KEEPER, keeper, OUT)
    guide = derive(PREVIOUS, OUT, "R122", {"keeper": MESH}, {"xiao": [KEEPER]})
    vertices = stl_vertices(MESH)
    flexed = (vertices + r101.rail_flex(vertices)).round(6).tolist()
    for view in ("xiao", "xiao_latch"):
        module = guide["modules"][view]
        actor = module["actors"]["keeper"]
        assert actor["file"] == MESH.name
        actor["morphGeometries"] = [{"vertices":flexed}]
        module["status"] = LABEL
    NEW.write_text(json.dumps(guide, separators=(",", ":"), allow_nan=False)+"\n")
    save(OUT / "design122.json", dict(source=digest(PARENT), assembly=digest(MESH),
         print_to_assembly=data["print_to_assembly"], installed_offset_mm=LIFT,
         old_volume_mm3=h.h22.read(PARENT).volume(), volume_mm3=keeper.volume(),
         guide=digest(NEW), physical_fit_verified=False))
    print(MESH.name, keeper.bounding_box(), keeper.volume())


if __name__ == "__main__":
    build()
