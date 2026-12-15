"""Ethan's ISS encounter, an original miniature for the observatory.

The silhouettes of the twin solar blankets and pressurised modules are
exaggerated for the small portal. Coordinates are Blender Z-up.
"""
from math import cos, sin, tau

import bpy
from mathutils import Vector

PALETTE = {
    # Linear RGB, metallic, roughness
    'foil': ((.69, .68, .64), .17, .31),
    'ceramic': ((.58, .66, .78), .15, .47),
    'aluminium': ((.42, .49, .60), .68, .29),
    'carbon': ((.037, .045, .077), .44, .35),
    'window': ((.009, .047, .12), .4, .10),
    'kapton': ((.67, .32, .078), .44, .26),
    'bus': ((.72, .46, .18), .57, .21),
    'wafer': ((.028, .060, .111), .52, .28),
    'indigo': ((.028, .039, .071), .48, .26),
    'cobalt': ((.043, .087, .164), .46, .25),
    'glow port': ((1, .036, .006), .15, .31),
    'glow starboard': ((.015, .94, .77), .15, .31),
    'glow cabin': ((.44, .78, 1), .10, .18),
}
X, Y, Z = (Vector(v) for v in ((1, 0, 0), (0, 1, 0), (0, 0, 1)))


class _Workshop:
    def __init__(self):
        self.meshes = {}
        self.part = 'Mast'

    def solid(self, mat, vertices, faces):
        points, polygons = self.meshes.setdefault((self.part, mat), ([], []))
        start = len(points)
        points.extend(vertices)
        polygons.extend(tuple(start + i for i in f) for f in faces)

    def box(self, mat, centre, size, u=X, v=Y):
        x, y, z = size
        a, b, c = u * (x/2), v * (y/2), u.cross(v) * (z/2)
        p = Vector(centre)
        self.solid(mat, [p+i*a+j*b+k*c for k in (-1, 1)
                         for i, j in ((-1,-1), (1,-1), (1,1), (-1,1))],
                   [(3,2,1,0), (4,5,6,7), (0,1,5,4), (1,2,6,5),
                    (2,3,7,6), (3,0,4,7)])

    def spin(self, mat, origin, axis, profile, n=12):
        axis = axis.normalized()
        u = axis.orthogonal().normalized()
        v = axis.cross(u)
        circle = [u*cos(tau*i/n) + v*sin(tau*i/n) for i in range(n)]
        points = [Vector(origin) + axis*z + d*r for z, r in profile for d in circle]
        quads = [(j+i, j+(i+1)%n, j+(i+1)%n+n, j+i+n)
                 for j in range(0, len(points)-n, n) for i in range(n)]
        self.solid(mat, points, quads + [range(n-1, -1, -1), range(len(points)-n, len(points))])

    def rod(self, mat, start, end, radius, n=6):
        axis = Vector(end) - Vector(start)
        self.spin(mat, start, axis, [(0, radius), (axis.length, radius)], n)

    def finish(self):
        materials = {}
        for (part, name), (points, polygons) in self.meshes.items():
            if name not in materials:
                rgb, metal, rough = PALETTE[name]
                mat = bpy.data.materials.new(name)
                mat.diffuse_color = (*rgb, 1)
                mat.metallic, mat.roughness = metal, rough
                materials[name] = mat
            geo = bpy.data.meshes.new(part + ' · ' + name)
            geo.from_pydata(points, [], polygons)
            geo.materials.append(materials[name])
            geo.update()
            obj = bpy.data.objects.new(geo.name, geo)
            bpy.context.scene.collection.objects.link(obj)


def _array(w, x, side):
    # A gap down each pair leaves the gold deployment mast visible when
    # the station is only a hundred pixels across.
    w.part = f'Wing {x} {side}'
    tilt = .61 if x > 0 else .48
    along = Y*cos(tilt) + Z*sin(tilt)
    up = X.cross(along)
    root = X*x
    w.rod('aluminium', root, root + along*(side*33), .43, 8)
    for y in (2.1, 4.4, 32.9):
        w.box('bus', root + along*(side*y), (14.1 if y>3 else 3.2, .49, .71), X, along)
    for blanket in (-1, 1):
        centre = root + (3.78*blanket)*X + side*18.65*along
        w.box('kapton', centre, (6.4, 28.4, .34), X, along)
        w.box('aluminium', centre, (5.95, 27.68, .36), X, along)
        for face in (-1, 1):
            normal = up*face
            for i in range(16):
                for j in range(3):
                    p = centre + X*((j-1)*1.97) + along*((i-7.5)*1.72) + normal*.195
                    mat = ('indigo', 'wafer', 'wafer', 'cobalt', 'wafer')[(i//2+j+x)%5]
                    a, b = X*.956, along*(.81*face)
                    w.solid(mat, [p-a-b, p+a-b, p+a+b, p-a+b], [(0,1,2,3)])


def _backbone(w, side):
    w.part = f'Truss {side}'
    for z in (-1.33, 1.33):
        for y in (-1.5, 1.5):
            w.rod('foil', (0, y, z), (side*51, y, z), .23)
    for i in range(17):
        x = i*3*side
        z = 1.33*(-1)**i
        for y in (-1.5, 1.5):
            w.rod('ceramic', (x, y, z), (x+3*side, y, -z), .18, 4)
        w.rod('foil', (x, -1.5, 1.33), (x+3*side, 1.5, 1.33), .17, 4)
        if i%3 == 1:
            w.box('aluminium', (x, 0, 0), (2.5, 3.43, 3.01))
            w.box('foil', (x, -1.9, .24), (2.2, .47, 1.96))
    for x in (23, 32, 40, 48):
        p = X*(side*x)
        w.spin('aluminium', p, X, [(-1.8, 1.8), (-1.35, 2.55), (1.35, 2.55), (1.8, 1.8)])
        w.rod('carbon', p-X*.62, p+X*.62, 2.61, 12)
        w.rod('bus', p-X*.18, p+X*.18, 2.69, 12)
    w.box('glow port' if side<0 else 'glow starboard', (51*side, 0, 0), (.84, 1.52, 1.55))
    # Three banks of folded radiators at each side of the laboratory.
    w.part = f'Heat exchangers {side}'
    along = Y*cos(-.16) + Z*sin(-.16)
    up = X.cross(along)
    for bay in range(3):
        foot = X*(side*(10.5 + bay*4.5))
        w.rod('carbon', foot, foot + along*19.5, .4)
        for i in range(7):
            p = foot + along*(3.1+i*2.56)
            w.box('foil' if i%2 else 'ceramic', p, (4.05, 2.41, .41), X, along)
            w.box('aluminium', p+up*.23, (.31, 2.52, .18), X, along)
    for x in (32, 48):
        for sign in (-1, 1):
            _array(w, x*side, sign)


def _module(w, pos, axis, length, r):
    p = Vector(pos)
    a = length*.5
    w.spin('foil', p, axis, [(-a, .65*r), (.77-a, r), (a-.77, r), (a, .65*r)], 16)
    for side in (-1, 1):
        end = axis * side
        for z, radius, width, mat in ((a-.89, 1.018*r, .25, 'aluminium'),
                                      (a, .68*r, .59, 'carbon'),
                                      (a+.24, .72*r, .22, 'ceramic')):
            w.rod(mat, p+end*(z-width*.5), p+end*(z+width*.5), radius, 16)
    for i in range(0, 8, 2):
        u = Z if axis!=Z else X
        v = axis.cross(u)
        point = p+(u*cos(i*tau/8)+v*sin(i*tau/8))*r
        w.rod('ceramic', point-axis*(a-.7), point+axis*(a-.7), .127, 5)


def _complex(w):
    w.part = 'Pressurised spine'
    for y, length, r in ((-15, 7.4, 2.73), (-6.9, 8.2, 2.91), (1.15, 7.2, 2.84),
                         (9.75, 9.2, 2.64), (18.8, 8, 2.47), (27.1, 7.5, 2.38)):
        _module(w, (0, y, 3.58), Y, length, r)
    _module(w, (0, 1.15, 9.74), Z, 7, 2.1)
    for side, length in ((-1, 13.4), (1, 9.4)):
        _module(w, (side*(length/2+2.5), -15, 3.58), X, length, 2.33)
        _module(w, (side*5, -6.6, 3.58), X, 5.1, 2.17)
        w.box('kapton', (side*5, -8.8, 3.58), (2.35, .24, 2.13))
        w.box('window', (side*5, -8.96, 3.58), (1.53, .17, 1.38))
        for dx in (-.45, .45):
            w.box('glow cabin', (side*5+dx, -9.1, 3.58), (.39, .15, .68))
        w.rod('aluminium', (0, 25, 3.58), (side*16, 25, 3.58), .27)
        for i in range(6):
            p = (side*(4+i*2.16), 25, 3.58)
            w.box('bus', p, (2.05, 4.35, .18))
            w.box('wafer', p, (1.9, 4.02, .22))
    w.part = 'Visiting capsule'
    p = Vector((0, -19, 3.58))
    w.spin('foil', p, -Y, [(0, 1.16), (1.6, 2.41), (3.45, 2.7), (4.3, 2.7)], 16)
    w.rod('carbon', p-Y*4.26, p-Y*7.89, 2.65, 16)
    w.rod('foil', p-Y*7.6, p-Y*8.13, 2.78, 16)
    w.rod('aluminium', p-Y*8.09, p-Y*8.19, 2.26, 16)
    w.rod('carbon', p-Y*8.16, p-Y*8.24, 1.92, 16)
    for i in range(5):
        u = X*cos(i*tau/5)+Z*sin(i*tau/5)
        w.rod('kapton', p-Y*8.18+u*1.17, p-Y*8.4+u*1.17, .38, 8)
    w.part = 'Mast and relay dish'
    axis = Vector((.38, -.83, .49)).normalized()
    p = Vector((0, 1.15, 14.64))
    w.rod('aluminium', p-Z*2.3, p, .52)
    w.spin('foil', p, axis, [(-.4, 1), (.48, 2.72), (.94, 3.4), (1.15, 3.4)], 20)
    w.spin('ceramic', p, axis, [(1.14, 3.18), (1.21, 3.18)], 20)
    w.rod('carbon', p, p+axis*2.95, .13)
    w.rod('bus', p+axis*2.61, p+axis*3.22, .43)
    w.part = 'Robotic arm'
    joints = [(-9, -1, 1), (-9, -3.1, 8.4), (-17, -7.5, 11.2), (-19, -11.8, 8.6)]
    for a, b in zip(joints, joints[1:]):
        w.rod('foil', a, b, .59, 10)
    for point in joints:
        p = Vector(point)
        w.rod('carbon', p-Y, p+Y, 1.07, 10)
        w.rod('bus', p-Y*1.02, p-Y*1.14, .71, 10)


def build():
    workshop = _Workshop()
    for side in (-1, 1):
        _backbone(workshop, side)
    _complex(workshop)
    workshop.finish()
