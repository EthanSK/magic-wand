"""Measure every loose part and its support, strength and clearance in the two native slices."""
from pathlib import Path
import sys

import numpy as np
from plate82 import OUT, R81, parts, full80
import audit61
import review78
from beads82 import clip_opening, deposited_layers, pad_perimeter
from sections82 import tine_sections
from routes82 import check

v, b = full80.v, full80.previous.b


def loose_parts(folder, reference):
    archive = folder/v.ARCHIVE
    frame = v.read(folder/'layout.frame.json')['parts']
    lid_name = 'OP1_Lid_Stop'
    lid = frame[lid_name]
    # R81 stores mesh references relative to its exports. R82's scratch
    # layouts use references relative to the revision's own exports as well.
    machine = np.asarray(lid['assembly_to_machine'])
    solid = b.load(reference / lid['source']).transform(machine[:3])
    layers = deposited_layers(archive,6)
    pad = pad_perimeter(layers[lid_name][:3],solid)
    clips = {name:clip_opening(layers[name],np.asarray(frame[name]['assembly_to_machine']))
             for name in ('Pin_Clip','Pin_Clip_Spare')}
    return pad, clips


def native_tines(folder, points, reference):
    frame = v.read(folder/'layout.frame.json')['parts']['OP1_Lid_Stop']
    pose = np.asarray(frame['assembly_to_machine'])
    machine = b.load(reference/frame['source']).transform(pose[:3])
    # Measure native roads inside the permanent outline on each layer.
    # Omit the surrounding disposable panel, including its connections.
    from shapely import contains_xy, Polygon
    nearby = np.array(machine.bounding_box()).reshape(2,3)
    pts = points[np.all((points[:,:3]>=nearby[0]-1.)&(points[:,:3]<=nearby[1]+1.),axis=1)]
    keep = np.zeros(len(pts),dtype=bool)
    for z in np.unique(pts[:,2]):
        selected = np.flatnonzero(np.isclose(pts[:,2],z))
        outlines = machine.slice(z-.1).offset(.055).to_polygons()
        if outlines:
            # Coordinates from manifold describe each outside counterclockwise
            # and each hole clockwise; symmetric difference preserves both.
            shape = Polygon()
            for contour in outlines:
                shape = shape.symmetric_difference(Polygon(contour))
            keep[selected] = contains_xy(shape,pts[selected,0],pts[selected,1])
    assert keep.sum()>1000
    return tine_sections(pts[keep],pose,np.round(np.arange(-4.5,2.001,.05),3))


def audit(folder):
    layout, archive = folder/'layout.3mf', folder/v.ARCHIVE
    frame = v.read(folder/'layout.frame.json')
    native = v.read(folder/'OP1-hinge.gcode.native.json')
    checksum = v.digest(archive)
    assert frame['layout_sha256']==v.digest(layout)
    assert native['archive_sha256']==checksum and native['return_code']==0
    names = {row['name'] for row in parts()}
    assert set(frame['parts'])==names
    for row in parts():
        assert frame['parts'][row['name']]['source_sha256']==v.digest(row['source'])
    v.audit(archive,layout,folder/'separation-and-machine.json',names)
    bases = v.bases(archive)
    v.verify(bases,minimum_base_mm2={name:audit61.MINIMA[name] for name in names})
    v.write(folder/'bases.json',bases)
    layers = v.inspect(archive)
    assert set(layers['parts'])==names and not layers['native_support_moves']
    assert all(not r['completely_unsupported_starts'] for r in layers['parts'].values())
    v.write(folder/'layers.json',layers)
    spans = review78.inspect(folder,baseline=R81)
    v.write(folder/'new-spans.json',dict(archive_sha256=checksum,anchored_spans=spans))
    old_pad, old_clips = loose_parts(R81,R81)
    pad, clips = loose_parts(folder,OUT)
    v.write(folder/'breakaway.json',dict(archive_sha256=checksum,r81=old_pad,r82=pad))
    assert len(old_pad['layers'][0]['crossings'])==2
    assert len(pad['layers'][0]['crossings'])==1
    assert all(not row['crossings'] for row in pad['layers'][1:])
    assert .12<pad['section_mm2']<old_pad['section_mm2']/2.
    v.write(folder/'clip-sections.json',dict(archive_sha256=checksum,r81=old_clips,r82=clips))
    for name in clips:
        for layer in range(6):
            def narrowest(data):
                return min(width[layer] for pos,width in data[name].items() if -2.0<float(pos)<-.7)
            delta = narrowest(old_clips)-narrowest(clips)
            assert .055<delta<.145,(name,layer,delta)
            for position in ('0.0','0.6'):
                assert abs(clips[name][position][layer]-old_clips[name][position][layer])<.028,(name,position)
    # Each of the two part files (including the spare clip) is bound to its
    # frame and native report above. The board retains its physically fitted
    # R80 post bar, which does not appear on this plate.
    previous_points,_ = v.read_native(R81/v.ARCHIVE)
    before = native_tines(R81,previous_points,R81)
    del previous_points
    points,labels = v.read_native(archive)
    after = native_tines(folder,points,OUT)
    v.write(folder/'load-sections.json',dict(archive_sha256=checksum,r81=before,r82=after))
    for side in ('left','right'):
        # The narrowest loaded section alongside the foot must improve. Also
        # check the complete interval up to the existing rear rail transition.
        def near_foot(data):
            return min(r['area_mm2'] for r in data[side]['samples'] if -3.3<=r['v_mm']<=.9)
        assert near_foot(after)>near_foot(before)+.12,(side,near_foot(after),near_foot(before))
        assert after[side]['minimum_area_mm2']>=before[side]['minimum_area_mm2']-.04,(side,before[side]['minimum_area_mm2'],after[side]['minimum_area_mm2'])
    specs = v.read(OUT/'retainer82.json')
    float_limits = specs['click']['retainer_side_float_in_the_holder_mm']
    fit = check(folder,points,labels,frame['parts'],[-float_limits['toward_minus_u'],float_limits['toward_plus_u']])
    fit.update(archive_sha256=checksum,frame_sha256=v.digest(folder/'layout.frame.json'),
               assembly_guide_sha256=v.digest(OUT/'assembly-guide.json'))
    v.write(folder/'fit.json',fit)
    assert not [(name,route) for name,checks in fit['parts'].items() for route,row in checks.items()
                if row['obstructed_poses']], 'Native paths enter a functional route; inspect fit.json'


if __name__=='__main__':
    audit(Path(sys.argv[1]))
