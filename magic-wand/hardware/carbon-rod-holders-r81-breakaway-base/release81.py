"""Measure the deposited break sections, separation and individual attachment of the base petals."""
import math

import numpy as np
from scipy.ndimage import distance_transform_edt, label

from plate81 import OUT, previous, v
from sections81 import carrier_layers, line_section
from support51 import GRID, footprint
import design81 as design


def station_line(station, outward, half_width=1.45):
    x,y = station['web_meets_holder_at_xy']
    y += outward*station['outward'][1]
    return (x-half_width,y), (x+half_width,y)


def old_stations():
    result = []
    for row in v.read(previous.EXPORTS/'fin-design.json')['fins']:
        x,y = row['cut_at_xy']
        result.append(dict(face=row['face'], at_mm=x, web_meets_holder_at_xy=(x,y),
                           outward=(0,1 if row['face']=='+y' else -1)))
    return result


def base_masks(layers):
    lows = np.stack([p[:,:2].min(axis=0) for p in layers])
    highs = np.stack([p[:,:2].max(axis=0) for p in layers])
    origin = np.floor(lows.min(axis=0))-1
    shape = tuple(np.ceil((highs.max(axis=0)-origin+1)/GRID).astype(int)[::-1])
    return [footprint(points,origin,shape) for points in layers], origin


def aperture(mask, origin, xy, size):
    """Occupied pixels intersecting the interior of an XY clearance gauge."""
    xy, size = np.asarray(xy), np.asarray(size)
    lo = np.ceil((xy-size/2-origin)/GRID).astype(int)
    hi = np.floor((xy+size/2-origin)/GRID).astype(int)
    return mask[lo[1]:hi[1]+1,lo[0]:hi[0]+1]


def shoulder_backing(masks, origin, station, cut, release):
    """Check the printed support tongue against the real rounded holder on layers 1 and 2."""
    face = np.asarray(station['web_meets_holder_at_xy'])
    direction = np.asarray(station['outward'])
    rows = []
    for layer, mask in enumerate(masks[:2], 1):
        # Keep the uncut lower layer so a fused toe is a failed check.
        ids, _ = label(mask)
        def component_at(offset, size):
            labels = set(aperture(ids, origin, face+offset*direction, size).flat)-{0}
            assert len(labels) == 1, (station['key'], layer, offset, labels)
            return labels.pop()
        holder = component_at(-2., (1.5,2.))
        foot = component_at(3.1, (1.,1.4))
        assert holder != foot, (station['key'], layer, 'tongue fused to holder')
        local = aperture(ids,origin,face,(4.,5.))
        assert (local == holder).any() and (local == foot).any()
        gap = (distance_transform_edt(local != holder)[local == foot].min()-1)*GRID
        rows.append(dict(layer=layer, tongue_to_printed_holder_gap_mm=round(float(gap),2),
                         release_plane_width_mm=release['layers'][layer-1]['width_mm'],
                         cutting_plane_width_mm=cut['layers'][layer-1]['width_mm']))
    # Beneath the new shoulder web there must still be room to cut or release
    # at its root. A tongue can extend towards the body only from its own pier.
    assert all(r['tongue_to_printed_holder_gap_mm'] >= .30 and
               r['release_plane_width_mm'] == r['cutting_plane_width_mm'] == 0 for r in rows), rows
    return rows


def release_groups(mask, origin, stations, cad_petals, below=None):
    # Slice a 0.5-mm strip through each neck, in the moat and outside the
    # holder. Components that still touch across a slit would stay united.
    opened = mask.copy()
    for station in stations:
        face = np.asarray(station['web_meets_holder_at_xy'])
        outward = np.asarray(station['outward'])
        aperture(opened,origin,face+.85*outward,(2.8,.5))[:] = False
    ids, count = label(opened)
    groups = {}
    for s in stations:
        # At the centre of the broad grip behind each web.
        xy = np.asarray(s['web_meets_holder_at_xy'])+(design.BAY_DEPTH+2.7)*np.asarray(s['outward'])
        ix,iy = np.rint((xy-origin)/GRID).astype(int)
        group = ids[iy,ix]
        assert group != 0 and (s['petal'] not in groups or groups[s['petal']] == group), (s['key'],xy)
        groups[s['petal']] = group
    assert len(set(groups.values())) == len(cad_petals)
    significant = {i for i,n in enumerate(np.bincount(ids.ravel())) if i and n*GRID**2 > 2}
    assert len(significant-set(groups.values())) == 1, (count, significant,groups)
    result = []
    for petal in cad_petals:
        group = groups[petal['petal']]
        own = ids == group
        area = float(own.sum())*GRID**2
        others = np.isin(ids,[i for i in groups.values() if i!=group])
        gap = (float(distance_transform_edt(~own)[others].min())-1)*GRID
        backing = area if below is None else float((own & below).sum())*GRID**2
        assert backing >= .90*area, (petal['petal'],backing,area)
        assert gap >= .65 and area > .80*petal['on_the_bed_mm2'], (petal['petal'],area,gap)
        result.append(dict(petal=petal['petal'],stations=petal['stations'], deposited_area_mm2=round(area,2), previous_layer_or_bed_backing_mm2=round(backing,2),
                           minimum_gap_to_other_petals_mm=round(gap,2)))
    return result


def measure(folder):
    frame = v.read(folder/'layout.frame.json')
    carrier = frame['parts']['Key_Carrier']
    raw = v.load_solid(OUT/carrier['source'])
    pose = np.asarray(carrier['assembly_to_machine'])
    orientation = pose[:3].copy()
    orientation[:2,3] = 0
    body = raw.transform(orientation)
    options = carrier['adhesion_panel']
    base, webs, built = design.base81(body,options)
    # Model and native cut planes are expressed in the bed frame, before the
    # translation to this particular position on the build plate.
    geometry = design.report(body,options)
    native = folder/v.ARCHIVE
    layers = carrier_layers(native,carrier,25)
    baseline = previous.EXPORTS
    old = carrier_layers(baseline/v.ARCHIVE,v.read(baseline/'layout.frame.json')['parts']['Key_Carrier'],25)
    before = old_stations()
    masks, origin = base_masks(layers)
    stations, proof, regions = geometry['stations'], [], {'all_base_contacts':[-100,-100,100,100], 'hinge_bay':v.BAY}
    for s in stations:
        src = min((t for t in before if t['face'] == s['face']), key=lambda t:abs(t['at_mm']-s['at_mm']))
        a = line_section(old,*station_line(src,.24))
        b = line_section(layers,*station_line(s,.24))
        # Apply the same set of cross-planes to each revision. Also retain
        # the common 0.24 mm plane to make the comparison reproducible.
        offsets = np.round(np.arange(.05,1.46,.10),2)
        old_sweep = {float(t):line_section(old,*station_line(src,t))['area_mm2'] for t in offsets}
        new_sweep = {float(t):line_section(layers,*station_line(s,t))['area_mm2'] for t in offsets}
        assert a['area_mm2'] > 0 and b['area_mm2'] > 0 and b['occupied_layers'] >= 4, s['key']
        x,y = s['web_meets_holder_at_xy']
        regions[s['key']] = [x-1.6,y-1.1,x+1.6,y+1.1]
        # Two independent 1 x 1.4 mm tool-tip gauges enter from the back of
        # the detached print. This checks clearance around the intended cut
        # without assuming the size of the user's cutters.
        gauges = []
        for sign in (-1,1):
            xy = (x+sign*1.55,y+s['outward'][1]*.95)
            n = math.ceil((s['starts_above_the_bed_mm']+s['web_mm']['tall_at_face'])/.2-1e-6)
            occupied = sum(int(aperture(m,origin,xy,(1.0,1.4)).sum()) for m in masks[:n])
            gauges.append(dict(xy_mm=list(xy),size_xy_mm=[1.,1.4], layers=n,occupied_cells=occupied))
        # Slender opposing cutting edges close across the neck 0.35 mm off
        # the holder, within the front 0.20 mm of those open jaw gauges.
        # The only material in this strip should be the one central web.
        cut = line_section(layers,*station_line(s,.35,half_width=1.55))
        required_layers = round((s['starts_above_the_bed_mm']+s['web_mm']['tall_at_face'])/.2)
        from_layer = round(s['starts_above_the_bed_mm']/.2)
        assert all(.35 <= r['width_mm'] <= 1.45 and r['maximum_distance_from_centre_mm'] <= .84
                   for r in cut['layers'][from_layer:required_layers]), (s['key'],cut)
        proof.append(dict(station=s['key'],petal=s['petal'],r80_area_mm2=a['area_mm2'],
                          r80_occupied_layers=a['occupied_layers'],r81=b, tool_gauges=gauges, cutter_closing_line=cut,
                          common_offsets_mm=offsets.tolist(),r80_plane_areas_mm2=list(old_sweep.values()),
                          r81_plane_areas_mm2=list(new_sweep.values()),
                          narrowest_sampled_area_mm2=dict(r80=min(old_sweep.values()),r81=min(new_sweep.values()))))
        if from_layer == 2:
            proof[-1]['shoulder_tongue'] = shoulder_backing(masks,origin,s,cut,b)
    first_two = [release_groups(m,origin,stations,geometry['petals'],masks[k-1] if k else None)
                 for k,m in enumerate(masks[:2])]
    # Each narrow web must have a real plastic path from the petal into the
    # permanent part on successive layers. Sever the OTHER webs in the raster;
    # otherwise the neighbour on the double-web petal could hide a missing root.
    for s,entry in zip(stations,proof):
        joined = []
        for k,m in enumerate(masks[:13],1):
            if entry['r81']['layers'][k-1]['width_mm'] < .20:
                continue
            opened = m.copy()
            for other in stations:
                if other['key'] != s['key']:
                    face = np.asarray(other['web_meets_holder_at_xy'])
                    aperture(opened,origin,face+.85*np.asarray(other['outward']),(2.8,.5))[:] = False
            ids,_ = label(opened)
            face, direction = np.asarray(s['web_meets_holder_at_xy']), np.asarray(s['outward'])
            foot = aperture(ids,origin,face+3.1*direction,(1.,1.4))
            holder = aperture(ids,origin,face-2.0*direction,(1.5,2.))
            if (set(foot.flat) & set(holder.flat)) - {0}:
                joined.append(k)
        entry['layers_backed_into_holder_and_petal'] = joined
        assert len(joined)>=4, (s['key'],joined)
    # A petal can be folded away with the later petals still attached. Check
    # against those neighbours as well as the author's full permanent-holder sweep.
    neighbor_sweeps = []
    for index,petal in enumerate(built['petals'][:-1]):
        others = built['petals'][index+1:]
        obstacles = design.mf.Manifold.batch_boolean(
            [p['solid'] for p in others]+[webs[i] for p in others for i in p['stations']],design.mf.OpType.Add)
        root = built['roots'][petal['stations'][0]]
        intersections = [(angle,float((design.fold(petal['solid'],root,angle) ^ obstacles).volume()))
                         for angle in range(0,91,3)]
        worst = max(v for _,v in intersections)
        assert worst < .001, (index+1,[(a,v) for a,v in intersections if v>.001][:5])
        neighbor_sweeps.append(dict(petal=index+1,remaining_petals=len(others),poses=len(intersections),
                                    maximum_overlap_mm3=round(worst,5)))
    witness = (base-body).translate((*pose[:2,3],0))
    joint = v.seam(native,frame,raw,regions=regions,regional_base=witness,max_layers=25)
    areas = joint['regional_joint_area_mm2']
    accounted = sum(areas[s['key']] for s in stations)
    remaining = areas['all_base_contacts']-accounted
    sweep = geometry['removal']['fold_back_check']
    r80 = sum(r['r80_area_mm2'] for r in proof)
    r81 = sum(r['r81']['area_mm2'] for r in proof)
    result = dict(archive_sha256=v.digest(native),control_archive_sha256=v.digest(baseline/v.ARCHIVE),
                  holder_sha256=carrier['source_sha256'], release_section_mm2=dict(r80=round(r80,3),r81=round(r81,3)),
                  stations=proof, first_and_second_layer_petals=first_two, surface_contacts=joint,
                  unclassified_helper_contact_mm2=round(remaining,3), nominal_fold_sweep=sweep, fold_with_remaining_petals=neighbor_sweeps,
                  actual_cutter_fit_verified=False, physical_release_force_measured=False)
    v.write(folder/'release-contacts.json',result)
    assert all(g['occupied_cells'] == 0 for r in proof for g in r['tool_gauges']), proof
    assert r81 < r80*.55
    for r in proof:
        old_min = r['narrowest_sampled_area_mm2']['r80']
        new_min = r['narrowest_sampled_area_mm2']['r81']
        if r['r80_area_mm2'] > 4:
            assert new_min < old_min*.5, r
        elif 'shoulder' in r['station']:
            assert new_min < old_min*.8, r
        else:
            # This already-small tie now has its own independent petal.
            # Keep both measurements visible; the benefit here is separate
            # release and clear tool access, not a claimed thinner section.
            assert r['station']=='left end' and new_min <= old_min+.10, r
    assert areas['hinge_bay'] < .25 and -.15 < remaining < .55, areas
    assert all(r['most_inside_the_holder_mm3'] < .001 for r in sweep), sweep
    return result
