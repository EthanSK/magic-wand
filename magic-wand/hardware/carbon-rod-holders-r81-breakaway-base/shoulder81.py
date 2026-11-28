"""Measure how much of each new shoulder web is in midair as layer three is laid."""
import json
from functools import lru_cache
from zipfile import ZipFile

import numpy as np
from scipy.spatial import cKDTree

from plate81 import v
from layers53 import q, roofs51


def fine_paths(lines, marks, layer):
    # Count a run through its first backed sample at either end. The 0.06 mm
    # grid can overstate a nearly 1.5 mm span by more than its apparent excess.
    # Use the same move, width and sequence rules at 0.01 mm for R81.
    first = marks[layer-2]
    block = '\n'.join(lines[first:marks[layer+1]])
    points, _, _ = q.extrusion_points(block, .01)
    numbers, sequences, speed, fan = roofs51.map_moves(q, block, len(points), step=.01)
    return points, numbers+first, sequences, speed, fan


def inspect(folder):
    archive = folder/v.ARCHIVE
    with ZipFile(archive) as zip_file:
        lines = zip_file.read('Metadata/plate_1.gcode').decode().splitlines()
        settings = json.loads(zip_file.read('Metadata/project_settings.config'))
    starts = {round(float(line.split(':')[1])*5): i for i,line in enumerate(lines) if line.startswith('; Z_HEIGHT:')}
    points, numbers, sequence, _, _ = fine_paths(lines, starts, 3)
    xy = points[:,:2] + np.fromstring(settings['extruder_offset'][0], sep='x')
    frame = v.read(folder/'layout.frame.json')['parts']['Key_Carrier']['assembly_to_machine']
    xy -= np.asarray(frame)[:2,3]
    levels = np.rint(points[:,7]*5).astype(int)
    # Only the two shoulder neighbourhoods can support these roads. A 6 mm
    # halo beyond the release body covers the complete runs and much more
    # than a bead radius; the entire G-code order is retained.
    around_shoulders = (np.abs(np.abs(xy[:,0])-16.7) < 8) & (np.abs(xy[:,1]-11) < 8)
    laid_layers = np.flatnonzero(((levels == 2) | (levels == 3)) & around_shoulders)
    tree = cKDTree(xy[laid_layers])
    widest = points[laid_layers,3].max()
    @lru_cache(maxsize=None)
    def backed(i):
        ids = laid_layers[tree.query_ball_point(xy[i], (widest+points[i,3])/2)]
        ids = ids[(levels[ids] == 2) | (sequence[ids] < sequence[i])]
        return bool(np.any(np.linalg.norm(xy[ids]-xy[i],axis=1) <= (points[ids,3]+points[i,3])/2-.03))
    stations = v.read(folder/'release-contacts.json')['stations']
    measured = {}
    for station in stations:
        if 'shoulder' not in station['station']:
            continue
        plane = station['r81']
        face = (np.array(plane['start_xy_mm']) + plane['end_xy_mm']) / 2 - [0,.24]
        lo, hi = face - [1.55,1.6], face + [1.55,2.6]
        local = np.all((xy >= lo) & (xy <= hi), axis=1)
        ids = np.flatnonzero(local & (levels == 3))
        assert len(ids)>20
        # Previous-layer roads and earlier completed paths on layer three are
        # available to carry plastic. A loop does not support its own outbound leg.
        groups = np.split(ids,np.flatnonzero((np.diff(ids)!=1) | (np.diff(sequence[ids])!=0))+1)
        spans = []
        for group in groups:
            bonded = [backed(i) for i in group]
            unsupported = np.flatnonzero(~np.asarray(bonded))
            if not len(unsupported):
                continue
            for run in np.split(unsupported,np.flatnonzero(np.diff(unsupported)!=1)+1):
                a, b = group[run[0]], group[run[-1]]
                # Follow a span outside the window until an actual bond or
                # the end of this extrusion. Never truncate its free length.
                while a > 0 and sequence[a-1] == sequence[a] and not backed(a):
                    a -= 1
                while b+1 < len(points) and sequence[b+1] == sequence[b] and not backed(b):
                    b += 1
                bounded = backed(a) and backed(b)
                length = np.linalg.norm(np.diff(xy[a:b+1],axis=0),axis=1).sum()
                spans.append(dict(length_mm=round(float(length),3), bounded_by_laid_beads=bounded,
                                  lines=[int(numbers[a]),int(numbers[b])]))
        longest = max((r['length_mm'] for r in spans),default=0.)
        measured[station['station']] = dict(samples=len(ids),sample_step_mm=.01,
                                           longest_free_mm=longest,spans=spans)
    assert len(measured)==2
    return measured
