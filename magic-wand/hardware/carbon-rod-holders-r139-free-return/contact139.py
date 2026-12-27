"""Check projected coverage, the mouth's passage and the peel route. GPT-6.3 Astra."""
from pathlib import Path
from zipfile import ZipFile
from xml.etree import ElementTree as ET
import sys
from PIL import Image
import numpy as np
from shapely import points, STRtree

import audit139 as kit
import backing139 as plate
from plate139 import CARRIER, NEW, read, sha


def direct(p, lower):
    """Only a point within an underlying line's actual width earns credit."""
    if not len(lower):
        return np.zeros(len(p), bool)
    ij = STRtree(points(lower[:, :2])).query(
        points(p[:, :2]), predicate="dwithin", distance=lower[:, 3].max() * 0.5
    )
    hit = np.linalg.norm(p[ij[0], :2] - lower[ij[1], :2], axis=1) <= 0.5 * lower[ij[1], 3]
    return np.bincount(ij[0][hit], minlength=len(p)) > 0


def unbacked(p, ok):
    """Longest printed run with unbacked centres including the two end intervals."""
    delta = np.linalg.norm(np.diff(p[:, :2], axis=0), axis=1)
    runs = []
    start = 0
    for end in np.r_[np.flatnonzero((delta > 0.051) | (ok[:-1] & ok[1:])), len(delta)]:
        if end > start:
            runs.append((float(sum(delta[start:end])), start, end, bool(ok[start] and ok[end])))
        start = end + 1
    if not runs:
        return 0.0, 0.0
    a = max(runs)[0]
    return round(a, 3), round(max((s for s, _, _, bound in runs if not bound), default=0.0), 3)


def horizontal(a, b):
    if not len(b):
        return np.inf
    # Search well beyond the largest combined half widths in this part.
    ij = STRtree(points(b[:, :2])).query(points(a[:, :2]), predicate="dwithin", distance=1.4)
    if not ij.size:
        return np.inf
    return np.min(
        np.linalg.norm(a[ij[0], :2] - b[ij[1], :2], axis=1) - 0.5 * (a[ij[0], 3] + b[ij[1], 3])
    )


def course(rows, z):
    return rows[np.isclose(rows[:, 7], z, atol=0.001)]


def region(w):
    # Helper only. Deck starts above 6.4 outside the shoulder cut-ins.
    x, y = w[:, :2].T
    return (y < 6.14) | ((abs(x) > 2.34) & (abs(x) < 4.15) & (y < 6.86))


PITCH = 0.02
EDGE = 9.2


def footprint(rows):
    """Sample the union of actual variable width tracks over the joint."""
    width = round(2 * EDGE / PITCH)
    a = np.zeros((width, width), bool)
    rows = rows[np.max(np.abs(rows[:, :2]), axis=1) < EDGE - 0.48]
    for radius in np.unique(rows[:, 3] / 2):
        centres = rows[rows[:, 3] / 2 == radius, :2]
        n = int(np.ceil(radius / PITCH))
        u, v = np.mgrid[-n : n + 1, -n : n + 1].reshape(2, -1)
        for start in range(0, len(centres), 128):
            x, y = ((centres[start : start + 128] + EDGE) / PITCH).T
            xx = np.rint(x[:, None]) + u
            yy = np.rint(y[:, None]) + v
            hit = (xx - x[:, None]) ** 2 + (yy - y[:, None]) ** 2 <= (radius / PITCH) ** 2
            a[yy[hit].astype(int), xx[hit].astype(int)] = True
    return a


def cover(part, base, prop, box, dest):
    """Use centreline overlap for unsupported runs, full discs for area."""
    x0, y0, x1, y1 = box
    # Use a local window for the plotted XY projection and geometric checks.
    midpoint = np.array([(x0 + x1) / 2, (y0 + y1) / 2])

    def stamp(p):
        buf = p.copy()
        buf[:, :2] -= midpoint
        return footprint(buf)

    before, roof, printed = map(stamp, (base, prop, part))
    y, x = np.indices(printed.shape) * PITCH - EDGE
    scope = (abs(x) < (x1 - x0) / 2) & (abs(y) < (y1 - y0) / 2)
    selected = printed & scope
    above = (before | roof) & selected
    if dest:
        image = np.full((*printed.shape, 3), 248, dtype="uint8")
        image[before] = [47, 83, 96]
        image[roof] = [82, 156, 202]
        image[printed] = [214, 84, 52]
        image[printed & (roof | before)] = [18, 102, 64]
        Image.fromarray(image[::-1]).save(dest)
    a, b = part[:, :2].T
    rows = part[(a >= x0) & (b >= y0) & (a < x1) & (b < y1)]
    assert len(rows) > 100 and selected.any()
    backed = direct(rows, np.vstack([base, prop]))
    run, end = unbacked(rows, backed)
    return dict(
        area_mm2=round(float(selected.sum() * PITCH**2), 3),
        backed_fraction=round(float(above.sum() / selected.sum()), 4),
        centred_fraction=round(float(backed.mean()), 4),
        max_free_path_mm=run,
        max_free_end_mm=end,
    )


def local(v, ids, parts):
    """All printed roles including generated supports, in the frame used to print the pad."""
    m = np.asarray(parts[CARRIER]["assembly_to_machine"])
    assert np.allclose(m[2, :3], [0.0, -1.0, 0.0])
    w = v[(v[:, 6] == ids[CARRIER]) & (v[:, 7] < 23.61)]
    w = w[(abs(w[:, 1] - m[1, 3]) < 14)].astype(float)
    w[:, :2] = (w[:, :2] - m[:2, 3]) @ m[:2, [0, 2]]
    return w


def mouth(w, dest=None):
    """Audit the first open hoop, including both loose tips and the neck."""
    a, b, c = [course(w, h) for h in (5.4, 5.6, 5.8)]
    ring = c[(abs(c[:, 0]) < 5.6) & (c[:, 1] < 2.0)]
    q = cover(c, b, a, (-5.65, -5.4, 5.65, 7.66), dest)
    q["arc_direct_fraction"] = round(float(direct(ring, np.vstack([a, b])).mean()), 5)
    return q


def check_prop(w):
    """Check every course, the bore, the split, lateral isolation and contact layer."""
    # Limit this test to the pad and its nearest neighbours. Side-arm
    # towers beyond the pad do have normal support at this height.
    w = w[(abs(w[:, 0]) < 8.6) & (abs(w[:, 1]) < 10)]
    levels = np.unique(w[w[:, 7] < 5.51, 7])
    assert len(levels) == 27 and np.isclose(levels[-1], plate.TOP)
    coverage = []
    separation = []
    bore = []
    slit = []
    for i, z in enumerate(levels):
        layer = course(w, z)
        pad = layer[region(layer)]
        assert len(pad) > 500
        bore.append(float(np.min(np.linalg.norm(pad[:, :2], axis=1) - pad[:, 3] / 2)))
        if i >= 2:
            # Exclude the two intentionally attached tear-off foot courses.
            separation.append(horizontal(pad, layer[~region(layer)]))
            fork = pad[pad[:, 1] < -4.0]
            assert np.min(fork[:, 0]) < 0.0 < np.max(fork[:, 0])
            slit.append(np.min(abs(fork[:, 0]) - 0.5 * fork[:, 3]) * 2)
        if i >= 1:
            # Account for the wider first layer of the pad and include the shoulders.
            selected = pad[(abs(pad[:, 0]) < 5.65) & (pad[:, 1] > -5.6)]
            coverage.append(direct(selected, course(w, levels[i - 1])).mean())
    assert not region(course(w, 5.6)).any()
    over = course(w, 5.8)
    clearance = float(min(over[:, 7] - over[:, 4]) - levels[-1])
    assert 0.199 < clearance < 0.201
    result = dict(
        layers=len(levels),
        min_sleeve_id_mm=round(min(bore) * 2, 3),
        min_slit_mm=round(float(min(slit)), 3),
        min_side_gap_mm=round(float(min(separation)), 3),
        min_previous_backing=round(float(min(coverage)), 4),
        release_gap_mm=round(clearance, 3),
    )
    print("Split pad", result, flush=True)
    assert (
        min(bore) > 4.05 and min(slit) > 1.15 and min(separation) > 0.48 and min(coverage) > 0.95
    ), result
    return result


def deck(w, roles, dest=None):
    """Check the projecting tongue beneath the deck along the physical extraction direction."""
    mask = np.isin(w[:, 5], [i for i, s in enumerate(roles) if s.startswith("Support")])
    support = w[mask]
    body = w[~mask]
    x, y = support[:, :2].T
    inner = support[
        (x > -10.95)
        & (x < 5.85)
        & (y > 5.2)
        & (y < 12.0)
        & (support[:, 7] > 11.5)
        & (support[:, 7] < 23.1)
    ]
    underside = course(body, 23.2)
    result = cover(underside, course(body, 23.0), course(inner, 22.8), (-10.7, 5.45, 5.27, 11.22), dest)
    if not len(inner):
        return result
    # Sweep the support straight out of the open window in +Z of the assembled
    # carrier. Supported parts are axially separate, only side faces can trap it.
    landings = []
    notes = []
    assert len(inner) > 5000 and abs(max(inner[:, 7]) - 22.8) < 0.001
    assert (np.unique(inner[:, 7]).round(3) == np.round(np.arange(15.4, 22.81, 0.2), 3)).all()
    for z in np.unique(inner[:, 7]):
        a = course(inner, z)
        b = course(body, z)
        # No printed model bead touches either adjacent course in Z.
        assert min(horizontal(a, course(body, z + direction * 0.2)) for direction in (-1, 1)) > 0.0
        if direct(a, course(body, z - 0.4)).any():
            landings.append(int(round(z * 5)))
        if not len(b):
            continue
        for group in np.array_split(a, 1 + len(a) * len(b) // 275000):
            u = np.abs(group[:, 0:1] - b[:, 0])
            v = np.maximum(group[:, 1:2] - b[:, 1], 0.0)
            notes.append(float((np.hypot(u, v) - 0.5 * (group[:, 3:4] + b[:, 3])).min()))
    assert np.min(notes) > 0.27, min(notes)
    clearance = min(underside[:, 7] - underside[:, 4]) - max(inner[:, 7])
    assert 0.199 < clearance < 0.201
    assert {77, 87, 93}.issubset(landings), landings
    result.update(
        landing_layers=landings,
        support_exit_mm=round(min(notes), 3),
        top_gap_mm=round(float(clearance), 3),
        interface_layers=sorted(set(int(round(z * 5)) for z in inner[:, 7] if z > 22.42)),
    )
    return result


def contact(v, roles, ids, parts, folder):
    """Measure printed centres and widths separately on both real contact faces."""
    w = local(v, ids, parts)
    a = mouth(w, folder / "hoop.png")
    b = deck(w, roles, folder / "deck.png")
    return dict(rod=a, deck=b)


def verify(q):
    a, b = q["rod"], q["deck"]
    # A single connected first layer can still have a floating rod mouth
    # or a long unsupported return path. These gates reject both on R139.
    assert a["arc_direct_fraction"] > 0.99 and a["backed_fraction"] > 0.85, a
    assert a["max_free_path_mm"] < 3.1, a
    assert b["backed_fraction"] > 0.47 and b["max_free_path_mm"] < 4.3, b
    assert b["support_exit_mm"] > 0.27 and b["interface_layers"] == [113, 114], b


def review(v, roles, ids, parts, folder):
    result = kit.review(v, roles, ids, parts, folder)
    q = contact(v, roles, ids, parts, folder)
    print("Backing", q, flush=True)
    verify(q)
    q["pad"] = check_prop(local(v, ids, parts))
    result["print_support"] = q
    return result


def archive_data(file):
    with ZipFile(file) as z:
        m = ET.fromstring(z.read("Metadata/slice_info.config")).find("plate")
        seconds = int(
            next(e.get("value") for e in m.findall("metadata") if e.get("key") == "prediction")
        )
        return dict(sha256=sha(file), seconds=seconds, grams=float(m.find("filament").get("used_g")))


def audit(work):
    """Review both fresh native passes, bind the final G-code, and retain the original comparison."""
    config = plate.recipe()
    frame = read(config.LAYOUT.with_suffix(".frame.json"))
    assert frame["guide"] == sha(NEW)
    original = plate.base.PLATE / plate.base.KIT
    assert archive_data(original)["sha256"] == read(plate.base.PLATE / "print-only.json")["sha256"]
    assert plate.unchanged(config.LAYOUT) == plate.unchanged(plate.base.LAYOUT)
    raw, ids = kit.program(original)
    v, roles, _ = kit.checks.q.extrusion_points(raw, 0.05)
    previous = contact(v, roles, ids, frame["parts"], work)
    del v
    assert previous["rod"]["arc_direct_fraction"] < 0.05
    assert previous["deck"]["backed_fraction"] < 0.05
    sections = {}
    for stage in ("primary", "reopened"):
        sections[stage] = kit.study(work / stage / "Complete.gcode.3mf", config.LAYOUT, NEW)
    kit.verify_plate(work, recipe=config, guide=NEW, review=review)
    kit.save(config.PLATE / "sections.json", sections)
    report = read(config.PLATE / "checks.json")
    for key, record in sections.items():
        assert record["archive"] == report[key]["archive"]
    kit.save(
        config.PLATE / "backing.json",
        dict(
            original=archive_data(original),
            prior_paths=previous,
            supported=archive_data(config.PLATE / config.KIT),
            unchanged_installed_meshes=True,
            physical_test=False,
            checks_sha256=sha(config.PLATE / "checks.json"),
            sections_sha256=sha(config.PLATE / "sections.json"),
            pitch_mm=PITCH,
            centreline_step_mm=0.05,
        ),
    )


if __name__ == "__main__":
    audit(Path(sys.argv[1]))
