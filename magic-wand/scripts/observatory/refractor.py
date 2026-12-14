"""Build the observatory's brass refractor in Blender.

The workshop calls build() after preparing the scene. Only the optical
assembly and altitude hand turn about the axle specified in MOTION.
"""
from math import cos, radians, sin, tau

from mathutils import Vector

from studio import ball, box, hoop, lathe, mesh, rod, tube

HINGE = Vector((0, 1.7, 0))
VERTICAL = Vector((0, 1, 0))
OPTICAL = Vector((-.81, .46, .39)).normalized()
AXLE = OPTICAL.cross(VERTICAL).normalized()
CROWN = AXLE.cross(OPTICAL)
FACE = -AXLE
HORIZON = VERTICAL.cross(AXLE)
MOTION = {'elevation': (tuple(HINGE), tuple(AXLE))}
MOVING = 'elevation'


def build() -> None:
    _optical_tube()
    _objective_cell()
    _drawtube()
    _finder()
    _altitude_bearing()
    _tripod()


def _optical_tube() -> None:
    # Keep stretches of uninterrupted polished brass between the turned
    # collars, so the moving reflection reads across the whole instrument.
    lathe('bronze', HINGE, OPTICAL, [
        (-.987, .129), (-.96, .155), (-.94, .163), (-.895, .163),
        (-.877, .178), (-.856, .182), (-.31, .196), (.54, .205),
        (.74, .212), (.794, .224), (.89, .224),
    ], n=64, part=MOVING, ao=1.16)
    _optical_band('gold', -.887, -.825, .191)
    _optical_band('gold', -.797, -.785, .187)
    _optical_band('gold', .463, .476, .212)
    _optical_band('gold', .500, .541, .217)

    # A pair of brass straps grip the enamel-lined central saddle.
    _optical_band('blue', -.209, .214, .211)
    for base in (-.2, .138):
        _optical_band('steel', base - .012, base + .074, .215)
        _optical_band('gold', base, base + .062, .23)
        _optical_band('bronze', base + .024, base + .039, .233)
    for sign in (-1, 1):
        box('bronze', HINGE + FACE * (.205 * sign), (.403, .115, .055),
            up=CROWN, front=FACE * sign, bevel=.020, part=MOVING)
        for axial in (-.17, .17):
            rod('gold', _barrel(axial, .224 * sign), _barrel(axial, .248 * sign),
                .031, n=8, part=MOVING)


def _objective_cell() -> None:
    # The forepiece has a hollow lip and a dark inner seat. The convex
    # surface reaches just shy of the rim without exposing its back.
    lathe('gold', HINGE, OPTICAL, [
        (.64, .207), (.663, .223), (.71, .234), (.726, .244),
        (.733, .257), (.753, .26), (.775, .252), (.806, .249),
        (.836, .257), (.84, .266), (.861, .275), (.901, .271),
    ], n=64, part=MOVING)
    _optical_band('blue', .872, 1.064, .273)
    for base in (.864, 1.041):
        _optical_band('gold', base, base + .024, .284)
    _damascene()
    lathe('bronze', HINGE, OPTICAL, [
        (1.052, .259), (1.081, .276), (1.166, .285), (1.194, .291),
        (1.211, .284), (1.211, .249), (1.145, .232), (1.145, .001),
        (1.052, .001),
    ], closed=True, n=72, part=MOVING, ao=1.16)
    _optical_band('gold', 1.083, 1.103, .286)
    lathe('steel', HINGE, OPTICAL, [
        (1.139, .258), (1.213, .271), (1.287, .265), (1.286, .248),
        (1.246, .233), (1.223, .232), (1.181, .205), (1.161, .177),
        (1.153, .001), (1.139, .001),
    ], closed=True, n=72, part=MOVING, ao=.55)
    lathe('gold', HINGE, OPTICAL, [
        (1.174, .286), (1.183, .298), (1.208, .301), (1.218, .295),
        (1.239, .295), (1.249, .304), (1.281, .304), (1.299, .292),
        (1.300, .271), (1.294, .256), (1.281, .252), (1.262, .268),
        (1.174, .273),
    ], n=80, closed=True, part=MOVING)
    hoop('bronze', _barrel(1.229), OPTICAL, .294, .0055, n=64, sides=6, part=MOVING)
    hoop('bronze', _barrel(1.265), OPTICAL, .241, .004, n=64, sides=6, part=MOVING)
    for i in range(8):
        center = _barrel(1.299) + _radial(i * tau / 8) * .279
        ball('bronze', center, (.012, .005, .012), n=10, axis=OPTICAL, part=MOVING)
    radius = .246
    ball('objective', _barrel(1.23), (radius, .24 * radius, radius),
         axis=OPTICAL, n=64, part=MOVING)


def _damascene() -> None:
    # Twin looping gold wires frame the twelve gold stars in the deep
    # blue enamel. They follow the curvature of the objective cell.
    for sign in (-1, 1):
        sweep = []
        for i in range(192):
            angle = i * tau / 192
            axial = .9645 + sign * (.028 + .029 * cos(12 * angle))
            sweep.append(_barrel(axial) + _radial(angle) * .274)
        tube('gold', sweep, .005, closed=True, sides=6, part=MOVING)
    for i in range(12):
        radius = _radial(i * tau / 12)
        _compass_star(_barrel(.9645) + radius * .273, radius, OPTICAL, .039, .044)


def _drawtube() -> None:
    # Focus rack, graduated drawtube and rounded ebony eyecup.
    lathe('gold', HINGE, OPTICAL, [
        (-1.14, .102), (-1.136, .121), (-1.116, .121), (-1.098, .112),
        (-1.085, .113), (-1.034, .145), (-1.018, .151), (-.975, .151),
        (-.953, .165), (-.944, .174), (-.918, .174), (-.91, .156),
    ], n=44, part=MOVING)
    _optical_band('steel', -1.024, -.987, .153)
    lathe('bronze', HINGE, OPTICAL, [
        (-1.49, .086), (-1.486, .099), (-1.455, .1), (-1.429, .091), (-1.123, .091),
    ], n=40, part=MOVING)
    for i in range(4):
        _optical_band('gold', -1.38 + .063 * i, -1.369 + .063 * i, .094)
    _optical_band('gold', -1.501, -1.453, .114)
    _optical_band('blue', -1.59, -1.493, .096)
    lathe('ebony', HINGE, OPTICAL, [
        (-1.67, .099), (-1.664, .116), (-1.644, .128), (-1.624, .127),
        (-1.6, .106), (-1.578, .1), (-1.558, .089), (-1.558, .038),
        (-1.621, .041), (-1.657, .066),
    ], n=44, closed=True, part=MOVING)
    ball('blue', _barrel(-1.604), (.057, .018, .057), n=20, axis=OPTICAL, part=MOVING)
    _optical_band('gold', -1.59, -1.564, .108)
    box('steel', _barrel(-1.249, height=-.092), (.05, .029, .362),
        up=CROWN, front=OPTICAL, bevel=.006, part=MOVING)
    spindle = _barrel(-1.082, height=-.119)
    rod('bronze', spindle - .144 * FACE, spindle + .16 * FACE, .035, n=20, part=MOVING)
    for side in (-FACE, FACE):
        _milled_wheel(spindle + .161 * side, side, .077)


def _finder() -> None:
    # An offset, parallel finderscope with its own two adjustable rings.
    center = HINGE + CROWN * .35
    for axial in (-.735, -.334):
        _optical_band('gold', axial - .022, axial + .022, .203)
        rod('bronze', _barrel(axial, height=.18), _barrel(axial, height=.291),
            .046, end=.022, n=16, part=MOVING)
        _optical_band('gold', axial - .025, axial + .025, .079, origin=center, segments=28)
    lathe('blue', center, OPTICAL, [
        (-1.018, .037), (-.944, .039), (-.917, .05), (-.885, .059),
        (-.348, .061), (-.235, .065), (-.19, .07),
    ], n=32, part=MOVING)
    for axial, width, radius in [(-1.034, .038, .048), (-.915, .035, .065), (-.257, .11, .077)]:
        _optical_band('gold', axial, axial + width, radius, origin=center, segments=28)
    _optical_band('steel', -.167, -.143, .064, origin=center, segments=28)
    ball('glass', center - OPTICAL * .144, (.054, .009, .054),
         axis=OPTICAL, n=24, part=MOVING)


def _altitude_bearing() -> None:
    # Twin fork castings rise around the saddle. The altitude drum stays
    # on the fork, while the two-pointed hand follows the telescope.
    for side in (FACE, AXLE):
        for direction in (-1, 1):
            path = []
            for i in range(16):
                u = i / 15
                height = 1.192 + .408 * u
                depth = .102 + .202 * (1 - (1 - u) ** 3)
                width = .079 + .042 * sin(u * tau / 2)
                path.append(VERTICAL * height + side * depth + HORIZON * (direction * width))
            tube('bronze', path, .043, sides=14, ao=1.17)
            tube('gold', [point + side * .037 for point in path[4:]], .009, sides=8)
        lathe('steel', HINGE, side,
              [(.212, .075), (.263, .075), (.263, .095), (.323, .095)], n=32)
        lathe('bronze', HINGE, side, [
            (.259, .124), (.269, .149), (.285, .161), (.321, .16),
            (.345, .151), (.36, .149),
        ], n=48)
        hoop('gold', HINGE + side * .332, side, .153, .011, n=48, sides=8)
    _milled_wheel(HINGE + AXLE * .373, AXLE, .126, part='fixed')
    lathe('blue', HINGE, FACE, [(.351, .143), (.37, .143), (.376, .13)], n=52)
    hoop('gold', HINGE + FACE * .369, FACE, .144, .007, n=56, sides=8)
    for i in range(36):
        angle = i * tau / 36
        radial = HORIZON * cos(angle) + VERTICAL * sin(angle)
        length = .034 if i % 3 == 0 else .017
        center = HINGE + FACE * .377 + radial * (.131 - length / 2)
        box('gold', center, (.008, length, .005), up=radial, front=FACE)
    _compass_star(HINGE + FACE * .383, FACE, OPTICAL, .123, .074)
    lathe('gold', HINGE, FACE,
          [(.365, .034), (.397, .045), (.408, .045), (.416, .03)], n=20, part=MOVING)
    ball('glass', HINGE + FACE * .415, (.029, .014, .029), n=16, axis=FACE, part=MOVING)


def _tripod() -> None:
    origin = Vector((0, 0, 0))
    lathe('bronze', origin, VERTICAL, [
        (.956, .082), (.988, .134), (1.039, .195), (1.047, .231),
        (1.085, .23), (1.105, .206), (1.125, .202), (1.148, .176),
        (1.183, .166), (1.215, .189), (1.246, .183), (1.258, .128),
    ], n=52)
    lathe('blue', origin, VERTICAL, [(1.087, .213), (1.131, .213)], n=48)
    for height, radius in ((1.048, .23), (1.09, .218), (1.133, .213), (1.196, .179)):
        hoop('gold', VERTICAL * height, VERTICAL, radius, .009, n=48, sides=8)
    for i in range(36):
        angle = i * tau / 36
        radial = Vector((cos(angle), 0, sin(angle)))
        box('gold', radial * .213 + VERTICAL * 1.11, (.007, .028 if i % 3 == 0 else .014, .006),
            front=radial)
    lathe('bronze', origin, VERTICAL, [
        (.196, .006), (.251, .045), (.258, .048), (.27, .044),
        (.292, .023), (.321, .023), (.329, .082), (.361, .084), (.37, .038),
    ], n=28, ao=1.16)
    hoop('gold', VERTICAL * .357, VERTICAL, .084, .01, n=24, sides=8)
    for foot in ((-.46, 0, -.462), (-.267, 0, .511), (.709, 0, .049)):
        _walnut_leg(Vector(foot))


def _walnut_leg(foot: Vector) -> None:
    # Each leg forks into two walnut staves with a real gap and a recessed
    # steel tension rod. The feet sit flat even though the legs splay.
    outward = foot.normalized()
    pin = VERTICAL.cross(outward)
    toe = foot + VERTICAL * .055
    hinge = VERTICAL * .982 + outward * .178
    direction = (hinge - toe).normalized()
    length = (hinge - toe).length
    lathe('ebony', foot, VERTICAL, [(0, .056), (.012, .063), (.032, .062)], n=24)
    lathe('gold', foot, VERTICAL,
          [(.025, .059), (.041, .062), (.062, .055), (.077, .041)], n=24)
    lathe('wood', toe, direction, [
        (.014, .038), (.112, .047), (.331, .056), (.38, .062), (.426, .058),
    ], n=12)
    lathe('bronze', toe, direction, [
        (.013, .042), (.065, .056), (.116, .055), (.142, .049), (.151, .04),
    ], n=24)
    for distance, radius in ((.104, .054), (.139, .049), (.347, .056)):
        hoop('gold', toe + direction * distance, direction, radius, .006, n=24, sides=6)
    socket = toe + direction * .41
    _leg_fitting(socket, direction, pin)
    _leg_fitting(hinge - direction * .097, direction, pin)
    for sign in (-1, 1):
        offset = pin * (.058 * sign)
        rod('wood', socket + offset, hinge + offset, .039, end=.049, n=10, ao=1.18)
        rod('bronze', hinge + offset - direction * .104, hinge + offset, .052, n=16)
    rod('steel', socket, hinge, .01, n=12)
    box('bronze', hinge + VERTICAL * .044, (.064, .128, .089),
        front=outward, bevel=.011)
    rod('bronze', hinge - pin * .108, hinge + pin * .108, .052, n=20)
    for sign in (-1, 1):
        end = hinge + pin * (.11 * sign)
        ball('gold', end, (.042, .016, .042), n=14, axis=pin)
    inner = VERTICAL * .347 + outward * .063
    rod('bronze', socket - .031 * outward, inner, .016, n=14)
    ball('gold', inner, .028, n=12)


def _leg_fitting(center: Vector, direction: Vector, pin: Vector) -> None:
    box('bronze', center, (.117, .082, .217), up=direction, front=pin, bevel=.019)
    for sign in (-1, 1):
        box('gold', center + direction * (.031 * sign), (.121, .015, .221),
            up=direction, front=pin, bevel=.007)
    ball('gold', center + direction.cross(pin) * -.057, (.023, .011, .023),
         n=12, axis=direction.cross(pin))


def _barrel(axial: float, side: float = 0, height: float = 0) -> Vector:
    return HINGE + OPTICAL * axial + FACE * side + CROWN * height


def _radial(angle: float) -> Vector:
    return FACE * cos(angle) + CROWN * sin(angle)


def _optical_band(finish: str, start: float, end: float, radius: float,
                  *, origin: Vector = HINGE, segments: int = 48) -> None:
    bevel = min((end - start) * .24, .007)
    lathe(finish, origin, OPTICAL, [
        (start, radius - bevel), (start + bevel, radius),
        (end - bevel, radius), (end, radius - bevel),
    ], n=segments, part=MOVING)


def _milled_wheel(center: Vector, side: Vector, radius: float, *, part: str = MOVING) -> None:
    lathe('gold', center, side, [
        (-.032, radius * .35), (-.017, radius * .86), (-.014, radius), (.014, radius),
        (.017, radius * .86), (.017, radius * .4), (.022, radius * .32),
    ], n=40, part=part)
    for i in range(24):
        radial = _dial_radius(side, i * tau / 24)
        box('bronze', center + radial * radius, (.007, .006, .022),
            up=radial, front=side, part=part)
    rod('steel', center + side * .019, center + side * .027, radius * .29, n=8, part=part)


def _dial_radius(side: Vector, angle: float) -> Vector:
    return OPTICAL * cos(angle) + side.cross(OPTICAL) * sin(angle)


def _compass_star(center: Vector, normal: Vector, along: Vector,
                  length: float, width: float) -> None:
    # Faceted points give the stars glints that shift as the tube moves.
    across = normal.cross(along)
    points = []
    for i in range(8):
        angle = i * tau / 8
        scale = .32 if i % 2 else 1
        points.append(center + (along * (cos(angle) * length) +
                                across * (sin(angle) * width)) * scale)
    points.extend([center + normal * .011, center - normal * .012])
    faces = []
    for i in range(8):
        faces.extend([(i, (i + 1) % 8, 8), ((i + 1) % 8, i, 9)])
    mesh('gold', points, faces, part=MOVING, ao=1.18)


# The optical tube kicks gently and settles back onto the target.
CAST = {'elevation': [(0, 0), (4, -.016), (12, .057), (22, -.014), (33, .004), (44, 0)]}
