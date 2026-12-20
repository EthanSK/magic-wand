"""R117. Local changes to the fixed finger guard, press face and USB stop."""
import sys
import json
from pathlib import Path
import numpy as np

HERE = Path(__file__).resolve().parent
OUT = HERE/'exports'
H = HERE.parent
sys.path[:0] = [str(H/s) for s in ('carbon-rod-holders-r116-flat-rest',
                                    'carbon-rod-holders-r92-tall-op1',
                                    'carbon-rod-holders/assembly')]
from design116 import M, mf, box, read, sha, solid, r110, r108, Scene, derive, OUT as DONOR
import design114
import design115
import design92 as post
import sense111 as lock
from register_assembly import register_assembly

GUIDE = DONOR/'assembly-guide.json'
LABEL = 'R117 · Reinforced catches and oval press pad'
FILES = {'carrier':'key-carrier.stl', 'cap':'Touch_Paddle-assembly.stl',
         'holder':'XIAO_Rod_Holder-assembly.stl'}


def spring_back(index):
    # The little line below the plug is a working leaf spring. Increase
    # depth against a downward push, leaving its sideways bend and nose free.
    # Taper out before the crosswise release button, away from the rod.
    def section(t0, t1, width, z):
        return post.lane(index, [(t0,-2.43-width),(t1,-2.43-width),
                                 (t1,-2.43+width),(t0,-2.43+width)], z,5.81)
    root = section(-8.69,-7.61,.71,4.86)
    middle = section(-6.70,-4.22,.56,4.86)
    nose = section(-2.65,-2.37,.54,5.40)
    return post.b.to_world(M.batch_hull([root,middle,nose]))


def grip():
    # The board still sees the tested circular band. Only the D-shaped
    # journal in the carrier changes, not the switch board or post head.
    # Take up part of the play on the curved side and ease both entries.
    x,y = post.EYES[1]
    outer = post.keyed(7.50,9.19,1.92,1.38)
    guide = post.cylinder(7.49,7.76,1.85,1.75)
    guide += post.cylinder(7.75,8.94,1.75)
    guide += post.cylinder(8.93,9.20,1.75,1.85)
    guide -= box((-3,1.25,7.40),(3,4,9.3))
    return post.b.to_world((outer-guide).translate((x,y,0)))


def press_pad():
    # The round-tipped R105 nose ended in one short track. Make an oval
    # contact with a flared root over the button at the rounded PCB end.
    # Keep the same free-height datum to avoid holding the button down.
    def level(z,r):
        return [M.cylinder(.036,r,r,48).translate((x,.096,z)) for x in (-.785,.725)]
    # Centre on the button at full stroke, when case clearance is critical.
    # Keep the contact straight through the tip layer. Start the flare
    # behind it so the printed line width stays inside the moving button.
    stem = M.batch_hull(level(18.35,.355)+level(18.54,.355))
    flare = M.batch_hull(level(18.53,.355)+level(18.96,.78))
    return post.b.to_world(stem+flare)


def shoulders():
    # The peg is 2.4 wide and the old pull tab only 2.8. Passing this
    # wedge through it would split the remaining rails. Keep the positive
    # stop behind the tab and carry the slot edges back into the side walls.
    # Build from the USB end, ramping onto the roof ahead of the old neck.
    top = lock.exact([(x,y,z) for y,lo,hi,z0,z1 in [
        (-3.15,10.98,14.49,16.15,16.44),(-5.02,9.61,15.04,15.55,17.70),
        (-10.96,9.61,15.04,15.55,17.70),(-11.75,9.92,14.74,15.55,17.48)]
        for x in (lo,hi) for z in (z0,z1)])
    wing = lock.exact([(x,y,z) for x in (13.71,15.04) for y,z in
        [(-4.99,12.82),(-4.99,16.35),(-10.88,16.40),(-10.86,14.90),(-8.88,13.18)]])
    # Preserve the actual taper all the way through the thicker shoulder.
    slot = lock.exact([(x,lock.MIDDLE+s*lock.half(z),z) for x in lock.SLOT_X
                        for s in (-1,1) for z in (15.20,18.)])
    return lock.both((top+wing)-slot)


def bank():
    # Tie the right two keys together underneath. Cross the web between
    # sockets and turn along the outside of the centre deck, away from
    # their terminals. Ramp both starts on the hinge-first build.
    beam = lock.exact([(x,y,z) for x in (11.40,30.96)
        for y,z in [(9.30,6.49),(9.30,8.32),(10.96,8.32),(10.96,7.74),(9.80,6.49)]])
    edge = lock.exact([(x,y,z) for x in (11.35,13.43)
        for y,z in [(-6.6,6.44),(-6.6,8.22),(16.28,8.22),(14.32,6.44)]])
    # A second ligament alongside the OP1 row. Do not close the three
    # switch-pin holes, tug the spring or foul the plug above them.
    spine = post.b.to_world(lock.exact([(x,y,z) for x in (1.97,3.46) for y,z in
        [(-8.16,6.46),(-8.16,7.83),(11.51,7.83),(10.08,6.46)]]))
    return edge+beam+spine


def ramps():
    # Support the filled thumb end from below. Two shallow tapers on the
    # OUTSIDE of the switch surround. Join the surround instead of creating
    # free-standing guides near a moving key. Leave the touch corner bare.
    def ramp(sign):
        return post.b.to_world(lock.exact([(sign*x,y,z)
            for y in (1.45,2.96) for x,z in
            [(5.55,16.08),(5.55,18.20),(6.13,16.08),(9.01,17.60),(9.01,18.20)]]))
    return ramp(1)+ramp(-1)


def side_rails():
    # Fingers squeeze the frame from the outside. Back the long top edges
    # and the transverse bridges below the board. Do not thicken into
    # either wire exit or change the compliant jaws around the rod.
    rail = lock.exact([(x,y,z) for y in (3.83,21.48) for x,z in
        [(11.04,11.63),(12.26,11.63),(12.26,12.26),(11.78,14.04),(11.04,14.04)]])
    gussets = []
    for y in (6.92,14.22):
        gussets.append(lock.exact([(x,yy,z) for yy in (y,y+1.35) for x,z in
            [(1.23,4.65),(1.23,5.84),(10.25,7.13),(11.54,7.13),(11.54,5.89)]]))
    return lock.both(rail+gussets[0]+gussets[1])


def build():
    OUT.mkdir(exist_ok=True)
    doc = read(GUIDE)
    base = Scene(GUIDE,'pin_hinge')
    parts = {'carrier':r108.load(GUIDE.parent/FILES['carrier']),'cap':r108.load(GUIDE.parent/base.mod['actors']['cap']['file']),
             'holder':r108.load(GUIDE.parent/doc['modules']['xiao']['actors']['holder']['file'])}
    extras = {'carrier':spring_back(0)+spring_back(1)+grip()+bank(),
              'cap':press_pad()+ramps(),'holder':shoulders()+side_rails()}
    # Rebuild the whole arm from the inner battery rail joint. Restore
    # neither the old lip nor the two guides that used to scrape the keys.
    source = dict(parts)
    # Replace just the first 0.2 mm of the old contact, preserving the roof.
    source['cap'] -= post.b.to_world(box((-1.65,-1,18.1),(1.65,1,18.55)))
    source['carrier'] = design115.carrier(design114.arm())
    paths, stats = {}, {}
    for key, item in parts.items():
        dest = OUT/FILES[key]
        new = solid(source[key]+extras[key])
        r110.tight(key,new)
        assert len(new.decompose())==1
        r108.save(dest,new)
        paths[key]=dest
        stats[key]=dict(before_mm3=round(item.volume(),4),after_mm3=round(new.volume(),4),
                        added_mm3=round(new.volume()-item.volume(),4),sha256=sha(dest))
        print(key,stats[key],flush=True)
    plate = {'keys':['Key_Carrier','Touch_Paddle'],'xiao':['XIAO_Rod_Holder']}
    guide = derive(GUIDE,OUT,'R117',paths,plate)
    # Use the approach that clears the restored rail joint. Only this
    # socket's approach changes, never its final pose or soldered leads.
    guide['modules']['key']['steps'][3] = read(design114.OUT/'assembly-guide.json')['modules']['key']['steps'][3]
    for view in guide['modules'].values():
        if view.get('status') == doc['modules']['pin_hinge']['status']:
            view['status']=LABEL
    dest=OUT/'assembly-guide.json'
    dest.write_text(json.dumps(guide,separators=(',',':'),allow_nan=False)+'\n')
    if '--publish' in sys.argv:
        register_assembly(dest,'r117',LABEL,make_current=True,group_keys=True)
    report=dict(parts=stats,guide=sha(dest),physical_fit_verified=False)
    (OUT/'design117.json').write_text(json.dumps(report,indent=2)+'\n')


if __name__=='__main__':
    build()
