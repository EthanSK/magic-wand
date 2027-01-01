"""Check each loose guard in both native Studio passes against a sliced R148 carrier."""
from design149 import d,GUIDE,OUT,Path,np,sys
from plate149 import NAMES,PLATE,LAYOUT,KIT,p
from audit136 import program,checks,save
from tracks148 import local,measure,CARRIER
from mass104 import count
from zipfile import ZipFile
from xml.etree import ElementTree as ET
from hashlib import sha256
from itertools import combinations
import json
import matplotlib.pyplot as plt

def carrier_data(path):
    f=next(path.glob('*print-only.3mf'))
    frame=d.read(path/'layout.frame.json')
    assert d.sha(f)==d.read(path/'print-only.json')['sha256']
    assert frame['parts'][CARRIER]['source_sha256']==d.sha(d.PART)
    raw,ids=program(f)
    v,r,_=checks.q.extrusion_points(raw,.05)
    return d.sha(f),local(v,r,ids,frame['parts'],CARRIER)

def deposits(g,roles,origin_y,axs):
    o=np.floor(g[:,:2].min(0))-2
    dims=tuple(np.ceil((np.ceil(g[:,:2].max(0))+2-o)[::-1]/checks.GRID).astype(int))
    layer=np.rint(g[:,7]*5).astype(int)
    supp=np.isin(g[:,5],[i for i,s in enumerate(roles) if s.startswith('Support')])
    brim=g[:,5]==roles.index('Brim')
    def mask(which):return checks.footprint(g[which],o,dims)
    def size(m):return round(float(m.sum()*checks.GRID**2),3)
    base=mask((layer==1)&~supp)
    areas=sorted([i['area_mm2'] for i in checks.lost_islands(base,np.zeros_like(base),o)],reverse=True)
    joins=[]
    for j in range(21,51):
        current=mask((layer==j)&~supp&~brim)
        prev=mask((layer==j-1)&~supp&~brim)
        joins.append(size(current&prev))
    print('Root, base and support join',min(joins),areas[:3],size(mask(supp&(layer==1))&mask(supp&(layer==2))),flush=True)
    for ax,h in zip(axs,[1,2,21,36,48,53,58,61,64,68,97,128]):
        for m,c in [(brim,'teal'),(supp,'#bf6099'),(~(supp|brim),'#162e59')]:
            u=g[m&(layer==h)]
            if len(u):ax.scatter(u[:,0],u[:,1],color=c,s=3.2,lw=0)
        ax.set(xlim=(g[:,0].min()-1,g[:,0].max()+1),ylim=(origin_y-16,origin_y+16),aspect='equal',title='L'+str(h))
        ax.axis('off')
    assert min(joins)>8 and areas[0]>360
    return dict(connected_brim_mm2=areas[0],minimum_root_overlap_mm2=min(joins),
                support_join_mm2=size(mask(supp&(layer==1))&mask(supp&(layer==2))))

def inspect(file,frame,carrier):
    folder=file.parent
    native=d.read(file.with_suffix('.native.json'))
    assert native['archive_sha256']==d.sha(file) and native['return_code']==0
    assert len(native['plates'])==1 and not native['plates'][0]['warning_message']
    kit=p.key_kit.check(GUIDE,[file],scope='keys',only=NAMES)
    with ZipFile(file) as z:
        assert z.testzip() is None
        xml=ET.fromstring(z.read('Metadata/slice_info.config'))
        cfg=json.loads(z.read(checks.PROFILE))
        for fn in ('plate_1.png','top_1.png'):(folder/fn).write_bytes(z.read('Metadata/'+fn))
    checks.native_plate(xml,NAMES)
    assert cfg['printer_model']=='Bambu Lab A1 mini' and cfg['nozzle_diameter']==['0.4']
    assert cfg['curr_bed_type']=='Textured PEI Plate' and cfg['filament_type']==['PETG']
    assert cfg['nozzle_temperature']==['245'] and cfg['textured_plate_temp']==['60']
    assert cfg['timelapse_type']=='1' and cfg['enable_prime_tower']=='1'
    raw,ids=program(file)
    assert set(ids)==set(NAMES)
    machine=folder/'machine.json'
    checks.audit(file,LAYOUT,machine,expected=set(NAMES))
    tested=d.read(machine)
    assert tested['machine']['passed'] and tested['archive_sha256']==d.sha(file)
    tower=checks.measure(file)
    assert tower['minimum_other_part_gap_first_two_layers_mm']>2
    assert all(not j['unbacked_islands'] for j in tower['root_joints'])
    v,roles,_=checks.q.extrusion_points(raw,.05)
    prime=v[:,5]==roles.index('Prime tower')
    assert (v[:,:2]-v[:,3:4]/2).min()>0 and (v[:,:2]+v[:,3:4]/2).max()<180
    report=dict(kit=kit,tower=tower,gcode_sha256=sha256(raw.encode()).hexdigest(),
                archive=d.sha(file),machine=tested,filament=count(file),parts={})
    parts=frame['parts']
    bounds={}
    fig,axes=plt.subplots(4,3,figsize=(8,11),layout='constrained')
    plan,traces=plt.subplots(4,12,figsize=(20,7),layout='constrained')
    for i,name in enumerate(NAMES):
        row=parts[name]
        group=v[(v[:,6]==ids[name])&~prime]
        assert len(row['copy_transforms'])==row['quantity']==2
        split=np.mean(np.array(row['copy_transforms'])[:,1,3])
        for j,m in enumerate(row['copy_transforms']):
            key=name+'_'+str(j+1)
            g=group[(group[:,1]>=split)==bool(j)]
            stats=checks.footprint_stats(g,roles)
            print(key,len(g),str(stats)[:250],flush=True)
            assert stats['layers']==len(np.unique(v[prime,7]))==137 and stats['second_layer_join_mm2']>3
            assert not stats['floating'],stats
            stats.update(deposits(g,roles,m[1][3],traces[i*2+j]))
            guard=local(g,roles,ids,{name:dict(assembly_to_machine=m)},name)
            stats['sections']=measure((-1,1)[i],carrier,guard,axes[i*2+j])
            bounds[key]=[(g[:,:2]-g[:,3:4]/2).min(0),(g[:,:2]+g[:,3:4]/2).max(0)]
            report['parts'][key]=stats
    for f,fn in [(fig,'fits'),(plan,'layers')]:
        f.savefig(folder/(fn+'.png'),dpi=100);plt.close(f)
    gaps=[np.linalg.norm(np.maximum(0,np.maximum(b[0]-a[1],a[0]-b[1]))) for a,b in combinations(bounds.values(),2)]
    report['minimum_part_gap_mm']=float(min(gaps))
    assert min(gaps)>2 and len(bounds)==4
    return report

def run(work,baseline):
    frame=d.read(LAYOUT.with_suffix('.frame.json'))
    fit=OUT/'fit.json'
    assert d.read(fit)['guide']==d.sha(GUIDE)==frame['guide']
    assert frame['layout_sha256']==d.sha(LAYOUT) and frame['parent_layout_sha256']==d.sha(p.LAYOUT)
    assert all(d.sha(PLATE/e['source'])==e['source_sha256'] for e in frame['parts'].values())
    for name,digest in d.read(GUIDE)['sources']['meshes_sha256'].items():
        assert d.sha(OUT/name)==digest
    checks.NAMES=NAMES
    checks.check_layout(LAYOUT)
    previous,carrier=baseline
    report=dict(layout=d.sha(LAYOUT),guide=d.sha(GUIDE),reference_plate_sha256=previous,physical_fit_verified=False)
    for tag in ('primary','reopened'):
        report[tag]=inspect(work/tag/'Complete.gcode.3mf',frame,carrier)
    for name in report['primary']['parts']:
        a,b=(report[tag]['parts'][name] for tag in ('primary','reopened'))
        for field in ('contact_mm2','second_layer_join_mm2','with_brim_mm2','minimum_root_overlap_mm2'):
            assert abs(a[field]-b[field])<max(.5,.02*a[field]),(name,field,a,b)
    proofs=[PLATE/'checks.json',LAYOUT.with_suffix('.frame.json'),fit]
    save(proofs[0],report)
    package=checks.package(work/'primary/Complete.gcode.3mf',PLATE/KIT,set(NAMES),proofs)
    kit=p.key_kit.check(GUIDE,[package],scope='keys',only=NAMES)
    assert kit['plates'][0]['gcode']==report['primary']['gcode_sha256']
    save(PLATE/'kit.json',kit)
    p.key_kit.check(GUIDE,[package],scope='keys',only=NAMES,receipt=PLATE/'kit.json')
    print('Checked',kit['plates'][0]['sha256'])

if __name__=='__main__':
    run(Path(sys.argv[1]),carrier_data(Path(sys.argv[2])))
