"""Recheck the published holder with the reference socket, plug and connected wire paths. — GPT-6.2 Astra"""
from pathlib import Path
from functools import reduce
import sys
import numpy as np
import manifold3d as mf
from shapely.geometry import Polygon, box
from shapely.affinity import translate, rotate
from design84 import r25, h, h17, h19
import design84 as d
from plate84 import read, write, digest


new = h.h22.read(d.OUT / f"{d.HOLDER}-assembly.stl")
keeper = h.h22.read(d.R83_KEEPER)
pcb = h19.board_outline()
rod = mf.Manifold.cylinder(90, 4, 4, 96).rotate((-90, 0, 0)).translate((0, -40, 0))
pivot_y = (1.300 + 22.255) / 2.0


def polygon(s):
    return reduce(lambda a, c: a.symmetric_difference(Polygon(c)), s.to_polygons(), Polygon())


def turn(s, a):
    return s.translate((0, -pivot_y, 0)).rotate((0, 0, a)).translate((0, pivot_y, 0))


def loaded(s, p, yaw, dx, dy, dz):
    return turn(s.transform(p), yaw).translate((dx, dy, d.LIFT + dz))


def trace(s):
    return tuple(round(v, 4) for v in s.bounding_box())


from itertools import product

# Loaded-board seated yaw limits from the actual 1.25 mm board and stops
# At Z12.6 both near and far axial stops, both rail walls, and both front pads are full.
region = polygon(new.slice(12.60))
plan = polygon(pcb.slice(9.3))


# A legal interval follows from translating each convex CCD pair; coarse search locates a seed then binary-refines.
def seated(dx, yaw):
    pp = translate(rotate(plan, yaw, origin=(0, pivot_y)), xoff=dx)

    def allowed(dy):
        return translate(pp, yoff=dy).intersection(region).area < 1e-10

    candidates = [v for v in [-0.02, 0.02, 0.06, 0.10, 0.14, 0.18, 0.22, 0.26, 0.30, 0.34] if allowed(v)]
    if not candidates:
        return

    def limit(lo, hi, seed):
        for _ in range(19):
            mid = (lo + hi) / 2
            if allowed(mid) == seed:
                hi = mid
            else:
                lo = mid
        return (lo + hi) / 2

    return limit(-0.5, candidates[0], True), limit(candidates[-1], 0.6, False)


from wiring83 import tube
from service84 import top, keys, poses, boardmat, branch_paths


def usb(cache, folder):
    records = read(cache / "manifest.json")
    ref = read(d.r83.HERE / "seeed-usb-records.json")
    assert len(records) == len(ref["solids"]) == 24
    legal = []
    for yaw in np.arange(-4.0, 4.001, 0.25):
        for dx in np.arange(-0.31, 0.3101, 0.031):
            band = seated(float(dx), float(yaw))
            if band:
                legal.append((round(float(dx), 4), round(float(yaw), 4), *band))
    write(folder / "yaw-legal.json", legal)
    print("seated legal", len(legal), "yaw", min(p[1] for p in legal), max(p[1] for p in legal), flush=True)
    # Remove formally clear depth behind the bezel without dropping mid-body/feet in the static check.
    end = new ^ h.box(-7, 7, 15.0, 25, 9.9, 19)
    solids = {}
    for file, expected in sorted(records.items()):
        p = cache / file
        assert digest(p) == expected
        solids[int(p.stem.split("-")[-1])] = h.h22.read(p)
    ident = np.eye(4)[:3]
    poses = []
    for x, a, lo, hi in legal:
        for dy, z in product((lo + 0.0003, hi - 0.0003), (0, 0.3)):
            poses.append(("seated", ident, a, x, dy, z))
    for p in h17.insertion_poses():
        for a, x, z in product((-0.7, 0, 0.7), (-0.18, 0, 0.18), (0, 0.15)):
            poses.append(("entry", p, a, x, 0.12, z))
    # Extract physically possible positions from the full PCB, rather than assuming every
    # Cartesian combination of board yaw, X and axial play is available in the holder.
    valid = []
    exclude = 0
    for mode, p, a, x, dy, z in poses:
        b = loaded(pcb, p, a, x, dy, z)
        if (b ^ new).volume() > 0.0004:
            exclude += 1
            continue
        valid.append((mode, p, a, x, dy, z))
    print("valid poses", len(valid), "excluded by board", exclude, flush=True)
    solids_info = {}
    for sid, m in sorted(solids.items()):
        bb = m.bounding_box()
        # Bounding the source by grouped planar point sets, moving the entire region through all
        # transformations; if the box collides fall back to the true triangulated source solid.
        # Cache oriented source solids / envelopes across repeated translations.
        boxsolid = h.box(bb[0], bb[3], bb[1], bb[4], bb[2], bb[5])
        memo = {}
        hits = 0
        gap = 1.0
        maxvolume = 0.0
        worst = None
        for mode, p, a, x, dy, z in valid:
            key = (p.tobytes(), a)
            if key not in memo:
                memo[key] = turn(boxsolid.transform(p), a), None
            bx, real = memo[key]
            shift = (x, dy, z + d.LIFT)
            rough = bx.translate(shift)
            dist = rough.min_gap(end, 0.30)
            if dist >= 0.2999:
                continue
            if real is None:
                real = turn(m.transform(p), a)
                memo[key] = (bx, real)
            exact = real.translate(shift)
            distance = exact.min_gap(end, 0.30)
            if distance < gap:
                gap = distance
                worst = [mode, a, x, dy, z]
            if distance < 1e-5:
                maxvolume = max(maxvolume, (exact ^ end).volume())
            hits += 1
        solids_info[sid] = [hits, round(gap, 5), round(maxvolume, 6), worst]
        print("solid", sid, solids_info[sid], flush=True)
    plug = h.box(
        -6.30, 6.30, 23.55, 65, 8.10, 14.80
    )  # Contains its ENTIRE normal straight insertion sweep from >20mm ahead to its seat.
    plug_gap = 20.0
    plug_hit = 0.0
    worst = None
    for mode, p, a, x, dy, z in valid:
        if mode != "seated":
            continue
        g = loaded(plug, p, a, x, dy, z)
        gap = g.min_gap(new, 1.0)
        if gap < plug_gap:
            plug_gap = gap
            worst = [a, x, dy, z]
        if gap < 1e-5:
            plug_hit = max(plug_hit, (g ^ new).volume())
    write(
        folder / "usb.json",
        dict(
            seeed_step=ref["sha256"],
            source_solids=solids_info,
            considered=len(poses),
            valid=len(valid),
            excluded=exclude,
            legal_yaw_y_x=len(legal),
            plug_sweep_gap=plug_gap,
            plug_max_hit=plug_hit,
            plug_worst=worst,
        ),
    )
    print("plug", plug_gap, plug_hit, worst, flush=True)


def service(cache, folder):
    shell = h.h22.read(cache / "seeed-usb-1169.stl")
    top_g = h.union([tube(p, 0.5) for p in top.values()])
    things = {n: h17.component_box(n) for n in h17.XO["components"] if n != "usb_c"}
    hardware = h.union([pcb, shell, *things.values()])
    j = d._sleeve(True)
    park = keeper.translate((32, -12, d.LIFT))

    def pose_solids(s):
        y, z, a, sy = s
        mat = boardmat(y, z, a)
        jl = j.translate((0, sy, d.LIFT - 0.40))
        paths = branch_paths(mat, sy)
        wires = {name: tube(points, 0.5) for name, points in paths.items()}
        lengths = {
            name: round(np.linalg.norm(np.diff(points, axis=0), axis=1).sum(), 3)
            for name, points in paths.items()
        }
        connect = {name: round((wire ^ jl).volume(), 5) for name, wire in wires.items()}
        return [hardware.transform(mat), top_g.transform(mat), jl, *wires.values()], lengths, connect

    mins = {}
    maxs = {}
    lens = [[], []]
    connected = []
    bad = []
    for i, pose in enumerate(poses):
        shapes, lengths, connect = pose_solids(pose)
        for n, (key, length) in enumerate(lengths.items()):
            lens[n].append(length)
        connected.extend(connect.values())
        for obj, g in zip(("board+hardware", "top wires", "intact jacket", "BAT-", "BAT+"), shapes):
            for part, m in [("holder", new), ("rod", rod), ("parked keeper", park)]:
                label = f"{obj}/{part}"
                gap = g.min_gap(m, 2)
                val = 0 if gap > 1e-5 else max(0, (g ^ m).volume())
                mins[label] = min(mins.get(label, 3.0), gap)
                if val > maxs.get(label, -1):
                    maxs[label] = val
                if val > 0.001:
                    bad.append([i, [round(float(k), 3) for k in pose], label, round(val, 5), trace(g ^ m)])
        a, b = shapes[-2:]
        sep = a.min_gap(b, 2)
        if sep < 0.0001:
            bad.append([i, "wire-to-wire", round((a ^ b).volume(), 6)])
    final, _, _ = pose_solids(poses[-1])
    w = h.union(final[1:])
    mesh = h.mesh(keeper)
    slide = {}
    for mode, rows in r25.motions().items():
        vals = []
        for y, blend in rows:
            moving = r25.deformed(mesh, blend, r25.lift).translate((0, y, d.LIFT))
            vals.append((moving.min_gap(w, 2), (moving ^ w).volume()))
        slide[mode] = [min(v[0] for v in vals), max(v[1] for v in vals)]
    side = [keeper.translate((x, -12, d.LIFT)).min_gap(w, 2) for x in np.linspace(0, 32, 321)]
    write(
        folder / "service.json",
        dict(
            keys=keys,
            poses=len(poses),
            passes=not bad,
            conflicts=bad[:15],
            worst=maxs,
            minima=mins,
            jacket_join_min_mm3=min(connected),
            branch_lengths_mm=[(min(ls), max(ls)) for ls in lens],
            keeper_slide=slide,
            side_entry_lower_bound=min(side) - 0.05,
        ),
    )
    print(
        "done",
        not bad,
        "conflicts",
        bad[:4],
        "mins",
        mins,
        "lens",
        [(min(ls), max(ls)) for ls in lens],
        "keeper",
        slide,
        flush=True,
    )


if __name__ == "__main__":
    mode, cache, folder = sys.argv[1:]
    assert mode in ("usb", "service")
    output = Path(folder)
    output.mkdir(exist_ok=True, parents=True)
    (usb if mode == "usb" else service)(Path(cache), output)
