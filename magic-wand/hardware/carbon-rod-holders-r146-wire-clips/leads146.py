"""Mechanical wire routes on the two prewired key sockets. Fitted coordinates, mm.

A representative pair of 30 AWG singles on each socket, not a wiring diagram.
The mounted switch is passive. Colours distinguish the two paths only.
"""
import numpy as np
from clips146 import mf, M, INNER, WIDTH, DECK, HEIGHT

DIAMETER = .8  # Nominal jacket for the individual silicone leads.
SPACING = 1.02
CENTRE = INNER + WIDTH/2
SEAT = DECK - HEIGHT + .65
# Measured local terminal rectangles from holder20.socket_tabs. The yaw on
# both fitted sockets is zero again in the two-key layout. Use the socket
# transforms read from the assembly for the placement of the leads.
TAB = ((-3.17, 5.93), (8.18, 3.72))


def bezier(points, count=12):
    # Piecewise cubics sharing positions and tangent directions.
    p = np.asarray(points, dtype=float)
    assert (len(p)-1)%3 == 0
    t = np.linspace(0., 1., count, endpoint=False)[:, None]
    coeff = np.hstack([(1-t)**3, 3*t*(1-t)**2, 3*t**2*(1-t), t**3])
    return np.concatenate([coeff @ p[i:i+4] for i in range(0, len(p)-1, 3)] + [p[-1:]])


def approach(sg, side, fitted):
    """Start at a socket tab, pass above the finger rest, then turn inboard
    ahead of the root. Leave the spliced ground and all joints outside the clips.
    """
    socket = 'socket_0' if sg < 0 else 'socket_2'
    index = int(sg*side > 0)
    dx, dy = TAB[index]
    pose = np.reshape(fitted[socket], (3, 4))
    sx, sy, sz = pose @ np.array([dx, dy, -3., 1.])
    a = sg*sx
    if side < 0:
        # Bring the inner lead past the OP1 housing with a loop behind its
        # terminal. Pass the guard before the mouse cable turns across it.
        end = (-2.1, 1.60) if sg > 0 else (-.78, 2.65)
        dx, dy = end
        start = [(a, sy, sz), (a+dx*.2, sy+dy*.2, sz-1.5),
                 (a+dx*.45, sy+dy*.55, 4.45), (a+dx, sy+dy, 4.45),
                 (a+dx*1.96, sy+dy*1.78, 4.45), (9.10, 10.85, 5.15), (9.10, 14.9, 5.15)]
    else:
        start = [(a, sy, sz), (a, sy+.60, sz-1.65), (a, sy+2.55, 4.40), (a-1.85, sy+3.10, 4.40),
                 (a-5.55, sy+4.20, 4.40), (10.85, 9.9, 4.90), (10.85, 14.9, 4.90)]
    return bezier(start, 16)


def offset(y):
    """S bend around the two mouths with tangent quadratic transitions."""
    slope, width, centre, run = 1.36, 4.60, 32.15, 5.4
    d = np.abs(y - centre)
    inset = width/slope - run/2
    return np.sign(y-centre)*np.where(d <= inset, slope*d,
        np.where(d >= inset+run, width, width-slope/(2*run)*(d-inset-run)**2))


# The pair is offered from below, laid across the opposing mouths, then
# straightened along the deck and let down behind both lips. The local
# illustration ends a little past the hinge. Free slack feeds from that end.
MOUTH = DECK - .65
LOOSE = 3.35
STAGES = ((1., LOOSE), (1., 4.94), (1., MOUTH), (.5, MOUTH), (0., MOUTH), (0., SEAT))


def path(sg, side, fitted, amount=0., height=SEAT):
    start = approach(sg, side, fitted)
    x, y, h = start[-1]
    ys = np.linspace(25.98, 41.6, 57)
    shift = amount*offset(ys)
    # Keep the paths apart normal to the turn. Stay above the other
    # cable on the approach even while the far end is still loose.
    spacing = side*SPACING*.5*np.hypot(1., np.gradient(shift, ys))
    t = np.clip((ys-ys[0])/5.55, 0, 1)
    z = height+max(0., 4.94-height)*(1.-(3.-2.*t)*t**2)
    arc = np.stack([CENTRE+shift+spacing, ys, z], axis=1)
    bridge = bezier([(x,y,h), (x,y+3.75,h), (arc[0,0],ys[0]-3.7,z[0]), arc[0]], 15)
    # Match the length through all poses. Unused slack returns to the
    # loose run towards the controller, never pulled from a terminal.
    line = np.vstack([start[:-1], bridge[:-1], arc])
    seated = np.linalg.norm([CENTRE+side*SPACING/2-x, ys[0]-y, SEAT-h]) + np.ptp(ys)
    used = np.linalg.norm(np.diff(line[len(start)-1:],axis=0),axis=1).sum()
    extra = seated + 10.0 - used
    assert extra > 1.5
    tail = arc[-1] + np.array([0.,extra,0.])
    return np.vstack([line, tail])*np.array([sg, 1., 1.])


def tube(line, diameter=DIAMETER, n=16):
    """Swept tube with stable vertex order through every loading pose."""
    line = np.array(line, float)
    def unit(d):
        return d/np.linalg.norm(d)
    tangent = np.gradient(line,axis=0)
    normal = np.array([1.,0.,0.])
    theta = 2*np.pi*np.arange(n)/n
    rings = []
    for p, v in zip(line,tangent):
        direction = unit(v)
        normal = unit(normal-direction*np.dot(normal,direction))
        ring = np.outer(np.cos(theta),normal)+np.outer(np.sin(theta),np.cross(direction,normal))
        rings.extend(p + diameter/2*ring)
    faces = []
    for j in range(len(line)-1):
        for k in range(n):
            a, b = j*n+k, j*n+(k+1)%n
            faces.extend([(a,b,a+n),(b,b+n,a+n)])
    base = (len(line)-1)*n
    for k in range(1,n-1):
        faces.extend([(0,k+1,k), (base,base+k,base+k+1)])
    return np.asarray(rings,np.float32), np.asarray(faces,np.uint32)


def cable(line, diameter=DIAMETER, n=16):
    wire = M(mf.Mesh(*tube(line, diameter, n)))
    assert wire.status()==mf.Error.NoError and wire.volume()>0 and len(wire.decompose())==1
    return wire


def keys(fitted, stage=STAGES[-1]):
    for sign, key in ((-1, 0), (1, 2)):
        for side, role in ((-1,'ground'), (1,'signal')):
            yield f'lead_{key}_{role}', path(sign,side,fitted,*stage)


def bend(line):
    a, b = np.diff(line,axis=0)[:-1], np.diff(line,axis=0)[1:]
    length = lambda v: np.linalg.norm(v,axis=1)
    r = length(a)*length(b)*length(a+b)/np.maximum(2*length(np.cross(a,b)),1e-12)
    return float(np.min(r)),line[int(np.argmin(r))+1]
