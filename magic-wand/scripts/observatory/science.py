"""Original science craft for the observatory, in Blender's Z-up frame.

The mirror facets, tensioned thermal blankets and open instrument masts are
geometry so they respond to the moving star. Relative proportions are for
on-screen viewing, not construction drawings. — GPT-6.3 Astra
"""
from math import cos, sin, sqrt, tau
from random import Random

import bpy
from mathutils import Vector
from station import X, Y, Z, _Workshop


# Linear reflectance, metal fraction and roughness. The cool coatings keep
# bright edges visible against the sky even in diffuse light. — GPT-6.3 Astra
_SURFACES = {
    'ceramic': ((.61, .62, .61), .09, .46),
    'cloth': ((.47, .48, .46), .13, .52),
    'carbon': ((.037, .042, .051), .23, .42),
    'alloy': ((.36, .39, .43), .69, .29),
    'strut': ((.12, .139, .16), .58, .35),
    'nickel': ((.59, .59, .55), .73, .27),
    'insulator': ((.45, .205, .047), .63, .38),
    'polyimide': ((.32, .134, .026), .58, .36),
    'silver': ((.48, .51, .59), .65, .32),
    'ribbon': ((.30, .34, .40), .61, .37),
    'gold': ((.87, .48, .109), .79, .195),
    'gilt': ((.71, .33, .057), .76, .25),
    'lens': ((.012, .043, .066), .42, .13),
    'wafer': ((.037, .075, .147), .41, .23),
    'inconel': ((.22, .19, .16), .57, .41),
    'pits': ((.011, .012, .016), .12, .58),
}


class _Lab(_Workshop):
    def finish(self):
        materials = {}
        for (part, name), (points, faces) in self.meshes.items():
            if name not in materials:
                rgb, metal, rough = _SURFACES[name]
                mat = bpy.data.materials.new(name)
                mat.diffuse_color = (*rgb, 1)
                mat.metallic, mat.roughness = metal, rough
                bsdf = mat.node_tree.nodes.get('Principled BSDF')
                bsdf.inputs['Base Color'].default_value = mat.diffuse_color
                bsdf.inputs['Metallic'].default_value = metal
                bsdf.inputs['Roughness'].default_value = rough
                materials[name] = mat
            geo = bpy.data.meshes.new(part + ' · ' + name)
            geo.from_pydata(points, [], faces)
            geo.materials.append(materials[name])
            geo.update()
            bpy.context.scene.collection.objects.link(bpy.data.objects.new(geo.name, geo))

    def loft(self, mat, rings):
        n = len(rings[0])
        total = n * len(rings)
        sides = [(i+j, i+(j+1)%n, i+(j+1)%n+n, i+j+n)
                 for i in range(0, total-n, n) for j in range(n)]
        self.solid(mat, [v for row in rings for v in row],
                   [range(n-1, -1, -1), *sides, range(total-n, total)])

    def block(self, mat, p, size, u=X, v=Y):
        x, y, z = (q/2 for q in size)
        b = .22 * min(x, y, z)
        self.loft(mat, [[Vector(p) + u*(i*(x-t)) + v*(j*(y-t)) + u.cross(v)*k
                         for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
                        for k, t in ((-z, b), (b-z, 0), (z-b, 0), (z, b))])

    def tank(self, p, axis, r, h):
        profile = [(h+r*sin(a), r*cos(a)) for a in (0, .39, .78, 1.17, 1.43)]
        self.spin('cloth', p, axis, [(-z, d) for z, d in reversed(profile)] + profile, 16)
        for side in (-1, 1):
            q = Vector(p)+axis*(h*side*.85)
            self.rod('strut', q-axis*.021, q+axis*.021, r*1.023, 16)


def _shield(w):
    w.part = 'Five thermal membranes'
    corners = [Vector(p) for p in ((3.18, 0, .08), (.81, 1.47, .02),
               (-.81, 1.47, .02), (-3.18, 0, .08), (-.81, -1.47, .02), (.81, -1.47, .02))]
    for p in corners:
        w.rod('strut', -Z*.32, p-Z*.43, .042)
        w.rod('carbon', p-Z*.43, p+Z*.13, .026)
        w.rod('nickel', p+Z*.06, p+Z*.13, .046)
        w.rod('alloy', p-Z*.25, p*.65-Z*.39, .015)
    # Alternating ridge heights give the cloth long tension folds.
    # Outer edges fan apart more than the pinched centre.
    for layer in range(5):
        edges = []
        for p, q in zip(corners, corners[1:]+corners[:1]):
            for j in range(8):
                k = j/8
                fold = .042*sin(k*tau*2 + layer*.21) - .11*sin(k*tau/2)
                edges.append((p.lerp(q, k)*(1-.027*sin(k*tau/2)) +
                              Z*(fold+.069-.117*layer)))
        n = len(edges)
        curve = [[v*t - Z*((1-t)*(.04*layer + .064)) for v in edges]
                 for t in (.09, .4, .77, 1.)]
        top = [v for row in curve for v in row]
        faces = [(i+j, i+n+j, i+n+(j+1)%n, i+(j+1)%n)
                 for i in range(0, 3*n, n) for j in range(n)]
        # A central opening surrounds the telescope support.
        count = len(top)
        side = [(i+j, i+(j+1)%n, count+i+(j+1)%n, count+i+j)
                for i in (0, 3*n) for j in range(n)]
        w.solid('silver' if layer % 2 == 0 else 'ribbon',
                top+[v-Z*.015 for v in top],
                faces + [tuple(i+count for i in reversed(f)) for f in faces] +
                side[:n] + [tuple(reversed(f)) for f in side[n:]])
        for i in range(0, n, 2):
            w.rod('nickel', edges[i], edges[(i+2)%n], .012, 5)


def telescope():
    """An eighteen-segment orbital observatory unfolding above silver sails. — GPT-6.3 Astra"""
    w = _Lab()
    _shield(w)
    w.part = 'Bus and instrument enclosure'
    w.block('carbon', (0, 0, -.45), (1.51, 1.05, .42))
    w.block('alloy', (0, 0, -.65), (1.33, .96, .11))
    w.block('strut', (0, .1, .09), (.72, .64, 1.24))
    for i in range(6):
        w.box('insulator', ((i-2.5)*.241, -.54, -.45), (.221, .056, .31))
    for side in (-1, 1):
        w.block('carbon', (side*.33, .8, 1.49), (.6, .47, 1.71))
        w.rod('alloy', (side*.59, .74, 1.12), (side*1.17, .55, 2.32), .047)
        w.rod('strut', (0, .1, .18), (side*.68, .5, 1.1), .076)
    for side in (-1, 1):
        w.rod('alloy', (.34*side, -.21, .346), (.976*side, .51, .967), .04)
        w.rod('carbon', (.36*side, -.18, .311), (.413*side, -.18, 1.31), .046)
        w.rod('nickel', (.413*side, -.18, 1.31), (.414*side, .502, 1.305), .035)
    w.block('carbon', (0, -.232, .234), (.517, .096, .514))
    for i in range(6):
        w.box('ribbon', (0, -.281, .061+i*.075), (.452, .045, .043))
    w.part = 'Primary mirror'
    origin = Vector((0, .44, 1.78))
    normal = (-Y+Z*.095).normalized()
    vertical = normal.cross(X)
    for i in range(-2, 3):
        for j in range(-2, 3):
            if abs(i+j)>2 or i == j == 0:
                continue
            off = (X*(i+j*.5)*sqrt(3) + vertical*j*1.5)*.395
            # Tip each gold panel independently toward the secondary.
            p = origin + off + normal*off.length_squared*.084
            axis = (normal - off*.16).normalized()
            u = vertical.cross(axis).normalized()
            v = axis.cross(u)
            rim = [u*sin(-k*tau/6) + v*cos(k*tau/6) for k in range(6)]
            w.loft('carbon', [[p+d*r+axis*z for d in rim]
                              for z, r in ((-.20, .363), (-.16, .395), (0, .395))])
            w.loft('gilt', [[p+d*r+axis*z for d in rim]
                            for z, r in ((0, .384), (.024, .384), (.043, .37))])
            w.loft('gold', [[p+d*.367+axis*z for d in rim] for z in (.043, .049)])
            w.spin('strut', p, axis, [(-.3, .122), (-.20, .214)], 8)
    w.part = 'Baffle and secondary'
    w.spin('carbon', origin, normal, [(-.14, .33), (.18, .28), (.34, .18)], 12)
    w.rod('lens', origin+normal*.33, origin+normal*.36, .132, 16)
    tip = origin+normal*2.37
    for x, y in ((-1.04, -.83), (1.04, -.83), (0, 1.44)):
        foot = origin+X*x+vertical*y+normal*.13
        w.rod('carbon', foot, tip, .032, 8)
        w.rod('nickel', foot, foot.lerp(tip, .122), .047, 8)
        w.rod('nickel', tip.lerp(foot, .35), tip.lerp(foot, .42), .041)
    w.spin('strut', tip, normal, [(-.08, .21), (.11, .21), (.22, .131)], 12)
    w.rod('nickel', tip+normal*.21, tip+normal*.24, .121, 12)
    w.finish()


def _blanket(w, p, u, v, width, height, mat, rng):
    # Wrinkles are short ridges between seams on a padded panel. A single
    # uninterrupted face on the back closes each piece of insulation.
    normal = u.cross(v)
    nx, ny = 9, 6
    vertices, faces = [], []
    for j in range(ny+1):
        for i in range(nx+1):
            x, y = i/nx-.5, j/ny-.5
            if i in (0, nx) or j in (0, ny):
                d = 0.
            else:
                x += rng.uniform(-.028, .028)
                y += rng.uniform(-.039, .039)
                d = rng.uniform(.009, .044)
            k = len(vertices)
            vertices.append(p+u*(width*x)+v*(height*y)+normal*d)
            if i and j:
                faces.extend(((k-nx-2, k-nx-1, k), (k-nx-2, k, k-1)))
    border = [*range(nx), *(j*(nx+1)+nx for j in range(ny)),
              *(ny*(nx+1)+nx-i for i in range(nx)), *(j*(nx+1) for j in range(ny, 0, -1))]
    back = len(vertices)
    vertices.append(p-normal*.066)
    faces.extend((a, back, b) for a, b in zip(border, border[1:]+border[:1]))
    w.solid(mat, vertices, faces)


def lander():
    """Four telescoping legs and an insulated instrument deck. — GPT-6.3 Astra"""
    w, rng = _Lab(), Random(411)
    w.part = 'Descent stage'
    w.spin('strut', (0, 0, 0), Z, [(-.34, 1.13), (.42, 1.13)], 16)
    for level in (-.37, .42):
        w.rod('nickel', Z*level, Z*(level+.048), 1.255, 8)
    w.spin('inconel', (0, 0, 0), Z, [(-.98, .44), (-.91, .44), (-.58, .235),
                                     (-.42, .23), (-.38, .33), (-.26, .33)], 20)
    w.rod('pits', -Z*.985, -Z*.971, .39, 20)
    for n in range(8):
        a = tau*(n+.5)/8
        d = X*cos(a)+Y*sin(a)
        side = Z.cross(d)
        _blanket(w, d*1.184+Z*.04, side, Z, .949, .707, 'insulator' if n%2 else 'polyimide', rng)
        w.rod('nickel', d*1.18+side*.46-Z*.34, d*1.18+side*.46+Z*.42, .019)
        w.box('carbon', d*1.239+Z*.291, (.272, .062, .09), side, Z)
    for n, d in enumerate((X, Y, -X, -Y)):
        w.part = 'Undercarriage %d' % (n+1)
        side = Z.cross(d)
        anchor = d*1.15+Z*.29
        foot = d*2.24-Z*1.42
        knee = foot.lerp(anchor, .38)
        w.rod('strut', anchor, foot, .057, 10)
        w.rod('alloy', anchor, knee, .102, 10)
        w.rod('insulator', anchor.lerp(knee, .14), knee, .111, 10)
        w.rod('carbon', knee, knee.lerp(anchor, .075), .129, 10)
        w.rod('nickel', knee, foot.lerp(knee, .36), .064, 10)
        w.rod('strut', anchor-side*.19, anchor+side*.19, .124, 10)
        w.spin('insulator', foot, Z, [(-.14, .25), (-.056, .336), (0, .337), (.027, .117)], 16)
        w.rod('nickel', foot-Z*.054, foot-Z*.033, .345, 16)
        w.rod('carbon', foot-Z*.016, foot+Z*.092, .094, 10)
        for sign in (-1, 1):
            attach = d*.925+side*(sign*.665)-Z*.269
            pin = knee+side*(sign*.052)
            w.rod('strut', attach, pin, .047, 8)
            w.rod('nickel', attach, attach.lerp(pin, .57), .059, 8)
            w.rod('carbon', attach.lerp(pin, .42), attach.lerp(pin, .46), .073)
            w.rod('alloy', anchor, attach, .031)
        if n == 3:
            for sign in (-1, 1):
                offset = X*(.17*sign)-Y*.16
                w.rod('alloy', anchor+offset, foot+offset, .023)
            for i in range(8):
                c = anchor.lerp(foot, (i+.2)/8)-Y*.16
                w.rod('nickel', c-X*.17, c+X*.17, .019, 5)
    w.part = 'Instruments'
    w.block('cloth', (0, 0, .909), (1.24, 1.29, .912))
    w.block('carbon', (0, -.617, 1.1), (1.246, .129, .406))
    w.block('lens', (0, -.68, 1.095), (1.097, .053, .26))
    for i in range(3):
        w.box('alloy', ((i-1)*.525, -.712, 1.1), (.036, .034, .35))
    _blanket(w, -Y*.683+Z*.675, X, Z, 1.16, .365, 'insulator', rng)
    for sign in (-1, 1):
        w.tank(X*(.838*sign)+Z*.864+Y*.058, Z, .199, .215)
        w.rod('alloy', X*(.838*sign)+Y*.058+Z*1.27, X*(.838*sign)+Y*.058+Z*1.34, .077)
        w.rod('strut', X*(.838*sign)+Y*.058+Z*1.328, X*(.57*sign)+Y*.058+Z*1.328, .033)
    for s in (-1, 1):
        p = X*(s*.776)+Y*.346+Z*.527
        w.rod('alloy', p, p+Z*.703, .034)
        w.rod('alloy', p+Z*.684, p+Z*.684-X*(s*.161), .034)
        for k in range(5):
            w.box('alloy', (s*.598, -.618, .54+k*.153), (.085, .058, .038))
        w.box('strut', (s*.376, -.66, 1.32), (.154, .068, .06))
    w.block('alloy', (0, 0, 1.4), (1.34, 1.15, .153))
    for i in range(6):
        for j in range(5):
            w.box('wafer', ((i-2.5)*.209, (j-2)*.212, 1.48), (.195, .196, .028))
    p = X*.5-Y*.333+Z*1.467
    w.rod('alloy', p, p+Z*.623, .061, 10)
    w.block('ceramic', p+Z*.604, (.452, .313, .238))
    for i in (-1, 1):
        q = p+Z*.604+X*(i*.094)-Y*.149
        w.rod('strut', q, q-Y*.131, .077, 12)
        w.rod('lens', q-Y*.128, q-Y*.137, .055, 12)
    p = Vector((-.48, .24, 1.45))
    axis = Vector((-.33, -.628, .713)).normalized()
    w.rod('strut', p, p+Z*.554, .043)
    p += Z*.5
    w.spin('alloy', p, axis, [(-.063, .122), (.067, .309), (.169, .414), (.193, .414)], 24)
    w.rod('ceramic', p+axis*.19, p+axis*.2, .393, 24)
    w.rod('strut', p, p+axis*.462, .021)
    w.rod('insulator', p+axis*.434, p+axis*.52, .042)
    w.finish()


def _truss(w, a, b, width, bays):
    axis = (b-a).normalized()
    u = axis.orthogonal().normalized()
    v = axis.cross(u)
    rails = [u*cos(i*tau/3)+v*sin(i*tau/3) for i in range(3)]
    for i in range(bays+1):
        p = a.lerp(b, i/bays)
        ring = [p+d*width*(1-.56*i/bays) for d in rails]
        for j in range(3):
            w.rod('alloy', ring[j], ring[j-1], .012, 4)
            if i:
                w.rod('nickel', prev[j], ring[j], .017, 6)
                w.rod('strut', prev[j], ring[j-1], .012, 4)
        prev = ring


def voyager():
    """Ceramic high-gain dish, scan platform and long magnetometer boom. — GPT-6.3 Astra"""
    w = _Lab()
    axis = Vector((.874, -.47, .185)).normalized()
    cross = Z.cross(axis).normalized()
    up = axis.cross(cross)
    centre = -axis*.422
    w.part = 'Equipment bus'
    w.spin('carbon', centre, axis, [(-.309, .731), (.236, .736)], 10)
    for i in range(10):
        d = cross*cos(i*tau/10)+up*sin(i*tau/10)
        u = axis.cross(d)
        p = centre+d*.746
        w.block('insulator' if i%3 else 'cloth', p, (.425, .486, .099), u, axis)
        w.rod('nickel', p+u*.224-axis*.27, p+u*.224+axis*.252, .022)
        w.box('strut', p+d*.055, (.332, .105, .017), u, axis)
    w.rod('nickel', centre+axis*.214, centre+axis*.26, .807, 10)
    w.rod('strut', centre-axis*.257, centre-axis*.34, .778, 10)
    w.part = 'Communications reflector'
    # Concentric rings run up the convex back, around the rim, and
    # back down inside the paraboloid. Keep the aperture concave.
    profile = [(r*r*.182-.074, r) for r in (.32, .53, .77, 1.01, 1.27, 1.48, 1.68)]
    profile += [(r*r*.182, r) for r in (1.68, 1.48, 1.27, 1.01, .77, .53, .32)]
    w.spin('ceramic', (0, 0, 0), axis, profile, 56)
    w.spin('alloy', (0, 0, 0), axis,
           [(.43, 1.682), (.477, 1.701), (.526, 1.688), (.52, 1.641), (.45, 1.64)], 56)
    for i in range(24):
        d = cross*cos(i*tau/24)+up*sin(i*tau/24)
        for a, b in ((.36, .97), (.97, 1.66)):
            w.rod('alloy', d*a+axis*(a*a*.182-.103), d*b+axis*(b*b*.182-.103), .022)
        if i%3 == 0:
            w.rod('strut', centre+d*.602, d*1.31+axis*.226, .033)
    w.spin('strut', (0, 0, 0), axis,
           [(-.24, .359), (.06, .338), (.219, .186), (.365, .117)], 24)
    w.rod('pits', axis*.365, axis*.391, .102, 20)
    for i in range(3):
        d = cross*sin(i*tau/3)+up*cos(i*tau/3)
        for s in (-1, 1):
            q = d*1.529+axis*.436+axis.cross(d)*(.129*s)
            w.rod('strut', q, axis*1.76+d*.162, .019)
            w.rod('nickel', q, q.lerp(axis*1.76+d*.162, .11), .032)
    w.spin('insulator', (0, 0, 0), axis,
           [(1.598, .224), (1.644, .258), (1.782, .226), (1.96, .128)], 20)
    w.rod('nickel', axis*1.952, axis*2.034, .118, 20)
    w.rod('carbon', axis*2.033, axis*2.069, .085, 16)
    for i in range(24):
        d = cross*cos(i*tau/24)+up*sin(i*tau/24)
        p = d*1.657+axis*.518
        w.rod('inconel', p, p+axis*.024, .024)
    w.part = 'Scan platform'
    end = centre+cross*2.877+up*.4
    _truss(w, centre+cross*.73, end, .231, 6)
    w.block('polyimide', end, (.56, .51, .41), cross, up)
    w.block('alloy', end+up*.289, (.409, .137, .48), cross, up)
    for j in (-1, 1):
        p = end+cross*(j*.14)
        w.rod('carbon', p, p+axis*.514, .107, 12)
        w.rod('nickel', p+axis*.398, p+axis*.45, .118, 12)
        w.rod('lens', p+axis*.512, p+axis*.522, .081, 12)
    w.part = 'Finned power modules'
    d = (-cross-up*.53).normalized()
    side = axis.cross(d)
    anchor = centre+d*1.54
    _truss(w, centre+d*.609, anchor, .163, 3)
    for j in range(3):
        origin = anchor + d*(j*.492)
        w.rod('carbon', origin, origin+d*.51, .176, 14)
        w.rod('nickel', origin, origin+d*.034, .2, 14)
        for k in range(10):
            v = axis*cos(tau*k/10)+side*sin(tau*k/10)
            w.box('inconel', origin+d*.246+v*.22, (.392, .121, .022), d, v)
    w.part = 'Sensors'
    d = (-cross+up*.82).normalized()
    end = centre+d*3.992
    _truss(w, centre+d*.613, end, .121, 11)
    for p in (end, end-.65*d):
        w.block('cloth', p, (.17, .216, .178), d, axis)
    for side in (-1, 1):
        axis2 = (-up + cross*(.52*side)).normalized()
        w.rod('alloy', centre+axis2*.655, centre+axis2*2.862, .016, 5)
        w.rod('insulator', centre+axis2*.734, centre+axis2*1.019, .064, 8)
    w.finish()


def _wheel(w, centre, d):
    w.spin('strut', centre, d, [(-.19, .116), (-.21, .327), (-.193, .382), (.187, .382),
                               (.208, .366), (.207, .301), (.133, .295), (.13, .104)], 24)
    w.spin('alloy', centre, d, [(.129, .269), (.137, .263), (.152, .101), (.239, .089)], 18)
    w.rod('insulator', centre+d*.229, centre+d*.252, .072, 12)
    for i in range(18):
        a = tau*i/18
        n = Y*cos(a)+Z*sin(a)
        tangent = d.cross(n)
        for sign in (-1, 1):
            # Two angled steel cleats make one chevron across the wheel.
            axis = (d+tangent*(sign*.42)).normalized()
            w.box('inconel', centre+n*.389+d*(.095*sign), (.21, .037, .04), axis, n)
        if i%3 == 0:
            w.box('nickel', centre+n*.196+d*.18, (.194, .032, .085), n, tangent)
            w.rod('carbon', centre+n*.168+d*.204, centre+n*.168+d*.232, .021)
    w.rod('carbon', centre-d*.318, centre-d*.118, .154, 12)


def rover():
    """Six wheels, two hinged rockers, a stowed drill and stereo mast. — GPT-6.3 Astra"""
    from mathutils import Matrix
    w, rng = _Lab(), Random(823)
    w.part = 'Thermal bus'
    w.block('strut', (0, 0, .859), (1.49, 2.64, .504))
    w.block('cloth', (0, -.12, 1.141), (1.65, 2.567, .23))
    w.block('nickel', (0, -.102, 1.26), (1.736, 2.625, .115))
    for i in range(5):
        y = (i-2)*.501-.128
        w.box('ceramic', (0, y, 1.327), (1.639, .471, .048))
        for j in (-1, 1):
            w.box('strut', (j*.693, y, 1.359), (.036, .36, .027))
    for sign in (-1, 1):
        w.part = 'Rocker %d' % sign
        d = X*sign
        for k in range(4):
            c = d*.768+Y*(k*.62-.984)+Z*.863
            _blanket(w, c, Y*sign, Z, .593, .443, 'polyimide' if k == 2 else 'insulator', rng)
            w.rod('nickel', c+Y*.3+Z*.221, c+Y*.3-Z*.218, .024)
        # At rest the three axles on each side lie on one plane.
        mount = d*1.09+Z*.968-Y*.229
        joint = d*1.09+Y*.76+Z*.847
        w.rod('strut', mount-d*.456, mount, .131, 12)
        w.rod('nickel', mount, joint, .073, 8)
        for k in range(3):
            wheel = d*1.33+Y*((k-1)*1.403)+Z*.408
            _wheel(w, wheel, d)
            pivot = mount if k == 0 else joint
            axle = wheel-d*.263
            bend = axle+Y*(.18 if k == 0 else -.12)+Z*.373
            w.rod('strut', axle, bend, .098, 8)
            w.rod('alloy', bend, pivot, .081, 8)
            w.rod('carbon', bend+d*.055, pivot+d*.055, .038, 8)
            w.rod('nickel', bend-d*.083, bend+d*.09, .092, 10)
            w.rod('carbon', axle, axle+Z*.15, .129, 10)
        for p in (mount, joint):
            w.rod('strut', p-d*.116, p+d*.143, .168, 12)
            w.rod('nickel', p+d*.139, p+d*.179, .111, 12)
            w.rod('inconel', p+d*.175, p+d*.21, .047, 8)
    w.part = 'Wiring and payload'
    for i in range(3):
        w.block('cloth', ((i-1)*.414, .241, 1.41), (.398, .294, .139))
        w.block('alloy', ((i-1)*.414, .241, 1.484), (.337, .221, .038))
        w.box('strut', ((i-1)*.414, .13, 1.409), (.187, .084, .059))
    w.block('strut', (-.211, -.896, 1.401), (.599, .488, .095))
    for i in range(6):
        w.box('nickel', (-.211, -1.074+i*.071, 1.452), (.531, .046, .048))
    for side in (-1, 1):
        for j in range(5):
            y = (j-2)*.501-.128
            w.rod('inconel', (side*.779, y, 1.341), (side*.779, y, 1.366), .032, 8)
        for i in range(3):
            x = .646+i*.052
            w.rod('insulator' if i==1 else 'carbon', (side*x, -.617, 1.38), (side*x, .592, 1.38), .022)
        for y in (-.534, .082, .548):
            w.box('alloy', (side*.698, y, 1.398), (.184, .037, .033))
    w.part = 'Mast and forward optics'
    origin = Vector((.471, -.847, 1.36))
    head = origin+Z*1.044
    w.rod('strut', origin, head, .087, 12)
    w.rod('ceramic', origin+Z*.115, head-Z*.22, .113, 12)
    w.rod('nickel', origin-X*.18, origin+X*.186, .151, 12)
    w.rod('insulator', head-Z*.354, head-Z*.276, .126, 12)
    w.block('cloth', head, (.74, .41, .302))
    w.block('strut', head-Y*.191, (.712, .091, .274))
    w.block('ceramic', head+Z*.159, (.834, .546, .063))
    for side in (-1, 1):
        q = head+X*(side*.235)
        w.rod('nickel', q-Y*.226, q-Y*.285, .112, 14)
        w.rod('carbon', q-Y*.27, q-Y*.353, .092, 14)
        w.rod('lens', q-Y*.346, q-Y*.361, .066, 14)
        w.rod('alloy', q+Z*.187, q+Z*.257, .052)
        w.rod('carbon', q-X*(side*.146)-Y*.233, q-X*(side*.146)-Y*.286, .041, 8)
    w.part = 'Radio and radiator'
    p = Vector((-.389, -.09, 1.347))
    q = p+Z*.426
    n = Vector((.114, -.491, .62)).normalized()
    w.rod('strut', p, q, .087)
    w.spin('alloy', q, n, [(-.145, .18), (-.034, .396), (.032, .396)], 8)
    w.rod('ceramic', q+n*.031, q+n*.053, .385, 8)
    w.rod('strut', (-.527, .676, 1.334), (-.527, .676, 2.178), .024)
    w.rod('ceramic', (-.527, .676, 1.738), (-.527, .676, 2.013), .065)
    axis = (Y+Z*.43).normalized()
    p = Vector((0, .702, 1.302))
    w.rod('inconel', p, p+axis*.995, .227, 12)
    for i in range(10):
        v = X*cos(tau*i/10)+axis.cross(X)*sin(tau*i/10)
        w.box('alloy', p+v*.283+axis*.52, (.834, .218, .03), axis, v)
    w.part = 'Sampling arm'
    pivots = [Vector(p) for p in ((-.56, -1.38, 1.12), (.572, -1.579, 1.026),
                                  (.042, -1.762, .788), (-.411, -1.819, .885))]
    for a, b in zip(pivots, pivots[1:]):
        w.rod('strut', a, b, .084, 8)
        w.rod('cloth', a.lerp(b,.13), a.lerp(b,.82), .096, 8)
        w.rod('alloy', a-Y*.09, b-Y*.09, .026)
    for q in pivots:
        w.rod('strut', q-Y*.12, q+Y*.102, .14, 12)
        w.rod('insulator', q-Y*.141, q-Y*.115, .108, 12)
    q = pivots[-1]
    w.rod('nickel', q-Z*.219, q+Z*.248, .188, 10)
    w.rod('carbon', q-Z*.366, q-Z*.166, .087, 8)
    w.rod('alloy', q-Z*.45, q-Z*.36, .042)
    turn = Matrix.Rotation(-.53, 3, 'Z')
    for vertices, _ in w.meshes.values():
        for vertex in vertices:
            vertex[:] = turn @ vertex
    w.finish()


def capsule():
    """An orbital sample return vehicle above its expendable service section. — GPT-6.3 Astra"""
    w, rng = _Lab(), Random(813)
    axis = Vector((.68, -.191, .709)).normalized()
    right = Vector((-.21, -.976, -.06))
    up = axis.cross(right).normalized()
    right = up.cross(axis)

    def radial(a):
        return right*cos(a)+up*sin(a)

    w.part = 'Service section'
    w.spin('strut', (0, 0, 0), axis, [(-1.983, .777), (-1.885, .949), (-.518, .952),
                                      (-.441, .913), (-.305, .631), (-.18, .643)], 24)
    for i in range(12):
        d = radial(i*tau/12)
        tangent = axis.cross(d)
        p = d*.966-axis*1.151
        if i%3:
            w.block('cloth', p, (.48, 1.26, .062), tangent, axis)
            for j in range(4):
                w.box('silver', p+axis*((j-1.5)*.295)+d*.044, (.44, .278, .021), tangent, axis)
            w.box('nickel', p+tangent*.15+d*.068, (.032, 1.147, .031), tangent, axis)
        else:
            _blanket(w, p, tangent, axis, .451, 1.247, 'insulator', rng)
            w.block('strut', p+d*.045, (.309, .419, .05), tangent, axis)
            for j in range(6):
                w.box('alloy', p+d*.08+axis*((j-2.5)*.06), (.274, .028, .032), tangent, axis)
        w.rod('strut', p+tangent*.255-axis*.715, p+tangent*.255+axis*.65, .032)
        if i%3 == 1:
            w.block('carbon', p-axis*.641+d*.04, (.304, .27, .211), tangent, axis)
            for side in (-1, 1):
                t = p-axis*.639+tangent*(.078*side)+d*.142
                w.rod('inconel', t, t+d*.119, .068, 10)
                w.rod('pits', t+d*.11, t+d*.121, .055, 10)
    for h in (-1.903, -.518):
        w.rod('nickel', axis*h, axis*(h+.066), 1.02, 32)
    w.spin('inconel', (0, 0, 0), axis, [(-2.74, .494), (-2.694, .506),
            (-2.38, .383), (-2.216, .272), (-2.115, .22), (-1.89, .273)], 24)
    for i in range(4):
        d = radial(tau*i/4+.231)
        w.rod('insulator', d*.69-axis*1.88, d*.69-axis*2.164, .145, 12)
        w.rod('carbon', d*.69-axis*2.144, d*.69-axis*2.311, .074, 10)
    for i in range(5):
        h = -2.67+i*.057
        w.rod('strut', axis*h, axis*(h+.02), .507-i*.019, 28)
    w.part = 'Solar wings'
    for side in (-1, 1):
        d = up*side
        p = d*1.254-axis*1.012
        w.rod('strut', p-d*.439, p+d*.678, .079, 12)
        w.rod('alloy', p-d*.18, p+d*.054, .143, 12)
        for i in range(2):
            q = p+d*(.762+i*.82)
            w.block('nickel', q, (.927, .785, .066), axis, up)
            for k in (-1, 1):
                for j in range(5):
                    w.box('wafer', q+axis*(k*.213)+up*((j-2)*.147)+right*.045,
                          (.402, .133, .044), axis, up)
            for k in (-1, 1):
                w.rod('insulator', q+axis*(k*.344)-d*.417, q+axis*(k*.344)-d*.365, .039)
    w.part = 'Folded heat shield'
    w.spin('carbon', (0, 0, 0), axis, [(-.364, .75), (-.246, 1.094), (-.161, 1.227), (.041, 1.195)], 40)
    for i in range(20):
        a = tau*i/20
        # Folded outer leaves overlap the curved ablative shield.
        rings = []
        for z, r in ((-.263, 1.095), (-.145, 1.258), (.045, 1.273), (.144, 1.216)):
            rings.append([radial(a+k*.148)*(r+b)+axis*z
                          for k, b in ((-1, -.045), (-1, .017), (1, .017), (1, -.045))])
        w.loft('strut' if i%4 else 'inconel', rings)
        d = radial(a)
        w.rod('nickel', d*1.263, d*1.263+axis*.083, .023)
    w.part = 'Return module'
    w.spin('nickel', (0, 0, 0), axis, [(.107, 1.192), (.185, 1.204), (.224, 1.139)], 40)
    w.spin('carbon', (0, 0, 0), axis, [(.188, 1.145), (1.284, .599), (1.489, .475)], 40)
    for i in range(16):
        a = tau*i/16
        rings = []
        for z, r in ((.218, 1.172), (.274, 1.179), (1.236, .694), (1.341, .603)):
            rings.append([radial(a+k*.191)*(r+b)+axis*z
                          for k, b in ((-1, -.066), (-1, .007), (1, .007), (1, -.066))])
        w.loft('cloth' if i%4 == 1 else 'ceramic', rings)
        d = radial(a)
        tangent = axis.cross(d)
        slope = (axis-.5*d).normalized()
        out = tangent.cross(slope)
        p = d*.883+axis*.812
        for h in (-.533, .531):
            c = p+slope*h
            w.rod('alloy', c-out*.021, c+out*.043, .026)
        if i%4 == 0:
            w.block('strut', p, (.272, .34, .063), tangent, slope)
            w.block('lens', p+out*.036, (.193, .256, .039), tangent, slope)
        if i%2:
            q = p-slope*.417
            w.box('carbon', q, (.176, .053, .068), tangent, slope)
            w.box('inconel', q+slope*.079, (.174, .032, .064), tangent, slope)
    w.rod('strut', axis*1.316, axis*1.498, .631, 32)
    w.rod('nickel', axis*1.49, axis*1.532, .642, 32)
    w.rod('carbon', axis*1.522, axis*1.581, .537, 32)
    w.rod('alloy', axis*1.577, axis*1.616, .424, 28)
    w.rod('insulator', axis*1.611, axis*1.639, .277, 20)
    for i in range(12):
        p = axis*1.559+radial(tau*i/12)*.511
        w.rod('nickel', p, p+axis*.047, .043, 8)
    w.finish()
