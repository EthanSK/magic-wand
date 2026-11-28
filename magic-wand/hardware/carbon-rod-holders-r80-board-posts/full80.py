"""Reprint the complete fixed holder with the R80 repair fittings and loose hinge pieces."""
from functools import lru_cache
from os.path import relpath
from pathlib import Path
from shutil import copyfile
from zipfile import ZipFile
import json
import sys

import audit80
import plate80
import release61
import release_map79
import review78

OUT = plate80.OUT
EXPORTS = OUT / 'full-key-holder'
previous = plate80.previous
v = audit80.v


@lru_cache(maxsize=1)
def parts():
    # Ethan asked for the full key holder after the small R80 repair print.
    # Include the pin, its keeper and spare, plus both board clips. The moving
    # paddle is the compatible part already reused by the R79 replacement.
    replacements = {row['name']: row for row in plate80.parts()}
    rows = [dict(replacements.get(row['name'], row)) for row in previous.parts()]
    for row in rows:
        row['mesh_reference'] = relpath(row['source'], OUT)
    assert {row['name'] for row in rows} == previous.LABELS
    return rows


def layout(folder):
    from plate_preview import embed
    folder.mkdir(parents=True, exist_ok=True)
    plate80.kit.printer.write_layout(
        parts(), folder / 'layout.3mf',
        plate80.kit.kit64.kit63.plate.plate60.prior.p58.TOWER,
        'R80 full key holder replacement', panel_builder=previous.old.previous.panel_builder)
    embed(folder / 'layout.3mf')


def audit(folder):
    base = previous.old.previous.base
    reference = v.read(previous.old.r77.old.prior.r71.OUT / 'print-mechanisms/r70-base-reference.json')
    panel = next(row['panel'] for row in parts() if row['name'] == 'Key_Carrier')
    repair_names = {row['name'] for row in plate80.parts()}

    def holder_routes():
        # The new repair fittings have their own complete native route scan.
        return {name: routes for name, routes in previous.routes().items() if name not in repair_names}

    base.audit(folder, parts, OUT, expected_names=previous.LABELS,
               route_builder=holder_routes, spring_probe=previous.old.spring_opening,
               base_minima=dict(base.MINIMA), expected_fin_count=len(panel['ties']),
               seam_layers=25, seam_reference_area_mm2=reference['reference_area_mm2'])
    release_map79.report(folder)
    # The retainer is detached before assembly. Its moving paddle reaches far
    # beyond the fitting and into the fixed holder's unrelated bed position.
    # Keep all bead types and neighbours within 1 mm of the retainer's bounds;
    # the untrimmed sweep is saved as evidence, not silently discarded.
    retainer = next(row['source'] for row in parts() if row['name'] == 'OP1_Lid_Stop')
    bounds = previous.b.load(retainer).bounding_box()
    window = previous.b.box(*(value for axis in range(3)
                              for value in (bounds[axis]-1, bounds[axis+3]+1)))
    audit80.audit(folder, part_rows=parts, route_windows={'OP1_Lid_Stop': window})


def package(primary, reopened):
    EXPORTS.mkdir(exist_ok=True)
    layout_hash = v.digest(primary / 'layout.3mf')
    repair_names = {row['name'] for row in plate80.parts()}
    baselines = {row['name']: (OUT if row['name'] in repair_names else previous.OUT) / 'print-mechanisms'
                 for row in parts()}
    carrier = next(row['source'] for row in parts() if row['name'] == 'Key_Carrier')
    assert v.read(previous.OUT / 'fit79.json')['carrier_sha256'] == v.digest(carrier)
    studies, reports = {}, []
    report_names = set(release61.REPORTS) | {
        'routes.json', 'bases.json', 'post-sections.json', 'spring-gaps.json',
        'before-pad-removal.json', 'load-sections.json', 'paddle-passage.json',
        'release-contacts.json', 'rod.json', 'motion-context.json', 'OP1-hinge.gcode.native.json'}
    for label, folder, prefix in [('primary', primary, ''), ('reopened', reopened, 'reopened-')]:
        checksum, warning = release61.checked(folder, layout_hash, parts)
        assert not warning, warning
        new_routes = v.read(folder / 'routes.json')
        assert set(new_routes) == repair_names
        assert all(not path['obstructed_poses'] for routes in new_routes.values() for path in routes.values())
        studies[label] = dict(archive_sha256=checksum, part_count=len(parts()),
            new_anchored_spans=review78.inspect(folder, baseline=previous.OUT / 'print-mechanisms',
                                              part_baselines=baselines))
        for name in sorted(report_names):
            target = EXPORTS / (prefix + name)
            copyfile(folder / name, target)
            reports.append(target)
    native = v.read(reopened / 'OP1-hinge.gcode.native.json')
    assert native['reopened_sliced_archive'] and native['slice_input_sha256'] == studies['primary']['archive_sha256']
    report = EXPORTS / 'review.json'
    v.write(report, dict(revision='R80', inventory=sorted(previous.LABELS),
        carrier_sha256=v.digest(carrier), fitted_guide_sha256=v.digest(OUT / 'assembly-guide.json'),
        layout_sha256=layout_hash, slices=studies, physical_fit_verified=False))
    for name in ('layout.3mf', 'layout.frame.json', v.ARCHIVE):
        copyfile(primary / name, EXPORTS / name)
    with ZipFile(primary / v.ARCHIVE) as archive:
        (EXPORTS / 'tray.png').write_bytes(archive.read('Metadata/top_1.png'))
    release61.package(primary / v.ARCHIVE,
        EXPORTS / 'R80-Full-Key-Holder-A1-mini-PETG-print-only.3mf',
        previous.LABELS, [*reports, report])


if __name__ == '__main__':
    action, *args = sys.argv[1:]
    {'layout': layout, 'audit': audit, 'package': package}[action](*map(Path, args))
