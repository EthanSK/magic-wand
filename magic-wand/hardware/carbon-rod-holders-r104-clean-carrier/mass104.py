"""Compare fitted plastic with identical slicing settings. The weighing plates are scratch only."""
import collections
import json
import math
import os
from pathlib import Path
import re
import subprocess
import sys
from xml.etree import ElementTree as ET
from zipfile import ZipFile, ZIP_DEFLATED
from plate104 import OUT, H, carrier, pair, write_json
from guide104 import PRIOR, MOVING, sha
from check103 import solid

# Retain the modifier (599) and all machine settings. Omit only the two
# disposable normal parts. The resulting scratch slice is never a print job.
def without_feet(project, destination):
    with ZipFile(project) as z:
        data={n:z.read(n) for n in z.namelist()}
    model=ET.fromstring(data[pair.MODEL])
    settings=ET.fromstring(data[pair.OPTIONS])
    ET.register_namespace('', model.tag.split('}')[0][1:])
    resources=model.find('{*}resources')
    components=resources.find("{*}object[@id='2']/{*}components")
    obj=settings.find("object[@id='2']")
    assert {p.get('id') for p in obj if p.get('subtype')=='normal_part'}=={'1','799','897'}
    for i in ('799','897'):
        resources.remove(resources.find(f"{{*}}object[@id='{i}']"))
        components.remove(components.find(f"{{*}}component[@objectid='{i}']"))
        obj.remove(obj.find(f"part[@id='{i}']"))
    for title,root in ((pair.MODEL,model),(pair.OPTIONS,settings)):
        data[title]=ET.tostring(root,encoding='utf-8',xml_declaration=True)
    with ZipFile(destination,'w',ZIP_DEFLATED) as z:
        for name,value in data.items():
            z.writestr(name,value)


def count(archive):
    if archive.suffix == '.gcode':
        code = archive.read_text()
    else:
        with ZipFile(archive) as z:
            code=z.read('Metadata/plate_1.gcode').decode()
    def metric(pattern):
        return float(re.search(pattern,code)[1])
    rho=metric(r'; filament_density: ([\d.]+)')
    dia=metric(r'; filament_diameter: ([\d.]+)')
    declared=metric(r'; total filament weight \[g\] : ([\d.]+)')
    assert (rho,dia)==(1.27,1.75)
    totals=collections.defaultdict(float)
    feature='Custom'
    relative=True
    last=0.
    for line in code.splitlines():
        if line.startswith('; FEATURE: '):
            feature=line[11:].strip()
        cmd=line.split(';',1)[0].strip()
        if cmd in ('M82','M83'):
            relative=cmd=='M83'
        elif cmd.startswith(('G0 ','G1 ','G2 ','G3 ','G92 ')) and 'E' in cmd:
            e=float(re.search(r'\bE([-+.\d]+)',cmd)[1])
            step=e if relative else e-last
            last=e
            if not cmd.startswith('G92 ') and step>0 and ('X' in cmd or 'Y' in cmd):
                totals[feature]+=step*math.pi*dia**2/4*rho/1000
    assert abs(declared-sum(totals.values()))<.03,(declared,totals)
    parts={k:v for k,v in totals.items() if not k.startswith(('Custom','Support','Prime tower','Brim','Skirt','Wipe'))}
    return dict(model_g=round(sum(parts.values()),5),total_g=declared,
                features_g={k:round(v,5) for k,v in sorted(totals.items())})


def weight(project, label):
    directory=Path(os.environ['AGENT_SCRATCH_DIR'])/label
    directory.mkdir()
    path=directory/'mass-only.3mf'
    without_feet(project,path)
    output=directory/'scratch.gcode'
    subprocess.run([sys.executable, next(H.glob('*-r45-*/slice45.py')), path, output],
                   check=True,env={**os.environ,'AGENT_SCRATCH_DIR':str(directory)})
    result=count(output)
    result.update(source_layout=sha(project))
    return result


def assess(base, paddle, meshes, label):
    key=weight(base,label)
    pair_result=count(paddle)
    volumes={m.name:round(solid(m).volume(),3) for m in meshes}
    pair_hash = "pair_gcode" if paddle.suffix == ".gcode" else "pair_archive"
    return dict(carrier=key, pair=pair_result, **{pair_hash:sha(paddle)},
                estimated_g=round(key['model_g']+pair_result['model_g'],4),
                volume_mm3=volumes, total_mm3=round(sum(volumes.values()),3))


if __name__=='__main__':
    prev=carrier.SOURCE/'print-keys'
    old=assess(prev/'layout.3mf',next((PRIOR/'print').glob('*print-only.3mf')),
               [carrier.SOURCE/'key-carrier.stl',*(PRIOR/'models'/m for m in MOVING)],'before')
    print(old,flush=True)
    if '--baseline' not in sys.argv:
        fresh=assess(OUT/'print-keys/layout.3mf',next((OUT/'print-pair').glob('*print-only.3mf')),
                     [OUT/'key-carrier.stl',*(OUT/'models'/m for m in MOVING)],'after')
        savings=round(old['estimated_g']-fresh['estimated_g'],4)
        result=dict(method='XY extrusion estimated in PETG at 1.27 g/cm3. Unweighed. Fixture-free comparison of the three changed parts only. Excludes supports, brim and tower.',
                    previous=old,release=fresh,saved_g=savings,
                    saved_percent=round(100*savings/old['estimated_g'],2))
        write_json(OUT/'material.json',result)
        print(result)
