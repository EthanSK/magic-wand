"""Rebuild the carrier with R102's stabilizers and the R103 moving-parts plate. Offline only."""
import argparse
import os
import json
from pathlib import Path
import subprocess
import sys
from xml.etree import ElementTree as ET
from zipfile import ZIP_DEFLATED, ZipFile

import numpy as np
import trimesh

HERE = Path(__file__).resolve().parent
OUT = HERE / 'exports'
H = HERE.parent
for revision in (102, 103):
    sys.path.insert(0, str(next(H.glob(f'carbon-rod-holders-r{revision}-*'))))
import plate102 as carrier
import plate103 as pair


def write_json(path, data):
    path.write_text(json.dumps(data, indent=2, allow_nan=False) + '\n')


def key_layout(folder):
    # Reuse only the fixture geometry, plate settings and measured registration.
    # A smooth repair changes the carrier topology, so reproject the seam masks.
    previous = carrier.SOURCE / 'print-keys'
    project = previous / 'layout.3mf'
    history = json.loads((previous / 'qualification.json').read_text())
    assert history['layout_sha256'] == carrier.digest(project)
    row = history['part'].copy()
    assert row['source_sha256'] == carrier.digest(carrier.SOURCE / row['source'])
    new = OUT / row['source']
    row.update(source_sha256=carrier.digest(new), source_relative_to='R104 exports')
    with ZipFile(project) as z:
        files = {key: z.read(key) for key in z.namelist()}
    model, options = (ET.fromstring(files[k]) for k in (pair.MODEL, pair.OPTIONS))
    ns = model.tag.split('}')[0] + '}'
    ET.register_namespace('', ns[1:-1])
    resource = model.find("{*}resources/{*}object[@id='1']")
    assert resource.get('name') == 'Key_Carrier'
    (item,) = model.find('{*}build')
    tf = np.fromstring(item.get('transform'), sep=' ').reshape(4, 3)
    assert np.allclose(tf[:3], np.eye(3))
    matrix = np.array(row['assembly_to_machine'])
    # Preserve even very short edges beside the hinge. Only combine exact STL twins.
    raw = trimesh.load_mesh(new, process=False)
    xyz, ids = np.unique(raw.vertices, axis=0, return_inverse=True)
    bed = xyz @ matrix[:3, :3].T + matrix[:3, 3] - tf[3]
    body = trimesh.Trimesh(vertices=bed, faces=ids.reshape(-1,3), process=False)
    assert body.is_volume and abs(body.volume - raw.volume) < .002
    assert abs(bed[:,2].min()) < .001
    pair.replace(resource.find('{*}mesh'), body, ns)
    pair.put(options.find('plate'), 'plater_name', 'R104 Key Carrier')
    for key, root in ((pair.MODEL, model), (pair.OPTIONS, options)):
        files[key] = ET.tostring(root, encoding='utf-8', xml_declaration=True)
    source = folder / 'unpainted.3mf'
    with ZipFile(source, 'w', ZIP_DEFLATED) as z:
        for name, content in files.items():
            z.writestr(name, content)
    # Recover the verified fixture frame too. It contains the two removable
    # supports and their footprints, used for the release-path checks.
    base = Path(os.environ['AGENT_SCRATCH_DIR']) / 'r100'
    carrier.baseline(H, base)
    receipt = json.loads((base/'layout.frame.json').read_text())
    assert np.allclose(receipt['parts']['Key_Carrier']['assembly_to_machine'], matrix)
    receipt.update(parts={'Key_Carrier': row}, source_layout_hashes={'R102': history['layout_sha256']})
    frame = folder / 'layout.frame.json'
    write_json(frame, receipt)
    dest = folder / 'layout.3mf'
    subprocess.run([sys.executable, pair.BASE/'print-prep/paint_guard.py', source, frame, dest], check=True)
    receipt['layout_sha256'] = carrier.digest(dest)
    write_json(frame, receipt)


def pair_layout(folder):
    pair.OUT = OUT
    pair.TITLE = 'R104 Touch Paddle and Lift Stop'
    bar = trimesh.load_mesh(OUT/'models/Lift_Stop_Bar-assembly.stl')
    pair.POSES['Lift_Stop_Bar'][2][3] = round(-float(bar.bounds[0,2]), 5)
    pair.layout(folder/'layout.3mf')
    write_json(folder/'poses.json', pair.POSES)


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('part', choices=('keys', 'pair'))
    cli.add_argument('output', type=Path)
    args = cli.parse_args()
    destination = args.output / args.part
    destination.mkdir(parents=True, exist_ok=True)
    (key_layout if args.part == 'keys' else pair_layout)(destination)
    carrier.slice_twice(destination)
