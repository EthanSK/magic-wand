"""R141. Check the new solid in the existing assembly, on both sides of the hinge."""
import sys
import numpy as np
import trimesh

from design141 import PRIOR, NEW, PART, OUT, read, sha, ribs
from design137 import box
from fit139 import verify, save, installed, pack, travel
from motion137 import test


def identities():
    old, new = read(PRIOR), read(NEW)
    assert new["sources"]["parent_guide_sha256"] == sha(PRIOR)
    assert read(PRIOR.parent / "fit.json")["guide"] == sha(PRIOR)
    assert new["physical_fit_verified"] is False and new["print_components"] == old["print_components"]
    assert len(old["gripTrials"]) == len(new["gripTrials"])
    for file, digest in new["sources"]["meshes_sha256"].items():
        assert sha(OUT / file) == digest
    for key, mod in new["modules"].items():
        ref = old["modules"][key]
        assert mod["actors"].keys() == ref["actors"].keys() and mod["steps"] == ref["steps"]
        for name, actor in mod["actors"].items():
            for field in ("file", "morphFile"):
                if field in actor:
                    src = PART if name == "cap" else PRIOR.parent / ref["actors"][name][field]
                    assert (OUT / actor[field]).resolve() == src.resolve()
    mesh = trimesh.load_mesh(PART)
    assert mesh.is_volume and mesh.is_watertight and len(mesh.split(only_watertight=False)) == 1
    return verify(NEW)


def properties(section):
    """Area, two centroidal second moments and corresponding section moduli."""
    polygons = section.to_polygons()
    assert len(polygons) == 1
    p = polygons[0].copy()
    p -= p.mean(axis=0)
    q = np.roll(p, 1, axis=0)
    cross = (p[:, 0] * q[:, 1] - q[:, 0] * p[:, 1])[:, None]
    area = cross.sum() / 2
    c = (cross * (p + q)).sum(axis=0) / (6 * area)
    moments = (cross * (p*p + p*q + q*q)).sum(axis=0) / 12 - area*c*c
    return abs(np.r_[area, moments, moments / np.max(abs(p - c), axis=0)])


def stations(paddle):
    """Independent cuts across the narrow bridge, arm and barrel approach."""
    rows = {}
    for side in [-1, 1]:
        half = paddle if side == 1 else paddle.mirror((1, 0, 0))
        for label, cuts, specimen, rot, sign in [
            ("elbow", [7.23, 7.57, 7.91], box((7.,26.,12.), (8.,31.,19.31)), (0,90,0), -1),
            ("arm", [29.93,30.64,31.17,32.10,32.47,33.12,33.85,34.23],
             box((0.,29.62,10.),(7.2,34.31,20.)), (90,0,0), 1),
        ]:
            block = (half ^ specimen).rotate(rot)
            for loc in cuts:
                rows[f"{side}/{label}/{loc}"] = properties(block.slice(loc * sign))
    return rows


def fit():
    result = dict(guide=sha(NEW), physical_fit_verified=False, hinge_mm=identities())
    current = installed(NEW)
    after, before = current["cap"], installed(PRIOR)["cap"]
    removal = abs((before - after).volume())
    addition = after.volume() - before.volume()
    assert removal < .002 and 0 < addition < 100, (removal, addition)
    assert abs((after - (before + ribs())).volume()) < .002
    assert after.genus() == before.genus()
    result["added_mm3"] = round(addition, 4)
    result["solid_added_petg_g"] = round(addition * .00127, 4)
    a, b = stations(before), stations(after)
    ratios = np.array([b[k] / a[k] for k in a])
    print("Min ratios", ratios.min(axis=0), flush=True)
    assert (ratios[:,0] > 1.1).all() and (ratios[:,1:3] > 1.05).all()
    result["sections_area_mm2_second_moments_mm4_moduli_mm3"] = {
        k: dict(before=a[k].round(4).tolist(), after=b[k].round(4).tolist()) for k in a
    }
    # Leave both lead routes and all primary interfaces alone. Distances here
    # are from added ribs, not from the original intentional seat contacts.
    gaps = {k: round(ribs().min_gap(current[k], 2.), 4) for k in
            ["sensor_lead", "gravity_plug", "sensor", "carrier", "hinge_pin", "battery", "pin_clip"]}
    assert min(gaps.values()) > .3, gaps
    result["rib_gaps_mm"] = gaps
    result["battery"] = pack(current, NEW)
    result["strokes_mm_down_up"] = travel(NEW)
    assert result["strokes_mm_down_up"] == travel(PRIOR)
    old, new = [read(p.parent / "motion.json") for p in [PRIOR, NEW]]
    assert old.pop("guide") == sha(PRIOR) and new.pop("guide") == sha(NEW)
    assert new == old
    result["motion"] = sha(OUT / "motion.json")
    result["unchanged_mount_fit"] = sha(PRIOR.parent / "fit.json")
    save(OUT / "fit.json", result)
    print("Matched", result["rib_gaps_mm"], flush=True)


if __name__ == "__main__":
    if "--fit-only" not in sys.argv:
        test(NEW, (1.9, 2.25))
    fit()
