"""Independent insertion and release checks on the actual viewer samples. — GPT-6.3 Astra"""
import json

import manifold3d as mf
import numpy as np
import trimesh

from mount143 import OUT, BALL, remade


def assembly_paths() -> dict:
    guide = json.loads((OUT / 'assembly-guide.json').read_text())
    view = guide['modules']['keyboard']
    assert view['status'].endswith('Unprinted')
    actors = view['actors']

    def read(key):
        data = trimesh.load_mesh(OUT / actors[key]['file'])
        return remade(data.vertices, data.faces)

    def matrix(pose, key):
        return np.vstack([np.asarray(pose[key]).reshape(3, 4), [0., 0., 0., 1.]])

    def mount(pose):
        m = actors["mount"]
        points = np.array(base, copy=True)
        for w, shape in zip(pose["morphs"]["mount"], m["morphGeometries"], strict=True):
            points += w * (np.asarray(shape["vertices"]) - base)
        return remade(points[indices], mesh.faces)

    # The morphs follow the unmerged STL triangle order, even on repeated vertices.
    mesh = trimesh.load_mesh(OUT / actors["mount"]["file"], process=False)
    base = mesh.vertices.copy()
    assert np.array_equal(mesh.faces.flatten(), np.arange(len(base)))
    mesh.merge_vertices()
    from scipy.spatial import cKDTree
    indices = cKDTree(base).query(mesh.vertices)[1]
    assert np.allclose(base[indices], mesh.vertices)
    steps = view["steps"]
    caps = read("caps") + read("caps_near")
    fixed = read("case")
    lead = read("lead")
    slide = []
    for pose in steps[0]["samples"]:
        transform = np.linalg.inv(matrix(pose, "case"))
        placed = mount(pose).transform((transform @ matrix(pose, "mount"))[:3])
        slide.append([abs((placed ^ caps).volume()), abs((placed ^ fixed).volume()),
                      abs((placed ^ lead.transform((transform @ matrix(pose, "lead"))[:3])).volume()) if "lead" in pose else 0.])
    print("Slide clearance check", np.max(slide, axis=0), flush=True)
    # Revolving contact surfaces coincide. Check for material deep inside the
    # ball, plus the entire rigid neck and flared sleeve on the extraction path.
    release = []
    sphere = mf.Manifold.sphere(BALL-.2, 100)
    ball = read("ball")
    stem = ball - mf.Manifold.sphere(BALL+.05, 120)
    rod = read("rod")
    for pose in steps[-1]["samples"]:
        joint = mount(pose)
        local = np.linalg.inv(matrix(pose, "mount"))
        at = (local @ matrix(pose, "ball"))[:3]
        tube = rod.transform((local @ matrix(pose, "rod"))[:3])
        release.append([abs((joint ^ sphere.transform(at)).volume()), abs((joint ^ stem.transform(at)).volume()),
                        abs((joint ^ tube).volume()), abs((caps ^ tube).volume())])
    # Allow sub-micron roundoff at the planar contacts with the case only.
    assert np.max(slide) < .05 and np.max(release) < .001, (np.max(slide, axis=0), np.max(release, axis=0))
    return {"slide_samples": len(slide), "lift_samples": len(release),
            "peak_slide_overlap_mm3": dict(zip(("keys", "case", "plug"), np.max(slide, axis=0).round(5).tolist())),
            "peak_lift_overlap_mm3": dict(zip(("ball_core", "stem", "tube", "keys"), np.max(release, axis=0).round(5).tolist()))}


if __name__ == '__main__':
    print(assembly_paths())
