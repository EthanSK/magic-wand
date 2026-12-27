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


def grip_section(item, rows, folder):
    """Run the same identity and fit checks when a plate has other additions."""
    fit = read(OUT / 'fit.json')
    stock = read(OUT / 'stock.json')
    assert sha(OUT / stock['fixture']) == stock['fixture_sha256']
    assert sha(OUT / stock['qualification']) == stock['qualification_sha256']
    key = item['id']
    variant = TRIALS[key]
    section = fit['grips'][key]
    assert sha(OUT / 'stock.json') == item['manifest']
    assert sha(OUT / section['file']) == item['mesh'] == section['sha256']
    centre = np.array([item['x'], item['y']])
    proof = check_grip(variant, rows, centre, folder / key)
    assert proof['credit'] == credit(key)
    assert proof['contacts'] == 10 and proof['narrow_islands'] == 0
    assert proof['least_join_mm2'] > 0 and proof['gauges']['full_gauge_clear']
    return proof


def appended_sections(offer, archive, names):
    """For a different main project, call this on each fully checked archive."""
    result = {}
    assert offer['extras'] and set(names) == (
        set(offer['main']['objects']) | {p['id'] for p in offer['extras']})
    assert set(offer['main']['objects']).isdisjoint(TRIALS)
    raw, ids = program(archive)
    assert set(ids) == set(names)
    points, roles, _ = checks.q.extrusion_points(raw, .07)
    for item in offer['extras']:
        key = item['id']
        rows = material(points, roles, ids[key])
        result[key] = grip_section(item, rows, archive.parent)
    assert len(result) == len(offer['extras'])
    return result


def compare_sections(work, report):
    for key in report['primary']['sections']:
        a, b = [np.loadtxt(work / tag / key / 'sections.csv', delimiter=',')
                for tag in ('primary', 'reopened')]
        change = np.abs(a - b).max(axis=0)
        assert np.all(change <= [0, .02, .02, .2, .2, .003]), (key, change)
        report.setdefault('reopen_max_change', {})[key] = change.round(5).tolist()


def verify_base(offer):
    """Reject a partial or stale base before asking Studio for either pass. GPT-6.3 Astra."""
    import audit136 as fixed
    import audit139 as plate
    import backing139
    original = Path(offer['layout']).resolve()
    if original == backing139.LAYOUT.resolve():
        # Reuse the verified print aids only with their own matching native passes.
        evidence = read(original.parent / 'backing.json')
        parent = plate.recipe.LAYOUT.parent
        assert evidence['original']['sha256'] == sha(parent / plate.recipe.KIT)
        assert evidence['supported']['sha256'] == offer['slice_sha256']
        assert evidence['unchanged_installed_meshes'] is True
        for report in ('checks', 'sections'):
            assert evidence[report + '_sha256'] == sha(original.parent / (report + '.json'))
        assert backing139.unchanged(original) == backing139.unchanged(plate.recipe.LAYOUT)
    elif original != plate.recipe.LAYOUT.resolve():
        raise ValueError('This reference combination requires the complete R139 kit')
    frame = read(original.with_suffix('.frame.json'))
    assert frame['layout_sha256'] == offer['layout_sha256'] == sha(original)
    assert sha(Path(offer['source'])) == offer['slice_sha256']
    assert frame['names'] == plate.recipe.NAMES
    assert frame['guide'] == sha(plate.NEW)
    scope = plate.recipe.SCOPE
    base = fixed.key_kit.check(plate.NEW,[offer['source']],scope=scope)
    assert base == read(original.parent / 'kit.json')
    extra = [row['id'] for row in offer['extras']]
    required = fixed.key_kit.plan(plate.NEW,scope=scope,extras=extra)
    fixed.key_kit.same(required, [*offer['main']['objects'], *extra], 'proposed combined kit')
    assert read(original.parent / 'print-only.json')['sha256'] == offer['slice_sha256']
    for entry in frame['parts'].values():
        assert sha(original.parent / entry['source']) == entry['source_sha256']
    return frame


def check_complete(work, offer, *, generate=False):
    """Append only to an already qualified full kit. GPT-6.3 Astra."""
    import audit136 as fixed
    import audit139 as plate
    frame = verify_base(offer)
    extra = [row['id'] for row in offer['extras']]
    if not extra:
        raise ValueError('No spare-space fit. Keep the original plate unchanged.')
    if generate:
        slice_pair(work)
    original = Path(offer['layout'])
    scope = plate.recipe.SCOPE
    for item in offer['extras']:
        name = item['id']
        tr = read(OUT / 'fit.json')['grips'][name]['upright']
        tr[0][3], tr[1][3] = item['x'], item['y']
        frame['names'].append(name)
        frame['parts'][name] = dict(assembly_to_machine=tr, source_sha256=item['mesh'])
    layout = work / 'layout.3mf'
    frame['layout_sha256'] = sha(layout)
    save(layout.with_suffix('.frame.json'), frame)
    config = SimpleNamespace(LAYOUT=layout, NAMES=frame['names'], SCOPE=scope,
                             FIXTURES=plate.recipe.FIXTURES, TIES=plate.recipe.TIES)
    checks.NAMES = verify118.NAMES = config.NAMES
    settings = checks.check_layout(layout, config.FIXTURES)
    motion = verify118.motion_settings(layout)
    from tracks137 import study
    if original.resolve() == plate.recipe.LAYOUT.resolve():
        review = plate.review
    else:
        import contact139
        review = contact139.review
    original_sections = read(original.resolve().parent / 'sections.json')
    baseline = read(original.parent / 'checks.json')
    report = dict(layout=sha(layout), main=sha(original))
    for phase in ('primary', 'reopened'):
        archive = work / phase / 'Complete.gcode.3mf'
        assert verify118.motion_settings(archive, motion['profile']) == motion
        data = fixed.section(archive, settings, frame, recipe=config,
                             guide=plate.NEW, review=review, extras=extra)
        # Tower growth is expected. Compare the deposited rail, bearing,
        # key-window and attachment sections with the same native pass
        # on the normal job. A changed result needs its own review.
        reference = baseline[phase]
        for name in plate.recipe.NAMES:
            assert data['parts'][name] == reference['parts'][name], name
        for field in ('carrier_foot', 'carrier_pads', 'guided'):
            assert data[field] == reference[field], field
        if 'print_support' in reference['holder']:
            assert data['holder']['print_support'] == reference['holder']['print_support']
        sections = study(archive,layout,plate.NEW)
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
    check_complete(args.work, proposal, generate=args.slice)
