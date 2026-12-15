"""Opaque visitors for the observatory, built in Blender's Z-up frame.

All three hulls use layered plates, gaps and different metal finishes
to stay legible at a distance as their lighting changes. — GPT-6.3 Astra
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


def _arc(mat, r, z, width, height, angle, span, slope=0, steps=4):
    """One independent armour tile with recessed edges. — GPT-6.3 Astra"""
    bm = bmesh.new()
    w, h = width/2, height/2
    b = min(w*.23, h*.31, .015)
    section = [(-w, -h), (w, -h), (w, h-b), (w-b, h),
               (-w+b, h), (-w, h-b)]
    last = None
    for i in range(steps+1):
        a = angle + span*(i/steps-.5)
        row = [bm.verts.new(((r+x)*cos(a), (r+x)*sin(a), z+y+x*slope))
               for x,y in section]
        if last is None:
            bm.faces.new(row)
        else:
            for j in range(len(row)):
                bm.faces.new((last[j-1], row[j-1], row[j], last[j]))
        last = row
    bm.faces.new(row[::-1])
    return _part(bm, mat, 'Cladding', (0,0,0))


def saucer():
    graphite = _paint('Pyrolytic black', (.027,.037,.049), .55)
    metal = [_paint('Titanium', (a*.87,a,a*1.16), .67, .35)
             for a in (.116,.209,.21,.154,.166)]
    brass = _paint('Anodised alloy', (.413,.237,.116), .6)
    frost = _paint('glow Aperture', (.383,.697,1.))
    _rim(graphite, 'Saucer', (0,0,0), [
        (1.19,-.26),(1.89,-.134),(1.97,-.052),(1.97,.05),
        (1.86,.128),(.67,.39),(.27,.46),(.27,-.33)], 64)
    _oval(graphite,'Keel',(0,0,0),(.75,.75,.462),28)
    for i in range(32):
        a = tau*i/32
        for r, z, width, slope, layer in (
                (1.852,.139,.318,-.38,0), (1.399,.257,.548,-.205,1),
                (.855,.386,.432,-.224,2), (1.822,-.151,.351,.36,3)):
            _arc(metal[(i+2*layer)%5], r, z, width, .054,
                 a+.084*layer, .188 if i%4 else .161, slope, 2)
        _arc(brass if i%4 else frost, 1.982, 0, .033, .022, a, .132, steps=2)
        for j in range(3):
            _arc(metal[(i+j)%5], 1.083, .335, .062, .034,
                 a+.062*j, .034, steps=1)
        if i%4==0:
            for j in range(4):
                _arc(frost if j==0 else graphite, 1.234+j*.091,
                     .32-j*.0185, .048, .029, a+.084, .112, -.207, 2)
        # Narrow annular channels with interrupted rows of access covers.
        _arc(graphite, 1.534, .263, .029, .026, a+.084, .187, steps=2)
        _arc(metal[1], 1.581, .247, .026, .018, a+.084, .17, steps=2)
        _arc(metal[1], .787, .442, .025, .018, a+.168, .182, steps=2)
        if i%8 in (2,3):
            _arc(graphite,1.263,.326,.194,.047,a+.084,.164,-.21,2)
            for j in range(4):
                _arc(metal[(i+j)%5],1.263,.349,.137,.032,a+.021+.041*j,.025,-.21,1)
        if i%8==4:
            _arc(metal[2],1.9,.184,.179,.031,a+.084,.216,-.4,3)
            _arc(graphite,1.946,.179,.035,.033,a+.084,.197,-.36,3)
        _arc(brass, .606,.438,.035,.041,a,.176,steps=2)
    _rim(metal[1], 'Reactor', (0,0,0), [
        (.536,.391),(.54,.445),(.431,.488),(.267,.517),(.199,.486),(.199,.398)])
    _rim(metal[0], 'Docking collar', (0,0,0), [
        (.675,-.365),(.675,-.272),(.448,-.287),(.448,-.399),
        (.488,-.429),(.561,-.429),(.587,-.409)],48)
    for i in range(24):
        a=tau*i/24
        _arc(metal[(i+3)%5],1.193,-.273,.872,.048,a,.246,.171,3)
        _arc(graphite,.834,-.363,.073,.027,a,.199,.152,2)
        if i%3==0:
            _arc(brass,.628,-.394,.106,.041,a,.207,.24,2)
    for i in range(12):
        a = tau*i/12
        _arc(metal[i%5],.384,.501,.217,.054,a,.486,-.176,4)
    _pipe(frost,'Iris',(0,0,.42),(0,0,.465),.155,32)
    _pipe(graphite,'Pupil',(0,0,.454),(0,0,.48),.12,32)


def ark():
    first = len(bpy.context.scene.objects)
    patina = _paint('Verdigris', (.072,.183,.188), .43)
    shadow = _paint('Deep bronze', (.089,.053,.034), .69)
    alloy = [_paint('Weathered brass', (x,.61*x,.32*x), .66,.41)
             for x in (.304,.485,.395,.225)]
    cyan = _paint('glow Observatory', (.43,.81,1.))
    # Four narrowing, perforated sails curving around a suspended core.
    for k, r in enumerate((.894,1.104,1.389,1.606)):
        for i in range(26):
            t = (i-12.5)/13
            a = tau/2 + t*(1.79+k*.182)
            width = .036+.149*(1-t*t)
            _arc(shadow,r,-.04,width*.35,.11,a,.19, steps=3)
            _arc(patina if (i+k)%5==0 else alloy[(i+k)%4],
                 r,.018,width,.165-.092*t*t,a,.125+k*.012,.42-k*.21,3)
            if i%2:
                _arc(alloy[1],r,.105,width*.34,.066,a,.084,steps=2)
            if k<3 and i%2==0:
                _arc(alloy[3],r+.119,-.013,.317,.059,a,.034,steps=1)
            if k==3:
                _arc(alloy[1],r+.148,.017,.044,.072,a,.191,steps=3)
                if i%3==0:
                    _arc(cyan,r,.117,width*.22,.043,a,.053,steps=1)
            if k==0 and i%3==0:
                _arc(alloy[2],r-.092,-.046,.144,.101,a,.048,steps=1)
                _arc(alloy[1],r-.14,.005,.108,.026,a,.027,steps=1)
            if k==2 and i%4==0:
                _arc(shadow,r,.087,width*.216,.067,a,.113,steps=2)
        # A thin backing rail tapers into twin tips at the end of each sail.
        edge_angle = 1.79 + k*.182
        _arc(alloy[k],r,-.08,.028,.042,tau/2,2*edge_angle,steps=36)
    for i in range(7):
        a=tau/2 + (i-3)*.558
        # Inlaid braces join the outside runner to its hull.
        _arc(shadow,1.647,-.018,.236,.068,a,.046,steps=2)
        _arc(alloy[1],1.696,.027,.125,.038,a,.026,steps=1)
    _pipe(shadow,'Suspension',(-1.4,0,0),(-.27,0,0),.121,16)
    for k in range(7):
        x = -.94+k*.091
        _pipe(alloy[k%4],'Rib',(x,0,0),(x+.043,0,0),.176,12)
    _oval(patina,'Heart',(-.205,0,0),(.318,.291,.226),20)
    for i in range(3):
        _rim(alloy[1], 'Orbit', (-.205,0,0), [
            (.384,-.018),(.384,.018),(.357,.018),(.357,-.018)],32,
            (i*.87, i*.39, 0))
    pose = Euler((1.03,.05,.23)).to_matrix().to_4x4() @ Matrix.Diagonal((.77,1.312,1,1))
    for obj in list(bpy.context.scene.objects)[first:]:
        obj.data.transform(pose)


def skiff():
    black = _paint('Radiator', (.035,.048,.062), .57)
    steel = _paint('Stainless', (.208,.244,.259), .62)
    white = _paint('Heat shield', (.594,.572,.516), .38, .54)
    oxide = _paint('Ceramic', (.313,.291,.268), .32)
    ochre = _paint('Hard point', (.621,.239,.041), .21)
    foil = _paint('Insulation', (.51,.262,.083), .74)
    window = _paint('Filter', (.024,.058,.09), .42, .12)
    light = _paint('glow Beacon', (.58,.78,1.))
    _box(black,'Spine',(-.288,0,0),(2.58,.654,.593),.096)
    for i in range(11):
        x = -1.34 + i*.211
        _box(steel,'Former',(x,0,0),(.066,.784,.702),.028,steps=1)
        _box(oxide if i%4 else ochre,'Spine shield',(x,.082,.394),
             (.186,.532,.13),.018,steps=1)
    for y in (-.308,-.179,.324):
        _pipe(foil,'Feed',(-1.38,y,.398),(.746,y,.398),.047)
    for side in (-1,1):
        y = .576*side
        _box(steel,'Pylon',(-1.089,y,.03),(.737,.609,.344),.063,steps=1)
        _pipe(black,'Engine',(-1.736,y,0),(-.609,y,0),.352,24)
        _rim(steel,'Exhaust',(-1.918,y,0),[(.419,-.144),(.281,.22),
              (.237,.22),(.389,-.144)],24,(0,tau/4,0))
        for i in range(6):
            x=-1.673+i*.105
            _pipe(oxide if i%2 else steel,'Baffle',(x,y,0),(x+.061,y,0),.389,20)
        _pipe(ochre,'Strap',(-1.212,y,0),(-.929,y,0),.416,24)
        for j in range(10):
            a = tau*j/10
            _box(white if j%4 else oxide,'Shielding',(-.797,y+.359*cos(a),.359*sin(a)),
                 (.39,.038,.213),.012,(a,0,0),1)
        _oval(steel,'Tank cap',(-.608,y,0),(.236,.354,.354),16)
        _pipe(steel,'Rail',(-1.312,y+.43*side,.106),(-.585,y+.43*side,.106),.046)
        for x in (-1.236,-.614):
            _pipe(oxide,'Rail bracket',(x,y,.106),(x,y+.43*side,.106),.068)

    # Offset the cab to give the crew a sight line past the salvage arm.
    _box(white,'Pressure cabin',(.433,-.499,.098),(1.23,.981,1.087),.251,steps=2)
    _box(steel,'Collar',(.894,-.522,.05),(.362,.849,.875),.134,steps=1)
    _box(white,'Nose',(.998,-.522,.05),(.262,.771,.811),.126,steps=1)
    for i in range(3):
        x = .154 + i*.273
        _box(black,'Gasket',(x,-.967,.262),(.248,.117,.371),.052,steps=1)
        _box(window,'Shielded port',(x,-.992,.269),(.205,.077,.301),.032,steps=1)
        _box(ochre,'Caution',(x,-.991,-.078),(.246,.028,.078))
        _box(black,'Vent',(x,-.638,.632),(.21,.321,.047))
        for j in range(5):
            _box(steel,'Louvre',(x,-.77+j*.063,.658),(.198,.022,.027))
    for i in (-1,1):
        y = -.522 + i*.147
        _box(window,'Visor',(1.133,y,.203),(.027,.257,.288))
        _box(light,'Floodlamp',(1.135,y,-.159),(.032,.109,.046))
    for x in (-.13,-.199):
        _pipe(steel,'Aerial',(x,-.546,.14),(x,-.546,1.073+x),.018)
    _box(steel,'Electronics',(-.176,-.544,.386),(.192,.435,.45),.031)
    _pipe(black,'Collimator',(-.243,-.544,.592),(-.243,-.544,.76),.095)
    _pipe(light,'Locator',(-.243,-.544,.76),(-.243,-.544,.797),.048)

    # Deployable radiator on one side, twin detachable tanks on the other.
    for k in range(2):
        x = -.904+k*.527
        _box(steel,'Tank rack',(x,-1.066,-.071),(.227,.661,.301),.036)
        _pipe(foil,'Tank',(x,-1.294,-.392),(x,-1.294,.397),.213,16)
        for side in (-1,1):
            _oval(white,'Dome',(x,-1.294,side*.387),(.214,.214,.132),16)
            _pipe(steel,'Band',(x,-1.294,side*.26),(x,-1.294,side*.327),.221,16)
        _pipe(black,'Crossfeed',(x,-1.294,.48),(x,-1.294,.578),.068)
        _pipe(steel,'Inlet',(x,-1.294,.584),(x,-.755,.584),.042)
        _pipe(steel,'Inlet',(x,-.755,.584),(x,-.627,.258),.042)
        for y in (-1.104,-.887):
            _pipe(ochre,'Clamp',(x,y,.584),(x,y+.071,.584),.066)
    _box(black,'Truss',(-.649,-.878,-.147),(.827,.263,.076))
    for j in range(2):
        z = -.136 + j*.223
        _pipe(steel,'Line',(-1.38,-1.02,z),(-.676,-1.02,z),.028)
    for x in (.17,.67):
        _box(oxide,'Brake',(x,-.515,-.435),(.395,.55,.083),.032)
        _box(steel,'Cable guide',(x,-.515,-.492),(.316,.078,.085),.019)
    for n in range(5):
        _box(oxide,'Service panel',(-1.243+n*.29,-.05,-.364),(.247,.561,.082),.036)
        _box(black,'Radiator inlet',(-1.236+n*.29,-.06,-.413),(.06,.468,.025))
    for x in (.125,.864):
        _pipe(steel,'Grab bar',(x,-1.038,.088),(x,-1.038,-.221),.023)
        for z in (.088,-.221):
            _pipe(steel,'Pin',(x,-1.054,z),(x,-.922,z),.024)
    _pipe(black,'Winch',(1.105,-.522,-.142),(1.212,-.522,-.142),.087,12)
    _pipe(steel,'Hawse',(1.21,-.522,-.142),(1.246,-.522,-.142),.069,12)
    _pipe(steel,'Spar',(-.926,.417,0),(-.926,2.085,0),.06)
    for j in range(2):
        y = 1.34 + .48*j
        _box(black,'Radiator',(-.926,y,.063),(1.414,.44,.063))
        for k in range(13):
            _box(steel,'Exchanger',(-1.59+.11*k,y,.109),(.024,.436,.036))
        for k in (-1,1):
            _box(white,'Shield rail',(-.926,y+k*.212,.085),(1.469,.047,.07))
    _box(ochre,'Shoulder',(.558,.38,.044),(.761,.622,.477),.093)
    _pipe(steel,'Pivot',(.672,.501,-.238),(.672,.501,.336),.218,20)
    _pipe(black,'Hinge',(.672,.501,.331),(.672,.501,.351),.149,20)
    _box(oxide,'Manipulator',(1.344,.559,.026),(1.418,.272,.216),.031)
    for side in (-1,1):
        y = .559+side*.182
        _pipe(black,'Actuator',(.766,y,.066),(1.475,y,.066),.082)
        _pipe(steel,'Piston',(1.474,y,.066),(1.982,y,.066),.047)
        _box(ochre,'Grapple',(2.086,y,.048),(.489,.143,.229),.047,
             (0,0,side*.503),1)
        _box(black,'Jaw',(2.367,.559+side*.252,.047),(.363,.117,.172),.024,
             (0,0,-side*.521),1)
        _pipe(steel,'Pin',(1.979,y,-.097),(1.979,y,.201),.086,12)

    for i in range(9):
        x=1.012+i*.114
        _box(steel,'Cable tray',(x,.559,.156),(.088,.144,.061),.01,steps=1)
    _pipe(foil,'Hydraulic line',(.824,.629,.149),(1.931,.629,.149),.021)
    _pipe(black,'Mast',(-.423,.118,.372),(-.423,.118,.977),.039)
    _pipe(steel,'Mast',(-.423,.118,.963),(-.423,.118,1.384),.017)
    _pipe(steel,'Stay',(-.682,.118,.385),(-.423,.118,.947),.021)
    _pipe(light,'Masthead',(-.423,.118,1.376),(-.423,.118,1.411),.026)
    _box(oxide,'Receiver',(-.423,.118,.878),(.082,.32,.103),.026)


def relic():
    """Strata of an abandoned power station, with its heart exposed. — GPT-6.3 Astra"""
    first = len(bpy.context.scene.objects)
    obsidian = _paint('Obsidian', (.039,.043,.059), .41, .36)
    shale = [_paint('Tarnished panel', (t*.89,t,t*1.08), .57, .43)
             for t in (.127,.197,.095,.146,.072)]
    old = _paint('Rust', (.229,.122,.067), .51, .52)
    copper = _paint('Copper', (.468,.237,.1), .66, .39)
    lamp = _paint('glow Embers', (.935,.225,.047))
    # The middle is open through the hull. Only two spines cross the gap.
    for end in (-1,1):
        centre = end*1.257
        _box(obsidian,'Foundation',(0,0,centre),(1.282,.806,1.283),.059)
        for k in range(3):
            _box(shale[k],'Step',(-.106*k,.03*k,end*(1.954+k*.111)),
                 (1.382-.312*k,.833-k*.153,.107),.017,steps=1)
        for i in range(8):
            height = .097 + .047*((i*i+3*i+1)%7)
            _box(shale[i%5],'Crown',(-.127+i*.052,.025,end*(2.204+height/2)),
                 (.043,.234,height),.011,steps=1)
        for side in (-1,1):
            # Missing ribs leave slits of light across the broken edges.
            y = side*.418
            for i in range(8):
                x = -.533+i*.152
                h = .071*((i*5 + side*2 + end)%6)
                _box(shale[(i*3+1)%5],'Plate',(x,y,centre+end*h*.5),
                     (.136,.085,1.147-h),.012,steps=1)
                if i%3==0:
                    _box(copper,'Inlay',(x,side*.464,centre+end*h*.5),
                         (.027,.014,.944-h))
                for j in range(4):
                    z=centre-end*(.47-j*.127)
                    if (j+i*3+side+end)%5:
                        _box(old if i%4==1 else shale[(j*i+side)%5],
                             'Scales',(x,side*.481,z),(.128,.081,.112))
                for j in range(3):
                    if (i+j+end*side)%3:
                        _box(lamp if (j+i)%5==0 else obsidian,
                             'Gallery',(x,side*.465,centre+end*(.273+j*.059)),
                             (.084,.026,.019))
            for i in range(3):
                _box(shale[(i+1)%5],'Lintel',(.053*i,side*.474,end*(1.882-i*.059)),
                     (1.336-.246*i,.059,.044))
        # Cooler metal conduits leading the eye from the walls to the source.
        for k in range(3):
            _pipe(shale[k],'Inductor',(0,0,end*(.591-.081*k)),
                  (0,0,end*(.652-.081*k)),.337-.047*k,20)
        _pipe(copper,'Terminal',(0,0,end*.452),(0,0,end*.368),.106,16)
        _pipe(lamp,'Plasma',(0,0,end*.38),(0,0,end*.19),.031)
    for side in (-1,1):
        x = side*.612
        _box(obsidian,'Gantry',(x,.007,.028),(.151,.719,3.918),.039,steps=1)
        for i in range(6):
            y=-.3+i*.121
            _pipe(copper if i%3==1 else shale[i%5],'Exposed bus',
                  (x+side*.09,y,-1.571),(x+side*.09,y,1.548),.032)
            for j in range(8):
                if (i*5+j*3+side)%7<2:
                    continue
                z=-1.522+j*.436
                _box(shale[(j*2+i)%5],'Broken armour',(side*.742,y,z),
                     (.085,.114,.391),.01,steps=1)
        for j in range(7):
            _box(shale[1],'Clamp',(side*.686,0,-1.784+.596*j),
                 (.234,.852,.081),.012,steps=1)
        for edge in (-1,1):
            y = edge*.368
            for k in range(4):
                _pipe(old,'Capillary',(x+side*.05*k,y,-1.859),
                      (x+side*.05*k,y,1.959),.018,6)
            _pipe(copper,'Broken rail',(x,y,side*1.889),(x,y,side*2.376),.019,7)

    # Collapsed ribs on the port face expose long bundled conductors.
    for i in range(11):
        t = i/10
        high = .394+.097*i + (.278 if i%2 else 0)
        x, y = -.815-.349*t, -.293+.048*i
        _pipe(shale[1] if i%3 else old, 'Gusset', (x,y,-.862),(-.66,y,-1.786), .048,8)
        _pipe(shale[2], 'Splinter', (x,y,-.92),(x-.02*i,y,high), .035,7)
        _pipe(shale[0], 'Bridge', (-.698,y,-.521),(x,y,-.481), .026,7)
        _pipe(copper, 'Girdle', (x,y,-.255),(x,y,-.171), .056,7)
        if i%3:
            _box(shale[i%5],'Shred',(x-.012*i,y,high-.33),
                 (.062,.04,.814),.008,(0,-.041,0),1)
    for k in range(7):
        x=.692+k*.049
        z=.982+k*.177
        _box(shale[k%5],'Outcrop',(x,.086,z),(.12,.484,1.176-.002*k),.018,
             (0,.089,0),1)
        for j in range(4):
            _box(copper if j==0 else shale[(j+2)%5],'Buttress',(x,-.155,z-.391+j*.124),
                 (.077,.158,.073),.013,steps=1)
    _pipe(obsidian,'Crane',(-.413,.106,1.823),(-.413,.106,2.613),.054)
    for i in range(8):
        _pipe(shale[i%5],'Spacer',(-.579+i*.059,.161,1.967),(-.568+i*.059,.161,2.181+i*.089),.025)
    # Concentric torn rings suspended inside the axial cavity.
    for i in range(3):
        _rim(shale[1] if i%2 else copper,'Limbal trace',(0,0,0),
             [(.337+.062*i,-.022),(.337+.062*i,.022),
              (.314+.062*i,.022),(.314+.062*i,-.022)],32,
             (1.284,.297+i*.142,i*.366))
    _oval(obsidian,'Collapsed core',(0,0,0),(.233,.233,.233),20)
    _rim(lamp,'Leak',(0,0,0),[(.246,-.019),(.246,.019),(.217,.019),(.217,-.019)],
         32,(.151,.36,0))
    for obj in list(bpy.context.scene.objects)[first:]:
        obj.data.transform(Euler((.095,-.235,-.067)).to_matrix().to_4x4())


def _loft(mat, name, sections):
    """Skin a sequence of sections in an arbitrary plane. — GPT-6.3 Astra"""
    bm=bmesh.new()
    rings = [[bm.verts.new(p) for p in points] for points in sections]
    for a,b in zip(rings, rings[1:]):
        for k in range(len(a)):
            bm.faces.new([a[k-1],a[k],b[k],b[k-1]])
    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    if bm.calc_volume(signed=True)<0:
        bmesh.ops.reverse_faces(bm, faces=list(bm.faces))
    return _part(bm, mat, name, (0,0,0))


def courier():
    """Mirror-sided foils sweep back to four independent vector pods. — GPT-6.3 Astra"""
    first = len(bpy.context.scene.objects)
    alloy = _paint('Duralumin', (.528,.565,.588), .69, .246)
    panel = _paint('Frosted silver', (.431,.467,.499), .555, .329)
    white = _paint('Ablative tile', (.641,.62,.588), .27,.408)
    steel = _paint('Burnt titanium', (.18,.211,.254), .589, .284)
    dark = _paint('Carbide', (.041,.061,.084), .648, .415)
    foil = _paint('Zirconium', (.547,.337,.15), .636, .328)
    glaze = _paint('Polarised canopy', (.033,.093,.173), .497,.093)
    ice = _paint('glow Ionisation', (.373,.652,1.))

    def rings(material,name,x0,x1,r0,r1,axis):
        _rim(material,name,(0,0,0),[(r0,x0),(r1,x1),(r1*.94,x1),(r0*.94,x0)],
             24,axis)

    axis = (0,tau/4,0)
    _rim(alloy,'Needle',(0,0,0),[(r,x) for x,r in [(-1.873,.055),(-1.403,.137),
         (-.697,.225),(-.034,.218),(.541,.186),(1.108,.125),
         (1.787,.061),(2.3,.009),(2.3,.004),(-1.873,.004)]],36,axis)
    _pipe(steel,'Sensor',(2.094,0,0),(2.645,0,0),.012)
    for x,r in ((-.17,.217),(-1.25,.155),(.98,.14),(1.62,.08),(2.071,.036)):
        rings(steel,'Coupling',x-.027,x+.015,r+.009,r+.006,axis)
    for i in range(6):
        x = -.834-.076*i
        rings(dark,'Radiator',x,x+.042,.248-.012*i,.254-.012*i,axis)
    _oval(dark,'Canopy seal',(.429,0,.16),(.542,.143,.112),24,(0,.098,0))
    _oval(glaze,'Canopy',(.437,0,.182),(.473,.134,.122),24,(0,.106,0))
    for x,z in ((.182,.194),(.648,.153)):
        _rim(alloy,'Crossbar',(x,0,z),
             [(.144,-.012),(.144,.012),(.128,.012),(.128,-.012)],24,axis)

    def engine(x,y,z,scale):
        # Diamond in cross-section, transitioning to the dark exhaust throat.
        def shell(mat,sections):
            _loft(mat,'Vectoring pod',[
                [(x+dx*scale, y+scale*dy*r, z+scale*dz*r)
                 for dy,dz in ((1,0),(0,.852),(-1,0),(0,-.852))]
                for dx,r in sections])
        shell(steel,[(-.717,.16),(-.397,.147),(.186,.196),(.61,.087),(.842,.021)])
        shell(alloy,[(-.372,.184),(-.122,.22),(.126,.219),(.628,.087),(.85,.009)])
        shell(foil,[(-.26,.211),(-.212,.217)])
        for j in range(4):
            u = -.173+j*.053
            shell(dark,[(u,.223),(u+.016,.224)])
        _pipe(steel,'Crest',(x+.031*scale,y,z+.18*scale),
              (x+.714*scale,y,z+.038*scale),.013*scale)
        for side in (-1,1):
            _pipe(foil,'Lateral line',(x+.036*scale,y+side*.217*scale,z),
                  (x+.685*scale,y+side*.069*scale,z),.009*scale)
        for k in range(5):
            dx = -.681+k*.063
            shell(panel,[(dx,.192),(dx+.039,.176)])
        shell(dark,[(-.772,.174),(-.714,.182)])
        shell(ice,[(-.78,.084),(-.765,.09)])

    for s in (-1,1):
        # Curved leading edge and double taper. Split trailing strips leave
        # hairline gaps between independently lit surfaces at small scales.
        def wing(mat, start, stop, inner, outer, extra=0):
            def section(t):
                width = .94*(1-t)**1.34+.069
                front = .415-2.602*t+.203*sin(tau*t/2)
                z = .306*t*t-.151*sin(tau*t/2)
                h = .103*(1-t)+.014
                y = s*(.119+t*1.694)
                return [(front-u*width,y,z+sign*(h*(1-.387*u)+extra))
                        for u,sign in ((inner,-1),(inner,1),(outer,1),(outer,-1))]
            steps = max(1,round((stop-start)*21))
            _loft(mat,'Scythe foil',[section(start+(stop-start)*i/steps)
                                      for i in range(steps+1)])

        wing(alloy,0,1,0,.17)
        wing(dark,0,.995,.17,.97,-.008)
        for j in range(12):
            t = j/12
            wing(white if j%5 else panel,t,t+.078,.177,.641,.005)
            wing(steel if j%4 else alloy,t+.003,t+.077,.676,.912)
        wing(foil,.014,.908,.655,.671,.007)
        wing(alloy,0,1,.929,1.036,.002)
        for t,scale in ((.406,.874),(.86,.607)):
            x = .415-2.602*t+.203*sin(tau*t/2)-.175
            y = s*(.119+t*1.694)
            z = .306*t*t-.151*sin(tau*t/2)
            engine(x,y,z,scale)
        _loft(steel,'Stabiliser',[
            [(x,s*(y+offset),z) for x,offset in ((left,-h),(right,-h),(right,h),(left,h))]
            for left,right,y,z,h in [(-1.556,-.719,.08,.04,.039),
                                      (-1.72,-1.235,.246,.297,.026),
                                      (-1.983,-1.809,.41,.559,.01)]])
        _pipe(ice,'Beacon',(-1.978,s*.41,.56),(-1.919,s*.41,.56),.009)

        _pipe(steel,'Fin tip',(-1.962,s*.408,.557),(-1.239,s*.221,.293),.013)
        _pipe(foil,'Leading edge',(-1.245,s*.244,.291),(-.766,s*.093,.059),.015)
        _pipe(steel,'Intake',(-.676,s*.211,.017),(-.421,s*.288,-.021),.079)
        _pipe(dark,'Diffuser',(-.454,s*.286,-.021),(-.401,s*.298,-.025),.064)
        _pipe(ice,'Starboard rail',(-1.908,s*1.542,.075),(-1.838,s*1.541,.084),.014)
    # A second chine down the hull catches a thin line of light on banks.
    for i in range(8):
        x=-.734+i*.076
        _box(dark,'Inlet',(x,0,.208),(.041,.101,.059),.013,steps=1)
    _pipe(steel,'Dorsal spine',(-1.735,0,.062),(-1.19,0,.177),.026)
    _pipe(steel,'Keel',(1.614,0,-.075),(.471,0,-.186),.02)
    pose=Euler((.436,.043,-.226)).to_matrix().to_4x4()
    for obj in list(bpy.context.scene.objects)[first:]:
        obj.data.transform(pose)
