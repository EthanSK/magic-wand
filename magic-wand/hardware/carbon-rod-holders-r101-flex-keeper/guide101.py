"""Compose the R100 key assembly and R99 holder with the R101 keeper.

Generate after the R101 author checks. The viewer applies both measured bends
to the original STL triangle order. No additional printable part is generated.
"""
import hashlib
import json
from functools import cache
from os.path import relpath
from pathlib import Path

import numpy as np

import check101 as check
import design101 as design


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main():
    exports = design.OUT
    previous = exports.parents[1] / 'carbon-rod-holders-r100-raised-touch-hinge/exports'
    donor = previous / 'assembly-guide.json'
    guide = json.loads(donor.read_text())
    result = json.loads((exports / 'keeper101.json').read_text())
    assert result['passes'] and not result['failed']
    manifest = json.loads((exports / 'manifest101.json').read_text())
    assembly = exports / manifest['files']['assembly']
    for module in guide['modules'].values():
        for actor in module['actors'].values():
            for key in ('file', 'morphFile'):
                if key in actor:
                    actor[key] = relpath((previous / actor[key]).resolve(strict=True), exports)

    xiao = guide['modules']['xiao']
    keeper = xiao['actors']['keeper']
    keeper.pop('morphFile')
    keeper.update(file=assembly.name, label='Keeper with spring sides and a second catch')
    assert digest(exports / xiao['actors']['holder']['file']) == design.R99_HOLDER_SHA
    records = np.dtype([('normal', '<f4', 3), ('vertices', '<f4', (3, 3)), ('attr', '<u2')])
    vertices = np.fromfile(assembly, dtype=records, offset=84)['vertices'].reshape(-1, 3).astype(float)
    tongue = design.tongue_lift(vertices)
    rail = design.rail_flex(vertices)
    keeper['morphGeometries'] = [
        {'vertices': (vertices + delta).round(6).tolist()} for delta in (tongue, rail, tongue + rail)
    ]
    body = design.holder()
    box = design.h.box
    ridge = body ^ box(-3., 3., -3.2, 1.2, 8., 10.6)
    walls = body ^ (box(12.9, 14.7, design.MOUTH_Y-.1, .2, 10.2, 12.2)
                    + box(-14.7, -12.9, design.MOUTH_Y-.1, .2, 10.2, 12.2))
    mesh = design.h.mesh(design.h.h22.read(assembly))

    def with_margin(blend):
        assert blend is not None, 'The configured motion cannot pass the holder'
        return min(1., blend + .02) if blend else 0.

    @cache
    def bends(y):
        move = (0., y, 0.)
        rail = with_margin(check.least_blend(mesh, walls, move, 'rail'))
        tongue = with_margin(check.least_blend(mesh, ridge, move, 'tongue', {'rail': rail}))
        return tongue, rail

    # The native paths put the stop at about 0.40 mm of travel. Begin deliberate
    # release just before reaching it so the fingernail lifts an unloaded tab.
    release_y = -.38
    steps = {step['title']: step for step in xiao['steps']}
    pull, lift, remove = ('Pull Gently to Check the Stop', 'Lift the Rounded Tab', 'Slide the Keeper Out')
    for step in xiao['steps']:
        for sample in step['samples']:
            matrix = sample['keeper']
            old = sample.get('morphs', {}).get('keeper', 0.)
            title, y = step['title'], matrix[7]
            if title == pull:
                y = release_y * (y / -.18)
            elif title == lift:
                y = release_y
            elif title == remove:
                y = -12. + (y + 12.) * (release_y + 12.) / 11.82
            y = matrix[7] = round(y, 6)
            tongue, rail = bends(y) if abs(matrix[3]) < 1e-6 and y > -5.0 else (0., 0.)
            if title == lift:
                tongue += (1.-tongue)*old
            elif title in (remove, 'Let the Tab Settle'):
                tongue = old
            both = min(tongue, rail)
            sample.setdefault('morphs', {})['keeper'] = [round(value, 9) for value in
                                                        (tongue-both, rail-both, both)]
    assert steps[pull]['samples'][-1]['keeper'][7] == release_y
    assert abs(sum(steps[lift]['samples'][-1]['morphs']['keeper'])-1.) < 1e-8
    steps['Slide On the Keeper']['caption'] = (
        'Keep the wire bundle clear of the centre tab. Slide both ears under the rails '
        'until the tab settles behind the ridge. The spring sides press against the groove walls.')
    steps[pull]['caption'] = 'Pull back gently to check engagement. Keep the keeper level in both grooves.'
    steps[lift]['caption'] = 'Ease the pull and lift the rounded tab with a fingernail to clear the ridge.'
    xiao['note'] = ('The wire-side-up build uses the R99 holder. The wires shown are an example. '
                    'A bundle that holds the centre tab up can prevent it from catching.')
    guide.update(revision='R101', physical_fit_verified=False)
    guide['print_components']['xiao'] = [design.KEEPER]
    files = {actor[key] for module in guide['modules'].values() for actor in module['actors'].values()
             for key in ('file','morphFile') if key in actor}
    guide['sources'] = {
        'r100_guide_sha256': digest(donor),
        'keeper_checks_sha256': digest(exports / 'keeper101.json'),
        'meshes_sha256': {f:digest(exports / f) for f in sorted(files)},
    }
    (exports / 'assembly-guide.json').write_text(json.dumps(guide, separators=(',',':'), allow_nan=False)+'\n')


if __name__ == '__main__':
    main()
