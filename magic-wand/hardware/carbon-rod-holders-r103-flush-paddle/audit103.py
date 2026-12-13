"""A1 mini validation using both fresh native slices. No printer commands."""
import hashlib
import json
from pathlib import Path
import sys
import numpy as np
from xml.etree import ElementTree as ET
from zipfile import ZipFile
from plate103 import PRINT,PROJECT,NAMES,H,OUT,POSES,native_plate

sys.path.extend(str(d) for d in sorted(H.glob('carbon-rod-holders-r*')))
from parts52 import audit
from support51 import q,footprint,dilation,lost_islands,GRID
from tower_check52 import measure
from release_accessories52 import package


def sha(file):
    return hashlib.sha256(file.read_bytes()).hexdigest()


def inspect(archive,editable,stage,plot=False):
    with ZipFile(archive) as f:
        cfg=json.loads(f.read('Metadata/project_settings.config'))
        code=f.read('Metadata/plate_1.gcode').decode()
        xml=ET.fromstring(f.read('Metadata/slice_info.config'))
    native_plate(xml,NAMES)
    owners={obj.get('name'):int(obj.get('identify_id')) for obj in xml.findall('plate/object')}
    assert all(o.get('skipped')=='false' for o in xml.findall('plate/object'))
    assert cfg['printer_model']=='Bambu Lab A1 mini' and cfg['nozzle_diameter']==['0.4']
    assert cfg['curr_bed_type']=='Textured PEI Plate' and cfg['filament_type']==['PETG']
    assert cfg['enable_prime_tower']=='1' and cfg['timelapse_type']=='1'
    assert cfg['nozzle_temperature']==['245'] and cfg['textured_plate_temp']==['60']
    assert cfg['extruder_offset']==['0x0']
    out=PRINT/(stage+'-machine.json')
    audit(archive,editable,out,expected=set(NAMES))
    tower=measure(archive)
    assert tower['minimum_other_part_gap_first_two_layers_mm']>2
    assert all(not a['unbacked_islands'] for a in tower['root_joints'])
    v,names,_=q.extrusion_points(code,.055)
    sup=np.isin(v[:,5],[i for i,t in enumerate(names) if t.startswith('Support')])
    aux=np.isin(v[:,5],[i for i,t in enumerate(names) if t.startswith(('Support','Prime tower','Brim','Skirt','Raft'))])
    lvl=np.rint(v[:,7]*5).astype(int)
    assert np.max(abs(lvl*.2-v[:,7]))<.001
    assert (v[:,:2]-v[:,3:4]*.5).min()>0 and (v[:,:2]+v[:,3:4]*.5).max()<180
    details={'tower':tower,'gcode_sha256':hashlib.sha256(code.encode()).hexdigest(),
             'layers':int(lvl.max()),'support_max_z':round(float(v[sup,7].max()),3)}
    assert 0<details['support_max_z']<=1.6
    for name,owner in owners.items():
        # All islands and bed contacts in actual machine coordinates. The seat
        # steps down onto a support interface with a one-layer release gap.
        zone=(v[:,6]==owner)
        origin=np.floor(v[zone,:2].min(0))-2
        dims=tuple(np.rint((np.ceil(v[zone,:2].max(0))+2-origin)[::-1]/GRID).astype(int))
        shape=lambda pick:footprint(v[pick],origin,dims)
        islands=[]
        prev=None
        for k in range(1,int(lvl[zone].max())+1):
            current=shape(zone&(lvl==k)&~aux)
            if k==1:
                info=dict(direct_mm2=round(float(current.sum()*GRID**2),2),
                    with_brim_mm2=round(float(shape(zone&(lvl==k)&~sup).sum()*GRID**2),2))
            else:
                if k==2:info['direct_to_layer2_mm2']=round(float((prev&current).sum()*GRID**2),2)
                against=prev|dilation(shape(zone&sup&(lvl==k-2)),2)
                for island in lost_islands(current,against,origin):
                    islands.append([k,island])
            prev=current
        info['floating']=islands
        print(stage,name,info,flush=True)
        details[name]=info
    # All extrusion types, including the supports. A stroke has finite width
    # horizontally and occupies its full layer height vertically.
    x,y,z=107-v[:,0],v[:,1]-53,20.97-v[:,7]+v[:,4]/2
    w,h=v[:,3]/2,v[:,4]/2
    fin=(abs(x)>=8.36-w)&(abs(x)<=10.33+w)
    through=fin&(z+h>11.03)&(z-h<12.94)
    assert through.any()
    left=through&(y<29.4)
    right=through&(y>29.4)
    edges=[float((y+w)[left].max()),float((y-w)[right].min())]
    lines=fin&(abs(y-29.4)<.9)
    sill_top=float((z+h)[lines&(z<12)].max())
    ceiling=float((z-h)[lines&(z>=12)].min())
    # Sample all layers crossing each side of the horizontal pin passage.
    barrel=(abs(x)<8.7)&(y>39)&(y<46)&(z>9)&(z<16)
    bore=np.hypot(np.maximum(abs(y-42.9)-w,0),np.maximum(abs(z-12.7)-h,0))
    assert barrel.sum()>200
    xbar,ybar=v[:,0]-106,v[:,1]-94
    split=(xbar>-14.43)&(xbar<-8.9)&(abs(ybar-29.4)<1.5)&(v[:,7]<1.21)
    assert split.sum()>200
    split_clear=abs(ybar[split]-29.4)-w[split]
    data=dict(window_edges_mm=edges,sill_top_mm=sill_top,roof_mm=ceiling,
              bore_min_radius_mm=float(bore[barrel].min()),fork_half_gap_mm=float(split_clear.min()),
              fork_brim_hits=int((aux[split]&(split_clear<.12)).sum()))
    for sign,side in [(-1,'left'),(1,'right')]:
        cut=(x*sign>8.35)&(x*sign<10.36)&(abs(y-29.4)<.45)&(z<11.05)
        assert cut.sum()>30
        bands=[]
        for k in np.unique(lvl[cut]):
            selected=cut&(lvl==k)
            bands.append([int(k),round(float((x+w)[selected].max()-(x-w)[selected].min()),3)])
        data[side+'_sill_layers_and_width_mm']=bands
    # Check the outer bead on both sides of the spring tip, rather than
    # assuming a CAD point will become a printable locking shoulder.
    outer=(v[:,5]==names.index('Outer wall')) & (xbar<-13.4) & (xbar>-14.45)
    for sign,side in [(-1,'near'),(1,'far')]:
        reach=sign*(ybar-29.4)+w
        hook=outer&(sign*(ybar-29.4)>0)&(abs(ybar-29.4)<1.6)
        peaks=[]
        for k in range(1,7):
            band=hook&(lvl==k)
            peaks.append(round(float(reach[band].max()-1.30),4))
        data[side+'_catch_past_guide_mm']=peaks
    if plot:
        print('catch reach past fixed guide',peaks,flush=True)
    print('openings',data,flush=True)
    details.update(data)
    if plot:
        import matplotlib
        matplotlib.use('Agg')
        from matplotlib import pyplot as plt
        fig,axes=plt.subplots(2,3,figsize=(13,8),layout='constrained')
        def draw(ax,mask,u,vv,title):
            for cls,col in [(mask&~aux,'#00655f'),(mask&aux&~sup,'#e2952d'),(mask&sup,'#ad4273')]:
                ax.scatter(u[cls],vv[cls],s=1.7,linewidths=0,c=col)
            ax.set_aspect('equal')
            ax.set_title(title)
        draw(axes[0,0],lvl==1,v[:,0],v[:,1],'Layer 1 · bed, brim and tower')
        draw(axes[0,1],(lvl<11)&(abs(x)<13)&(y<50),x,y,'Seat support in magenta')
        draw(axes[0,2],(abs(x)<8)&(y>39)&(z<16),y,z,'Through the hinge')
        for ax,sgn in zip(axes[1,:2],[-1,1]):
            draw(ax,fin&(x*sgn>0)&(y>25)&(y<34)&(z<16),y,z,('Left' if sgn<0 else 'Right')+' slide window')
        draw(axes[1,2],split,xbar,ybar,'Stop · fork clearance')
        fig.savefig(OUT/'paths.png',dpi=135);plt.close(fig)
    return details


def verify(primary,second):
    editable=PRINT/(PROJECT+'-editable.3mf')
    results={k:inspect(file,editable,k,k=='primary') for k,file in [('primary',primary),('reopened',second)]}
    for r in results.values():
        assert all(not r[n]['floating'] and r[n]['direct_to_layer2_mm2']>25 for n in NAMES)
        assert r['window_edges_mm'][0]<27.99 and r['window_edges_mm'][1]>30.81
        assert r['sill_top_mm']<11.03 and r['roof_mm']>12.94
        assert r['bore_min_radius_mm']>1.5 and r['fork_half_gap_mm']>.12
        for side in ('near','far'):
            reach=r[side+'_catch_past_guide_mm']
            assert min(reach)>.04 and max(reach)<.16,reach
        for key in ('left','right'):
            bands=r[key+'_sill_layers_and_width_mm']
            assert len(bands)>=5 and min(b[1] for b in bands)>1.6
    report=PRINT/'qualification.json'
    report.write_text(json.dumps(dict(physical_fit_verified=False,poses=POSES,models={f.name:sha(f) for f in (OUT/'models').glob('*.stl')},
                    editable=sha(editable),slices=results),indent=2)+'\n')
    package(primary,PRINT/(PROJECT+'-A1-mini-PETG-print-only.3mf'),NAMES,[report])


if __name__=='__main__':
    inspect(next(PRINT.glob('*.gcode.3mf')),next(PRINT.glob('*editable.3mf')),'primary',True)
