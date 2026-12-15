"""Three encounters built in Blender for the orbital scene. No printable parts."""
from math import cos, sin, exp, tau
from random import Random

import bpy
from mathutils import Vector
from station import _Workshop as Workshop, X, Y, Z


def habitat():
    """Twin pressure rings around a zero gravity transfer hub. — GPT-6.3 Astra"""
    w = Workshop()
    # Splitting the torus preserves the expansion joints and axial piping.
    for side in (-1, 1):
        for i in range(56):
            a = (i+.5)*tau/56
            ray = X*cos(a)+Y*sin(a)
            along = Z.cross(ray)
            p = 3*ray+.46*Z*side
            w.box('aluminium', p, (.342,.31,.32), along, Z)
            w.box('foil' if i%8 else 'kapton', p+.026*ray, (.322,.362,.33), along, Z)
            w.box('window', p+ray*.198, (.265,.094,.025), along, Z)
            w.box('carbon', p+side*Z*.185, (.254,.03,.18), along, Z)
            if i%4==0:
                w.box('glow cabin', p+side*Z*.205, (.09,.02,.026), along, Z)
            if i%7==0:
                for sign in (-1,1):
                    w.rod('aluminium', p, ray*.37+along*.23*sign+side*.28*Z,.037)
                w.rod('ceramic', p, ray*.43+side*.26*Z,.067)
                w.rod('bus', p, p-2*.46*Z*side,.026)
        w.spin('ceramic', Z*.51*side, side*Z, [(0,.48),(.21,.48),(.28,.34),(.84,.34),(.95,.21)],20)
        for z in (.01,.18,.36,.73):
            w.rod('carbon',side*Z*(.51+z),side*Z*(.55+z),.50 if z<.3 else .36,20)
        w.rod('bus',Z*1.44*side,Z*2.41*side,.067)
        for i in (-1,1):
            for j in range(6):
                panel=X*i*(.33+.456*j)+side*Z*2.35
                w.box('aluminium',panel,(.456,.45,.037))
                w.box('indigo',panel,(.427,.423,.042))
                w.box('bus',panel,(.01,.425,.046))
    w.rod('aluminium', Z*-.54, Z*.54, .46, 24)
    w.finish()


def sail():
    """A thin rippled four-quadrant solar sail with a small instrument bus. — GPT-6.3 Astra"""
    w = Workshop()
    for i in range(4):
        a = (i+.19)*tau/4
        x, y = X*cos(a)+Y*sin(a), -X*sin(a)+Y*cos(a)
        w.rod('carbon', x*.06, x*2.4, .012)
        w.rod('kapton', x*2.31, x*2.4, .019)
        w.rod('aluminium', x*2.35, -Z*.37, .003)
        # Each panel is a slightly billowed foil strip between two booms.
        for j in range(24):
            vertices, faces = [], []
            for n in range(25):
                u = .052+.948*n/24
                for k in (j,j+1):
                    t = .025+.95*k/24
                    lift = .49*u*(1-u)*sin(t*tau/2)
                    seam = .009*sin(t*83+u*4)+.004*cos(t*312-u*5)
                    vertices.append(2.34*u*(x*(1-t)+y*t)+Z*(lift+seam))
                if n:
                    h = 2*n
                    faces.append((h-2,h,h+1,h-1))
            w.solid('aluminium' if j%6 else 'foil',vertices,faces)
        w.box('bus', x*.13, (.14,.245,.22), x,y)
        w.box('wafer', x*.315+Z*.133,(.28,.14,.03), x,y)
    w.spin('carbon',-Z*.38,Z,[(0,.102),(.24,.122),(.33,.212),(.51,.212),(.56,.113)],16)
    w.rod('ceramic',Z*.18,Z*.32,.108,16)
    w.rod('window',Z*.32,Z*.34,.099,16)
    w.finish()


def asteroid():
    """Pitted, fractured regolith with layered mineral deposits. — GPT-6.3 Astra"""
    rng=Random(6071)
    def unit():
        return Vector([rng.gauss(0,1) for _ in range(3)]).normalized()
    craters=[(unit(),.37*.93**i) for i in range(42)]
    ridges=[(unit(),rng.uniform(0,tau)) for _ in range(5)]
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=6)
    core=bpy.context.object
    geo=core.data
    for v in geo.vertices:
        d=v.co.normalized()
        r=1+.084*sum(sin(3.9*a.dot(d)+b) for a,b in ridges)
        for axis,width in craters:
            q=(d-axis).length/width
            if q<1.53:
                r+=width*(.096*exp(-37*(q-1)**2)-.32*max(0,1-q*q))
        r+=.023*sin(26*d.x+3*d.z)*sin(17*d.y)+rng.uniform(-.014,.014)
        v.co=Vector((d.x*1.31,d.y*.88,d.z*.81))*r
    geo.update()
    mat=bpy.data.materials.new('Regolith')
    mat.roughness=.87
    mat.diffuse_color=(.20,.174,.156,1)
    geo.materials.append(mat)
    for face in geo.polygons:
        face.use_smooth=face.center.z>-.4 and face.center.x+face.center.y<.67
