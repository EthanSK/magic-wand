"""Check the spaces that have to stay open after slicing. All dimensions in mm. — GPT-6.3 Astra"""
from pathlib import Path
import json
import sys

import numpy as np
from PIL import Image
from scipy.ndimage import label

import mount143 as m
from keyboard_profile import original
from plate143 import checks, LAYOUT

STEP, GRID = .2, checks.GRID


def scan(folder: Path, key: str, pose: np.ndarray, frame: dict) -> tuple:
    """Map actual bead footprints into the same axes as the assembly. — GPT-6.3 Astra"""
    machine = np.array(frame["parts"][key]["print_to_machine"])
    with np.load(folder / (key+".npz")) as archive:
        origin, filled = archive["origin"], archive["occupancy"]
        # The combined plate has two release layers of different heights.
        levels = archive["levels"] if "levels" in archive else np.arange(1, len(filled)+1)*STEP
        centres = (levels + np.r_[0.,levels[:-1]]) / 2
    assert np.allclose(machine[:3, :3], np.eye(3))
    assert label(filled)[1] == 1, key
    k, j, i = np.nonzero(filled)
    points = np.c_[i*GRID + origin[0], j*GRID + origin[1], centres[k]]
    coords = (points - machine[:3, 3] - pose[:, 3]) @ pose[:, :3]
    return coords.T, filled, origin, levels


def span(x: np.ndarray) -> float:
    """Distance across the open centre of a slot, allowing for grid cells. — GPT-6.3 Astra"""
    return float(x[x>0].min() - x[x<0].max() - GRID)


def proof(path: Path, x: np.ndarray, y: np.ndarray, cut: np.ndarray) -> None:
    """Face-on projection of the outermost deposited skin on a marked area. — GPT-6.3 Astra"""
    a, b = (np.rint(axis[cut] / GRID).astype(int) for axis in (x, y))
    image = np.full((np.ptp(b)+1, np.ptp(a)+1), 255, dtype='uint8')
    image[b.max()-b, a-a.min()] = 24
    Image.fromarray(image).resize((image.shape[1]*2, image.shape[0]*2), Image.Resampling.NEAREST).save(path)


def clearances(folder: Path, *, layout=LAYOUT) -> dict:
    frame = json.loads(layout.with_suffix(".frame.json").read_text())
    (x, y, z), layers, _, levels = scan(folder, "Wand_Ball", m.PRINT_BALL, frame)
    # Project along the full insertion route, including both lead-ins.
    bore = z > m.LIFT - m.FREE - 1
    radius = np.hypot(x[bore], z[bore]-m.LIFT).min()
    slit = span(x[z > m.LIFT + m.FREE + 1])
    neck = (levels+np.r_[0.,levels[:-1]])/2-m.PRINT_BALL[2, 3]
    joined = (layers[1:] & layers[:-1]).sum(axis=(1, 2))*GRID**2
    root = float(joined[(neck[1:] > m.BALL-.5) & (neck[1:] < m.LIFT-m.FREE)].min())
    for sign, mark in [(-1, original.mark), (1, original.revision)]:
        proof(folder / (mark+".png"), sign*y, z, (sign*x > 6.6) & (z > m.LIFT-5))
    assert m.FREE-.2 < radius < m.TUBE and slit >= m.SLIT-.3 and root > 0
    ball = dict(inscribed_bore_radius_mm=radius, slit_mm=slit, neck_min_join_mm2=root,
                marking=[original.mark, original.revision])
    (x, y, z), layers, origin, levels = scan(folder, "Keyboard_Mount", m.PRINT_MOUNT, frame)
    surface = -m.LEAF - .4 + m.BITE * m.tongue_lift(y)
    proof(folder / "tongue.png", x, -y, (z < surface+.2) & (y < -34.) & (y > -42.))
    dx, dy, dz = x-m.PIVOT[0], y-m.PIVOT[1], z-m.PIVOT[2]
    # The inserted ball and a full-width plug have to pass through the real paths.
    centre = np.abs(dx) < STEP
    mouth = span(dy[centre & (dz > 0)])
    seat = span(dy[centre & (np.abs(dz) < STEP)])
    plug = ((np.abs(x-m.PORT[0]) < m.PLUG[0]/2) & (y>0) & (y < 8))
    vertical = span(z[plug]-m.PORT[1])
    assert not np.any(plug & (abs(z-m.PORT[1]) < m.PLUG[1]/2))
    # Trace the upright hook across every interlayer bond between shelf and curl.
    above = np.arange(layers.shape[1])*GRID + origin[1]
    height = frame["parts"]["Keyboard_Mount"]["print_to_machine"][1][3] - above
    xpos = m.HALF - levels[:-1]
    overlap = (layers[1:, height > m.TOP+.25, :] & layers[:-1, height > m.TOP+.25, :]).sum((1, 2))
    joint = float(overlap[(xpos < -m.JAW-3.) & (xpos > m.END+2.)].min()*GRID**2)
    # Project the complete swept thickness of each spring leg at its middle,
    # away from the end bevels. A connected print may still have a missing leg.
    x = m.HAND * x  # leg_x describes the unreflected print section
    a = np.arctan2(abs(dy), -dz)
    r = np.hypot(dy, dz)
    widths = []
    for side in (-1, 1):
        for angle in np.linspace(*m.LEGS, 20)[1:-1]:
            for lo, hi in m.leg_x(angle):
                window = ((abs(a-angle) < .026) & (dy*side > 0) & (x > lo+.7) & (x < hi-.7) &
                          (r > m.RING-.6) & (r < m.RING + m.SPRING+.6))
                radii = np.unique(np.rint(r[window]/GRID))
                assert len(radii) >= 10 and max(np.diff(radii)) <= 2
                widths.append(len(radii)*GRID)
    assert 2*m.NECK < mouth < seat < 2*m.BALL and vertical > m.PLUG[1] and joint > 0
    clip = dict(leg_section_min_mm=min(widths), free_jaw_opening_mm=mouth, free_equator_mm=seat, plug_window_mm=vertical,
                hook_min_join_mm2=joint, marking=m.AUTHOR+" "+m.REVISION)
    return {key: {k: round(float(v), 3) if isinstance(v, (float, np.floating)) else v for k,v in data.items()}
            for key,data in [("Wand_Ball",ball), ("Keyboard_Mount",clip)]}


if __name__ == "__main__":
    print(clearances(Path(sys.argv[1])))
