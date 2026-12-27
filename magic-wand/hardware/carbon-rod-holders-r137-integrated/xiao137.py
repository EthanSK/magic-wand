"""Verify the USB-end openings in the Sense holder separately from the key plate."""
from pathlib import Path
import sys

import numpy as np
import shapely
from shapely.geometry import Point, Polygon

from design137 import NEW, PRIOR, OUT, CHANGES, Scene, WINDOW_X, WINDOW_Z, WINDOW_R, r108
from design136 import read, sha
from mass126 import weigh
from audit108 import checks
from kit111 import save

NAME='XIAO_Rod_Holder'


def check(old,new):
    prior=Scene(PRIOR,'xiao')
    rest=prior.mod['steps'][6]['samples'][0]
    a,b=r108.load(old),r108.load(new)
    assert np.allclose(np.array(rest['holder']).reshape(3,4),np.eye(4)[:3])
    assert len(b.decompose())==1
    delta=a-b
    assert abs(delta.volume()-(a.volume()-b.volume()))<.002
    assert len([d for d in delta.decompose() if abs(d.volume())>.001])==2
    # Check the wall right through the thickness, including the curve next
    # to the slot. A hole can fit on the front face and cut across a rib inside.
    pr=a.rotate((90.,0,0))
    margins=[]
    for y in np.arange(21.02,23.40,.025):
        face=shapely.symmetric_difference_all([Polygon(p).buffer(0) for p in pr.slice(float(y)).to_polygons()])
        for side in (-1,1):
            pt=Point(side*WINDOW_X,-WINDOW_Z)
            assert face.contains(pt)
            margins.append(pt.distance(face.boundary)-WINDOW_R)
    assert min(margins)>1.5,min(margins)
    board=delta.min_gap(prior.at('board',pose=rest),6.)
    usb=delta.min_gap(prior.at('board_usb_c',pose=rest),6.)
    assert board>3. and usb>5.5
    return dict(web_mm=round(min(margins),4),cross_sections=len(margins)//2,
                board_to_cut_mm=round(board,4),usb_to_cut_mm=round(usb,4))


def tracks(m,src,path):
    raw=path.read_text()
    g=r108.load(src)
    centre=np.array(g.bounding_box()).reshape(2,3).mean(0)
    # The common comparison fixture centres a single part at (90,100).
    origin=np.array([90.,100.])-m[:2,:3]@centre
    v,roles,_=checks.q.extrusion_points(raw,.036)
    pts=v[(v[:,7]<2.405)&(v[:,5]!=roles.index('Prime tower'))]
    return windows(m,origin,pts)


def windows(m,origin,pts):
    """Measure the USB-end openings on a fixture or a full plate. GPT-6.3 Astra."""
    heights=np.unique(pts[:,7])
    assert len(heights)==12
    stats=[]
    for sign in (-1,1):
        p=origin+m[:2,:3]@np.array([sign*WINDOW_X,0,WINDOW_Z])
        dx=pts[:,:2]-p
        gap=np.linalg.norm(dx,axis=1)-pts[:,3]*.5
        assert gap.min()>1.15
        # Radial sections, including the slanted side nearest the free edge.
        counts=[]
        for axis in [(-.985,.169),(.0,sign),(-1.,0.),(.985,-.169)]:
            dot=dx@axis
            cross=dx[:,0]*axis[1]-dx[:,1]*axis[0]
            keep=(dot>0)&(dot<3.1)&(abs(cross)<.04)
            # Count distinct extrusions rather than samples on each bead.
            for z in heights:
                hits=np.sort(dot[keep&(pts[:,7]==z)])
                assert len(hits)
                counts.append(1+int((np.diff(hits)>.17).sum()))
        stats.append(dict(min_printed_radius_mm=round(float(gap.min()),4),
                          min_tracks=min(counts),layers=len(heights)))
    print('Windows',stats,flush=True)
    assert min(k['min_tracks'] for k in stats)>=3
    return stats


def compare(work,check_guide=True):
    source=PRIOR.parent/Scene(PRIOR,'xiao').mod['actors']['holder']['file']
    target=CHANGES['holder']
    if check_guide:
        for module in ('xiao','xiao_latch'):
            loc=Scene(NEW,module).mod['actors']['holder']['file']
            assert (OUT/loc).resolve()==target
    result=check(source,target)
    m=np.array(read(source.parent/'plate/layout.frame.json')['parts'][NAME]['assembly_to_machine'])
    for key,body in [('previous',source),('new',target)]:
        result[key]=weigh(work/key,[(NAME,'holder',0,0,m[:3,:3].tolist())],{'holder':body})
    result['openings']=tracks(m,target,work/'new/weight.gcode')
    result['saving_g']=round(result['previous']['model_g']-result['new']['model_g'],5)
    assert result['saving_g']>0.
    return result


if __name__=='__main__':
    save(OUT/'sense.json',compare(Path(sys.argv[1])))
