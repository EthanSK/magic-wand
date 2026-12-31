"""Check the exported slide, both sides of the loading slot and the seated electronics."""
from design147 import *
import itertools
from lockcheck111 import Fitted, distances, overlap
from check107 import first_contact
from plate107 import save as report


def check():
    new,old=Fitted(GUIDE),Fitted(PRIOR)
    doc=read(GUIDE)
    assert doc['sources']['parent_guide_sha256']==sha(PRIOR)
    for path,digest in doc['sources']['meshes_sha256'].items():
        assert sha(OUT/path)==digest
    for name in ['keeper','holder']:
        for module,tag in [('xiao_latch',name),('keyboard','xiao_'+name)]:
            actor=doc['modules'][module]['actors'][tag]
            assert actor['file']==new.parts[name]['file']
            assert actor.get('morphGeometries')==new.parts[name].get('morphGeometries')
    cage,slide,pcb=(new.at(n) for n in ('holder','keeper','board'))
    added=cage-old.at('holder')
    bridge=slide-old.at('keeper')
    assert abs(((old.at('holder')-cage)-mouth()).volume())<.0001
    assert (old.at('keeper')-slide).volume()<.0001
    assert abs((added-wall()).volume())<.0001
    assert abs((bridge-lip().translate((0,0,LIFT))).volume())<.0001
    # STL re-tessellation leaves coplanar fragments outside the design change.
    # Bound their volume above, then query only the exported changed features.
    added=added ^ wall()
    bridge=bridge ^ lip().translate((0,0,LIFT))
    assert added.volume()>20 and bridge.volume()>10
    assert abs((cage^slide).volume())<.0001
    result=dict(guide=sha(GUIDE),physical_fit_verified=False,locked=hinge(GUIDE),
                volume_change_mm3={tag:round(new.at(tag).volume()-old.at(tag).volume(),4)
                                   for tag in ('holder','keeper')})
    steps=new.view['steps']
    for a,b in [(0,-1),(1,-2),(3,9),(4,8),(5,7)]:
        assert steps[a]['samples']==steps[b]['samples'][::-1],a
    wires=['top_wiring','battery_wiring','battery_branch_1','battery_branch_2']
    board=[k for k in new.parts if k.startswith('board')]
    load=new.frames('Lay In the Board')
    before=old.frames('Lay In the Board')
    assert len(load)==len(before)
    result['board_loading_poses']=len(load)
    touched={}
    for i,f in enumerate(load):
        for k in wires+board:
            assert f[k]==before[i][k]
            part=new.at(k,f)
            touched[k]=min(touched.get(k,10.),part.min_gap(added,10))
    assert min(touched.values())>.13,touched
    assert touched['battery_wiring']>.20 and touched['top_wiring']>.75
    assert added.min_gap(new.at('rod'),10)>3.
    result['loading_clearance_mm']=touched
    print('Approach',touched,flush=True)
    # As a countercheck, a permanently closed back would intercept both leads.
    solid=h.box(-6.1,-2.08,-.70,END,11.56,12.54)
    blocked={tag:max(overlap(new.at(tag,f),solid) for f in load) for tag in wires[2:]}
    assert min(blocked.values())>.6
    result['fixed_beam_interference_mm3']=blocked
    solder=r101.h17.wired_board().translate((0,0,LIFT))-r101.h17.board_outline().translate((0,0,LIFT))
    result['paths']={}
    for j,tag in [(1,'keeper'),(3,'keeper'),(4,'lock_right'),(5,'lock_left')]:
        name=steps[j]['title']
        targets=['holder','rod',*wires,*board]
        if tag!='keeper':
            targets+=['keeper']
        stats=distances(new,name,tag,targets)
        assert max(v['intersection_mm3'] for v in stats.values())<.0001,(name,stats)
        if j==1:assert stats['top_wiring']['min_mm']>.15
        poses=new.frames(name)
        pads=min(new.at(tag,f).min_gap(solder,5.) for f in poses)
        assert pads>.75,pads
        if tag!='keeper':
            peg=new.at(tag)
            stop=first_contact(lambda d:overlap(slide.translate((0,-d,0)),peg)>.00001,0.,.5)
            assert .10<stop<.22
            result[tag+'_stop_mm']=stop
        result['paths'][name]=dict(poses=len(poses),min_pad_gap_mm=pads,checks=stats)
        print(name,len(poses),pads,flush=True)
    # Check the original loading clearance, and the bare-edge bearing width
    # with small relative offsets. This is a sensitivity study, not a force test.
    def reach(board,body):
        return first_contact(lambda y:overlap(board.translate((0,-y,0)),body)>1e-6,0.,.8)
    gap=[reach(pcb,p) for p in (old.at('holder'),old.at('keeper'),cage,slide)]
    assert .14<min(gap[2:])<=max(gap[2:])<.17<min(gap[:2])
    result['old_then_new_end_gaps_mm']=gap
    result['contact']={}
    for key,feature in [('fixed',added),('moving',bridge)]:
        records=[]
        for dx,rise in itertools.product((-.31,0.,.31),(0.,.15,.30)):
            shifted=pcb.translate((dx,0,rise))
            travel=reach(shifted,feature)
            test=shifted.translate((0,-travel-.02,0))^feature
            b=test.bounding_box()
            assert test.volume()>.001 and b[5]<shifted.bounding_box()[5]+.0001 and b[3]-b[0]>(7.8 if key=='fixed' else 3.45)
            records.append([dx,rise,round(travel,5),round(b[3]-b[0],4),round(b[5]-b[2],4)])
        result['contact'][key]=records
    low={}
    for dx,dy,dz in itertools.product((-.18,0.,.18),(-.15,.05),(-.10,0.,.20)):
        piece=bridge.translate((dx,dy,dz))
        for k,other in [('fixed',cage),('pcb',pcb),('wire',new.at('top_wiring')),
                        ('battery',new.at('battery_wiring')),('solder',solder)]:
            low[k]=min(low.get(k,5.),piece.min_gap(other,5.))
    print('Offset gaps',low,flush=True)
    assert min(low.values())>.04
    result['offset_gaps_mm']=low
    report(OUT/'fit.json',result)


if __name__=='__main__':
    check()
