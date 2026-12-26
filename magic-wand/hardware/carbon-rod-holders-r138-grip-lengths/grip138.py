"""One row of open, rounded rests on the R131 comb's rotatable sleeve.

Print coordinates in mm. Z+ is towards the keys. Each pair shares the
same three seats, rod contacts and lower lip. The fourth rest is an upper
locator. There is no second row on the palm side.
"""
from math import atan, degrees, hypot, sqrt
from pathlib import Path
import sys
import numpy as np

HERE = Path(__file__).resolve().parent
H = HERE.parent
sys.path.extend(str(p) for p in sorted(H.glob('carbon-rod-holders-r*')))
from grip131 import Grip, GRIPS, join, CLIMB

OUT = HERE / 'exports'
BASE = GRIPS['comb'].length
# One extra 12 mm step per size. Keep R131's end rings, with an extra
# row at each end on the longest trial so the diamonds stay short.
SIZES = ((BASE, 5), (BASE+12., 5), (BASE+24., 7))
RISE = .95
ANGLE = round(degrees(atan(RISE)), 2)
TIP = 28.
CURL = 20.
HALF = 2.70
PAD = 5.30


def bottom(x, y, z):
    """Continuous underside and upturned toe, without an end wall.

    The rounded nose turns up past the pad of the finger. A capsule on a
    second axis gives a convex underside even at the end. Avoid a hook
    over the finger and blend at the change of slope.
    """
    q = max(abs(y) - (PAD-HALF), 0.)
    level = z - (HALF-.18)
    along = x - CURL
    end = TIP - HALF - CURL
    t = min(end, max(0., (along + RISE * level)/(1.+RISE**2)))
    flat = HALF - hypot(max(along, 0.), q, level)
    up = HALF - hypot(along-t, q, level-RISE*t)
    return min(join(flat,up), x-3.8, hypot(x,y)-5.1)


class Handle(Grip):
    def __init__(self, length, nodes, count):
        key = f'R138_{count}x{int(length)}'
        end = 6.90 if nodes == 7 else 6.50
        step = (length-2*end)/(2*nodes)
        low,high = nodes-2, nodes+2
        middle = (length-85.)/12.
        # Use a wider pair of open spaces as the handle grows. The top
        # nib is short enough to leave the three release paths unchanged.
        tip = 15.4 + 1.4*min(middle,1.)
        z = (18.55+2.4*middle, 46.+6.*middle+0.85*(nodes-5), length-11.8-1.4*middle)
        fingers = {n:(x,h,16.,22.,out) for n,x,h,out in
                   zip(('little','ring','middle'),(17.1,19.0 if nodes==7 else 17.7,18.5),z,(max(22.85,z[0]),z[1],z[2]))}
        super().__init__(key, f'{count} rests, {length:g} mm', step, nodes, fingers,
                         risers=((low,2.65,tip),(high,2.65,tip)),end=end)
        self.count = count
        self.reach = TIP
        self.ceiling = self.length+2.
        # Start each filled diamond on the existing crossing. A wider
        # extension started below it and left isolated material in Studio.
        self.root_margin=.67
        self.r130.WIDE=4.4
        self.r130.FLARE=.44
        self.shelves = [(h-.75,c,w,tip,6.88) for h,c,w,tip,_ in self.shelves]
        if count == 4:
            self.shelves.append((length-4.80,CLIMB,2.55,12.1,5.35))
        # A slightly different sampling pitch keeps the long net's inner
        # turns distinct when the assembly STL is rounded to float32.
        self.net.GRID=.307 if nodes==7 else .30

    def field(self,x,y,z):
        solid=super().field(x,y,z)
        if x<3. or z>13. or abs(y)>PAD+1.:
            return solid
        return join(solid,bottom(x,y,z))

    def way_out(self, name):
        x,z,_,_,out=self.fingers[name]
        if name=='little':
            return [(x,z),(22.,out),(48.,out)]
        return [(x,z),(48.,z)]


TRIALS = {g.key:g for length,nodes in SIZES for g in
          (Handle(length,nodes,n) for n in (3,4))}
