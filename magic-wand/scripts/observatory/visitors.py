"""Two original Easter eggs for the observatory. Native Blender coordinates.

The waving stargazer looks up through an open cockpit. The little touring
caravan takes a whole portal with it, like a spare wheel. — GPT-6.3 Astra
"""

from math import cos, sin, tau

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector


def _paint(name, rgb, metallic=.2, roughness=.32):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*rgb, 1)
    mat.metallic = metallic
    mat.roughness = roughness
    return mat


def _part(bm, mat, name, pos, angles=(0, 0, 0)):
    bm.transform(Matrix.Translation(pos) @ Euler(angles).to_matrix().to_4x4())
    data = bpy.data.meshes.new(name)
    bm.to_mesh(data)
    bm.free()
    data.update()
    data.materials.append(mat)
    obj = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def _box(mat, name, pos, size, bevel=0, angles=(0, 0, 0), steps=2):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1, matrix=Matrix.Diagonal((*size, 1)))
    if bevel:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=steps,
                        affect='EDGES', profile=.5)
    return _part(bm, mat, name, pos, angles)


def _oval(mat, name, pos, radii, n=12, angles=(0, 0, 0)):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=n, v_segments=n//2, radius=1,
                             matrix=Matrix.Diagonal((*radii, 1)))
    for face in bm.faces:
        face.smooth = True
    return _part(bm, mat, name, pos, angles)


def _rim(mat, name, pos, profile, n=48, angles=(0, 0, 0)):
    """Sweep a closed (radius, height) section, outside going up. — GPT-6.3 Astra"""
    bm = bmesh.new()
    circles = [[bm.verts.new((r*cos(tau*i/n), r*sin(tau*i/n), z))
                for i in range(n)] for r, z in profile]
    for low, high in zip(circles, circles[1:] + circles[:1]):
        for i in range(n):
            f = bm.faces.new([low[i-1], low[i], high[i], high[i-1]])
            f.smooth = True
    # Keep flat faces crisp between the round bands.
    bm.normal_update()
    for edge in bm.edges:
        edge.smooth = edge.calc_face_angle() < .72
    return _part(bm, mat, name, pos, angles)


def _pipe(mat, name, a, b, radius, n=8):
    delta = Vector(b) - Vector(a)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=n,
                          radius1=radius, radius2=radius, depth=delta.length)
    for f in bm.faces:
        f.smooth = len(f.verts) == 4
    return _part(bm, mat, name, (Vector(a)+Vector(b))/2,
                 delta.to_track_quat('Z', 'Y').to_euler())


def saucer():
    enamel = _paint('Midnight enamel', (.022, .06, .142), .54)
    silver = _paint('Blued silver', (.386, .576, .706), .75)
    gold = _paint('Gilt', (.98, .54, .115), .76, .23)
    teal = _paint('glow Aurora', (.052, .97, .758))
    orange = _paint('glow Saffron', (1, .397, .059))
    onyx = _paint('Polished obsidian', (.004, .011, .036), .23, .12)
    pearl = _paint('glow Pearl', (.89, 1., .95))
    skin = _paint('Seafoam', (.036, .793, .624), .06)
    origin = (0, 0, 0)
    _oval(enamel, 'Keel', origin, (1.94, 1.94, .485), 32)
    _rim(silver, 'Outer shell', origin, [
        (1.87, -.21), (2.02, -.15), (2.05, -.07), (2.05, .06),
        (2.01, .11), (1.61, .286), (1.07, .433), (.87, .53), (.8, .5), (.8, -.28)])
    _rim(onyx, 'Equatorial recess', origin, [
        (2.063, -.11), (2.063, .064), (2.02, .07), (2.02, -.11)])
    for z in (-.123, .072):
        _rim(gold, 'Pinstripe', (0, 0, z), [(2.074, -.017), (2.074, .017),
                                            (2.028, .017), (2.028, -.017)])
    _rim(enamel, 'Cockpit', origin, [(.99, .32), (.958, .56), (.895, .631),
                                    (.745, .619), (.711, .49), (.715, .32)])
    _rim(gold, 'Cowl', origin, [(.951, .568), (.937, .625), (.89, .64),
                                (.809, .636), (.799, .592)])
    _rim(teal, 'Underbelly thruster', origin, [(.87, -.465), (.895, -.4),
                                               (.58, -.416), (.593, -.489)])
    for i in range(24):
        a = tau*i/24
        c, s = cos(a), sin(a)
        lamp = orange if i % 3 == 0 else teal
        _box(lamp, 'Running lights', (2.058*c, 2.058*s, -.021),
             (.036, .284, .072), .015, (0, 0, a), 1)
        _box(enamel, 'Panel line', (1.506*c, 1.506*s, .294),
             (.998, .027, .041), 0, (0, .304, a))
        if i % 2 == 0:
            k = a + tau/48
            x, y = 1.418*cos(k), 1.418*sin(k)
            _oval(gold, 'Inset bezel', (x, y, .332), (.166, .132, .061), 10, (0, .31, k))
            _oval(onyx, 'Inset', (x, y, .354), (.125, .095, .054), 10, (0, .31, k))
            _oval(lamp, 'Skylight', (x, y, .379), (.096, .061, .045), 8, (0, .31, k))

    # Tilt the face towards someone looking down from the portal.
    _oval(orange, 'Scarf', (0, 0, .685), (.436, .375, .189), 16)
    first = len(bpy.context.scene.objects)
    _oval(skin, 'Pilot', (0, 0, 0), (.612, .434, .458), 26)
    for side in (-1, 1):
        _oval(onyx, 'Eye', (side*.243, -.366, -.01),
              (.146, .09, .19), 16, (0, side*.214, side*.29))
        _oval(pearl, 'Starlight', (side*.25-.029, -.449, .064), (.043, .025, .049), 10)
        _oval(teal, 'Freckle', (side*.392, -.308, -.144), (.06, .04, .027), 10)
        _pipe(skin, 'Feeler', (side*.25, .02, .391), (side*.4, .02, .712), .032)
        _oval(teal, 'Beacon', (side*.411, .02, .717), (.087, .087, .1))
        _pipe(onyx, 'Grin', (0, -.403, -.189), (side*.083, -.408, -.147), .02)
        _oval(teal, 'Fluke', (side*.565, 0, .023), (.187, .105, .093), 12, (0, -side*.4, 0))
    for obj in list(bpy.context.scene.objects)[first:]:
        obj.data.transform(Matrix.Translation((0, 0, 1.13)) @
                           Euler((-.38, 0, .325)).to_matrix().to_4x4())
    _pipe(skin, 'Arm', (.43, -.144, .491), (.948, -.043, .926), .073)
    _oval(skin, 'Wave', (.966, -.04, .981), (.129, .093, .118))
    for i in (-1, 0, 1):
        tip = (1.04+i*.147, -.065, 1.24-.035*i*i)
        _pipe(skin, 'Finger', (.966+.059*i, -.04, 1.023), tip, .039)
        _oval(teal, 'Finger tip', tip, (.061, .06, .061), 8)


def pod():
    cream = _paint('Porcelain', (1., .867, .584))
    teal = _paint('Lagoon', (.013, .415, .495), .45)
    red = _paint('Vermilion', (.947, .088, .033), .33)
    chrome = _paint('Chrome', (.666, .792, .827), .87)
    glass = _paint('Cobalt windows', (.016, .066, .147), .55, .1)
    trim = _paint('Rubber', (.012, .017, .027))
    lime = _paint('glow Chartreuse', (.407, 1., .027))
    light = _paint('glow Headlamp', (1., .78, .266))
    _box(cream, 'Cab', (0, 0, .158), (3.36, 1.738, 1.574), .424, steps=6)
    _box(teal, 'Chassis', (0, 0, -.292), (3.386, 1.764, .891), .289, steps=5)
    _box(red, 'Roof', (-.016, 0, .885), (2.76, 1.242, .212), .104, steps=4)
    _box(chrome, 'Bumper', (.031, 0, -.498), (3.511, 1.79, .147), .072)
    _box(trim, 'Windscreen seal', (1.587, 0, .426), (.229, 1.34, .586), .113)
    _box(glass, 'Windscreen', (1.641, 0, .422), (.154, 1.257, .528), .076)
    _pipe(chrome, 'Divider', (1.72, 0, .162), (1.72, 0, .686), .024)
    for z in (-.17, -.262, -.354):
        _box(trim, 'Intake', (1.692, 0, z), (.064, .57, .055), .024)
    for s in (-1, 1):
        for x in (-.912, -.019, .913):
            _box(trim, 'Seal', (x, s*.837, .441), (.765, .148, .563), .073, steps=3)
            _box(glass, 'Passenger', (x, s*.887, .443), (.698, .092, .487), .045)
            _box(chrome, 'Frame', (x, s*.936, .532), (.682, .022, .022))
        _box(red, 'Belt', (0, s*.864, .076), (2.816, .069, .096), .032)
        _oval(chrome, 'Headlight', (1.657, s*.526, -.207), (.12, .163, .163), 16)
        _oval(light, 'Lamp', (1.72, s*.526, -.207), (.088, .123, .123), 16)
        _box(red, 'Swept fin', (-1.422, s*1.071, .213), (.516, .107, 1.219),
             .05, (0, -.5, 0))
        _oval(lime, 'Tip', (-1.69, s*1.071, .749), (.14, .077, .08))
        _oval(red, 'Jet', (-.126, s*1.021, -.458), (1.64, .383, .399), 24)
        for x in (-1.065, .932):
            _pipe(chrome, 'Cowling', (x-.088, s*1.021, -.458),
                  (x+.088, s*1.021, -.458), .393, 24)
            _pipe(lime, 'Vectoring ring', (x-.04, s*1.021, -.458),
                  (x+.04, s*1.021, -.458), .401, 24)
        _oval(glass, 'Collector', (1.211, s*1.021, -.458), (.389, .326, .329), 18)
        _oval(lime, 'Reactor', (-1.408, s*1.021, -.458), (.55, .305, .308), 20)

    # The drive rises clear of the roof, with a visible gap inside it.
    for radius, width, mat in ((1.264, .135, teal), (1.193, .107, lime),
                               (1.354, .049, chrome), (1.022, .034, lime)):
        profile = [(radius+width*cos(tau*i/8), width*sin(tau*i/8)) for i in range(8)]
        _rim(mat, 'Portal drive', (-1.828, 0, .307), profile, 48, (0, tau/4, 0))
    for i in range(10):
        a = tau*i/10
        _box(cream, 'Coil', (-1.828, 1.267*cos(a), .307+1.267*sin(a)),
             (.356, .356, .208), .037, (a, 0, 0))
        _box(lime, 'Charge', (-1.828, 1.448*cos(a), .307+1.448*sin(a)),
             (.261, .025, .093), 0, (a, 0, 0))
