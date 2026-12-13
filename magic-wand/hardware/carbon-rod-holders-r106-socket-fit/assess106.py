"""Independently test both native slices against the sockets and the R105 click assembly."""
import json
from pathlib import Path
import sys
from xml.etree import ElementTree as ET
from zipfile import ZipFile

import numpy as np

from review106 import PRIOR, sha
from paths106 import read, analyse, check_plate, baseline, q
from plate104 import write_json
from kit105 import SHIFTS
from paths104 import section
from stroke105 import check_bridge
from windows104 import measure
from plate38 import command_audit


def moving_parts():
    # Reuse the actual paddle and slide-in bar from the 13-part kit. Neither
    # belongs on the socket trial plate. Match the same poses as stroke105.
    code = baseline()
    points, roles, _ = q.extrusion_points(code, .05)
    use = points[:, 6] == 4
    x = 107 - points[:, 0]
    y = points[:, 1] - 53 - SHIFTS['Touch_Paddle'][1]
    z = 20.97 - points[:, 7] + points[:, 4]/2
    radius = points[:, 3]/2
    near = use & (abs(x) < 12) & (y < 34) & (y > 26) & (z < 15)
    cloud = np.array([e[near] for e in (x, y, z, radius, radius, points[:, 4]/2)])
    dx = points[:, 0] - 106 - SHIFTS['Lift_Stop_Bar'][0]
    dy = points[:, 1] - 94 - SHIFTS['Lift_Stop_Bar'][1]
    bar = (points[:, 6] == 6) & (abs(dy-29.4) < 1) & (abs(dx) < 13.25)
    end = float(points[bar & (abs(dx) > 11.2), 7].max())
    centre = float(points[bar & (abs(dx) < 5.15), 7].max())
    assert np.allclose([end, centre], [1.2, .8])
    return cloud, end, centre


def inspect(archive, pose, paddle):
    with ZipFile(archive) as z:
        assert z.testzip() is None
        code = z.read('Metadata/plate_1.gcode').decode()
        plate, = ET.fromstring(z.read('Metadata/slice_info.config')).findall('plate')
        item, = plate.findall('object')
        assert (item.get('name'), item.get('skipped')) == ('Key_Carrier', 'false')
        settings = json.loads(z.read('Metadata/project_settings.config'))
        assert settings['printer_model'] == 'Bambu Lab A1 mini'
        assert settings['nozzle_diameter'] == ['0.4'] and settings['extruder_offset'] == ['0x0']
        assert settings['curr_bed_type'] == 'Textured PEI Plate'
        assert settings['filament_type'] == ['PETG'] and settings['timelapse_type'] == '1'
        assert settings['filament_colour'][0].upper() == '#AF7933'
    with ZipFile(PRIOR / 'print/layout.3mf') as z:
        profile = json.loads(z.read('Metadata/project_settings.config'))
    machine = command_audit(archive, profile)
    assert machine['passed'] and machine['machine_limits_unchanged']
    assert machine['printing_temperature_wait_present'] and machine['ending_heater_targets_c'] == [0, 0]
    assert (machine['first_object_nozzle_target_c'], machine['first_object_bed_target_c']) == (245, 60)
    rows, roles, p = read(code, pose)
    collars = analyse(rows, roles)
    gaps = [x for c in collars.values() for x in c['gap_per_rib_mm'].values()]
    assert len(gaps) == 24 and -.12 < min(gaps) <= max(gaps) < 0
    bed = check_plate(p, roles)
    assert bed['layers'] == 329 and not bed['unbacked'], bed
    assert min(bed['first_layer_mm2'], bed['first_two_overlap_mm2']) > 1800
    # Check the assembled bar clearance on the new paths. The model change
    # only touches plastic collars, but a fresh slice can shift a perimeter.
    x, y, z = p[:, 0]-pose[0, 3], pose[2, 3]-p[:, 7]+p[:, 4]/2, p[:, 1]-pose[1, 3]
    radius = p[:, 3]/2
    zone = (abs(x) < 15) & (y < 37) & (y > -10) & (z > 4) & (z < 16)
    support = np.isin(p[:, 5], [i for i, r in enumerate(roles) if r.startswith('Support')])
    # The rear landing begins at y=36.35 and is intentionally supported.
    # Include a half layer on the y axis. Keep support out of the moving
    # pocket (centre 29.4, half-length 2.65) and all four deck recesses.
    edge = float((y[support] - p[support, 4]/2).min())
    assert edge >= 36.35
    zone &= ~support
    carrier = np.array([e[zone] for e in (x, y, z, radius, p[:, 4]/2, radius)])
    click = section(carrier, paddle)
    for side in ('left', 'right'):
        for gap in ('side_gap', 'floor_gap_pressed', 'moving_roof_gap_pressed', 'white_plug_gap_pressed'):
            assert click[side][gap] > .45
    deck = check_bridge(carrier)
    del p, rows, code, x, y, z, zone, radius, support
    windows = measure(archive)
    assert len(windows['holes']) == 3 and len(windows['links']) == 2
    assert min(a['min_clear_diagonal_mm'] for a in windows['holes']) > 2.5
    assert min(a['min_sampled_mm'] for a in windows['links']) >= .8
    print('Radial interference (mm)', -max(gaps), -min(gaps), bed, flush=True)
    return dict(machine=machine, collars=collars, bed=bed, click=click, deck=deck, windows=windows,
                min_support_to_slide_pocket_mm=round(edge - 29.4 - 2.65, 4))


if __name__ == '__main__':
    root = Path(sys.argv[1])
    frame = json.loads((root / 'layout.frame.json').read_text())
    assert frame['layout_sha256'] == sha(root / 'layout.3mf')
    pose = np.asarray(frame['parts']['Key_Carrier']['assembly_to_machine'])
    paddle = moving_parts()
    for folder in (root, root / 'reopened'):
        result = inspect(folder / 'OP1-hinge.gcode.3mf', pose, paddle)
        write_json(folder / 'assessed.json', result)
