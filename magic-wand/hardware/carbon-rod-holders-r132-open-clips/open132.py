"""R132. Open slide-on clips for the R125 touch-board studs. Local axes are
centred on the stud at the board face, mm. +Y points towards the hinge."""
import numpy as np
from design125 import CX, CY, TOP, HEAD, mf, box, r110

THICK = 1.40                  # seven flat layers; 0.32 below the stud heads
INNER = .88                   # arms clear the 0.79 half-width neck by 0.09
BITE = .59                    # each lip hooks 0.20 behind the neck
LAND = (1.26, 1.50)           # narrowest part of the lips
SLOPE = .92                   # the lips start closing here
STOP = -.56                   # ledges meet the flat back of the stud
BACK, FRONT = -3.90, 2.02
ROOT = -2.60                  # the arms start to bend about here
MOUTH = (2.30, 1.298)         # the lead-in, drawn on past the front edge

# Half width of the neck along Y, copied from the stem in design125.posts().
STUD_Y, STUD_X = [-.50, .86, 1.15, 1.26], [.79, .79, .54, .38]


def mirrored(right):
    """Close a right-hand outline, listed from back to front, about X=0."""
    return mf.CrossSection([right + [(-x, y) for x, y in right[::-1]]])


def plan():
    # The wider tail gives a fingernail two small shoulders to pull on.
    # Each arm tapers forward, which spreads the bend along its length.
    body = mirrored([(2.30, BACK), (2.30, -2.75), (1.98, -2.75),
                     (1.80, LAND[0]), (1.80, FRONT)])
    smooth = lambda s, r: s.offset(r, mf.JoinType.Round, 2., 32)
    body = smooth(smooth(smooth(body, -.25), .37), -.12)
    # Run the slot well behind the stud. The rounded end avoids a sharp
    # corner where the arms bend.
    turn = [(INNER - .45 + .45 * np.cos(a), -2.35 + .45 * np.sin(a))
            for a in np.linspace(-np.pi / 2, 0, 13)]
    # Two ledges stop the clip against the stud. The lips follow the taper
    # on its far side, so a deliberate pull can open them again.
    gap = mirrored(turn + [
        (INNER, -1.26), (.48, -.86), (.48, STOP), (INNER, STOP),
        (INNER, SLOPE), (BITE, LAND[0]), (BITE, LAND[1]),
        (MOUTH[1], MOUTH[0])])
    return body - gap


def clip():
    """The relaxed, printed shape. Left and right are identical."""
    made = r110.on_grid(plan().extrude(THICK))
    assert made.status() == mf.Error.NoError and len(made.decompose()) == 1
    return made


def bend(y):
    """Sideways movement along an arm, relative to its lip."""
    q = np.maximum((np.asarray(y, float) - ROOT) / (LAND[0] - ROOT), 0.)
    return np.where(q < 1., 1.5 * q**2 - .5 * q**3, 1.5 * q - .5)


def flexed(spread):
    """Check shape only: the clip with each lip opened by spread."""
    if spread <= 0:
        return clip()

    def move(points):
        p = np.array(points, float)
        p[:, 0] += np.sign(p[:, 0]) * spread * bend(p[:, 1])
        return p
    return clip().refine_to_length(.20).warp_batch(move)


def opening(offset, clear=.01):
    """Spread needed per lip with the clip at this Y offset from its seat."""
    y = np.unique(np.r_[np.linspace(-.50, 1.26, 353), STUD_Y])
    at = y - offset
    use = (at > SLOPE) & (at <= FRONT)
    if not use.any():
        return 0.
    slot = np.interp(at[use], [SLOPE, *LAND, MOUTH[0]],
                     [INNER, BITE, BITE, MOUTH[1]])
    need = np.interp(y[use], STUD_Y, STUD_X) + clear - slot
    return max(0., float((need / bend(at[use])).max()))


def travel(t):
    """Straight slide towards the hinge. Removal is the same path reversed."""
    pose = np.eye(4)
    pose[1, 3] = -8. * (1. - t)
    return pose


def check(bar, board, side):
    """Pass the seated bar and board in world coordinates; side is -1 or 1."""
    to_stud = (-side * CX, -CY, -TOP)
    bar, board = bar.translate(to_stud), board.translate(to_stud)
    hit = lambda shape, other: float((shape ^ other).volume())
    rest = clip()
    seated = max(hit(rest, bar), hit(rest, board))
    assert seated < 2e-5, seated
    # The arms open only as far as the lips need. Everything else must
    # already be clear along the whole route.
    peak = worst = 0.
    for y in np.r_[np.linspace(-8., -2.4, 57), np.linspace(-2.4, 0., 121)]:
        spread = opening(y)
        shape = flexed(spread).translate((0, y, 0))
        peak = max(peak, spread)
        worst = max(worst, hit(shape, bar), hit(shape, board))
    assert worst < 2e-4 and peak < .24, (worst, peak)
    # Relaxed, it must catch under the heads and behind the neck. The
    # ledges must also stop it going too far towards the hinge.
    lift = hit(rest.translate((0, 0, .50)), bar)
    pull = hit(rest.translate((0, -.50, 0)), bar)
    push = hit(rest.translate((0, .20, 0)), bar)
    assert lift > .04 and pull > .08 and push > .04, (lift, pull, push)
    return dict(seated_overlap_mm3=seated, path_overlap_mm3=worst,
                peak_spread_per_lip_mm=round(peak, 3),
                under_head_play_mm=round(HEAD - THICK, 3), lift_catch_mm3=lift,
                pull_catch_mm3=pull, push_stop_mm3=push,
                physical_fit_verified=False)
