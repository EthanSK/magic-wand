"""Shared route gauges for the assembled wiring example. All distances are millimetres.

The pad centres come from the original XIAO source. The branches, bends, outside
diameters and slack describe one possible installation; the photographed loom was
not measured. Keep the physical solder joints out of the two bare corner seats.
"""
import manifold3d as mf
from design83 import h, h17

# The board's near end is at Y 1.30, USB at +Y. Pad rows are in near-to-far order.
PIN_ROWS = {
    -1: ('D6','D5','D4','D3','D2','D1','D0'),
    1: ('D7','D8','D9','D10','3V3','GND','5V'),
}
ACTIVE = {'D0','D1','D4','D6','D8','D9','D10','3V3','GND'}
# Sense underside drawing and Seeed original-board STEP pads 1221/1222, after
# mapping original-board axes to the same PCB pose as the R25/R83 holder.
BATTERY_PADS = {'BAT-':(-4.452,13.993,8.80),'BAT+':(-4.452,12.088,8.80)}
GAUGE_DIAMETER = 1.0


def tube(points,radius):
    # A rounded capsule per span keeps bends joined and includes the wire ends.
    spheres=[mf.Manifold.sphere(radius,12).translate(p) for p in points]
    return h.union([mf.Manifold.batch_hull([a,b]) for a,b in zip(spheres,spheres[1:])])


def routes():
    top,under={},{}
    for side,pins in PIN_ROWS.items():
        occupied=[(i,p) for i,p in enumerate(pins) if p in ACTIVE]
        for k,(i,p) in enumerate(occupied):
            y=h17.board_y(h17.XO['castellation_v_centres'][i])
            x=side*8.25
            lane=side*(5.05-1.10*k)
            height=14.6+.12*k
            top[p]=[(x,y,10.40),(x,y,12.25),(side*7.0,y-.15,height),
                    (lane,y-1.8,height+.35),(lane,2.2,height+.35),(lane,-8.2,height),
                    (lane,-22.5,height+.15)]
            if p=='D9':
                # One returning branch bows lower as the leads come together.
                top[p][-2:]=[(lane,-4.8,11.55),(lane,-10.5,13.8),(lane,-22.5,14.1)]
    # Leads sit flat on separate pads, curve below the PCB and remain under the
    # rear strap throughout its 12 mm slide. The remote connector is outside
    # the shown working volume and is not threaded through a printed aperture.
    for index,(name,(x,y,z)) in enumerate(BATTERY_PADS.items()):
        lane=(-3.40,-5.35)[index]
        under[name]=[(x,y,z-.35),(x+(.72 if index==0 else -.72),y,z-.38),(lane,y-1.7,7.85),
                     (lane,4.0,7.95),(lane,-3.5,7.78),(lane,-11.5,7.30),(lane,-22.5,7.30)]
    return top,under


def groups():
    top,bottom=routes()
    return {key:h.union([tube(points,GAUGE_DIAMETER/2) for points in rows.values()])
            for key,rows in [('top_wiring',top),('battery_wiring',bottom)]}
