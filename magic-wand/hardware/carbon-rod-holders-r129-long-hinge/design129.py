"""Two lower keys on the long DFRobot hinge. All coordinates in fitted mm."""
from pathlib import Path
import numpy as np
import design127 as two
from design125 import NEW as PRIOR, Scene, box, mf, M, r108, r110, solid

OUT = Path(__file__).resolve().parent/'exports'
GUIDE = OUT/'assembly-guide.json'
# Keep the cell across the rod. Its whole pouch is past the top edge of
# the black board, on the other side of the rod from the moving paddle.
RISE = 10.20
OFFSET = .30
CELL = (two.CELL_AT[0], two.CELL_AT[1]+RISE, -two.CELL_AT[2]-OFFSET)
FILES = dict(carrier='key-carrier.stl', gate='cell-stop.stl')


def hinge_frame(old):
    # Leave the lower two sockets, finger rests and OP1 entry intact.
    # Keep the rear rod grip at its long-holder location.
    front = two.lower_row(old) ^ box((-36,-22,-7),(36,24.26,22))
    front += two.wings()
    # Reuse the long holder's actual bearing, stop ears, barrel relief,
    # clip seat, rod grip and both guides. No material from the upper keys.
    end = old ^ (box((-13.7,25.0,6.40),(13.7,43.,18.)) +
                 box((-5.9,23.9,-6.),(5.9,36.5,8.6)))
    # Close the inherited hairline in the deck at X=12.70, under the
    # slide. Keep the actual running surface and both hinge cheeks.
    end -= two.pair(box((12.35,24.,11.17),(14.,26.6,14.)))
    end -= two.pair(box((12.35,24.,6.),(14.,36.5,11.18)))
    end += two.pair(box((11.8,25.,7.28),(13.67,36.97,10.97)))
    # Remove the two thin lips left by the old outer shoulders. These
    # start in mid-air on layers 39 and 40 when the old wings are absent.
    end -= two.pair(box((11.60,32.6,11.15),(14.,36.6,13.1)))
    end += two.pair(box((11.7,31.55,10.6),(13.68,33.1,11.21)))
    # Follow the sides of the paddle. Stay clear of its two lift loops and
    # the cap withdrawal path. Tie both switch plates into the stop ears.
    rails = two.pair(box((11.05,16.,8.10),(13.7,26.,11.10)))
    ties = two.pair(M.batch_hull([
        box((11.05,16.,7.25),(16.1,18.,10.95)),
        box((11.05,24.9,7.25),(13.7,26.,10.95))]))
    # Blend into the existing rounded ends, clear of the OP1 cable.
    ties += two.strut([(-9.6,23.,5.9),(-12.25,25.35,7.95)],1.28)
    ties += two.strut([(12.95,19.8,5.95),(12.55,22.2,8.6)],1.22)
    return front+end+rails+ties


def carrier(old):
    frame = hinge_frame(old)
    # Two continuous ribs run down past the tube. The metal hinge pin
    # and slide stay accessible from the side, the stop from underneath.
    rib = two.side([(27.9,-5.91),(27.9,1.2),(33.3,7.6),(42.05,7.6),
                    (42.05,-5.91)][::-1],11.05,13.55)
    return (frame+two.pair(rib)+sleeve(two.holder())
            -sleeve(two.cell_space())-stop_bore())


def sleeve(part):
    return part.mirror((0,0,1)).translate((0,RISE,-OFFSET))


def stop_bore():
    profile = mf.CrossSection.batch_hull([mf.CrossSection.circle(.97,48),
        mf.CrossSection.square((.3,.3),True).translate((0,-1.28))])
    return sleeve(profile.extrude(12.).translate((*two.STOP,3.)))


def build():
    OUT.mkdir(exist_ok=True)
    ref = Scene(PRIOR,'pin_hinge')
    shapes = dict(carrier=carrier(ref.at('carrier')),gate=sleeve(two.cell_stop()))
    for key,shape in shapes.items():
        body = solid(shape)
        print(key, np.round(body.bounding_box(),3), round(body.volume(),2), flush=True)
        assert len(body.decompose())==1 and body.status()==mf.Error.NoError, key
        r110.tight(key,body)
        r108.save(OUT/FILES[key],body)


if __name__=='__main__':
    build()
