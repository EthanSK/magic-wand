"""R96: the connector-end OP1 post, half as tall. Only that one post changes. Board frame and
units as R92 and R93 (u across the OP1 board, v along it toward the white connector, z up, mm).

Ethan, with R95 fitted, about the hood on the DFRobot paddle: "the outline of the thing that
wraps around the clicky plastic bit is like hitting against that top bit. So that's before it
clicks ... just make the cylinder there ... thinner, shorter. It can just be like almost like
maybe like half of its current height. Because it doesn't need to like stick out so much".
He took only that top post out and the click was perfect.

So the post through the board's hole nearest the white connector stands 1.50 mm above the
seat instead of 3.00. From the top of the thickest board down it is R93's post: the 4.70 mm
ring in the board's hole, the root cone, flange, D-shaped journal, snap groove and button,
the flat toward the connector and the recessed seam. It goes into the holder Ethan has, in
place of the tall one. The other post, the holder and the paddle are not touched.

Not run, sliced or fitted here. — Claude Fable 5.2"""
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "carbon-rod-holders-r93-op1-cleanup"))
import design93 as r93  # noqa: E402

r92, base, b, mf = r93.r92, r93.base, r93.b, r93.mf

# Kept from R93 under the same names, for the scripts that place and measure a post.
EYES, SEAT, R, NAMES = r93.EYES, r93.SEAT, r93.R, r93.NAMES
SEAM_FLATS, POST_LEAD, BUTTON_Z = r93.SEAM_FLATS, r93.POST_LEAD, r93.BUTTON_Z

TOP = 1                                  # OP1_Connector_End_Post at (-0.15, 11.25): the one the paddle's hood met
# Ethan: "maybe like half of its current height". R93's stood 3.00 above the seat. By arithmetic, at 0.20 mm layers
# from the button this is 36 layers and prints 1.55 above the seat; R93's 3.00 printed 2.95.
TOP_POST_HEIGHT = 1.50
HEIGHTS = (r93.HEIGHTS[0], TOP_POST_HEIGHT)      # rounded end 3.00 as R93, connector end 1.50
# Ethan: "thinner, shorter". Shorter is the rise. Thinner is only the tip that stands clear of the board: R93's own
# lead, 4.70 tapering to 3.94 over the top 0.44. The ring in the board's hole stays 4.70, or it would stop locating the board.
LEAD_INSET = 0.38                        # design92.post: how far the lead comes in, on radius
# The full 4.70 mm ring, above the seat: from the end of design92's root cone to the foot of the lead. 0.36 to 1.06.
RING = (0.36, TOP_POST_HEIGHT - POST_LEAD)
BOARD_THICKNESS = base.footprint.THICKNESS_INTERVAL      # 0.60 to 1.00, nominal 0.80 (reference87: reconstructed, not Ethan's board measured)
# "It doesn't need to stick out so much", but it still locates the board. So the ring must fill the hole of even the
# thickest board, as R93's does. That sets the floor for the rise: 1.00 of board plus the 0.44 lead. 1.50 is 0.06 above it.
assert RING[1] >= BOARD_THICKNESS[1], (RING, BOARD_THICKNESS)


def _r92_post(rise: float) -> mf.Manifold:
    """design92.post() for the connector end, run at another rise above the seat. That recipe reads
    its rise from design92.HEIGHTS, so the table is stood in for during this one call and put back
    however the call ends. Nothing else in R92 or R93 is touched."""
    plain = r92.HEIGHTS
    r92.HEIGHTS = (plain[0], float(rise))
    try:
        return r92.post(TOP)
    finally:
        r92.HEIGHTS = plain


def post(index: int) -> mf.Manifold:
    """Either locating post, board frame. The rounded-end post is R93's own solid. The connector-end
    post is the one Ethan wants shorter: R93's post with everything above a new lead at 1.50 taken
    off (checks() proves it is that and nothing else). It is built by R92's own stack of cylinders
    rather than by cutting the finished post, so no new cut face lies on an old one, and the seam
    recess and the connector-side flat are cut through the new lead exactly as through the old."""
    return _r92_post(TOP_POST_HEIGHT) if index == TOP else r93.post(index)


def print_shapes() -> dict:
    """The one part to print, assembly frame: the short connector-end post, upright on its button
    as R93's printed. The rounded-end post already fitted stays; it is not reprinted."""
    return {NAMES[TOP]: b.to_world(post(TOP))}


def checks() -> dict:
    """What the header promises, as arithmetic on the old and new solids (board frame)."""
    donor, short, (u, v) = r93.post(TOP), post(TOP), EYES[TOP]
    box, low = short.bounding_box(), donor.bounding_box()[2]
    assert abs(box[5] - (SEAT + TOP_POST_HEIGHT)) < 1e-4 and abs(box[2] - low) < 1e-4, box
    kept = donor ^ b.box(u - 4, u + 4, v - 4, v + 4, 0.0, SEAT + RING[1])       # R93's post up to where the ring now ends
    new = float(short.volume() - (short ^ donor).volume())                   # plastic R93's post did not have: none
    lost = float(kept.volume() - (kept ^ short).volume())                    # R93's plastic missing up to there: none
    assert abs(new) < 0.01 and abs(lost) < 0.01, (new, lost)
    proud = {t: round(TOP_POST_HEIGHT - t, 2) for t in (BOARD_THICKNESS[0], base.footprint.THICKNESS, BOARD_THICKNESS[1])}
    return dict(part=NAMES[TOP], hole_uv_mm=EYES[TOP], rise_above_seat_mm=dict(r93=r93.HEIGHTS[TOP], r96=TOP_POST_HEIGHT),
                top_z_mm=round(float(box[5]), 3), full_ring_above_seat_mm=RING, ring_diameter_mm=2 * R,
                tip_diameter_mm=round(2 * (R - LEAD_INSET), 2), proud_of_board_by_thickness_mm=proud,
                volume_mm3=dict(r93=round(float(donor.volume()), 3), r96=round(float(short.volume()), 3)),
                new_plastic_mm3=round(new, 6), r93_plastic_missing_below_ring_end_mm3=round(lost, 6),
                rounded_end_post="design93.post(0), unchanged", physical_fit_verified=False)


if __name__ == "__main__":
    print(checks())
    models = HERE / "exports" / "models"
    models.mkdir(parents=True, exist_ok=True)
    for name, shape in print_shapes().items():
        b.save_closed(models / f"{name}.stl", shape)
