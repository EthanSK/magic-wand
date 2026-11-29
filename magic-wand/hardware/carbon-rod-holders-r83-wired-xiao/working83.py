"""Check connected wires, openings, helpers and the long keeper bridge in machine coordinates."""
from zipfile import ZipFile
import re
from pathlib import Path
import json, sys
import numpy as np
import manifold3d as mf
from design83 import h,h17,HOLDER,KEEPER,OUT,PLUG,r25
from harness83 import FLOATS,IDENTITY,all_envelopes,load_poses
from plate83 import CABLE,read,write
from openings53 import read_native, check_routes,paths
from beads82 import deposited_layers,pad_perimeter
import slice22
import audit82

def weld_sections(keepers,frame):
    """Actual roads joining each bridge landing, enclosed by a local design probe."""
    results={}
    for side in (-1,1):
        a,b=sorted((side*7,side*12))
        region=h.box(a,b,-7.5,-5.6,10.2,10.5).transform(frame[:3])
        rows=[]
        for i,pts in enumerate(keepers,1):
            z=.2*i-.1
            sect=region.slice(z)
            if sect.is_empty():continue
            xy=pts[:,:2]
            bounds=sect.bounds()
            sel=(xy[:,0]>bounds[0]-.5)&(xy[:,0]<bounds[2]+.5)&(xy[:,1]>bounds[1]-.5)&(xy[:,1]<bounds[3]+.5)
            printed=slice22.START.bead_footprints(paths,xy[sel],pts[sel,3])
            rows.append(dict(layer=i,area_mm2=round((sect^printed).area(),3),probe_mm2=round(sect.area(),3)))
        results[str(side)]=rows
    return results

def catch_sections(arc,frame):
    # R25's direct tooth, spring slit and nail-tab section checks. Use the
    # CURRENT permanent mesh in its exact combined archive's machine pose.
    tongue=r25.old_latch
    zones={HOLDER:{'stop':h.box(-1.3,1.3,r25.STOP_Y-.66,r25.STOP_Y+.42,
                          tongue.TOOTH_Z0+.04,r25.STOP_TOP_Z-.035)},
           KEEPER:{'spring_slit':h.box(tongue.ROOT_X+.2,tongue.TIP_X-.2,
                          tongue.TY0-.45,tongue.TY0-.15,10.80,11.92),
                   'lift_root':h.box(r25.TAB_X[0]+.27,r25.TAB_X[1]-.27,1.03,1.27,11.0,11.87),
                   'lift_edge':h.box(r25.TAB_X[0]+.27,r25.TAB_X[1]-.27,2.10,2.26,11.34,11.87)}}
    points,features=read_native(arc)
    result={}
    for name,space in zones.items():
        to_machine=frame[name]
        permanent=h.h22.read(OUT/f'{name}-assembly.stl').transform(to_machine[:3])
        brim_id=features.index('Brim')
        for label,solid in space.items():
            region=solid.transform(to_machine[:3]); bb=np.asarray(region.bounding_box()).reshape(2,3)
            q=points[np.all(points[:,:3]>=bb[0]-.65,axis=1)&np.all(points[:,:3]<=bb[1]+.65,axis=1)]
            rows=[]
            for top in np.unique(q[:,7]):
                z=top-.1
                cross=region.slice(z)
                if cross.is_empty():continue
                same=q[np.isclose(q[:,7],top)]
                beads=slice22.START.bead_footprints(paths,same[:,:2],same[:,3])
                keep=same[:,5]!=brim_id
                lasting=slice22.START.bead_footprints(paths,same[keep,:2],same[keep,3]) if keep.any() else mf.CrossSection()
                rows.append(dict(z_mm=round(float(top),2),design=round((cross^permanent.slice(z)).area()/cross.area(),5),
                                 deposited=round((cross^beads).area()/cross.area(),5),
                                 after_brim_removal=round((cross^lasting).area()/cross.area(),5)))
            assert rows,label
            result[label]=rows
    return result


def paw_neck(keepers,frame):
    # The keeper is printed top-down. A constant assembly Y therefore cuts
    # a line normal to machine Y on every deposited layer. Union full bead
    # cross-sections through the measured right-hand ligament at X 6.5..10.6.
    bounds_x=(6.5,13.0)
    result=[]
    for y in np.linspace(-4.90,-2.70,12):
        layer_widths=[]
        for points in keepers[:8]:
            if not len(points):continue
            inv=np.linalg.inv(frame)
            xy=points[:,:3]@inv[:3,:3].T+inv[:3,3]
            radius=points[:,3]/2
            dy=xy[:,1]-y
            use=np.abs(dy)<radius
            chord=np.sqrt(radius[use]**2-dy[use]**2)
            intervals=sorted((max(bounds_x[0],x-w),min(bounds_x[1],x+w)) for x,w in zip(xy[use,0],chord) if x+w>bounds_x[0] and x-w<bounds_x[1])
            last=bounds_x[0]; width=0.
            for a,b in intervals:
                width+=max(0.,b-max(a,last));last=max(b,last)
            layer_widths.append(round(width,4))
        result.append(dict(assembly_y_mm=round(float(y),4),deposited_section_mm2=round(sum(layer_widths)*.2,4),
                           per_layer_material_width_mm=layer_widths))
    return result


def check(folder):
    from plate83 import NAMES
    from audit82 import v
    frame={k:np.asarray(row['assembly_to_machine']) for k,row in read(folder/'layout.frame.json')['parts'].items()}
    layers=read(folder/'layers.json')
    arc=folder/v.ARCHIVE
    data,labels=read_native(arc)
    solid=h.h22.read(OUT/f'{HOLDER}-assembly.stl'); keeper=h.h22.read(OUT/f'{KEEPER}-assembly.stl')
    frames=read(folder/'layout.frame.json')['parts']
    def in_owner(name):
        shape=h.h22.read(OUT/frames[name]['source']).transform(frame[name][:3])
        bbox=np.array(shape.bounding_box()).reshape(2,3)
        return data[np.all(data[:,:3]>=bbox[0]-1.,axis=1)&np.all(data[:,:3]<=bbox[1]+1.,axis=1)]
    # Clip only to the solid under test plus one mm: physically assembled cables may
    # project over another loose object when transformed into its unrelated plate pose.
    # Keep all nearby owner IDs and feature classes, so support/other deposits count.
    c_bounds=in_owner(CABLE)
    lower=all_envelopes(load_poses())
    shifted=IDENTITY.copy();shifted[1,3]=12.
    axial_gauges=all_envelopes([IDENTITY,shifted])
    # In the moving keeper's own coordinates the seated harness slides +12 mm.
    # Add the full tab deflection to the wire boundary via relative shifts. Outer
    # spring material moves up by at most 0.816 mm; probe that only at its own XY.
    stop=h.box(-7.,1.7,-1.6,2.55,9.3,12.95)
    keeper_spaces={}
    for key,axial in axial_gauges.items():
        keeper_spaces[key]=[axial]
        high=axial.translate((0,0,-.82))^stop
        if not high.is_empty():keeper_spaces[key+'_raised_tab']=[high]
    # Existing rod is 8 mm across; both ring openings must pass the complete rod.
    rod=mf.Manifold.cylinder(55,4,4,100).rotate((-90,0,0)).translate((0,-18,0))
    reference= h.box(-PLUG['x'],PLUG['x'],*PLUG['y'],*PLUG['z'])
    holder_spaces={key:[w] for key,w in lower.items()}
    holder_spaces['rod_8mm']=[rod]
    holder_spaces['cable_reference_centred']=[reference]
    holder_spaces['cable_reference_trailing_float']=[reference.translate((0,-.424,0))]
    holder_spaces['cable_moulding_all_positions']=[h.box(-PLUG['x']-.31,PLUG['x']+.31,PLUG['y'][0]-.424,PLUG['y'][1]+.371,PLUG['z'][0],PLUG['z'][1]+.30)]
    # Preserve the earlier empty working spaces, with true changed port and plug treated separately.
    old_spaces=h.h22.h20.part_regions(HOLDER)
    for key,shape in old_spaces.items():
        if any(word in key for word in ('wire_up_','wire_out_','reset','antenna','under','clip_gap')):
            if isinstance(shape,mf.Manifold):holder_spaces[key]=[shape]
    report={'holder':check_routes(holder_spaces,frame[HOLDER],in_owner(HOLDER),labels),
            'keeper':check_routes(keeper_spaces,frame[KEEPER],in_owner(KEEPER),labels)}
    cable_samples=c_bounds
    # Preserve both bores, each of the twelve reference conductor positions and both slits.
    cfg=h.h22.C; centre=cfg['centres_mm']; ro=cfg['conductor_od_mm']/2
    gauge={'rod_bore':mf.CrossSection.circle(3.85,100),'rod_slit':h.h22.rect(-6,-3.6,-.35,.35),
           'cable_slit':h.h22.rect(centre,centre+5.5,-ro,ro)}
    for i,point in enumerate(h.h22.wire_centres(),1):
        gauge['conductor_'+str(i)]=mf.CrossSection.circle(ro,48).translate(point)
    report['cable_clip']=check_routes({n:[s.extrude(cfg['axial_width_mm']+.3).translate((0,0,-.15))] for n,s in gauge.items()},frame[CABLE],cable_samples,labels)
    early=deposited_layers(arc,10)
    report['holder_pad_cuts']=pad_perimeter(early[HOLDER][:4],solid.transform(frame[HOLDER][:3]))
    report['filament_clip_pad_cuts']=pad_perimeter(early[CABLE][:3],h.h22.cable_clip().transform(frame[CABLE][:3]))
    report['keeper_shoulder_welds']=weld_sections(early[KEEPER],frame[KEEPER])
    report['keeper_starting_spans']=layers['parts'][KEEPER]['runs_requiring_review']
    with ZipFile(arc) as native:text=native.read('Metadata/plate_1.gcode').decode()
    holder_roof=[s for s in layers['parts'][HOLDER]['runs_requiring_review'] if s['layer']<=5 and s['mm']>4]
    report['holder_roof_spans']=holder_roof
    span_lines={i for span in [*report['keeper_starting_spans'],*holder_roof] for i in span['gcode_lines']}
    fan=0
    report['right_paw_neck']=paw_neck(early[KEEPER],frame[KEEPER])
    records={}; feature=''; speed=None
    for line_number,line in enumerate(text.splitlines(),1):
        if line.startswith('; FEATURE: '):feature=line.split(': ',1)[1]
        if line.startswith('M106 '):
            channel=re.search(r'\bP(\d+)',line)
            pwm=re.search(r'\bS([\d.]+)',line)
            if (not channel or channel.group(1)=='1') and pwm:fan=float(pwm.group(1))
        elif line.strip()=='M107':fan=0.
        if line.startswith(('G0 ','G1 ')):
            field=re.search(r'\bF([\d.]+)',line)
            if field:speed=float(field.group(1))/60.
        if line_number in span_lines:records[str(line_number)]=dict(feature=feature,speed_mm_s=round(speed,2),part_fan_pwm=fan)
    report['bridge_feed_and_feature']=records
    from bezel83 import layers as bezel_layers
    report['usb_surround_layers']=bezel_layers(arc,frame[HOLDER])
    report['catch_sections']=catch_sections(arc,frame)
    report['archive_sha256']=v.digest(arc)
    write(folder/'wired-routes.json',report)
    print({k:[(s,len(z['obstructed_poses'])) for s,z in report[k].items() if z['obstructed_poses']] for k in ('holder','keeper','cable_clip')},flush=True)

if __name__=='__main__':check(Path(sys.argv[1]))
