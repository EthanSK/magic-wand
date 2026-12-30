"""Compare both native Studio passes to the actual development meshes. — GPT-6.3 Astra"""
from pathlib import Path
import json
import sys

import manifold3d as mf
import numpy as np
from PIL import Image, ImageDraw, ImageChops
import trimesh

from plate143 import digest, LAYOUT, PLATE, OUT, TEMPLATE, checks
from audit130 import native_paths, verify118
from mass104 import count
from interfaces143 import clearances
from keyboard_profile import current
from paths143 import assembly_paths

GRID = checks.GRID


def section(solid: mf.Manifold, z: float, origin: np.ndarray, shape: tuple) -> np.ndarray:
    """The even-odd fill preserves the socket, slots and other working openings. — GPT-6.3 Astra"""
    mask = Image.new("1", shape[::-1])
    for loop in solid.slice(z).to_polygons():
        ring = Image.new("1", mask.size)
        points = np.rint((loop-origin) / GRID).astype(int)
        ImageDraw.Draw(ring).polygon([tuple(point) for point in points], fill=1)
        mask = ImageChops.logical_xor(mask, ring)
    return np.asarray(mask)


def inspect_layers(points: np.ndarray, spec: dict, quality: Path, *, plate=PLATE, schedule=None) -> dict:
    """Scan the deposited widths and the amount of unsupported material at every layer. — GPT-6.3 Astra"""
    path = plate / spec["source"]
    assert digest(path) == spec["source_sha256"]
    mesh = trimesh.load_mesh(path)
    mesh.apply_transform(spec["print_to_machine"])
    assert mesh.is_volume and mesh.body_count == 1
    solid = mf.Manifold(mf.Mesh(mesh.vertices.astype("f"), mesh.faces.astype("uint32")))
    assert solid.status() == mf.Error.NoError
    origin = np.floor(mesh.bounds[0, :2])-2
    shape = tuple(np.ceil((mesh.bounds[1, :2]+2-origin)[::-1] / GRID).astype(int))
    assert np.max(np.abs(np.array([points[:, :2].min(0), points[:, :2].max(0)]) - mesh.bounds[:, :2])) < .8
    levels, starts = np.unique(np.round(points[:, 7], 3), return_index=True)
    assert abs(levels[-1]-mesh.bounds[1, 2]) < .21 and levels[0] == .2
    expected_levels = np.arange(1, len(levels)+1) * .2 if schedule is None else schedule
    assert len(expected_levels) == len(levels) and np.allclose(levels, expected_levels)
    heights = np.diff(np.r_[0., levels])
    # A bridge can use a nozzle-diameter strand on a thinner scheduled layer. Its
    # bead height is not the layer step. Check bead classes at the calling site.
    fractions, plots, scans = [], [], []
    previous = None
    for i, rows in enumerate(np.split(points, starts[1:])):
        z = levels[i]
        actual = checks.footprint(rows, origin, shape)
        assert actual.any()
        centre = z - heights[i]/2
        expected = section(solid, centre, origin, shape)
        # When a layer centre coincides with a flat window end, Studio can take
        # either adjacent contour. Evaluate both sides within one micron.
        outside = actual & ~checks.dilation(expected, 3)
        if outside.any():
            for side in (-.001, .001):
                outside &= ~checks.dilation(section(solid, float(centre)+side, origin, shape), 3)
        overhang = actual & ~checks.dilation(previous, 1) if i else np.zeros_like(actual)
        joint = int(np.count_nonzero(actual & previous)) if i else int(actual.sum())
        fractions.append((float(z), int(outside.sum()), int(overhang.sum()), joint))
        previous = actual
        if i in (0, 1, len(levels)-1) or i % max(1, len(levels)//9) == 0:
            # Grey is nominal plastic, blue is extruded material, amber overhang, red excess.
            image = np.full((*shape, 3), 250, dtype="uint8")
            image[expected], image[actual] = (198, 205, 219), (20, 90, 118)
            image[overhang], image[outside] = (235, 157, 25), (190, 35, 55)
            tile = Image.fromarray(image[::-1])
            ImageDraw.Draw(tile).text((3, 2), f"{z:g} mm", fill="#15181f")
            plots.append(tile)
        scans.append(actual)
    sheet = Image.new("RGB", (3*shape[1], ((len(plots)+2)//3)*shape[0]), "white")
    for i, tile in enumerate(plots):
        sheet.paste(tile, ((i%3)*shape[1], (i//3)*shape[0]))
    sheet.save(quality)
    values = np.array(fractions)
    report = {}
    for label, column, method in [("outside_0.3_mm", 1, np.argmax), ("new_overhang", 2, np.argmax),
                                  ("least_previous_layer_overlap", 3, np.argmin)]:
        row = values[method(values[:, column])]
        report[label] = dict(z_mm=float(row[0]), area_mm2=round(float(row[column] * GRID**2), 3))
    np.savez_compressed(quality.with_suffix(".npz"), origin=origin, occupancy=np.asarray(scans), levels=levels)
    return report


def audit(work: Path) -> None:
    frame = json.loads(LAYOUT.with_suffix(".frame.json").read_text())
    assert digest(TEMPLATE) == frame["profile_source_sha256"] and digest(LAYOUT) == frame["layout_sha256"]
    names = checks.NAMES = verify118.NAMES = frame["names"]
    geometry = json.loads(current.geometry.read_text())
    assert geometry["guide"] == digest(OUT/"assembly-guide.json")
    assert names == list(geometry["parts"])
    for key in names:
        assert frame["parts"][key]["source_sha256"] == geometry["parts"][key]["printed"]["sha256"]
    reference = verify118.motion_settings(LAYOUT)
    result = dict(layout=digest(LAYOUT), guide=digest(OUT/"assembly-guide.json"), physical_fit_verified=False,
                  process="Offline A1 mini PETG prototype. Nominal bead checks cannot establish spring life or friction.")
    result["assembly"] = assembly_paths()
    for run in ("primary", "reopened"):
        folder = work/run
        stats, rows = native_paths(folder, reference, LAYOUT, names)
        stats["weight"] = count(folder/"Complete.gcode.3mf")
        stats["sections"] = {key: inspect_layers(rows[key], frame["parts"][key], folder/(key+".png"))
                             for key in names}
        print(run, stats["sections"], stats["weight"]["model_g"], flush=True)
        stats["interfaces"] = clearances(folder)
        print(run, stats["interfaces"], flush=True)
        result[run] = stats
    assert abs(result["primary"]["weight"]["model_g"] - result["reopened"]["weight"]["model_g"]) < .05
    (PLATE/"checks.json").write_text(json.dumps(result, indent=2, allow_nan=False)+"\n")


if __name__ == "__main__":
    audit(Path(sys.argv[1]).resolve())
