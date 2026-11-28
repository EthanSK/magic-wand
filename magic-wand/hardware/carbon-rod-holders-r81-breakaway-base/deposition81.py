"""Independently compare native extrusion at the fixed bearings and on the loose hinge fittings."""
from xml.etree import ElementTree as ET
from zipfile import ZipFile

import numpy as np

from plate81 import previous, v
from support51 import footprint, GRID


def sampled_parts(archive, frame, points):
    with ZipFile(archive) as file:
        plate = ET.fromstring(file.read('Metadata/slice_info.config')).find('plate')
    ids = {el.get('name'): int(el.get('identify_id')) for el in plate.findall('object')}
    local = {}
    for name in ('Key_Carrier', 'Hinge_Pin', 'Pin_Clip', 'Pin_Clip_Spare'):
        sample = points[points[:,6] == ids[name]].copy()
        assert len(sample) > 100, name
        xy = np.asarray(frame[name]['assembly_to_machine'])[:2,3]
        sample[:,:2] -= xy
        if name == 'Key_Carrier':
            # Span both fixed bearing blocks through the pin line; their webs remain
            # on the permanent mesh. Below y=8.6 the main key plate also enters.
            sample = sample[(sample[:,7] <= 8.31) & (np.abs(sample[:,0]) < 16)
                            & (sample[:,1] >= 7.6) & (sample[:,1] <= 17)]
            for side, x0, x1 in [('left',-13.7,-7.26),('right',7.26,13.7)]:
                box = [x0, 8.6, x1, 15.95]
                local[f'{side}_fixed_bearing_and_web'] = (sample, box)
        else:
            local[name] = (sample, None)
    return local


def compare(folder, points):
    from scipy.ndimage import distance_transform_edt
    reference = previous.EXPORTS
    def get(directory, native_points):
        return sampled_parts(directory/v.ARCHIVE, v.read(directory/'layout.frame.json')['parts'], native_points)
    old_points, _ = v.read_native(reference/v.ARCHIVE)
    old = get(reference, old_points)
    del old_points
    new = get(folder, points)
    report = {}
    for name, (before, region) in old.items():
        after = new[name][0]
        lower = np.minimum(before[:,:2].min(axis=0), after[:,:2].min(axis=0))
        upper = np.maximum(before[:,:2].max(axis=0), after[:,:2].max(axis=0))
        origin = np.floor(lower) - 1
        shape = tuple(np.ceil((upper-origin+1)/GRID).astype(int)[::-1])
        crop = np.s_[:,:]
        if region:
            i0,j0 = np.ceil((np.asarray(region[:2])-origin)/GRID).astype(int)
            i1,j1 = np.floor((np.asarray(region[2:])-origin)/GRID).astype(int)
            crop = np.s_[j0:j1+1,i0:i1+1]
        layers_a, layers_b = [np.rint(p[:,7]*5).astype(int) for p in (before, after)]
        assert set(layers_a) == set(layers_b), name
        previous_layer = [None, None]
        rows = []
        for layer in sorted(set(layers_a)):
            masks = [footprint(p[levels == layer], origin, shape)[crop] for p,levels in
                     ((before,layers_a), (after,layers_b))]
            a,b = masks
            if not a.any() and not b.any():
                continue
            assert a.any() and b.any(), (name, layer)
            area = lambda m: round(float(m.sum())*GRID**2, 3)
            # Differences inside a raster cell or a small seam shift do not
            # amount to a missing wall. Report raw coverage and the worst gap.
            gap = max(distance_transform_edt(~b)[a].max(), distance_transform_edt(~a)[b].max()) * GRID
            backed = [area(m & last) if last is not None else None for m,last in zip(masks,previous_layer)]
            rows.append(dict(layer=int(layer), r80_area_mm2=area(a), r81_area_mm2=area(b),
                             r80_backed_mm2=backed[0], r81_backed_mm2=backed[1],
                             coverage_distance_mm=round(float(gap),3)))
            previous_layer = masks
        assert rows
        report[name] = rows
    result = dict(archive_sha256=v.digest(folder/v.ARCHIVE), reference_archive_sha256=v.digest(reference/v.ARCHIVE),
                  grid_mm=GRID, parts=report)
    v.write(folder/'hinge-deposition.json',result)
    # More than a bead width, or missing a substantial part of a layer's
    # load path, needs an explicit local comparison before this plate can pass.
    failures = [(name,r) for name,rows in report.items() for r in rows
                if r['coverage_distance_mm'] > .45 or r['r81_area_mm2'] < .88*r['r80_area_mm2']
                or (r['r80_backed_mm2'] and r['r81_backed_mm2'] < .88*r['r80_backed_mm2'])]
    if failures:
        raise ValueError(f'Unresolved native hinge or fitting section differences: {failures[:6]}')
