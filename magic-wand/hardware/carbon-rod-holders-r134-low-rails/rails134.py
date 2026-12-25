"""R134. Sliding battery pockets with a fixed end. +Y prints down."""
from design129 import PRIOR, RISE, hinge_frame, two
from design125 import Scene, box, mf
from rails133 import shoulders, CELL as OLD, INNER

# Bring the blind end in. The opposite end stays open so a longer pack
# can project and its leads never have to squeeze past a transverse pin.
END, MOUTH = -12.1, 13.6
DROP, RETREAT = 1.20, .25
CELL = (END + .25 + 13.5, OLD[1] + RETREAT, OLD[2] - DROP)
MID = CELL[2]
REAR_LAND = 9.00


def plan(turn, z0, z1, inset=0.):
    # The wide part of the lever drops in between the front edges. Reach
    # inward alongside its narrower barrel to engage a shorter cell.
    edge = [(12.1,27.), (INNER,28.5), (INNER,turn),
            (REAR_LAND,turn+INNER-REAR_LAND), (REAR_LAND,43.), (18.,43.), (18.,27.)]
    area = mf.CrossSection([edge[::-1]])
    if inset:
        area = area.offset(-inset, mf.JoinType.Round, 2., 32)
    return two.pair(area.extrude(z1-z0).translate((0,0,z0)))


def pockets():
    floor, roof = 36.40, 33.35
    # Keep the proven rail section, including the original entry flare and
    # rounded corners, by joining two overlapping lengths of the parent shell.
    shift = (0.,RISE,MID-two.CELL_AT[2])
    source = two.holder().translate(shift)
    left = END-two.SLOT[0][0]
    right = MOUTH-two.BODY[1][0]
    ends = (source.translate((left,0,0)) ^ box((-17,26,17),(1,44,29)))
    ends += source.translate((right,0,0)) ^ box((-1,26,17),(17,44,29))
    y0,y1 = CELL[1]-6.15,CELL[1]+6.15
    z0,z1 = MID-2.20,MID+2.20
    opening = two.cell_space().translate((right,shift[1]+RETREAT,shift[2]))
    ends -= opening ^ box((END,26.,16.),(21.,43.,29.))
    # Ease the edges that face the exposed pouch. Leave both end walls full.
    ends ^= plan(floor,17.,MID+.05) + plan(roof,MID-.05,29.)
    for inset,grow in ((.15,.40),(.35,.25),(.60,.12)):
        ends -= box((END+.10,y0,z0-grow),(MOUTH+.1,y1,MID))-plan(floor,17.,MID+.1,inset)
        ends -= box((END+.10,y0,MID),(MOUTH+.1,y1,z1+grow))-plan(roof,MID-.1,29.,inset)
    return ends


def make():
    frame = hinge_frame(Scene(PRIOR,'pin_hinge').at('carrier'))
    supports = shoulders() ^ box((-14.,25.,9.),(14.,43.,MID-2.68))
    return dict(carrier=frame+supports+pockets())
