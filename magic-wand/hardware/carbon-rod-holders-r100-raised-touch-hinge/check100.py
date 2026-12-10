"""R100 author checks: the changed parts against each other and against the parts they ride with,
through a click, a lift against the slide-in bar, an opening swing, the bar's way in and the
fitting of the wired touch board and paddle; then the index-finger guard's skins, and the three
bumps over the solder tabs against every key socket's way in.
Run after design100.py; prints a summary and writes exports/author-checks.json.

These are CAD overlaps and gaps on nominal solids. The touch board, plug, switch, pin and key
sockets are the R95 guide's reference meshes, carried by SHIFT where they ride with the touch
board. The sockets' ways in, with their solder and tape allowances, are design77.spaces().
Nothing here is a slice or a measurement of a printed part; Astra's independent checks and the
slice come after. — Claude Fable 5.2"""
import json
import sys
from functools import lru_cache
from pathlib import Path

import numpy as np
import trimesh

import design100 as d

sys.path.insert(0, str(d.HERE.parent / "carbon-rod-holders-r77-even-keys"))
import design77 as r77  # noqa: E402     the key sockets' ways in, with the old solder and tape allowances

b, mf, r95, r93, r96 = d.b, d.mf, d.r95, d.r93, d.r96
GUIDE = d.HERE.parent / "carbon-rod-holders-r95-op1-seat" / "exports" / "assembly-guide.json"
GUARD = (13.3, 31.0, -9.0, 20.0, -1.0, 5.6)     # one side's guard rails below the sockets, +X side (the holder is mirrored to look at the other)
vol = lambda a, c: float((a ^ c).volume())
box_of = lambda s: None if s.is_empty() else [round(float(q), 2) for q in s.bounding_box()]


def note(*a):
    print(*a, flush=True)


# ------------------------------------------------------------------ the parts
@lru_cache(maxsize=1)
def guide():
    return json.loads(GUIDE.read_text())["modules"]


@lru_cache(maxsize=None)
def actor_solid(module, name):
    """A guide actor's mesh as a solid in its own frame, and True; or, where the mesh is not closed, its convex hull and False."""
    mesh = trimesh.load_mesh((GUIDE.parent / guide()[module]["actors"][name]["file"]).resolve(), process=False)
    raw = mf.Mesh(np.asarray(mesh.vertices, np.float32), np.asarray(mesh.faces, np.uint32))
    raw.merge()
    solid = mf.Manifold(raw)
    if solid.is_empty() or solid.status() != mf.Error.NoError:
        return mf.Manifold.hull_points(np.asarray(mesh.vertices, np.float64)), False
    return solid, True


@lru_cache(maxsize=None)
def mesh_box(module, name):
    mesh = trimesh.load_mesh((GUIDE.parent / guide()[module]["actors"][name]["file"]).resolve(), process=False)
    return np.asarray(mesh.bounds, float)


def mat(pose):
    m = np.eye(4)
    m[:3] = np.asarray(pose, float).reshape(-1, 4)[:3]
    return m


def guide_solids():
    """The R95 guide's reference meshes in their fitted places, as solids where the mesh is closed.
    Those that ride with the touch board are carried by SHIFT."""
    module = guide()["pin_hinge"]
    seated = module["steps"][15]["samples"][-1]
    out, skipped = {}, []
    for name in ("sensor", "connector", "gravity_plug", "post_bar", "clip_left", "clip_right", "hinge_pin", "pin_clip", "switch", "plunger", "board", "housing", "plug"):
        solid, closed = actor_solid("pin_hinge", name)
        if not closed:
            skipped.append(name)
            continue
        solid = solid.transform(mat(seated[name])[:3].tolist())
        out[name] = solid.translate(d.UP) if name in d.MOVED_ACTORS else solid
    return out, skipped, module


def stray_sheets(shape, region, least=1.5):
    """Two-sided sheets left inside a solid by a union: large triangles in region whose outward side is inside the
    solid. A point just off each such triangle is tested by counting the surfaces above it."""
    mesh = shape.to_mesh()
    v = np.asarray(mesh.vert_properties[:, :3], float)
    t = v[np.asarray(mesh.tri_verts)]
    a, e1, e2 = t[:, 0], t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]
    n = np.cross(e1, e2)
    area = 0.5 * np.linalg.norm(n, axis=1)
    c = t.mean(axis=1)
    lo, hi = np.array(region[0::2]), np.array(region[1::2])
    pick = np.flatnonzero((area > least) & np.all(c > lo, axis=1) & np.all(c < hi, axis=1))
    det = e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0]
    live = np.abs(det) > 1e-12
    rng = np.random.default_rng(100)
    bad = []
    for i in pick:
        unit = n[i] / (2 * area[i])
        q = c[i] + 0.004 * unit + rng.uniform(-0.03, 0.03) * e1[i] / np.linalg.norm(e1[i]) + rng.uniform(-0.03, 0.03) * e2[i] / np.linalg.norm(e2[i])
        dx, dy = q[0] - a[:, 0], q[1] - a[:, 1]
        u = np.divide(dx * e2[:, 1] - dy * e2[:, 0], det, out=np.zeros_like(det), where=live)
        w = np.divide(dy * e1[:, 0] - dx * e1[:, 1], det, out=np.zeros_like(det), where=live)
        hit = live & (u >= 0) & (w >= 0) & (u + w <= 1)
        z = a[hit, 2] + u[hit] * e1[hit, 2] + w[hit] * e2[hit, 2]
        if int((z > q[2]).sum()) % 2 == 1:
            bad.append((round(float(area[i]), 2), np.round(c[i], 2).tolist()))
    return dict(triangles_tested=int(len(pick)), inside_out=len(bad), area_mm2=round(float(sum(a for a, _ in bad)), 2), largest=sorted(bad, reverse=True)[:8])


def hanging(shape, bed_y, layer=0.2, step=0.30, least=1.0):
    """In the rear-face-down pose (machine Z = bed_y - Y): for each layer, what of it lies further than one 45 degree
    step outside the layer below. Bridges and designed overhangs show up here as well as stranded starts."""
    local = shape.transform([[1, 0, 0, 0], [0, 0, 1, 0], [0, -1, 0, bed_y]])
    top = float(local.bounding_box()[5])
    below, found = None, []
    for k in range(int(top / layer) + 1):
        section = local.slice((k + 0.5) * layer)
        if below is not None:
            for piece in (section - below.offset(step, mf.JoinType.Round)).decompose():
                if piece.area() > least:
                    x0, z0, x1, z1 = (float(q) for q in piece.bounds())
                    found.append(dict(print_height_mm=round(k * layer, 2), assembly_y_mm=round(bed_y - (k + 0.5) * layer, 2), area_mm2=round(float(piece.area()), 2),
                                      x_mm=[round(x0, 1), round(x1, 1)], z_mm=[round(z0, 1), round(z1, 1)]))
        below = section
    return found


def skin(shape, region, sharp_deg=30.0):
    """What a fingertip could feel on the surface inside region: convex edges where two faces meet at more than
    sharp_deg, and how far each could stand proud (the narrower of its two faces times the sine of the angle: an
    upper estimate). A round rail shows only the small angle between its own flats. Also the skin that faces the bed
    in the rear-face-down print pose, which prints as an overhang whatever the seam does."""
    mesh = shape.to_mesh()
    v = np.asarray(mesh.vert_properties[:, :3], float)
    f = np.asarray(mesh.tri_verts, np.int64)
    t = v[f]
    n = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0])
    area = 0.5 * np.linalg.norm(n, axis=1)
    n = n / np.maximum(2 * area, 1e-12)[:, None]
    pairs = np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]])
    opposite = np.concatenate([f[:, 2], f[:, 0], f[:, 1]])
    owner = np.tile(np.arange(len(f)), 3)
    key = np.sort(pairs, axis=1)
    order = np.lexsort((key[:, 1], key[:, 0]))
    key, owner, opposite, pairs = key[order], owner[order], opposite[order], pairs[order]
    twin = np.flatnonzero(np.all(key[:-1] == key[1:], axis=1))
    i, j = owner[twin], owner[twin + 1]
    a, c = v[pairs[twin, 0]], v[pairs[twin, 1]]
    mid, length = (a + c) / 2, np.linalg.norm(c - a, axis=1)
    angle = np.degrees(np.arccos(np.clip(np.einsum("ij,ij->i", n[i], n[j]), -1, 1)))
    convex = np.einsum("ij,ij->i", v[opposite[twin + 1]] - a, n[i]) < -1e-9
    lo, hi = np.array(region[0::2]), np.array(region[1::2])
    inside = np.all(mid > lo, axis=1) & np.all(mid < hi, axis=1) & (area[i] > 1e-5) & (area[j] > 1e-5) & (length > 0.02)
    facing = n[i] + n[j]
    facing = facing / np.maximum(np.linalg.norm(facing, axis=1), 1e-12)[:, None]
    proud = np.minimum(2 * area[i], 2 * area[j]) / np.maximum(length, 1e-9) * np.sin(np.radians(angle))
    edge = inside & convex
    sharp = edge & (angle > sharp_deg)
    upper = sharp & ((facing[:, 1] > 0.45) | (facing[:, 2] > 0.20))
    flats, _ = np.histogram(angle[edge & (angle > 5)], bins=np.arange(0, 181), weights=length[edge & (angle > 5)])

    def about(mask):
        if not mask.any():
            return dict(edges=0, length_mm=0.0, largest_step_mm=0.0)
        k = np.flatnonzero(mask)[np.argmax(proud[mask])]
        return dict(edges=int(mask.sum()), length_mm=round(float(length[mask].sum()), 2), largest_step_mm=round(float(proud[k]), 3),
                    largest_step_at_mm=np.round(mid[k], 2).tolist(), it_faces=np.round(facing[k], 2).tolist())

    centre = t.mean(axis=1)
    here = np.all(centre > lo, axis=1) & np.all(centre < hi, axis=1)
    return dict(most_common_angle_between_flats_deg=int(np.argmax(flats)), sharp_deg=sharp_deg, edges_over_sharp_deg=about(sharp), of_those_on_the_hinge_end_or_deck_side=about(upper),
                skin_mm2=round(float(area[here].sum()), 1), bed_facing_steeper_than_45_deg_mm2=round(float(area[here & (n[:, 1] > 0.7071)].sum()), 1),
                bed_facing_within_20_deg_of_flat_mm2=round(float(area[here & (n[:, 1] > 0.9397)].sum()), 1))


def draw(meshes, folder):
    """Line drawings of sections through the fitted assembly, for looking at the hinge, the bar, the deck and the bumps.
    Only made when asked for: python check100.py --draw <folder>."""
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    from matplotlib.collections import LineCollection
    colours = dict(holder="#444444", paddle="#1f77b4", bar="#d62728", sensor="#2ca02c", connector="#9467bd", gravity_plug="#9467bd", post_bar="#8c564b", hinge_pin="#17becf",
                   pin_clip="#bcbd22", switch="#ff7f0e", plunger="#d62728", board="#888888", posts="#aa3377")
    tris = {}
    for name, shape in meshes.items():
        mesh = shape.to_mesh()
        tris[name] = np.asarray(mesh.vert_properties[:, :3], float)[np.asarray(mesh.tri_verts)]

    def cut(tri, axis, value):
        dd = tri[:, :, axis] - value
        segs = []
        for i, j, k in ((0, 1, 2), (1, 2, 0), (2, 0, 1)):
            lone = (np.sign(dd[:, i]) != np.sign(dd[:, j])) & (np.sign(dd[:, i]) != np.sign(dd[:, k])) & (np.sign(dd[:, j]) == np.sign(dd[:, k])) & (dd[:, i] != 0)
            t, e = tri[lone], dd[lone]
            if len(t):
                a = t[:, i] + (e[:, i] / (e[:, i] - e[:, j]))[:, None] * (t[:, j] - t[:, i])
                c = t[:, i] + (e[:, i] / (e[:, i] - e[:, k]))[:, None] * (t[:, k] - t[:, i])
                segs.append(np.stack([a, c], axis=1))
        return np.concatenate(segs) if segs else np.zeros((0, 2, 3))

    def panel(ax, axis, value, pick, lim, title):
        for name, tri in tris.items():
            segs = cut(tri, axis, value)
            if len(segs):
                ax.add_collection(LineCollection(segs[:, :, list(pick)], colors=colours.get(name, "#00aa00"), linewidths=0.9))
        ax.set_xlim(lim[0], lim[1]); ax.set_ylim(lim[2], lim[3]); ax.set_aspect("equal"); ax.grid(color="#cccccc", lw=0.3)
        ax.set_xticks(np.arange(np.ceil(lim[0]), lim[1] + 0.1, 1)); ax.set_yticks(np.arange(np.ceil(lim[2]), lim[3] + 0.1, 1)); ax.tick_params(labelsize=5); ax.set_title(title, fontsize=8)

    fig, axes = plt.subplots(4, 1, figsize=(22, 40), dpi=55)
    for ax, x in zip(axes, (0.0, 9.3, 12.2, 13.0)):
        panel(ax, 0, x, (1, 2), (23, 49, 5, 17.5), f"side X = {x}")
    fig.tight_layout(); fig.savefig(folder / "final-side.png"); plt.close(fig)
    fig, axes = plt.subplots(2, 3, figsize=(27, 13), dpi=55)
    for ax, y in zip(axes.ravel(), (27.6, 29.4, 31.0, 33.0, 36.9, 38.0)):
        panel(ax, 1, y, (0, 2), (-19, 19, 2, 21), f"cross Y = {y}")
    fig.tight_layout(); fig.savefig(folder / "final-cross.png"); plt.close(fig)
    fig, axes = plt.subplots(1, 3, figsize=(27, 14), dpi=55)
    for ax, z in zip(axes, (10.5, 11.9, 13.5)):
        panel(ax, 2, z, (0, 1), (-19, 19, 23, 49), f"plan Z = {z}")
    fig.tight_layout(); fig.savefig(folder / "final-plan.png"); plt.close(fig)
    fig, axes = plt.subplots(3, 4, figsize=(16, 12), dpi=90)
    for row, (key, (side, t0, t1)) in zip(axes, d.HOOD_TABS.items()):
        x0, x1 = (27.5, 33.5) if side > 0 else (-33.5, -27.5)
        panel(row[0], 1, (t0 + t1) / 2, (0, 2), (x0, x1, 4.5, 12.0), f"bump at key {key}: cross at the tab")
        panel(row[1], 1, t1 + d.SIDE_ROOM + 1.2, (0, 2), (x0, x1, 4.5, 12.0), "cross through the hinge-end slope")
        panel(row[2], 2, 9.0, (0, 1), (x0, x1, t0 - 4.5, t1 + 5.5), "plan Z = 9.0")
        panel(row[3], 2, 6.8, (0, 1), (x0, x1, t0 - 4.5, t1 + 5.5), "plan Z = 6.8")
    fig.tight_layout(); fig.savefig(folder / "final-bumps.png"); plt.close(fig)


def same_start(i, j, carried_by=0.0):
    """Two hanging starts are the same feature: the same height (allowing a carry in Y) and overlapping in X and Z."""
    if abs(i["assembly_y_mm"] - carried_by - j["assembly_y_mm"]) > 0.25:
        return False
    return all(min(i[k][1], j[k][1]) - max(i[k][0], j[k][0]) > 0.3 * (i[k][1] - i[k][0]) for k in ("x_mm", "z_mm"))


def main():
    report = dict(revision="R100", physical_fit_verified=False, sliced=False, facts=d.facts())
    failed = []
    fixed, catch = d.carrier()
    holder = b.to_world(fixed + catch)
    paddle, bar, plain_bar = d.paddle(), d.slider(), d.slider(False)
    old_fixed_part, old_catch = r95.carrier()
    old_holder = b.to_world(old_fixed_part + old_catch)
    old_paddle = r93.cradle()
    hoods = {key: d.terminal_hood(key) for key in d.HOOD_TABS}
    ref, skipped, module = guide_solids()
    posts = b.to_world(r93.post(0)) + b.to_world(r96.post(1))
    riders = [ref[k] for k in ("sensor", "connector", "gravity_plug", "post_bar", "clip_left", "clip_right") if k in ref]
    moving = [paddle] + riders
    fixed_things = dict(holder=holder, posts=posts, **{k: ref[k] for k in ("switch", "board", "housing", "plug") if k in ref})
    note("reference meshes used", sorted(ref), "skipped (not closed)", skipped)
    if "--draw" in sys.argv:
        draw(dict(holder=holder, paddle=paddle, bar=bar, posts=posts, **ref), Path(sys.argv[sys.argv.index("--draw") + 1]))

    # 1. The solids.
    report["solids"] = {name: dict(pieces=len(shape.decompose()), volume_mm3=round(float(shape.volume()), 2), box_mm=[round(float(q), 3) for q in shape.bounding_box()])
                        for name, shape in dict(holder=holder, paddle=paddle, bar=bar).items()}
    note("solids", report["solids"])

    # 2. What changed against R95 and R93, and only there.
    zones = (b.box(-14.05, 14.05, 26.90, d.REAR + 0.1, d.KEEL["z"] - 0.05, 20.0) + b.box(-13.5, 13.5, d.POCKET["y"][0] - 0.1, 34.9, 8.9, 14.0)
             + b.box(d.REST["x"][0] - 0.1, d.REST["x"][1] + 0.1, d.REST["y"][0] - 0.1, d.OLD_REAR + 0.1, d.REST["z"] - 0.1, d.DECK_UNDER + 0.4))
    for hood in hoods.values():
        x0, y0, z0, x1, y1, z1 = (float(q) for q in hood.bounding_box())
        zones += b.box(x0 - 0.05, x1 + 0.05, y0 - 0.05, y1 + 0.05, z0 - 0.05, z1 + 0.05)
    outside_new, outside_old = holder - zones, old_holder - zones
    seat_from = d.OLD_AXIS - 4.44                         # just behind where design100 stops carrying anything above the deck
    seat_new = (holder ^ b.box(*d.HINGE_ZONE[:2], seat_from + d.SHIFT, d.REAR + 0.1, 8.88, 17.0)).translate((0, -d.SHIFT, 0))
    seat_old = old_holder ^ b.box(*d.HINGE_ZONE[:2], seat_from, d.OLD_REAR + 0.1, 8.88, 17.0)
    front_new, front_old = paddle ^ b.box(-20, 20, -30, d.CUT_Y, 0, 40), old_paddle ^ b.box(-20, 20, -30, d.CUT_Y, 0, 40)
    rear_new = paddle ^ b.box(-20, 20, d.CUT_Y + d.SHIFT, 60, 0, 40)
    rear_old = (old_paddle ^ b.box(-20, 20, d.CUT_Y, 60, 0, 40)).translate(d.UP)
    report["changed_only_where_meant"] = dict(
        holder_outside_the_changed_zones_mm3=dict(r100=round(float(outside_new.volume()), 3), r95=round(float(outside_old.volume()), 3)),
        hinge_seat_above_8p88_mm3=dict(r100_carried=round(float(seat_new.volume()), 3), r95=round(float(seat_old.volume()), 3),
                                       only_in_r100=round(float((seat_new - seat_old).volume()), 4), only_in_r95=round(float((seat_old - seat_new).volume()), 4)),
        paddle_front_end_mm3=dict(r100=round(float(front_new.volume()), 4), r93=round(float(front_old.volume()), 4)),
        paddle_behind_the_cut_mm3=dict(added_other_than_fins=round(float((rear_new - rear_old - d.fins()).volume()), 4), missing=round(float((rear_old - rear_new).volume()), 4)),
        paddle_longer_by_mm=round(float(paddle.bounding_box()[4] - old_paddle.bounding_box()[4]), 4))
    c = report["changed_only_where_meant"]
    note("changed only where meant", c)
    if abs(c["holder_outside_the_changed_zones_mm3"]["r100"] - c["holder_outside_the_changed_zones_mm3"]["r95"]) > 0.05:
        failed.append("the holder differs from R95 outside the hinge, pocket, rest and bump zones")
    if max(abs(c["hinge_seat_above_8p88_mm3"]["only_in_r100"]), abs(c["hinge_seat_above_8p88_mm3"]["only_in_r95"])) > 0.05:
        failed.append("the carried hinge seat is not R95's")
    if abs(c["paddle_front_end_mm3"]["r100"] - c["paddle_front_end_mm3"]["r93"]) > 0.01 or max(abs(v) for v in c["paddle_behind_the_cut_mm3"].values()) > 0.01:
        failed.append("the paddle's two ends are not R93's")

    # 3. At rest, bar in.
    rest = {f"paddle_into_{k}_mm3": round(vol(paddle, s), 5) for k, s in fixed_things.items()}
    rest.update(paddle_into_bar_mm3=round(vol(paddle, bar), 6), bar_into_holder_mm3=round(vol(bar, holder), 6),
                bar_to_holder_mm=round(float(bar.min_gap(holder, 1.0)), 3), bar_to_paddle_mm=round(float(bar.min_gap(paddle, 2.0)), 3),
                paddle_to_holder_mm=round(float(paddle.min_gap(holder, 2.0)), 3), paddle_to_posts_mm=round(float(paddle.min_gap(posts, 3.0)), 3),
                riders_into_fixed_mm3=round(sum(vol(r, s) for r in riders for s in fixed_things.values()), 6),
                riders_into_bar_mm3=round(sum(vol(r, bar) for r in riders), 6),
                connector_to_bar_mm=round(float(ref["connector"].min_gap(bar, 3.0)), 3) if "connector" in ref else None,
                r93_paddle_into_plunger_mm3=round(vol(old_paddle, ref["plunger"]), 5) if "plunger" in ref else None,
                paddle_into_plunger_mm3=round(vol(paddle, ref["plunger"]), 5) if "plunger" in ref else None)
    report["rest"] = rest
    note("rest", rest)
    if max(rest[k] for k in rest if k.startswith("paddle_into_") and k != "paddle_into_plunger_mm3") > 1e-3 or rest["bar_into_holder_mm3"] > 1e-3 or rest["riders_into_fixed_mm3"] > 1e-3 or rest["riders_into_bar_mm3"] > 1e-3:
        failed.append("something overlaps at rest")

    # 4. A click: from rest to the press stop, where the paddle's roof meets the switch's own top. The stop is found on these
    #    solids; design100.PRESS_STOP_DEG is only R95's stop carried to the longer arm.
    lo, hi = 0.3, 2.0
    for _ in range(18):
        mid = (lo + hi) / 2
        lo, hi = (lo, mid) if vol(d.rotate(paddle, mid), ref["switch"]) > 1e-4 else (mid, hi)
    stop_deg = lo
    old_pivot = np.array([0.0, d.OLD_AXIS, d.PIN_Z])
    turn_old = lambda s, deg: s.translate(tuple(-old_pivot)).rotate((float(deg), 0, 0)).translate(tuple(old_pivot))
    lo, hi = 0.3, 2.5
    for _ in range(18):
        mid = (lo + hi) / 2
        lo, hi = (lo, mid) if vol(turn_old(old_paddle, mid), ref["switch"]) > 1e-4 else (mid, hi)
    old_stop = lo
    press = []
    for deg in np.round(np.linspace(0.0, stop_deg, 8), 4):
        turned = [d.rotate(s, deg) for s in moving]
        row = dict(deg=float(deg), plunger_pushed_mm=round(float(d.ARMS["switch"] * np.tan(np.radians(deg))), 3),
                   **{f"into_{k}_mm3": round(sum(vol(s, f) for s in turned), 5) for k, f in fixed_things.items()}, into_bar_mm3=round(sum(vol(s, bar) for s in turned), 6))
        press.append(row)
    at_stop = [d.rotate(s, stop_deg) for s in moving]
    bar_up = bar.translate((0, 0, d.SLOT_FIT))                       # the bar lifted against the roof of its slots
    bar_down = bar.translate((0, 0, d.DECK_TOP - d.BAR_Z[0]))        # the bar lying on the deck
    report["press"] = dict(stop_deg=round(stop_deg, 4), plunger_pushed_at_stop_mm=round(float(d.ARMS["switch"] * np.tan(np.radians(stop_deg))), 3),
                           r95_stop_deg_on_these_solids=round(old_stop, 4), r95_plunger_pushed_at_stop_mm=round(float(d.ARMS["was_switch"] * np.tan(np.radians(old_stop))), 3),
                           carried_estimate_deg=round(d.PRESS_STOP_DEG, 4), rows=press, at_stop=dict(
        paddle_to_bar_mm=round(float(at_stop[0].min_gap(bar, 2.0)), 3), paddle_to_bar_lifted_in_its_slots_mm=round(float(at_stop[0].min_gap(bar_up, 2.0)), 3),
        paddle_to_holder_mm=round(float(at_stop[0].min_gap(holder, 2.0)), 3), paddle_to_posts_mm=round(float(at_stop[0].min_gap(posts, 3.0)), 3),
        connector_to_bar_mm=round(float(d.rotate(ref["connector"], stop_deg).min_gap(bar_up, 3.0)), 3) if "connector" in ref else None,
        contact_box_mm=box_of(d.rotate(paddle, stop_deg + 0.1) ^ ref["switch"])))
    beyond = [d.rotate(s, stop_deg + 0.3) for s in moving]
    report["press"]["beyond_stop_0p3_deg"] = {f"into_{k}_mm3": round(sum(vol(s, f) for s in beyond), 4) for k, f in fixed_things.items()}
    note("press stop", {k: v for k, v in report["press"].items() if k not in ("rows", "at_stop")})
    note("press", report["press"]["at_stop"], "worst overlaps to the stop", {k: max(r[k] for r in press) for k in press[0] if k.startswith("into_")},
         "0.3 degrees beyond", report["press"]["beyond_stop_0p3_deg"])
    if max(max(r[k] for r in press) for k in press[0] if k.startswith("into_")) > 2e-3:
        failed.append("something overlaps during the click")
    if max(v for k, v in report["press"]["beyond_stop_0p3_deg"].items() if k != "into_switch_mm3") > 2e-3:
        failed.append("past the stop the paddle meets something other than the switch")
    if report["press"]["at_stop"]["paddle_to_bar_lifted_in_its_slots_mm"] < 0.1:
        failed.append("a full click comes within 0.1 mm of the bar")

    # 5. Lifting against the bar. The bar has 0.28 mm of play up and down in its slots, so the stop is found three times:
    #    with the bar where it is drawn, lifted against the slots' roof (where a lifting paddle pushes it), and lying on the deck.
    def lift_stop(bar_there):
        for deg in np.arange(0.05, 4.0, 0.05):
            lifted = d.rotate(paddle, -deg)
            if vol(lifted, holder) > 1e-3:
                failed.append(f"the lifted paddle meets the holder at {deg:.2f} degrees, before the bar")
                return None
            if vol(lifted, bar_there) > 1e-4:
                return float(deg)
        return None

    def lift_row(stop):
        return dict(stops_before_deg=None if stop is None else round(stop, 2), lift_at_pad_middle_mm=None if stop is None else round(float(d.ARMS["pad_middle"] * np.tan(np.radians(stop))), 2),
                    lift_at_switch_mm=None if stop is None else round(float(d.ARMS["switch"] * np.tan(np.radians(stop))), 2))

    stop, stop_up, stop_down = lift_stop(bar), lift_stop(bar_up), lift_stop(bar_down)
    report["lift_with_bar"] = dict(bar_as_drawn=lift_row(stop), bar_lifted_against_its_slots=lift_row(stop_up), bar_lying_on_the_deck=lift_row(stop_down),
                                   expected_as_drawn_deg=round(float(np.degrees(np.arctan(d.LIFT_GAP / d.BAR_ARM))), 3), bar_play_in_its_slots_mm=round(float(d.BAR_Z[0] - d.DECK_TOP + d.SLOT_FIT), 2),
                                   the_stop_in_use="bar_lifted_against_its_slots: a lifting paddle carries the loose bar up to the slots' roof first",
                                   paddle_at_rest_to_bar_lying_on_the_deck_mm=round(float(paddle.min_gap(bar_down, 2.0)), 3),
                                   contact_box_mm=None if stop is None else box_of(d.rotate(paddle, -stop) ^ bar))
    note("lift with the bar in", report["lift_with_bar"])
    if stop_up is None or stop_up > 3.0:
        failed.append("the bar does not stop the lift")

    # 6. Opening with the bar out.
    opening, limit = [], None
    for deg in np.arange(1.0, 100.1, 3.0):
        turned = [d.rotate(s, -deg) for s in moving]
        hit = {k: round(sum(vol(s, f) for s in turned), 4) for k, f in fixed_things.items()}
        opening.append(dict(deg=float(deg), **hit))
        if limit is None and max(hit.values()) > 1e-3:
            limit = dict(deg=float(deg), into={k: v for k, v in hit.items() if v > 1e-3},
                         contact_box_mm={k: box_of(b.union([s ^ fixed_things[k] for s in turned])) for k, v in hit.items() if v > 1e-3})
    old_limit = None
    old_moving = [old_paddle] + [r.translate((0, -d.SHIFT, 0)) for r in riders]
    old_fixed = dict(fixed_things, holder=old_holder)
    for deg in np.arange(1.0, 100.1, 3.0):
        turned = [turn_old(s, -deg) for s in old_moving]
        hit = {k: round(sum(vol(s, f) for s in turned), 4) for k, f in old_fixed.items()}
        if max(hit.values()) > 1e-3:
            old_limit = dict(deg=float(deg), into={k: v for k, v in hit.items() if v > 1e-3})
            break
    report["open_without_bar"] = dict(first_contact=limit, r95_first_contact=old_limit, swept_to_deg=100.0, step_deg=3.0)
    note("opening with the bar out", report["open_without_bar"])
    if limit is not None and limit["deg"] < 40.0:
        failed.append("the paddle does not open 40 degrees with the bar out")

    # 7. The bar's way in and out, its prongs squeezed to pass the slots.
    way = []
    for name, pose in (("rest", 0.0), ("pressed", stop_deg)):
        there = d.rotate(paddle, pose)
        worst = max(max(vol(plain_bar.translate((float(x), 0, 0)), holder), vol(plain_bar.translate((float(x), 0, 0)), there)) for x in np.arange(0.0, 34.01, 1.0))
        way.append(dict(paddle=name, worst_overlap_mm3=round(worst, 6)))
    barb_over_slot = round(float(2 * 0.25 - 2 * d.SLOT_FIT), 3)
    report["bar_way_in"] = dict(direction="from +X toward -X", travel_mm=34.0, rows=way, each_prong_closes_mm=round(barb_over_slot / 2, 3), prong_length_mm=round(float(-d.EAR_X[0] + 2.5 + d.BAR_REACH + 0.55), 2),
                                window_over_barbs_mm=round(float(d.WINDOW_Y[1] - d.WINDOW_Y[0] - (d.BAR_Y[1] - d.BAR_Y[0] + 0.5)), 3),
                                riders_into_bar_on_its_way_mm3=round(max(sum(vol(r, plain_bar.translate((float(x), 0, 0))) for r in riders) for x in np.arange(0.0, 34.01, 2.0)), 6))
    note("the bar's way in", report["bar_way_in"])
    if max(r["worst_overlap_mm3"] for r in way) > 1e-3 or report["bar_way_in"]["riders_into_bar_on_its_way_mm3"] > 1e-3:
        failed.append("the bar's way in is not clear")

    # 8. Fitting the wired touch board and the paddle, by the R95 guide's own motions carried to the new hinge: post bar, Gravity
    #    lead and plug, touch board, the two clips, the paddle over the holder and down, the pin and its clip. The bar is out.
    #    R95's own numbers by the same sums stand beside R100's: R95 is the fitted baseline, press fits and all.
    carry, back = np.eye(4), np.eye(4)
    carry[:3, 3], back[:3, 3] = d.UP, [-q for q in d.UP]
    fitted = module["steps"][15]["samples"][-1]
    riding = [k for k in ("sensor", "connector", "gravity_plug", "post_bar", "clip_left", "clip_right") if k in ref]
    fitting = []
    for index in (8, 9, 10, 11, 12, 13):
        step = module["steps"][index]
        new = dict(riders_into_paddle=0.0, paddle_into_fixed=0.0, riders_into_fixed=0.0)
        old = dict(new)
        for sample in step["samples"][::2] + step["samples"][-1:]:
            move = mat(sample["cap"]) @ np.linalg.inv(mat(fitted["cap"]))
            there = paddle.transform((carry @ move @ back)[:3].tolist())
            was = old_paddle.transform(move[:3].tolist())
            new["paddle_into_fixed"] = max(new["paddle_into_fixed"], sum(vol(there, s) for s in fixed_things.values()))
            old["paddle_into_fixed"] = max(old["paddle_into_fixed"], sum(vol(was, s) for s in old_fixed.values()))
            into_paddle, into_fixed, was_paddle, was_fixed = 0.0, 0.0, 0.0, 0.0
            for name in riding:
                if name not in sample:
                    continue
                move = mat(sample[name]) @ np.linalg.inv(mat(fitted[name]))
                rider = ref[name].transform((carry @ move @ back)[:3].tolist())
                rider_was = ref[name].translate(tuple(-q for q in d.UP)).transform(move[:3].tolist())
                into_paddle += vol(rider, there)
                was_paddle += vol(rider_was, was)
                into_fixed += sum(vol(rider, s) for s in fixed_things.values())
                was_fixed += sum(vol(rider_was, s) for s in old_fixed.values())
            new["riders_into_paddle"], new["riders_into_fixed"] = max(new["riders_into_paddle"], into_paddle), max(new["riders_into_fixed"], into_fixed)
            old["riders_into_paddle"], old["riders_into_fixed"] = max(old["riders_into_paddle"], was_paddle), max(old["riders_into_fixed"], was_fixed)
        fitting.append(dict(step=step["title"], worst_overlap_mm3=dict(r100={k: round(v, 4) for k, v in new.items()}, r95={k: round(v, 4) for k, v in old.items()})))
        if any(new[k] > old[k] + 5e-3 for k in new):
            failed.append(f"fitting step '{step['title']}' overlaps more than it did in R95")
    fits = {}
    for index, actor in ((14, "hinge_pin"), (15, "pin_clip")):
        if actor not in ref:
            continue
        solid, worst = actor_solid("pin_hinge", actor)[0], 0.0
        for sample in module["steps"][index]["samples"]:
            if actor in sample:
                posed = solid.transform(mat(sample[actor])[:3].tolist()).translate(d.UP)
                worst = max(worst, vol(posed, holder), vol(posed, paddle))
        fits[actor] = dict(step=module["steps"][index]["title"], worst_overlap_mm3=round(worst, 5))
    report["fitting"] = dict(touch_board_and_paddle=fitting, pin_and_clip=fits, order="OP1 posts, plug, board and switch as R95; post bar, lead, touch board and clips on the paddle; "
                             "paddle down; hinge pin; pin clip; then the bar from +X", not_solids_so_not_swept=sorted(set(("sensor_lead", "electrode", "flat_electrode")) | set(skipped)))
    note("fitting the touch board and paddle")
    for row in fitting:
        note("   ", row)
    note("pin and clip", fits)

    # 9. Stray sheets, and the print pose proposed.
    # R95 and R93 already carry some thin two-sided features (slits, ties); only what R100 adds to them counts.
    sides = (-34, -28, -1, 28, 5, 12), (28, 34, -1, 28, 5, 12)
    sheets = dict(holder=stray_sheets(holder, (-20, 20, 24, 48, 5, 17)), r95_holder=stray_sheets(old_holder, (-20, 20, 24, 48, 5, 17)),
                  holder_sides=[stray_sheets(holder, s, 0.3) for s in sides], r95_holder_sides=[stray_sheets(old_holder, s, 0.3) for s in sides],
                  paddle=stray_sheets(paddle, (-12, 12, -10, 48, 8, 20)), r93_paddle=stray_sheets(old_paddle, (-12, 12, -10, 48, 8, 20)))
    report["stray_sheets"] = sheets
    side_area = lambda rows: sum(r["area_mm2"] for r in rows)
    note("stray sheets", {k: (v["inside_out"], v["area_mm2"]) if isinstance(v, dict) else [(r["inside_out"], r["area_mm2"]) for r in v] for k, v in sheets.items()},
         "R100 holder's largest", sheets["holder"]["largest"])
    if (sheets["holder"]["area_mm2"] > sheets["r95_holder"]["area_mm2"] + 1.0 or sheets["paddle"]["area_mm2"] > sheets["r93_paddle"]["area_mm2"] + 1.0
            or side_area(sheets["holder_sides"]) > side_area(sheets["r95_holder_sides"]) + 0.5):
        failed.append("R100 leaves a stray sheet inside a solid")
    now, was = hanging(holder, d.REAR), hanging(old_holder, d.OLD_REAR)
    fresh = [i for i in now if not any(same_start(i, j) or same_start(i, j, d.SHIFT) for j in was)]
    at_bumps = [i for i in fresh if max(abs(q) for q in i["x_mm"]) > 30.05 and i["z_mm"][0] > 5.5]
    report["print_pose"] = dict(proposal=d.PRINT["holder"], hanging_starts=dict(r100=len(now), r95_on_its_old_face=len(was), new_in_r100=len(fresh), of_those_at_the_side_bumps=len(at_bumps)), new_in_r100=fresh)
    note("print pose: hanging starts", report["print_pose"]["hanging_starts"], "new in R100:")
    for i in fresh:
        note("   ", i)
    if at_bumps:
        failed.append("a side bump starts in the air in the print pose")

    # 10. The index-finger guard, which is not changed: is there a sharp edge in the model where Ethan's finger pulls?
    guard = dict(right=skin(holder, GUARD), left=skin(holder.mirror((1, 0, 0)), GUARD), r95_right=skin(old_holder, GUARD), r95_left=skin(old_holder.mirror((1, 0, 0)), GUARD))
    worst_step = max(guard[k]["edges_over_sharp_deg"]["largest_step_mm"] for k in ("right", "left"))
    report["guard_skins"] = dict(
        guard, changed_from_r95=any(guard[k] != guard["r95_" + k] for k in ("right", "left")), largest_step_mm=worst_step, one_print_layer_mm=0.2,
        reading="Each rail is a round tube; the only edges over 30 degrees are where two tubes of slightly different radius meet (the hub at X 20.4, Y 10.2 and the fork's crown "
                "at X 22.1, Y 5.2, right side only). The largest could stand about one print layer proud at most (largest_step_mm, an upper estimate): it is under the fork's "
                "crown and faces the front. On the hinge-end and deck-side skins none stands proud. Nothing to blend, so the rails keep their round section and their grip.",
        seam="In the rear-face-down pose each layer cuts a rail in a closed loop. Every loop has a side facing into the guard's own opening (across the holder, not toward the hinge "
             "end, the deck or the finger), so a seam painted on that side stays off both skins Ethan pulls on without any change to this model.",
        not_a_seam_matter="The hinge-end skin of each rail faces the bed in that pose: the areas above print as an overhang with nothing under them. If roughness stays after the "
                          "seam move, that skin is the place to look; changing it would mean giving up the round section there, which is not done here.")
    note("guard skins", {k: v for k, v in report["guard_skins"].items() if k in ("right", "left", "changed_from_r95", "largest_step_mm")})
    if report["guard_skins"]["changed_from_r95"]:
        failed.append("the guard rails differ from R95's")
    if max(guard[k]["of_those_on_the_hinge_end_or_deck_side"]["largest_step_mm"] for k in ("right", "left")) > 0.2:
        failed.append("a sharp edge over one layer tall stands on a guard skin Ethan pulls on")

    # 11. The three bumps: every socket's way in with its solder and tape allowance, the keycaps, and the hold on the shell.
    #     design77.spaces() sets up the key block's own frame; the holder above was built first and is checked not to have moved.
    frame = [round(float(q), 4) for q in b.to_world(fixed).bounding_box()]
    spaces = r77.spaces()
    if [round(float(q), 4) for q in b.to_world(fixed).bounding_box()] != frame:
        failed.append("setting up the key spaces moved the holder's frame")
    key_steps = guide()["key"]["steps"]
    bumps = {}
    for key, hood in hoods.items():
        side, tab0, tab1 = d.HOOD_TABS[key]
        own, others = {}, 0.0
        for name, poses in spaces.items():
            worst = max(vol(hood, p) for p in poses)
            if name.startswith(f"key_{key}_"):
                own[name[6:]] = dict(poses=len(poses), worst_overlap_mm3=round(worst, 5), least_gap_mm=round(min(float(hood.min_gap(p, 4.0)) for p in poses), 3))
            else:
                others = max(others, worst)
        way_in = next(v for k, v in own.items() if k.startswith("soldered_socket"))
        actor = f"socket_{key}"
        socket, exact = actor_solid("key", actor)
        worst = max(vol(socket.transform(mat(sample[actor])[:3].tolist()), hood) for step in key_steps for sample in step["samples"] if actor in sample)
        seated = socket.transform(mat(key_steps[5]["samples"][-1][actor])[:3].tolist())
        tip = b.box(*sorted((side * (d.TAB_END - 0.2), side * d.TAB_END)), tab0, tab1, *d.TAB_Z)
        right = hood if side > 0 else hood.mirror((1, 0, 0))
        lip = d.LIP_Z if key != 2 else d.DOOR_TOP
        bumps[str(key)] = dict(
            box_mm=box_of(hood), volume_mm3=round(float(hood.volume()), 2),
            hold_on_the_shell=dict(inside_r95_shell_mm3=round(vol(hood, old_holder), 2), section_where_it_leaves_the_shell_side_mm2=round(float(right.transform([[0, 1, 0, 0], [0, 0, 1, 0], [1, 0, 0, 0]]).slice(30.02).area()), 2)),
            its_own_key_spaces=own, worst_overlap_with_any_other_key_space_mm3=round(others, 5),
            guide_socket_mesh=dict(closed_mesh=exact, worst_overlap_on_its_way_in_mm3=round(worst, 5), seated_gap_to_the_bump_mm=round(float(seated.min_gap(hood, 4.0)), 3)),
            tab_tip_to_bump_mm=round(float(tip.min_gap(hood, 4.0)), 3), bump_stands_past_the_tab_end_mm=round(d.HOOD_OUT - d.TAB_END, 2),
            tab_height_behind_the_lip_mm=[round(max(lip, d.TAB_Z[0]), 2), d.TAB_Z[1]], tab_height_mm=list(d.TAB_Z))
        note("bump at key", key, {k: v for k, v in bumps[str(key)].items() if k != "its_own_key_spaces"})
        note("    its key spaces", {k: (v["worst_overlap_mm3"], v["least_gap_mm"]) for k, v in own.items()})
        if max(v["worst_overlap_mm3"] for v in own.values()) > 1e-3 or others > 1e-3 or worst > 1e-3:
            failed.append(f"the bump at key {key} is in the way of a key space or its socket")
        if way_in["least_gap_mm"] < 0.23:
            failed.append(f"the bump at key {key} leaves under 0.23 mm beside its soldered socket's way in")
        if bumps[str(key)]["hold_on_the_shell"]["section_where_it_leaves_the_shell_side_mm2"] < 8.0 or bumps[str(key)]["hold_on_the_shell"]["inside_r95_shell_mm3"] < 3.0:
            failed.append(f"the bump at key {key} has too little hold on the shell")
    # Replay each R95 key-holder view in its assembly frame. Separate component views
    # such as XIAO use their own origin and are mounted on the rod by the full guide.
    every = b.union(list(hoods.values()))
    boxes = [np.asarray(h.bounding_box(), float) for h in hoods.values()]
    near = {}
    for mname, mod in guide().items():
        if "carrier" not in mod["actors"]:
            continue
        for step in mod["steps"]:
            for sample in step["samples"][::2] + step["samples"][-1:]:
                for actor, pose in sample.items():
                    if actor in ("morphs", "carrier") or actor not in mod["actors"] or not isinstance(pose, list) or len(pose) not in (12, 16):
                        continue
                    m = mat(pose)[:3]
                    lo, hi = mesh_box(mname, actor)
                    corners = np.array([[x, y, z] for x in (lo[0], hi[0]) for y in (lo[1], hi[1]) for z in (lo[2], hi[2])]) @ m[:, :3].T + m[:, 3]
                    if not any(np.all(corners.max(0) > q[:3] - 0.2) and np.all(corners.min(0) < q[3:] + 0.2) for q in boxes):
                        continue
                    solid, exact = actor_solid(mname, actor)
                    overlap = vol(solid.transform(m.tolist()), every)
                    row = near.setdefault(f"{mname}: {actor}", dict(closed_mesh=exact, worst_overlap_mm3=0.0, in_step=None))
                    if overlap > row["worst_overlap_mm3"]:
                        row.update(worst_overlap_mm3=round(overlap, 5), in_step=step["title"])
    caps = {name: poses[0] for name, poses in spaces.items() if name.endswith("cap_travel")}
    report["terminal_bumps"] = dict(
        bumps=bumps, r95_guide_parts_that_come_near_a_bump=near,
        keycap_travel_least_gap_mm=dict(to_the_bumps=round(min(float(every.min_gap(c, 6.0)) for c in caps.values()), 3), to_the_bar=round(min(float(bar.min_gap(c, 6.0)) for c in caps.values()), 3),
                                        to_the_holder_ears=round(min(float(d.ears().min_gap(c, 6.0)) for name, c in caps.items() if name[4] in "34"), 3)),
        allowances="design77.spaces(): the R22 soldered socket and R20 contact envelopes (0.6 mm past a tab's end, 0.8 beside it, 1.5 below) and the tape zone. Ethan's real joints are not measured.")
    note("R95 guide parts near a bump", near)
    note("keycap travel", report["terminal_bumps"]["keycap_travel_least_gap_mm"])
    if any(v["worst_overlap_mm3"] > 1e-3 and v["closed_mesh"] for v in near.values()):
        failed.append("a part the R95 guide moves runs into a bump")

    # 12. The numbers the guide needs, in one place.
    report["for_the_guide"] = dict(
        d.facts()["guide"], press_stop_deg=report["press"]["stop_deg"], plunger_pushed_at_stop_mm=report["press"]["plunger_pushed_at_stop_mm"],
        lift_stop_deg=dict(bar_as_drawn=stop, bar_lifted_against_its_slots=stop_up), opens_without_the_bar_to_deg=None if limit is None else limit["deg"],
        contact_boxes_mm=dict(press_roof_on_switch=report["press"]["at_stop"]["contact_box_mm"], lift_fins_on_bar=report["lift_with_bar"]["contact_box_mm"],
                              open_limit=None if limit is None else limit["contact_box_mm"]),
        bumps_y_mm={k: v["bump_y_mm"] for k, v in d.facts()["terminal_bumps"]["keys"].items()})

    report["failed"] = failed
    report["passes"] = not failed
    (d.OUT / "author-checks.json").write_text(json.dumps(report, indent=1) + "\n")
    note("FAILED" if failed else "passed", failed)
    return report


if __name__ == "__main__":
    sys.exit(0 if main()["passes"] else 1)
