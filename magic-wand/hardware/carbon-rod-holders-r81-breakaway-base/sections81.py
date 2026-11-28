"""Native bead sections through an individual break tab in the unshifted print frame."""
import json
from xml.etree import ElementTree as ET
from zipfile import ZipFile
import numpy as np
from openings53 import paths


def carrier_layers(archive, frame, count):
    # Include ordinary walls, infill and every support/interface belonging to
    # the carrier. Prime tower and skirt have their own geometry elsewhere.
    with ZipFile(archive) as z:
        text = z.read('Metadata/plate_1.gcode').decode()
        settings = json.loads(z.read('Metadata/project_settings.config'))
        objects = ET.fromstring(z.read('Metadata/slice_info.config')).find('plate').findall('object')
    owner, = [int(o.get('identify_id')) for o in objects if o.get('name') == 'Key_Carrier']
    text = '; CHANGE_LAYER'.join(text.split('; CHANGE_LAYER', count+1)[:count+1])
    points, _, _ = paths.extrusion_points(text, .05)
    points = points[points[:,6] == owner]
    points[:,:2] += np.fromstring(settings['extruder_offset'][0],sep='x')-np.asarray(frame['assembly_to_machine'])[:2,3]
    levels = np.rint(points[:,7]*5).astype(int)
    return [points[levels == k] for k in range(1,count+1)]


def interval_union(intervals):
    merged = []
    for lo,hi in sorted(intervals):
        if merged and lo <= merged[-1][1]:
            merged[-1][1] = max(hi, merged[-1][1])
        elif lo < hi:
            merged.append([lo,hi])
    return merged


def line_section(layers, start, end):
    """Trace the full bead width at the finite station line on every layer.

    For each deposited straight or curved road we use the slicer's bead width
    at 0.05 mm intervals. Union overlapping intervals before summing material
    so a double wall is not counted twice. Cross-section area is in mm².
    """
    start, end = np.asarray(start), np.asarray(end)
    axis = end-start
    length = np.linalg.norm(axis)
    axis = axis/length
    normal = np.array((-axis[1],axis[0]))
    result = []
    for k, raw in enumerate(layers, 1):
        low, high = np.minimum(start,end)-1, np.maximum(start,end)+1
        points = raw[np.all((raw[:,:2] >= low) & (raw[:,:2] <= high),axis=1)]
        delta = points[:,:2]-start
        across = delta @ normal
        radius = points[:,3]/2
        cuts = np.abs(across) < radius
        along = delta[cuts] @ axis
        half = np.sqrt(np.maximum(0,radius[cuts]**2-across[cuts]**2))
        intervals = interval_union([(max(0,t-h),min(length,t+h)) for t,h in zip(along,half)])
        width = sum(hi-lo for lo,hi in intervals)
        extent = max((abs(edge-length/2) for interval in intervals for edge in interval),default=0.)
        result.append(dict(layer=k,width_mm=round(float(width),3),bands=len(intervals),
                           maximum_distance_from_centre_mm=round(float(extent),3)))
    return dict(start_xy_mm=list(start),end_xy_mm=list(end),layers=result,
                area_mm2=round(sum(r['width_mm']*.2 for r in result),3),
                occupied_layers=sum(row['width_mm'] > 0 for row in result))
