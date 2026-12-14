# The observatory generator calls build() to make the library's working armillary
# in Blender. The sky, chart and solar arm turn on three sleeves of the same
# spindle, so their rates can diverge without disconnecting. — GPT-6.3 Astra
from math import cos, pi, radians, sin, tau

from mathutils import Vector
from studio import ball, box, hoop, lathe, mesh, rod, tube


CENTRE = Vector((0, 1.77, 0))
UP = Vector((0, 1, 0))
# The brass limb is set obliquely on the left of the desk. Keep it open to the
# visitor while showing the depth of the enamel and the cast rim.
FRONT = Vector((sin(radians(10)), 0, cos(radians(10))))
RIGHT = UP.cross(FRONT)
POLE = UP * cos(radians(24)) + RIGHT * sin(radians(24))
EAST = POLE.cross(FRONT)
MOTION = {name: (tuple(CENTRE), tuple(POLE)) for name in ('sky', 'atlas', 'solar')}


def build() -> None:
    _instrument_stand()
    _meridian()
    _ecliptic()
    _celestial_chart()
    _solar_arm()


def _instrument_stand() -> None:
    foot = Vector((0, 0, 0))
    lathe('ebony', foot, UP, [
        (0, .414), (.023, .421), (.037, .465), (.054, .48), (.079, .48),
        (.101, .469), (.112, .446), (.137, .445), (.157, .41),
        (.166, .374), (.176, .365), (.185, .364), (.193, .304),
    ], n=80)
    for height, radius, width in ((.035, .46, .013), (.095, .469, .013),
                                  (.151, .411, .012), (.179, .359, .012)):
        hoop('gold', UP * height, UP, radius, width, n=72, sides=8)
    lathe('bronze', foot, UP, [
        (.175, .332), (.192, .347), (.209, .337), (.22, .292), (.241, .245),
        (.271, .208), (.286, .205), (.295, .217), (.31, .215),
        (.319, .187), (.343, .176), (.372, .124), (.40, .102),
        (.537, .098), (.559, .121), (.594, .128), (.604, .169),
        (.624, .174), (.639, .152), (.656, .147), (.714, .135),
        (.757, .151), (.774, .16), (.791, .14), (.802, .10),
    ], n=56)
    lathe('blue', foot, UP, [
        (.341, .134), (.373, .164), (.408, .174), (.445, .166),
        (.478, .147), (.508, .116), (.538, .111), (.555, .125),
    ])
    for height, radius, width in ((.202, .33, .013), (.301, .206, .018),
                                  (.348, .169, .014), (.55, .12, .015),
                                  (.601, .157, .014), (.646, .15, .013)):
        hoop('gold', UP * height, UP, radius, width, n=52, sides=8)
    for i in range(12):
        d = _radial(FRONT, RIGHT, i * tau/12)
        tube('gold', [UP*y + d*r for y, r in [
            (.344, .14), (.37, .164), (.405, .174), (.44, .168),
            (.476, .148), (.506, .119), (.536, .112), (.552, .123),
        ]], .009, sides=6)
        ball('gold', UP*.126 + d*.444, .014, n=8)
    for sign in (-1, 1):
        # A cast rising scroll meets the underside of the scale on either side.
        rail = [UP*y + RIGHT*(sign*x) for x, y in [
            (.1, .652), (.175, .673), (.229, .711), (.248, .751),
            (.244, .782), (.221, .802), (.189, .8), (.174, .78),
        ]]
        tube('gold', rail, .023, sides=10)
        ball('bronze', rail[-1], .033, n=14)
    _jewel(UP*.694 + FRONT*.136, FRONT, UP, .052)


def _meridian() -> None:
    # A divided outer scale, read against the two gold beads on the inner cage.
    lathe('bronze', CENTRE, FRONT, [
        (-.044, .929), (-.036, .914), (.034, .914), (.046, .927),
        (.046, .978), (.034, .991), (-.036, .991), (-.044, .98),
    ], closed=True, n=128)
    lathe('gold', CENTRE, FRONT, [
        (.044, .921), (.049, .924), (.049, .98), (.044, .983),
    ], closed=True, n=128)
    for radius in (.917, .987):
        hoop('gold', CENTRE+FRONT*.035, FRONT, radius, .009, n=112, sides=8)
    hoop('blue', CENTRE, FRONT, .99, .012, n=112, sides=8)
    for i in range(180):
        radial = _radial(UP, RIGHT, i*tau/180)
        length = .046 if i % 5 == 0 else .027 if i % 2 == 0 else .015
        box('ebony', CENTRE+radial*(.928+length*.5)+FRONT*.049,
            (.012 if i % 5 == 0 else .007, length, .004), up=radial, front=FRONT)
    for i in (0, 45, 135):
        d = _radial(UP, RIGHT, i*tau/180)
        p = CENTRE+d*.952+FRONT*.042
        _jewel(p, FRONT, d, .048)
    rod('gold', CENTRE-POLE*.962, CENTRE+POLE*.962, .018, n=20)
    for sign in (-1, 1):
        end = sign * POLE
        lathe('bronze', CENTRE, end, [
            (.789, .038), (.856, .038), (.87, .055), (.884, .055),
            (.9, .077), (.993, .077), (1.004, .088), (1.023, .088),
            (1.038, .062), (1.058, .051), (1.066, .036),
        ], n=30)
        for distance, radius in ((.894, .074), (1.014, .088), (1.054, .049)):
            hoop('gold', CENTRE+end*distance, end, radius, .01, n=28, sides=8)
        _jewel(CENTRE+end*.957+FRONT*.064, FRONT, end, .063)
    ball('gold', CENTRE-POLE*1.069, (.05, .055, .05), axis=POLE, n=20)
    rod('bronze', CENTRE+POLE*1.042, CENTRE+POLE*1.178, .026, n=18)
    crest = CENTRE + POLE * 1.153
    hoop('bronze', crest, FRONT, .085, .01, n=40, sides=8)
    _rose(crest, FRONT, POLE, .135, 'gold', 'fixed')
    _jewel(crest+FRONT*.012, FRONT, POLE, .042)


def _ecliptic() -> None:
    # The gilded zodiac sash meets the narrow perpendicular rim at two studs.
    # Both stand well clear of the solar arm even when counter-rotating.
    traverse = _radial(EAST, FRONT, radians(30))
    rib = traverse.cross(POLE)
    axis = _radial(POLE, traverse, radians(26))
    node = axis.cross(rib)
    lathe('blue', CENTRE, axis, [
        (-.059, .789), (-.052, .78), (.052, .78), (.059, .789),
        (.059, .811), (.05, .816), (-.05, .816), (-.059, .811),
    ], n=112, closed=True, part='sky')
    for sign in (-1, 1):
        edge = CENTRE+axis*(.057*sign)
        hoop('gold', edge, axis, .802, .016, n=112, sides=10, part='sky')
        hoop('gold', edge, axis, .783, .007, n=112, sides=6, part='sky')
        lathe('bronze', CENTRE, POLE*sign, [
            (.683, .03), (.692, .043), (.71, .05), (.768, .046),
            (.778, .063), (.804, .063), (.813, .046),
        ], n=28, part='sky')
        hoop('gold', CENTRE+POLE*(sign*.79), POLE, .063, .01, n=24, sides=8, part='sky')
        d = node * sign
        rod('gold', CENTRE+d*.721, CENTRE+d*.794, .035, n=16, part='sky')
        _jewel(CENTRE+d*.81, d, axis, .053, 'sky')
    lathe('gold', CENTRE, rib, [
        (-.021, .735), (-.014, .725), (.014, .725), (.021, .735),
        (.021, .745), (.014, .755), (-.014, .755), (-.021, .745),
    ], n=104, closed=True, part='sky')
    hoop('bronze', CENTRE, rib, .752, .008, n=104, sides=8, part='sky')
    for i in range(48):
        d = _radial(node, rib, i*tau/48)
        if i % 4 == 0 and i not in (0, 24):
            _rose(CENTRE+d*.816, d, axis, .05, 'star', 'sky')
        elif i % 2 == 1:
            ball('gold', CENTRE+d*.815, .0095, n=8, part='sky')
        elif i % 4 == 2:
            box('gold', CENTRE+d*.814, (.024, .024, .008),
                up=(axis+axis.cross(d)).normalized(), front=d, part='sky')


def _celestial_chart() -> None:
    ball('blue', CENTRE, .298, n=64, axis=POLE, part='atlas')
    for sign in (-1, 1):
        end = POLE * sign
        lathe('bronze', CENTRE, end, [
            (.277, .105), (.29, .098), (.301, .073), (.311, .063),
            (.321, .043), (.339, .035), (.342, .029),
        ], n=28, part='atlas')
        hoop('gold', CENTRE+end*.29, POLE, .091, .009, n=36, sides=8, part='atlas')
        hoop('gold', CENTRE+end*.151, POLE, .257, .003, n=64, sides=6, part='atlas')
    hoop('gold', CENTRE, POLE, .298, .006, n=80, sides=8, part='atlas')
    # Enamel star chart. Place the joining wires on the surface, not as chords
    # through the globe, so even a grazing camera can see the constellations.
    for rotation, sign in ((0, 1), (75, -1), (183, 1), (256, -1)):
        chart = [
            (-45, 8), (-27, 27), (-9, 15), (9, 18),
            (24, 35), (50, 29), (67, 6), (93, 15),
        ]
        stars = []
        for lon, lat in chart:
            radial = _radial(FRONT, EAST, radians(lon+rotation))
            stars.append(_radial(radial, POLE, radians(lat*sign)))
        wire = []
        for a, b in zip(stars, stars[1:]):
            wire.extend(CENTRE + a.lerp(b, i/5).normalized()*.299 for i in range(5))
        wire.append(CENTRE+stars[-1]*.299)
        tube('gold', wire, .0035, sides=6, part='atlas')
        for i, ray in enumerate(stars):
            if i in (1, 4):
                _rose(CENTRE+ray*.298, ray, POLE, .033 if i == 1 else .025, 'gold', 'atlas')
            ball('star', CENTRE+ray*.297, .01 if i == 1 else .006, n=8, part='atlas')


def _solar_arm() -> None:
    lathe('gold', CENTRE, -POLE, [
        (.351, .034), (.36, .05), (.408, .05), (.422, .066),
        (.436, .059), (.443, .038), (.455, .027),
    ], n=30, part='solar')
    arm = _radial(EAST, FRONT, radians(-35))
    for sign, height, radius, finish in [(1, .116, .106, 'gold'), (-1, -.076, .075, 'glass')]:
        radial = arm * sign
        path = [(0, -.388), (.193, -.383), (.314, -.352),
                (.397, -.306), (.466, -.237), (.497, -.166), (.508, -.085)]
        tube('bronze', [CENTRE+POLE*h+radial*r for r, h in path],
             .016, sides=12, part='solar')
        body = CENTRE+radial*.508+POLE*height
        rod('gold', CENTRE+radial*.508-POLE*.12, body, .013, n=12, part='solar')
        ball(finish, body, radius, n=28, axis=POLE, part='solar')
        lathe('bronze', body, POLE, [
            (radius-.012, .042), (radius+.001, .034), (radius+.009, .017),
            (radius+.025, .01),
        ], n=14, part='solar')
        ball('gold', body+POLE*(radius+.026), .014, n=12, part='solar')
        hoop('gold' if sign < 0 else 'bronze', body, POLE,
             radius, .007, n=36, sides=8, part='solar')
        if sign > 0:
            hoop('star', body, POLE, radius*.935, .004,
                 n=36, sides=6, part='solar')
            for direction in (-1, 1):
                hoop('bronze', body+POLE*(direction*.056), POLE,
                     .09, .004, n=32, sides=6, part='solar')


def _jewel(p: Vector, normal: Vector, up: Vector, size: float, part: str = 'fixed') -> None:
    rod('bronze', p-normal*.009, p+normal*.008, size, end=size*.93, n=24, part=part)
    c = p + normal*.012
    hoop('gold', c, normal, size*.795, size*.126, n=24, sides=8, part=part)
    ball('objective', c, (size*.73, size*.405, size*.73), n=18, axis=normal, part=part)
    _rose(c+normal*(size*.34), normal, up, size*.49, 'star', part)


def _rose(p: Vector, normal: Vector, up: Vector, size: float, finish: str, part: str) -> None:
    right = up.cross(normal).normalized()
    up = normal.cross(right)
    points = [p + normal*size*.21, p - normal*size*.32]
    faces = []
    for i in range(16):
        radius = 1 if i % 4 == 0 else .59 if i % 2 == 0 else .24
        points.append(p + _radial(right, up, i*tau/16)*(size*radius))
        j, k = 2+i, 2+((i+1) % 16)
        faces.extend([(0, j, k), (1, k, j)])
    mesh(finish, points, faces, part=part)


def _radial(u: Vector, v: Vector, angle: float) -> Vector:
    return u*cos(angle) + v*sin(angle)


# A spell winds the outer dial, carrying the star chart a little way with
# it. The two weights swing back under their own momentum before settling.
CAST = {
    'sky': [(0, 0), (5, -.07), (19, 3.61), (38, tau+.086), (49, tau-.017), (60, tau)],
    'atlas': [(0, 0), (9, .031), (27, .234), (43, -.052), (60, 0)],
    'solar': [(0, 0), (7, .134), (22, -1.38), (41, .189), (53, -.026), (60, 0)],
}
