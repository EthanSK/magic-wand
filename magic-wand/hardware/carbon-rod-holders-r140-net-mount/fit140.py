"""Fit, assembly and removal with both OP1 posts and the closed sleeve. Dimensions in mm."""
import sys
import numpy as np
import trimesh

from design140 import (
    NEW,
    PRIOR,
    OUT,
    PART,
    LENGTH,
    END,
    PHASE,
    OPEN,
    M,
    read,
    sha,
    r108,
    recipe,
    post,
    nose,
    box,
    neck_relief,
)
from design117 import spring_back
from design137 import Scene
from fit139 import verify, save, travel, installed, pack, mass_zones
from motion137 import test


def sources():
    old, new = read(PRIOR), read(NEW)
    assert new["sources"]["parent_guide_sha256"] == sha(PRIOR)
    assert read(PRIOR.parent / "fit.json")["guide"] == sha(PRIOR)
    assert new["physical_fit_verified"] is False
    assert new["print_components"] == old["print_components"]
    for name, digest in new["sources"]["meshes_sha256"].items():
        assert sha(OUT / name) == digest, name
    for section, mod in new["modules"].items():
        ref = old["modules"][section]
        assert mod["actors"].keys() == ref["actors"].keys() and mod["steps"] == ref["steps"], section
        for name, actor in mod["actors"].items():
            for field in ["file", "morphFile"]:
                if field in actor:
                    target = PART if name == "carrier" else PRIOR.parent / ref["actors"][name][field]
                    assert (OUT / actor[field]).resolve() == target.resolve(), (section, name)
    assert len(new["gripTrials"]) == len(old["gripTrials"])
    a = trimesh.load_mesh(PART)
    assert a.is_volume and a.is_watertight and len(a.split(only_watertight=False)) == 1
    assert travel(NEW) == travel(PRIOR)
    return verify(NEW)


def axis() -> np.ndarray:
    tf = np.eye(4)
    tf[:3] = post.b.board_matrix()
    return tf


# The connector-side R117 rib is bonded to the stock underneath it
# to station -5.85. Include the bonded portion in the fixed root.
ROOTS = (post.ROOT, -5.70)


def leaf(index: int, distance: float) -> M:
    """Extend the R92 deflection field through the R117 rib and the lower bearing."""
    arm = post.b.to_world(post.arm(index)) + spring_back(index)
    if index == 0:
        arm += nose()
    if distance == 0:
        return arm

    def displaced(points):
        v = points.copy()
        t = (v[:, :2] - post.EYES[index]) @ post.T
        x = np.clip((t - ROOTS[index]) / -ROOTS[index], 0.0, 1.0)
        v[:, :2] -= distance * (x * x * (3.0 - x) * 0.5)[:, None] * post.N
        return v

    local = arm.transform(np.linalg.inv(axis())[:3]).refine_to_length(0.22)
    return post.b.to_world(local.warp_batch(displaced))


def catches() -> dict[str, dict]:
    scene = Scene(NEW, "pin_hinge")
    body = scene.at("carrier")
    results = {}
    for i, name in enumerate(("rounded_locator", "connector_locator")):
        eye = scene.at(name)
        arm = leaf(i, 0.0)
        assert (arm - body).volume() < 0.0001
        assert (arm ^ post.b.to_world(post.anchor(i))).volume() > 0.45
        # Crop the stock around the finger. Exclude the fixed root and
        # use the exported post, including the real shoulder and D flat.
        reach = np.array(post.EYES[i])
        x, y, _ = (axis() @ [*reach, 0, 1])[:3]
        stock = (body ^ box((x - 10, y - 10, 3.0), (x + 10, y + 10, 12.0))) - arm
        seated = leaf(i, 0.046) if i == 0 else arm
        release = OPEN if i == 0 else post.LATCH_TRAVEL
        open_arm = leaf(i, release)
        measure = lambda a, b: round(max(0.0, (a ^ b).volume()), 6)
        data = dict(
            undeformed_seat_mm3=measure(arm, eye),
            closed_mm3=measure(seated, eye),
            catch_up_042_mm3=measure(seated, eye.translate((0, 0, 0.42))),
            seat_down_010_mm3=measure(stock, eye.translate((0, 0, -0.10))),
            release_mm=release,
            free_length_mm=-ROOTS[i],
            root_strain_estimate_pct=round(150 * 1.12 * release / ROOTS[i] ** 2, 3),
        )
        print(name, "Seat", data, flush=True)
        assert (
            data["closed_mm3"] < 0.00001
            and data["catch_up_042_mm3"] > 0.09
            and data["seat_down_010_mm3"] > 0.1
        )
        assert 0.01 < data["undeformed_seat_mm3"] < 0.03 if i == 0 else data["undeformed_seat_mm3"] < 0.00001
        free = post.b.to_world(
            post.lane(
                i, [(post.ROOT + 0.45, -4.0), (3, -4.0), (3, -0.7), (post.ROOT + 0.45, -0.7)], 4.5, 6.68
            )
        )
        sweep = []
        for extent in np.linspace(0, release, 6)[1:]:
            deflected = leaf(i, extent)
            others = {
                k: measure(deflected, scene.at(k)) for k in ["rod", "op1_wire", "plug", "board", "housing"]
            }
            others["fixed"] = measure(deflected ^ free, stock)
            sweep.append(others)
        data["opening_intersection_mm3"] = max(max(row.values()) for row in sweep)
        print("Release", sweep, flush=True)
        assert data["opening_intersection_mm3"] < 0.0001
        run = [eye.translate((0.0, 0.0, float(d))) for d in np.linspace(0, 10, 101)]
        data["service_samples"] = len(run)
        data["released_collision_mm3"] = max(measure(e, open_arm) for e in run)
        data["rigid_collision_mm3"] = max(measure(e, stock) for e in run)
        data["released_min_mm"] = round(min(e.min_gap(open_arm, 1.0) for e in run), 5)
        print("Fit", data, flush=True)
        assert (
            data["released_min_mm"] > 0.06
            and max(data["released_collision_mm3"], data["rigid_collision_mm3"]) < 0.0001
        )
        results[name] = data
    return results


def bore(body: M) -> dict:
    """Intersect the complete slide-on path with cylindrical gauges, including the crown."""
    top = body.bounding_box()[4]
    base = top - LENGTH
    g = recipe()
    assert g.AROUND == 5 and len(g.WAISTS) == 2
    report = {}
    for diameter in [7.80, 7.95, 8.0, 8.05, 8.1]:
        gauge = M.cylinder(70.0, diameter / 2, diameter / 2, 240).rotate((-90, 0, 0)).translate((0, -22, 0))
        components = [p for p in (body ^ gauge).decompose() if p.volume() > 0.00002]
        parts = []
        for p in components:
            low, high = np.array(p.bounding_box()).reshape(2, 3)
            x, y, z = (high + low) * 0.5
            a = np.degrees(np.arctan2(z, x))
            error = (a - PHASE + 36.0) % 72.0 - 36.0
            row = min([base + END, top - END], key=lambda v: abs(y - v))
            assert abs(error) < 3.0 and abs(row - y) < 0.14 and high[1] - low[1] < 3.1, (a, y, low, high)
            parts.append([round(float(y), 3), round(float(a), 2), round(p.volume(), 5)])
        print("Gauge", diameter, len(parts), parts[:2], flush=True)
        assert len(parts) == (0 if diameter == 7.8 else 10)
        report[str(diameter)] = sorted(parts)
    # Confirm the exported STL, not just the parameter used by the field.
    world = body.rotate((90, 0, 0))
    sections = []
    for y in [base + 0.1, base + END, top - END, top - 0.1]:
        paths = world.slice(y).to_polygons()
        points = np.vstack(paths)
        radius = np.hypot(*points.T)
        section = dict(y=round(float(y), 3), radius_mm=round(float(radius.min()), 4))
        if abs(y - base - END) < 0.01 or abs(y - top + END) < 0.01:
            a = np.degrees(np.arctan2(-points[:, 1], points[:, 0]))
            pads = [
                round(float(radius[abs((a - PHASE - i * 72.0 + 180.0) % 360.0 - 180.0) < 10.0].min()), 4)
                for i in range(5)
            ]
            assert all(abs(p - g.HOLD) < 0.012 and 3.925 < p < 3.965 for p in pads), pads
            section["radii_mm"] = pads
        else:
            assert radius.min() > 4.20, section
        sections.append(section)
    return dict(contacts_by_diameter=report, sections=sections)


def fit() -> None:
    result = dict(guide=sha(NEW), physical_fit_verified=False, hinge_mm=sources())
    prev, rest = installed(PRIOR), installed(NEW)
    body = rest["carrier"]
    # Fitted paddle, switch, rails and battery sit on unchanged hard points.
    # Limit the differences to the previous jaws, the back and the bottom nose.
    mask = box((-6.1, 5.99, -6.1), (6.1, 42.2, 6.92))
    bb = np.array(nose().bounding_box()).reshape(2, 3)
    mask += box(tuple(bb[0] - 0.005), tuple(bb[1] + 0.005))
    mask += neck_relief()
    # Re-triangulating an STL can change winding at coincident surfaces
    # during 3D subtraction. Compare the solids' 2D contours instead.
    old = prev["carrier"] - mask
    new = body - mask
    sections = []
    for z in np.arange(-5.973, 26.56, 0.1):
        sa, sb = old.slice(z), new.slice(z)
        sections.append((abs((sa - sb).area()) + abs((sb - sa).area()), z))
    result["unchanged"] = {
        "sections": len(sections),
        "max_delta_mm2": round(max(sections)[0], 6),
        "volume_delta_mm3": round(abs(new.volume() - old.volume()), 6),
    }
    print("Outside mount and catch", result["unchanged"], max(sections), flush=True)
    assert max(sections)[0] < 0.002 and abs(new.volume() - old.volume()) < 0.002
    result["rod"] = bore(body)
    result["catches"] = catches()
    result["solid_petg_g"] = {"r139": mass_zones(prev), "r140": mass_zones(rest)}
    result["strokes_mm_down_up"] = travel(NEW)
    result["battery"] = pack(rest, NEW)
    scene = Scene(NEW, "pin_hinge")
    result["wire_gaps_mm"] = {
        k: round(body.min_gap(scene.at(k), 2.0), 5) for k in ["plug", "op1_wire", "housing"]
    }
    assert min(result["wire_gaps_mm"].values()) > 0.24
    assert read(OUT / "motion.json")["guide"] == sha(NEW)
    result["motion"] = sha(OUT / "motion.json")
    save(OUT / "fit.json", result)
    print("Verified", sha(NEW), flush=True)


if __name__ == "__main__":
    if "--fit-only" not in sys.argv:
        test(NEW, (1.9, 2.25))
    fit()
