"""Render the actual fitted Wand for the Dock, Diagnostics and website.

From magic-wand, run blender -b --factory-startup --python-exit-code 1
-P scripts/render_icon.py, then python3 scripts/make_images.py.
Pass -- /path/to/studio.blend to also inspect the generated scene in Blender.
"""
import gzip
import math
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "hardware/xiao-wand-dashboard/assembly.bin"


def render():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 64
    scene.cycles.max_bounces = 5
    scene.cycles.use_denoising = True
    scene.cycles.seed = 6
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
    scene.render.resolution_x = scene.render.resolution_y = 1536
    scene.render.image_settings.color_mode = "RGB"
    scene.render.image_settings.file_format = "PNG"
    scene.world = bpy.data.worlds.new("Studio")
    scene.world.color = (0.28, 0.3, 0.33)
    fitted_wand()
    studio()
    scene.render.filepath = str(ROOT / "receiver/WandArtwork.png")
    if "--" in sys.argv:
        (target,) = sys.argv[sys.argv.index("--") + 1 :]
        if Path(target).suffix != ".blend" or Path(target).exists():
            raise ValueError("Choose an unused .blend path")
        bpy.ops.wm.save_as_mainfile(filepath=str(Path(target).resolve()), compress=True, copy=True)
    bpy.ops.render.render(write_still=True)


def fitted_wand():
    # Ethan wants his actual Wand in the icon. Reuse Debug's assembled pose
    # and palette IDs. One scene unit is 100 mm. No separate model to maintain.
    raw = gzip.decompress(SOURCE.read_bytes())
    version, n, count = map(int, np.frombuffer(raw, "<u4", 3))
    if version != 1 or count % 3 or len(raw) != 12 + 4 * count + 10 * n:
        raise ValueError("Check the assembly format in scripts/debug_assembly.mjs")
    faces = np.frombuffer(raw, "<u4", count, 12).reshape(-1, 3)
    colors = np.frombuffer(raw, "<u4", n, 12 + 4 * count)
    coords = np.frombuffer(raw, "<i2", 3 * n, 12 + 4 * count + 4 * n).astype("f") * 0.0001
    # Short, unattached examples illustrate cable routing in the assembly
    # guide. Hide them for this photograph. Keep the clip and electronics.
    examples = [0xD1A73C, 0xAD5149, 0xB9634D, 0xC0392B, 0x222222, 0xE0A030, 0xA7777A]
    faces = faces[~np.isin(colors[faces[:, 0]], examples)]
    mesh = bpy.data.meshes.new("R103")
    add_object("Wand", mesh)
    mesh.vertices.add(n)
    mesh.vertices.foreach_set("co", coords)
    mesh.loops.add(faces.size)
    mesh.loops.foreach_set("vertex_index", faces.flatten().astype("i"))
    mesh.polygons.add(len(faces))
    mesh.polygons.foreach_set("loop_start", np.arange(0, faces.size, 3, dtype="i"))
    ids, indices = np.unique(colors[faces[:, 0]], return_inverse=True)
    finishes = materials()
    if finishes.keys() - set(ids):
        raise ValueError("Assembly colours changed. Review the studio finishes.")
    for value in ids:
        name = f"{value:06x}"
        mesh.materials.append(finishes[value] if value in finishes else material(name, name))
    mesh.polygons.foreach_set("material_index", indices.astype("i"))
    mesh.validate()
    mesh.update()
    # Smooth the shaft without rounding the corners of the board or gold pad.
    mesh.shade_smooth()
    mesh.set_sharp_from_angle(angle=math.radians(26))


def materials():
    # Red printed carriers, ivory-coloured keys and cool light are art direction.
    # They do not describe a required filament or an electrical state.
    finishes = {}

    def assign(ids, *args):
        mat = material(*args)
        for value in ids.split():
            finishes[int(value, 16)] = mat
        return mat

    assign("d9822b 9d4139 29a5b7 68ac89 ba75ae bf6351", "Carrier", "bf2014", 0.04, 0.39)
    assign("7a6f9b c8b04a 5b7fd6", "Switches", "161e2a", 0.06, 0.29)
    assign("ddba59", "Touch", "ffaa28", 0.86, 0.29)
    assign("303e39 333b3d", "PCB", "0c1b2b", 0.09, 0.51)
    assign("c7ccd2 aeb8c1", "Aluminium", "a0acbb", 0.82, 0.43)
    assign("d78845 ffdd68 f1c35d 6fcf7f", "Rim", "222532", 0.12, 0.43)
    carbon(assign("35383e", "Carbon fibre", "141a20", 0.35, 0.27, 0))
    keycaps(assign("e5dbc9", "Keys", "e6e4df", 0.03, 0.32, 0.006))
    led = assign("f0ddb8", "LED", "d6ffff")
    surface = led.node_tree.nodes["Principled BSDF"]
    surface.inputs["Emission Color"].default_value = (0.06, 0.82, 1, 1)
    surface.inputs["Emission Strength"].default_value = 9
    return finishes


def material(name, colour, metal=0.0, rough=0.37, width=0.0016):
    mat = bpy.data.materials.new(name)
    nodes = mat.node_tree.nodes
    surface = nodes["Principled BSDF"]
    surface.inputs["Base Color"].default_value = rgb(colour)
    surface.inputs["Metallic"].default_value = metal
    surface.inputs["Roughness"].default_value = rough
    if width:
        bevel = nodes.new("ShaderNodeBevel")
        bevel.samples = 4
        bevel.inputs["Radius"].default_value = width
        mat.node_tree.links.new(bevel.outputs[0], surface.inputs["Normal"])
    return mat


def rgb(s):
    return tuple((k / 255) ** 2.2 for k in bytes.fromhex(s)) + (1,)


def add_object(name, data):
    obj = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def node(mat, kind, *args):
    op = mat.node_tree.nodes.new("ShaderNode" + kind)
    for i, value in enumerate(args):
        if isinstance(value, bpy.types.NodeSocket):
            mat.node_tree.links.new(value, op.inputs[i])
        else:
            op.inputs[i].default_value = value
    return op


def operation(mat, op, *args):
    n = node(mat, "Math", *args)
    n.operation = op
    return n.outputs[0]


def carbon(mat):
    # Cross two diagonal threads around the cylindrical rod under a clear coat.
    x, y, z = node(mat, "SeparateXYZ", node(mat, "TexCoord").outputs["Object"]).outputs
    angle = operation(mat, "MULTIPLY", operation(mat, "ARCTAN2", x, z), 11)
    along = operation(mat, "MULTIPLY", y, 280)
    a = operation(mat, "SINE", operation(mat, "ADD", along, angle))
    b = operation(mat, "SINE", operation(mat, "SUBTRACT", along, angle))
    shade = operation(mat, "MULTIPLY_ADD", operation(mat, "MULTIPLY", a, b), 0.61, 0.5)
    blend = node(mat, "MixRGB", shade, rgb("151a21"), rgb("404855"))
    surface = mat.node_tree.nodes["Principled BSDF"]
    mat.node_tree.links.new(blend.outputs[0], surface.inputs["Base Color"])
    surface.inputs["Coat Weight"].default_value = 0.34
    surface.inputs["Coat Roughness"].default_value = 0.19


def keycaps(mat):
    # Deepen the shadow at the 0.45 mm seam so four keys survive Dock scaling.
    y = node(mat, "SeparateXYZ", node(mat, "TexCoord").outputs["Object"]).outputs[1]
    gap = operation(mat, "ABSOLUTE", operation(mat, "SUBTRACT", y, 0.83975))
    ramp = node(mat, "ValToRGB", gap)
    dark, light = ramp.color_ramp.elements
    dark.position, dark.color = 0.009, rgb("212533")
    light.position, light.color = 0.019, rgb("e6e4df")
    mat.node_tree.links.new(ramp.outputs[0], mat.node_tree.nodes["Principled BSDF"].inputs["Base Color"])


def studio():
    # Look along the shaft so the four keys fill the foreground and the XIAO
    # sits inside the rounded corner. Use perspective instead of shortening it.
    camera = add_object("Studio camera", bpy.data.cameras.new("Camera"))
    bpy.context.scene.camera = camera
    a, b, g = map(math.radians, (37, 22, 43))
    z = Vector((math.sin(a) * math.sin(b), -math.cos(a), math.sin(a) * math.cos(b)))
    x = Vector((0, 1, 0)).cross(z).normalized()
    y = z.cross(x)
    r = x * math.cos(g) + y * math.sin(g)
    u = y * math.cos(g) - x * math.sin(g)
    camera.matrix_world = Matrix((r, u, z)).transposed().to_4x4()
    camera.location = Vector((0, 1.146, 0.07)) - x * 0.06 + z * 2.47
    camera.data.lens = 36 * 2.47 / 1.229
    camera.data.clip_start = 0.01

    bpy.ops.mesh.primitive_plane_add(size=90, location=(0, 0, -0.142))
    base = material("Slate", "172940", 0, 0.87, 0)
    base.node_tree.nodes["Principled BSDF"].inputs["Specular IOR Level"].default_value = 0.04
    bpy.context.object.data.materials.append(base)
    area("Softbox", (-1.4, 1.4, 2.1), (1, 0.92, 0.81), 60, 1.05, 1.82)
    area("Gold", (-0.65, 1.87, 1.12), (1, 0.83, 0.54), 16, 0.28, 1.45)
    area("Edge", (1.9, 1.7, 0.48), (0.52, 0.84, 1), 24, 0.36, 2.9)
    area("Window", (0.58, -0.82, 1.38), (0.72, 0.86, 1), 10, 1.3, 1.1)
    area("Kicker", (-0.82, 3.8, 0.74), (0.78, 0.9, 1), 41, 0.82, 1.5)
    area("Warm rim", (-1.65, 1.1, 0.09), (1, 0.59, 0.23), 58, 0.23, 2.85)
    point("LED", (0.057, 2.2259, 0.151), 0.018, (0.055, 0.87, 1), 0.012)
    point("Ice", (0.02, 2.21, 0.33), 32, (0.13, 0.68, 1), 0.21)
    point("Pool", (0.41, 0.56, 0.34), 21, (0.18, 0.52, 1), 0.26)
    point("Rim", (-0.53, 0.86, 0.32), 22, (0.22, 0.79, 1), 0.32)
    point("Sky", (-0.149, 2.8, 0.056), 71, (0.09, 0.72, 1), 0.095, backdrop=True)
    point("Twilight", (0.38, 0.41, 0.03), 10, (0.12, 0.46, 1), 0.075, backdrop=True)


def area(name, loc, color, power, w, h):
    bulb = bpy.data.lights.new(name, "AREA")
    lamp = add_object(name, bulb)
    lamp.location = loc
    lamp.rotation_euler = (Vector((0, 1.15, 0)) - lamp.location).to_track_quat("-Z", "Y").to_euler()
    bulb.energy = power
    bulb.color = color
    bulb.shape = "RECTANGLE"
    bulb.size = w
    bulb.size_y = h


def point(name, loc, power, c, radius, *, backdrop=False):
    bulb = bpy.data.lights.new(name, "POINT")
    bulb.energy = power
    bulb.color = c
    bulb.shadow_soft_size = radius
    if backdrop:
        bulb.specular_factor = 0
        bulb.use_shadow = False
    add_object(name, bulb).location = loc


if __name__ == "__main__":
    render()
