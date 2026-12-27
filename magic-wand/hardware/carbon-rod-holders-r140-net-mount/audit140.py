"""Check the actual short sleeve, spring catches and all fittings. No printer control."""
from pathlib import Path
import sys
import numpy as np

import plate140 as plate
from design140 import NEW, PART, LENGTH, PHASE, recipe, sha, read
from fit140 import axis
from audit136 import CARRIER, verify_plate, save, material, program, checks, post, board_coords, key_kit
from audit137 import review as previous
from audit139 import journals, running_gap, study
from audit130 import scan_net, checks as grid
from contact139 import deck, local, direct, unbacked


def section(rows: np.ndarray, frame: dict, dest: Path) -> dict:
    """Measure the net using the grip's independent unwrapped path checker."""
    m = np.array(frame["assembly_to_machine"])
    w = rows[rows[:, 7] < LENGTH + 0.001].copy()
    w[:, :2] = (w[:, :2] - m[:2, 3]) @ m[:2, [0, 2]]
    g = recipe()
    # Separate the complete sleeve from deck paths. A wider cylindrical
    # crop clipped the first supported deck bridge (L116) at its tip, making
    # that fragment look like an isolated strand. Also check every branch
    # at and beyond the join using the complete, uncropped layer below.
    radius = g.SHOULDER + g.SWELL
    wall = w[np.linalg.norm(w[:, :2], axis=1) < radius + 0.07]
    margin = np.ceil(np.max(np.abs(w[:, :2]), axis=0) + 2)
    shape = tuple(np.rint(2 * margin[::-1] / grid.GRID).astype(int))
    layers = np.rint(w[:, 7] * 5).astype(int)
    before = None
    for level in range(1, int(layers.max()) + 1):
        mask = grid.footprint(w[layers == level], -margin, shape)
        if before is not None:
            core = ~grid.dilation(~(mask & before), 4)
            for island in grid.lost_islands(mask, core, -margin):
                # The closest point of the bounding box is a conservative
                # lower bound on the actual distance to the rod axis.
                bounds = np.array(island["machine_xy_bounds"]).reshape(2, 2)
                nearest = np.clip(np.zeros(2), *bounds)
                assert np.linalg.norm(nearest) > radius + 0.75, (level, island)
        before = mask
    report, rays, table = scan_net(wall, np.zeros(2), dest, g, g.NODES, PHASE, radius + 0.01)
    report["full_join_layers"] = int(layers.max()) - 1
    assert all(rays[k].all() for k in (0, 1, 2, -2, -1))
    assert min(table[0, 1], table[-1, 1]) > 4.16
    # Only the solid deck side may close apertures of the free sleeve.
    assert report["windows"] >= g.AROUND * (2 * g.NODES + 1) - 3 and report["longest_opening_mm"] < 2 * g.STEP
    x, z = wall[:, :2].T
    a = np.degrees(np.arctan2(z, x))
    r = np.hypot(x, z) - wall[:, 3] * 0.5
    profile = []
    for row in (-1, 1):
        y = g.MID + row * g.NODES * g.STEP
        for k in range(5):
            theta = PHASE + 72 * k
            take = (abs(wall[:, 7] - wall[:, 4] / 2.0 - y) < g.LAND) & (
                abs((a - theta + 180.0) % 360.0 - 180.0) < 12.0
            )
            reaching = take & (r < 4.0)
            layers = np.unique(wall[reaching, 7])
            assert len(layers) >= 5 and 3.86 < r[reaching].min() < 3.98
            profile.append(
                dict(
                    y_from_end_mm=y,
                    azimuth_deg=theta,
                    layers=len(layers),
                    radius_mm=round(float(r[reaching].min()), 4),
                )
            )
    report["lands"] = profile
    # Reinforce the aperture over a continuous sequence of layers. Direct
    # centre support is stricter than mere overlap. Count bridges too.
    courses = np.unique(wall[:, 7])
    runs = []
    for h, b in zip(courses[1:], courses):
        line = wall[wall[:, 7] == h]
        # Test the side and lower strands. The adjacent deck projection
        # has its own support and full-width removal test below.
        line = line[line[:, 1] < 5.18]
        ok = direct(line, w[w[:, 7] == b])
        longest, one_end = unbacked(line, ok)
        runs.append((longest, one_end, round(float(h), 3)))
    print("Free run", max(runs), max(runs, key=lambda k: k[1]), flush=True)
    report["longest_free_run_mm"] = max(t[0] for t in runs)
    report["longest_free_end_mm"] = max(t[1] for t in runs)
    assert report["longest_free_run_mm"] < 2.5 and report["longest_free_end_mm"] < 1.1
    return report


def contact(rows: np.ndarray, frame: dict) -> dict:
    x, y, z = board_coords(rows, frame)
    normal = axis()[:2, :2] @ post.N
    # Project each course and half bead onto the oblique OP1 spring normal.
    # A rectangular envelope overstates the material at a bead's rounded corner.
    d = 0.5 * (rows[:, 3] * abs(normal[0]) + rows[:, 4] * abs(normal[1]))
    result = {}
    for name, (px, py) in zip(post.NAMES, post.EYES):
        t, n = np.vstack([post.T, post.N]) @ np.vstack([x - px, y - py])
        mask = (n < -1.0) & (n > -2.2) & (abs(t) < 0.5) & (z > 5.55) & (z < 6.4)
        layers = np.unique(rows[mask, 7])
        curve = np.array([(-n - d)[mask & (rows[:, 7] == h)].min() for h in layers])
        assert len(curve) >= 5 and curve.min() > 1.15
        result[name] = dict(
            layers=len(curve),
            inner_bound_mm=round(float(curve.min()), 4),
            line_by_height={f"{h:.3f}": round(float(x), 4) for h, x in zip(layers, curve, strict=True)},
        )
    return result


def review(v, roles, ids, parts, folder, *, guide=NEW):
    def rod(rows, frame):
        return section(rows, frame, folder)

    result = previous(v, roles, ids, parts, folder, guide=guide, reference=plate.SOURCE, check_rod=rod)
    result["heel_gap"] = running_gap(v, roles, ids, parts)
    for row in result["heel_gap"].values():
        assert row["normal_mm"] > 0.18
    check = journals(v, roles, {**ids, "Key_Carrier": ids[CARRIER]}, {**parts, "Key_Carrier": parts[CARRIER]})
    fit = contact(material(v, roles, ids[CARRIER]), parts[CARRIER])
    result["fittings"] = dict(mouse_switch=check, catches=fit)
    info = deck(local(v, ids, parts), roles, folder / "deck.png")
    print("Deck", info, flush=True)
    assert info["backed_fraction"] > 0.47 and info["max_free_path_mm"] < 4.3
    assert info["support_exit_mm"] > 0.27 and info["interface_layers"] == [113, 114]
    result["print_support"] = dict(deck=info)
    return result


def comparison():
    ref = plate.SOURCE.parent
    frame = read(plate.SOURCE.with_suffix(".frame.json"))
    receipt = read(ref / "print-only.json")
    source = ref / receipt["file"]
    assert sha(source) == receipt["sha256"]
    raw, ids = program(source)
    points, roles, _ = checks.q.extrusion_points(raw, 0.05)
    return contact(material(points, roles, ids[CARRIER]), frame["parts"][CARRIER])


def badges(v, roles, ids, folder, *, plate=plate):
    """Sample the printed marks on the two throwaway tabs at the font grid."""
    from development_mark import _letters
    from plate135 import CENTRE, NAME, PITCH
    from shapely import Polygon, contains_xy
    from PIL import Image

    _, mesh, _, _ = plate.unpack(plate.LAYOUT)
    items = list(mesh.find("{*}build"))
    result = {}
    for name, text, centre, pitch in [
        (CARRIER, plate.CREDIT, plate.MARK, plate.PITCH),
        (NAME, plate.PADDLE_CREDIT, CENTRE, PITCH),
    ]:
        item = items[plate.NAMES.index(name)]
        pose = plate.pose(item)
        strokes = _letters(text, pitch)
        x0, _, x1, _ = strokes.bounds()
        x, y = np.meshgrid(np.arange(x0 + pitch / 2, x1, pitch), np.arange(-2, 3) * pitch)
        expected = np.zeros(x.shape, dtype=bool)
        for contour in strokes.to_polygons():
            expected ^= contains_xy(Polygon(contour), x, y)
        keep = (v[:, 6] == ids[name]) & (v[:, 7] <= centre[2] + 0.001)
        rows = material(v[keep], roles, ids[name]).copy()
        rows[:, :2] = (rows[:, :2] - pose[:2, 3]) @ pose[:2, :2] - centre[:2]
        origin = np.array([-22.0, -5.0])
        rows = rows[(abs(rows[:, 0]) < 21.0) & (abs(rows[:, 1]) < 4.0)]
        cols = np.rint((x - origin[0]) / grid.GRID).astype(int)
        lines = np.rint((y - origin[1]) / grid.GRID).astype(int)
        hits = []
        masks = []
        for level in range(1, 5):
            stamp = grid.footprint(rows[np.rint(rows[:, 7] * 5) == level], origin, (100, 440))
            cut = ~stamp[lines, cols]
            matches = int(np.sum(cut == (expected if level >= 3 else False)))
            hits.append(matches)
            masks.append(stamp[::-1])
        print("Badge", name, text, hits, x.size, flush=True)
        Image.fromarray(np.where(np.vstack(masks), 0, 255).astype("uint8")).save(folder / (name + "-tag.png"))
        assert min(hits) >= 0.98 * x.size, (name, hits)
        result[name] = dict(label=text, samples=int(x.size), matches=hits)
    return result


def compare_loads() -> dict[str, str]:
    """Fail a rebuild on stale inputs or a drop in simulated mounting performance.

    Guard the behaviour of this prototype. This model does not predict
    human perception, friction, layer strength or the click force.
    """
    from design128 import GRIP
    from load140 import LOADS

    load, fit = [read(plate.OUT / k) for k in ("load.json", "flex.json")]
    for check in (load, fit):
        assert check["guide"] == sha(NEW) and check["source"] == sha(PART)
        assert not check["physical_test"]
        assert [row["pitch_mm"] for row in check["models"]["R140"]] == [0.5, 0.4]
    assert fit["handle"] == sha(GRIP) and load["force_N"] == 1.0 and load["no_slip"]
    assert len(fit["reaction_ratio"]) == 2 and all(0.90 < k < 1.10 for k in fit["reaction_ratio"])
    for row in load["models"]["R140"]:
        assert row["cases"].keys() == LOADS.keys()
        for name, metrics in row["cases"].items():
            limit = 0.013 if name.endswith("_key") else 0.006
            assert 0 < metrics["vertical_mm"] < limit and abs(metrics["roll_deg"]) < 0.03
    return {k: sha(plate.OUT / k) for k in ("fit.json", "flex.json", "load.json", "motion.json")}


def audit(work: Path, *, plate=plate, guide=NEW, supplement=None) -> None:
    from plate139 import CABLE, binding

    frame = read(plate.LAYOUT.with_suffix(".frame.json"))
    assert sha(guide) == frame["guide"] == read(plate.OUT / "motion.json")["guide"]
    assert frame["parts"][CARRIER]["source_sha256"] == sha(PART)
    models = read(guide)["sources"]["meshes_sha256"].values()
    for name, row in frame["parts"].items():
        if name == CABLE:
            # R22's cable guide is the cleaned, volume-preserving export.
            binding(name, plate.PLATE / row["source"])
        else:
            assert row["source_sha256"] in models
    tested = compare_loads()
    prior = comparison()
    print("Original catches", prior, flush=True)
    phases = ("primary", "reopened")
    save(
        plate.PLATE / "sections.json",
        {k: study(work / k / "Complete.gcode.3mf", plate.LAYOUT, guide) for k in phases},
    )

    def checked(v, roles, ids, parts, folder):
        result = review(v, roles, ids, parts, folder, guide=guide)
        if supplement is not None:
            result["assembly"] = supplement(v, roles, ids, parts)
        result["tests"] = tested
        result["badges"] = badges(v, roles, ids, folder, plate=plate)
        current = result["fittings"]["catches"]
        # Compare the bearing face, not the receding shoulders. The sloped
        # root reaches 1.99 mm from the axis, beyond even the 1.73 mm head.
        # Its location should not follow the face. Require three matching
        # tracks on the previous flat plus the peak on the entire new arm.
        shift = []
        for name in post.NAMES:
            a = prior[name]["line_by_height"]
            b = current[name]["line_by_height"]
            common = a.keys() & b.keys()
            assert len(common) >= 5
            face = [h for h in common if a[h] - min(a.values()) < 0.02]
            assert len(face) >= 3
            delta = [a[h] - b[h] for h in face]
            print("Bearing", name, a, b, delta, flush=True)
            change = min(a.values()) - min(b.values())
            assert max(abs(d - change) for d in delta) < 0.025
            shift.append(round(change, 4))
        print("Catch shift", shift, flush=True)
        assert 0.07 < shift[0] < 0.13 and abs(shift[1]) < 0.025
        result["catch_shift_mm"] = shift
        return result

    verify_plate(work, recipe=plate, guide=guide, review=checked)
    key_kit.check(guide, [plate.PLATE / plate.KIT], scope=plate.SCOPE)


if __name__ == "__main__":
    audit(Path(sys.argv[1]))
