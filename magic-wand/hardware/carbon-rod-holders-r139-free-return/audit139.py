"""Audit every fitted part on the complete plate and both native passes. GPT-6.3 Astra."""
from pathlib import Path
import sys
import numpy as np

import plate139 as recipe
from design139 import H, OUT, NEW, read, sha, HOLDER, KEEPER, PEGS, CABLE
from audit136 import program, checks, verify_plate, save, material, CARRIER, PADDLE
from audit137 import review as carrier_review
from paths118 import journals
from tracks137 import study
from sections111 import peg_passage, seating
from xiao137 import windows
from audit122 import ends
from design137 import SLOPE


def coordinates(v,roles,ids,parts,name):
    """Centres and half-widths of deposited lines in the fitted part. GPT-6.3 Astra."""
    rows=material(v,roles,ids[name])
    matrix=np.array(parts[name]['assembly_to_machine'])
    xyz=np.array([rows[:,0],rows[:,1],rows[:,7]-rows[:,4]*.5])
    x,y,z=matrix[:3,:3].T@(xyz-matrix[:3,3:4])
    return x,y,z,rows[:,3]*.5,rows[:,4]*.5


def running_gap(v,roles,ids,parts):
    """Compare the two oblique faces allowing for width AND layer height. GPT-6.3 Astra."""
    # The carrier prints along -Y, the paddle along -Z. Use enclosing
    # rectangles instead of assuming round corners on the PETG lines.
    result={}
    for name in (CARRIER,PADDLE):
        x,y,z,r,h=coordinates(v,roles,ids,parts,name)
        for sign in (-1,1):
            sel=(sign*x>7.55)&(sign*x<10.58)&(y>27.85)&(y<29.65)&(z>17.1)&(z<19.301)
            assert sel.any()
            if name==CARRIER:
                outer=(y+z-r-h)[sel].min()
                result[str(sign)]={'fixed':float(outer)}
            else:
                inner=(y+z+r+h)[sel].max()
                row=result[str(sign)]
                row.update(moving=float(inner),normal_mm=round(float(row['fixed']-inner)/2**.5,4))
                print('Printed heel',sign,row,flush=True)
                assert abs(row['fixed']-SLOPE)<.25
    return result


def xiao_fit(v,roles,ids,parts,*,spares=None,keeper_check=ends):
    """Check each locking plug, including any spare, in both sides of the fitted holder."""
    def rows(name):
        return v[v[:,6]==ids[name]]
    plugs = {**dict(zip(PEGS,PEGS)), **(spares or {})}
    slots={name:peg_passage(plugs.get(name,name),rows(name),roles,parts[name],slot_top=17.70)
           for name in [HOLDER,*plugs]}
    seat={}
    for peg in plugs:
        for side,slot in slots[HOLDER].items():
            assert slot['clear_x_mm']>slots[peg]['width_mm']
            seat[peg+'_'+side]=seating(rows(HOLDER),rows(peg),roles,parts[HOLDER],parts[peg],int(side),slot_top=17.70)
    points=material(v,roles,ids[HOLDER])
    mat=np.asarray(parts[HOLDER]['assembly_to_machine'])
    openings=windows(mat,mat[:2,3],points[points[:,7]<2.405])
    x,y,z,r,h=coordinates(v,roles,ids,parts,HOLDER)
    ribs={}
    for side in (-1,1):
        for label,region,minimum in [
                ('lock',(x*side>13.8)&(x*side<15)&(y>-10.79)&(y<-5.21)&(z>13.14)&(z<16.1),25),
                ('wall',(x*side>11.12)&(x*side<12.25)&(y>4)&(y<21)&(z>11.8)&(z<13.9),82)]:
            layers=np.unique(np.round(points[region,7],3))
            assert len(layers)>=minimum and max(np.diff(layers),default=0)<.27
            ribs[label+str(side)]=len(layers)
    arms=keeper_check(rows(KEEPER).astype(float),roles,parts[KEEPER],step_z=1.74)
    return dict(slots=slots,locks=seat,windows=openings,ribs=ribs,keeper=arms)


def accessories(v,roles,ids,parts):
    """Measure post seating, end stops, peg engagement, rails and clip. GPT-6.3 Astra."""
    check=journals(v,roles,{**ids,'Key_Carrier':ids[CARRIER]},{**parts,'Key_Carrier':parts[CARRIER]})
    sense=xiao_fit(v,roles,ids,parts)
    x,y,z,r,h=coordinates(v,roles,ids,parts,CABLE)
    params=read(next(H.glob('carbon-rod-holders-r22-*/parameters.json')))['cable_clip']
    rod=(np.hypot(x,y)-r).min()
    core=(np.hypot(x-params['centres_mm'],y)-r).min()
    print('Cable clip radii',rod,core,flush=True)
    assert rod>3.85 and core>params['layout']['outer_radius_mm']+.5*params['conductor_od_mm']
    return dict(mouse_switch=check,**sense,cable_clip_radii_mm=[round(float(rod),4),round(float(core),4)])


def review(v,roles,ids,parts,folder):
    """Bind the new assembly to the deposited parts on either pass. GPT-6.3 Astra."""
    result=carrier_review(v,roles,ids,parts,folder,guide=NEW,reference=recipe.SOURCE)
    result['heel_gap']=running_gap(v,roles,ids,parts)
    for row in result['heel_gap'].values():
        assert row['normal_mm']>.18
    result['fittings']=accessories(v,roles,ids,parts)
    return result


def audit(folder):
    """Check installation, compare the actual previous print, then package. GPT-6.3 Astra."""
    frame=read(recipe.LAYOUT.with_suffix('.frame.json'))
    assert frame['guide']==sha(NEW)
    for name,item in frame['parts'].items():
        recipe.binding(name,recipe.PLATE/item['source'])
    prior=next(recipe.SOURCE.parent.glob('*-print-only.3mf'))
    assert sha(prior)==read(recipe.SOURCE.parent/'print-only.json')['sha256']
    raw,ids=program(prior)
    points,roles,_=checks.q.extrusion_points(raw,.05)
    old=running_gap(points,roles,ids,read(recipe.SOURCE.with_suffix('.frame.json'))['parts'])
    del points
    sections={}
    for stage in ('primary','reopened'):
        file=folder/stage/'Complete.gcode.3mf'
        sections[stage]=study(file,recipe.LAYOUT,NEW)
    save(OUT/'sections.json',sections)
    verify_plate(folder,recipe=recipe,guide=NEW,review=review)
    report=read(recipe.PLATE/'checks.json')
    for stage in sections:
        for side,row in report[stage]['holder']['heel_gap'].items():
            assert row['normal_mm']>old[side]['normal_mm']+.12 and row['normal_mm']>.18
    save(OUT/'heel-comparison.json',dict(previous_archive=sha(prior),previous=old,checks=sha(recipe.PLATE/'checks.json')))


if __name__=='__main__':
    audit(Path(sys.argv[1]))
