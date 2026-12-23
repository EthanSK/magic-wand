"""Recover the actual moving STL and spring bends from Wand Assembly."""
import itertools
import subprocess
from design122 import H, OUT, NEW, PREVIOUS, MESH, LABEL, digest, save, register_assembly, h, r101, LIFT
from plate107 import read
from fitted117 import envelope
from lockcheck111 import Fitted, verify, overlap
from check107 import first_contact


def check():
    scene, previous = Fitted(NEW), Fitted(PREVIOUS)
    doc = read(NEW)
    assert doc['sources']['parent_guide_sha256']==digest(PREVIOUS)
    for path, expected in doc['sources']['meshes_sha256'].items():
        assert digest(OUT/path)==expected
    for view in ('xiao','xiao_latch'):
        assert doc['modules'][view]['actors']['keeper']==scene.parts['keeper']
    assert scene.view['steps']==previous.view['steps']
    assert 'r117-braced-carrier' in scene.parts['holder']['file']
    subprocess.run(['node',H/'carbon-rod-holders-r111-compact-click/view111.mjs',NEW],check=True)
    # Outside the two corners the real mesh stays the same, including the
    # angled side springs, grip, peg abutments, strap and both groove stops.
    old, new = [s.at('keeper') for s in (previous,scene)]
    zone = h.box(5.4,9.6,-1.81,3.05,12.7,15.3)
    zone += zone.mirror((1,0,0))
    assert abs(((old-new)-zone).volume())+abs(((new-old)-zone).volume())<.001
    board = scene.at('board')
    holder = scene.at('holder')
    # The only allowed touch on approach is the original broad, rounded
    # channel on insulated wire. Keep new stops strictly off the wire fan.
    stops = (new ^ zone) ^ h.box(-10,10,-1.28,4,11,16)
    wire = scene.at('top_wiring')
    ends = []
    for side in (-1,1):
        half = h.box(*sorted((0,side*10)),-1.29,4,11,16)
        end = stops ^ half
        travel = first_contact(lambda y: overlap(board.translate((0,-y,0)),end)>1e-6,0.,.8)
        assert .19<travel<.23
        faces = []
        for rise in (0,.2):
            touch = end.translate((0,0,rise)) ^ board.translate((0,-travel-.035,0))
            assert touch.volume()>.002 and touch.bounding_box()[5]<=board.bounding_box()[5]+.0001
            faces.append([round(x,4) for x in touch.bounding_box()])
        ends.append(dict(travel_mm=round(travel,4),contact_limits_mm=faces))
    grip = first_contact(lambda y: overlap(board.translate((0,-y,0)),holder)>1e-6,0.,.8)
    assert travel<grip
    # Previous measured play, including the shoulder against the front stop.
    # Check the older, slightly different board drawing separately.
    body = r101.h17.board_outline().translate((0,0,LIFT))
    solder = (r101.h17.wired_board().translate((0,0,LIFT))-body)
    low = dict()
    def clearance(key,part,other):
        distance = part.min_gap(other,5.)
        if distance<.0001:
            assert overlap(part,other)<.0001, (key,overlap(part,other))
        low[key]=min(low.get(key,5.),round(distance,5))
    for dx,dy,dz in itertools.product((-.18,0.,.18),(-.15,.05),(-.1,0.,.2)):
        free = stops.translate((dx,dy,dz))
        clearance('holder',free,holder)
        clearance('wire',free,wire)
        clearance('board',free,board)
        clearance('earlier_board',free,body)
        for step in (-.31,.31):
            clearance('pads',free,solder.translate((step,-.10,0)))
            for item in ('board_antenna','board_pdm_microphone','board_shield'):
                clearance(item,free,scene.at(item).translate((step,-.22,.30)))
    assert low['pads']>.70 and low['wire']>.10
    print('PCB ends',ends,'fixed stop',grip,'minimum gaps',low,flush=True)
    # Test every saved pose of the clip against every pad, even unwired ones.
    for action in ('Bring the clip down over the wires','Line up both sides','Slide towards the USB port'):
        for pose in scene.frames(action):
            clearance('slide_to_pads',scene.at('keeper',pose),solder)
    assert low['slide_to_pads']>.8
    report=verify(NEW,revision_extras=envelope)
    result=dict(guide=digest(NEW),part=digest(MESH),edge=ends,fixed_stop_mm=grip,
                min_gap_mm=low,fit=report,physical_fit_verified=False)
    save(OUT/'fit.json',result)
    return result


if __name__=='__main__':
    import sys
    if '--register' in sys.argv:
        saved=read(OUT/'fit.json')
        assert (saved['guide'],saved['part'])==(digest(NEW),digest(MESH))
        register_assembly(NEW,'r122',LABEL,make_current=True,group_keys=True)
        assert saved['guide']==digest(NEW)
    else:
        check()
