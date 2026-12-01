"""R86 fixed OP1 carrier. All catch dimensions use the OP1 board's u,v,z frame."""
from functools import lru_cache
from hashlib import sha256
from pathlib import Path
import json
import sys

import manifold3d as mf
import numpy as np

HERE = Path(__file__).resolve().parent
OUT = HERE / "exports"
sys.path.insert(0, str(HERE.parent / "carbon-rod-holders-r85-strong-retainer"))
import design85 as old

b = old.b
SOURCE = old.OUT / old.CARRIER
TARGET = OUT / "models/key-carrier.stl"
# The two sides use separate catches so a thickness/width error in the photo-derived
# board does not load a rigid eyelet post. Grip only the outer 0.75 mm of laminate.
SIDES = [(-1, 5.1), (1, 3.9)]
WEB_IN, WEB_OUT = 5.34, 6.72
WEB_BOTTOM, WEB_TOP = 8.75, 11.14
TIP = 4.25
ROOT_DISTANCE = 12.4
HEAD_LENGTH = 2.6
ROOT_ZONE = 2.15
SEAT = b.PCB_Z

def side_shape(shape, sign):
    return shape if sign == 1 else shape.mirror((1, 0, 0))

def arm(sign, v):
    # Ethan wants to press the loose PCB in by hand and remove it without the slide.
    # The board sees two different bevels: long on entry, short on removal, with
    # a seated gap so neither continuously pinches the board against its floor.
    root = v + ROOT_DISTANCE
    beam = b.box(WEB_IN, WEB_OUT, v, root + ROOT_ZONE, WEB_BOTTOM, WEB_TOP)
    nose = b.prism_xz([(WEB_IN, 10.99), (TIP, 11.58), (TIP, 11.82),
                        (5.65, 12.98), (WEB_OUT, 12.98), (WEB_OUT, 10.99)],
                       v, v + HEAD_LENGTH)
    # The holder prints rear-down. A square back on the raised head starts
    # a detached perimeter on the right catch. Grow all three head dimensions
    # from the stem over 3.2 mm along v before reaching the full capture face.
    end = v + HEAD_LENGTH
    face = nose ^ b.box(TIP-.01,WEB_OUT+.01,end-.03,end+.01,10.98,13.00)
    start = b.box(WEB_IN+.04,WEB_OUT-.04,end+3.17,end+3.20,11.00,WEB_TOP-.02)
    transition = mf.Manifold.batch_hull([face,start])
    # Ahead of the root the beam floats. At the root it broadens gradually,
    # then runs into the uncut deck for two more millimetres.
    flare = b.prism_xy([(WEB_IN,root-2.2),(WEB_OUT,root-2.2),
                         (7.47,root),(7.47,root+ROOT_ZONE),(WEB_IN,root+ROOT_ZONE)],
                        WEB_BOTTOM, WEB_TOP)
    return b.to_world(side_shape(beam + nose + transition + flare, sign))

def relief(sign, v):
    # No trench under the board. The outboard wall and floor relief provide room
    # for approximately 1.2 mm release travel; a printed bridge must not weld this shut.
    root = v + ROOT_DISTANCE
    slot = b.box(5.12, 8.26, v-.8, root, WEB_BOTTOM-.72, 13.3)
    # The empty channel closes at a point in plan in the direction of print,
    # so the next layers grow in from its sides rather than bridging its width.
    cap = b.prism_xy([(5.12,v-.79),(8.26,v-.79),(6.69,v-3.15)],
                     WEB_BOTTOM-.72,13.3)
    if sign < 0:
        # On the left the old deck has a narrower edge. Closing purely in plan
        # made one isolated layer-176 perimeter beside that edge. Bring material
        # up from the solid floor here instead, at a shallower than 45° rise.
        cap = b.prism_yz([(v-.79,WEB_BOTTOM-.72),(v-7.0,13.3),
                          (v-.79,13.3)],5.12,8.26)
    slot += cap
    # Clear the thickening flexure progressively near its fixed end.
    return b.to_world(side_shape(slot, sign))

def obsolete_rails():
    # Remove the rail lips and old latch wall above the existing deck. Right-hand
    # rail ends sooner at the key opening. Keep the deck and key mounting faces.
    return b.union(b.to_world(side_shape(b.box(5.49,8.66,old.NOSE-.08,
                    end+3.7,11.36,13.4), sign))
                   for sign,end in zip((-1,1), b.TINE_END))

def hinge_ease():
    # Free the original feet to swing up: relieve only the two stationary shoulder
    # corners which the paddle grazes halfway through opening, away from the pin.
    regions = b.union(b.box(*sorted((s*6.74,s*9.25)),27.17,29.20,13.95,16.35) for s in (-1,1))
    paddle = b.load(old.REUSED['Touch_Paddle'])
    pieces = []
    for angle in range(0,42,2):
        near = old.h.rotate(paddle,-angle) ^ regions
        if not near.is_empty():
            pieces.append(near.minkowski_sum(mf.Manifold.sphere(.43,12)))
    shoulders = b.union(pieces) ^ regions
    # During a useful service opening the R82 clip turns on the round centre
    # waist of the pin. Only its middle-width swept path needs more room.
    import routes82
    meshes, steps = routes82.populated_module(old.OUT)
    rest = steps["Press the lower half of the pad"][0]
    clip = meshes["pin_clip"].transform(routes82.transform(rest,"pin_clip")[:3])
    # In this view the plane is (z,y), and extrusion is across the clip width.
    # A 2-degree sample at the outer radius sweeps less than .20 mm; the
    # rounded .42-mm offset encloses those intermediate positions too.
    faces = [old.h.rotate(clip,-angle).rotate((0,90,0)).project()
             for angle in range(-2,45,2)]
    sector = mf.CrossSection.batch_boolean(faces,mf.OpType.Add).offset(.42,mf.JoinType.Round)
    sector = sector.extrude(2.24).translate((0,0,-1.12)).rotate((0,-90,0))
    return shoulders + sector

def service_notch():
    # Expose the short front edge so a fingertip can raise the board, with a
    # centred crescent for a nail underneath, without pulling on its switch/lead.
    mouth = mf.Manifold.cylinder(5.0,3.05,3.05,64).translate((0,-11.72,8.57))
    return b.to_world(mouth)

def design():
    seed = b.load(SOURCE)
    springs = b.union(arm(s,v) for s,v in SIDES)
    gaps = b.union(relief(s,v) for s,v in SIDES)
    shell = seed - obsolete_rails() - gaps - hinge_ease() - service_notch()
    finished = shell + springs
    bodies = sorted(finished.decompose(),key=lambda p:-p.volume())
    assert sum(max(p.volume(),0) for p in bodies[1:]) < .02
    return bodies[0], shell, springs

def main():
    carrier, shell, springs = design()
    TARGET.parent.mkdir(parents=True,exist_ok=True)
    b.save_closed(TARGET,carrier)
    paddle = b.load(old.REUSED['Touch_Paddle']) + b.load(old.REUSED['DFR_Post_Bar'])
    feature = springs - b.load(SOURCE)
    gaps = {str(a):round(float(old.h.rotate(paddle,a).min_gap(feature,5)),3)
            for a in (1.56,1.31,0,-2,-5,-10,-20,-30,-40)}
    report = dict(source_sha256=sha256(SOURCE.read_bytes()).hexdigest(),
        carrier_sha256=sha256(TARGET.read_bytes()).hexdigest(),
        reference='board frame u across PCB, v longitudinal, z assembly up; board seat at 9.4, top 11.0; all measurements in mm',
        arms=[dict(side=s,tip_v=v,head_length=HEAD_LENGTH,root_v=v+ROOT_DISTANCE,
                  root_length=ROOT_ZONE,web_u=[WEB_IN,WEB_OUT],web_z=[WEB_BOTTOM,WEB_TOP],
                  root_overlap_mm3=round((arm(s,v)^shell).volume(),3)) for s,v in SIDES],
        catches=dict(tip_abs_u=TIP, tip_z=[11.58,11.82], nominal_edge_overlap_mm=5-TIP,
                     nominal_insertion_travel_per_side_mm=5-TIP,
                     removal_face_start=[WEB_IN,10.99],entry_face_end=[5.65,12.98],
                     deflection_space_at_free_end_mm=8.26-WEB_OUT, underside_slot_mm=.72),
        hinge_opening_deg=40, added_features_to_paddle_gap_mm=gaps,
        procedure=['Lift the paddle clear; remove switch for board service. Thread the loose white plug upward from below and mate it to the board above the holder, as on R85.',
                   'Align the empty switch sockets with the three floor holes and press both long board edges downward together past the bevels.',
                   'To release, expose the front short edge at the nail scallop and lift the board while guiding the plug and lead without tension. The lower bevels let the spring noses open.'],
        physical_unknowns=['PCB dimensions and electrical pad margins photo-derived; real PETG cam force, spring recovery, edge wear and fitted-board seating untested.'])
    assert min(row['root_overlap_mm3'] for row in report['arms'])>2
    (OUT/'design86.json').write_text(json.dumps(report,indent=2)+'\n')
    print(json.dumps(report))
def overlap(first, second):
    return round(max(0., (first ^ second).volume()), 5)


def spring_gain(distance_from_root):
    """Euler-Bernoulli cantilever displacement per unit displacement at load.

    The board contacts the whole head. A single equivalent load at its stiff
    (rear) end lets us check the extra motion at the free tip. This is a
    clearance estimate, not a material strength, operating force or life test.
    """
    loaded_length = ROOT_DISTANCE - HEAD_LENGTH
    x = np.clip(distance_from_root / loaded_length, 0., None)
    return np.where(x < 1., x*x*(3. - x)/2., 1. + 1.5*(x - 1.))


@lru_cache(maxsize=1)
def cam_sections():
    """One side in u,z at 0.20-mm stations; both heads share this geometry."""
    from shapely.geometry import Polygon
    # Turn v into the section normal and vertical z into negative section y.
    head = old.frame(arm(1, 0.)).rotate((-90., 0., 0.))
    result = []
    for v in np.arange(.025, ROOT_DISTANCE, .20):
        polygons = [Polygon([(float(u), float(z)) for u,z in ring])
                    for ring in head.slice(-v).to_polygons() if len(ring)>2]
        if polygons:
            result.append((v, polygons, float(spring_gain(ROOT_DISTANCE-v))))
    return result


def cam_trial(width, thickness, offset_u):
    """Sweep the PCB edge down and back up past both spring noses.

    Use a horizontal sheet of the given thickness. Derive the minimum outward
    motion from the actual section of each nose at 0.05-mm travel steps.
    A pass uses the outboard space in the carrier, including free-tip overtravel,
    and requires both relaxed catches to overlap the fitted PCB. These variations
    probe sensitivity; the board vendor does not guarantee these tolerances.
    """
    from shapely.geometry import box
    side_rows = {}
    for side in (-1, 1):
        edge = width*.5 + side*offset_u
        max_tip = 0.
        worst_loaded_end = 0.
        seated_loaded_end = None
        for rise in np.arange(0., 3.651, .05):
            band = box(-20., SEAT+rise+.00001, 20., SEAT+thickness+rise-.00001)
            needed = 0.
            for v, polygons, gain in cam_sections():
                if gain < .001:
                    continue
                for polygon in polygons:
                    section = polygon.intersection(band)
                    if not section.is_empty:
                        needed = max(needed, (edge - section.bounds[0])/gain)
            if seated_loaded_end is None:
                seated_loaded_end = needed
            worst_loaded_end = max(worst_loaded_end,needed)
            max_tip = max(max_tip, needed*float(spring_gain(ROOT_DISTANCE)))
        allowance = (8.26-WEB_OUT) - max_tip
        assert allowance > .05 and edge > TIP
        loaded_length = ROOT_DISTANCE - HEAD_LENGTH
        side_rows[str(side)] = dict(
            nominal_edge_capture_mm=round(edge-TIP,3),
            seated_required_deflection_mm=round(seated_loaded_end,3),
            max_loaded_end_motion_mm=round(worst_loaded_end,3),
            max_free_tip_motion_mm=round(max_tip,3),
            remaining_outboard_room_mm=round(allowance,3),
            ideal_uniform_beam_surface_strain_percent=round(
                100*1.5*(WEB_OUT-WEB_IN)*worst_loaded_end/loaded_length**2,2))
    return dict(pcb_width_mm=width, pcb_thickness_mm=thickness,
                transverse_offset_mm=offset_u, sides=side_rows)


def bearing_changes(previous, fixed):
    # The co-rotating clip uses only the central slot. Compare the real carrier
    # solids across the full two outer journals and close to the pin axis.
    hinge = old.h69
    rows = {}
    for side in (-1, 1):
        bounds = sorted((side*hinge.INNER, side*hinge.OUTER))
        window = b.box(*bounds, 26.8, 37.3, 6.5, 17.)
        before = previous ^ window
        removed = before - fixed
        collar = hinge.disc(3., *bounds)
        rows[str(side)] = dict(axial_span_mm=bounds, comparison_window_yz_mm=[26.8,37.3,6.5,17.],
            old_stock_mm3=round(before.volume(),3), removed_mm3=round(removed.volume(),3),
            removed_within_3mm_of_pin_axis_mm3=overlap(removed,collar))
        assert rows[str(side)]['removed_within_3mm_of_pin_axis_mm3'] < .001
        assert removed.volume() < .01*before.volume()
    centre = (previous ^ b.box(-1.3,1.3,25.,38.,5.,19.)) - fixed
    return dict(journals=rows, centre_clip_relief_removed_mm3=round(centre.volume(),3),
                centre_clip_relief_bounds_mm=[round(x,3) for x in centre.bounding_box()])


def fit_report():
    """Check the final STL, original hardware and hand-access envelope."""
    import design66
    fixed = b.load(TARGET)
    fixed_local = old.frame(fixed)
    previous = b.load(SOURCE)
    hw = design66.drop_group()
    board = hw['board']
    springs = b.union(arm(side,v) for side,v in SIDES)
    trial = [cam_trial(width, thick, shift)
             for width,thick,shift in [(10.,1.6,0.), (9.7,1.4,.10),
                                        (10.3,1.8,.10), (10.3,1.8,-.10)]]
    depths = {name: overlap(solid,fixed) for name,solid in hw.items()}
    addition = {name: overlap(design66.drop_route(name),springs)
                for name in ('sockets','housing','plug','lead')}
    fast = {f'{rise:.2f}':overlap(board.translate((0,0,rise)),springs)
            for rise in (0.,.1,.35,.5,1.)}
    # A small rectangular fingernail gauge approaches from the front along +v.
    # Real nails, fingertip access and removal force require physical checks.
    nail = b.box(-.98,.98,-15.,-8.88,8.80,9.39)
    bearing = {label:round(overlap(board.translate((0,0,-.10)),c)/.10,3)
               for label,c in [('r85',previous),('r86',fixed)]}
    path = design66.thread_route()
    report = dict(
        carrier_sha256=sha256(TARGET.read_bytes()).hexdigest(),
        settled_hardware_intersection_mm3=depths,
        mated_16mm_drop_swept_hardware_against_new_catches_mm3=addition,
        loose_plug_thread_sweep_against_full_carrier_mm3=overlap(path,fixed),
        board_support_mean_section_first_0_10_mm_below_seat_mm2=bearing,
        rigid_board_lift_into_relaxed_catches_mm3=fast,
        fingernail_corridor=dict(width_mm=1.96,height_mm=.59,
            reach_under_front_edge_mm=.17,intersection_mm3=overlap(fixed_local,nail)),
        journal_and_clip_relief=bearing_changes(previous,fixed),
        nominal_stem_section_mm2=round((WEB_OUT-WEB_IN)*(WEB_TOP-WEB_BOTTOM),3),
        thickness_and_width_sensitivity=trial,
        interpretation='A spring model with a rear-head point load estimates the space needed for the measured edge profiles. Thickness/width variations are sensitivity cases, not measured limits on the purchased board. Positive lift engagement and the open release route do not determine PETG release force, trace clearance on the real board, fatigue life, or printed fit.')
    assert max(depths.values()) < .001 and max(addition.values()) < .001
    assert report['loose_plug_thread_sweep_against_full_carrier_mm3'] < .001
    assert report['fingernail_corridor']['intersection_mm3'] < .001
    assert bearing['r86'] > .98*bearing['r85']
    assert fast['0.00'] < .001 and fast['0.50']>.1
    (OUT/'board-fit86.json').write_text(json.dumps(report,indent=2)+'\n')
    print(json.dumps(report))


if __name__=='__main__':
    fit_report() if '--check-fit' in sys.argv else main()
