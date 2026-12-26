"""Check appended trial grips against two fresh, actual combined slices.

The owner of the normal project must check the normal parts as well.
No printer access, pending counts, reservations, scheduling or job control.
"""
from pathlib import Path
from types import SimpleNamespace
import argparse
import numpy as np

from plate138 import OUT, TRIALS, sha, read, credit
from kit111 import save, reslice
from audit138 import check_grip
from audit130 import program, material, checks, verify118, count


def slice_pair(work):
    """The original layout stays outside this new candidate directory."""
    assert all(not (work / tag).exists() for tag in ('primary', 'reopened'))
    first = reslice(work / 'layout.3mf', work / 'primary')
    reslice(first, work / 'reopened')


def appended_sections(offer, archive, names):
    """For a different main project, call this on each fully checked archive."""
    result = {}
    fit = read(OUT / 'fit.json')
    stock = read(OUT / 'stock.json')
    assert offer['extras'] and set(names) == (
        set(offer['main']['objects']) | {p['id'] for p in offer['extras']})
    assert set(offer['main']['objects']).isdisjoint(TRIALS)
    assert sha(OUT / stock['fixture']) == stock['fixture_sha256']
    assert sha(OUT / stock['qualification']) == stock['qualification_sha256']
    raw, ids = program(archive)
    assert set(ids) == set(names)
    points, roles, _ = checks.q.extrusion_points(raw, .07)
    for item in offer['extras']:
        key = item['id']
        variant = TRIALS[key]
        section = fit['grips'][key]
        assert sha(OUT / 'stock.json') == item['manifest']
        assert sha(OUT / section['file']) == item['mesh'] == section['sha256']
        rows = material(points, roles, ids[key])
        centre = np.array([item['x'], item['y']])
        proof = check_grip(variant, rows, centre, archive.parent / key)
        assert proof['credit'] == credit(key)
        assert proof['contacts'] == 10 and proof['narrow_islands'] == 0
        assert proof['least_join_mm2'] > 0 and proof['gauges']['full_gauge_clear']
        result[key] = proof
    assert len(result) == len(offer['extras'])
    return result


def compare_sections(work, report):
    for key in report['primary']['sections']:
        a, b = [np.loadtxt(work / tag / key / 'sections.csv', delimiter=',')
                for tag in ('primary', 'reopened')]
        change = np.abs(a - b).max(axis=0)
        assert np.all(change <= [0, .02, .02, .2, .2, .003]), (key, change)
        report.setdefault('reopen_max_change', {})[key] = change.round(5).tolist()


def check_r137(work, offer):
    """Reference integration for the unchanged R137 normal job only."""
    import audit136 as fixed
    import audit137 as plate
    original = Path(offer['layout'])
    assert original.resolve() == plate.recipe.LAYOUT.resolve()
    frame = read(original.with_suffix('.frame.json'))
    assert frame['layout_sha256'] == offer['layout_sha256'] == sha(original)
    assert sha(Path(offer['source'])) == offer['slice_sha256']
    assert frame['names'] == plate.recipe.NAMES
    assert read(original.parent / 'print-only.json')['sha256'] == offer['slice_sha256']
    for entry in frame['parts'].values():
        assert sha(original.parent / entry['source']) == entry['source_sha256']
    for item in offer['extras']:
        name = item['id']
        tr = read(OUT / 'fit.json')['grips'][name]['upright']
        tr[0][3], tr[1][3] = item['x'], item['y']
        frame['names'].append(name)
        frame['parts'][name] = dict(assembly_to_machine=tr, source_sha256=item['mesh'])
    layout = work / 'layout.3mf'
    frame['layout_sha256'] = sha(layout)
    save(layout.with_suffix('.frame.json'), frame)
    config = SimpleNamespace(LAYOUT=layout, NAMES=frame['names'],
                             FIXTURES=plate.recipe.FIXTURES, TIES=plate.recipe.TIES)
    checks.NAMES = verify118.NAMES = config.NAMES
    settings = checks.check_layout(layout, config.FIXTURES)
    motion = verify118.motion_settings(layout)
    from tracks137 import study
    original_sections = read(plate.OUT / 'sections.json')
    baseline = read(original.parent / 'checks.json')
    report = dict(layout=sha(layout), main=sha(original))
    for phase in ('primary', 'reopened'):
        archive = work / phase / 'Complete.gcode.3mf'
        assert verify118.motion_settings(archive, motion['profile']) == motion
        data = fixed.section(archive, settings, frame, recipe=config,
                             guide=plate.NEW, review=plate.review)
        # Tower growth is expected. Compare the deposited rail, bearing,
        # key-window and attachment sections with the same native pass
        # on the normal job. A changed result needs its own review.
        reference = baseline[phase]
        for name in plate.recipe.NAMES:
            assert data['parts'][name] == reference['parts'][name], name
        for field in ('carrier_foot', 'carrier_pads', 'guided'):
            assert data[field] == reference[field], field
        sections = study(archive)
        before = original_sections[phase]
        assert before['archive'] == reference['archive']
        assert sections == {**before, 'archive': data['archive']}
        data['main_sections'] = sections
        data['sections'] = appended_sections(offer, archive, config.NAMES)
        data['weight'] = count(archive)
        report[phase] = data
    compare_sections(work, report)
    save(work / 'combination.json', report)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('work', type=Path)
    parser.add_argument('offer', type=Path)
    parser.add_argument('--slice', action='store_true',
                        help='Generate the two native passes in a fresh folder first')
    args = parser.parse_args()
    proposal = read(args.offer)
    if args.slice:
        slice_pair(args.work)
    check_r137(args.work, proposal)
