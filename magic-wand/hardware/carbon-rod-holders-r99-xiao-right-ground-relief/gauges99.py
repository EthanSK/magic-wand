"""Compare candidate branched-splice envelopes on the assembled R97 and R99 holders."""
from pathlib import Path
import numpy as np
import manifold3d as mf
import design84 as d
import wiring83
from plate84 import digest, write

from gauges98 import splice as left_splice


def splice(width: float, height: float, z: float, x: float, early_bend: bool = False) -> mf.Manifold:
    """Sweep the same rounded cable envelope through the corrected positive-X side."""
    if not early_bend:
        return left_splice(width,height,z,-x).mirror((1,0,0))
    # The next strut begins at Y6. Guide the narrow end around its inner side.
    stations = [(x-3.2,6.,z+.65,.23),(x-1.8,4.,z+.40,.47),(x-.45,2.,z+.1,.9),
                (x,0.,z,1.),(x+.18,-2.,z-.1,1.),(x+.45,-5.,z-.1,1.),(x+.8,-8.,z-.15,.96)]
    angle = np.linspace(0,2*np.pi,48,endpoint=False)
    sections = [mf.Manifold.hull_points(np.asarray([[cx + width*scale*np.cos(a)/2,cy+dy,cz+height*scale*np.sin(a)/2]
                for a in angle for dy in (-.015,.015)])) for cx,cy,cz,scale in stations]
    return mf.Manifold.batch_boolean([mf.Manifold.batch_hull([a,b]) for a,b in zip(sections,sections[1:])],mf.OpType.Add)


def route_examples(folder: Path, candidate: Path, baseline: Path) -> dict:
    before, after = (d.h.h22.read(p) for p in (baseline,candidate))
    left_half = d.h.box(-25.,-1.0,-20.,35.,-10.,28.)
    before_left, after_left = before ^ left_half, after ^ left_half
    left_difference = (before_left-after_left).volume() + (after_left-before_left).volume()
    assert abs(left_difference) < .001, left_difference
    centre_band = d.h.box(-1.,0.,-20.,35.,-10.,28.)
    before_centre, after_centre = before ^ centre_band, after ^ centre_band
    centre_added = max(0., (after_centre - before_centre).volume())
    centre_removed = max(0., (before_centre - after_centre).volume())
    keeper = d.h.h22.read(d.R83_KEEPER).translate((0,0,d.LIFT))
    board = d.h19.board_outline().translate((0,.12,d.LIFT))
    rod = mf.Manifold.cylinder(65,4,4,128).rotate((-90,0,0)).translate((0,-24,0))
    records, gauges = [], {}
    for early_bend in (False, True):
        for x in (6.0,6.35,6.7,7.05,7.40,7.75):
            for z in (7.85,8.35,8.85,9.35,9.85):
                for width,height in ((7.,3.),(7.5,3.5),(8.,3.),(8.,4.),(8.5,4.),(9.,4.),(9.5,4.),(10.,4.)):
                    envelope = splice(width,height,z,x,early_bend)
                    old_hit = max(0., (before ^ envelope).volume())
                    new_hit = max(0., (after ^ envelope).volume())
                    if new_hit > 1e-5 or old_hit < .02:
                        continue
                    gap = min(after.min_gap(envelope,2.),keeper.min_gap(envelope,2.),board.min_gap(envelope,2.),rod.min_gap(envelope,2.))
                    if gap < .14:
                        continue
                    records.append(dict(early_bend=early_bend,x=x,z=z,width=width,height=height,fit_gap_mm=gap,
                                        previous_overlap_mm3=old_hit,new_overlap_mm3=new_hit))
    assert records, "No improved modelled splice with usable clearance"
    # Compare up to three different bend heights and prioritise fit margin at similar gauge sizes.
    for z in sorted({row['z'] for row in records}):
        rows=[r for r in records if r['z']==z]
        row=max(rows,key=lambda r:r['width']*r['height']*min(1.,r['fit_gap_mm']/.30))
        label=f"right_ground_splice_z{z:.2f}"
        gauges[label]=[splice(row['width'],row['height'],z,row['x'],row['early_bend'])]
        row['selected']=label
    chosen=max((r for r in records if "selected" in r),key=lambda r:r["fit_gap_mm"])
    x,z=chosen["x"],chosen["z"]
    pad=np.asarray(wiring83.routes()[0]["GND"][0])+[0,.12,d.LIFT]
    # One example feed leads from the component-side pad, over the board, behind the
    # keeper and into the outer end of the splice. The actual fan-out is hand-wired.
    feed_points=[pad, [pad[0],pad[1],17.1], [6.,pad[1]-2.,18.5], [4.5,1.,19.0],
                 [4.3,-8.0,19.2], [3.,-12.,18.5], [5.8,-15.,16.0],
                 [x+.8,-15.,12.0], [x+.8,-12.,z+.55], [x+.8,-8.,z-.15]]
    feed=wiring83.tube(feed_points,.53)
    assert (feed^gauges[chosen["selected"]][0]).volume()>.05
    contacts=dict(holder=max(0.,(feed^after).volume()), keeper=max(0.,(feed^keeper).volume()),
                  rod=max(0.,(feed^rod).volume()), board=max(0.,(feed^board).volume()))
    # The example begins at the castellation, where contact with the PCB is intentional.
    assert max(contacts[k] for k in ("holder","keeper","rod")) < 1e-5, contacts
    gauges["ground_pad_to_right_exit_example"]=[feed]
    report=dict(left_arm_beyond_x_minus_1_difference_mm3=left_difference, central_minus_one_to_zero_added_mm3=centre_added, central_minus_one_to_zero_removed_mm3=centre_removed, example_feed_xyz_mm=[list(q) for q in feed_points], feed_contacts_mm3=contacts, baseline_sha256=digest(baseline),holder_sha256=digest(candidate), measurements=records,
                splice_dimensions_physically_measured=False)
    write_section(folder, before, after, gauges[chosen["selected"]][0], chosen)
    write(folder/"right-exit.json",report)
    return gauges


def write_section(folder: Path, baseline, candidate, envelope, row: dict) -> None:
    """A common scale section at the rear of the board; seat above and rod below. — GPT-6.2 Astra"""
    section = lambda solid: solid.rotate((-90,0,0)).slice(0)
    sample = section(envelope)
    svg=['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1060 480">',
         '<rect width="1060" height="480" fill="#172029"/>',
         '<g font-family="Helvetica,sans-serif" fill="#f0f4f8">',
         '<text x="28" y="37" font-size="22">Shared ground splice · rear section, USB facing away</text>']
    for i,(title,solid) in enumerate((("R97",baseline),("R99",candidate))):
        face=section(solid)
        svg.append(f'<text x="{34+520*i}" y="85" font-size="23">{title}</text>')
        svg.append(f'<g transform="translate({258+520*i} 360) scale(15 -15)">')
        for shape,fill in ((face,"#b2c6de"),(sample,"#3dd2c5"),(face ^ sample,"#ff825e")):
            path=" ".join("M "+" L ".join(f"{x:.4f} {z:.4f}" for x,z in poly)+" Z" for poly in shape.to_polygons())
            svg.append(f'<path fill-rule="evenodd" fill="{fill}" d="{path}"/>')
        svg.append('</g>')
    svg.append(f'<text x="28" y="446" font-size="17">Teal shows the {row["width"]:.1f} × {row["height"]:.1f} mm example. Orange marks interference with the holder.</text></g></svg>')
    (folder/"right-exit.svg").write_text("\n".join(svg))
