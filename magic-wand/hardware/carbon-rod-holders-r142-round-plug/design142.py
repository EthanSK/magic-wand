"""Add a removable lower plug to the existing full-length, six-grip Wand guide."""
from pathlib import Path
from hashlib import sha256
import json
import os
import subprocess
import sys

import numpy as np
import trimesh
import plug142 as model

HERE = Path(__file__).resolve().parent
H = HERE.parent
OUT = HERE / "exports"
NEW = OUT / "assembly-guide.json"
ASSEMBLY = H / "carbon-rod-holders/assembly"
[PRIOR] = H.glob("carbon-rod-holders-r141-*/exports/assembly-guide.json")
REVISION = "R142"
LABEL = f"{REVISION} · Rounded rod plug"
PART = "R142_Rod_End"
sys.path.extend([str(ASSEMBLY), *(str(p) for p in sorted(H.glob("carbon-rod-holders-r*")))])
from register_assembly import register_assembly


def read(path):
    return json.loads(path.read_text())


def sha(path):
    return sha256(path.read_bytes()).hexdigest()


def write(path, value):
    path.write_text(json.dumps(value, indent=2, allow_nan=False) + "\n")


def inherit():
    """Carry every existing mesh and pose, including the interchangeable grips."""
    assert read(PRIOR.parent/"fit.json")["guide"] == sha(PRIOR)
    doc = read(PRIOR)
    table = doc["sources"]["meshes_sha256"]
    hashes = {}
    trials = [t["module"] for t in doc["gripTrials"] if "module" in t]
    for module in [*doc["modules"].values(), *trials]:
        for actor in module["actors"].values():
            for field in ("file", "morphFile"):
                if field not in actor:
                    continue
                path = (PRIOR.parent / actor[field]).resolve(strict=True)
                local = os.path.relpath(path, OUT)
                if local not in hashes:
                    hashes[local] = sha(path)
                assert hashes[local] == table[actor[field]]
                actor[field] = local
    assert sorted(hashes.values()) == sorted(table.values())
    assert not doc["physical_fit_verified"]
    doc.update(revision=REVISION, sources=dict(parent_guide_sha256=sha(PRIOR), meshes_sha256=hashes))
    return doc


def fitted(rod, y):
    # The cap's shoulder is at local Z=0. Positive Z points into the
    # lower bore, along the assembled rod towards the keys.
    mat = model.WAND.copy()
    mat[1, 3] = round(float(y), 5)
    return dict(rod=rod, end=mat.flatten().tolist())


def module(doc, mesh, plug):
    whole = doc["modules"]["whole"]
    actor = whole["actors"]["rod"]
    rod = whole["steps"][0]["samples"][0]["rod"]
    stock = trimesh.load_mesh(OUT / actor["file"], process=False)
    y = stock.vertices @ np.asarray(rod[4:7]) + rod[7]
    tube_end = float(y.min())
    assert np.isclose(model.WAND[1,3], tube_end)
    dims = read(H/"carbon-rod-holders-r4/parameters.json")["rod"]
    radii = np.hypot(stock.vertices[:,0], stock.vertices[:,2])
    assert np.allclose([2*radii.min(),2*radii.max()],[dims["inside_diameter"],dims["diameter"]])
    length = read(H/"assembly-blueprint/manifest.json")["products"]["tube"]["nominal_stock_length_mm"]
    assert np.isclose(np.ptp(y),length)
    tip = float(mesh.bounds[1,2])
    bottom = float(mesh.bounds[0,2])
    assert tip > 0 > bottom
    radius = float(np.max(np.linalg.norm(mesh.vertices[:,:2],axis=1)))
    # Start with the stem and open end clearly apart. The grip goes on
    # first. Reversing this path frees the tube before the grip comes off.
    gap = 4.
    lo = tube_end - tip - gap + bottom
    frame = [[-radius-2,lo-3,-radius-2],[radius+2,tube_end+11,radius+2]]
    whole["frameBounds"][0][1] = min(whole["frameBounds"][0][1],lo-4)
    whole["frameBounds"][0][2] = min(whole["frameBounds"][0][2],-radius-3)
    whole["rodMounts"].append(dict(id="plug",onStock=True))
    whole["finalCaption"] = "Check the grip and the rounded end. Make sure the keys and touchpad move freely."
    def slide(a,b):
        return [fitted(rod, tube_end-t) for t in np.linspace(a,b,41)]
    detail = dict(label="Rod end plug",status=LABEL,
        note="Fit the grip first. Pull the plug straight out before changing the grip.",
        actors=dict(rod=actor, end=dict(label="Rounded plug",file=plug.name,color="#e6a948")),
        frameBounds=frame,rotation=[0.38,0.23,-0.53],
        steps=[
            dict(title="Line up the plug", caption="Point the narrow end into the bottom of the rod.",
                 duration=1.3,samples=slide(tip+gap,tip)),
            dict(title="Press the plug in", caption="Press gently until the shoulder covers the rim. Stop if it binds.",
                 duration=2.8,samples=slide(tip,0.)),
            dict(title="Check the rounded end", caption="Check that the plug stays in when you give it a light tug.",
                 duration=1.7,samples=[fitted(rod,tube_end)])
        ])
    doc["modules"]["plug"] = detail
    doc["print_components"]["plug"] = [PART]
    doc["sources"]["meshes_sha256"][plug.name] = sha(plug)
    grips = {}
    for trial in doc["gripTrials"]:
        sleeve = trial.get("module", doc["modules"]["grip"])
        shape = trimesh.load_mesh(OUT/sleeve["actors"]["sleeve"]["file"], process=False)
        mat = sleeve["steps"][-1]["samples"][-1]["sleeve"]
        near = float((shape.vertices @ np.array(mat[4:7])+mat[7]).min())
        assert np.isclose(near, trial["bottom"])
        clearance = near - (tube_end + tip)
        assert clearance > 0
        grips[trial["id"]] = round(clearance,4)
    return dict(rod_end_y_mm=tube_end,stock_length_mm=length,
                nominal_diameters_mm=np.round([2*radii.min(),2*radii.max()],4).tolist(),
                grip_clearance_mm=grips)


def check(path):
    from hinge129 import verify
    assembled = subprocess.check_output(["node", HERE/"verify142.mjs", PRIOR, path],text=True)
    return dict(viewer=json.loads(assembled),hinge_mm=verify(path))


def guide(plug):
    doc = inherit()
    mesh = trimesh.load_mesh(plug)
    assert mesh.is_volume and mesh.is_watertight
    solid = model.M(model.mf.Mesh(np.array(mesh.vertices, np.float32),np.array(mesh.faces, np.uint32)))
    assert solid.status() == model.mf.Error.NoError and len(solid.decompose()) == 1
    result = module(doc, mesh, plug)
    NEW.write_text(json.dumps(doc,separators=(",",":"),allow_nan=False)+"\n")
    result.update(check(NEW))
    result.update(guide=sha(NEW),file=plug.name,sha256=sha(plug),
                  physical_fit_verified=False,volume_mm3=round(float(mesh.volume),4))
    write(OUT/"assembly-fit.json",result)


def register():
    fit = read(OUT/"assembly-fit.json")
    assert sha(NEW)==fit["guide"] and sha(OUT/fit["file"])==fit["sha256"]
    assert all(sha(OUT/k)==v for k,v in read(NEW)["sources"]["meshes_sha256"].items())
    assert all(fit[k]==v for k,v in check(NEW).items())
    assert read(ASSEMBLY/"catalog.json")["current"] in ("r141","r142")
    register_assembly(NEW,"r142",LABEL,make_current=True,group_keys=True)
    assert sha(NEW)==fit["guide"]


if __name__ == "__main__":
    if "--register" in sys.argv:
        register()
    else:
        guide(OUT / f"{model.NAME}-assembly.stl")
