"""Build the small travellers in Blender and export one compact indexed mesh each.

From the component directory run blender -b -t 4 --factory-startup --python-exit-code 1
-P scripts/observatory/encounters.py -- [--check]. Coordinates in the data are
right-handed, one unit from centre to the most distant point.
"""
import argparse
from math import cos, sin, tau, sqrt
from pathlib import Path
import struct
import sys

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import station
import visitors
import expedition
import science
import outposts


def contact_shadows(verts,triangles):
    """Bake sky visibility at each corner. Only the moving sun casts a live shadow. — GPT-6.3 Astra"""
    values=[struct.unpack('<3h3b6Bx',v) for v in verts]
    positions=[Vector(v[:3])/32000 for v in values]
    tree=BVHTree.FromPolygons(positions,triangles,all_triangles=True)
    directions=[]
    for i in range(24):
        # Cosine-weighted Fibonacci hemisphere.
        angle=tau*i*.61803398875
        t=(i+.5)/24
        directions.append(Vector((sqrt(t)*cos(angle),sqrt(t)*sin(angle),sqrt(1-t))))
    for raw,v,p in zip(verts,values,positions):
        normal=Vector(v[3:6]).normalized()
        basis=normal.to_track_quat('Z','Y')
        origin=p+normal*.0005
        hit=0
        for ray in directions:
            distance=tree.ray_cast(origin,basis@ray,.29)[3]
            if distance is not None:
                hit+=1-distance/.29
        yield raw[:-1]+bytes([round(255*(1-hit/len(directions)))])


def pack(name,builder):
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
    triangles.sort()
    indices=[idx for tri in triangles for idx in tri]
    print(builder.__name__,len(verts),'vertices',len(indices)//3,'triangles')
    data=b''.join(contact_shadows(verts,triangles))
    return struct.pack('<16sII',name.encode(),len(verts),len(indices))+data+struct.pack('<%dI'%len(indices),*indices)


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--check', action='store_true')
    args=parser.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [])
    # Names travel with the geometry so a change in encounter order can
    # never silently exchange the materials or identity of two craft.
    fleet=[('station',station.build), ('shuttle',expedition.shuttle), ('saucer',visitors.saucer),
           ('telescope',science.telescope), ('tug',expedition.tug), ('sail',outposts.sail),
           ('lander',science.lander), ('ark',visitors.ark), ('habitat',outposts.habitat),
           ('voyager',science.voyager), ('explorer',expedition.explorer),
           ('asteroid',outposts.asteroid), ('skiff',visitors.skiff), ('clipper',expedition.clipper),
           ('relic',visitors.relic), ('rover',science.rover), ('yard',expedition.yard),
           ('courier',visitors.courier), ('capsule',science.capsule)]
    data=b'VIS2'+b''.join(pack(name,b) for name,b in fleet)
    path=HERE.parents[1]/'hardware/xiao-wand-dashboard/visitors.bin'
    if args.check:
        assert data==path.read_bytes(), 'Rebuild the Blender visitors'
        print('Verified all nineteen visitors')
    else:
        path.write_bytes(data)
