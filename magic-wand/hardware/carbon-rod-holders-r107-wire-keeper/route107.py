"""An example of nine loose insulated wires under the strap. No pad assignment or force prediction."""
import numpy as np
import design107 as d
from plate107 import OUT, read, save, digest
from wiring83 import tube

r = d.r101
h = d.h


def rail_motion(assembly):
    from functools import cache
    from check107 import rail_blend
    keeper=h.mesh(h.h22.read(assembly))
    groove=d.holder() ^ h.box(-16,16,-6,5,5,15)

    @cache
    def sample(y):
        if y <= -5.:
            return 0.
        blend=rail_blend(keeper,groove,(0.,float(y),0.))
        assert blend is not None,(y,'keeper cannot enter the holder')
        return round(float(blend),8)
    return sample


def example():
    # Mechanical example only, four leads from one row, five from the other.
    # Derive pad positions from the drawing. The ground joint stays outside.
    for side,indices in ((-1,[1,2,4,6]),(1,[0,1,2,4,5])):
        for index,row in enumerate(indices):
            y=r.h17.board_y(r.h17.XO['castellation_v_centres'][row])
            lane = side*(len(indices)-1-index+(1 if side<0 else 0))*1.17
            z = 14.3+.12*index
            low = d.UNDER-.40
            pts=[(side*8.25,y,10.48),(side*8.25,y,12.6),(side*7.45,y-.1,z-.35),
                 (lane,y-1.45,z),(lane,2.45,z),(lane,1.1,12.48),(lane,.1,11.25),
                 (lane,-.85,10.74),(lane,-1.85,low),(lane,-4.3,low),
                 (lane,-8.0,low-.4),(lane,-20.,low-.5)]
            yield tube(pts,.40)


def wires(actors):
    wires=list(example())
    assert len(wires)==9
    bundle=h.union(wires)
    path=OUT/'example-top-wires.stl'
    h.mesh(bundle).export(path)
    load=lambda key:h.h22.read(OUT/actors[key]['file'])
    # Everything here is in the unraised keeper frame.
    leads=h.h22.read(path).translate((0,.12,0))
    obstacles={'holder':d.holder(),'battery_wiring':load('battery_wiring').translate((0,.12,-.40))}
    for name in actors:
        if name.startswith('board'):
            obstacles[name]=load(name).translate((0,.12,0))
    for name,part in obstacles.items():
        interference=h.vol(leads ^ part)
        assert interference < 1e-5,(name,interference)
    assert abs(sum(w.volume() for w in wires)-bundle.volume())<1e-4, 'wire overlap'
    strap=load('keeper')
    limits=[]
    # The side springs are outside the entire illustrative bundle.
    for y in np.linspace(-12,0,85):
        hit=h.vol(leads ^ strap.translate((0,float(y),0)))
        assert hit<1e-5,(y,hit)
        limits.append(hit)
    save(OUT/'wire-check.json',dict(example_count=len(wires),example_diameter_mm=.8,
         example_sha256=digest(path),checked_parts=list(obstacles),slide_samples=len(limits),
         max_overlap_mm3=float(max(limits)),physical_fit_verified=False))
    return path.name
