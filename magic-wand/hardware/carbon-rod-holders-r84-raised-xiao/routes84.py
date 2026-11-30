"""Check occupied wiring, USB, PCB, rod and keeper routes against every native feature class. — GPT-6.2 Astra"""
import sys
from pathlib import Path
import numpy as np
import manifold3d as mf
import design84 as d
from service84 import keys, poses, boardmat, branch_paths, top
from design84 import h, r25, h17, h19, HOLDER, OUT
from wiring83 import tube
from plate84 import read, write, digest
from openings53 import read_native, check_routes
from harness83 import swept
from audit82 import v


def convex(points):
    return mf.Manifold.hull_points(np.asarray(points))


def union(solids):
    return mf.Manifold.batch_boolean(solids, mf.OpType.Add)


def at(mat, points):
    return np.asarray(points) @ mat[:, :3].T + mat[:, 3]


def routes(source_shell, legal):
    mats = [boardmat(y, z, a) for y, z, a, _ in poses]
    keymats = [boardmat(y, z, a) for y, z, a, _ in keys]
    cuts = [int(np.flatnonzero(np.linalg.norm(np.array(poses) - k, axis=1) < 1e-7)[0]) for k in keys]
    sol = {}
    for name, line in top.items():
        sol["top_" + name] = [
            swept(line, [ma, mb], include_float=False) for ma, mb in zip(keymats, keymats[1:])
        ]
    actual = [branch_paths(mat, stage[3]) for mat, stage in zip(mats, poses)]
    ball = np.asarray(mf.Manifold.sphere(0.505 / 0.95, 16).to_mesh().vert_properties)[:, :3]
    for name in actual[0]:
        parts = []
        for start, end in zip(cuts, cuts[1:]):
            aa = np.array([row[name] for row in actual[start : end + 1]])
            pieces = []
            for i in range(aa.shape[1] - 1):
                e = aa[:, i : i + 2].reshape(-1, 3)
                pieces.append(convex((e[:, None] + ball[None]).reshape(-1, 3)))
            parts.append(union(pieces))
        sol["insulated_" + name] = parts
    # All seven convex sections travel parallel to Y, with the final additional
    # 0.40 mm tuck. They keep their true cross-section throughout the entire path.
    stations = []
    for i, (x, y, z, w, t) in enumerate(d.SLEEVE):
        angle = np.linspace(0, 2 * np.pi, 48, endpoint=False)
        points = np.array(
            [
                (x + w / 2 * np.cos(a), y + s, z + d.LIFT - d.LOOM_DROP[i] - 0.4 + t / 2 * np.sin(a))
                for s in (-0.03, 0.03)
                for a in angle
            ]
        )
        stations.append(points)
    sol["intact_10_by_3_jacket"] = [
        convex(np.vstack([v + [0, dy, 0] for v in (a, b) for dy in (-31, 0.12)]))
        for a, b in zip(stations, stations[1:])
    ]
    shell = h.h22.read(source_shell)
    pcb = h19.board_outline()
    for name, g in [("board", pcb), ("USB_source_shell", shell)]:
        # Split connector depth so its shallow mounting feet are not projected
        # into the front rim by a single enclosing solid.
        spans = (
            [g]
            if name == "board"
            else [g ^ h.box(-5, 5, y0, y1, 8, 14) for y0, y1 in [(16.4, 20.5), (20.5, 22.1), (22.1, 23.8)]]
        )
        local = [np.asarray(s.hull().to_mesh().vert_properties)[:, :3] for s in spans]
        sol[name + "_guided_entry"] = [
            convex(np.vstack([at(m, verts) for m in mats[a : b + 1]]))
            for a, b in zip(cuts, cuts[1:])
            for verts in local
        ]
        if name == "USB_source_shell":
            # Bound every measured coupled extreme with chunked hulls; rotations happen around PCB centre.
            ships = []
            for verts in local:
                corners = []
                for dx, a, lo, hi in legal:
                    spin = np.deg2rad(a)
                    R = np.array(
                        [[np.cos(spin), -np.sin(spin), 0], [np.sin(spin), np.cos(spin), 0], [0, 0, 1.0]]
                    )
                    pivot = np.array([0, 11.7775, 0])
                    vr = (verts - pivot) @ R.T + pivot + [dx, 0, d.LIFT]
                    for dy in (lo, hi):
                        for dz in (0, 0.30):
                            corners.append(vr + [0, dy, dz])
                    if len(corners) >= 48:
                        corners = [np.asarray(convex(np.vstack(corners)).to_mesh().vert_properties)[:, :3]]
                ships.append(convex(np.vstack(corners)))
            sol["USB_source_shell_all_play"] = ships
    plug = d.PLUG
    sol["plug_approach_bound"] = [
        h.box(-7.1, 7.1, 23.449, 65, plug["z"][0] + d.LIFT - 0.1, plug["z"][1] + d.LIFT + 0.4)
    ]
    sol["carbon_rod_8mm"] = [mf.Manifold.cylinder(63, 4, 4, 128).rotate((-90, 0, 0)).translate((0, -24, 0))]
    wm = h.mesh(h.h22.read(d.R83_KEEPER))
    path = {(round(y, 6), round(b, 6)) for p in r25.motions().values() for y, b in p}
    sol["keeper_slide_and_release"] = [
        r25.deformed(wm, b, r25.lift).translate((0, y, d.LIFT)) for y, b in path
    ]
    sol["keeper_side_entry"] = [
        h.h22.read(d.R83_KEEPER).translate((float(dx), -12, d.LIFT)) for dx in np.linspace(0, 32, 65)
    ]
    native = h.h22.h20.part_regions(HOLDER)
    for key, space in native.items():
        if not isinstance(space, mf.Manifold):
            continue
        if any(s in key for s in ("wire_up_", "wire_out_", "reset", "antenna")):
            sol[key] = [space.translate((0, 0, d.LIFT))]
        if "clip_gap" in key:
            sol[key] = [space]
    return sol


def check(folder, spaces):
    frame = np.array(read(folder / "layout.frame.json")["parts"][HOLDER]["assembly_to_machine"])
    points, names = read_native(folder / v.ARCHIVE)
    report = check_routes(spaces, frame, points, names)
    write(
        folder / "working-routes.json",
        dict(archive_sha256=digest(folder / v.ARCHIVE), parts={HOLDER: report}),
    )
    hits = [
        (key, len(row["obstructed_poses"]), row["obstructed_poses"][:1])
        for key, row in report.items()
        if row["obstructed_poses"]
    ]
    assert not hits, hits
    print(folder.name, len(report), "route families clear", flush=True)


if __name__ == "__main__":
    spaces = routes(Path(sys.argv[1]), read(Path(sys.argv[2])))
    for path in sys.argv[3:]:
        check(Path(path), spaces)
