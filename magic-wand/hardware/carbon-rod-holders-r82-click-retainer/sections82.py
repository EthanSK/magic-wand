"""Measure deposited cross-sections of the retainer at a matched set of stations."""
import numpy as np
from sections81 import interval_union
from plate82 import full80


def tine_sections(points, pose, stations):
    """Integrate both complete tines, including any added ribs outside the old 7.21 mm box.

    The caller selects beads centred inside the permanent part, with a 0.055
    mm surface allowance. This excludes the surrounding pad. Stations span the two
    rail arms and the material that carries the paddle hooks.
    """
    assert np.allclose(pose[:3,:3],np.eye(3))
    local = points[:,:3] - pose[:3,3]
    b = full80.previous.b
    uv = (local[:,:2]-np.asarray(b.STATION)) @ np.asarray(b.board_matrix())[:2,:2]
    out = {'left':[],'right':[]}
    for station in stations:
        d = uv[:,1]-station
        radius = points[:,3]/2
        hits = abs(d)<radius
        if not hits.any():
            raise ValueError(f'No retainer toolpaths at {station} mm')
        u, z = uv[hits,0], local[hits,2]
        half = np.sqrt(np.maximum(0.,radius[hits]**2-d[hits]**2))
        thickness = points[hits,4]
        for side, bounds in [('left',(-11.,-3.0)),('right',(3.0,11.))]:
            area = 0.
            for layer in np.unique(z):
                lo, hi = u[z==layer]-half[z==layer],u[z==layer]+half[z==layer]
                spans = interval_union(zip(np.maximum(lo,bounds[0]),np.minimum(hi,bounds[1])))
                heights = thickness[z==layer]
                assert np.ptp(heights)<.001
                area += sum(b-a for a,b in spans)*heights[0]
            out[side].append(dict(v_mm=round(float(station),3),area_mm2=round(float(area),4)))
    return {key:dict(samples=samples,minimum_area_mm2=min(r['area_mm2'] for r in samples))
            for key,samples in out.items()}
