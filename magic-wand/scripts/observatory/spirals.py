"""Blender 5.3 authoring scene for the two live, breakable galaxies.

From magic-wand: blender -b --factory-startup --python-exit-code 1
-P scripts/observatory/spirals.py [-- --check | --studio new-directory]
The Python scene is the editable source. --studio also saves a packed inspection
copy of the rig and renders its motion in Cycles without touching any open file.
"""
import argparse
import math
from pathlib import Path
import struct
import sys
import zlib

import bpy
import numpy as np

TARGET = Path(__file__).resolve().parents[2] / 'hardware' / 'xiao-wand-dashboard'
DIM = 1024
COUNT = 65536
TAU = 2 * math.pi


def unit(a):
    return np.clip(a, 0., 1.)


def gate(a, lo, hi):
    t = unit((a - lo) / (hi - lo))
    return t * t * (3. - 2. * t)


def bell(a):
    return np.exp(-a * a)


def axis():
    return ((np.arange(DIM, dtype='f') + .5) * (2 / DIM) - 1.)


def folds(random, x, y, frequency, octaves):
    """Correlated structure from the size of an arm down to H II filaments."""
    total = 0.
    for i in range(octaves):
        u, v = x * frequency, y * frequency
        a, b = np.floor(u).astype('i'), np.floor(v).astype('i')
        f = gate(u - a, 0., 1.).astype('f')
        g = gate(v - b, 0., 1.).astype('f')
        n = random.standard_normal((512, 512), dtype='f')
        low = n[b % 512, a % 512] * (1 - f) + n[b % 512, (a + 1) % 512] * f
        high = n[(b + 1) % 512, a % 512] * (1 - f) + n[(b + 1) % 512, (a + 1) % 512] * f
        total += .68 ** i * ((1 - g) * low + g * high)
        x, y = x * 1.62 - y * 1.19, x * 1.19 + y * 1.62
    return total


def spiral_angle(r, barred):
    if barred:
        d = np.maximum(0., r - .286)
        return -.23 - 2.92 * np.log1p(4.6 * d ** 1.18)
    return .28 + 2.68 * np.log1p(11.4 * r)


def ionise(random, weight):
    """Grow pink emission nebulae around individual young associations."""
    image = np.zeros_like(weight)
    probability = weight.ravel().astype('d')
    sites = random.choice(weight.size, 176, p=probability / probability.sum())
    for site in sites:
        row, col = divmod(int(site), DIM)
        scale = 1.4 + 7.7 * random.random() ** 3
        for k in range(9):
            x, y = np.rint(random.normal([col, row], scale * .75)).astype('i')
            sigma = scale * 2.2 if k == 0 else scale * (.16 + random.random() * .63)
            spread = int(3 * sigma + 1)
            rect = np.s_[max(0, y-spread):y+spread+1, max(0, x-spread):x+spread+1]
            yy, xx = np.ogrid[rect]
            intensity = .26 if k == 0 else random.uniform(.28, 1.13)
            image[rect] += intensity * np.exp(-((xx-x)**2 + (yy-y)**2) / sigma**2)
    return image


def galaxy(random, barred):
    """Face-on bake for the diffuse component, co-registered with the stars."""
    x, y = np.meshgrid(axis(), axis())
    r = np.hypot(x, y)
    a = np.arctan2(y, x)
    angle = spiral_angle(r, barred)
    # Wind the small filaments into their own spiral coordinate system.
    # Fractal displacement splits them into braids across both sides of a lane.
    u, v = r * np.cos(a - angle), r * np.sin(a - angle)
    warp = folds(random, x, y, 4., 6)
    plume = folds(random, u * .59, v, 17., 5)
    granules = folds(random, x, y, 57., 4)
    silk = folds(random, u, v, 24., 4)
    phase = a - angle + .095 * warp + .048 * plume + .018 * granules
    phase += .126 * np.sin(a + 10. * r) + .13 * np.sin(a * 3. - r * 3.)
    inside = gate(r, .21, .31) if barred else gate(r, .053, .143)
    envelope = (1. - gate(r + .02 * warp, .66, .96)) * (1. - gate(r, .9, 1.))
    edge = envelope * inside
    fork = .4 + .68 * np.sin(6.3 * r) + .068 * silk
    stream = bell(np.sin(phase) / .36)
    spur = bell(np.sin(phase + fork) / .147)
    old = .22 + .78 * bell(np.sin(phase) / .635)
    ob = (.94 * stream + .56 * spur + .26 * bell(np.sin(phase - .79) / .15)) * edge
    ob *= unit(.76 + .24 * warp - .18 * silk + .16 * granules)
    clumps = ob * np.exp(np.minimum(2.7, .63 * plume + .47 * granules + .19 * warp))
    blue = (.61 * ob + .46 * clumps) * (1 - .4 * r)
    # The negative spaces are dark, warm absorption lanes with thin tendrils.
    bank = phase - .37 - .095 * silk
    dark = .93 * bell(np.sin(bank) / .138) + .65 * bell(np.sin(bank - .25) / .068)
    dark += .57 * bell(np.sin(phase + fork - .181) / .078)
    dark *= .78 * unit(.89 + .19 * plume + .17 * granules)
    clouds = dark * inside + .35 * unit(.68 * silk - .46 * granules - .45) * (.34 + .66 * stream)
    clouds *= gate(r, .035, .18) * (1 - gate(r, .59, .91))
    haze = np.exp(-r * 2.08) * envelope * (.39 + .61 * old) * (1. + .126 * plume)
    bulge = 1.26 * np.exp(-10. * r) + .8 * np.exp(-r * 24.)
    if barred:
        along = x * .974 - y * .225
        width = y * .974 + x * .225
        bulge += 1.18 * bell(width / .065) * np.exp(-(along / .334)**4)
        bulge += .45 * bell(r / .12)
    hydrogen = ionise(random, clumps * (.15 + r) * (1 - unit(dark)))
    young = (.36 + .73 * clumps) * hydrogen
    density = old * haze + bulge + blue * 1.67 + young
    disk = [1.52, 1., .43] if barred else [.72, .85, 1.21]
    knots = [.88, 1.15, 1.86] if barred else [.42, 1.08, 2.22]
    rose = [2.21, .478, .1] if barred else [2.74, .223, .48]

    def light(d, rgb):
        return d[..., None] * np.array(rgb, 'f')

    starlight = light(haze, disk) + light(blue, knots)
    starlight += light(bulge, [2.62, 1.65, .79]) + light(young, rose)
    starlight += light(bell(r / .036), [4., 4., 3.2])
    starlight *= np.exp(-light(clouds, [1.76, 2.38, 2.85]))
    starlight *= (.94 + .059 * granules)[..., None]
    coverage = 1 - np.exp(-1.97 * density - .97 * clouds)
    flux = 1 - np.exp(-starlight)
    alpha = np.maximum(coverage, flux.max(axis=-1))
    rgb = flux / np.maximum(alpha, .01)[..., None]
    rgba = np.dstack([rgb, alpha])
    rgba[alpha < .006] = 0
    return np.rint(unit(rgba) * 255).astype('u1'), (blue, bulge, young, clouds, density)


def texture_bytes(image):
    """Straight-alpha sRGB with row 0 at +Y. No colour or session metadata."""
    def block(tag, data):
        return struct.pack('>I', len(data)) + tag + data + struct.pack('>I', zlib.crc32(tag + data))
    header = struct.pack('>2I5B', DIM, DIM, 8, 6, 0, 0, 0)
    rows = image[::-1].reshape(DIM, -1)
    scan = np.empty((DIM, 1 + rows.shape[1]), 'u1')
    scan[:, 0] = 2
    scan[0, 1:] = rows[0]
    scan[1:, 1:] = rows[1:] - rows[:-1]
    return (b'\x89PNG\r\n\x1a\n' + block(b'IHDR', header)
            + block(b'IDAT', zlib.compress(scan.tobytes(), 9)) + block(b'IEND', b''))


def stellar_mesh(parent, random, fields, barred):
    """Separate young knots, old bulge, orbital warp and a thick diffuse halo."""
    blue, bulge, young, dust, density = fields
    distribution = (.21 * density + .8 * blue + 1.25 * bulge + .55 * young) * np.exp(-dust)
    p = np.float64(distribution.ravel())
    site = random.choice(p.size, COUNT, p=p / p.sum())
    row, col = np.divmod(site, DIM)
    x = axis()[col] + random.normal(0., .0035, COUNT)
    y = axis()[row] + random.normal(0., .0035, COUNT)
    r = np.hypot(x, y)
    a = np.arctan2(y, x)
    old = random.random(COUNT) < bulge[row, col] / np.maximum(.001, density[row, col])
    halo = random.random(COUNT) < .068
    thick = np.where(old, .069, .012 + .011 * r)
    z = random.normal(size=COUNT) * np.where(halo, .085, thick)
    z += .049 * np.sin(1.7 * r - a) * r**2
    stars = np.stack((x, y, z), axis=-1).astype('f')
    warm = old | (random.random(COUNT) < (.42 if barred else .13))
    crimson = young[row, col] > random.random(COUNT) * 1.6
    ice = np.array([.46, .74, 1.])
    amber = np.array([1., .74, .44])
    rose = np.array([1., .31, .56])
    rgb = np.where(crimson[:, None], rose, np.where(warm[:, None], amber, ice))
    rgb += (1 - rgb) * random.random((COUNT, 1))**2
    lum = random.random(COUNT)**10
    size = .28 + .32 * random.random(COUNT) + 1.41 * lum**3
    power = (.037 + .91 * lum) * (1 - gate(r, .56, .963))
    power *= np.where(old, .56, 1.) * np.exp(-.55 * dust[row, col])
    # Preserve the brightest giants at low LOD without making the first
    # few thousand particles as luminous as the entire stellar population.
    priority = random.random(COUNT) * np.where(power > .85, .115, 1.)
    order = priority.argsort()
    # Coherent release patches, radial slices in the unwound disc.
    sector = ((a - spiral_angle(r, barred)) % TAU * 16 / TAU).astype('i')
    group = sector + np.clip((r * 16).astype('i'), 0, 15) * 16

    mesh = bpy.data.meshes.new(parent.name + ' population')
    mesh.vertices.add(COUNT)
    mesh.vertices.foreach_set('co', stars[order].ravel())
    for key, values in [('size', size), ('luminosity', power), ('patch', group)]:
        attr = mesh.attributes.new(key, 'FLOAT', 'POINT')
        attr.data.foreach_set('value', values[order].astype('f'))
    rgba = np.column_stack((rgb, np.ones(COUNT)))
    tint = mesh.attributes.new('tint', 'FLOAT_COLOR', 'POINT')
    tint.data.foreach_set('color', rgba[order].astype('f').ravel())
    mesh.update()
    obj = bpy.data.objects.new(parent.name + ' stars', mesh)
    bpy.context.collection.objects.link(obj)
    obj.parent = parent
    return obj


def pack_stars(obj):
    """Export Blender attributes in LOD order before point instancing."""
    mesh = obj.data
    points = np.empty((COUNT, 3), 'f')
    mesh.vertices.foreach_get('co', points.ravel())
    rgba = np.empty((COUNT, 4), 'f')
    mesh.attributes['tint'].data.foreach_get('color', rgba.ravel())
    if np.abs(points).max() > 1.08 or not np.isfinite(points).all():
        raise ValueError('Galaxy is outside the export volume')
    # Little-endian signed XYZ (one disc radius = 30000), RGB8, diameter,
    # luminosity, then release patch. Exactly twelve bytes per star.
    data = np.empty((COUNT, 12), 'u1')
    data[:, :6] = np.rint(points * 30000).astype('<i2').view('u1')
    data[:, 6:9] = np.rint(unit(rgba[:, :3]) * 255)
    scalar = np.empty(COUNT, 'f')
    for offset, name, scale in [(9, 'size', 100), (10, 'luminosity', 255), (11, 'patch', 1)]:
        mesh.attributes[name].data.foreach_get('value', scalar)
        data[:, offset] = np.rint(scalar * scale)
    return data.tobytes()


def emitter(name):
    material = bpy.data.materials.new(name)
    nodes = material.node_tree.nodes
    nodes.clear()
    emit = nodes.new('ShaderNodeEmission')
    end = nodes.new('ShaderNodeOutputMaterial')
    emit.location = (0, 0)
    end.location = (480, 0)
    return material, nodes, material.node_tree.links.new, emit, end


def inspect_rig(parent, stars, barred):
    # Ethan wants the galaxies themselves to spin. The disc and all its
    # luminous tracers share a local spin axis before the viewing tilt.
    panel = bpy.data.objects.new(parent.name + ' inclination', None)
    bpy.context.collection.objects.link(panel)
    parent.parent = panel
    panel.location.x = 1.03 if barred else -1.03
    panel.rotation_euler.x = 1.03 if barred else .46
    panel.rotation_euler.z = .47 if barred else -.38
    spin = parent.driver_add('rotation_euler', 2).driver
    spin.expression = '-1.16 - frame * .017' if barred else '.22 + frame * .019'

    material, nodes, wire, emit, end = emitter(parent.name + ' interstellar gas')
    image = bpy.data.images.load(str(TARGET / (parent.name + '.png')))
    image.pack()
    image.filepath_raw = '//' + parent.name + '.png'
    tex = nodes.new('ShaderNodeTexImage')
    tex.image = image
    tex.location = (-380, 0)
    wire(tex.outputs['Color'], emit.inputs['Color'])
    mix = nodes.new('ShaderNodeMixShader')
    mix.location = (260, 0)
    clear = nodes.new('ShaderNodeBsdfTransparent')
    clear.location = (0, -150)
    wire(tex.outputs['Alpha'], mix.inputs[0])
    wire(clear.outputs[0], mix.inputs[1])
    wire(emit.outputs[0], mix.inputs[2])
    wire(mix.outputs[0], end.inputs[0])
    bpy.ops.mesh.primitive_plane_add(size=2)
    plane = bpy.context.object
    plane.name = parent.name + ' gas'
    plane.data.materials.append(material)
    plane.parent = parent

    material, nodes, wire, emit, end = emitter(parent.name + ' giants')
    attributes = [('tint', 'Color', 'Color'), ('luminosity', 'Fac', 'Strength')]
    for i, (key, output, target) in enumerate(attributes):
        source = nodes.new('ShaderNodeAttribute')
        source.attribute_name = key
        source.location = (-320, 150 - 300 * i)
        wire(source.outputs[output], emit.inputs[target])
    # The points add light without punching dark holes through the core.
    combine = nodes.new('ShaderNodeAddShader')
    combine.location = (225, 0)
    clear = nodes.new('ShaderNodeBsdfTransparent')
    clear.location = (0, -150)
    wire(clear.outputs[0], combine.inputs[0])
    wire(emit.outputs[0], combine.inputs[1])
    wire(combine.outputs[0], end.inputs[0])
    stars.data.materials.append(material)
    tree = bpy.data.node_groups.new(parent.name + ' stars', 'GeometryNodeTree')
    tree.interface.new_socket(name='Geometry', in_out='INPUT', socket_type='NodeSocketGeometry')
    tree.interface.new_socket(name='Geometry', in_out='OUTPUT', socket_type='NodeSocketGeometry')
    mesh = tree.nodes.new('NodeGroupInput')
    mesh.location = (-400, 160)
    size = tree.nodes.new('GeometryNodeInputNamedAttribute')
    size.data_type = 'FLOAT'
    size.inputs['Name'].default_value = 'size'
    size.location = (-400, -80)
    scale = tree.nodes.new('ShaderNodeMath')
    scale.operation = 'MULTIPLY'
    scale.inputs[1].default_value = .0017
    scale.location = (-180, -80)
    points = tree.nodes.new('GeometryNodeMeshToPoints')
    apply = tree.nodes.new('GeometryNodeSetMaterial')
    apply.inputs['Material'].default_value = material
    apply.location = (210, 0)
    out = tree.nodes.new('NodeGroupOutput')
    out.location = (460, 0)
    tree.links.new(mesh.outputs[0], points.inputs['Mesh'])
    tree.links.new(size.outputs['Attribute'], scale.inputs[0])
    tree.links.new(scale.outputs[0], points.inputs['Radius'])
    tree.links.new(points.outputs[0], apply.inputs[0])
    tree.links.new(apply.outputs[0], out.inputs[0])
    stars.modifiers.new('Luminous tracers', 'NODES').node_group = tree


def render_studio(directory):
    """Save the packed spin rig with an orthographic camera at release scale."""
    directory = directory.resolve()
    directory.mkdir(parents=True, exist_ok=False)
    scene = bpy.context.scene
    scene.camera = bpy.data.objects.new('Portal', bpy.data.cameras.new('Portal'))
    scene.collection.objects.link(scene.camera)
    scene.camera.location.z = 6.
    scene.camera.data.type = 'ORTHO'
    scene.camera.data.ortho_scale = 4.08
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 640
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGB'
    scene.view_settings.view_transform = 'Standard'
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 8
    scene.cycles.use_denoising = False
    scene.world = bpy.data.worlds.new('Deep space')
    scene.world.node_tree.nodes['Background'].inputs[0].default_value = (.004, .008, .017, 1.)
    scene.render.fps = 30
    scene.frame_end = 240
    bpy.ops.wm.save_as_mainfile(filepath=str(directory / 'Galaxies.blend'), compress=True, copy=True)
    for frame in [1, 22, 48, 72]:
        scene.frame_set(frame)
        scene.render.filepath = str(directory / f'{frame:02}.png')
        bpy.ops.render.render(write_still=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--check', action='store_true')
    parser.add_argument('--studio', type=Path)
    args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])
    bpy.ops.wm.read_factory_settings(use_empty=True)
    outputs = {}
    chunks = [struct.pack('<2I', 1, COUNT)]
    for name, seed in [('spiral', 1771), ('whorl', 137)]:
        barred = name == 'whorl'
        rng = np.random.default_rng(seed)
        parent = bpy.data.objects.new(name, None)
        bpy.context.collection.objects.link(parent)
        image, fields = galaxy(rng, barred)
        png = texture_bytes(image)
        outputs[name + '.png'] = png
        stars = stellar_mesh(parent, rng, fields, barred)
        chunks.append(pack_stars(stars))
    outputs['spirals.bin'] = b''.join(chunks)
    for name, data in outputs.items():
        dest = TARGET / name
        if args.check:
            if dest.read_bytes() != data:
                raise ValueError('Please rebuild ' + name)
            print('Verified', name, len(data))
        else:
            dest.write_bytes(data)
            print('Exported', name, len(data))
    if args.studio:
        for name in ('spiral', 'whorl'):
            inspect_rig(bpy.data.objects[name], bpy.data.objects[name + ' stars'], name == 'whorl')
        render_studio(args.studio)


if __name__ == '__main__':
    main()
