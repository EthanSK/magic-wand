"""R140. A short net on the same two-key frame, in fitted mm. GPT-6.3 Astra."""
import json
import os
from importlib.util import module_from_spec, spec_from_file_location
from math import atan, cos, radians
from pathlib import Path
import sys

HERE = Path(__file__).resolve().parent
H = HERE.parent
sys.path.extend(str(p) for p in sorted(H.glob("carbon-rod-holders-r*")))
from design139 import NEW as PRIOR, LABEL as PREVIOUS, derive, read, sha, register_assembly, r108, r110
from design137 import box, C, M
from paths118 import post

OUT = HERE / "exports"
NEW = OUT / "assembly-guide.json"
PART = OUT / "key-carrier.stl"
REVISION = "R140"
AUTHOR = "GPT 6.3"
LABEL = PREVIOUS.replace("R139", REVISION)
CREDIT = f"{AUTHOR} {REVISION}"

# Y increases towards the hinge. The sleeve starts behind the OP1 lead.
# The far lip prints on the bed, at the same height as the hinge end.
LENGTH = 25.40
END = 6.10
NODES = 1
OUTER = 5.60
PHASE = -90.0
# The lower arm grips the button below the board, not the PCB hole.
TAKE_UP = 0.10
CATCH = 1.38 - TAKE_UP
OPEN = 0.57


def nose() -> M:
    """Move only the rounded-end bearing in. Preserve the push tab and root."""
    points = [(-1.15, -1.93), (1.00, -1.93), (0.85, -1.69), (0.60, -CATCH), (-0.60, -CATCH), (-1.08, -1.65)]
    return post.b.to_world(post.lane(0, points, post.CLIP_Z + 0.002, post.CLIP_Z + post.CLIP_T - 0.002))


def neck_relief() -> M:
    """Clear the 1.32 radius neck only where it passes the centre of each flat.

    Both R139 D bores had a 1.25 flat. The sides of that flat locate the
    keyed shaft. Keep those lands, curved bearings, seats and posts intact.
    """
    cut = post.cylinder(post.ROOF - 0.01, post.SEAT, post.GROOVE_R + 0.10)
    return post.b.to_world(cut.translate((*post.EYES[0], 0.0)) + cut.translate((*post.EYES[1], 0.0)))


def recipe():
    """Private R128 field, as on the R131 and R138 handles. Never change their defaults."""
    file = H / "carbon-rod-holders-r128-net-grip/grip128.py"
    spec = spec_from_file_location("short_net", file)
    g = module_from_spec(spec)
    spec.loader.exec_module(g)
    g.LENGTH, g.MID, g.NODES = LENGTH, LENGTH / 2, NODES
    g.STEP = (g.MID - END) / NODES
    g.TURN = g.HALF / g.STEP
    g.MEAN = OUTER - 0.62
    g.ACROSS = radians(1.0) * 0.5 * cos(atan(radians(g.TURN) * g.MEAN))
    # One row of diamonds either side of centre lets the contact pads
    # open locally. Align the end gables with these odd-row crossings.
    g.RING, g.GABLE = END, -(END - 1.4) / g.HALF
    g.SHOULDER, g.SWELL, g.DROP = OUTER, 0.05, 0.0
    g.WALL, g.STRAND, g.BUMP = 1.24, 1.50, 0.10
    # The short sleeve has steeper diagonals. Limit the contact plateau
    # so the rising branches still clear the rod before they diverge.
    g.LAND = 0.74
    # The deck and its short spans stiffen this sleeve vs a loose handle.
    # Aim for the handle's seating effort without a loose key platform.
    g.HOLD = 3.95
    g.WAISTS = ((-NODES, g.HOLD), (NODES, g.HOLD))
    g.INNER_EDGE, g.OUTER_EDGE = 0.26, 0.34
    g.GRID, g.TRIM = 0.215, 0.003
    return g


def source() -> M:
    data = read(PRIOR)
    assert sha(PRIOR) == read(PRIOR.parent / "fit.json")["guide"]
    name = data["modules"]["press"]["actors"]["carrier"]["file"]
    assert sha(PRIOR.parent / name) == data["sources"]["meshes_sha256"][name]
    return r108.load(PRIOR.parent / name)


def longitudinal(points: list[tuple[float, float]], start: float, stop: float) -> M:
    """A section drawn in X,Z, along the tube from start to stop."""
    return C([points]).extrude(stop - start).rotate((90, 0, 0)).translate((0, stop, 0))


def mount(body: M) -> M:
    """Keep click forces on the solid crown between the spring contacts."""
    rear = body.bounding_box()[4]
    front = rear - LENGTH
    # Remove the split jaws and the old rod lands, including the neutral
    # part of the channel. Keep the board seats, wire relief and upper ribs.
    # Remove the lower skin of the former jaw in full. Leaving it at
    # Z4.28 made two unsupported slivers under the connector-end catch.
    blank = body - box((-5.35, 6.0, -6.0), (5.35, 36.51, 4.58))
    blank -= box((-5.35, front, -6.0), (5.35, 36.51, 5.34))
    # Relieve the sides of the crown. A flat cut here would leave two
    # unsupported little shelves where the old open rings started.
    for sign in (-1.0, 1.0):
        wedge = longitudinal([(2.02, 5.3), (4.12, 5.3), (4.12, 6.30), (3.80, 6.04)], front, 36.51)
        blank -= wedge if sign == 1 else wedge.mirror((1, 0, 0))
    # The central rib spreads into the deck at both existing attachments.
    # Leave the gap above the middle of the rib open for deck support removal.
    web = longitudinal([(-1.08, 4.26), (1.08, 4.26), (2.47, 5.65), (-2.47, 5.65)], front, rear)
    web += longitudinal([(-2.47, 5.48), (2.47, 5.48), (1.91, 6.91), (-1.91, 6.91)], 36.0, rear)
    # Spread off-centre click loads across both shoulders. Keep the
    # fingers on the inside of the sleeve, away from the stiff web.
    shoulder = longitudinal(
        [(1.08, 4.26), (2.08, 3.86), (2.78, 3.80), (3.44, 5.65), (1.55, 5.50)], front, rear
    )
    web += shoulder + shoulder.mirror((1, 0, 0))
    # 'Same netting as the handles'. Place a pad opposite the deck so
    # the two nearest it straddle the solid rib instead of landing on it.
    g = recipe()
    sleeve = g.grip().rotate((0, 0, PHASE + g.HALF * (NODES % 2))).rotate((90, 0, 0)).translate((0, rear, 0))
    assert len(sleeve.decompose()) == 1 and sleeve.genus() == 1 + g.AROUND * (2 * NODES + 1)
    joined = r110.on_grid(blank + web + sleeve + nose() - neck_relief())
    print(
        "Volumes",
        body.volume(),
        blank.volume(),
        web.volume(),
        sleeve.volume(),
        "overlap",
        (web ^ sleeve).volume(),
        "assembled",
        joined.volume(),
        flush=True,
    )
    print("Net genus", sleeve.genus(), "assembly", joined.genus(), flush=True)
    print("Islands", [(p.volume(), p.bounding_box()) for p in joined.decompose()][:6], flush=True)
    assert len(joined.decompose()) == 1 and joined.volume() > 0
    return joined


def build() -> None:
    OUT.mkdir(exist_ok=True)
    body = mount(source())
    r110.tight("Long_Hinge_Holder", body)
    r108.save(PART, body)
    update_guide(PRIOR, NEW, REVISION, LABEL, {"carrier": PART})


def update_guide(prior, target, revision, label, changes):
    """Keep all views and grip trials bound to the same assembly."""
    doc = derive(prior, target.parent, revision, changes, read(prior)["print_components"])
    for module in doc["modules"].values():
        if "carrier" in module["actors"]:
            module["status"] = label
    # The comparison grips have nested modules outside the main actor list.
    files = doc["sources"]["meshes_sha256"]
    for trial in doc["gripTrials"]:
        for actor in trial.get("module", {}).get("actors", {}).values():
            for key in ("file", "morphFile"):
                if key in actor:
                    src = (prior.parent / actor[key]).resolve(strict=True)
                    actor[key] = os.path.relpath(src, target.parent)
                    files[actor[key]] = sha(src)
    target.write_text(json.dumps(doc, separators=(",", ":"), allow_nan=False) + "\n")
    print("Guide", sha(target), flush=True)


if __name__ == "__main__":
    if "--register" in sys.argv:
        assert read(OUT / "fit.json")["guide"] == sha(NEW)
        assert read(H / "carbon-rod-holders/assembly/catalog.json")["current"] in ("r139", "r140")
        register_assembly(NEW, "r140", LABEL, make_current=True, group_keys=True)
    else:
        build()
