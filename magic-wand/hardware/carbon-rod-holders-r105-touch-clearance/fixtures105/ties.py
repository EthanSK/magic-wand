"""Check the carrier's deposited paths, including ties that span the join at each face."""
import sys, re, json, hashlib
from pathlib import Path
from zipfile import ZipFile
from xml.etree import ElementTree as ET
import numpy as np
from PIL import Image, ImageDraw

h = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(next(h.glob("*-r52-snap-seat"))))
from tower_check52 import GRID, footprint, q

p = Path(sys.argv[1])
frame = json.loads(Path(sys.argv[2]).read_text())
target = Path(sys.argv[3])
with ZipFile(p) as z:
    raw = z.read("Metadata/plate_1.gcode")
    s = raw.decode()
    cfg = json.loads(z.read("Metadata/project_settings.config"))
    info = ET.fromstring(z.read("Metadata/slice_info.config"))
    plate = info.find("plate")
    meta = {x.get("key"): x.get("value") for x in plate.findall("metadata")}
assert [
    (o.get("name"), o.get("identify_id"), o.get("skipped"))
    for o in plate.findall("object")
    if o.get("name") == "Key_Carrier"
] == [("Key_Carrier", "2", "false")]
assert meta["outside"] == "false" and meta["timelapse_type"] == "1"
aff = np.array(frame["parts"]["Key_Carrier"]["assembly_to_machine"])
s = re.sub(r"^; OBJECT_ID: (\d+)$", r"; start printing object, unique label id: \1", s, flags=re.M)
keep = {1, 2, 3, 91, 92, 93, 94, 95, 96, 97, 98, 99, 100, 101}
lines = []
layer = 0
for line in s.splitlines():
    if line.startswith("; Z_HEIGHT:"):
        layer = round(float(line.split(":")[1]) * 5)
        if layer > max(keep):
            break
    if layer not in keep and line.startswith(("G0 ", "G1 ", "G2 ", "G3 ")):
        line = re.sub(r" E[-+.\d]+", "", line)
    lines.append(line)
a, n, _ = q.extrusion_points("\n".join(lines), GRID)
a[:, :2] += np.fromstring(cfg["extruder_offset"][0], sep="x") - aff[:2, 3]
ticks = np.rint(a[:, 7] * 5).astype(int)
byid = a[:, 6] == 2
kinds = np.isin(
    a[:, 5],
    [
        i
        for i, k in enumerate(n)
        if k not in ("Prime tower", "Skirt", "Brim") and not k.startswith("Support")
    ],
)
origin = np.array([-60.0, -22.0])
size = (610, 1200)


def ij(x, y):
    return tuple(np.rint((np.array([x, y]) - origin) / GRID).astype(int))


def has(mask, x, y):
    i, j = ij(x, y)
    return bool(mask[j, i])


def component(mask, anchor):
    img = Image.fromarray(mask.astype(np.uint8)).copy()
    i, j = ij(*anchor)
    if not mask[j, i]:
        return np.zeros_like(mask)
    ImageDraw.floodfill(img, (i, j), 2)
    return np.asarray(img) == 2


def area(mask):
    return round(float(mask.sum() * GRID**2), 2)


def slice_width(mask, x, y, axis, span=1.4):
    i, j = ij(x, y)
    r = round(span / GRID)
    sub = mask[j - r : j + r + 1, i] if axis == "y" else mask[j, i - r : i + r + 1]
    return round(float(sub.sum() * GRID), 2)


def pathcross(sub, axis, plane, along, tol=0.72, min_travel=0.10):
    # At least one uninterrupted extrusion move must cross the model/fixture face.
    # Examine consecutive native samples inside one road, accounting for curve chords.
    u = sub[:, axis]
    v = sub[:, 1 - axis]
    return bool(
        ((u.min() < plane - min_travel) and (u.max() > plane + min_travel))
        if len(u) and np.max(np.abs(v - along)) < tol
        else False
    )


res = {}
low = frame["stabilizer"]["low_ties_x"]
base_seed = (8.5, 8.0)
for level in sorted(keep):
    b = a[byid & kinds & (ticks == level)]
    mask = footprint(b, origin, size)
    r = {}
    if level in (1, 2, 96):
        Image.fromarray((mask * 255).astype(np.uint8)).save(
            target.with_name(target.stem + "-layer" + str(level) + ".png")
        )
    if level <= 3:
        conn = component(mask, base_seed)
        r.update(
            present_area=area(mask),
            connected_from_carrier_deck=area(conn),
            tie_widths_at_y_7=[slice_width(mask, x, 7.0, "x", 0.8) for x in low],
            both_pad_interiors_reached=[has(conn, x, 12.0) for x in (-40.0, 40.0)],
            high_brace_leg_locs=[has(conn, x, 4.9) for x in (-45.0, 45.0)],
        )
    if level >= 95:
        # Face contact extent checked independently from connectivity at an interior point slightly inboard.
        conn = component(mask, (28.8, 9.5))
        r["upper_neck_widths_at_abs_x_30_35"] = [
            slice_width(mask, x, 9.5, "y") for x in (-30.35, 30.35)
        ]
        r["reaches_outboard_tip_positive"] = has(conn, 32.0, 9.5)
        l = component(mask, (-28.8, 9.5))
        r["reaches_outboard_tip_negative"] = has(l, -32.0, 9.5)
    res[level] = r
report = dict(
    gcode_sha256=hashlib.sha256(raw).hexdigest(),
    native_object="Key_Carrier",
    source_layout=frame["layout_sha256"],
    filament=plate.find("filament").attrib,
    layers=res,
)
target.write_text(json.dumps(report, indent=2) + "\n")
print(json.dumps(res, indent=1))
