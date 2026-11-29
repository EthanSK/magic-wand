"""Read the actual early toolpaths at the retainer pads and hinge clip."""
import json
from xml.etree import ElementTree
from zipfile import ZipFile

import numpy as np
from openings53 import paths


def deposited_layers(archive, count):
    """Group positive extrusion by actual plate owner, retaining all feature types."""
    with ZipFile(archive) as file:
        text = file.read('Metadata/plate_1.gcode').decode()
        config = json.loads(file.read('Metadata/project_settings.config'))
        objects = ElementTree.fromstring(file.read('Metadata/slice_info.config')).find('plate').findall('object')
    text = '; CHANGE_LAYER'.join(text.split('; CHANGE_LAYER', count+1)[:count+1])
    cloud, _, _ = paths.extrusion_points(text, .05)
    cloud[:,:2] += np.fromstring(config['extruder_offset'][0],sep='x')
    levels = np.rint(cloud[:,7]*5).astype(int)
    return {o.get('name'): [cloud[(cloud[:,6] == int(o.get('identify_id'))) & (levels == k)]
                            for k in range(1,count+1)] for o in objects}


def clip_opening(layers, pose):
    """Read the gap between the inner edges of the two deposited jaws on every layer.

    The print lies on its flat face. The pin's axial direction is the machine Z
    axis. Distances below and above its centre are therefore measured along
    machine Y, while the gap between the jaws is measured along machine X.
    """
    import design61 as reference
    from build57 import PIN_Z
    assert np.allclose(pose[:3,:3], [[0,1,0],[0,0,1],[1,0,0]])
    x, y, *_ = pose @ [0, reference.AXIS, PIN_Z, 1]
    sections = {}
    for depth in (-2.45,-2.25,-1.90,-1.70,-1.50,-1.30,-1.10,-.90,-.75,-.5,0.,.6):
        widths = []
        for points in layers:
            dy = points[:,1] - (y+depth)
            radius = points[:,3]/2
            hit = (abs(dy)<radius) & (abs(points[:,0]-x)<2.3)
            centres = points[hit,0] - x
            half = np.sqrt(np.maximum(0.,radius[hit]**2-dy[hit]**2))
            assert (centres<0).any() and (centres>0).any()
            left = np.max((centres+half)[centres<0])
            right = np.min((centres-half)[centres>0])
            assert left<0<right, (depth,left,right)
            widths.append(round(float(right-left),4))
        sections[str(depth)] = widths
    return sections


def pad_perimeter(layers, body, offset=.35, step=.025):
    """Walk the entire permanent outline at a common stand-off on each helper layer.

    Report every stretch of deposited extrusion crossing that outline. Sampling
    at 0.025 mm along the contour bounds either endpoint error to one sample.
    Inflation of the permanent solid excludes its own walls from the trace.
    """
    from math import ceil
    result = []
    for index, raw in enumerate(layers,1):
        outline = body.slice(.2*index-.1).offset(offset, circular_segments=96)
        bands = []
        for polygon in outline.to_polygons():
            # Offset polygons may also enclose a cutout. The trace there checks
            # for helper material reaching a functional opening from within.
            poly = np.asarray(polygon)
            lengths = np.linalg.norm(np.roll(poly,-1,axis=0)-poly,axis=1)
            positive = lengths>1e-8
            ends = np.cumsum(lengths[positive])
            if not len(ends):
                continue
            count = ceil(ends[-1]/step)
            ds = ends[-1]/count
            distance = (np.arange(count)+.5)*ds
            edge = np.searchsorted(ends,distance)
            fraction = (distance-np.r_[0.,ends[:-1]][edge])/lengths[positive][edge]
            samples = poly[positive][edge]+fraction[:,None]*(np.roll(poly,-1,axis=0)[positive][edge]-poly[positive][edge])
            found = np.zeros(count,dtype=bool)
            for i in range(0,count,32):
                sample = samples[i:i+32]
                near = np.all((raw[:,:2]>=sample.min(axis=0)-.9)&(raw[:,:2]<=sample.max(axis=0)+.9),axis=1)
                xy, radii = raw[near,:2],raw[near,3]/2
                if len(xy):
                    found[i:i+len(sample)] = (np.sum((sample[:,None]-xy[None,:])**2,axis=2)<=radii**2).any(axis=1)
            if found.all():
                bands.append(dict(width_mm=round(float(ends[-1]),3),midpoint_xy_mm=poly[0].round(3).tolist()))
            elif found.any():
                first_false = int(np.flatnonzero(~found)[0])
                mask = np.roll(found,-first_false)
                edges = np.diff(np.r_[False,mask,False].astype(int))
                for start, stop in zip(np.flatnonzero(edges==1),np.flatnonzero(edges==-1)):
                    midpoint = (first_false+(start+stop)//2)%count
                    bands.append(dict(width_mm=round(float((stop-start)*ds),3),
                                      midpoint_xy_mm=samples[midpoint].round(3).tolist()))
        result.append(dict(layer=index,crossings=bands,width_mm=round(sum(b['width_mm'] for b in bands),3)))
    return dict(offset_mm=offset,contour_step_mm=step,layers=result,
                section_mm2=round(.2*sum(row['width_mm'] for row in result),3))
