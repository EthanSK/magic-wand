"""Editable Blender scene for the Sun and ocean world in the cosmic spell.

From SpellArt run blender -b --factory-startup -t 2 --python-exit-code 1 -P Source/bodies.py
Add -- --check for a read-only comparison or -- --project bodies.blend --preview pair.png
to inspect a packed project and render. Make permanent edits here as for the observatory.
The PNGs store only surface colour. The shader owns illumination, rotation and atmosphere.
"""
import argparse
from pathlib import Path
import struct
import sys
import time
import zlib

import bpy
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
WIDTH, HEIGHT = 1024, 512
# A shuffled lattice in object space. All octaves use the same continuous field
# around the seam and across both poles, even for the streaks stretched by wind.
LUT = np.random.default_rng(14263).standard_normal(65536, dtype=np.float32)


def ramp(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    return a + (b - a) * t


def noise(p, scale):
    q = p * scale
    base = np.floor(q)
    i, j, k = base.astype(np.int32)
    code = i + j * 733 + k * 13007
    t = q - base
    u, v, w = t*t*(3 - 2*t)

    def row(key):
        return mix(LUT[key & 65535], LUT[(key+1) & 65535], u)

    return mix(mix(row(code), row(code+733), v),
               mix(row(code+13007), row(code+13740), v), w)


def turbulence(p, scale, octaves, falloff=0.54):
    return sum(noise(p, scale * 2.09**i) * falloff**i for i in range(octaves))


def curl(p, scale, amount):
    # Two perpendicular shears stretch the cells into long, folding filaments.
    x, y, z = p
    a = noise(p, scale) * amount
    b = noise(p + 13, scale) * amount
    return np.array([x - a*y + b*z, y + a*x, z - b*x])


def palette(t, colours):
    return np.stack([np.interp(t, list(colours), c) for c in zip(*colours.values())], -1)


def photosphere(p):
    flux = curl(curl(curl(p, 4, .108), 11, .043), 30, .016)
    cells = turbulence(p, 91, 2)
    ribbons = turbulence(flux, 22, 3)
    field = turbulence(flux, 5, 3)
    active = ramp(field, .22, 1.45)
    # Feather the edges of the light bridges with dark lanes of cooler plasma.
    lace = np.exp(-np.abs(ribbons) * 4.6)
    radiance = (.50 + cells * .101 + field*.059 + .14 * active
                + .058 * noise(p, 38) + .069 * ribbons + (.12 + .23*active)*lace)
    # Bipolar groups. Irregular, fused penumbrae surround cooler individual cores.
    for lon, lat, width in [(.37, .26, .10), (-1.57, -.29, .13),
                            (-2.51, .45, .072), (2.13, -.48, .085)]:
        for off, radius in [(-.35, .65), (.67, .42), (1.23, .20), (-1.01, .16)]:
            u, v = lon+width*off, lat+width*off*.31
            centre = np.array([np.cos(u)*np.cos(v), np.sin(u)*np.cos(v), np.sin(v)],
                              dtype=np.float32)
            d = np.linalg.norm(p - centre[:, None, None], axis=0) / (width * radius)
            d = d + .14*cells + .20*ribbons
            radiance += (.132 + .21*lace) * np.exp(-d*d*.27)
            radiance -= .34 * ramp(d, 1.2, .68) + .46 * ramp(d, .56, .26)
    # The red channel is a monotone brightness map. Keep headroom for hot patches.
    return palette(radiance, {
        -.1: (19, 3, 3), .16: (105, 22, 5), .4: (166, 53, 6),
        .60: (210, 93, 11), .78: (236, 137, 19), .98: (252, 199, 69),
        1.27: (255, 250, 208)
    })


def ocean_world(p):
    x, y, z = p
    terrain = curl(curl(p, 4, .07), 15, .016)
    height = turbulence(terrain + 2, 2.36, 7, .565) - .32
    ridge = np.abs(turbulence(terrain, 12, 5))
    crags = np.exp(-ridge*3) * ramp(height, .0, .72)
    sea = palette(height + .06 * noise(p, 22), {
        -1.55: (5, 17, 36), -.42: (7, 34, 63), -.15: (10, 56, 84),
        -.05: (16, 91, 104), .03: (68, 160, 152)
    })
    wet = noise(p, 3.8) * .31 + np.abs(z)
    sandstone = palette(wet, {
        -.58: (24, 45, 34), .05: (48, 67, 38), .30: (118, 97, 59),
        .48: (179, 128, 81), .67: (162, 126, 88), .9: (69, 75, 61)
    })
    stone = sandstone + (noise(p, 95)*11 + ridge*15 + crags*34)[..., None]
    land = mix(sea, stone, ramp(height, -.014, .015)[..., None])
    ice = ramp(np.abs(z)+.049 * turbulence(p, 9, 4) + .11 * crags, .90, 1.01)
    land = mix(land, 222, ice[..., None])
    # Zonal jet streams shear around local pressure centres. Their wisps share
    # the underlying weather pattern without following the continental coastline.
    wind = np.sin(10*z + noise(p, 3)) * .105
    air = np.array([x*np.cos(wind)-y*np.sin(wind), x*np.sin(wind)+y*np.cos(wind), z])
    for lon, lat, radius in [(-1.17, .35, .23), (1.6, -.54, .34), (-2.6, -.39, .26),
                             (.19, .61, .27), (-.5, -.24, .18)]:
        axis = np.array([np.cos(lon)*np.cos(lat), np.sin(lon)*np.cos(lat),
                         np.sin(lat)], dtype=np.float32)[:, None, None]
        dot = (axis * p).sum(0)
        angle = 4.6 * np.sign(lat) * np.exp(2*(dot-1)/(radius*radius))
        air = (air*np.cos(angle) + np.cross(axis, air, axis=0)*np.sin(angle)
               + axis * dot * (1-np.cos(angle)))
    air = curl(curl(air, 7, .089), 20, .023)
    density = (turbulence(air + 7, 6, 5, .75)
               + .39*turbulence(p, 21, 3, .8) + .20*noise(p, 110))
    cirrus = ramp(density, -.6, 1.3)*.31 + ramp(density, .49, 2.14)*.66
    return mix(land, np.array([240, 246, 255]), cirrus[..., None])


def surface(painter):
    # Centre sampling keeps the seam one texel apart, matching repeat filtering.
    latitude = ((.5-(np.arange(HEIGHT)+.5)/HEIGHT) * np.pi).astype('f')[:, None]
    longitude = (((np.arange(WIDTH)+.5)/WIDTH-.5) * 2*np.pi).astype('f')
    p = np.stack([np.cos(latitude)*np.cos(longitude), np.cos(latitude)*np.sin(longitude),
                  np.broadcast_to(np.sin(latitude), (HEIGHT, WIDTH))])
    pixels = np.rint(np.clip(painter(p), 0, 255)).astype('u1')
    h = pixels.astype('f')
    seam = np.abs(h[:, -1] - h[:, 0]).mean()
    adjacent = np.abs(np.diff(h, axis=1)).mean()
    poles = np.abs(np.diff(h[[0, -1]], axis=1)).max()
    print(painter.__name__, 'seam/adjacent, peak polar step', seam, adjacent, poles)
    assert seam < adjacent * 1.6 and poles <= 10
    return pixels


def png(pixels):
    # Explicit RGB, sRGB, lossless, no scene, machine or timestamp metadata.
    def block(name, data):
        return struct.pack('>I', len(data)) + name + data + struct.pack('>I', zlib.crc32(name+data))

    scan = np.diff(pixels, axis=1, prepend=np.zeros_like(pixels[:, :1]))
    rows = b''.join(b'\1' + row.tobytes() for row in scan)
    return (b'\x89PNG\r\n\x1a\n'
            + block(b'IHDR', struct.pack('>IIBBBBB', WIDTH, HEIGHT, 8, 2, 0, 0, 0))
            + block(b'sRGB', b'\0') + block(b'IDAT', zlib.compress(rows, 7)) + block(b'IEND', b''))


def body(name, painter, x, check):
    start = time.monotonic()
    path = ROOT / (name + '.png')
    data = png(surface(painter))
    if check:
        assert data == path.read_bytes(), path
    else:
        path.write_bytes(data)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=128, ring_count=64, location=(x, 0, 0))
    globe = bpy.context.object
    globe.name = name
    bpy.ops.object.shade_smooth()
    mat = bpy.data.materials.new(name)
    globe.data.materials.append(mat)
    tree = mat.node_tree
    image = tree.nodes.new('ShaderNodeTexImage')
    image.location = (-520, 230)
    image.image = bpy.data.images.load(str(path))
    image.image.pack()
    shader = tree.nodes['Principled BSDF']
    if painter == photosphere:
        shader.inputs['Base Color'].default_value = (0, 0, 0, 1)
        shader.inputs['Specular IOR Level'].default_value = 0
        shader.inputs['Emission Strength'].default_value = 1.7
        colour = 'Emission Color'
    else:
        shader.inputs['Roughness'].default_value = .44
        colour = 'Base Color'
    tree.links.new(image.outputs['Color'], shader.inputs[colour])
    print(name, 'bytes', len(data), 'seconds', round(time.monotonic()-start, 2))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--check', action='store_true')
    parser.add_argument('--project', type=Path)
    parser.add_argument('--preview', type=Path)
    args = parser.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [])
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    body('Sun', photosphere, -1.12, args.check)
    body('World', ocean_world, 1.12, args.check)
    bpy.ops.object.camera_add(location=(0, -8, 0), rotation=(np.pi/2, 0, 0))
    scene.camera = bpy.context.object
    scene.camera.data.type = 'ORTHO'
    scene.camera.data.ortho_scale = 4.6
    bpy.ops.object.light_add(type='SUN', rotation=(.8, -.72, 0))
    bpy.context.object.data.energy = 4
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 4
    scene.cycles.max_bounces = 0
    scene.render.resolution_x, scene.render.resolution_y = 920, 460
    scene.render.resolution_percentage = 100
    scene.view_settings.view_transform = 'Standard'
    if args.project:
        assert not args.project.exists()
        bpy.ops.wm.save_as_mainfile(filepath=str(args.project.resolve()), compress=True)
    if args.preview:
        scene.render.filepath = str(args.preview.resolve())
        bpy.ops.render.render(write_still=True)


if __name__ == '__main__':
    main()
