"""Compare the exported DFRobot contact to the real OP1 button path in the guide.

The switch proxy is a closed block. The button itself travels inside that block.
Only the contact tip may enter the button footprint. Measure the rest of the
paddle against the entire uncut block as a separate check.
"""
from itertools import product
from pathlib import Path
import json
import numpy as np
from check110 import Scene, OUT as R110
from motion104 import box
from check103 import gap, overlap


def matrix(pose,name):
    return np.array(pose[name]).reshape(3,4)


def spindle(scene):
    # Determine the centre line from the round waist, not the flattened ends.
    shaft=scene.at('hinge_pin').transform([[0,1,0,0],[0,0,1,0],[1,0,0,0]])
    lo,bot,hi,top=shaft.slice(0).bounds()
    return (lo+hi)/2,(bot+top)/2


def centre(b):
    return np.mean(np.reshape(b.bounding_box(),(2,3)),axis=0)


def tilt(centre_xyz,roll,yaw):
    # Tip about the button, with a roll at the hinge and a yaw about the axle midpoint.
    r,y=np.radians([roll,yaw])
    R=np.array([[np.cos(r),0,np.sin(r)],[0,1,0],[-np.sin(r),0,np.cos(r)]])
    Z=np.array([[np.cos(y),-np.sin(y),0],[np.sin(y),np.cos(y),0],[0,0,1]])
    A=Z@R
    return np.c_[A,centre_xyz-A@centre_xyz]


def scan(src, offsets, *, progress=False):
    sc=Scene(src,'pin_hinge')
    p=sc.at('cap')
    button=sc.at('plunger')
    shell=sc.at('switch')
    posts={n:sc.at(n) for n in ['rounded_locator','connector_locator']}
    assert overlap(shell,button.translate((0,0,-.80)))>1
    # Keep everything outside the opening including its very edge.
    fixed=shell-button.project().extrude(25)
    nose=p^box(-11,11,-14,11,8,23)
    assert not nose.is_empty()
    # Compare the non-actuating surround to the whole solid envelope. Restrict
    # the exemption to the small island actually meeting the button at rest.
    plane=button.bounding_box()[5]+.065
    near=nose.trim_by_plane([0,0,-1],-plane)
    bits=[a for a in near.decompose() if a.volume()>1e-7 and gap(a,button)<.025]
    assert len(bits)==1,[a.bounding_box() for a in bits]
    footprint=bits[0].project()
    guard=nose-footprint.offset(.025).extrude(30)
    rest=np.array([0,*spindle(sc)])
    dx=centre(button)[0]
    button_centre=centre(button)
    button_centre[2]=button.bounding_box()[5]
    travel=sc.mod['steps'][17]['samples']
    # Press and release retrace the same path. Keep all distinct guide stations.
    stroke={}
    for pose in travel:
        if pose["cap"][9]>=-1e-7:
            stroke[tuple(pose["cap"])]=pose
    nominal=max(button.bounding_box()[5]-sc.at('plunger',pose=q).bounding_box()[5] for q in stroke.values())
    assert .79<nominal<.84
    poses=sorted(stroke.values(),key=lambda step:step['plunger'][11],reverse=True)
    run=[]
    for i,pose in enumerate(poses):
        moving=nose.transform(matrix(pose,'cap'))
        surround=guard.transform(matrix(pose,'cap'))
        target=sc.at('plunger',pose=pose)
        tip=target.bounding_box()[-1]
        for side,along,roll,yaw in offsets:
            # Side / fore-aft drift comes from the actual assembly play or an explicitly
            # identified sensitivity case. Rock about the contact so a tilted face
            # still takes up the same travel. Do not model a bent or stuck switch.
            centre_roll=np.array([dx,button_centre[1],tip])
            w=moving.transform(tilt(centre_roll,roll,0)).transform(tilt(rest,0,yaw)).translate([side,along,0.])
            rim=surround.transform(tilt(centre_roll,roll,0)).transform(tilt(rest,0,yaw)).translate([side,along,0.])
            row=dict(rim=gap(rim,shell),step=i,travel=round(float(button.bounding_box()[5]-tip),5),
                     dx=side,dy=along,roll=roll,yaw=yaw,
                     case=gap(w,fixed),closed_block=gap(w,shell),
                     button=gap(w,target),squeeze=overlap(w,target),
                     contact=overlap(w,target.translate([0,0,.025]))/.025,
                     **{k:gap(w,obj) for k,obj in posts.items()})
            run.append(row)
        if progress and i%10==0: print('stroke station',i,'of',len(poses),flush=True)
    result=dict(poses=len(run),stations=len(poses),full_travel_mm=round(nominal,6),
                limits={k:[float(min(a)),float(max(a))] for k,a in zip(('dx_mm','dy_mm','roll_deg','yaw_deg'),zip(*offsets))},
                minima={k:round(float(min(r[k] for r in run)),6) for k in ('rim','case','closed_block','contact',*posts)},
                worst_case_pose=min(run,key=lambda r:r['case']),
                max_button_gap_mm=max(r['button'] for r in run),
                max_button_overlap_mm3=max(r['squeeze'] for r in run))
    return result


def trials(side=.16):
    margins=[(x,y,0.,0.) for x,y in product((-side,0.,side),(-.15,0.,.15))]
    # Perturbations are sensitivity tests, not measured angles or inferred
    # feasible limits. The nominal clearance check is independent of them.
    margins.extend(product((-side,side),(-.15,.15),(-.35,.35),(-.2,.2)))
    return margins


if __name__=='__main__':
    import sys
    result=scan(Path(sys.argv[1]) if len(sys.argv)>1 else R110/'assembly-guide.json',trials(),progress=True)
    print(json.dumps(result,indent=1))
