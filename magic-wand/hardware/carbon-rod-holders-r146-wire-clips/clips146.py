"""Underside of the two-key carrier, in fitted mm. GPT-6.3 Astra.

The hinge is at +Y. In the printer the first layer is at that end. Each
staggered hook grows from the solid deck, never from the moving rod springs.
"""
from pathlib import Path
import sys
import numpy as np

HERE = Path(__file__).resolve().parent
H = HERE.parent
sys.path.extend(str(p) for p in sorted(H.glob("carbon-rod-holders-r*")))
from design140 import r108, r110, M, C, PART as DONOR
from design137 import mf

OUT = HERE / "exports"
PART = OUT / "key-carrier.stl"
NEW = OUT / "assembly-guide.json"
[PRIOR] = H.glob("carbon-rod-holders-r145-*/exports/assembly-guide.json")
REVISION = "R146"
CREDIT = f"GPT 6.3 {REVISION}"
# The old flat deck is 7.27 above the rod axis. Wire clearance is measured
# to the *insulation*, not the 30 AWG copper core.
DECK = 7.27
INNER = 9.76
WIDTH = 2.32
HEIGHT = 1.98
GATE = 1.28
WALL = 1.32
SHELF = 1.18
LIP = 1.03
ROUND = 0.22
GROWTH = 1.10
# Y at spine start and last section, X direction of the opening.
STATIONS = ((41.24, 35.16, 1), (31.90, 25.90, -1))


def contour():
    # Local U goes from the stem to the lip, V down into the free space
    # under the deck. Ease the leading edge and roots on both sides.
    foot = HEIGHT + SHELF
    line = [(-WALL, -.46), (.22, -.46), (.22, -.02), (0, .25),
            (0, HEIGHT), (WIDTH, HEIGHT), (WIDTH, GATE),
            (WIDTH + LIP, GATE), (WIDTH + LIP, foot),
            (-WALL, foot), (-WALL, .36), (-WALL-.21, -.03)]
    c = C([line])
    for r in (-ROUND, 2*ROUND, -ROUND):
        c = c.offset(r, circular_segments=36)
    return c


def grown(c, length):
    """Grow each course round the cable, rather than diagonally through it.

    Approximate distance round the two inner corners by tangent planes.
    The longer return at the mouth must start on the previous layer of
    shelf, not as a floating line. T is height above this hook's first line.
    """
    def front(shape, u, v, when, angles):
        for a in angles:
            x, y = np.cos(a), np.sin(a)
            shape = shape.trim_by_plane((-x, -y, GROWTH), (when - x*u - y*v) / np.hypot(1., GROWTH))
        return shape

    whole = c.extrude(length)
    # Keep the broad spine tied into the flat deck. Round over the outer
    # edge at the key end too, where a loose lead could rub across it.
    whole = whole.trim_by_plane((0, -1, -1), -(length+SHELF+HEIGHT-.32) / 2**.5)
    whole = whole.trim_by_plane((-1, 0, -1), -(length+WIDTH+LIP-.40) / 2**.5)
    stem = whole.trim_by_plane((-1, 0, 0), 0)
    stem = stem.trim_by_plane((0, -1, GROWTH), 0)
    # Merge the flared root into the deck without projecting a second wall
    # into the passage at the beginning of the ramp.
    neck = whole.trim_by_plane((0, -1, 0), -.39)
    neck = neck.trim_by_plane((0, -1, GROWTH), 0)
    pad = whole.trim_by_plane((1, 0, 0), 0).trim_by_plane((0, 1, 0), .55)
    pad = front(pad, 0, HEIGHT, HEIGHT, np.linspace(0, np.pi/2, 6))
    # Avoid splitting exactly along the vertical inner face of the lip.
    split = WIDTH - .14
    turn = pad.trim_by_plane((1, 0, 0), split)
    turn = front(turn, WIDTH, HEIGHT, HEIGHT+WIDTH, np.linspace(0, -np.pi/2, 6))
    corner = pad.trim_by_plane((-1, 0, 0), -split)
    return (stem + neck + corner + turn).simplify(.0001)


def gate(start, end, way):
    # Reflect all dimensions together for the key-end hook. Both seats
    # carry the SAME two wires, side by side, in a straight line.
    x = INNER if way > 0 else INNER + WIDTH
    m = grown(contour(), start-end)
    return m.transform(np.array([[way, 0., 0., x], [0., 0., -1., start], [0., -1., 0., DECK]]))


def clips():
    # Back just the open portion of the key-end keeper, using the existing
    # rear land and outer spar. No shelf across the central cable opening.
    y0 = STATIONS[-1][1]
    area = C.square((3.50, 33.56-y0)).offset(.24, circular_segments=24)
    # Recess the backing into the original skin slightly. Its triangulated
    # underside straddles the nominal deck plane by a few microns.
    backing = area.extrude(1.04).translate((8.44, y0+.50, DECK+.04))
    left = backing + gate(*STATIONS[0]) + gate(*STATIONS[1])
    return left + left.mirror((1, 0, 0))


def build():
    OUT.mkdir(exist_ok=True)
    base = r108.load(DONOR)
    add = clips()
    for station in STATIONS:
        hook = gate(*station)
        print("hook",station, "volume",hook.volume(),"deck overlap", (hook^base).volume())
        assert hook.status() == mf.Error.NoError and len(hook.decompose()) == 1
        assert (hook^base).volume() > 2.
    body = base + r110.on_grid(add)
    r110.tight("wire clips", body)
    assert len(body.decompose()) == 1 and np.allclose(body.bounding_box(), base.bounding_box())
    r108.save(PART, body)
    result = r108.load(PART)
    # fit146 verifies the local volume and guards the unchanged body.
    assert 0 < result.volume()-base.volume() < 200.
    print("volume", base.volume(), "to", result.volume(), "added", result.volume()-base.volume())
    return result


if __name__ == "__main__":
    build()
