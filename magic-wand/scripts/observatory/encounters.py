"""Build the small travellers in Blender and export one compact indexed mesh each.

From the component directory run blender -b -t 4 --factory-startup --python-exit-code 1
-P scripts/observatory/encounters.py -- [--check]. Coordinates in the data are
right-handed, one unit from centre to the most distant point.
"""
import argparse
from math import cos, sin, tau
from pathlib import Path
import random
import struct
import sys

import bpy
from mathutils import Vector

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import station
import visitors


def rock():
    """A chipped piece of a violet geode, shedding luminous quartz. — GPT-6.3 Astra"""
    rng = random.Random(301)
    def finish(obj, colour, name):
        mat = bpy.data.materials.new(name)
        mat.diffuse_color = (*colour, 1)
        mat.metallic, mat.roughness = .29, .45
        obj.data.materials.append(mat)

    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=4)
    core = bpy.context.object
    for v in core.data.vertices:
        v.co *= rng.uniform(.88, 1.08)
        v.co.z *= .75
    finish(core, (.12, .075, .18), "Basalt")
    for n in range(50):
        a = tau * n / 16 + rng.uniform(-.15,.15)
        z = rng.uniform(.2, 1)
        d = Vector((cos(a),sin(a),z*1.35)).normalized()
        if n % 4 == 0:
            d.z *= -1
        size = rng.uniform(.07, .21)
        length = size * rng.uniform(3, 6)
        bpy.ops.mesh.primitive_cone_add(vertices=6, radius1=size, radius2=.86*size,
            depth=length, location=d*(.66+length/2))
        crystal = bpy.context.object
        crystal.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()
        finish(crystal, (.21, .088, .65) if n%2 else (.045,.55,.68), 'Amethyst')
        bpy.ops.mesh.primitive_cone_add(vertices=6, radius1=.86*size, radius2=0,
            depth=size*1.63, location=d*(.66+length+size*.815))
        tip=bpy.context.object
        tip.rotation_euler=crystal.rotation_euler
        finish(tip, (.55, .32, 1.) if n%2 else (.27,.91,1.), 'glow facet')


def probe():
    """A brass deep space explorer with a parabolic dish and long antenna. — GPT-6.3 Astra"""
    brass=(.97,.49,.09)
    white=(.91,.92,1.)
    def metal(obj, rgb, name='alloy'):
        material=bpy.data.materials.new(name)
        material.diffuse_color=(*rgb,1)
        material.metallic,material.roughness=.55,.3
        obj.data.materials.append(material)
    def pipe(start, end, radius, rgb):
        a=Vector(start)
        b=Vector(end)
        bpy.ops.mesh.primitive_cylinder_add(vertices=16,radius=radius,depth=(b-a).length,location=(a+b)/2)
        obj=bpy.context.object
        obj.rotation_euler=(b-a).to_track_quat('Z','Y').to_euler()
        metal(obj,rgb)
    axis=Vector((.15,-.86,.50)).normalized()
    right=axis.cross(Vector((0,0,1))).normalized()
    up=axis.cross(right)
    def radial(a):
        return right*cos(a)+up*sin(a)
    pipe(-axis*.84,axis*.03,.59,brass)
    pipe(-axis*.78,-axis*.62,.61,(.16,.08,.035))
    for i in range(12):
        v=radial(i*tau/12)
        pipe(v*.59-axis*.82,v*.59,.032,white)
    for side in (-1,1):
        a=Vector((0,0,0))-axis*.57
        b=a+right*side*2.14
        pipe(a,b,.062,brass)
        pipe(b,b+right*.47*side,.228,(.09,.12,.19))
        for i in range(6):
            c=b+right*side*i*.085
            pipe(c,c+right*side*.039,.274,white)
    for i in range(3):
        v=radial(tau*i/3)
        pipe(v+axis*.47,axis*1.33,.024,(.20,.12,.07))
    pipe(axis*1.22,axis*1.47,.107,brass)
    pipe(axis*1.47,axis*1.54,.069,(.05,.13,.24))
    for n in range(10):
        lo,hi=n*.103,(n+1)*.103
        bpy.ops.mesh.primitive_cone_add(vertices=60,radius1=lo,radius2=hi,
            depth=(hi**2-lo**2)*.4,location=axis*(.05+.2*(hi**2+lo**2)),end_fill_type='NOTHING')
        obj=bpy.context.object
        obj.rotation_euler=axis.to_track_quat('Z','Y').to_euler()
        metal(obj,white if n<9 else brass)


def pack(builder):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    builder()
    bpy.context.view_layer.update()
    graph=bpy.context.evaluated_depsgraph_get()
    camera=Vector((3,-6,4)).to_track_quat('Z','Y').inverted()
    points=[]
    for obj in bpy.context.scene.objects:
        if obj.type!='MESH':
            continue
        obj=obj.evaluated_get(graph)
        mesh=obj.to_mesh()
        mesh.calc_loop_triangles()
        mat=mesh.materials[0]
        info=[*[round(255*c**(1/2.2)) for c in mat.diffuse_color[:3]],
              round(255*mat.metallic),round(255*mat.roughness),255 if mat.name.lower().startswith('glow') else 0]
        normal=obj.matrix_world.to_3x3().inverted().transposed()
        for face in mesh.loop_triangles:
            for idx in face.vertices:
                v=mesh.vertices[idx]
                n=v.normal if face.use_smooth else face.normal
                points.append((camera@(obj.matrix_world@v.co),(camera@(normal@n)).normalized(),info))
        obj.to_mesh_clear()
    centre=Vector((min(p[k] for p,_,_ in points)+max(p[k] for p,_,_ in points))*.5 for k in range(3))
    radius=max((p-centre).length for p,_,_ in points)
    # Blender's bevel and sphere operations can return the same faces in
    # different orders. Keep winding, but choose a stable first corner.
    corners=[struct.pack('<3h3b6Bx',*(round(32000*x) for x in (p-centre)/radius),
                        *(round(127*x) for x in n),*colour) for p,n,colour in points]
    verts={key:i for i,key in enumerate(sorted(set(corners)))}
    triangles=[]
    for i in range(0,len(corners),3):
        a,b,c=(verts[key] for key in corners[i:i+3])
        triangles.append(min((a,b,c),(b,c,a),(c,a,b)))
    indices=[idx for tri in sorted(triangles) for idx in tri]
    print(builder.__name__,len(verts),'vertices',len(indices)//3,'triangles')
    return struct.pack('<II',len(verts),len(indices))+b''.join(verts)+struct.pack('<%dI'%len(indices),*indices)


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--check', action='store_true')
    args=parser.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [])
    data=b'VIS1'+b''.join(pack(b) for b in [station.build, visitors.saucer, probe, rock, visitors.pod])
    path=HERE.parents[1]/'hardware/xiao-wand-dashboard/visitors.bin'
    if args.check:
        assert data==path.read_bytes(), 'Rebuild the Blender visitors'
        print('Verified all five visitors')
    else:
        path.write_bytes(data)
