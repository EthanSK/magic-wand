"""Compare deposited rail sections against the copy that broke on removal."""
import sys
from pathlib import Path
from hashlib import sha256
from xml.etree import ElementTree as ET
from zipfile import ZipFile
import json
import numpy as np
from PIL import Image, ImageDraw
from plate121 import model, recipe, ref, PLATE, LAYOUT, BRIM
from kit111 import save, PROFILE, metaval
from design119 import read, sha, Scene, axes
from paths118 import program, cradle_contact
import audit120 as contact_check

checks = recipe.checks
NAME = 'Touch_Paddle'


def points(path):
    raw, ids = program(path)
    assert list(ids) == [NAME]
    rows, roles, _ = checks.q.extrusion_points(raw, .046)
    assert (rows[:, :2] - rows[:, 3:4]/2).min() > 0
    assert (rows[:, :2] + rows[:, 3:4]/2).max() < 180
    tower = rows[:, 5] == roles.index('Prime tower')
    assert np.array_equal(np.unique(rows[tower, 7]), np.unique(rows[:, 7]))
    part = rows[~tower].astype(float)
    part[:, 6] = ids[NAME]
    omit = [i for i, n in enumerate(roles) if n.startswith(('Support', 'Brim', 'Skirt', 'Raft'))]
    return part, roles, ids, part[~np.isin(part[:, 5], omit)]


def local(rows, frame):
    mat = np.linalg.inv(frame['assembly_to_machine'])
    return mat[:3] @ np.vstack((rows[:, 0], rows[:, 1], rows[:, 7]-rows[:, 4]/2, np.ones(len(rows))))


def rails(body, frame, picture=None):
    # "Rectangular bit attaches to the sides": bridge from the solid end to
    # each full rail. Rasterise the union of the round beads, never credit
    # support, air, or doubled walls. Also count layers spanning the joint.
    x, y, _ = local(body, frame)
    radius = body[:, 3] / 2
    result, images = {}, []
    grid = .025
    stations = np.arange(7.9, 9.62, grid)
    for sign in [-1, 1]:
        take = (sign*x > 5.) & (y > 6.5) & (y < 11.) & (body[:, 7] < 5.)
        layers = np.unique(body[take, 7])
        area = np.zeros_like(stations)
        previous = None
        through = 0
        bonds = []
        view = []
        for level in layers:
            pick = take & (body[:, 7] == level)
            thickness = body[pick, 4].min()
            img = Image.new('L', (220, 140))
            draw = ImageDraw.Draw(img)
            for a, b, radius_mm in zip(sign*x[pick], y[pick], radius[pick]):
                i, j, r = (a-5.5)/grid, (b-7.)/grid, radius_mm/grid
                draw.ellipse((i-r, j-r, i+r, j+r), fill=255)
            plane = np.asarray(img) > 0
            rows = np.rint((stations-7.) / grid).astype(int)
            cols = plane[rows]
            area += cols.sum(1) * grid * thickness
            if previous is not None:
                bonds.append(round(float((cols & previous).sum()/max(1, cols.sum())), 4))
            previous = cols
            # Verify continuous material along the rail through the whole
            # weak span. A disconnected line cannot raise this count.
            if cols.all(0).sum()*grid >= .8:
                through += 1
            view.append(np.tile(cols.sum(0) > 0, (max(1,round(thickness/grid)), 1)))
        result[str(sign)] = dict(min_section_mm2=round(float(area.min()),3),
             station_mm=round(float(stations[area.argmin()]),3), through_layers=through,
             layer_backing=bonds)
        images.append(np.vstack(view))
    if picture:
        img = Image.fromarray(np.hstack(images))
        img.resize((880, img.height*2), Image.Resampling.NEAREST).save(picture)
    return result


def engagement(body, frame):
    # Derive usable depression directly from the sliced face and guide
    # transforms. Do not assume the animated plunger is being driven.
    scene = Scene(model.NEW, 'pin_hinge')
    button = scene.at('plunger')
    sw = scene.at('switch')
    basis, shell_centre, half = axes(sw)
    bounds = np.asarray(button.bounding_box()).reshape(2,3)
    c = bounds.mean(axis=0)
    top = bounds[1,2]
    xyz = local(body,frame)
    use = (abs(xyz[0]-c[0]) < 10.) & (abs(xyz[1]-c[1]) < 13.) & (body[:,7] < 1.1)
    face = xyz[:,use].copy()
    face[2] -= body[use,4]/2
    # Compare to the R53 Omron reference, not a claim about which
    # interchangeable switch is mounted. Include both published OP bands.
    case_top = sw.bounding_box()[5]
    base_z = sw.bounding_box()[2]
    motion = []
    edge_gaps = []
    for pose in scene.mod['steps'][17]['samples']:
        # Step 18 also demonstrates peeling the pad upwards against the
        # stop. That travel deliberately separates it from the button.
        if pose['cap'][9] < -1e-7:
            continue
        t = np.reshape(pose['cap'],(3,4))
        q = t[:,:3] @ face + t[:,3,None]
        u, v = basis.T @ (q[:2]-c[:2,None])
        on = (abs(u)<1.2) & (abs(v)<.42)
        assert on.sum() > 20
        motion.append(float(top-q[2,on].min()))
        # The top of the case stops at its actual four sides. Overhang
        # outside the housing can pass its top plane. Keep the entire
        # button opening filled for this conservative upper-bound test.
        bead = body[use,3]/2
        sx, sy = basis.T @ (q[:2]-shell_centre[:,None])
        extent = np.asarray(sw.project().hull().to_polygons()[0]) @ basis
        length = np.ptp(extent[:,1])*.5
        assert abs(length-6.4)<.002
        lateral = np.hypot(np.maximum(abs(sx)-half,0),np.maximum(abs(sy)-length,0))
        inside = lateral <= bead+.005
        z_gap = q[2] - bead * abs(t[2,1]) - case_top
        if z_gap.min() <= 0:
            print('Below extended plane, nearest horizontal separation from case',
                (lateral-bead)[z_gap<=0].min(), flush=True)
        edge_gaps.append(float(z_gap[inside].min()))
    print('Press-only stations, min/max, body levels, clearances',
        len(motion), min(motion), max(motion), base_z, case_top, top, min(edge_gaps), flush=True)
    assert abs(motion[0]) < .03 and abs(motion[-1]-motion[0]) < .001
    assert max(motion) > .77 and min(motion) > -.03
    # Check geometric headroom on the two reference bands, allowing a
    # 0.025 mm height perturbation on either side of the button contact.
    at_bottom = top - max(motion) - base_z
    margins = [round(float(6.90 - tol - at_bottom),4) for tol in (.2, .3)]
    assert min(margins) > .025 and min(edge_gaps) > 0, (margins, min(edge_gaps))
    return dict(stations=len(motion), rest_gap_mm=round(-motion[0],4),
        lowest_face_above_switch_base_mm=round(at_bottom,4),
        margin_past_6_70_and_6_60_mm=margins,
        tip_plane_clearance_mm=round(min(edge_gaps),4),
        available_press_mm=round(max(motion),4), return_gap_mm=round(-motion[-1],4),
        physical_switch_point_measured=False)


def inspect(folder, old):
    path = folder / 'Complete.gcode.3mf'
    native = read(path.with_suffix('.native.json'))
    assert native['archive_sha256'] == sha(path) and native['return_code'] == 0
    assert len(native['plates']) == 1 and not native['plates'][0]['warning_message']
    checks.NAMES = [NAME]
    base = checks.check_layout(LAYOUT)
    with ZipFile(path) as z:
        cfg = json.loads(z.read(PROFILE))
        checks.native_plate(ET.fromstring(z.read('Metadata/slice_info.config')), [NAME])
        obj, = ET.fromstring(z.read('Metadata/model_settings.config')).findall('object')
        assert float(metaval(obj,'brim_width')) == float(BRIM)
        assert int(metaval(obj,'wall_loops')) == 5
        for key in ('plate_1.png','top_1.png'):
            (folder/key).write_bytes(z.read('Metadata/'+key))
        for key in ('timelapse_type','enable_prime_tower','filament_colour','filament_type','printer_model','nozzle_diameter','curr_bed_type'):
            assert cfg[key] == base[key]
        assert cfg['printer_model'] == 'Bambu Lab A1 mini' and cfg['nozzle_diameter'] == ['0.4']
        assert cfg['curr_bed_type'] == 'Textured PEI Plate' and cfg['filament_type'] == ['PETG']
        assert cfg['nozzle_temperature'] == ['245'] and cfg['textured_plate_temp'] == ['60']
        gcode = sha256(z.read('Metadata/plate_1.gcode')).hexdigest()
    checks.audit(path, LAYOUT, folder/'machine.json', expected={NAME})
    tower = checks.measure(path)
    assert tower['minimum_other_part_gap_first_two_layers_mm'] > 2
    assert not any(j['unbacked_islands'] for j in tower['root_joints'])
    part, roles, ids, body = points(path)
    layer = checks.footprint_stats(part, roles)
    assert not layer['floating'] and layer['second_layer_join_mm2'] > 450
    frame = read(LAYOUT.with_suffix('.frame.json'))['parts'][NAME]
    assert frame['source_sha256'] == sha(model.PADDLE)
    foot = cradle_contact(part, roles, folder/'contact.png', ids)
    print('Contact', foot, flush=True)
    # Keep the complete permanent footprint and at least as much connected
    # removable rim as permanent material. Compare with R120's wider film.
    assert layer['contact_mm2'] > 450 and foot['second_join_mm2'] > 450
    assert foot['unconnected_rim_mm2'] < 1
    assert layer['contact_mm2'] < foot['rim_connected_to_part_mm2'] < old['rim_mm2']
    new = rails(body, frame, folder/'rail-sections.png')
    print('Necks',old['rails'],new,flush=True)
    for side, row in new.items():
        before = old['rails'][side]
        assert row['min_section_mm2'] > before['min_section_mm2'] * 1.35
        assert row['through_layers'] > before['through_layers']
    reach = engagement(body,frame)
    print('Depression from printed contact',reach,flush=True)
    contact_check.model = model
    oval = contact_check.oval(body,frame,folder/'oval.png')
    guide = contact_check.faces(part,roles,frame,folder)
    return dict(archive=sha(path),gcode=gcode,native=native,footprint=layer,contact=foot,oval=oval,tower=tower,
        guide=guide,rails=new,reach=reach,machine=read(folder/'machine.json'),views={k:sha(folder/k) for k in
        ['top_1.png','plate_1.png','sections.png','oval.png','contact.png','rail-sections.png']})


if __name__ == '__main__':
    prior = ref.OUT / 'plate'
    receipt = read(prior/'print-only.json')
    file = prior/receipt['file']
    assert sha(file) == receipt['sha256']
    with ZipFile(file) as z:
        raw = z.read('Metadata/plate_1.gcode')
    assert sha256(raw).hexdigest() == receipt['gcode_sha256']
    rows, roles, _ = checks.q.extrusion_points(raw.decode(), .046)
    omit = [i for i,n in enumerate(roles) if n.startswith(('Support','Brim','Prime tower','Skirt','Raft'))]
    body = rows[~np.isin(rows[:,5],omit)].astype(float)
    old = dict(gcode=receipt['gcode_sha256'], rails=rails(body,read(prior/'layout.frame.json')['parts'][NAME]),
        rim_mm2=read(prior/'checks.json')['primary']['contact']['rim_connected_to_part_mm2'])
    checks_out = dict(layout=sha(LAYOUT),model=sha(model.PADDLE),r120=old,physical_fit_verified=False)
    for k in ['primary','reopened']:
        checks_out[k] = inspect(Path(sys.argv[1])/k,old)
    assert checks_out['primary']['footprint']['layers'] == checks_out['reopened']['footprint']['layers']
    save(PLATE/'checks.json',checks_out)
