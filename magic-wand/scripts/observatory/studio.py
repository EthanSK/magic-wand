"""Shared Blender workshop for the original observatory furnishings.

All public dimensions use Three's right-handed coordinates (+y up, +z toward
the visitor). Convert once at the modelling boundary and keep a normal editable
Blender scene, including pivots and unapplied edge bevels.
"""
import math

import bpy
from mathutils import Vector, Matrix

TAU = math.tau
UP = (0, 1, 0)
FRONT = (0, 0, 1)
PALETTE = {
    'bronze': (.413, .175, .051), 'gold': (.91, .55, .147),
    'steel': (.106, .133, .149), 'blue': (.017, .073, .164),
    'wood': (.249, .087, .034), 'ebony': (.054, .023, .016),
    'glass': (.018, .352, .589), 'star': (1., .69, .262),
    'flame': (1., .52, .075), 'wax': (.93, .746, .435),
    'objective': (.021, .113, .242),
}


def place(point):
    x, y, z = point
    return Vector((x, -z, y))


def reset():
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    for items in [bpy.data.meshes, bpy.data.materials, bpy.data.curves]:
        for item in list(items):
            if not item.users:
                items.remove(item)


def _finish(name):
    material = bpy.data.materials.get(name)
    if material is None:
        color = (*PALETTE[name], 1)
        material = bpy.data.materials.new(name)
        material.diffuse_color = color
        material.use_nodes = True
        node = material.node_tree.nodes.get('Principled BSDF')
        node.inputs['Base Color'].default_value = color
        node.inputs['Metallic'].default_value = .88 if name in ('bronze', 'gold', 'steel') else .16
        node.inputs['Roughness'].default_value = {
            'objective': .09, 'gold': .21, 'blue': .21, 'bronze': .30, 'glass': .16
        }.get(name, .43)
        emission = {'flame': 9, 'star': 2, 'glass': .4, 'objective': .18}.get(name)
        if emission:
            node.inputs['Emission Color'].default_value = color
            node.inputs['Emission Strength'].default_value = emission
    return material


def mesh(mat, verts, faces, *, smooth=False, part='fixed', ao=1):
    """Build an editable polyhedron. Faces are counter-clockwise from outside."""
    geo = bpy.data.meshes.new(part + ' ' + mat)
    geo.from_pydata([place(p) for p in verts], [], list(faces))
    geo.update()
    if smooth:
        geo.shade_smooth()
        geo.set_sharp_from_angle(angle=math.radians(52))
    geo.materials.append(_finish(mat))
    obj = bpy.data.objects.new(geo.name, geo)
    obj['part'], obj['ao'] = part, float(ao)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def _align(obj, center, axis):
    if not Vector(axis).length_squared:
        raise ValueError('Empty axis for ' + obj.name)
    obj.location = place(center)
    obj.rotation_mode = 'QUATERNION'
    obj.rotation_quaternion = place(UP).rotation_difference(place(axis).normalized())
    return obj


def _bevel(obj, width):
    if width:
        b = obj.modifiers.new('Polished edges', 'BEVEL')
        b.width, b.segments, b.limit_method = width, 3, 'ANGLE'
        b.harden_normals = True
    return obj


def box(mat, center, size, *, up=UP, front=FRONT, bevel=0, part='fixed', ao=1):
    a, b, c = (n * .5 for n in size)
    verts = [(-a, -b, -c), (a, -b, -c), (a, b, -c), (-a, b, -c),
             (-a, -b, c), (a, -b, c), (a, b, c), (-a, b, c)]
    faces = [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4),
             (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    obj = mesh(mat, verts, faces, part=part, ao=ao)
    y = Vector(up).normalized()
    x = y.cross(Vector(front))
    x = x.normalized() if x.length_squared > 1.e-10 else y.orthogonal().normalized()
    z = x.cross(y)
    obj.location = place(center)
    obj.rotation_mode = 'QUATERNION'
    obj.rotation_quaternion = Matrix([place(x), -place(z), place(y)]).transposed().to_quaternion()
    return _bevel(obj, bevel)


def _strip(a, b):
    """Join two rings (or a pole and a ring) in outward winding order."""
    for i in range(max(len(a), len(b))):
        k = (i + 1) % max(len(a), len(b))
        if len(a) == 1:
            yield a[0], b[i], b[k]
        elif len(b) == 1:
            yield a[i], b[0], a[k]
        else:
            yield a[i], b[i], b[k], a[k]


def lathe(mat, origin, axis, profile, *, n=48, closed=False, part='fixed', ao=1):
    """Spin a turned profile of (axial position, radius) around its spindle."""
    profile = list(profile)
    if closed and profile[-1] == profile[0]:
        profile.pop()
    if closed:
        area = sum(a[1]*b[0] - b[1]*a[0] for a, b in zip(profile, profile[1:] + profile[:1]))
        if area < 0:
            profile.reverse()
    elif profile[0][0] > profile[-1][0]:
        profile.reverse()
    circle = [(math.cos(TAU*i/n), math.sin(TAU*i/n)) for i in range(n)]
    verts, rings, faces = [], [], []
    for y, r in profile:
        start = len(verts)
        if abs(r) < 1e-9:
            verts.append((0, y, 0))
        else:
            verts.extend((x*r, y, z*r) for x, z in circle)
        rings.append(list(range(start, len(verts))))
    for a, b in zip(rings, rings[1:] + (rings[:1] if closed else [])):
        if len(a)+len(b)>2:
            faces.extend(_strip(a, b))
    if not closed:
        if len(rings[0]) > 1:
            faces.append(rings[0])
        if len(rings[-1]) > 1:
            faces.append(rings[-1][::-1])
    obj = mesh(mat, verts, faces, smooth=True, part=part, ao=ao)
    return _align(obj, origin, axis)


def rod(mat, a, b, r, *, end=None, n=32, bevel=0, part='fixed', ao=1):
    axis = Vector(b) - Vector(a)
    obj = lathe(mat, a, axis, [(0, r), (axis.length, r if end is None else end)],
                n=n, part=part, ao=ao)
    return _bevel(obj, bevel)


def hoop(mat, center, axis, r, tube, *, n=80, sides=10, part='fixed', ao=1):
    ring = [(tube*math.sin(TAU*i/sides), r+tube*math.cos(TAU*i/sides)) for i in range(sides)]
    return lathe(mat, center, axis, ring, n=n, closed=True, part=part, ao=ao)


def ball(mat, center, r, *, n=24, axis=UP, part='fixed', ao=1):
    steps = max(4, n//2)
    profile = [(-math.cos(math.pi*i/steps), math.sin(math.pi*i/steps)) for i in range(steps+1)]
    obj = lathe(mat, center, axis, profile, n=n, part=part, ao=ao)
    x, y, z = (r, r, r) if isinstance(r, (int, float)) else r
    obj.scale = (x, z, y)
    return obj


def tube(mat, points, r, *, closed=False, sides=8, part='fixed', ao=1):
    """Transport a circular cross-section along a curved rail or wire."""
    path = [Vector(p) for p in points]
    if closed and (path[-1]-path[0]).length < 1e-7:
        path.pop()
    tangents = [(path[(i+1) % len(path)]-path[i-1]).normalized() for i in range(len(path))]
    if not closed:
        tangents[0] = (path[1]-path[0]).normalized()
        tangents[-1] = (path[-1]-path[-2]).normalized()
    vertices, rings, faces = [], [], []
    x = tangents[0].orthogonal().normalized()
    for i, y in enumerate(tangents):
        if i:
            x = tangents[i-1].rotation_difference(y) @ x
        z = x.cross(y)
        rings.append(list(range(len(vertices), len(vertices)+sides)))
        vertices.extend(path[i] + r*(x*math.cos(TAU*j/sides)+z*math.sin(TAU*j/sides))
                        for j in range(sides))
    for a, b in zip(rings, rings[1:] + (rings[:1] if closed else [])):
        faces.extend(_strip(a, b))
    if not closed:
        faces.extend([rings[0], rings[-1][::-1]])
    return mesh(mat, vertices, faces, smooth=True, part=part, ao=ao)


def preview(output, eye, target, span, *, size=670):
    """Optional offline study in the same warm side light as the library."""
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 10
    scene.cycles.use_denoising = True
    scene.render.resolution_x = scene.render.resolution_y = size
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'PNG'
    scene.render.filepath = str(output)
    scene.world = bpy.data.worlds.new('Library')
    scene.world.color = (.032, .039, .057)
    camera = bpy.data.cameras.new('Study')
    camera.lens = (place(eye)-place(target)).length * camera.sensor_width / span
    camera.clip_start = .01
    scene.camera = obj = bpy.data.objects.new('Study', camera)
    scene.collection.objects.link(obj)
    obj.location = place(eye)
    obj.rotation_euler = (place(target) - obj.location).to_track_quat('-Z', 'Y').to_euler()
    for offset, warmth, strength, width in [
        ((-1.1, 1.2, 1.3), (1., .68, .39), 42, 1.13),
        ((1.48, .24, .84), (.52, .72, 1.), 27, .87),
        ((.11, .71, -.75), (1., .674, .42), 37, .65),
        ((.08, -.6, 1.), (.97, .87, .78), 11, 1.23),
    ]:
        light = bpy.data.lights.new('Gallery', 'AREA')
        light.energy = strength * span**2
        light.color = warmth
        light.shape = 'DISK'
        light.size = width * span
        obj = bpy.data.objects.new(light.name, light)
        scene.collection.objects.link(obj)
        obj.location = place(target) + place(offset)*span
        obj.rotation_euler = (-place(offset)).to_track_quat('-Z', 'Y').to_euler()
    bpy.ops.render.render(write_still=True)
