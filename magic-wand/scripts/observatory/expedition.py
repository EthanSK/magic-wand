"""Five original orbital visitors for Ethan's observatory. Blender Z-up. — GPT-6.3 Astra"""

from math import cos, sin, tau

import bpy
from mathutils import Euler, Vector

from visitors import _box, _oval, _paint, _pipe

X, Y, Z = (Vector(v) for v in ((1, 0, 0), (0, 1, 0), (0, 0, 1)))


class _Yard:
    def __init__(self):
        self.chalk = _paint("Fired ceramic", (.60, .59, .54), .09, .55)
        self.felt = _paint("Blanket", (.43, .426, .395), .08, .75)
        self.alloy = _paint("Worn alloy", (.32, .35, .38), .64, .37)
        self.zinc = _paint("Primer", (.182, .207, .224), .44, .48)
        self.soot = _paint("Carbon composite", (.027, .03, .034), .18, .74)
        self.tyre = _paint("Expansion joint", (.058, .062, .071), .13, .58)
        self.copper = _paint("Fins", (.54, .144, .029), .54, .45)
        self.sienna = _paint("Oxide", (.33, .068, .019), .48, .52)
        self.gold = _paint("Blanket foil", (.65, .362, .088), .63, .36)
        self.yellow = _paint("Ochre stencil", (.68, .333, .044), .12, .47)
        self.glass = _paint("Smoked quartz", (.011, .056, .082), .66, .14)
        self.lamp = _paint("glow Navigation", (.66, .85, .99))
        self.red = _paint("glow Port", (.96, .035, .008))
        self.green = _paint("glow Starboard", (.036, .73, .36))

    def engine(self, origin, scale, direction=X):
        p = Vector(origin)
        axis = direction * scale
        # The throat is recessed inside the flared, ribbed nozzle.
        profile = [(0, .82), (.52, .82), (.65, .65), (.94, .57),
                   (1.31, .79), (2.08, 1.04), (2.22, 1.05),
                   (2.22, .946), (1.34, .69), (.95, .42)]
        rings = [[p + axis*x + (Y*cos(i*tau/24)+Z*sin(i*tau/24))*r*scale
                  for i in range(24)] for x, r in profile]
        if direction.x < 0:
            for ring in rings:
                ring.reverse()
        _skin("Expansion bell", rings, [self.alloy]*3+[self.tyre]*2+
              [self.alloy]*2+[self.soot]*2, self.soot)
        for i in range(5):
            at = p+axis*(.04+i*.115)
            _pipe(self.zinc, "Regen coil", at, at+axis*.075, .86*scale, 12)
        for i in range(8):
            offset = (Y*cos(i*tau/8)+Z*sin(i*tau/8))*scale
            _pipe(self.zinc, "Stiffener", p+offset*.61+axis*.96,
                  p+offset*1.06+axis*2.13, .037*scale, 5)

    def hatch(self, p, axis, size):
        p = Vector(p)
        v = axis * size
        for mat, start, end, r in [(self.soot, 0, .35, 1.1), (self.alloy, .32, .53, 1),
                                   (self.tyre, .52, .59, .87), (self.zinc, .56, .62, .67)]:
            _pipe(mat, "Hatch", p+v*start, p+v*end, r*size, 16)
        u = axis.orthogonal().normalized()
        for i in range(6):
            a = tau*i/6
            tab = p + .81*size*(u*cos(a) + axis.cross(u)*sin(a))
            _pipe(self.gold, "Latch", tab+v*.55, tab+v*.7, .083*size, 5)

    def tank(self, origin, length, r, paint):
        p = Vector(origin)
        _pipe(paint, "Pressure wall", p-X*length*.5, p+X*length*.5, r, 20)
        for s in (-1, 1):
            end = p+X*(length*.5*s)
            _oval(paint, "End cap", end, (.58*r, r, r), 12)
            _pipe(self.alloy, "Valve", end+X*(.54*r*s), end+X*(.73*r*s), r*.23, 8)
            for mat, x, w, width in [(self.soot, .38, .061, 1.04), (self.alloy, .38, .036, 1.049),
                                     (self.zinc, .493, .023, 1.036)]:
                at = p+X*(x*s*length)
                _pipe(mat, "Clamp", at-X*length*w*.5, at+X*length*w*.5, r*width, 16)


def _skin(name, rings, colours, cap):
    """Loft transverse sections and group faces by material for the packer. — GPT-6.3 Astra"""
    count = len(rings[0])
    faces = {}
    for a, b, colour in zip(rings, rings[1:], colours):
        for i in range(count):
            finish = colour[i] if isinstance(colour, tuple) else colour
            faces.setdefault(finish, []).append([a[i-1], a[i], b[i], b[i-1]])
    faces.setdefault(cap, []).extend([rings[0][::-1], rings[-1]])
    for mat, strips in faces.items():
        points, polys = [], []
        for strip in strips:
            polys.append(tuple(range(len(points), len(points)+len(strip))))
            points.extend(strip)
        data = bpy.data.meshes.new(name)
        data.from_pydata(points, [], polys)
        data.materials.append(mat)
        data.update()
        obj = bpy.data.objects.new(name, data)
        bpy.context.scene.collection.objects.link(obj)


def _rib(x, y, z, width, height, bevel):
    return [Vector((x, y+i, z+j)) for i, j in (
        (width, height-bevel), (width-bevel, height), (bevel-width, height),
        (-width, height-bevel), (-width, bevel-height), (bevel-width, -height),
        (width-bevel, -height), (width, bevel-height))]


def _cargo(w, p, paint):
    ribs = [_rib(p.x+x, p.y, p.z, 1.18, 1.63, .26) for x in (-2.2, 2.2)]
    _skin("Pressure freight", ribs, [paint], w.zinc)
    for sign in (-1, 1):
        edge = p + X*(sign*2.04)
        _box(w.soot, "Tie", edge, (.31, 2.43, 3.34), .11, steps=1)
        _box(w.alloy, "Clamp", edge, (.16, 2.49, 3.37), .063, steps=1)
        for i in range(5):
            _box(w.zinc, "Corrugation", p + Y*sign*1.18 + X*(i-2)*.65,
                 (.097, .11, 2.63))
        _box(w.felt, "Label", p+Y*sign*1.26+Z*.48, (.95, .08, .52))
        for j in (-1, 1):
            _box(w.soot, "Serial", p+Y*sign*1.31+Z*.48+X*.22*j, (.19, .05, .38))


def tug():
    w = _Yard()
    _box(w.tyre, "Load spine", (-.3, 0, 0), (17, 4.5, 3.65), .5, steps=1)
    _box(w.zinc, "Upper chassis", (-.5, 0, 2), (15, 5.7, 1.1), .34, steps=1)
    _box(w.felt, "Command block", (7.4, 0, 1.44), (4.5, 5.9, 4.1), .72, steps=2)
    _box(w.soot, "Bridge surround", (8.5, 0, 2.72), (2.64, 5.91, 1.16), .35, steps=1)
    for j in range(-2, 3):
        _box(w.glass, "Laminated panes", (9.82, j*.98, 2.71), (.08, .85, .66))
    for i in range(3):
        _box(w.tyre, "Winch base", (9.702, (i-1)*.43,1.18), (.31,.227,.87))
    _box(w.chalk, "Visor", (8.21, 0, 3.44), (3.55, 5.95, .43), .19, steps=1)
    w.hatch((8, 0, -.9), X, 1.18)
    for side in (-1, 1):
        for i, x in enumerate((-5.32, -.56, 4.2)):
            _cargo(w, Vector((x, 3.61*side, -.42)), (w.sienna, w.copper, w.felt)[i])
            _box(w.alloy, "Suspension", (x, 2.72*side, 1.28), (1.67, 3, .53), .19, steps=1)
        w.tank((-1.72, side*1.38, 3.4), 9, 1.16, w.felt)
        _pipe(w.gold, "Pressurant feed", (-6, 2.48*side, 3.82), (4.48, 2.48*side, 3.82), .117)
        for x in (-6, -.42, 4.48):
            _pipe(w.alloy, "Coupling", (x, 2.48*side, 3.88), (x, 2.48*side, 2.39), .145)
            _pipe(w.zinc, "Lock", (x-.19, 2.48*side, 3.82), (x+.19, 2.48*side, 3.82), .207)
        for j in range(4):
            _box(w.soot, "Cab vents", (6.74+j*.46, side*2.952, 1.32), (.22,.09,1.16))
        _box(w.tyre, "Trunk", (8.83, side*2.94, 1.16), (.73,.16,1.15))
        _box(w.glass, "Egress", (8.83, side*3.03, 1.17), (.54,.06,.77))
        _box(w.yellow, "Safety band", (9.68, side*1.43, 1.24), (.21,1.14,1.31))
        _box(w.tyre, "Radiator recess", (7.31, side*1.62, 3.67), (1.21,1.97,.14))
        for i in range(4):
            _box(w.alloy, "Radiator", (6.91+i*.274, side*1.62, 3.76), (.145,1.81,.116))
        _box(w.zinc, "Thrust frame", (-8, 2.46*side, 0), (2.32, 4, 4.36), .5, steps=1)
        w.engine((-8.96, 2.46*side, 0), 1.6, -X)
        _box(w.tyre, "RCU", (-7.83, side*3.13, 2.38), (1.71, 2.32, .81), .17, steps=1)
        for i in (-1, 0, 1):
            p = Vector((-7.84, side*3.12+i*.61, 2.7))
            _pipe(w.alloy, "Steering jet", p, p+Z*.36, .28, 10)
            _pipe(w.soot, "Throat", p+Z*.32, p+Z*.37, .21, 10)
        j = Vector((7.38, side*2.59, .48))
        k = Vector((7, side*6.33, -.32))
        tip = Vector((10.77, side*7.21, .2))
        for a, b in ((j, k), (k, tip)):
            _pipe(w.tyre, "Boom", a, b, .37)
            _pipe(w.yellow, "Sleeve", a.lerp(b, .2), a.lerp(b, .8), .416)
        for p in (j, k, tip):
            _pipe(w.zinc, "Wrist", p-Z*.6, p+Z*.6, .61, 12)
            _pipe(w.alloy, "Bearing", p+Z*.56, p+Z*.66, .43, 12)
        _box(w.chalk, "Grapple", tip+X*.61, (.91, 1.08, 1.88), .15, steps=1)
        _box(w.red if side<0 else w.green, "Marker", tip+Z*.97+X*.71, (.3, .43, .11))
        for j in (-1, 1):
            _box(w.zinc, "Jaw", tip+X*1.28+Z*j*.82, (1.14, .87, .34), .1, steps=1)


def _radiator(w, base, span, direction):
    normal = X.cross(direction)
    for i in range(4):
        rail = base + X*(i-1.5)*2.05
        _pipe(w.alloy, "Hot feed", rail, rail+direction*span, .096)
        for j in range(6):
            station = rail + direction*((j+.5)*span/6)
            a, b = .976*X, (span/12-.049)*direction
            corners = [station-a-b, station+a-b, station+a+b, station-a+b]
            _skin("Ceramic cooling plate", [[c+normal*t for c in corners] for t in (-.071, .071)],
                  [w.tyre], w.copper if (i+2*j)%3 else w.sienna)
            _pipe(w.tyre, "Cooling loop", station-X*.94+normal*.075,
                  station+X*.94+normal*.075, .043, 4)
    for t in (0, span):
        p = base+direction*t
        _pipe(w.alloy, "Fin spar", p-X*4, p+X*4, .16)


def explorer():
    """Isolate crew from power plant with an open, triangular spine. — GPT-6.3 Astra"""
    w = _Yard()
    for i in range(3):
        a = tau*i/3
        u = (Z*cos(a)+Y*sin(a))*1.56
        v = (Z*cos(a+tau/3)+Y*sin(a+tau/3))*1.56
        _pipe(w.chalk, "Longeron", u-X*14, u+X*18, .198)
        _pipe(w.gold, "Cable trunk", u*.71-X*14, u*.71+X*18, .174)
        for j in range(10):
            p = X*(j*3.15-13.7)
            _pipe(w.zinc, "Bulkhead", p+u, p+v, .13)
            _pipe(w.alloy, "Brace", p+u, p+X*3.15+v, .116, 5)
    for x in (-13, -2, 4, 16):
        _pipe(w.zinc, "Manifold", (x-.65, 0, 0), (x+.65, 0, 0), 2.05, 12)
        _pipe(w.felt, "Mount", (x-.32, 0, 0), (x+.32, 0, 0), 2.14, 12)
    for side in (-1, 1):
        out = (Z*.89+Y*.46).normalized()*side
        for x, span in ((2.05, 10), (10.56, 13)):
            _radiator(w, X*x+out*1.43, span, out)
        _pipe(w.alloy, "Habitat shaft", (-16, 0, 0), (-16, side*7, 0), .83, 16)
        w.tank((-16.53, side*6.04, 0), 4.35, 1.78, w.felt)
        _box(w.zinc, "Service locks", (-16, side*6.08, 1.73), (2.8, 1.52, .7), .21, steps=1)
        for j in range(4):
            _box(w.glass, "Porthole", (j*.58-16.88, side*6.08, 2.1), (.42, 1.13, .057))
        _oval(w.red if side<0 else w.green, "Lateral beacon", (-17, side*7.76, 0),
              (.24, .22, .22), 8)
        _pipe(w.alloy, "Utility feed", (-14.7, 0, 1.52), (-14.7, side*6.55, 1.28), .093)
    w.tank((-17.6, 0, 0), 7.8, 2.51, w.chalk)
    for i in range(8):
        u = Z*cos(i*tau/8)+Y*sin(i*tau/8)
        _pipe(w.zinc, "Handrail", u*2.514-X*19.66, u*2.514-X*15.61, .061, 6)
        _pipe(w.zinc, "Reactor conduit", u*2.934+X*16.25, u*2.934+X*19.75, .088, 5)
    w.hatch((-22.57, 0, 0), -X, 1.4)
    for x in (-20, -15.3):
        _pipe(w.gold, "Thermal wrap", (x-.28, 0, 0), (x+.28, 0, 0), 2.55, 20)
    for i in range(5):
        a = tau*i/5
        u = 2*(Z*cos(a)+Y*sin(a))
        w.tank(-X*8.3+u, 4.81, 1.01, w.alloy)
    p = Vector((-17, 0, 5.5))
    axis = Vector((.08, -.95, .63)).normalized()
    _pipe(w.zinc, "Antenna post", p-Z*3.4, p, .36)
    for i in range(4):
        _pipe(w.chalk, "Dish", p+axis*(i*.27), p+axis*((i+1)*.27), .91+i*.48, 20)
    _pipe(w.tyre, "Receiver", p, p+axis*2.43, .12)
    _pipe(w.gold, "Feed", p+axis*2.3, p+axis*2.77, .38)
    w.tank((18.1, 0, 0), 3.75, 2.96, w.zinc)
    for x in (16.8, 17.2, 17.6, 18, 18.4, 18.8):
        _pipe(w.alloy, "Cooling rib", (x, 0, 0), (x+.18, 0, 0), 3.23, 20)
    for i in range(4):
        a = tau*i/4
        p = X*20.26+1.92*(Z*cos(a)+Y*sin(a))
        w.engine(p, 1.18)


def _delta(w, side):
    # Sweep and taper the wing. Keep a visible dark strip of reinforced
    # carbon up the leading edge and split the trailing edge into elevons.
    stations = [(.96, -10.1, 7.82, .79), (3.15, -10.1, 6.31, .61),
                (4.29, -10.1, 2.99, .53), (8, -10.3, -1.39, .34),
                (11.64, -10.53, -6.87, .21)]

    def at(station, fraction, lift=0):
        y, back, front, depth = station
        return Vector((back+(front-back)*fraction, y*side,
                       -1.08+(y-1)*.073+lift*depth))

    def segment(a, b, lo, hi, mat, depth=1):
        profiles = []
        for section in ([b, a] if side>0 else [a, b]):
            profiles.append([at(section, i, j*depth) for i,j in
                             ((lo,-1), (hi,-1), (hi,1), (lo,1))])
        _skin("Heat shield", profiles, [(w.soot, w.tyre, w.soot, mat)], w.tyre)

    for k, (a,b) in enumerate(zip(stations, stations[1:])):
        segment(a, b, 0, .996, w.soot)
        # Inset upper wing blankets, each with its own thermal expansion gap.
        for i in range(2):
            row = [tuple(u+(v-u)*j for u,v in zip(a,b)) for j in (.50*i+.009, .50*i+.495)]
            for j in range(5):
                colour = (w.felt, w.chalk, w.chalk, w.felt, w.chalk)[(i+k+2*j)%5]
                lo = (.012, .159, .364, .569, .774)[j]
                hi = (.143, .356, .561, .766, .944)[j]
                segment(*row, lo, hi, colour, depth=1.06)
        for j in range(4):
            row = [tuple(u+(v-u)*h for u,v in zip(a,b)) for h in (j*.25+.006, j*.25+.246)]
            segment(*row, .951, 1, w.tyre if j%2 else w.soot, depth=1.09)
    p = at(stations[-1], .34)
    _oval(w.red if side<0 else w.green, "Tip beacon", p, (.29,.168,.22), 8)
    for j in range(2):
        p = at(stations[2+j], .085, -.97)
        _oval(w.tyre, "Actuator shroud", p, (1.74,.39,.34), 10)


def shuttle():
    w = _Yard()
    # Separately loft the reusable orbital vehicle's lower heat shield,
    # dorsal cabin and recessed cargo doors. Positive X is the nose.
    profiles = [(-10, 2.94, .11, 2.23, 1.42), (-8.7, 2.96, .12, 2.26, 1.42),
                (.5, 2.88, .16, 2.31, 1.34), (2.2, 2.81, .17, 2.38, 1.22),
                (5.97, 2.62, .04, 2.06, 1.2), (8.4, 2.23,-.26, 1.59, 1.15),
                (10.7, 1.66,-.42, 1.14, .82), (11.87, 1.18,-.50,.79,.57),
                (12.48, .53,-.49,.39,.25), (12.63,.17,-.48,.15,.11)]
    rings = [_rib(x,0,z,y,h,b) for x,y,z,h,b in profiles]
    _skin("Lower hull", rings, [w.zinc, w.felt, w.chalk, w.felt, w.chalk,
                                w.felt, w.tyre, w.soot, w.soot], w.soot)
    for a, b in zip(profiles, profiles[1:-1]):
        seal = []
        for x,y,z,h,bevel in (a,b):
            seal.append(_rib(x,0,z-h+.34, y-bevel*.46, .42, .31))
        _skin("Belly tiles", seal, [w.soot], w.tyre)
    _box(w.tyre, "Bay well", (-3.85,0,2.34), (11.11,3.61,.49), .19, steps=1)
    for side in (-1, 1):
        _delta(w, side)
        for j in range(6):
            _box(w.chalk if j%3 else w.felt, "Bay covers", (-8.37+j*1.81, .93*side, 2.52),
                 (1.774,1.81,.36), .081, angles=(-.124*side,0,0), steps=1)
            _box(w.zinc, "Hinge", (-8.37+j*1.81, 1.86*side, 2.34), (.63,.155,.177))
        _box(w.soot, "Tile belt", (-1.86, side*2.91, .063), (9.61,.105,.52), .038, steps=1)
        for i in range(12):
            _box(w.tyre, "Insulation", (-6.1+i*.762,side*2.965,.063), (.69,.09,.43))
        # Swept fins with black leading edges, offset a little outboard.
        fin = [(-10.68,.87), (-4.2,1.34), (-9.13,5.98), (-10.83,5.98)]
        for upper in (False, True):
            layers = []
            for delta in (.16, -.16):
                points = []
                for x,z in fin:
                    if upper:
                        x = (x+9)*.88-9
                        z = (z-3.2)*.90+3.2
                    y = side*(2.32+.39*z)+delta*(1.1 if upper else 1)
                    points.append(Vector((x,y,z)))
                layers.append(points)
            _skin("Canted rudder", layers, [w.tyre], w.felt if upper else w.soot)
        for offset, mat in ((0,w.tyre),(.48,w.copper)):
            # The registration stripe sits on the canted heat shield.
            _box(mat, "Rudder stripe", (-9.78, side*(2.49+.39*(5.11-offset)),
                 5.11-offset), (1.72,.084,.26), angles=(-.372*side,0,0))
        _box(w.tyre, "Valve plate", (-7.76, side*3.726, .36), (1.41,.128,1.18), .054, steps=1)
        for dx in (-.38, .38):
            for dz in (-.29, .29):
                p = Vector((-7.76+dx,side*3.77,.36+dz))
                _pipe(w.zinc, "Jet rim", p, p+side*Y*.14, .25, 10)
                _pipe(w.soot, "Valve", p+side*Y*.105, p+side*Y*.155, .176, 10)
        w.engine((-9.4,side*1.55,.1), 1.32, -X)
        for j in range(4):
            p = Vector((8.73+.58*j,side*(2.16-.153*j),-.29))
            _pipe(w.soot, "Reaction control jet", p-Y*(side*.27), p+Y*(side*.07), .183, 10)
        _box(w.felt, "Orbital manoeuvring pod", (-8, 2.76*side, .37),
             (4.56,1.96,1.95), .68, steps=2)
        w.engine((-10.1, 2.83*side, .41), .64, -X)
    cockpit = [(1.61,1.98,1.91,.61,.52), (3.52,2.21,2.02,1.43,.78),
               (5.78,2.09,1.97,1.45,.78), (7.89,1.79,1.15,.86,.51),
               (8.64,1.48,.63,.47,.32)]
    _skin("Flight deck", [_rib(x,0,z,y,h,b) for x,y,z,h,b in cockpit],
          [w.felt, w.chalk, w.tyre, w.felt],w.chalk)
    for side in (-1,1):
        for j in (0,1):
            _box(w.glass, "Windscreen", (6.69,side*(.37+j*.67),2.865),
                 (1.74,.59,.091), .044, angles=(0,.593,0), steps=1)
        _box(w.alloy, "Mullion", (6.81,side*1.274,2.76),
             (2.11,.106,.126), angles=(0,.593,0))
        for j in (0,1):
            _box(w.soot, "Window gasket", (4.27+j, 2.175*side, 2.23),
                 (.97,.225,.86), .102, steps=1)
            _box(w.glass, "Side pane", (4.27+j,2.29*side,2.23), (.83,.069,.65))
        _box(w.lamp, "Approach", (8.24,side*1.13,1.675), (.24,.28,.17))
        for i in range(3):
            p = Vector((3.92+i*.47,side*.93,3.45))
            _box(w.zinc, "Relief grille", p, (.23,.56,.041))


def _solar_panel(w, p, a, b, cells):
    # Narrow ribbons of warm contact metal around indigo cell strips. The
    # separate backing strips keep the blocks legible at a distance.
    u, v = X*(a*.5), (Y*.6+Z*.8)*(b*.5)
    n = X.cross(v).normalized()
    corners = [p-u-v, p+u-v, p+u+v, p-u+v]
    _skin("Solar blanket", [[c+n*h for c in corners] for h in (-.084,.084)],
          [w.tyre], w.gold)
    for i in range(4):
        for j in range(6):
            centre = p+u*(i-1.5)*.5+v*(j-2.5)/3
            x, y = u*.24, v*.158
            corners = [centre-x-y, centre+x-y, centre+x+y, centre-x+y]
            _skin("Array cells", [[c+n*h for c in corners] for h in (-.101,.101)],
                  [w.zinc], cells[(i+j//2)%len(cells)])
    for s in (-1, 1):
        _pipe(w.alloy, "Frame", p+s*v-u, p+s*v+u, .067, 6)


def clipper():
    """An instrument bus that spreads two fans of long solar wings. — GPT-6.3 Astra"""
    w = _Yard()
    cells = [_paint("Gallium", (.018, .04, .145), .37, .28),
             _paint("Cobalt", (.034, .065, .19), .44, .24),
             _paint("Indium", (.024, .056, .15), .4, .22)]
    _box(w.tyre, "Radiation vault", (0, 0, 0), (5.36, 4.7, 6), .71, steps=1)
    _pipe(w.gold, "Bus", (0,0,-4.14), (0,0,3.51), 2.71, 10)
    for z in (-3.85, -1.52, .35, 2.75, 3.22):
        _pipe(w.alloy, "Stiffener", (0,0,z), (0,0,z+.21), 2.81, 10)
    for side in (-1, 1):
        for i, height in enumerate((-2.18, .07, 2.04)):
            p = Vector((side*1.28,-2.34,height))
            _box(w.gold if i==0 else w.felt, "Insulated sensor",
                 p, (2.25, 1.43, 1.72), .279, steps=1)
            _pipe(w.tyre, "Sun shade", p-Y*.68, p-Y*1.47, .657, 12)
            _pipe(w.zinc, "Aperture lip", p-Y*1.37, p-Y*1.52, .73, 12)
            _pipe(w.glass, "Optic", p-Y*1.5, p-Y*1.54, .55, 16)
        _pipe(w.zinc, "Drive", (side*2, 0, 0), (side*5.4, 0, 0), .68, 12)
        _pipe(w.felt, "Joint", (side*3.32,0,0), (side*4.11,0,0), .96, 12)
        _pipe(w.alloy, "Hinge line", (side*4,0,0), (side*23.36,0,0), .17, 8)
        for i in range(5):
            p = X*side*(6.79+i*3.73)
            _solar_panel(w, p, 3.58, 7.43, cells)
            for s in (-1,1):
                _pipe(w.tyre, "Fold hinge", p+X*1.82*side,
                      p+X*1.82*side+(Y*.6+Z*.8)*s*3.41, .104)
                if i==0:
                    _pipe(w.chalk, "Wing strut", (side*2.8,0,0),
                          p-X*1.69*side+(Y*.6+Z*.8)*s*3.18, .176)
            if i==4:
                for y in (-1.34,1.34):
                    p2 = p+X*side*1.83+(Y*.6+Z*.8)*y
                    _pipe(w.alloy, "Radar", p2, p2+X*side*3.16, .08, 6)
    # High gain dish. Inner and outer shells follow a shallow parabola.
    axis = Vector((-.33,-.69,.72)).normalized()
    origin = Z*4.91
    _pipe(w.zinc, "Swivel", origin-Z*2.07, origin+axis*.16, .82, 16)
    u = axis.orthogonal().normalized()
    v = axis.cross(u)
    profile = [(r,r*r*.096-.17) for r in (.39,1.3,2.15,3,3.52)]
    profile.extend((r,r*r*.096) for r in (3.52,3,2.15,1.3,.39))
    rings = [[origin + axis*h + (u*cos(i*tau/28)+v*sin(i*tau/28))*r
              for i in range(28)] for r,h in profile]
    _skin("Porcelain collector", rings, [w.felt]*4+[w.zinc]+[w.chalk]*4, w.alloy)
    for i in range(3):
        offset = (u*cos(i*tau/3)+v*sin(i*tau/3))*3.39
        _pipe(w.tyre, "Feed stays", origin+offset+axis*1.09, origin+axis*3.42, .054, 5)
    _pipe(w.soot, "Feed horn", origin+axis*3.07, origin+axis*3.76, .37, 12)
    _pipe(w.gold, "Feed cover", origin+axis*3.64, origin+axis*3.88, .406, 12)
    for i in range(4):
        angle = tau*(i+.5)/4
        p = Vector((1.46*cos(angle),1.46*sin(angle),-3.92))
        _pipe(w.tyre, "Pod", p, p-Z*1.29, .69, 10)
        _pipe(w.alloy, "Bell", p-Z*1.17, p-Z*1.54, .76, 10)
    boom = Vector((.3,.21,-1))
    p = Vector((1, .3,-4.15))
    for i in range(8):
        q = p + boom*i*1.34
        _pipe(w.zinc, "Magnetometer spar", q, q+boom*1.34, .135, 6)
        _pipe(w.felt, "Insulator", q, q+boom*.32, .194, 6)
    _box(w.gold, "Field sensor", q+boom*1.38, (1.15,1.15,1.08), .14, steps=1)


def _girder(w, start, end, normal, bays):
    start, end = Vector(start), Vector(end)
    travel = end-start
    transverse = travel.normalized().cross(normal)
    corners = [normal*.67+transverse*.61, normal*.67-transverse*.61, -normal*.48]
    for i, a in enumerate(corners):
        b = corners[i-1]
        _pipe(w.alloy if i==2 else w.felt, "Gantry chord", start+a, end+a, .16, 6)
        for j in range(bays):
            p = start+travel*(j/bays)
            _pipe(w.zinc, "Warren brace", p+a, p+b+travel/bays, .115, 4)
            if j%2==0:
                _pipe(w.alloy, "Tie bar", p+a, p+b, .117, 4)


def yard():
    """A through-dock with propellant racks and an empty, lit parking bay. — GPT-6.3 Astra"""
    w = _Yard()
    existing = set(bpy.context.scene.objects)
    for y in (-9, 9):
        for s in (-1, 1):
            _girder(w, (-8,y,6*s), (8,y,6*s), s*Z, 8)
            _girder(w, (8*s,y,-6), (8*s,y,6), s*X, 6)
            for h in (-1,1):
                corner = Vector((8*s,y,6*h))
                _box(w.yellow, "Crane shoe", corner, (2.34,2.34,2.34), .37, steps=1)
                _box(w.tyre, "Marker frame", corner+Y*(y/8), (1.94,.32,1.73), .137, steps=1)
                _box(w.red if s<0 else w.green, "Traffic lamp", corner+Y*(y/6.67),
                     (1.29,.19,.44), .067, steps=1)
                _pipe(w.felt, "Corner plate", corner-3*s*X, corner-3*h*Z, .35, 6)
    for s in (-1, 1):
        for h in (-1,1):
            _girder(w, (8*s,-9,6*h), (8*s,9,6*h), s*X, 9)
            _box(w.zinc, "Traveller rail", (6.96*s, 0, 5.65*h), (.42,17.7,.62))
            for i in range(5):
                _box(w.lamp, "Alignment strip", (6.71*s, i*3.32-6.64, 5.65*h), (.23,1.61,.21))
        _box(w.tyre, "Service rack", (8*s,0,0), (1.46,14.4,2.75), .32, steps=1)
        for i in range(4):
            x, y = 8*s, i*4.2-6.3
            _pipe(w.alloy, "Pylon", (x,y,-6), (x,y,6), .37, 8)
            _box(w.felt, "Cargo spur", (x,y,0), (2.83,2.87,1.54), .24, steps=1)
            _box(w.zinc, "Fender", (6.4*s,y,0), (.68,2.24,2.04), .26, steps=1)
            if i in (0,3):
                _pipe(w.yellow, "Umbilical", (6.5*s,y,0), (4.95*s,y,0), .503)
                w.hatch((5.23*s,y,0), -s*X, .915)
        for h in (-1,1):
            p = Vector((10.5*s,0,2.35*h))
            r = 2.26
            _pipe(w.chalk, "Transfer tank", p-5*Y, p+5*Y, r, 20)
            for j in (-1,1):
                q = p+j*Y*5
                _oval(w.felt, "Dome", q, (r,1.48,r), 16)
                _pipe(w.zinc, "Cover", q+j*Y*1.33, q+j*Y*1.64, .82, 12)
                _pipe(w.copper, "Flange", q+j*Y*1.58, q+j*Y*1.87, .57, 12)
                for offset, mat in ((1.2, w.tyre), (3.64,w.gold)):
                    p2 = p+j*Y*offset
                    _pipe(mat, "Strap", p2-Y*.24,p2+Y*.24, r+.073,16)
                _box(w.alloy, "Tank chair", (8.51*s,4.28*j,2.35*h),
                     (1.77,1.12,2.89), .21, steps=1)
            for j in range(3):
                x = 12.72*s
                z = 2.35*h+.52*(j-1)
                _pipe(w.alloy, "Transfer line", (x,-4.56,z), (x,4.56,z), .126)
        # Articulated servicing arm parked alongside the approach lane.
        joints = [(s*7.1,-5.92,5.84), (s*4.51,-4.78,6.84),
                  (s*3.53,-3.93,3.66), (s*5.49,-1.2,3.16)]
        for a,b in zip(joints,joints[1:]):
            _pipe(w.yellow, "Arm", a, b, .37)
        for p in joints:
            p = Vector(p)
            _pipe(w.tyre, "Crane bearing", p-Y*.52, p+Y*.52, .64, 10)
            _pipe(w.chalk, "Trunnion", p-Y*.6, p-Y*.46, .47, 10)
        _box(w.zinc, "Workshop mount", (s*6.62,5.55,6.68), (4.31,3.83,2.43), .45, steps=1)
    _box(w.zinc, "Pressure tube", (0,6.02,6.82), (12.86,2.58,2.01), .34, steps=1)
    _box(w.chalk, "Dock control", (0,5.77,7.96), (7.04,4.24,3.6), .7, steps=2)
    _box(w.tyre, "Sight line", (0,3.72,8.42), (6.65,.48,1.24), .19, steps=1)
    for s in (-1,1):
        _box(w.tyre, "Cooling bank", (s*6.64,3.6,6.79), (3.37,.25,1.34), .112, steps=1)
        for i in range(7):
            _box(w.alloy, "Fins", (s*6.64+.409*(i-3),3.421,6.82), (.19,.18,1.04))
        _box(w.felt, "Pressure hatch", (s*6.68,5.74,7.93), (2.93,2.12,.34), .143, steps=1)
        _box(w.zinc, "Hatch spine", (s*6.68,5.74,8.103), (.42,2.19,.141))
    for j in range(-3,4):
        _box(w.glass, "Bay window", (j*.88,3.45,8.46), (.76,.15,.91))
    for j in (-1,1):
        p = Vector((2.46*j,6.31,9.29))
        _pipe(w.zinc, "Safety mast", p, p+Z*3, .12)
        _oval(w.red, "Obstacle lamp", p+Z*3, (.28,.28,.27), 8)
    # Look down the empty slipway to show depth at the arrival angle.
    bpy.context.view_layer.update()
    view = Euler((-.29, 0, .165)).to_matrix().to_4x4()
    for obj in bpy.context.scene.objects:
        if obj not in existing:
            obj.matrix_world = view @ obj.matrix_world
