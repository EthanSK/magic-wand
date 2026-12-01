"""R87 OP1 press seat. Board-local u,v,z convention and millimetres as in R53.

A single round peg on a long integral arm registers a mounting eyelet. Its
lateral force holds the PCB against two low edge lands. The black switch and
the white electrical socket barrels are never used as the friction interface.
"""
from pathlib import Path
import json
import sys

import manifold3d as mf
import numpy as np

HERE = Path(__file__).resolve().parent
OUT = HERE / "exports"
sys.path.insert(0,str(HERE.parent / "carbon-rod-holders-r86-sliderless-op1"))
import design86 as r86

b, old = r86.b, r86.old
TARGET = OUT / "models/key-carrier.stl"


def disk(x, y, r, lo, hi):
    return mf.Manifold.cylinder(hi-lo, r, r, 64).translate((x,y,lo))


def sector_join(solids):
    return b.union(mf.Manifold.batch_hull([a,c]) for a,c in zip(solids,solids[1:]))


def fixed_carrier():
    # Rebuild the centre off R85: no material from either disused R86 catch,
    # including its slot, survives. Keep the proven R86 hinge/clip sweep.
    return b.load(r86.SOURCE) - r86.obsolete_rails() - r86.hinge_ease()


def arm_geometry(cfg):
    """Solid round peg, bending strip, relieved cavity and fixed spring root.

    The rear root is printed first. The strip and a diagonal arm then grow
    into the circular head progressively towards the front of the print.
    """
    eye_u,eye_v = cfg['eye_uv']
    u = eye_u + cfg['bias_u']
    lane = cfg['spring_lane_u']
    lo,hi = cfg['beam_z']
    root_v = eye_v + cfg['spring_run']
    peg_r = cfg['peg_diameter']/2
    site = cfg['seat_z']
    width = cfg['web_width']
    sections = [
        disk(lane,root_v+1.8,1.30,lo-.32,hi),
        disk(lane,root_v,.86,lo,hi),
        disk(lane,eye_v+4.15,width/2,lo,hi),
        disk(lane+.65,eye_v+2.70,.88,lo,hi),
        disk(u,eye_v,peg_r,lo,hi),
    ]
    beam = sector_join(sections)
    # Straight band against the inner wall, capped by a smaller rounded entry.
    # Retention is lateral spring friction, with no hidden barb or locking head.
    neck = disk(u,eye_v,peg_r,hi-.06,site+cfg['grip_band'])
    # The upper guide is eccentric: it starts near the middle of even a
    # misregistered eye, then cams the round working diameter toward the edge.
    band_top=site+cfg['grip_band']
    guide_base=disk(u,eye_v,peg_r,band_top-.03,band_top)
    guide_tip=disk(u-cfg['tip_inset_u'],eye_v,cfg['tip_radius'],
                   band_top+cfg['lead_height']-.04,band_top+cfg['lead_height'])
    lead=mf.Manifold.batch_hull([guide_base,guide_tip])
    # Roll the print-facing portion of the cylindrical head onto its beam.
    # This leaves the circular contact on the +u side and clears the underside
    # of the switch, but no upper rim appears unsupported in a rear-down print.
    high=site+cfg['grip_band']+cfg['lead_height']
    # Use the actual rear-down machine direction, not board v alone: the
    # −u eccentric tip projects towards the earlier layers because the board
    # is yawed 20.5 degrees. Bevel the complete width, including that tip.
    roof=site+.30+.98*1.30
    roll=b.prism_yz([(-4.,roof+.98*4.),(4.,roof-.98*4.),
                     (4.,high+8.),(-4.,high+8.)],-5.,5.).rotate(
                         (0,0,-b.YAW)).translate((u,eye_v,0))
    # Bring the working band's print-facing lower cheek up along the diagonal
    # from the supported spring. It ends just under the PCB and does not add
    # any contact surface above the bearing. The flank supports the L232 wall.
    under_nose=[(lane+.55,eye_v+3.15,.76,hi-.02),
                (u-2.45,eye_v+1.82,.94,hi+.49),
                (u-.22,eye_v+.35,1.16,site-.055)]
    back=sector_join([disk(x,y,r,hi-.11,top) for x,y,r,top in under_nose])
    # The true printed high point of the first bevel was off-centre in both
    # axes. Keep the full working band but crown the guiding tip near the
    # centre of the smallest eye. A rounded pilot stays supported by the
    # original print-facing ramp. It does not form a barb or another part.
    crown=mf.Manifold.sphere(1.,64).scale((.43,.43,.26)).translate(
        (eye_u+.34,eye_v-.41,site+1.03))
    wide=disk(u,eye_v,peg_r+.22,band_top-.04,band_top+.03)
    guide_limit=mf.Manifold.batch_hull([wide,crown])+b.box(
        u-4.5,u+4.5,eye_v-4.,eye_v+4.,lo-.1,band_top)
    arm = beam + back + (((neck + lead)-roll)^guide_limit)
    # Clear the entire lateral motion, keeping the socket passages open and
    # retaining the solid land under the switch. Leave the mounting root intact.
    channel = []
    for x,y,r in [(lane,root_v-.24,width/2+.42),
                  (lane,eye_v+4.15,width/2+.52),
                  (lane+.65,eye_v+2.70,1.16),(u,eye_v,peg_r+.37)]:
        travel = cfg['pocket_travel']*float(flex_fraction(y,cfg))
        a = disk(x,y,r,lo-.66,site+.12)
        channel.append(mf.Manifold.batch_hull([a,a.translate((-travel,0,0))]))
    cavity = sector_join(channel)
    back_channel=[]
    for x,y,r,_ in under_nose:
        a=disk(x,y,r+.32,lo-.66,site+.12)
        travel=cfg['pocket_travel']*float(flex_fraction(y,cfg))
        back_channel.append(mf.Manifold.batch_hull([a,a.translate((-travel,0,0))]))
    cavity += sector_join(back_channel)
    footprint = cavity.project()
    return arm, cavity, footprint, root_v


def measure_outline(polygon, v):
    """Intersect a transverse line with the calibrated board outline."""
    from shapely.geometry import LineString, Polygon
    section = Polygon(polygon).intersection(LineString([(-25,v),(25,v)]))
    if section.is_empty:
        raise ValueError(f'No board section at v={v}')
    return section.bounds[0],section.bounds[2]


def edge_land(cfg, v, side, clearance=0.):
    """Low, rounded plan contact with a sloping entry on the upper edge."""
    left,right = measure_outline(cfg['outline'],v)
    edge = (right if side>0 else left) + side*clearance
    z = cfg['seat_z']
    points=[(0.,b.PCB_Z-.13),(2.30,b.PCB_Z-.13),(2.30,z+.72),(.46,z+.72),(0.,z+.42)]
    face = b.prism_xz([(edge+side*u,h) for u,h in points],v-1.10,v+1.10)
    # Rounded ends avoid point loading the edge of a thin board or rubbing
    # it across an abrupt PETG corner while lowering the sockets.
    plan = mf.Manifold.batch_hull([
        disk(edge+side*1.06, v+t, 1.08, b.PCB_Z-.13,z+.73)
        for t in (-.65,.65)])
    return face ^ plan


def bearing_platform(cfg, cavity):
    """Restore switch-base height on the calibrated thinner PCB.

    Only extend R85's real bearing lands upward. The inherited holes remain
    open below the three electrical barrels and the connector/lead window
    remains open for the threaded white plug.
    """
    seat_z=cfg['seat_z']
    seed=old.frame(b.load(r86.SOURCE))
    foot=mf.CrossSection([np.array(cfg['outline'])],mf.FillRule.NonZero)
    bearing=seed.slice(b.PCB_Z-.10) ^ foot.offset(.32,mf.JoinType.Round)
    for x,y,clear_radius in cfg['socket_clearance_circles']:
        bearing -= mf.CrossSection.circle(clear_radius,64).translate((x,y))
    for relief in cfg['underboard_clearance_sections']:
        bearing -= mf.CrossSection([np.asarray(relief)],mf.FillRule.NonZero)
    bearing -= cavity.project().offset(.08,mf.JoinType.Round)
    return bearing.extrude(seat_z-b.PCB_Z+.16).translate((0,0,b.PCB_Z-.16))


def nose_stop(cfg):
    """One low rounded end datum; the other end remains open for the lead."""
    from shapely.geometry import Polygon,LineString
    outline=Polygon(cfg['outline'])
    ux=cfg['nose_stop_u']
    hit=outline.intersection(LineString([(ux,-40),(ux,40)]))
    front=hit.bounds[1]-.78
    z=cfg['seat_z']
    stop=b.prism_yz([(front-1.75,b.PCB_Z-.16),(front,b.PCB_Z-.16),
                     (front,z+.29),(front-.48,z+.66),(front-1.75,z+.66)],ux-.55,ux+.55)
    # The shortened older floor ends before the calibrated rounded nose.
    # Grow its small buttress from existing floor under the free PCB end.
    heel=b.prism_yz([(front-1.75,b.PCB_Z-.10),(front+2.8,b.PCB_Z-.63),
                     (front+2.8,z-.12),(front-1.75,z-.12)],ux-.55,ux+.55)
    return stop+heel


def compose(cfg):
    spring,cavity,_,_=arm_geometry(cfg)
    shelf=bearing_platform(cfg,cavity)
    land=b.union(edge_land(cfg,v,1) for v in cfg['positive_edge_stations'])
    # One low loose guide keeps a board arriving at an angle out of the key
    # pockets. It does not clamp the opposite side of uncertain-width laminate.
    land += edge_land(cfg,cfg['loose_guide_v'],-1,1.02)
    land += nose_stop(cfg)
    outline=mf.CrossSection([np.asarray(cfg['outline'])],mf.FillRule.NonZero)
    free=outline.offset(.02,mf.JoinType.Round).extrude(5.).translate((0,0,cfg['seat_z']-.001))
    land -= free + cavity
    board_front=min(p[1] for p in cfg['outline'])
    nail=mf.Manifold.cylinder(5.0,2.95,2.95,64).translate(
        (cfg['nail_u'],board_front-2.48,cfg['seat_z']-.81))
    # The actual rounded nose extends past the old rectangular pocket. Enclose
    # its full descent without opening the solid floor beneath the switch.
    approach=outline.offset(.52,mf.JoinType.Round).extrude(5.).translate((0,0,cfg['seat_z']-.12))
    # The obsolete right-hand slider rail left a pointed deck ridge beyond
    # the calibrated PCB. Its end started as an isolated L156 perimeter.
    # Fade that local ridge into the floor ahead of the former rail stop.
    # R53's actual right rail end-stop starts at v8.72 and its rear print
    # ramp ends at v12.18. The deck's continuous vertical wall is u6.606.
    # Remove the entire old overhanging foot back to that wall, including
    # below the rail's old z10.6 base, rather than truncating the pointed lip.
    vestige=b.box(5.23,6.71,8.36,12.52,10.41,11.41)
    body=fixed_carrier() - b.to_world(cavity+nail+approach+vestige)
    result=body+b.to_world((shelf+land-nail)+spring)
    bodies=sorted(result.decompose(),key=lambda part:-part.volume())
    if sum(max(0,p.volume()) for p in bodies[1:]) > .02:
        raise ValueError(f'Disconnected carrier feature(s): {[(round(p.volume(),4),old.frame(p).bounding_box()) for p in bodies[1:] if p.volume()>.001]}')
    return bodies[0],body,spring


def build_config(outline, eye_uv, hole_range, t_nom, t_range, sockets, underside,
                 edge_to_eye_error):
    """The calibrated board geometry is mandatory; no rectangle fallback."""
    if len(outline)<6 or not .4<t_nom<1.5:
        raise ValueError("Use a calibrated outline and laminate thickness")
    d_min,d_max=sorted(hole_range)
    # A solid round fits even the small end of the estimated hole range.
    # Shifting the whole pin sideways, rather than wedging/tapering until it
    # jams, lets a spring accommodate both larger and smaller real holes.
    peg_d=d_min-1.38  # accepts ±0.50 longitudinal error, even for a slightly oversized print
    preload=.14
    slack=(d_max-peg_d)/2
    bias=slack+edge_to_eye_error+preload+.06
    max_bend=bias+edge_to_eye_error-np.sqrt(((d_min-peg_d-.12)/2)**2-.50**2)
    seat_z=b.PCB_TOP-t_nom
    cfg=dict(
        outline=[[float(a),float(c)] for a,c in outline], eye_uv=list(eye_uv),
        socket_clearance_circles=sockets, underboard_clearance_sections=underside,
        hole_diameter_range_mm=list(hole_range),board_thickness_range_mm=list(t_range),
        board_thickness=t_nom,seat_z=seat_z,switch_base_z=b.PCB_TOP,
        positive_edge_stations=[-1.65,6.85],loose_guide_v=3.75,
        nose_stop_u=-1.86,nail_u=.72,peg_diameter=round(peg_d,3),
        bias_u=round(bias,3), spring_lane_u=-4.85,beam_z=[7.56,9.13],
        spring_run=19.0,web_width=1.43,pocket_travel=round(max_bend+.45,3),
        grip_band=.28,lead_height=1.52,tip_inset_u=round(bias-.25,3),
        tip_radius=.55,
        eye_to_edge_error_mm=edge_to_eye_error, eye_error_v_mm=.5)
    return cfg


def flex_fraction(v,cfg):
    # The transverse dogleg delivers the moving tip. Give it the free-end
    # deflection; the straight strip behind it flexes towards the fixed root.
    root=cfg['eye_uv'][1]+cfg['spring_run']
    length=cfg['spring_run']-4.15
    x=np.clip((root-v)/length,0.,1.)
    return x*x*(3.-x)/2.


def bend_arm(spring, amount, cfg):
    """Kinematic clearance gauge, not a force or fatigue simulation."""
    def bent(vertices):
        v=np.asarray(vertices).copy()
        v[:,0] -= amount*flex_fraction(v[:,1],cfg)
        return v
    return spring.refine_to_length(.50).warp_batch(bent)


def fit_cases(cfg):
    """Contact of each vertical board slice with the eccentric lead and round peg.

    For a full round section inside an eye of radius R, the two centres must be
    within R-r. At an uncertain Y offset this gives an interval of allowable
    transverse spring motions. All heights inside the laminate must agree on a
    single motion. Model the complete circles: clipping the print-facing edge
    for printability only removes material. Report the least positive motion
    compatible with each station, and reject hard stops and entry interference.
    """
    from itertools import product
    d_min,d_max=cfg['hole_diameter_range_mm']
    rows=[]
    top=cfg['grip_band']+cfg['lead_height']
    for d, register, dy, print_d, thickness in product(
        (d_min,(d_min+d_max)/2,d_max),
        (-cfg['eye_to_edge_error_mm'],0.,cfg['eye_to_edge_error_mm']),
        (0.,cfg['eye_error_v_mm']),(-.12,.12),cfg['board_thickness_range_mm']):
        max_stroke=0.
        margin=np.inf
        for rise in np.arange(0.,top+.015,.025):
            end=min(top,rise+thickness)
            if rise>end:
                break
            heights=np.linspace(rise,end,1+int(np.ceil((end-rise)/.025)))
            f=np.clip((heights-cfg['grip_band'])/cfg['lead_height'],0.,1.)
            centre=register+cfg['bias_u']-f*cfg['tip_inset_u']
            radius=(1-f)*cfg['peg_diameter']/2+f*cfg['tip_radius']+print_d/2
            if np.min(d/2-radius)<=dy:
                raise ValueError('The mounting eye cannot pass this cross-section')
            tol=np.sqrt((d/2-radius)**2-dy**2)
            lower=max(0.,float(np.max(centre-tol)))
            upper=min(cfg['pocket_travel'],float(np.min(centre+tol)))
            margin=min(margin,upper-lower)
            max_stroke=max(max_stroke,lower)
            if rise==0.:
                preload=lower
        tip_r=cfg['tip_radius']+print_d/2
        entry=d/2-tip_r-np.hypot(register+cfg['bias_u']-cfg['tip_inset_u'],dy)
        strain=1.5*cfg['web_width']*max_stroke/(cfg['spring_run']-4.15)**2
        row=dict(hole_mm=round(d,3),edge_to_eye_error_u_mm=register,
                 eye_error_v_mm=dy, pin_diameter_error_mm=print_d,
                 board_thickness_mm=thickness,entry_margin_mm=round(entry,3),
                 feasible_motion_interval_min_mm=round(margin,3),
                 seated_spring_motion_mm=round(preload,3),
                 peak_spring_motion_mm=round(max_stroke,3),
                 ideal_beam_strain_percent=round(100*strain,3))
        rows.append(row)
    return rows


def config():
    import reference87 as board
    sockets=[[0.,v,1.76] for v in board.SOCKET_V]
    connector=[[-4.18,14.35],[4.18,14.35],[4.18,22.30],[-4.18,22.30]]
    return build_config(board.POLYGON,board.EYE_UV[0],board.EYE_DIAMETER_INTERVAL,
                        board.THICKNESS,board.THICKNESS_INTERVAL,sockets,[connector],.8)


def volume(first,second):
    return round(max(0.,(first^second).volume()),6)


def actual_lead_profile(cfg,spring):
    """Check the apertures against the as-modelled print-direction bevel.

    Rounding the printed profile out by 0.06 is equivalent to shrinking
    the test hole by 0.06. At every height the same spring displacement
    must put every rim point inside the eye, including the taper behind it.
    """
    from itertools import product
    eye=np.array(cfg['eye_uv'])
    seat=cfg['seat_z']
    zmax=spring.bounding_box()[5]
    heights=np.unique(np.append(np.arange(seat+.001,zmax-.002,.025),zmax-.002))
    rings=[np.vstack(spring.slice(float(z)).to_polygons())-eye for z in heights]
    rows=[]
    for d,x,y,radial_growth,t in product(cfg['hole_diameter_range_mm'],(-.8,.8),
                                        (-.5,.5),(-.06,.06),cfg['board_thickness_range_mm']):
        radius=d/2-radial_growth
        lo=[]
        hi=[]
        for ring in rings:
            transverse,axial=ring[:,0]+x,ring[:,1]+y
            radicand=radius**2-axial**2
            if radicand.min()<0.:
                raise ValueError('Board cannot pass peg at this axial offset')
            along=np.sqrt(radicand)
            lo.append(max(0.,float((transverse-along).max())))
            hi.append(min(cfg['pocket_travel'],float((transverse+along).min())))
        lo,hi=np.array(lo),np.array(hi)
        worst=10.
        peak=0.
        for i,z in enumerate(heights):
            j=max(i+1,np.searchsorted(heights,z+t,side='right'))
            lower=lo[i:j].max()
            upper=hi[i:j].min()
            worst=min(worst,float(upper-lower))
            peak=max(peak,float(lower))
        initial=float(radius-np.linalg.norm(rings[-1]+[x,y],axis=1).max())
        rows.append(dict(eye_diameter_mm=d,register_u_mm=x,register_v_mm=y,
            radial_print_growth_mm=radial_growth,thickness_mm=t,entry_margin_mm=round(initial,3),
            minimum_allowed_motion_interval_mm=round(worst,3),peak_motion_mm=round(peak,3)))
    # The assembly viewer shows this nominal path from the final rounded,
    # print-facing mesh. Use the measured boundary of each horizontal section.
    # Positive motion is towards minus u; at and above the apex it returns home.
    nominal_r=sum(cfg['hole_diameter_range_mm'])/4.
    nominal=[]
    constraints=[max(0.,float(np.max(ring[:,0]-np.sqrt(nominal_r**2-ring[:,1]**2))))
                 for ring in rings]
    rises=np.unique(np.append(np.arange(0.,zmax-seat,.025),zmax-seat))
    for rise in rises:
        active=(heights>=seat+rise-.00001)&(heights<=seat+rise+cfg['board_thickness']+.00001)
        stroke=float(np.max(np.asarray(constraints)[active])) if active.any() else 0.
        nominal.append(dict(board_rise_mm=round(rise,4),minus_u_mm=round(stroke,5)))
    return dict(nominal_deflection_by_board_rise=nominal,actual_top_z_mm=round(zmax,4),actual_height_above_seat_mm=round(zmax-seat,4),
        closest_undeformed_tip_to_eye_margin_mm=min(r['entry_margin_mm'] for r in rows),
        minimum_allowed_motion_interval_mm=min(r['minimum_allowed_motion_interval_mm'] for r in rows),
        peak_motion_mm=max(r['peak_motion_mm'] for r in rows),
        tested_scenarios=len(rows),section_spacing_mm=.025,apex_sample_depth_mm=.002,
        limiting_undeformed_entry=min(rows,key=lambda row:row['entry_margin_mm']))


def outer_checks(cfg, fixed, ref):
    """Bias the true outline toward its two contacts and relax the other edges.

    Vary each lateral edge independently by the calibrated ±0.4 mm. Move the
    board as the spring would until the +u datum lands stop it. Perturb both
    end locations by ±0.6 while retaining the switch sockets on their datum.
    """
    from itertools import product
    cases=[]
    for left,right,ends in product((-.4,.4),(-.4,.4),(-.6,.6)):
        outline=[]
        for x,y in ref.POLYGON:
            x += right if x>0 else left
            y += (-ends*min(1,(-5-y)/4.) if y<-5 else
                  ends*min(1,(y-10.)/7.) if y>10. else 0.)
            outline.append((x,y))
        offset=.02-right
        board=mf.CrossSection([outline]).extrude(max(cfg['board_thickness_range_mm'])).translate(
            (offset,0,cfg['seat_z']))
        # Extruded footprint envelopes the complete straight lowering path.
        sweep=mf.CrossSection([outline]).extrude(17.).translate((offset,0,cfg['seat_z']))
        clear=volume(sweep,fixed)
        cases.append(dict(edge_error_left_mm=left,edge_error_right_mm=right,
            end_error_mm=ends,board_shift_to_datum_mm=round(offset,3),
            seated_intersection_mm3=volume(board,fixed),drop_intersection_mm3=clear))
    contacts={}
    for v in cfg['positive_edge_stations']:
        left,right=measure_outline(cfg['outline'],v)
        window=b.box(right-.18,right+.45,v-1.2,v+1.2,cfg['seat_z']+.02,cfg['seat_z']+.48)
        land=fixed^window
        pcb=ref.make_board()
        contacts[str(v)]=dict(geometry_gap_mm=round(pcb.min_gap(land,1.),4),
            into_stop_after_0_14mm_lateral_motion_mm3=volume(pcb.translate((.14,0,0)),land))
    return cases,contacts


def main():
    from hashlib import sha256
    import reference87 as ref
    import design66
    cfg=config()
    finished,body,spring=compose(cfg)
    root_v=cfg['eye_uv'][1]+cfg['spring_run']
    local=old.frame(body)
    fixed_only=old.frame(finished)-spring
    moving_section=b.box(-15,8,cfg['eye_uv'][1]-5,root_v-1.,5.,14.)
    rows=fit_cases(cfg)
    true_profile=actual_lead_profile(cfg,spring)
    peak=max(r['peak_spring_motion_mm'] for r in rows)
    relaxed=[]
    qualified_travel=max(peak,2.85)  # includes first native estimate of 2.69 mm
    for dist in np.linspace(0.,qualified_travel,13):
        moving=bend_arm(spring,dist,cfg)
        relaxed.append(dict(motion_mm=round(dist,3),
                            collision_with_fixed_plastic_mm3=volume(moving^moving_section,fixed_only)))
    nominal_shift=cfg['bias_u']-(ref.EYE_DIAMETER-cfg['peg_diameter'])/2
    seated_spring=bend_arm(spring,nominal_shift,cfg)
    board=ref.make_board()
    metal=ref.make_sockets()
    fixed_plus_spring=fixed_only+seated_spring
    mated_group=design66.drop_group()
    up=ref.CONNECTOR_SHIFT
    hw={k:old.frame(m.translate(up)) for k,m in mated_group.items() if k in ('housing','plug','lead')}
    routes={k:volume(fixed_plus_spring,old.frame(design66.drop_route(k).translate(up))) for k in hw}
    nail=b.box(cfg['nail_u']-.75,cfg['nail_u']+.75,ref.SHORT_END-4.,ref.SHORT_END+.16,
               cfg['seat_z']-.68,cfg['seat_z']-.02)
    outline_trials,edge_contacts=outer_checks(cfg,fixed_only,ref)
    report=dict(actual_bevel=true_profile,unclipped_conservative_cam_model=True,edge_and_end_variations=outline_trials,positive_contacts=edge_contacts,config=cfg, source='Corrected EGG-SP-U1 perimeter and electronics from reference87.py',
        sensitivity=rows,peak_motion_mm=peak,checked_motion_mm=qualified_travel,
        ideal_beam_strain_at_checked_motion_percent=round(150*cfg['web_width']*qualified_travel/(cfg['spring_run']-4.15)**2,3),
        arm_band_z_mm=cfg['beam_z'],
        fixed_root_overlap_mm3=volume(local,spring),
        accidental_weld_away_from_root_mm3=volume(spring^moving_section,local),
        unloaded_arm_movement=relaxed,
        seated=dict(board_to_fixed_mm3=volume(board,fixed_only), board_to_deflected_peg_mm3=volume(board,seated_spring),
            board_to_undeformed_friction_peg_mm3=volume(board,spring),
            sockets_to_fixed_mm3=volume(metal,fixed_plus_spring),
            underside_hardware_to_fixed_mm3={k:volume(m,fixed_plus_spring) for k,m in hw.items()}),
        underboard_hardware_16mm_drop_sweep_intersection_mm3=routes,
        fixed_wired_plug_route_mm3=volume(old.frame(design66.thread_route()),fixed_plus_spring),
        front_nail_probe_mm3=volume(nail,fixed_plus_spring),
        bearing_mean_area_0_10mm_under_pcb=round(10*volume(board.translate((0,0,-.10)),fixed_only),3),
        actual_fit_verified=False,
        limits='Photo calibration and printed peg growth are sensitivity estimates. '
               'Spring displacement and geometric fit are not a measured release force, elastic life, or physical click.')
    print(json.dumps({k:v for k,v in report.items() if k not in ('config','sensitivity')}),flush=True)
    assert max(r['drop_intersection_mm3'] for r in outline_trials)<.002
    assert max(p['geometry_gap_mm'] for p in edge_contacts.values())<.06
    assert min(p['into_stop_after_0_14mm_lateral_motion_mm3'] for p in edge_contacts.values())>.025
    assert true_profile['closest_undeformed_tip_to_eye_margin_mm']>0
    assert true_profile['minimum_allowed_motion_interval_mm']>.04
    assert true_profile['peak_motion_mm']<=peak+.015
    assert min(r['entry_margin_mm'] for r in rows)>.1
    assert min(r['feasible_motion_interval_min_mm'] for r in rows)>.05
    assert min(r['seated_spring_motion_mm'] for r in rows)>.05
    assert min(r['peak_spring_motion_mm'] for r in rows)>0
    assert max(row['collision_with_fixed_plastic_mm3'] for row in relaxed)<.002
    assert report['fixed_root_overlap_mm3']>2 and report['accidental_weld_away_from_root_mm3']<.001
    assert max(report['seated'][k] for k in ('board_to_fixed_mm3','board_to_deflected_peg_mm3','sockets_to_fixed_mm3'))<.002
    assert report['seated']['board_to_undeformed_friction_peg_mm3']>.3
    assert max(routes.values())<.002 and report['fixed_wired_plug_route_mm3']<.002
    assert report['front_nail_probe_mm3']<.002 and report['bearing_mean_area_0_10mm_under_pcb']>35
    TARGET.parent.mkdir(parents=True,exist_ok=True)
    if '--report-only' not in sys.argv:
        b.save_closed(TARGET,finished)
    else:
        reopened=b.load(TARGET)
        assert abs(reopened.volume()-finished.volume())<.02 and (reopened-finished).volume()<.02
    report['carrier_sha256']=sha256(TARGET.read_bytes()).hexdigest()
    (OUT/'design87.json').write_text(json.dumps(report,indent=2)+'\n')
    print(report['carrier_sha256'],flush=True)


if __name__=='__main__':
    main()
