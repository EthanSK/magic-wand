"""Compose the changed parts and their essential loose fittings into one A1 mini job. No machine control."""
import os
from pathlib import Path
import subprocess
import sys
import json
from xml.etree import ElementTree as ET
from zipfile import ZipFile
import numpy as np
from plate111 import (OUT, H, OLD, MODEL, OPTIONS, LAYERS, PROFILE, LOOSE, key, loose,
                      xiao, unpack, write, read, save, save_frame, pair, metaval, digest)

PLATE=OUT/'plate'
HOLDER='XIAO_Rod_Holder'
PEG='XIAO_Keeper_Lock_Peg'
PEGS=[PEG, 'XIAO_Second_Lock_Peg']
FITTINGS={'Lift_Stop_Bar':'paddle_stop','Hinge_Pin':'hinge_pin','Pin_Clip':'pin_clip',
          'Pin_Clip_Spare':'pin_clip','DFR_Clip_Left':'clip_left','DFR_Clip_Right':'clip_right'}
NAMES=['Key_Carrier',*LOOSE,*FITTINGS,HOLDER,*PEGS]
LABEL='R111-Compact-Keys-Touch-and-XIAO-Lock-A1-mini-PETG-print-only.3mf'
SLICE=next(H.glob('*-r45-*/slice45.py'))


def assemble(folder, *, carrier=None, paddle=None, holder=None, title='R111 compact keys, touchpad and XIAO lock'):
    from kit105 import SHIFTS
    from audit108 import checks
    # Regenerate the qualified subassemblies. Preserve the painted supports
    # and their object-specific speeds. Only the placement changes in XY.
    src=Path(os.environ['AGENT_SCRATCH_DIR'])/'components'
    key(src/'key',carrier)
    loose(src/'moving',paddle)
    for kind in ('holder','peg'):
        if kind=='holder' and holder is not None:
            from plate111 import xiao_part
            xiao_part(src/kind,HOLDER,holder)
        else:
            xiao(src/kind)
    path=src/'key/layout.3mf'
    data,m,o,r=unpack(path)
    folder.mkdir(exist_ok=True,parents=True)
    parts=read(path.with_suffix('.frame.json'))['parts']
    for row in parts.values():
        row['source']=os.path.relpath(path.parent/row['source'],folder)
    resources=m.find('{*}resources')
    build=m.find('{*}build')
    ids={n.get('id') for n in resources}
    fresh=iter(range(1201,1300))
    plate=o.find('plate')
    pair.put(plate,'plater_name',title)
    for group,alias in [('moving',None),('fittings',None),('holder',None),('peg',PEGS[0]),('peg',PEGS[1])]:
        file=(OLD if group=='fittings' else src/group)/'layout.3mf'
        _,geom,config,layers=unpack(file)
        frame=read(file.with_suffix('.frame.json'))
        assert frame['layout_sha256']==digest(file)
        ranges={int(row.get('id')):row for row in layers}
        for ordinal,obj in enumerate(config.findall('object'),1):
            name=metaval(obj,'name')
            if group=='fittings' and name not in FITTINGS:
                continue
            target=alias or name
            if group=='fittings':
                # These assemblies are unchanged. The original pad and pin placement
                # come directly from the checked R110 plate.
                actor=FITTINGS[name]
                mesh=lambda root: root/read(root/'assembly-guide.json')['modules']['pin_hinge']['actors'][actor]['file']
                assert digest(mesh(OUT))==digest(mesh(OLD.parent))
                info=frame['parts'].get(name,dict(source=os.path.relpath(mesh(OUT),file.parent),
                         source_sha256=digest(mesh(OUT))))
                info['donor_layout_sha256']=digest(file)
                info['donor_object_id']=obj.get('id')
            else:
                info=frame['parts'][name]
            original=obj.get('id')
            item=geom.find("{*}build/{*}item[@objectid='%s']"%original)
            node=geom.find("{*}resources/{*}object[@id='%s']"%original)
            children=node.find('{*}components')
            assert {v.get('objectid') for v in children}=={v.get('id') for v in obj.findall('part')}
            mapping={k:str(next(fresh)) for k in [*(p.get('id') for p in obj.findall('part')),original]}
            for comp in children:
                old=comp.get('objectid')
                part=geom.find("{*}resources/{*}object[@id='%s']"%old)
                comp.set('objectid',mapping[old])
                part.set('id',mapping[old])
                if part.get('name')==name:part.set('name',target)
                resources.append(part)
            new=mapping[original]
            for part in obj.findall('part'):
                part.set('id',mapping[part.get('id')])
            for meta in obj.iter('metadata'):
                if meta.get('value')==name:meta.set('value',target)
            node.set('id',new)
            if node.get('name')==name:node.set('name',target)
            obj.set('id',new)
            item.set('objectid',new)
            xf=np.eye(4)
            local=np.eye(4)
            local[:3]=np.fromstring(item.get('transform'),sep=' ').reshape(4,3).T
            if name==HOLDER:
                xf[:2,:2]=[[0,-1],[1,0]]
                xf[:2,3]=SHIFTS[HOLDER]
            elif name==PEG:
                xf[:2,3]=[105+25*PEGS.index(target),151]-local[:2,3]
                pair.put(obj,'brim_width','5')
                pair.put(obj,'brim_type','outer_only')
            item.set('transform',' '.join(map(str,(xf@local)[:3].T.flatten())))
            if 'assembly_to_machine' in info:
                info['assembly_to_machine']=(xf@np.array(info['assembly_to_machine'])).tolist()
            else:
                info['pad_to_machine']=local.tolist()
            info['source']=os.path.relpath(file.parent/info['source'],folder)
            parts[target]=info
            resources.append(node)
            o.insert(len(build),obj)
            build.append(item)
            instance=ET.SubElement(plate,'model_instance')
            for k,v in [('object_id',new),('instance_id','0'),('identify_id',new)]:
                ET.SubElement(instance,'metadata',key=k,value=v)
            speed=ranges.get(ordinal)
            if speed is not None:
                speed.set('id',str(len(build)))
                r.append(speed)
            assert ids.isdisjoint(mapping.values())
            ids.update(mapping.values())
    assert [metaval(n,'name') for n in o.findall('object')]==NAMES==list(parts)
    settings=json.loads(data[PROFILE])
    settings['wall_generator']='arachne'
    data[PROFILE]=json.dumps(settings,indent=2).encode()
    frame=dict(names=NAMES,parts=parts)
    path=write(folder,data,m,o,r,frame)
    save_frame(path,frame)
    checks.NAMES=NAMES
    checks.check_layout(path)
    print('ranges',[(t.tag,t.get('id')) for t in r],flush=True)
    return path


def reslice(source,folder):
    folder.mkdir(parents=True,exist_ok=True)
    dest=folder/'Complete.gcode.3mf'
    # Each Studio export owns a fresh scratch directory, including its warning log.
    scratch = Path(os.environ['AGENT_SCRATCH_DIR']) / folder.name
    scratch.mkdir()
    subprocess.run([sys.executable,SLICE,source,dest],check=True,
                   env={**os.environ,'AGENT_SCRATCH_DIR':str(scratch)})
    assert 'got warnings:' not in (scratch/'native/slice.log').read_text()
    return dest


if __name__=='__main__':
    dest=Path(sys.argv[1])
    project=assemble(PLATE)
    primary=reslice(project,dest/'primary')
    reopened=reslice(primary,dest/'reopened')
