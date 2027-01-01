"""Replacement guards only. Two physical copies of each handed part, one native object per hand."""
from design149 import d, OUT, GUIDE, Path, sys, np
import plate148 as p

PLATE=OUT/'plate'
LAYOUT=PLATE/'layout.3mf'
KIT='R149-Two-Guard-Pairs-A1-mini-PETG-print-only.3mf'
NAMES=p.TRIALS
TUNING=dict(brim_width=7.4,brim_object_gap=0,brim_type='outer_only',support_style='grid',
    support_base_pattern_spacing=1.05,support_interface_top_layers=3,support_object_xy_distance=.4,
    support_speed=22,support_interface_speed=18,outer_wall_speed=16,inner_wall_speed=20,
    internal_solid_infill_speed=24,top_surface_speed=20,sparse_infill_speed=24,bridge_speed=11,
    outer_wall_acceleration=320,inner_wall_acceleration=450,overhang_2_4_speed=14,overhang_3_4_speed=10)

def build():
    PLATE.mkdir(exist_ok=True)
    p.OUT,p.PLATE=OUT,PLATE
    _,core=p.native(p.CORE)
    data,mesh,cfg,bands=p.unpack(p.LAYOUT)
    plate=cfg.find('plate')
    p.pair.put(plate,'plater_name','R149 two guard pairs GPT 6.3')
    res,items=mesh.find('{*}resources'),mesh.find('{*}build')
    for node in res,items,bands,cfg.find('assemble'):node[:]=[]
    for obj in cfg.findall('object'):cfg.remove(obj)
    for inst in plate.findall('model_instance'):plate.remove(inst)
    frame=dict(parent_layout_sha256=d.sha(p.LAYOUT),guide=d.sha(GUIDE),names=NAMES,parts={},
               development=dict(credit='GPT 6.3 R149',identifies=NAMES,
               label_location='Plate name only. No safe marking area on spring, seats or finger face.'))
    assert NAMES==p.key_kit.plan(GUIDE,scope='keys',only=NAMES)
    for i,name in enumerate(NAMES):
        (item,obj,children,band,row),shape=p.separate(name,core['OP1_Rounded_End_Post'])
        p.night(obj)
        for k,v in TUNING.items(): p.pair.put(obj,k,str(v))
        local=np.linalg.inv(p.pose(item))@row['assembly_to_machine']
        transforms=[]
        copies=[]
        for y in (83,128):
            origin=np.eye(4)
            origin[:2,3]=[64+45*i,y]
            transforms.append((origin@local).tolist())
            copies.append(shape.translate((0,y-105.5,0)))
        origin[1,3]=105.5
        item.set('transform',' '.join(map(str,origin[:3].T.ravel())))
        row.update(assembly_to_machine=transforms[0],copy_transforms=transforms,quantity=len(copies))
        both=copies[0]+copies[1]
        assert len(both.decompose())==2 and abs(both.volume()-2*shape.volume())<.001
        res.extend(children)
        p.add_item(cfg,items,item,obj)
        p.export(res,obj,both,obj.find('part').get('id'))
        band.set('id',str(i+1))
        bands.append(band)
        frame['parts'][name]=row
    project=p.write(PLATE,data,mesh,cfg,bands,frame)
    p.save_frame(project,frame)
    return project

if __name__=='__main__':
    folder=Path(sys.argv[1])
    project=build()
    p.reslice(p.reslice(project,folder/'primary'),folder/'reopened')
