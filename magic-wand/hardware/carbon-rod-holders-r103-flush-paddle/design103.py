"""R103. A level lower thumb surface and stronger openings for the removable lift stop.
The upper gold touch area remains experimental. Coordinates in the R100 assembly frame, mm.
"""
from pathlib import Path
import json
import sys
import numpy as np

HERE = Path(__file__).resolve().parent
OUT = HERE / "exports"
MODELS = OUT / "models"
sys.path.insert(0, str(HERE.parent / "carbon-rod-holders-r100-raised-touch-hinge"))
import design100 as base

mf, b = base.mf, base.b
# The white connector faces down. Use the flat OUTER electrode (Z 20.97).
# The PCB ends at Y 1.8305 and should seat directly on the old plane.
FACE = 20.97
EDGE = 1.29
X = (8.36, 10.33)    # within both old pockets, even on a previously printed R100
Y = (26.48, 32.32)
Z = (9.69, 15.67)
OPEN_Y = (27.75, 31.05)
OPEN_Z = (10.85, 13.26)  # preserve the lower capture face, free the downstroke above it
FRONT_RELIEF = 9.25       # laterally clear the DFR two-post bar as it seats from below


def rounded_ring(x0, x1, y0, y1, radius):
    return np.array([(x + radius*np.cos(a), y + radius*np.sin(a))
                     for i,(x,y) in enumerate([(x1-radius,y1-radius), (x0+radius,y1-radius),
                                               (x0+radius,y0+radius), (x1-radius,y0+radius)])
                     for a in np.linspace(i*np.pi/2,(i+1)*np.pi/2,10)])


def lip():
    # Ethan clicks low as well as high. Blend the lower press area to the gold
    # face only ahead of the PCB. The underside and actual click bump stay put.
    edge_radius = .68
    cloud = []
    for angle in np.linspace(0, np.pi/2, 7):
        inset = edge_radius*(1-np.cos(angle))
        ring = rounded_ring(-9.67+inset, 9.67-inset, -8.30+inset, EDGE-inset, 2.14-inset)
        cloud.extend((x,y, FACE-edge_radius + edge_radius*np.sin(angle)) for x,y in ring)
        if not angle:
            cloud.extend((x,y, 19.005) for x,y in ring)
    return mf.Manifold.hull_points(np.array(cloud))


def windows():
    # The break was in one of these two slots. More width carries force into the
    # rails, radiused inside corners remove sharp notches, and the long bottom
    # bridge has a continuous section on both sides of the opening.
    rib = b.box(*X, *Y, *Z)
    radius = .24
    loop = rounded_ring(*OPEN_Y, *OPEN_Z, radius)
    opening = mf.CrossSection([loop]).extrude(X[1]-X[0]+1).transform(
        [[0,0,1,X[0]-.5], [1,0,0,0], [0,1,0,0]])
    # Keep the lead-in to the neighbouring post bar. Stop at the window
    # rather than leaving a thin shard at the front inside corner.
    relief = b.box(X[0]-.2, FRONT_RELIEF, Y[0]-.2, OPEN_Y[0]+.08, Z[0]-.2, Z[1]+.2)
    return base._both(rib - opening - relief)


def cradle():
    # Reuse the exact R100 pivot, beams, switch roof and pin. Replace both
    # original window walls as a unit. Only remove their free-standing portion.
    original = base.paddle()
    free = base._both(b.box(8.55,10.09,26.60,32.19,9.60,14.75))
    return base._join(base._join(original - free, windows()), lip())


def bar():
    # Preserve the grip, guide fit, original lock shoulders and holding height.
    # A short flat on each shoulder lets the 0.4 mm nozzle follow the catch.
    # The previous pointed profile lost almost all of its catch in the slice.
    # The longest lead-in starts on the bevel, with both tips blunt.
    y0,y1=base.BAR_Y
    z0,z1=base.BAR_Z
    nose=-base.BAR_REACH-.55
    mid=(y0+y1)*.5
    stock=b.box(nose,base.HEAD['x'][0]+.30,y0,y1,z0,z1)
    finger=b.box(*base.HEAD['x'],*base.HEAD['y'],*base.HEAD['z'])
    gap=b.box(nose-.5,-base.EAR_X[0]+2.50,mid-.30,mid+.30,z0-.2,z1+.2)
    shoulder=b.prism_xy([(nose+.19,y1-.19), (-base.EAR_X[1]-.46,y1+.21),
                         (-base.EAR_X[1]-.17,y1+.21),(-base.EAR_X[1]-.02,y1-.02)],z0,z1)
    chamfer=b.prism_xy([(nose-.1,y0-.1),(nose+.44,y0-.1),(nose-.1,y0+.53)],z0-.1,z1+.1)
    opposite=lambda s:s.mirror((0,1,0)).translate((0,2*mid,0))
    return ((stock + shoulder + opposite(shoulder)) - gap - chamfer - opposite(chamfer)) + finger


if __name__ == '__main__':
    MODELS.mkdir(exist_ok=True,parents=True)
    facts={}
    for name,shape in [('Touch_Paddle',cradle()),('Lift_Stop_Bar',bar())]:
        pieces=shape.decompose()
        print(name,shape.status(),len(pieces),shape.bounding_box(),shape.volume(),flush=True)
        assert shape.status()==mf.Error.NoError and len(pieces)==1
        path=MODELS/(name+'-assembly.stl')
        b.save_closed(path,shape)
        facts[name]=dict(volume_mm3=round(shape.volume(),4),bounds=shape.bounding_box())
    (OUT/'parts.json').write_text(json.dumps(facts,indent=2)+'\n')
