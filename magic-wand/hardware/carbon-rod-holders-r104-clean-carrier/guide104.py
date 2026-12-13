"""Build the viewer from tested meshes in their fitted frame. Keep the R103 trial accessible."""
import hashlib
import json
from os.path import relpath
from pathlib import Path

HERE = Path(__file__).resolve().parent
OUT = HERE / 'exports'
PRIOR = HERE.parent / 'carbon-rod-holders-r103-flush-paddle/exports'
LABEL = 'R104 · More room to click'
CARRIER = ('key-carrier.stl', 'key-carrier-release.stl')
MOVING = ('Touch_Paddle-assembly.stl', 'Lift_Stop_Bar-assembly.stl')


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main():
    source = PRIOR/'assembly-guide.json'
    guide = json.loads(source.read_text())
    hashes = {}
    changed = set()
    assert guide['revision'] == 'R103'
    for module in guide['modules'].values():
        for actor in module['actors'].values():
            for field in ('file', 'morphFile'):
                if field not in actor:
                    continue
                ref = actor[field]
                old = (PRIOR/ref).resolve(strict=True)
                assert sha(old) == guide['sources']['meshes_sha256'][ref]
                if old.name in CARRIER + MOVING:
                    target = (OUT/'models' if old.name in MOVING else OUT) / old.name
                    if sha(target) != sha(old):
                        changed.add(old.name)
                    else:
                        target = old
                else:
                    target = old
                actor[field] = relpath(target, OUT)
                hashes[actor[field]] = sha(target)
        if module.get('status', '').startswith('R103 ·'):
            module['status'] = LABEL
    assert set(CARRIER + MOVING[:1]) <= changed
    for key in ('pin_hinge', 'dfr'):
        view = guide['modules'][key]
        fit, press = view['steps'][16:18]
        assert fit['title'] == 'Slide in the paddle stop'
        assert press['title'] == 'Press and release the touch pad'
        fit['caption'] = ('Slide the bar in from the right through both slots. '
                          'Leave the paddle free to move up a little before it catches.')
        press['caption'] = ('Press the gold pad or the lip below it. The paddle should pivot freely. '
                            'If it feels stiffer with the bar in, slide it back out.')
        assert fit['samples'][-1]['paddle_stop'] == press['samples'][0]['paddle_stop']
        assert len({tuple(x['paddle_stop']) for x in press['samples']}) == 1
        assert press['samples'][0]['cap'] == press['samples'][-1]['cap'] != press['samples'][20]['cap']
    guide.update(revision='R104', physical_fit_verified=False)
    guide['sources'] = {'r103_guide_sha256':sha(source), 'meshes_sha256':dict(sorted(hashes.items()))}
    names = ['Key_Carrier', 'Touch_Paddle']
    if MOVING[1] in changed:
        names.append('Lift_Stop_Bar')
    guide['print_components'].update(keys=names, xiao=[])
    (OUT/'assembly-guide.json').write_text(json.dumps(guide,separators=(',',':'),allow_nan=False)+'\n')
    print('Changed', sorted(changed), 'Guide meshes',len(hashes))


if __name__ == '__main__':
    main()
