"""R149 detachable index guards for the unchanged R148 key holder. Units mm."""
from pathlib import Path
import json, os, sys
ROOT=Path(__file__).resolve().parent
sys.path.extend(str(p) for p in sorted(ROOT.parent.glob('carbon-rod-holders-r*')))
import design148 as d
import fit148 as fit
import numpy as np

OUT=ROOT/'exports'
PRIOR=d.GUIDE
GUIDE=OUT/'assembly-guide.json'
LABEL='R149 · Reinforced finger guards'

def web():
    # Spread the load on the back of the beam entering the big through clip.
    # Each station is centre XYZ and radii XYZ. Stop below the flexing leaf.
    stations=[(21.10,9.72,1.64,2.48,1.24,1.57),
              (19.35,11.58,1.66,2.40,1.28,1.63),
              (17.86,13.28,2.08,2.36,1.40,1.67),
              (16.80,15.15,2.70,2.55,1.46,1.54),
              (16.68,17.45,3.51,2.76,1.55,1.15)]
    a=[d.M.sphere(1,32).scale(s[3:]).translate(s[:3]) for s in stations]
    return d.M.batch_boolean([d.blend(l,r) for l,r in zip(a,a[1:])],d.mf.OpType.Add)

def guards():
    OUT.mkdir(exist_ok=True)
    records={}
    for key in d.GUARDS:
        old=d.r108.load(d.OUT/(key+'.stl'))
        w=web()
        if key.endswith('left'): w=w.mirror((1,0,0))
        model=old+w
        path=OUT/(key+'.stl')
        assert model.status()==d.mf.Error.NoError and len(model.decompose())==1
        d.r108.save(path,model)
        m=d.r108.load(path)
        assert len(m.decompose())==1 and abs(model.volume()-m.volume())<.002
        assert (old-m).volume()<.001
        delta=m-old
        assert (delta ^ d.box((-33,-9,4.799),(33,25,15))).volume()<.0001
        assert (delta ^ d.box((-33,-9,-2),(33,8,15))).volume()<.0001
        yz=np.arange(11.4,17.01,.05)
        def neck(shape):
            sections=shape.rotate((90,0,0))
            return min(sections.slice(y).area() for y in yz)
        prev,now=neck(old),neck(m)
        print(key,prev,now,delta.volume(),flush=True)
        assert now>1.5*prev
        records[key]=dict(r148_sha256=d.sha(d.OUT/path.name),r149_sha256=d.sha(path),
            section_window_y_mm=[11.4,17,.05],minimum_section_before_mm2=round(prev,3),
            minimum_section_after_mm2=round(now,3),added_mm3=round(delta.volume(),3),
            extra_solid_petg_g=round(delta.volume()*.00127,4))
    return records

def assembly():
    doc=d.read(PRIOR)
    assert d.read(PRIOR.parent/'fit.json')['guide']==d.sha(PRIOR)
    old=doc['sources']['meshes_sha256']
    hashes,seen,files={},set(),{}
    for src,digest in old.items():
        p=(PRIOR.parent/src).resolve(strict=True)
        assert d.sha(p)==digest
        if p.parent==d.OUT and p.stem in d.GUARDS: p=OUT/p.name
        files[src]=os.path.relpath(p,OUT)
        hashes[files[src]]=d.sha(p)
    for mod in [*doc['modules'].values(),*[g['module'] for g in doc['gripTrials'] if 'module' in g]]:
        for actor in mod['actors'].values():
            for field in ('file','morphFile'):
                if field not in actor:continue
                src=actor[field]
                seen.add(src)
                actor[field]=rel=files[src]
                if Path(rel).stem in d.GUARDS:
                    verts=d.flex(d.stl_vertices(OUT/rel)).round(5).tolist()
                    actor['morphGeometries']=[dict(vertices=verts)]
        if mod.get('status','').startswith('R148'): mod['status']=LABEL
    assert set(old)==seen
    doc.update(revision='R149',physical_fit_verified=False,
        sources=dict(parent_guide_sha256=d.sha(PRIOR),meshes_sha256=hashes))
    GUIDE.write_text(json.dumps(doc,separators=(',',':'),allow_nan=False)+'\n')

if __name__=='__main__':
    if '--register' in sys.argv:
        assert d.read(OUT/'fit.json')['guide']==d.sha(GUIDE)
        d.register_assembly(GUIDE,'r149',LABEL,make_current=True,group_keys=True)
    else:
        roots=guards()
        assembly()
        fit.OUT,fit.GUIDE,fit.PRIOR=OUT,GUIDE,PRIOR
        fit.check()
        report=d.read(OUT/'fit.json')
        report['beam_sections']=roots
        (OUT/'fit.json').write_text(json.dumps(report,indent=2,allow_nan=False)+'\n')
