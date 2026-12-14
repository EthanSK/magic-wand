"""Export the instruments from Blender to the Diagnostics Three.js scene.

From magic-wand: blender -b --factory-startup --python-exit-code 1
                  --python scripts/observatory/build.py [-- --check]
These editable scenes are independent of the measured Wand and all print files.
"""
import argparse
from collections import defaultdict
from hashlib import sha256
import gzip
import json
import math
from pathlib import Path
import struct
import sys

import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

HERE = Path(__file__).resolve().parent
TARGET = HERE.parents[1]/'hardware'/'xiao-wand-dashboard'/'furnishings.bin'
sys.path.insert(0, str(HERE))
sys.dont_write_bytecode = True

import studio
import armillary
import refractor
import sconce

MODELS = [armillary, refractor, sconce]
# Keep short stitches and bevels distinct across the whole instrument.
SCALE = 8192
SHADOW_SIZE, SHADOW_SPAN = 160, 3.


def xyz(v):
    return (v.x, v.z, -v.y)


def packed(values, scale):
    return tuple(round(scale*x) for x in values)


def append_mesh(obj, group, graph, seed, materials):
    """Apply modifiers and split only corners with different shading normals."""
    evaluated = obj.evaluated_get(graph)
    transform = evaluated.matrix_world.copy()
    normal_matrix = transform.to_3x3().inverted().transposed()
    mesh = evaluated.to_mesh()
    try:
        mesh.calc_loop_triangles()
        names = [m.name for m in mesh.materials]
        if not names or not all(n in materials for n in names):
            raise ValueError(f'Invalid materials on {obj.name}: {names}')
        coordinates = [packed(xyz(transform @ v.co), SCALE) for v in mesh.vertices]
        # Unit coordinates let the lens and flames keep their local shading
        # through scale, tilt and motion. Ordinary brass needs only position.
        local = [(0, 0, 0)] * len(coordinates)
        if {'flame', 'wax', 'objective'} & set(names):
            low, high = [Vector(fn(v.co[i] for v in mesh.vertices) for i in range(3))
                         for fn in (min, max)]
            centre = (high + low)*.5
            half = (high - low)*.5
            local = [packed(xyz(Vector((v.co[i]-centre[i])/max(half[i], 1e-6)
                                       for i in range(3))), 127) for v in mesh.vertices]
        normals = [packed(xyz((normal_matrix @ n.vector).normalized()), 32767)
                   for n in mesh.corner_normals]
        ao = round(180*obj.get('ao', 1))
        vertices, faces = group
        for tri in mesh.loop_triangles:
            tag = (materials.index(names[tri.material_index]), seed, ao)
            corner = []
            for idx, loop in zip(tri.vertices, tri.loops):
                key = coordinates[idx], normals[loop], tag, local[idx]
                corner.append(vertices.setdefault(key, len(vertices)))
            if len({coordinates[i] for i in tri.vertices}) == 3:
                faces.extend(corner)
    finally:
        evaluated.to_mesh_clear()


def contact_shadow(vertices, indices):
    """Bake the light lost under the stand, using the actual bevelled feet.

    Sample a cosine-weighted hemisphere over the sill. The mechanism above
    the stand moves, so only include the static base and the lower legs.
    """
    points = [tuple(x/SCALE for x in v[0]) for v in vertices]
    faces = [indices[i:i+3] for i in range(0, len(indices), 3)]
    tree = BVHTree.FromPolygons(points, faces, all_triangles=True)
    directions = []
    for i in range(64):
        u = (i+.5)/64
        a = math.pi*(3-math.sqrt(5))*i
        directions.append(Vector((math.sqrt(u)*math.cos(a), math.sqrt(1-u), math.sqrt(u)*math.sin(a))))
    def offset(i):
        return ((i+.5)/SHADOW_SIZE-.5)*SHADOW_SPAN
    pixels = bytearray()
    for j in range(SHADOW_SIZE):
        for i in range(SHADOW_SIZE):
            origin = (offset(i), .001, offset(j))
            hits = (tree.ray_cast(origin, direction, .92)[3] for direction in directions)
            occlusion = sum((1-d/.92)**2 for d in hits if d is not None)/len(directions)
            pixels.append(round(255*min(1., occlusion*1.72)))
    return pixels


FPS = 40


def animate(module, objects, project):
    """Rig the actual pieces. Bake Blender's eased curves, keeping their axes."""
    scene = bpy.context.scene
    scene.render.fps = FPS
    scene.frame_start = 0
    scene.frame_end = 60
    scene.frame_set(0)
    actions = {}
    for group, keys in getattr(module, 'CAST', {}).items():
        pivot, axis = module.MOTION[group]
        joint = bpy.data.objects.new(group, None)
        scene.collection.objects.link(joint)
        joint.empty_display_type = 'ARROWS'
        joint.empty_display_size = .25
        joint.location = studio.place(pivot)
        joint.rotation_mode = 'AXIS_ANGLE'
        joint.rotation_axis_angle = (0., *studio.place(axis).normalized())
        for obj in objects:
            if obj.get('part') == group:
                obj.parent = joint
                obj.matrix_parent_inverse = Matrix.Translation(-joint.location)
        for frame, angle in keys:
            joint.rotation_axis_angle[0] = angle
            joint.keyframe_insert(data_path='rotation_axis_angle', index=0, frame=frame)
        action = joint.animation_data.action
        layer = action.layers[0].strips[0]
        curve = layer.channelbag(joint.animation_data.action_slot).fcurves[0]
        for key in curve.keyframe_points:
            key.interpolation = 'BEZIER'
            key.handle_left_type = key.handle_right_type = 'AUTO_CLAMPED'
        curve.update()
        actions[group] = [round(curve.evaluate(n), 7) for n in range(keys[-1][0]+1)]
    if project:
        scene.frame_set(0)
        bpy.context.view_layer.update()
        bpy.ops.wm.save_as_mainfile(filepath=str(project/(module.__name__+'.blend')), copy=True)
    return actions


def export_model(module, materials, out, project, shadows):
    studio.reset()
    module.build()
    bpy.context.view_layer.update()
    graph = bpy.context.evaluated_depsgraph_get()
    groups = defaultdict(lambda: ({}, []))
    for i, obj in enumerate(sorted(bpy.context.scene.objects, key=lambda item: item.name)):
        if obj.type in ('MESH', 'CURVE'):
            append_mesh(obj, groups[obj['part']], graph, (i*101 + 11) % 251, materials)
    result = []
    motion = getattr(module, 'MOTION', {})
    if not groups or not set(motion).issubset(groups):
        raise ValueError('Missing geometry in ' + module.__name__)
    clips = animate(module, list(bpy.context.scene.objects), project)
    if module in (armillary, refractor):
        shadows.append(contact_shadow(*groups['fixed']))
    for name, (vertices, indices) in sorted(groups.items()):
        if not indices or len(indices) % 3:
            raise ValueError('Invalid triangles in ' + name)
        pivot, axis = motion.get(name, ((0, 0, 0), (0, 1, 0)))
        result.append(dict(name=name, count=len(vertices), indices=len(indices),
                           pivot=list(pivot), axis=list(axis), cast=clips.get(name, [])))
        out.extend(struct.pack(f'<{len(indices)}I', *indices))
        for slot, encoding in enumerate(('<3h', '<3h', '<3B', '<3b')):
            pack = struct.Struct(encoding).pack
            out.extend(b''.join(pack(*key[slot]) for key in vertices))
        out.extend(bytes(-len(out) % 4))
        print(f'{module.__name__} {name}: {len(vertices)} vertices, {len(indices)//3} triangles')
    return result


def generate(project):
    data = bytearray()
    materials = list(studio.PALETTE)
    shadows = []
    exports = {module.__name__: export_model(module, materials, data, project, shadows) for module in MODELS}
    # One two-channel texture. Each object retains its own local origin.
    for pair in zip(*shadows):
        data.extend(pair)
    inputs = [Path(p.__file__).name for p in [studio, *MODELS]] + [Path(__file__).name]
    sources = {name: sha256((HERE/name).read_bytes()).hexdigest() for name in inputs}
    metadata = dict(fps=FPS, scale=SCALE, materials=materials, models=exports, sources=sources,
                    contact=dict(span=SHADOW_SPAN, size=SHADOW_SIZE))
    header = json.dumps(metadata, sort_keys=True, separators=(',', ':')).encode('ascii')
    header += b' ' * (-len(header) % 4)
    payload = struct.pack('<4sI', b'MWB2', len(header)) + header + data
    return gzip.compress(payload, compresslevel=9, mtime=0)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true')
    parser.add_argument('--projects', type=Path, help='Optional directory for editable Blender scenes')
    parser.add_argument('--output', type=Path, default=TARGET)
    args = parser.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [])
    if args.projects:
        args.projects.mkdir(exist_ok=True, parents=True)
    result = generate(args.projects)
    if args.check:
        if gzip.decompress(args.output.read_bytes()) != gzip.decompress(result):
            raise ValueError('Rebuild the observatory furnishings in Blender')
    else:
        args.output.write_bytes(result)
    print(f'Verified {args.output.name}, {len(result)} bytes')
