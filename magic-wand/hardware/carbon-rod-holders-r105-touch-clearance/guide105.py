"""Rebase every assembly view on the same CAD used by the full plate."""
import json
from os.path import relpath
from kit105 import OUT, NAMES, HERE
from guide104 import sha, MOVING

PRIOR = HERE.parent/'carbon-rod-holders-r104-clean-carrier/exports'
LABEL = 'R105 · OP1 guide and touchpad clearance'


def main():
    source = PRIOR/'assembly-guide.json'
    guide = json.loads(source.read_text())
    assert guide['revision'] == 'R104'
    hashes = {}
    for name, view in guide['modules'].items():
        for key, actor in view['actors'].items():
            if actor.get('morphFile') == 'key-carrier-release.stl':
                assert key == 'carrier'
                # No carrier spring remains. Keep the wire and lead animation.
                del actor['morphFile']
                for step in view['steps']:
                    for sample in step['samples']:
                        sample.get('morphs', {}).pop('carrier', None)
            for prop in ('file','morphFile'):
                if prop not in actor:
                    continue
                ref = actor[prop]
                mesh = (PRIOR/ref).resolve(strict=True)
                assert sha(mesh) == guide['sources']['meshes_sha256'][ref]
                if mesh.name == 'key-carrier.stl':
                    mesh = OUT / mesh.name
                if mesh.name in MOVING:
                    mesh = OUT / 'models' / mesh.name
                actor[prop] = relpath(mesh,OUT)
                hashes[actor[prop]] = sha(mesh)
        if view.get('status','').startswith('R104 ·'):
            view['status'] = LABEL
        if name in ('dfr', 'op1_clips', 'pin_hinge'):
            step = view['steps'][5]
            assert 'side catch' in step['caption']
            step['title'] = 'Seat the OP1 board on both posts'
            step['caption'] = ('Line up both holes and lower the board into the shallow guide. '
                               'Check that it sits flat and stays in place when you lift the paddle.')
        if name in ('dfr','pin_hinge'):
            press = view['steps'][17]['samples']
            assert all(p['paddle_stop']==press[0]['paddle_stop'] for p in press)
            assert abs(press[0]['plunger'][11]-press[len(press)//2]['plunger'][11]-.809)<.001
    guide.update(revision='R105',physical_fit_verified=False)
    guide['sources'] = dict(r104_guide_sha256=sha(source), meshes_sha256=dict(sorted(hashes.items())))
    guide['print_components'].update(keys=[n for n in NAMES if not n.startswith('XIAO')],
                                      xiao=[n for n in NAMES if n.startswith('XIAO')])
    text = json.dumps(guide,separators=(',',':'),allow_nan=False)
    assert 'key-carrier-release' not in text and 'side catch closes' not in text
    (OUT/'assembly-guide.json').write_text(text+'\n')
    print('Verified',len(hashes),'meshes across',len(guide['modules']),'views')
    path = HERE.parent/'carbon-rod-holders/assembly/catalog.json'
    catalog = json.loads(path.read_text())
    assert catalog['current'] in ('r104','r105')
    entry = dict(id='r105',label=LABEL,guide=relpath(OUT/'assembly-guide.json',path.parent),groupKeys=True)
    if catalog['current']=='r105':
        assert catalog['versions'][0]==entry
        return
    # Keep the earlier catalogue records byte-for-byte, including old escapes.
    insert = json.dumps(entry,indent=2,ensure_ascii=False).replace('\n','\n    ')
    updated = path.read_text().replace('"current": "r104"', '"current": "r105"',1)
    updated = updated.replace('"versions": [', '"versions": [\n    '+insert+',',1)
    assert json.loads(updated)['versions']==[entry,*catalog['versions']]
    path.write_text(updated)


if __name__=='__main__':
    main()
