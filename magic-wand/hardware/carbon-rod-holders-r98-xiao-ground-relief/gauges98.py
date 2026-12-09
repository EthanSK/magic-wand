"""Compare candidate branched-splice envelopes on the assembled R97 and R98 holders."""
from pathlib import Path
import numpy as np
import manifold3d as mf
import design84 as d
import wiring83
from plate84 import digest, write

def splice(width: float, height: float, z: float, x: float) -> mf.Manifold:
    """An elliptical jacket grows from its feeder and bends toward the non-USB end.

    The broad end sweeps the exit rather than occupying one transverse section.
    Wire insulation, splice dimensions and bend radius are fitting assumptions.
    — GPT-6.2 Astra
    """
    stations = [(x+1.7,6.,z+.6,.44),(x+.8,4.,z+.3,.72),(x+.15,2.,z,1.),
                (x,0.,z,1.),(x-.18,-2.,z-.1,1.),(x-.45,-5.,z-.1,1.),
                (x-.8,-8.,z-.15,.96)]
    sections = []
    for cx, cy, cz, scale in stations:
        angle = np.linspace(0, 2*np.pi, 48, endpoint=False)
        vertices = [[cx+width/2*scale*np.cos(a),cy+dy,cz+height/2*scale*np.sin(a)]
                    for a in angle for dy in (-.015,.015)]
        sections.append(mf.Manifold.hull_points(np.asarray(vertices)))
    return mf.Manifold.batch_boolean([mf.Manifold.batch_hull([a,b]) for a,b in zip(sections,sections[1:])],mf.OpType.Add)


def route_examples(folder: Path, candidate: Path, baseline: Path) -> dict:
    before, after = (d.h.h22.read(p) for p in (baseline,candidate))
    keeper = d.h.h22.read(d.R83_KEEPER).translate((0,0,d.LIFT))
    board = d.h19.board_outline().translate((0,.12,d.LIFT))
    rod = mf.Manifold.cylinder(65,4,4,128).rotate((-90,0,0)).translate((0,-24,0))
    records, gauges = [], {}
    for x in (-5.05,-5.55,-6.05,-6.55,-7.05):
        for z in (7.85,8.35,8.85,9.35,9.85):
            for width,height in ((8.,3.),(9.5,4.),(10.,4.),(10.,4.5),(10.5,4.5),(11.,4.5)):
                envelope = splice(width,height,z,x)
                old_hit = max(0., (before ^ envelope).volume())
                new_hit = max(0., (after ^ envelope).volume())
                if new_hit > 1e-5 or old_hit < .02:
                    continue
                gap = min(after.min_gap(envelope,2.),keeper.min_gap(envelope,2.),board.min_gap(envelope,2.),rod.min_gap(envelope,2.))
                if gap < .14:
                    continue
                records.append(dict(x=x,z=z,width=width,height=height,fit_gap_mm=gap,
                                    previous_overlap_mm3=old_hit,new_overlap_mm3=new_hit))
    assert records, "No improved modelled splice with usable clearance"
    # Compare up to three different bend heights and prioritise fit margin at similar gauge sizes.
    for z in sorted({row['z'] for row in records}):
        rows=[r for r in records if r['z']==z]
        row=max(rows,key=lambda r:r['width']*r['height']*min(1.,r['fit_gap_mm']/.30))
        label=f"left_ground_splice_z{z:.2f}"
        gauges[label]=[splice(row['width'],row['height'],z,row['x'])]
        row['selected']=label
    chosen=max((r for r in records if "selected" in r),key=lambda r:r["fit_gap_mm"])
    x,z=chosen["x"],chosen["z"]
    pad=np.asarray(wiring83.routes()[0]["GND"][0])+[0,.12,d.LIFT]
    # One example feed leads from the component-side pad, over the board, behind the
    # keeper and into the outer end of the splice. The actual fan-out is hand-wired.
    feed_points=[pad, [pad[0],pad[1],17.1], [6.,pad[1]-2.,18.5], [4.5,1.,19.0],
                 [4.3,-8.0,19.2], [3.,-12.,18.5], [-1.,-15.,16.0],
                 [x-.8,-15.,12.0], [x-.8,-12.,z+.55], [x-.8,-8.,z-.15]]
    feed=wiring83.tube(feed_points,.53)
    assert (feed^gauges[chosen["selected"]][0]).volume()>.05
    contacts=dict(holder=max(0.,(feed^after).volume()), keeper=max(0.,(feed^keeper).volume()),
                  rod=max(0.,(feed^rod).volume()), board=max(0.,(feed^board).volume()))
    # The example begins at the castellation, where contact with the PCB is intentional.
    assert max(contacts[k] for k in ("holder","keeper","rod")) < 1e-5, contacts
    gauges["ground_pad_to_opposite_exit_example"]=[feed]
    report=dict(example_feed_xyz_mm=[list(q) for q in feed_points], feed_contacts_mm3=contacts, baseline_sha256=digest(baseline),holder_sha256=digest(candidate), measurements=records,
                splice_dimensions_physically_measured=False)
    write_section(folder, before, after, gauges[chosen["selected"]][0], chosen)
    write(folder/"left-exit.json",report)
    return gauges


def write_section(folder: Path, baseline, candidate, envelope, row: dict) -> None:
    """A common scale section at the rear of the board; seat above and rod below. — GPT-6.2 Astra"""
    section = lambda solid: solid.rotate((-90,0,0)).slice(0)
    sample = section(envelope)
    svg=['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1060 480">',
         '<rect width="1060" height="480" fill="#172029"/>',
         '<g font-family="Helvetica,sans-serif" fill="#f0f4f8">',
         '<text x="28" y="37" font-size="22">Shared ground splice · rear section, USB facing away</text>']
    for i,(title,solid) in enumerate((("R97",baseline),("R98",candidate))):
        face=section(solid)
        svg.append(f'<text x="{34+520*i}" y="85" font-size="23">{title}</text>')
        svg.append(f'<g transform="translate({258+520*i} 360) scale(15 -15)">')
        for shape,fill in ((face,"#b2c6de"),(sample,"#3dd2c5"),(face ^ sample,"#ff825e")):
            path=" ".join("M "+" L ".join(f"{x:.4f} {z:.4f}" for x,z in poly)+" Z" for poly in shape.to_polygons())
            svg.append(f'<path fill-rule="evenodd" fill="{fill}" d="{path}"/>')
        svg.append('</g>')
    svg.append(f'<text x="28" y="446" font-size="17">Teal shows the {row["width"]:.1f} × {row["height"]:.1f} mm example. Orange marks interference with the holder.</text></g></svg>')
    (folder/"left-exit.svg").write_text("\n".join(svg))
