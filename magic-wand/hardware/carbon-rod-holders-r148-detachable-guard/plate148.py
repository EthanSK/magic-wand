"""Rebuild a complete, labelled A1 mini plate. Offline only."""
from copy import deepcopy
from xml.etree import ElementTree as ET
from design148 import (box,GUIDE,GUARDS,PART,OUT,LABEL,CREDIT,read,sha,r108,r110,Path,os,sys,np)
from plate139 import (unpack,write,save_frame,metaval,pair,pose,reslice,key_kit,night,
                       CARRIER, PADDLE,export,checks,add_item)
from plate141 import LAYOUT as CORE,PADDLE_CREDIT
from plate147 import LAYOUT as SENSE,FIXTURES
import plate140
from plate140 import TIES,MARK,PITCH

PLATE=OUT/'plate'
LAYOUT=PLATE/'layout.3mf'
KIT='R148-Removable-Guards-and-XIAO-A1-mini-PETG-print-only.3mf'
SCOPE='wand'
NAMES=key_kit.plan(GUIDE,scope=SCOPE)
TRIALS=list(GUARDS.values())


def native(file):
    data,mesh,cfg,bands=unpack(file)
    frame=read(file.with_suffix('.frame.json'))
    assert frame['layout_sha256']==sha(file)
    nodes=mesh.find('{*}resources')
    source={}
    for item,obj,band in zip(mesh.find('{*}build'),cfg.findall('object'),bands,strict=True):
        name=metaval(obj,'name')
        assert item.get('objectid')==obj.get('id')
        row=frame['parts'][name]
        src=(file.parent/row['source']).resolve(strict=True)
        assert sha(src)==row['source_sha256']
        row.update(source=os.path.relpath(src,PLATE),donor_layout_sha256=sha(file))
        children=[nodes.find("{*}object[@id='%s']"%node.get('id')) for node in [*obj.findall('part'),obj]]
        source[name]=(item,obj,children,band,row)
    return data,source


def separate(name,source):
    item,obj,nodes,band,row=deepcopy(source)
    child,parent=nodes
    key=next(k for k,v in GUARDS.items() if v==name)
    i=TRIALS.index(name)
    path=OUT/(key+'.stl')
    # The long leaf and its root lie in the bed plane. The slit opens
    # to the outside and the split is never filled with a fixture.
    m=r108.load(path)
    matrix=np.eye(4)
    matrix[:3,:3]=[[1,0,0],[0,0,1],[0,-1,0]]
    b=np.array(m.bounding_box()).reshape(2,3)
    matrix[:3,3]=[-b[:,0].mean(),-b[:,2].mean(),b[1,1]]
    shape=r110.on_grid(r110.on_grid(m.transform(matrix[:3])))
    assert abs(m.volume()-shape.volume())<.002 and len(shape.decompose())==1
    root,leaf=str(8801+i*2),str(8800+i*2)
    part=obj.find('part')
    assert len(obj.findall('part'))==1
    for node,uid in ((parent,root),(obj,root),(child,leaf),(part,leaf)):
        node.set('id',uid)
    parent.find('{*}components/{*}component').set('objectid',leaf)
    item.set('objectid',root)
    for node in (obj,part):pair.put(node,'name',name)
    origin=np.eye(4)
    origin[:2,3]=[19.+33*i,72.]
    item.set('transform',' '.join(map(str,origin[:3].T.ravel())))
    row=dict(source=os.path.relpath(path,PLATE),source_sha256=sha(path),
             assembly_to_machine=(origin@matrix).tolist())
    for k,v in dict(enable_support=1,support_type='normal(auto)',support_style='snug',
                    support_top_z_distance=.2,support_on_build_plate_only=1,support_threshold_angle=38,
                    support_object_xy_distance=.48,support_remove_small_overhang=0,
                    brim_type='outer_only',brim_width=3.2,brim_object_gap=.1,wall_loops=4,
                    inner_wall_line_width=.36,outer_wall_line_width=.36,
                    overhang_4_4_speed=10,overhang_totally_speed=10).items():
        pair.put(obj,k,str(v))
    return (item,obj,nodes,band,row),shape


def build():
    PLATE.mkdir(exist_ok=True)
    _,core=native(CORE)
    profile,sense=native(SENSE)
    data,mesh,cfg,bands=unpack(CORE)
    assert data['Metadata/project_settings.config']==profile['Metadata/project_settings.config']
    # Shift the tower toward the front, leaving the guard brims clear.
    import json
    profile=json.loads(data['Metadata/project_settings.config'])
    profile['wipe_tower_y']=['13.0']
    data['Metadata/project_settings.config']=json.dumps(profile,indent=2).encode()
    plate=cfg.find('plate')
    pair.put(plate,'plater_name','R148 Removable guards and XIAO')
    res,items=mesh.find('{*}resources'),mesh.find('{*}build')
    for node in res,items,bands,cfg.find('assemble'):node[:]=[]
    for obj in cfg.findall('object'):cfg.remove(obj)
    for inst in plate.findall('model_instance'):plate.remove(inst)
    frame=dict(parent_layout_sha256=sha(CORE),xiao_layout_sha256=sha(SENSE),guide=sha(GUIDE),
               names=NAMES,parts={},development=dict(credit=PADDLE_CREDIT,carrier=CREDIT,
               identifies=[CARRIER,*TRIALS],xiao=read(SENSE.with_suffix('.frame.json'))['development']))
    assert len(NAMES)==19 and set(sense)==set(key_kit.plan(GUIDE,scope='xiao'))
    for index,name in enumerate(NAMES,1):
        if name in TRIALS:
            group,shape=separate(name,core['OP1_Rounded_End_Post'])
        else:
            group=(sense if name in sense else core)[name]
        item,obj,children,band,row=group
        night(obj)
        pair.put(obj,'overhang_2_4_speed','22')
        pair.put(obj,'overhang_3_4_speed','15')
        res.extend(children)
        add_item(cfg,items,item,obj)
        if name==CARRIER:
            mat=np.linalg.inv(pose(item))@row['assembly_to_machine']
            raw=r108.load(PART).transform(mat[:3])
            body=r110.on_grid(r110.on_grid(raw))
            assert abs(body.volume()-raw.volume())<.003 and len(body.decompose())==1
            # Old manual support volumes for integral returns and shoulders
            # run through the new latch. Remove obsolete returns and crop the
            # shoulder enforcers to the key deck, short of the through-slots.
            links=children[-1].find('{*}components')
            for uid in ['2000','2001']:
                res.remove(res.find("{*}object[@id='%s']"%uid))
                links.remove(links.find("{*}component[@objectid='%s']"%uid))
                obj.remove(obj.find("part[@id='%s']"%uid))
            for uid,lo,hi in [('2002',-31,-15.7),('2003',17.5,31)]:
                shoulder=box((lo,9.1,8.1),(hi,14.9,11.1))
                export(res,obj,shoulder.transform(mat[:3]),uid)
            orig=plate140.CREDIT
            try:
                plate140.CREDIT=CREDIT
                feet=plate140.pads(body)
            finally:
                plate140.CREDIT=orig
            for uid,m in zip(('1','7100','7101'),(body,*feet),strict=True):
                r110.tight(uid,m)
                export(res,obj,m,uid)
            pair.put(obj,'overhang_4_4_speed','9')
            pair.put(obj,'overhang_totally_speed','9')
            row.update(source=os.path.relpath(PART,PLATE),source_sha256=sha(PART))
        if name in TRIALS:
            export(res,obj,shape,obj.find('part').get('id'))
        band.set('id',str(index))
        bands.append(band)
        frame['parts'][name]=row
    assert len(res)==len({r.get('id') for r in res})
    project=write(PLATE,data,mesh,cfg,bands,frame)
    save_frame(project,frame)
    checks.NAMES=NAMES
    checks.check_layout(project,FIXTURES)
    return project


if __name__=='__main__':
    folder=Path(sys.argv[1])
    project=build()
    reslice(reslice(project,folder/'primary'),folder/'reopened')
