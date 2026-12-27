"""Blender originals for the shared Magic Wand and HUD ivy atlas.

From SpellArt run blender -b --factory-startup -t 2 --python-exit-code 1 -P Source/ivy.py
Append -- --project ivy.blend to inspect the editable scene. Make durable edits here.
The three transparent squares read left to right: mature ivy, young ivy, ladybird.
Both petioles sit at (0.5, 0.8) from the top left. The insect faces up.
"""
import argparse
import math
from pathlib import Path
import struct
import sys
import zlib

import bpy
from mathutils import Vector, noise
import numpy as np

ATLAS = Path(__file__).resolve().parents[1] / "Ivy.png"
CELL = 128
SAMPLES = 3


def material(name, tint, roughness=.4, painted=False):
    mat = bpy.data.materials.new(name)
    tree = mat.node_tree
    shader = tree.nodes['Principled BSDF']
    shader.inputs['Roughness'].default_value = roughness
    if painted:
        colours = tree.nodes.new('ShaderNodeVertexColor')
        colours.layer_name = 'Chlorophyll'
        colours.location = (-320, 280)
        tree.links.new(colours.outputs['Color'], shader.inputs['Base Color'])
    else:
        shader.inputs['Base Color'].default_value = (*tint, 1)
    return mat


def surface(name, points, faces, mat):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(points, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat)
    mesh.polygons.foreach_set('use_smooth', [True] * len(faces))
    return obj


def thread(name, points, mat, thickness, end=.18):
    curve = bpy.data.curves.new(name, 'CURVE')
    curve.dimensions = '3D'
    curve.bevel_depth = thickness
    curve.bevel_resolution = 2
    curve.use_fill_caps = True
    line = curve.splines.new('NURBS')
    line.points.add(len(points)-1)
    line.order_u = min(3, len(points))
    line.use_endpoint_u = True
    for i, (node, point) in enumerate(zip(line.points, points)):
        node.co = (*point, 1)
        node.radius = 1-(1-end)*i/(len(points)-1)
    obj = bpy.data.objects.new(name, curve)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat)


def ivy(x, young):
    # Folded palmate blade. Each side grows from the same node at the basal cleft.
    leaf = material('Lime' if young else 'Hedera', None, .39 if young else .33, True)
    ivory = material('Veins', (.72, .83, .19) if young else (.54, .67, .31))
    boundary = [(0, .878), (.086, .756), (.25, .46), (.30, .255), (.365, .16),
                (.573, .19), (.876, .27), (.78, .051), (.663, -.16),
                (.53, -.27), (.536, -.36), (.638, -.54), (.626, -.68),
                (.53, -.792), (.377, -.829), (.20, -.772), (.06, -.655),
                (0, -.60)]
    if young:
        boundary[2:7] = [(.195, .46), (.221, .245), (.284, .1),
                         (.534, .15), (.789, .329)]
        boundary[10:15] = [(.418, -.30), (.468, -.50), (.624, -.80),
                           (.43, -.744), (.26, -.732)]
    start = Vector((0, -.60))

    def form(p, offset=0):
        u, v = p
        # Tip droop, ridged central vein, curl and a variable waxy edge.
        delta = abs(u)
        lift = (.127*delta - .11*math.exp(-delta*13) + .103*math.sin(3.4*v)
                - .082*math.sin(7*u+v)*delta + .060*math.sin(8*v-u)*delta
                + .018*math.sin(24*v+6*u)*delta + .031*u*v - .016*math.cos(18*u)
                + .006 * noise.noise((u*19, v*19, x)))
        return (x+u+.027*math.sin(v*4+.73)*(.60+v), v, lift+offset)

    # Cubic outlines, sharper at the three tips. Triangulate from the cleft.
    edge = list(map(Vector, boundary + [(-u, v+.025*math.sin(9*u)) for u,v in boundary[-2:0:-1]]))
    rim = []
    for i, b in enumerate(edge):
        a, c, d = edge[i-1], edge[(i+1)%len(edge)], edge[(i+2)%len(edge)]
        for j in range(7):
            t = j/7
            m = (c-a)*(.04 if i in (0,6,28) else .46)
            n = (d-b)*(.04 if (i+1)%len(edge) in (0,6,28) else .46)
            rim.append(b*(1-3*t*t+2*t**3) + c*(3*t*t-2*t**3) + m*t*(1-t)**2 - n*t*t*(1-t))
    depth = 64
    points, faces, colours = [], [], []
    for i, tip in enumerate(rim):
        for j in range(depth+1):
            t = j/depth
            u, v = p = start.lerp(tip, t)
            points.append(form(p))
            broad = noise.noise((u*5, v*5, x))
            fine = noise.noise((u*29, v*29, x))
            edge_light = max(0, (t-.945)/.055)
            light = .8 + .54*broad + .46*fine + edge_light*.48 + .21*v
            rgb = (.275, .506, .027) if young else (.018, .092, .012)
            tint = (.105, .091, .012) if young else (.043, .056, .005)
            colours.append(tuple(a*light + b*(.46+.39*broad+.43*v+edge_light) for a,b in zip(rgb,tint))+(1,))
            if j:
                l = len(points)-1
                r = ((i+1)%len(rim))*(depth+1)+j
                faces.append((l-1,r-1,r,l))
    blade = surface('New growth' if young else 'Old growth', points, faces, leaf)
    attr = blade.data.color_attributes.new(name='Chlorophyll', type='FLOAT_COLOR', domain='POINT')
    attr.data.foreach_set('color', np.array(colours, 'f').ravel())

    def vein(a, b, radius):
        mid = a.lerp(b, .5) + Vector((.051*(b.y-a.y), .082*(a.x-b.x)))
        def point(t):
            jitter = math.sin(t*15)*math.sin(t*math.pi)*.009
            return a*(1-t)**2 + mid*(2*t*(1-t)) + b*t*t + Vector((jitter,-.5*jitter))
        path = [form(point(t), .003) for t in np.linspace(0, 1, 25)]
        thread('Vascular bundle', path, ivory, radius)
        return point
    spine = vein(start, Vector(boundary[0]), .017)
    for sign in (-1,1):
        for upper in (0,6):
            main = vein(start, Vector((sign*boundary[6][0],boundary[6][1])), .017) if upper else spine
            previous = None
            for j in range(1, 6):
                u,v = boundary[upper+j]
                branch = main(.89-j*.14)
                side = vein(branch, Vector((sign*u,v)), .0075)
                if previous:
                    for f in (.39, .73):
                        joint = previous(f).lerp(side(f),.56) + Vector((sign*.015, .026))
                        vein(previous(f), joint, .0036)
                        vein(side(f-.11), joint, .0034)
                        vein(joint, previous(f+.24), .0024)
                previous = side
        vein(start, Vector((sign*.51, -.704)), .010)


def ladybird():
    red = material('Vermilion', (.79, .022, .003), .25)
    ink = material('Black lacquer', (.005, .006, .008), .32)
    cream = material('Ivory', (.97, .91, .75))
    def dome(name, centre, radii, mat):
        u,v,h = centre
        bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=24, location=(2+u,v,h))
        obj = bpy.context.object
        obj.name = name
        obj.scale = radii
        obj.data.materials.append(mat)
        bpy.ops.object.shade_smooth()
    def wing(u,v):
        return .045+.44*math.sqrt(max(.001, 1-(u/.597)**2-((v+.163)/.669)**2))
    dome('Thorax', (0, .406, .07), (.44, .285, .248), ink)
    dome('Head', (0,.624,.04), (.263,.183,.159), ink)
    dome('Wing covers', (0,-.163,.045), (.597,.669,.44), red)
    thread('Seam', [(2,v,wing(0,v)) for v in np.linspace(.50,-.83,56)], ink, .015, .74)
    for side in (-1,1):
        for v, reach, lift in [(.27, .727, .27), (-.01, .82,.018), (-.29, .737, -.295)]:
            leg = [(2+side*a, v+b, -.065) for a,b in
                   [(.36,0), (reach*.97,.056), (reach*.91,lift), (reach,lift+.015)]]
            thread('Jointed leg', leg, ink, .046, .41)
        thread('Antenna', [(2+side*a,b,.02) for a,b in [(.116,.71),(.235,.803),(.37,.86)]], ink,.022,.65)
        dome('Pronotum spot', (side*.31,.481,.202), (.094,.105,.069), cream)
        dome('Head spot', (side*.11,.691,.165), (.048,.038,.041), cream)
    for x,y,r in [(0,.306,.092)]+[(s*u,v,r) for s in (-1,1) for u,v,r in
                                    [(.365,.16,.095),(.243,-.174,.126),(.318,-.474,.089)]]:
        points, faces = [], []
        for j in range(9):
            for i in range(24):
                a = math.tau*i/24
                u,v = x+math.cos(a)*r*j/8,y+math.sin(a)*r*j/8
                points.append((2+u,v,wing(u,v)+.003))
                if j:
                    p,q = j*24+i,j*24+(i+1)%24
                    faces.append((p-24,p,q,q-24))
        surface('Seven-spot', points, faces, ink)


def key(position, energy, size):
    bpy.ops.object.light_add(type='AREA', location=position)
    obj = bpy.context.object
    obj.rotation_euler = (-obj.location).to_track_quat('-Z','Y').to_euler()
    obj.data.energy = energy
    obj.data.shape = 'DISK'
    obj.data.size = size


def export(pixels):
    # Downsample premultiplied linear colour before the transparent sRGB export.
    a = pixels.reshape(CELL,SAMPLES,CELL*3,SAMPLES,4).mean(axis=(1,3))[::-1]
    rgb = np.maximum(0, a[:,:,:3] / np.maximum(a[:,:,3:], 1.e-6))
    a[:,:,:3] = np.where(rgb < .0031308, rgb*12.92, 1.055*rgb**(1/2.4)-.055)
    rows = np.rint(np.clip(a,0,1)*255).astype('u1')
    for cell in np.split(rows, 3, axis=1):
        assert not (cell[:3,:,3].any() or cell[-3:,:,3].any() or
                    cell[:,:3,3].any() or cell[:,-3:,3].any())
    def block(tag, data):
        return struct.pack('>I',len(data))+tag+data+struct.pack('>I',zlib.crc32(tag+data))
    data = zlib.compress(b''.join(b'\0'+line.tobytes() for line in rows), 9)
    return (b'\x89PNG\r\n\x1a\n'+block(b'IHDR',struct.pack('>IIBBBBB',3*CELL,CELL,8,6,0,0,0))
            +block(b'sRGB',b'\0')+block(b'IDAT',data)+block(b'IEND',b''))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--project',type=Path)
    parser.add_argument('--check',action='store_true')
    args = parser.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [])
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 8
    scene.cycles.use_denoising = False
    scene.cycles.max_bounces = 1
    scene.render.film_transparent = True
    scene.render.resolution_x = CELL*3*SAMPLES
    scene.render.resolution_y = CELL*SAMPLES
    scene.render.resolution_percentage = 100
    bpy.ops.object.camera_add(location=(0,0,9))
    scene.camera = bpy.context.object
    scene.camera.data.type = 'ORTHO'
    scene.camera.data.ortho_scale = 6
    ivy(-2, False)
    ivy(0, True)
    ladybird()
    key((-3,3,5), 325, 3)
    key((2,-4,3), 176, 4)
    key((2,4,1.4), 189, 2)
    if args.project:
        assert not args.project.exists()
        bpy.ops.wm.save_as_mainfile(filepath=str(args.project.resolve()),compress=True)
    # Keep the temporary EXR out of the app and independent of render metadata.
    scene.render.image_settings.file_format = 'OPEN_EXR'
    scene.render.image_settings.color_mode = 'RGBA'
    scene.render.filepath = str(Path(bpy.app.tempdir)/'canopy.exr')
    bpy.ops.render.render(write_still=True)
    image = bpy.data.images.load(scene.render.filepath)
    raw = np.empty(len(image.pixels),dtype='f')
    image.pixels.foreach_get(raw)
    data = export(raw)
    if args.check:
        assert ATLAS.read_bytes() == data, ATLAS
    else:
        ATLAS.write_bytes(data)


if __name__ == '__main__':
    main()
