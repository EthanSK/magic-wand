"""Independent, offline checks on the full kit rather than its separate sources."""
from kit105 import *
from inventory100 import native_plate, same, metaval
from audit103 import sha, q, measure, audit, package, footprint, dilation, GRID, lost_islands
import numpy as np
from itertools import combinations
from hashlib import sha256


def check_layout(path, fixtures=None):
    with ZipFile(path) as f:
        model, options = [ET.fromstring(f.read(n)) for n in (MODEL, OPTIONS)]
        cfg = json.loads(f.read(PROFILE))
    assert cfg['enable_prime_tower']=='1' and cfg['timelapse_type']=='1'
    assert cfg['filament_colour']==['#AF7933']
    objs = options.findall('object')
    ids = [o.get('id') for o in objs]
    same([metaval(o,'name') for o in objs], NAMES, 'project')
    same([it.get('objectid') for it in model.find('{*}build') if it.get('printable')=='1'], ids,'build')
    same([metaval(o,'object_id') for o in options.findall('plate/model_instance')],ids,'instances')
    for obj, name in zip(objs,NAMES,strict=True):
        expected = [name, *(fixtures or {}).get(name, ())]
        if name == 'Key_Carrier':
            expected += ['External split rod-rim and bay-edge print support',
                         'Removable low deck ties, shell side braces and two-layer stabilizing foot']
        if name == 'XIAO_Rod_Holder':
            expected += ['REMOVE AFTER PRINT - XIAO_Rod_Holder tear-off pads']
        same([metaval(x,'name') for x in obj.findall("part[@subtype='normal_part']")],expected,name)
        root = model.find("{*}resources/{*}object[@id='%s']/{*}components"%obj.get('id'))
        same([c.get('objectid') for c in root],[p.get('id') for p in obj.findall('part')],name)
    return cfg


def footprint_stats(p, roles):
    lv=np.rint(p[:,7]*5).astype(int)
    origin=np.floor(p[:,:2].min(0))-2
    dims=tuple(np.ceil((np.ceil(p[:,:2].max(0))+2-origin)[::-1]/GRID).astype(int))
    area=lambda a:round(float(a.sum()*GRID**2),3)
    support_ids=[i for i,n in enumerate(roles) if n.startswith('Support')]
    omit=[i for i,n in enumerate(roles) if n.startswith(('Support','Skirt','Prime tower','Brim','Raft'))]
    islands=[]
    stats=dict(layers=int(lv.max()))
    backing = {}
    # A one-layer breakaway gap above support is deliberate. Test the complete
    # printed component for any disconnected new starts on every layer.
    assert np.all(np.diff(lv)>=0)
    boundaries=np.searchsorted(lv,np.arange(1,stats['layers']+2))
    for k,(a,b) in enumerate(zip(boundaries,boundaries[1:]),1):
        part=p[a:b]
        current=footprint(part[~np.isin(part[:,5],omit)],origin,dims)
        backing[k]=footprint(part[np.isin(part[:,5],support_ids)],origin,dims)
        if k==1:
            stats.update(contact_mm2=area(current),with_brim_mm2=area(footprint(part,origin,dims)))
        else:
            if k==2:
                stats['second_layer_join_mm2']=area(before&current)
            against=dilation(before,1)  # same 0.1 mm raster allowance as support51
            if k>2:
                under=backing[k-2] | backing[k-1]
                if k>3:
                    under |= backing.pop(k-3)  # support gap can round up to two layers
                if under.any():
                    against=before|dilation(under,2)
            islands.extend([k,island] for island in lost_islands(current,against,origin))
        before=current
    return dict(**stats, floating=islands)


def inspect(path, project, fixtures=None):
    folder = path.parent
    cfg = check_layout(project, fixtures)
    native = json.loads(path.with_suffix('.native.json').read_text())
    assert native['archive_sha256']==sha(path) and native['return_code']==0
    assert not native['plates'][0]['warning_message']
    with ZipFile(path) as f:
        xml=ET.fromstring(f.read('Metadata/slice_info.config'))
        program=f.read('Metadata/plate_1.gcode')
        for n in ('plate_1.png','top_1.png'):
            (folder/n).write_bytes(f.read('Metadata/'+n))
        config=json.loads(f.read(PROFILE))
    native_plate(xml,NAMES)
    assert config['printer_model']=='Bambu Lab A1 mini' and config['nozzle_diameter']==['0.4']
    assert config['curr_bed_type']=='Textured PEI Plate' and config['filament_type']==['PETG']
    assert config['nozzle_temperature']==['245'] and config['textured_plate_temp']==['60']
    assert config['extruder_offset']==['0x0']
    assert all(config[k]==cfg[k] for k in ('filament_colour','enable_prime_tower','timelapse_type'))
    audit(path, project, folder/'machine.json', expected=set(NAMES))
    tower=measure(path)
    print('tower',tower['minimum_other_part_gap_first_two_layers_mm'],flush=True)
    assert tower['minimum_other_part_gap_first_two_layers_mm']>2
    assert all(not a['unbacked_islands'] for a in tower['root_joints'])
    v,roles,_=q.extrusion_points(program.decode(),.066)
    layer=np.rint(v[:,7]*5).astype(int)
    # Some lip-free paddles need one pair of unequal layers at the switch
    # tip. Read it from every project object. Rounding alone must never
    # accept off-grid output or let two layers share a footprint index.
    with ZipFile(project) as layout:
        bands=ET.fromstring(layout.read(LAYERS))
    custom={}
    for obj in bands:
        spans=[tuple(round(float(x),5) for x in (r.get('min_z'),r.get('max_z'),opt.text))
               for r in obj for opt in r.findall("option[@opt_key='layer_height']")
               if abs(float(opt.text)-.2)>.0001]
        if spans:
            custom[int(obj.get('id'))]=spans
    target=layer*.2
    if custom:
        assert set(custom)==set(range(1,len(NAMES)+1))
        pair=custom[1]
        assert len(pair)==2 and all(spans==pair for spans in custom.values())
        (start,joint,first),(join,end,second)=pair
        assert start==.8 and end==1.2 and joint==join and .92<=joint<=1.08
        assert abs(joint-start-first)<.0001 and abs(end-joint-second)<.0001
        assert np.all(np.isin([4,5,6,7],layer))
        target[layer==5]=joint
    assert np.max(abs(target-v[:,7]))<.001
    assert (v[:,:2]-v[:,3:4]/2).min()>0 and (v[:,:2]+v[:,3:4]/2).max()<180
    prime=v[:,5]==roles.index('Prime tower')
    report=dict(tower=tower,tower_layers=len(np.unique(layer[prime])), gcode_sha256=sha256(program).hexdigest(),
                materials=xml.find('plate/filament').attrib,archive=sha(path),heights={},rod={},parts={})
    assert report['tower_layers']==layer.max()
    bounds={}
    for obj in xml.findall('plate/object'):
        name=obj.get('name')
        assert obj.get('skipped')=='false'
        p=v[(v[:,6]==int(obj.get('identify_id')))&~prime]
        stats=footprint_stats(p,roles)
        print(name,str(stats)[:400],flush=True)
        report['parts'][name]=stats
        bounds[name]=[(p[:,:2]-p[:,3:4]/2).min(0),(p[:,:2]+p[:,3:4]/2).max(0)]
        if name in ('Key_Carrier','XIAO_Rod_Holder'):
            kind='print-xiao' if name.startswith('XIAO') else 'print-keys'
            mat=json.loads((previous(102,kind+'/qualification.json')).read_text())['part']['assembly_to_machine']
            x,y=np.array(mat)[:2,3]
            if kind=='print-xiao':
                x,y=249-y,x-79.76
            radius=np.hypot(v[:,0]-x,v[:,1]-y)-v[:,3]*.5
            near=radius<4.5
            brim=v[:,5]==roles.index('Brim')
            support=np.isin(v[:,5],[i for i,n in enumerate(roles) if n.startswith('Support')])
            report['rod'][name]=dict(inner=float(radius[~brim].min()),
                brim_layers=np.unique(layer[brim&(radius<4)]).tolist(),support=float(radius[support].min()))
    report['full_width_gaps']={f'{a} / {b}':round(float(np.linalg.norm(np.maximum(0,
        np.maximum(bounds[a][0]-bounds[b][1],bounds[b][0]-bounds[a][1])))),3) for a,b in combinations(NAMES,2)}
    print(report['rod'], 'closest',min(report['full_width_gaps'].items(),key=lambda s:s[1]),flush=True)
    prev.write_json(folder/'beads.json',report)
    assert min(report['full_width_gaps'].values())>1.
    assert all(x['inner']>3.8 and x['support']>4 for x in report['rod'].values())
    assert all(not s['floating'] and s['second_layer_join_mm2']>3 for s in report['parts'].values())
    return report


if __name__=='__main__':
    folder=Path(sys.argv[1])
    inspect(folder/'OP1-hinge.gcode.3mf',folder.parent/'layout.3mf' if folder.name=='reopened' else folder/'layout.3mf')
