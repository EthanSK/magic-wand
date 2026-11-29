"""Assemble the six R83 trial owners from their native donor layouts and bind their print poses."""
from os.path import relpath
from pathlib import Path
import json
import sys
from xml.etree import ElementTree as ET
from zipfile import ZipFile, ZIP_DEFLATED

import numpy as np
from design83 import OUT, HERE, HOLDER, KEEPER, h
from strap83 import first_strap_layers
R82=HERE.parent/'carbon-rod-holders-r82-click-retainer/exports'
R42=HERE.parent/'carbon-rod-holders-r42-lower-diagonal/exports/print-jobs/xiao'
CABLE='Cable_Clip_12_Wire'
CLICK_NAMES=('OP1_Lid_Stop','Pin_Clip','Pin_Clip_Spare')
NAMES=(HOLDER,KEEPER,CABLE,*CLICK_NAMES)
MODEL,SETTINGS,RANGES='3D/3dmodel.model','Metadata/model_settings.config','Metadata/layer_config_ranges.xml'


def read(path):
    return json.loads(path.read_text())


def write(path,data):
    path.write_text(json.dumps(data,indent=2)+'\n')


def layout(folder):
    from plate52 import digest,tag,decode,resource,value
    from plate_preview import embed
    final=read(OUT/'wired83.json')['parts']
    old=read(R42/'print-manifest.json')['parts']
    click=read(R82/'layout.frame.json')['parts']
    folder.mkdir(parents=True,exist_ok=True)
    target=folder/'layout.3mf'
    with ZipFile(R82/'layout.3mf') as z:
        files={n:z.read(n) for n in z.namelist()}
    with ZipFile(R42/'R42-xiao-A1-mini-PETG-layout.3mf') as z:
        xm,xc,xr=(ET.fromstring(z.read(f)) for f in (MODEL,SETTINGS,RANGES))
    # Studio reads the first-fan-off gate per filament, not from an object or
    # height-range config. Keep layers 1 and 2 unchanged; allow the overhang fan
    # to run on the changed holder roof when layer 3 begins.
    project='Metadata/project_settings.config'
    settings=json.loads(files[project])
    assert settings['close_fan_the_first_x_layers']==['3']
    settings['close_fan_the_first_x_layers']=['2']
    files[project]=json.dumps(settings,indent=2).encode()
    m,c,r=(ET.fromstring(files[f]) for f in (MODEL,SETTINGS,RANGES))
    resources=m.find(tag('resources')); xrsc=xm.find(tag('resources'))
    assert not {o.get('id') for o in resources}&{o.get('id') for o in xrsc}
    frames={}
    for n,row in click.items():
        frames[n]=dict(row,source=relpath(R82/row['source'],OUT))
    targets={o.find("metadata[@key='name']").get('value'):o for o in xc.findall('object')}
    builds={i.get('objectid'):i for i in xm.find(tag('build'))}
    for name,owner in targets.items():
        object_id=owner.get('id')
        refs=xrsc.find(f"{tag('object')}[@id='{object_id}']").find(tag('components'))
        ref=refs[0].get('objectid')
        item=builds[object_id]
        pose=np.eye(4);pose[:3,3]=list(map(float,item.get('transform').split()[-3:]))
        if name==KEEPER:
            pose[1,3]+=90
            item.set('transform','1 0 0 0 1 0 0 0 1 '+' '.join(map(str,pose[:3,3])))
        if name in final:
            src=OUT/f'{name}-assembly.stl'
            pr=OUT/f'{name}-SOURCE-REQUIRES-PREPARATION.stl'
            assert digest(pr)==final[name]['stl_sha256'] and digest(src)==final[name]['assembly_stl_sha256']
            xf=np.asarray(final[name]['print_to_assembly'])
            new=h.h22.read(pr)
            old_resource=xrsc.find(f"{tag('object')}[@id='{ref}']")
            if name==HOLDER:
                pad_id=refs[1].get('objectid')
                pad_node=xrsc.find(f"{tag('object')}[@id='{pad_id}']")
                old_pad=decode(pad_node)
                old_body=decode(old_resource)
                # The recessed mouth no longer has a bed-level roof at X ±5.
                # Translate the two rear pads laterally onto the surviving heavy
                # shoulders. Keep both broad feet and the single neck per pad.
                pieces=old_pad.decompose()
                assert len(pieces)==4
                revised=[]
                for piece in pieces:
                    bb=piece.bounding_box()
                    dx=(3. if (bb[0]+bb[3])/2>14.6 else -3.) if bb[1]>19. else 0.
                    revised.append(piece.translate((dx,0.,0.)))
                pad=h.union(revised)
                assert len(pad.decompose())==4
                xrsc.remove(pad_node)
                resource(xrsc,tag,int(pad_id),'XIAO external breakaway pads',pad)
                rows=[]
                for z in (.1,.3):
                    old_contact=old_body.slice(z)^old_pad.slice(z)
                    contact=new.slice(z)^pad.slice(z)
                    old_areas=sorted(c.area() for c in old_contact.decompose())
                    new_areas=sorted(c.area() for c in contact.decompose())
                    assert len(old_areas)==len(new_areas)==6 and np.allclose(old_areas,new_areas,atol=.004),(z,old_areas,new_areas)
                    rows.append(dict(z_mm=z,contact_mm2=contact.area(),separate_contacts_mm2=new_areas,
                                     lateral_shift_mm_of_two_rear_pads=3.))
                write(folder/'holder-pad-contacts.json',dict(source_sha256=digest(pr),layers=rows))
            xrsc.remove(old_resource)
            resource(xrsc,tag,int(ref),name,new)
        else:
            assert name==CABLE
            src=HERE.parent/'carbon-rod-holders-r22-integrated-guard/exports'/f'{CABLE}-assembly.stl'
            xf=np.asarray(old[name]['print_to_assembly'])
            assert digest(src)==old[name]['assembly_stl_sha256']
        frames[name]=dict(source=relpath(src,OUT),source_sha256=digest(src),assembly_to_machine=(pose@np.linalg.inv(xf)).tolist())
    # Keep the R82 printable resources and their object recipes, then append
    # the three XIAO owners. Height ranges address build order, not resource IDs.
    for node in list(xrsc):resources.append(node)
    for item in xm.find(tag('build')):m.find(tag('build')).append(item)
    for owner in xc.findall('object'):c.insert(len(c.findall('object')),owner)
    for inst in xc.find('plate').findall('model_instance'):c.find('plate').append(inst)
    for obj in xr:
        donor_index=int(obj.get('id'))
        donor_name=list(targets)[donor_index-1]
        if donor_name==HOLDER:
            first=obj.find('range')
            assert first.get('min_z')=='0' and first.get('max_z')=='0.6'
            first.set('max_z','0.4')
            import design83
            lo,hi,options=first_strap_layers(design83.RECESS)
            span=ET.SubElement(obj,'range',min_z=lo,max_z=hi)
            for k,val in options.items():ET.SubElement(span,'option',opt_key=k).text=val
        if donor_name==KEEPER:
            import design83
            plane=np.linalg.inv(np.asarray(final[KEEPER]['print_to_assembly']))
            top_of_strap=np.array([0.,np.mean(design83.STRAP_Y),design83.STRAP_Z[1],1.])
            first_z=round(float((plane@top_of_strap)[2]),3)
            lo,hi,options=first_strap_layers(first_z)
            assert first_z>=.6
            span=ET.SubElement(obj,'range',min_z=lo,max_z=hi)
            for key,v in options.items():ET.SubElement(span,'option',opt_key=key).text=v
        obj.set('id',str(donor_index+len(CLICK_NAMES)));r.append(obj)
    value(c.find('plate'),'plater_name','R83 wired XIAO and click-retainer trial')
    ET.register_namespace('',tag('')[1:-1])
    for f,tree in ((MODEL,m),(SETTINGS,c),(RANGES,r)):files[f]=ET.tostring(tree,encoding='utf-8',xml_declaration=True)
    assert set(frames)==set(NAMES)
    with ZipFile(target,'w',ZIP_DEFLATED) as z:
        for f,data in files.items():z.writestr(f,data)
    write(target.with_suffix('.frame.json'),dict(parts=frames,layout_sha256=digest(target)))
    embed(target)
    frame=read(target.with_suffix('.frame.json'));frame['layout_sha256']=digest(target)
    write(target.with_suffix('.frame.json'),frame)


if __name__=='__main__':
    layout(Path(sys.argv[1]))
