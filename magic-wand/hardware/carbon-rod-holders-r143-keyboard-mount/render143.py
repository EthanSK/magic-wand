"""Render the extension directly from the same poses as Wand Assembly in Blender. — GPT-6.3 Astra"""
from hashlib import sha256
from pathlib import Path
import json
import subprocess
import sys
from math import radians

import bpy
import numpy as np
from mathutils import Matrix, Vector

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from keyboard_profile import current, original
GUIDE = current.output / 'assembly-guide.json'
WEBSITE = HERE.parents[2] / "docs/extensions"
if current != original:
    WEBSITE /= current.revision.lower()
SCENE = bpy.context.scene


def finish(name: str, color: str, metal: float, roughness: float) -> bpy.types.Material:
    surface = bpy.data.materials.new(name)
    surface.use_nodes = True
    shader = surface.node_tree.nodes.get("Principled BSDF")
    rgb = [int(color[i:i+2], 16) / 255 for i in (1, 3, 5)]
    shader.inputs["Base Color"].default_value = [((v + .055) / 1.055)**2.4 for v in rgb] + [1.]
    shader.inputs["Metallic"].default_value = metal
    shader.inputs["Roughness"].default_value = roughness
    return surface


def actor_object(key: str, actor: dict, weights: list) -> bpy.types.Object:
    if weights:
        # The guide's spring targets use the original STL triangle order. Combine
        # these before Blender merges vertices so the parked clip really grips.
        data = (GUIDE.parent / actor["file"]).read_bytes()
        triangles = np.frombuffer(data, dtype="3f4,(3,3)f4,u2", offset=84)
        base = triangles["f1"].reshape(-1, 3)
        points = base.copy()
        for amount, target in zip(weights, actor["morphGeometries"]):
            points += amount * (np.asarray(target["vertices"]) - base)
        mesh = bpy.data.meshes.new(key)
        mesh.from_pydata(points.tolist(), [], np.arange(len(points)).reshape(-1, 3).tolist())
        mesh.update()
        obj = bpy.data.objects.new(key, mesh)
        SCENE.collection.objects.link(obj)
        weld = obj.modifiers.new("Join matching corners", "WELD")
        weld.merge_threshold = .0001
    elif "file" in actor:
        path = (GUIDE.parent / actor["file"]).resolve()
        bpy.ops.wm.stl_import(filepath=str(path), use_mesh_validate=True)
        obj = bpy.context.object
    else:
        geometry = actor["geometry"]
        mesh = bpy.data.meshes.new(key)
        mesh.from_pydata(geometry["vertices"], [], geometry["faces"])
        mesh.update()
        obj = bpy.data.objects.new(key, mesh)
        SCENE.collection.objects.link(obj)
    obj.name = key
    color, metal, roughness = actor.get("color", "#999999"), .12, .37
    if key == "rod":
        color, metal, roughness = "#303344", .48, .25
    elif key in ("deck", "keyboard", "case"):
        color, metal = "#bac0cd", .68
    elif key in ("keys", "caps", "keycaps"):
        color = "#f8f9fa"
    elif color.lower() == "#af7933":
        color, metal = "#c48a46", .32
    obj.data.materials.append(finish(key, color, metal, roughness))
    # Highlights catch real edges. Only the rendering has the small edge softening.
    bevel = obj.modifiers.new("Edge highlights", "BEVEL")
    bevel.width = .18 if key in ("deck", "case", "keyboard", "caps", "keycaps", "keys") else .055
    bevel.segments = 3
    bevel.angle_limit = radians(37)
    bevel.harden_normals = True
    return obj


def softbox(name: str, location: tuple, size: float, watts: int, rgb: tuple) -> None:
    light = bpy.data.lights.new(name, "AREA")
    light.energy, light.color, light.shape, light.size = watts, rgb, "DISK", size
    obj = bpy.data.objects.new(name, light)
    SCENE.collection.objects.link(obj)
    obj.location = location
    obj.rotation_euler = (-obj.location).to_track_quat("-Z", "Y").to_euler()


def studio() -> bpy.types.Object:
    SCENE.render.engine = "CYCLES"
    SCENE.cycles.samples = 20
    SCENE.cycles.use_denoising = True
    SCENE.cycles.max_bounces = 5
    SCENE.render.film_transparent = True
    SCENE.render.image_settings.file_format = "PNG"
    SCENE.render.image_settings.color_mode = "RGBA"
    SCENE.render.resolution_x, SCENE.render.resolution_y = 1500, 800
    SCENE.render.resolution_percentage = 100
    SCENE.view_settings.view_transform = "AgX"
    SCENE.view_settings.look = "AgX - Medium High Contrast"
    SCENE.world = bpy.data.worlds.new("Soft daylight")
    SCENE.world.use_nodes = True
    background = SCENE.world.node_tree.nodes.get("Background")
    background.inputs["Color"].default_value = (.64, .68, .78, 1.)
    background.inputs["Strength"].default_value = .52
    softbox("Window", (-260, -310, 450), 310, 3450000, (1., .92, .84))
    softbox("Fill", (370, -45, 210), 255, 1450000, (.79, .88, 1.))
    softbox("Edge", (55, 330, 255), 210, 2700000, (.88, .93, 1.))
    lens = bpy.data.cameras.new("Extension")
    camera = bpy.data.objects.new("Extension", lens)
    SCENE.collection.objects.link(camera)
    SCENE.camera = camera
    lens.type, lens.clip_end = "ORTHO", 5000.
    camera.rotation_euler = (-Vector((current.hand * .55, -1.1, 1.22))).to_track_quat("-Z", "Y").to_euler()
    return camera


def render(job: Path) -> None:
    module = json.loads(GUIDE.read_text())["modules"]["keyboard"]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    global SCENE
    SCENE = bpy.context.scene
    camera = studio()
    poses = {tag: module["steps"][step]["samples"][sample] for tag, (step, sample) in module["stills"].items()}
    weights = poses["park"]["morphs"]
    assert weights == poses["aim"]["morphs"]
    actors = {key: actor_object(key, spec, weights.get(key)) for key, spec in module["actors"].items()}
    # One fixed camera for both views so only the mechanism changes as people compare them.
    bpy.context.view_layer.update()
    orientation = camera.rotation_euler.to_matrix()
    bounds = []
    for pose in poses.values():
        for key, obj in actors.items():
            if key not in pose:
                continue
            transform = Matrix([pose[key][i:i+4] for i in (0, 4, 8)] + [[0, 0, 0, 1]])
            bounds.extend(orientation.transposed() @ (transform @ Vector(v)) for v in obj.bound_box)
    lo, hi = [Vector([fn(p[i] for p in bounds) for i in range(3)]) for fn in (min, max)]
    camera.location = orientation @ ((lo + hi) / 2 + Vector((0, 0, 900)))
    camera.data.ortho_scale = max(hi.x-lo.x, (hi.y-lo.y)*1500/800) * 1.075
    job.mkdir(parents=True, exist_ok=True)
    WEBSITE.mkdir(parents=True, exist_ok=True)
    hashes = {"guide": sha256(GUIDE.read_bytes()).hexdigest(), "images": {}}
    for tag, pose in poses.items():
        for key, obj in actors.items():
            obj.hide_render = key not in pose
            if key in pose:
                obj.matrix_world = Matrix([pose[key][i:i+4] for i in (0, 4, 8)] + [[0, 0, 0, 1]])
        SCENE.render.filepath = str(job / (tag+".png"))
        bpy.ops.render.render(write_still=True)
        subprocess.run(["cwebp", "-quiet", "-q", "94", SCENE.render.filepath, "-o",
                        str(WEBSITE / (tag+".webp"))], check=True)
        hashes["images"][tag] = sha256((WEBSITE / (tag+".webp")).read_bytes()).hexdigest()
    (GUIDE.parent/"illustrations.json").write_text(json.dumps(hashes, indent=2)+"\n")


if __name__ == "__main__":
    render(Path(sys.argv[sys.argv.index("--")+1]).resolve())
