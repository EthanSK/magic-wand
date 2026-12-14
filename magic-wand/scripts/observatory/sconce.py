"""The observatory's builder calls build() once for both wall lanterns.

Keep the candlelight framed by open tracery from either side of the portal.
The fixed case and the three flame meshes share one local coordinate system.
— GPT-6.3 Astra
"""

from math import cos, pi, sin, tau

from studio import FRONT, UP, ball, hoop, lathe, mesh, rod, tube


def build() -> None:
    _mount()
    _canopy_and_bowl()
    _open_tracery()
    _compass_finial()
    _pendant()
    for index, (x, base, z, height) in enumerate(FLAMES):
        _candle(x, base - .023, z, .055 if index == 1 else .048, index)
        _flame(x, base, z, height, index)


# A separate vertex pass sways the hot tips, leaving each wick where it is.
# Keep the flame bases and heights in one place for the exporter's pivot data.
FLAMES = ((-.141, -.034, .035, .166), (0., .148, .035, .209), (.141, .039, .035, .163))
MOTION = {'flames': ((0., 0., .035), UP)}


def _mount() -> None:
    # The dished reflector has a flat rear seat and two brackets soldered to
    # the brass bands. The edges curl away from the round walnut column.
    back = lathe('bronze', (0, 0, -.301), FRONT, [
        (-.016, .160), (.004, .202), (.013, .212), (.026, .215), (.031, .206),
        (.024, .195), (.032, .187), (.043, .170), (.048, .115), (.049, .035),
    ], n=56, ao=.74)
    back.scale.z = 2.97
    for r, depth in ((.201, -.274), (.183, -.264)):
        wire = [(r*sin(a), r*2.97*cos(a), depth) for a in _angles(76)]
        tube('gold', wire, .005, closed=True)
    for sign in (-1, 1):
        rod('bronze', (0, .305*sign, -.269), (0, .453*sign, -.144),
            .046, end=.035, n=18, bevel=.004)
        rod('gold', (0, .339*sign, -.243), (0, .354*sign, -.230),
            .051, end=.051, n=18, bevel=.003)
        ball('gold', (0, .561*sign, -.266), (.018, .021, .015), n=12)
    for sign in (-1, 1):
        rod('gold', (.154*sign, 0, -.264), (.154*sign, 0, -.244),
            .024, n=18, bevel=.003)
        ball('blue', (.154*sign, 0, -.245), .014, n=12)


def _canopy_and_bowl() -> None:
    # Slender raised ribs trace each enamel petal from the eaves to the
    # narrow neck. The two curves differ so the lower cup looks weighty.
    for sign, profile in (
        (1, [(.482,.290), (.500,.291), (.518,.270), (.532,.238),
             (.548,.202), (.571,.162), (.599,.135), (.632,.112),
             (.666,.098), (.696,.093), (.712,.086)]),
        (-1, [(.482,.279), (.504,.276), (.531,.269), (.570,.247),
              (.608,.212), (.638,.168), (.660,.125), (.674,.092),
              (.698,.074), (.718,.070)]),
    ):
        lathe('blue', (0, 0, 0), UP, [(sign*y, r) for y, r in profile], n=64, ao=.81)
        for angle in _angles(12, pi/12):
            points = [_polar(angle, sign*y, r+.002) for y, r in profile]
            tube('gold', points, .0075, sides=8)
        # Recessed blue between two rolled lips keeps the gilt fillet distinct
        # from the larger sweeps of warm brass above and below it.
        lathe('bronze', (0, 0, 0), UP, [(sign*y, r) for y, r in [
            (.402,.261), (.407,.291), (.416,.311), (.424,.315), (.435,.305),
            (.441,.294), (.473,.294), (.480,.313), (.492,.314), (.503,.292),
            (.510,.265)]], n=64, ao=.82)
        hoop('gold', (0, .42*sign, 0), UP, .312, .010, n=64, sides=8)
        hoop('gold', (0, .49*sign, 0), UP, .311, .007, n=64, sides=8)
        for a in _angles(24):
            axis = (sin(a), 0, cos(a))
            _lozenge('gold', _polar(a, sign*.456, .294), a, .037, .021, .010)
            if abs(sin(6*a)) < .1:
                ball('glass', _polar(a, sign*.456, .304), .012, axis=axis, n=10)
        for y, radius in ((.688, .097), (.715, .102)):
            hoop('gold', (0, y*sign, 0), UP, radius, .0095, n=40, sides=8)
        lathe('bronze', (0, 0, 0), UP,
              [(.672*sign, .085), (.689*sign, .097), (.714*sign, .097),
               (.731*sign, .084), (.753*sign, .046)], n=40)
    # A pierced pattern of elongated leaves sits around the enamel cup.
    for a in _angles(12):
        for side in (-1, 1):
            points = [_polar(a+side*angle, y, r) for angle, y, r in (
                (0,-.529,.270), (.086,-.546,.261), (.116,-.570,.248),
                (.108,-.592,.229), (.059,-.615,.203), (0,-.643,.160))]
            tube('bronze', points, .007, sides=7, ao=1.1)
        ball('gold', _polar(a, -.57, .248), (.013, .022, .013), n=10)


def _open_tracery() -> None:
    # A wide opening takes the place of bars in front of the wicks. The
    # pointed arch follows the round plan of the bowl as it sweeps forward.
    for side in (-1, 1):
        post = (.282*side, 0., 0.)
        lathe('bronze', post, UP, [
            (-.421,.036), (-.391,.044), (-.380,.042), (-.364,.030),
            (-.332,.025), (-.274,.019), (-.154,.014), (.113,.014),
            (.201,.021), (.243,.024), (.272,.017), (.326,.015),
            (.369,.022), (.396,.043), (.416,.044)], n=22, ao=.75)
        for y, radius in ((-.38,.040), (-.326,.026), (.114,.016),
                          (.211,.023), (.244,.024), (.39,.036)):
            hoop('gold', (post[0], y, 0), UP, radius, .0065, n=20, sides=7)
        for direction in (1, -1):
            start = 0 if direction == 1 else pi
            points = []
            for t in _steps(23):
                a = side*(pi/2 - direction*pi/2*t)
                y = .116 + .184*(1-(1-t)**4) + .122*t*t
                points.append(_polar(a, y, .282))
            tube('bronze', points, .016, sides=10, ao=.9)
            tube('gold', [(x*1.042, y+.004, z*1.042) for x,y,z in points],
                 .006, sides=7)
            # A short rising curl leaves the lower half open for the wax.
            curl = [_polar(side*(pi/2 - direction*t), y, .282)
                    for t, y in [(0,-.260), (.030,-.303), (.092,-.341),
                                 (.19,-.377), (.27,-.398), (.43,-.411)]]
            tube('bronze', curl, .014, sides=8)
            for t in _steps(2):
                a = start+side*direction*(.30+.31*t)
                tip = _polar(a, .344, .284)
                rod('gold', _polar(a, .407, .284), tip, .009, end=.005, n=9)
                ball('gold', tip, .013, n=10)
        # Narrow lancets flare out between the terminals on the side posts.
        for direction in (-1, 1):
            outline = [(.282*side, y, direction*z) for y,z in (
                (-.322,0), (-.239,.031), (-.15,.045), (-.045,.05),
                (.029,.044), (.091,.025), (.15,0))]
            tube('gold', outline, .006, sides=7)
        for y in (-.083, .328):
            ball('bronze', (post[0], y, 0), (.031,.048,.027), n=14)
            ball('glass', (.304*side, y, 0), (.017,.027,.016), n=12)
    for sign in (-1, 1):
        hoop('gold', (0, .394, sign*.287), (0, 0, sign), .036, .006, n=24, sides=7)
        ball('blue', (0, .392, sign*.287), (.033,.035,.019), n=16)
        ball('glass', (0, .392, sign*.307), .014, n=12)


def _compass_finial() -> None:
    # A small celestial globe in a diagonal ecliptic, with a chased wind rose.
    centre = (0, .852, 0)
    hoop('bronze', centre, FRONT, .114, .014, n=48)
    hoop('gold', (0, .852, .009), FRONT, .116, .006, n=48, sides=7)
    hoop('gold', centre, (-.44, 1, .26), .146, .0075, n=52)
    for a in _angles(8):
        width = .024 if abs(sin(a*2)) < .1 else .014
        length = .114 if width == .024 else .083
        _ray(centre, a, width, length)
    ball('gold', centre, .045, n=18)
    ball('glass', (0,.852,.029), .030, n=18)
    ball('gold', (0,.972,0), (.021,.028,.021), n=14)


def _pendant() -> None:
    # A cut blue drop held by a small, fluted gilt setting.
    lathe('gold', (0,0,0), UP, [(-.777,.046), (-.769,.057), (-.759,.058),
                                (-.748,.043), (-.741,.044)], n=24)
    _rings('blue', [[_polar(a, y, r) for a in _angles(10, shift)]
                    for y, r, shift in ((-.987,.007,0), (-.944,.034,0),
                                        (-.849,.073,pi/10), (-.813,.071,pi/10),
                                        (-.768,.043,0))])
    for a in _angles(5, pi/10):
        tube('gold', [_polar(a, y, r) for y,r in ((-.764,.046), (-.813,.071),
                                                  (-.849,.072), (-.938,.035),
                                                  (-.976,.009))], .005, sides=7)
    ball('star', (0,-.979,0), .013, n=12)
    hoop('gold', (0,-.809,0), UP, .072, .006, n=32, sides=7)


def _candle(x: float, top: float, z: float, radius: float, index: int) -> None:
    # Warm wax slumps over the rolled lip and dips around the charred wick.
    base = -.403
    lathe('bronze', (x, base, z), UP, [
        (-.004,.061), (.012,.066), (.019,.064), (.023,.049),
        (.033,.047), (.043,.059), (.065,.062), (.077,.065)], n=26)
    hoop('gold', (x, base+.077, z), UP, .063, .0055, n=32, sides=7)
    body = []
    for y, scale, wobble in ((-.338,.985,0), (-.30,1.,0), (top-.062,.995,.18),
                             (top-.025,1.006,.54), (top-.008,1.04,1), (top,1,1),
                             (top+.003,.83,1), (top-.005,.64,.63), (top-.014,.42,.15),
                             (top-.016,.19,0)):
        rim = []
        for a in _angles(36):
            wave = .005*sin(3*a+index) + .003*cos(5*a-2*index) + .003*sin(2*a-index)
            r = radius*scale + wave*(.15+.12*wobble)
            rim.append((x+r*sin(a),y+wave*wobble,z+r*cos(a)))
        body.append(rim)
    _rings('wax', body, smooth=True)
    for j, a in enumerate((-.91+.22*index, .06-.2*index, .81+.23*index, 2.54, 4.20)):
        length = .040+.094*(.5+.5*sin(4.1*j+3.87*index))
        drip = []
        for distance, r in ((1,.001), (.985,.005), (.923,.008), (.83,.008),
                            (.69,.005), (.28,.006), (.15,.009), (.065,.012), (0,.008)):
            theta = a + .04*sin(distance*6+j)
            dx, dz = (radius-.002)*sin(theta), (radius-.002)*cos(theta)
            drip.append([(x+dx+r*sin(p), top-.009-length*distance, z+dz+r*cos(p))
                         for p in _angles(10)])
        _rings('wax', drip, smooth=True)
    tube('steel', [(x,top-.021,z), (x,top+.010,z), (x+.003,top+.033,z)],
         .005, sides=8, ao=.56)


def _flame(x: float, base: float, z: float, height: float, index: int) -> None:
    rings = []
    for fraction, radius in ((0,.004), (.025,.016), (.083,.028), (.18,.036),
                             (.28,.038), (.39,.036), (.51,.031), (.62,.025),
                             (.73,.018), (.85,.011), (.94,.006), (1.,.001)):
        sway = fraction**1.7*sin(4.2*fraction+2.6*index)*.026
        lean = fraction**2*cos(fraction*4.0+index)*.013
        r = radius*(1.16 if index == 1 else 1.)
        rings.append([(x+sway+r*sin(a), base+height*fraction, z+lean+.84*r*cos(a))
                      for a in _angles(22)])
    _rings('flame', rings, smooth=True, part='flames')


def _ray(centre, angle: float, width: float, length: float) -> None:
    def at(u, v, depth):
        return (centre[0]+u*cos(angle)+v*sin(angle),
                centre[1]+v*cos(angle)-u*sin(angle), centre[2]+depth)
    corners = [at(0,.005,0), at(width,.04,0), at(0,length,0), at(-width,.04,0),
               at(0,.045,.020), at(0,.045,-.020)]
    faces = [(j,(j+1)%4,4) for j in range(4)] + [((j+1)%4,j,5) for j in range(4)]
    mesh('gold', corners, faces)


def _lozenge(material: str, centre, angle: float, w: float, h: float, depth: float) -> None:
    x, y, z = centre
    corners = [(x+u*cos(angle)+v*sin(angle), y+dy, z-u*sin(angle)+v*cos(angle))
               for u,dy,v in ((0,-h,0), (w,0,0), (0,h,0), (-w,0,0),
                              (0,0,depth), (0,0,-depth))]
    faces = [(j,(j+1)%4,4) for j in range(4)] + [((j+1)%4,j,5) for j in range(4)]
    mesh(material, corners, faces)


def _rings(material: str, rings, *, smooth: bool = False, part: str = 'fixed') -> None:
    count = len(rings[0])
    faces = [tuple(range(count-1,-1,-1))]
    for layer in range(len(rings)-1):
        for i in range(count):
            a, b = layer*count+i, layer*count+(i+1)%count
            faces.append((a,b,b+count,a+count))
    faces.append(tuple(range((len(rings)-1)*count, len(rings)*count)))
    mesh(material, [p for ring in rings for p in ring], faces, smooth=smooth, part=part)


def _polar(angle: float, y: float, radius: float) -> tuple[float, float, float]:
    return sin(angle)*radius, y, cos(angle)*radius


def _angles(count: int, shift: float = 0.) -> list[float]:
    return [shift+tau*i/count for i in range(count)]


def _steps(count: int) -> list[float]:
    return [i/count for i in range(count+1)]
