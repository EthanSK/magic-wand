"""Section aligned toolpaths in assembly coordinates. Include all support, brim and solid lines."""
import json
from pathlib import Path
import sys
from zipfile import ZipFile
import numpy as np
from plate104 import OUT,H,carrier,pair,write_json
from audit103 import q


def clouds(path, carrier_part):
    with ZipFile(path) as archive:
        v, names, _ = q.extrusion_points(archive.read('Metadata/plate_1.gcode').decode(), .07)
    # Conservative line envelopes in the two print orientations.
    hw, hh = v[:,3]/2, v[:,4]/2
    if carrier_part:
        tf = np.array(json.loads((carrier.SOURCE/'print-keys/qualification.json').read_text())['part']['assembly_to_machine'])
        x,y,z = v[:,0]-tf[0,3], tf[2,3]-v[:,7]+hh, v[:,1]-tf[1,3]
        near = (abs(x)<15)&(y<37)&(y>-10)&(z>7)&(z<16)
        data = np.array([e[near] for e in (x,y,z,hw,hh,hw)])
    else:
        x,y,z = 107-v[:,0], v[:,1]-53, 20.97-v[:,7]+hh
        near = (abs(x)<12)&(y<34)&(y>26)&(z<15)
        data = np.array([e[near] for e in (x,y,z,hw,hw,hh)])
        # The bar lies flat on the second plate. Measure surviving layers
        # at the guides and across the entire connector width with tolerance.
        bx, by = v[:,0]-106, v[:,1]-94
        shank=(abs(by-29.4)<1.) & (abs(bx)<13.25)
        ends=shank & (abs(bx)>11.2)
        middle=shank & (abs(bx)<5.15)
        height=float(v[ends,7].max())
        centre=float(v[middle,7].max())
        assert .79<=centre<=height<=1.21 and height>=1.19
        return data, height, centre
    return data


def section(keys, paddle):
    x,y,z,w,h,r=keys
    cloud,height,centre=paddle
    a,b,c,u,v,t=cloud
    out={}
    for sign, label in ((-1,'left'),(1,'right')):
        loop=(a*sign>8)&(a*sign<10.9)&(b>26.1)&(b<32.7)&(c<11.18)
        # Central band of each loop, across the space occupied at full press.
        leg=(x*sign>7)&(x*sign<11.9)&(abs(y-29.40)<2.65)
        walls=leg&(z+r>9.59)&(z-r<10.98)
        inside=(x*sign+w)[walls&(sign*x<9)].max()
        outside=(x*sign-w)[walls&(sign*x>9.7)].min()
        floor=(z+r)[leg&(x*sign>8.6)&(x*sign<10.0)&(z<9.9)].max()
        start=(sign*a-u)[loop].min()
        end=(sign*a+u)[loop].max()
        low=(c-t)[loop].min()
        below=(sign*x>11.4)&(sign*x<13.05)&(abs(y-29.4)<.85)
        seat=(z+r)[below&(z<11.6)].max()
        top=(z-r)[below&(z>=11.6)].min()
        region=(sign*a>8.4)&(sign*a<10.35)&(abs(b-29.4)<.85)
        sill=(c+t)[region&(c<11.8)].max()
        roof=(c-t)[region&(c>=11.8)].min()
        # For a 0.992 degree click, a point 15.3 mm in front of the pin
        # travels at most 0.266 mm down. The white plug starts at 13.15.
        out[label]={k:round(float(s),4) for k,s in {
            'loop_inner_edge':start,'loop_outer_edge':end,'loop_base':low,'pocket_inside':inside,
            'pocket_outside':outside,'pocket_floor':floor,'side_gap':min(start-inside,outside-end),
            'floor_gap_pressed': low-floor-.29,'slot_low':sill,'slot_high':roof,
            'guide_floor':seat,'guide_roof':top,'printed_guide_height':top-seat,
            'moving_roof_gap_pressed':roof-top-.27,'bar_full_height':height,'bar_centre_height':centre,
            'white_plug_gap_pressed':13.15-top-.27+(height-centre),
            'free_lift_at_guide':seat-sill}.items()}
    # Is there model extrusion across the suspect lower-left cut on both skins?
    region=(abs(x+11.78)<w)&(abs(y)<8.3)
    for side, mask in [('upper',z+r>11.01), ('underside',z-r<7.37)]:
        rows=np.unique(y[region&mask].round(4))
        out[side+'_rows_crossing_slit']=len(rows)
    print(json.dumps(out),flush=True)
    return out


if __name__=='__main__':
    old_keys=next((carrier.SOURCE/'print-keys').glob('*print-only.3mf'))
    old_pair=next((pair.HERE/'exports/print').glob('*print-only.3mf'))
    result={'R103':section(clouds(old_keys,True),clouds(old_pair,False))}
    if len(sys.argv)>1:
        src=Path(sys.argv[1])
        for stage,path in (('primary',''),('reopened','reopened')):
            def part(folder):
                return src/folder/path/'OP1-hinge.gcode.3mf'
            result[stage]=section(clouds(part('keys'),True),clouds(part('pair'),False))
        write_json(OUT/'sections.json',result)
