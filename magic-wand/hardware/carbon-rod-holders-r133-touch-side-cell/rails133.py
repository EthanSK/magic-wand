"""R133 battery rails on the hinge shoulders, thumb side. Fitted mm.

Two short pockets hold the ends of the cell. The middle stays open so the
paddle, board and wires still lower straight down between them.
Trial geometry. Print +Y down like the rest of the holder.
"""
from design129 import PRIOR, RISE, OFFSET, hinge_frame, stop_bore, two
from design125 import Scene, box, mf

# R127's pocket and stop, raised over the hinge. A cell resting on the pocket
# floor is still above the board edge when the paddle is at its lift stop.
LIFT = 15.70
CELL = (two.CELL_AT[0], two.CELL_AT[1]+RISE, two.CELL_AT[2]+LIFT)
MID = CELL[2]
INNER = 11.40        # the touch board is 11.0 wide each side and must never rub
LIP = 9.20           # behind the wide part of the paddle the rails reach further in
FLOOR = 36.30        # the floor steps in here, clear of the paddle swung open
ROOF = 32.10         # the roof can step in sooner
OUTER = 13.40        # level with the ears of the lift stop


def plan(turn, z0, z1, inset=0.):
    """Where the rails may be, seen from the thumb. The front corners lean
    away from the board edge. Each step in is 45 degrees, so it prints."""
    edge = [(12.1, 27.), (INNER, 28.5), (INNER, turn), (LIP, turn+INNER-LIP),
            (LIP, 43.), (18., 43.), (18., 27.)]
    area = mf.CrossSection([edge[::-1]])
    if inset:
        area = area.offset(-inset, mf.JoinType.Round, 2., 32)
    return two.pair(area.extrude(z1-z0).translate((0, 0, z0)))


def pockets():
    """The cell slides in from the right. Walls front and back take the swing."""
    raised = (two.holder()-two.cell_space()).translate((0, RISE, LIFT))
    ends = raised ^ (plan(FLOOR, 20., MID+.05)+plan(ROOF, MID-.05, 29.))
    (_, y0, z0), (_, y1, z1) = two.SLOT
    y0, y1, z0, z1 = y0+RISE, y1+RISE, z0+LIFT, z1+LIFT
    # Ease the inner edges. The pouch may lean here and must not meet a corner.
    for inset, grow in ((.15, .40), (.35, .25), (.60, .12)):
        ends -= box((-13.6, y0, z0-grow), (13.6, y1, MID))-plan(FLOOR, 20., MID+.1, inset)
        ends -= box((-13.6, y0, MID), (13.6, y1, z1+grow))-plan(ROOF, MID-.1, 29., inset)
    return ends


def shoulders():
    """Stand each pocket on its bearing block and deck. The front slopes back
    above the lift stop grip, leaving room for a finger to pull it."""
    body = two.side([(31.85, 10.8), (42.05, 10.8), (42.05, 21.2), (27.9, 21.2),
                     (27.9, 21.1), (31.85, 17.15)], LIP, OUTER)
    # The hinge pin slides through here from the right and is pushed out from
    # the left. The window narrows toward the click end to close unsupported.
    window = two.side([(34.9, 10.4), (40.9, 10.4), (40.9, 15.7), (34.9, 15.7),
                       (33.1, 13.9), (33.1, 12.2)], LIP-.1, OUTER+.1)
    return two.pair(body-window) ^ plan(FLOOR, 10., 22.)


def make():
    frame = hinge_frame(Scene(PRIOR, 'pin_hinge').at('carrier'))
    # R129 turned the stop over to go in from behind. Turn it back again.
    bore = stop_bore().mirror((0, 0, 1)).translate((0, 0, LIFT-OFFSET))
    return dict(carrier=frame+shoulders()+pockets()-bore,
                gate=two.cell_stop().translate((0, RISE, LIFT)))
