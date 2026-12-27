"""R141. Short load paths on both hinge arms. All dimensions in fitted mm."""
from pathlib import Path
import sys

HERE = Path(__file__).resolve().parent
H = HERE.parent
sys.path.extend(str(p) for p in sorted(H.glob("carbon-rod-holders-r*")))
from design140 import NEW as PRIOR, AUTHOR, update_guide, register_assembly, r108, r110, read, sha
from design137 import C, PAIR, slab, two, solid
from fit136 import first_lift_extended

OUT = HERE / "exports"
NEW = OUT / "assembly-guide.json"
PART = OUT / "Touch_Paddle-assembly.stl"
REVISION = "R141"
LABEL = f"{REVISION} · Two keys, net mount and braced hinge"
CREDIT = f"{AUTHOR} {REVISION}"


def ribs():
    """Wrap each elbow, deepen its underside and fan in towards the barrel."""
    # The user's two uprights pass between the fixed stops. Keep the
    # outside faces, rear of the heel, bearing and full swept wire path.
    # Grow inwards only after the four-way connector and its exit.
    arm = C([[
        (5.22, 27.88), (6.82, 27.88), (6.82, 36.90), (3.77, 36.90),
        (3.77, 34.85), (4.20, 31.30), (4.47, 30.27), (4.47, 28.56),
    ]])
    # Flare under the bore transition without reaching the axis or the clip.
    side = two.side([
        (27.50, 19.30), (27.50, 14.65), (30.20, 14.65), (32.20, 14.48),
        (33.05, 14.08), (34.68, 12.61), (35.36, 12.61), (36.25, 14.98),
        (37.20, 15.30), (37.20, 19.30),
    ], 3.20, 7.00)
    # Take the load around the bend into the long sides. Only the
    # underside changes here. Keep the relieved 45 degree return faces.
    elbow = C([[
        (4.57, 28.56), (5.22, 27.91), (7.99, 27.91), (8.80, 27.10),
        (8.80, 25.82), (10.48, 25.82), (10.48, 29.45), (7.02, 29.45),
        (6.83, 29.78), (6.83, 31.73), (4.57, 31.73),
    ]])
    taper = two.side([
        (25.70, 15.97), (25.70, 15.45), (27.25, 14.47), (29.90, 14.47),
        (32.0, 15.23), (32.0, 15.97),
    ], 4.3, 10.6)
    return PAIR((slab(arm, 12., 19.5) ^ side) + (slab(elbow, 14., 16.) ^ taper))


def build():
    OUT.mkdir(exist_ok=True)
    assert read(PRIOR.parent / "fit.json")["guide"] == sha(PRIOR)
    actors = read(PRIOR)["modules"]["press"]["actors"]
    def before(k):
        return r108.load(PRIOR.parent / actors[k]["file"])
    original = before("cap")
    result = solid(original + ribs())
    r110.tight("Touch_Paddle", result)
    r108.save(PART, result)
    saved = r108.load(PART)
    assert len(saved.decompose()) == 1 and saved.genus() == original.genus()
    growth = saved.volume() - original.volume()
    print("Addition mm³", growth, flush=True)
    assert 0 < growth < 100
    limit = first_lift_extended(saved, before("carrier"))
    assert 1.9 < limit < 2.25, limit
    update_guide(PRIOR, NEW, REVISION, LABEL, {"cap": PART})


if __name__ == "__main__":
    if "--register" in sys.argv:
        assert read(OUT / "fit.json")["guide"] == sha(NEW)
        assert read(H / "carbon-rod-holders/assembly/catalog.json")["current"] in ("r140", "r141")
        register_assembly(NEW, "r141", LABEL, make_current=True, group_keys=True)
    else:
        build()
