"""Check the R142 plug's shape, layers and fit. No slicer or printer. mm, N, MPa.

The spring figures are a comparison tool. They treat PETG as a uniform elastic
solid pressed into a rigid round bore. Real layers, creep, friction and the
actual bore will differ. Nothing here is a claim of physical fit or strength.

Claude Opus 5.6.
"""
from hashlib import sha256
from itertools import product
import json
import sys

import manifold3d as mf
import numpy as np
import trimesh

import plug142 as p

M, C = mf.Manifold, mf.CrossSection
E, NU = 2000., .38          # the assumptions already used for R140
DENSITY = 1.27e-3           # g/mm3, solid PETG


def load(path):
    mesh = trimesh.load_mesh(path)
    return M(mf.Mesh(np.array(mesh.vertices, np.float32), np.array(mesh.faces, np.uint32)))


def tube(bore=p.BORE, long=40.):
    return (M.cylinder(long, p.TUBE, p.TUBE, 256) - M.cylinder(long + 2., bore, bore, 256).translate((0., 0., -1.)))


# ---------------------------------------------------------------- shape and fit
def fit(body):
    box = np.array(body.bounding_box()).reshape(2, 3)
    assert np.allclose(box[:, 2], [-p.TALL, p.STEM], atol=1e-4)
    head = body.trim_by_plane((0., 0., -1.), 0.)
    inner = body.trim_by_plane((0., 0., 1.), 0.)
    # In the bore only the three pads may touch. The seat meets the end face exactly.
    clash = (body ^ tube()).decompose()
    press = [np.array(c.bounding_box()).reshape(2, 3) for c in clash if c.volume() > 1e-4]
    press.sort(key=lambda b: b[:, 1].mean())
    assert len(press) == 3, press
    middle = [np.degrees(np.arctan2(*b[:, :2].mean(0)[::-1])) for b in press]
    assert np.allclose(middle, [-p.ARM_PAD, 0., p.ARM_PAD], atol=6.), middle
    # Away from the pads the stem stays clear, even in a tight bore.
    wedge = M.batch_hull([M.cylinder(40., .01, .01, 8).translate((*(9. * np.array([np.cos(t), np.sin(t)])), -1.)) for t in np.radians([-34., 0., 34.])]
                         + [M.cylinder(40., .01, .01, 8).translate((0., 0., -1.))])
    root = inner.trim_by_plane((0., 0., -1.), -(p.ARMS - p.GAP)) - wedge
    for bore in (6.8, 6.9, 7.0, 7.1, 7.2):
        assert (root ^ tube(bore / 2.)).volume() < 1e-6, bore
    # The mesh and the plain description used by the spring check are the same shape.
    xyz = np.random.default_rng(142).uniform([-3.7, -3.7, .1], [3.7, 3.7, p.STEM], (400000, 3))
    guess = p.solid_at(*xyz.T).mean() * 7.4 ** 2 * (p.STEM - .1)
    real = body.trim_by_plane((0., 0., 1.), .1).volume()
    assert abs(guess - real) < .012 * real, (guess, real)
    # The head covers the whole end face as seen from the body.
    assert (C.circle(p.TUBE + 1., 128) - head.project()).area() < 1e-6
    # No edge on the skin side: neighbouring facets of the outline turn only slightly.
    pts, cap = p.profile()
    way = np.diff(pts[1:], axis=0)
    turn = np.degrees(np.diff(np.unwrap(np.arctan2(way[:, 1], way[:, 0]))))
    assert np.all(np.diff(pts[:, 1]) > -1e-9) and turn.min() > -1e-6 and turn.max() < 4.5, (turn.min(), turn.max())
    ends = np.degrees(np.arctan2(way[-1, 1], -way[-1, 0]))
    assert abs(ends) < 1.5
    return dict(box_mm=box.round(3).tolist(), volume_mm3=round(body.volume(), 1), genus=body.genus(),
                head_diameter_mm=2 * p.WIDE, head_height_mm=p.TALL, stem_mm=p.STEM,
                end_arc_radius_mm=round(cap, 2), side_arc_radius_mm=p.KNUCKLE,
                largest_facet_turn_deg=round(float(turn.max()), 2),
                seat_on_tube_end_mm2=round(np.pi * (p.SEAT ** 2 - p.BORE ** 2), 2),
                bare_end_face_mm2=round(np.pi * (p.TUBE ** 2 - p.BORE ** 2), 2),
                stem_side_gap_mm=round(p.BORE - p.CORE, 3), pad_overlap_mm=p.PAD,
                pad_heights_mm=[b[:, 2].round(2).tolist() for b in press])


# ---------------------------------------------------------------- print
def layers(upright):
    """Follow the 0.2 mm layers up. Each must rest on the one below."""
    count = round((p.STEM + p.TALL) / p.LAYER)
    cut = [upright.slice((k + .5) * p.LAYER) for k in range(count)]
    reach, starts = [], 0
    for k in range(1, count):
        over = cut[k] - cut[k - 1]
        for island in cut[k].decompose():
            starts += (island ^ cut[k - 1]).area() < 1e-3
        step = 0.
        while (over - cut[k - 1].offset(step + 1e-6, circular_segments=64)).area() > 2e-3:
            step += .02
        reach.append(step)
    reach = np.array(reach)
    seat = round(p.STEM / p.LAYER) - 1        # the step onto the seat
    assert starts == 0
    others = np.delete(reach, seat)
    assert reach[seat] < 1.6 * p.LINE and others.max() <= .24, (reach[seat], others.max(), others.argmax())
    # Walls: nothing thinner than two printed lines.
    thin = max((c - c.offset(-.38).offset(.40, circular_segments=48)).area() for c in cut[2:])
    ring = cut[0]
    # The arms must stay free of the post, the root and each other as printed. Close
    # every gap narrower than 0.6 mm in each arm layer. No new plastic may appear
    # beyond the rounded inner corners at the back.
    arm_layers = round((p.STEM - p.ARMS) / p.LAYER)
    for c in cut[:arm_layers]:
        west = C.square((3.5, 8.)).translate((-3.5 + p.BACK - .75, -4.))
        closed = (c.offset(.3, circular_segments=48).offset(-.3, circular_segments=48) - c.offset(.02)) ^ west
        assert closed.area() < .02, closed.area()
    # Two whole layers between the arms and the root carry only the post and the back.
    for c in cut[arm_layers:arm_layers + round(p.GAP / p.LAYER)]:
        assert abs(c.area() - 15.) < 3., c.area()
    # Rough plastic estimate for a light recipe: two walls, 0.8 mm skins, 12% inside.
    solid = 0.
    for k, c in enumerate(cut):
        core = c.offset(-2 * p.LINE)
        for j in (*range(max(k - 4, 0), k), *range(k + 1, k + 5)):
            core = core ^ (cut[j] if j < count else C())
        solid += (c.area() - .88 * core.area()) * p.LAYER
    terraces = [np.sqrt(cut[k].area() / np.pi) for k in range(count - 6, count)]
    return dict(layers=count, floating_starts=int(starts), seat_overhang_mm=round(float(reach[seat]), 2),
                largest_other_step_out_mm=round(float(others.max()), 2), thin_area_mm2=round(float(thin), 3),
                bed_ring_mm2=round(ring.area(), 2), print_height_mm=p.STEM + p.TALL,
                top_layer_radii_mm=np.round(terraces, 2).tolist(),
                solid_mass_g=round(upright.volume() * DENSITY, 2), light_recipe_mass_g=round(solid * DENSITY, 2))


def sections(body):
    """The stem as a beam, for a sideways knock on the head. Bending pulls layers apart here."""
    rows = []
    for z in (.5, 3., 5., 5.9, p.ARMS - .1, p.ARMS + .6, p.STEM - 1.):
        a = np.vstack(body.slice(z).to_polygons())
        # Integrate exactly over the polygon edges, including any hole.
        area = ix = iy = mx = 0.
        for loop in body.slice(z).to_polygons():
            q = np.asarray(loop, float)
            r = np.roll(q, -1, axis=0)
            w = q[:, 0] * r[:, 1] - r[:, 0] * q[:, 1]
            area += w.sum() / 2.
            mx += ((q[:, 0] + r[:, 0]) * w).sum() / 6.
            ix += ((q[:, 1] ** 2 + q[:, 1] * r[:, 1] + r[:, 1] ** 2) * w).sum() / 12.
            iy += ((q[:, 0] ** 2 + q[:, 0] * r[:, 0] + r[:, 0] ** 2) * w).sum() / 12.
        cx = mx / area
        iy -= area * cx ** 2
        weak = min(ix / np.abs(a[:, 1]).max(), iy / np.abs(a[:, 0] - cx).max())
        rows.append(dict(z_mm=z, area_mm2=round(area, 2), least_section_modulus_mm3=round(weak, 2)))
    return rows


# ---------------------------------------------------------------- spring
CORNERS = np.array(list(product((0, 1), repeat=3)))


def brick(h):
    """Stiffness and centre strain of a cube element (2x2x2 Gauss)."""
    g = E / (2 * (1 + NU))
    D = np.eye(6) * g
    D[:3, :3] = E * NU / ((1 + NU) * (1 - 2 * NU)) + 2 * g * np.eye(3)
    signs = 2. * CORNERS - 1.

    def strain(pt):
        d = np.array([signs[:, i] * np.prod(np.delete(1. + pt * signs, i, axis=1), axis=1) / (4 * h) for i in range(3)])
        B = np.zeros((6, 24))
        for k in range(3):
            l = (k + 1) % 3
            B[k, k::3] = d[k]
            B[k + 3, k::3], B[k + 3, l::3] = d[l], d[k]
        return B
    K = sum(strain(pt).T @ D @ strain(pt) * (h / 2.) ** 3 for pt in signs / np.sqrt(3.))
    u = (h * CORNERS * np.array([1., -NU, -NU])).ravel()
    assert np.isclose(u @ K @ u, E * h ** 3)
    return K, D @ strain(np.zeros(3))


class Spring:
    """Half the stem as small cubes, held where it enters the head."""

    def __init__(self, h):
        self.h = h
        n = np.ceil([p.BORE * 2.3 / h, p.BORE * 1.15 / h, p.STEM / h]).astype(int)
        n[0] += n[0] % 2
        origin = np.array([-n[0] / 2 * h, 0., 0.])
        cells = np.stack(np.meshgrid(*(np.arange(k) for k in n), indexing='ij'), -1).reshape(-1, 3)
        x, y, z = (origin + (cells + .5) * h).T
        cells = cells[p.solid_at(x, y, z)]
        nodes, idx = np.unique((cells[:, None] + CORNERS).reshape(-1, 3), axis=0, return_inverse=True)
        self.pos = origin + nodes * h
        self.dof = (idx.reshape(-1, 8, 1) * 3 + np.arange(3)).reshape(-1, 24)
        self.K, self.S = brick(h)
        self.size = self.pos.size
        fixed = np.zeros(self.pos.shape, bool)
        fixed[self.pos[:, 2] < 1e-9] = True
        fixed[self.pos[:, 1] < 1e-9, 1] = True      # mirror plane
        self.free = ~fixed.ravel()
        # Outer skin nodes over the pads, judged against the true smooth radius.
        used = np.bincount(idx.ravel(), minlength=len(nodes))
        r = np.hypot(*self.pos[:, :2].T)
        a = np.degrees(np.arctan2(self.pos[:, 1], self.pos[:, 0]))
        self.radius = p.outside(a, self.pos[:, 2])
        skin = (used < 8) & (r > self.radius - .75 * h) & (self.radius > p.CORE + .02)
        self.skin = np.where(skin)[0]
        # One node per angle and height. The staircase can offer two.
        key = np.round(a[self.skin] / np.degrees(h / p.BORE)) * 1000 + np.round(self.pos[self.skin, 2] / h)
        order = np.lexsort((-r[self.skin], key))
        _, first = np.unique(key[order], return_index=True)
        self.skin = self.skin[order[first]]
        self.angle = np.deg2rad(a[self.skin])
        self.weight = np.where(self.pos[self.skin, 1] < 1e-9, .5, 1.)
        self.last = None

    def press(self, bore):
        """Push into a rigid bore. The bore may slide sideways to centre itself."""
        n = np.c_[np.cos(self.angle), np.sin(self.angle)]
        at = self.skin[:, None] * 3 + np.arange(2)
        over = self.radius[self.skin] - bore
        stiff = 1500. * self.weight
        u = np.zeros(self.size + 1) if self.last is None else self.last.copy()
        free = np.r_[self.free, True]
        diag0 = np.bincount(self.dof.ravel(), np.tile(np.diag(self.K), len(self.dof)), self.size)
        active = over > 0.
        for sweep in range(40):
            k = stiff * active

            def gap(v):
                return (v[at] * n).sum(1) - v[-1] * n[:, 0]

            def spread(f):
                out = np.zeros(self.size + 1)
                np.add.at(out, at, f[:, None] * n)
                out[-1] = -(f * n[:, 0]).sum()
                return out

            def apply(v):
                out = np.zeros(self.size + 1)
                out[:-1] = np.bincount(self.dof.ravel(), (v[self.dof] @ self.K).ravel(), self.size)
                out += spread(k * gap(v))
                return np.where(free, out, 0.)
            diag = np.r_[diag0, (k * n[:, 0] ** 2).sum() + 1e-9]
            np.add.at(diag, at, k[:, None] * n ** 2)
            rhs = np.where(free, -spread(k * over), 0.)
            res = rhs - apply(u)
            goal = 1e-6 * np.linalg.norm(rhs)
            q = res / diag
            d, rho = q.copy(), res @ q
            for step in range(30000):
                if np.linalg.norm(res) < goal:
                    break
                w = apply(d)
                alpha = rho / (d @ w)
                u += alpha * d
                res -= alpha * w
                q = res / diag
                rho, old = res @ q, rho
                d = q + rho / old * d
            else:
                raise RuntimeError('no convergence')
            now = over + gap(u) > 0.
            if np.array_equal(now, active):
                break
            active = now
        else:
            raise RuntimeError('contact did not settle')
        self.last = u
        force = stiff * active * np.maximum(over + gap(u), 0.)
        # Whole pads: the half model holds half of the back pad and one full arm pad.
        back = np.abs(self.angle) < np.pi / 3
        loads = np.array([2 * force[back].sum(), force[~back].sum()])
        s = (u[self.dof] @ self.S.T)
        full = np.zeros((len(s), 3, 3))
        for k in range(3):
            l = (k + 1) % 3
            full[:, k, k] = s[:, k]
            full[:, k, l] = full[:, l, k] = s[:, k + 3]
        # How much room the squeezed arms still have before they meet the post.
        level = self.pos[:, 2]
        post = p.POST - (p.POST - p.POINT) * np.clip((level - (p.STEM - p.LEAD)) / p.LEAD, 0., 1.)
        inner = (np.hypot(*self.pos[:, :2].T) > post + .3) & (self.pos[:, 0] < p.BACK - .8) & (level > p.ARMS + .1)
        moved = self.pos + u[:-1].reshape(-1, 3)
        room = (np.hypot(*moved[:, :2].T) - post)[inner].min()
        lead = np.linalg.eigvalsh(full)[:, 2]
        mid = self.pos[self.dof[:, 0] // 3] + self.h / 2
        clear = mid[:, 2] > 2 * self.h
        return dict(bore_mm=round(2 * bore, 3), pad_N=loads.round(2).tolist(), all_pads_N=round(float(loads[0] + 2 * loads[1]), 2),
                    peak_tension_MPa=round(float(np.quantile(lead[clear], .999)), 1),
                    peak_across_layers_MPa=round(float(np.quantile(s[clear, 2], .999)), 1),
                    slot_left_mm=round(float(2 * (self.pos[:, 1] + u[1:-1:3])[(self.pos[:, 0] < -2.) & (self.pos[:, 2] > p.ARMS + .1)].min()), 2),
                    arm_to_post_mm=round(float(room), 2), contact_nodes=int(active.sum()), elements=len(self.dof))


def tube_stress(back, arm, length):
    """Bending round the tube wall from the three pushes, each as long as an arm pad.

    First as an isolated ring, which errs high, then letting the thin tube share
    the push along its length (semi-membrane shell, wave by wave, equal stiffness
    both ways). A pad's flat part is 2 x FLAT degrees wide. The real lay-up is unknown.
    """
    r, wall = (p.TUBE + p.BORE) / 2., p.TUBE - p.BORE
    round_ = np.radians(np.arange(0., 360.))[:, None]
    at, push = np.radians([0., p.ARM_PAD, -p.ARM_PAD]), np.array([back, arm, arm])
    ring = shared = 0.
    for n in range(2, 60):
        wave = r / np.pi / (n * n - 1.) * (np.cos(n * (round_ - at)) * push).sum(1) / length
        wave = wave * np.sinc(n * np.radians(p.FLAT) / np.pi)
        beta = (n ** 4 * (n * n - 1.) ** 2 * wall ** 2 / (12. * r ** 4) / 4.) ** .25
        half = beta * length / 2.
        ring = ring + wave
        shared = shared + wave * (1. - np.exp(-half) * np.cos(half))
    return [np.abs(m).max() / (wall ** 2 / 6.) for m in (ring, shared)]


def spring(h, bores=(3.45, 3.5, 3.55)):
    model = Spring(h)
    rows = []
    for bore in bores:
        row = model.press(bore)
        row['tube_MPa_ring_and_shell'] = np.round(tube_stress(*row['pad_N'], p.STEM - 2.2 - p.ARMS), 1).tolist()
        row['slide_N'] = [round(mu * row['all_pads_N'], 1) for mu in (.15, .35)]
        print(h, row, flush=True)
        rows.append(row)
    return rows


def route(body):
    """Straight in from below the tube. Nothing but the pads may touch on the way."""
    rod, most = tube(), 0.
    for back in np.arange(0., p.STEM + 1., .2):
        # The seat resting on the end face has no thickness, so it is not a clash.
        for clash in (body.translate((0., 0., -float(back))) ^ rod).decompose():
            if clash.volume() > 1e-5:
                pts = np.asarray(clash.to_mesh().vert_properties)[:, :3]
                most = max(most, float(np.hypot(pts[:, 0], pts[:, 1]).max()) - p.BORE)
    assert most < p.PAD + .002, most
    return dict(travel_mm=p.STEM, most_overlap_on_the_way_mm=round(most, 3))


def footing(upright):
    """The disposable foot touches the part in its first layer only and spares the slot."""
    foot = load(p.OUT / f'{p.NAME}-foot-print.stl')
    joint = upright ^ foot
    assert joint.volume() > .3 and joint.bounding_box()[5] < p.LAYER + 1e-4
    both = upright + foot
    assert len(both.decompose()) == 1
    # Above the peel layer the foot stands well clear of the stem.
    above = [(upright.slice(z), foot.slice(z)) for z in (.3, .5)]
    assert all((a.offset(1.2) ^ b).area() < 1e-6 for a, b in above)
    # Whatever is left after peeling sits inside the bore line.
    assert p.outside(0., p.STEM - p.LAYER) + .3 < p.BORE
    return dict(joint_mm2=round(joint.volume() / p.LAYER, 2), first_layer_mm2=round(both.slice(.1).area(), 1),
                diameter_mm=26.0)


def picture(body):
    """A plain shaded view of the finished files: outside, the arms, and a cut through the seated tube."""
    import struct
    import zlib
    size, scale = 620, 21.

    def draw(shapes, turn, centre):
        depth, image = np.full((size, size), -1e9), np.full((size, size, 3), 247.)
        light = np.array([-.35, .55, .76])
        for shape, colour in shapes:
            mesh = shape.to_mesh()
            pts = (np.asarray(mesh.vert_properties, float)[:, :3] - centre) @ turn.T
            tri = pts[np.asarray(mesh.tri_verts)]
            normal = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
            length = np.linalg.norm(normal, axis=1)
            keep = (normal[:, 2] > 0) & (length > 1e-9)
            shade = .38 + .62 * np.clip(normal[keep] @ light / length[keep] / np.linalg.norm(light), 0., 1.)
            for t, s in zip(tri[keep], shade):
                xy = np.c_[size / 2 + t[:, 0] * scale, size / 2 - t[:, 1] * scale]
                lo = np.maximum(np.floor(xy.min(0)).astype(int), 0)
                hi = np.minimum(np.ceil(xy.max(0)).astype(int) + 1, size)
                if np.any(hi <= lo):
                    continue
                gx, gy = np.meshgrid(np.arange(lo[0], hi[0]) + .5, np.arange(lo[1], hi[1]) + .5)
                (ax, ay), (bx, by), (cx, cy) = xy
                area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay)
                if abs(area) < 1e-9:
                    continue
                v = ((gx - ax) * (cy - ay) - (cx - ax) * (gy - ay)) / area
                w = ((bx - ax) * (gy - ay) - (gx - ax) * (by - ay)) / area
                z = t[0, 2] + v * (t[1, 2] - t[0, 2]) + w * (t[2, 2] - t[0, 2])
                view = depth[lo[1]:hi[1], lo[0]:hi[0]]
                hit = (v >= -1e-6) & (w >= -1e-6) & (v + w <= 1 + 1e-6) & (z > view)
                view[hit] = z[hit]
                image[lo[1]:hi[1], lo[0]:hi[0]][hit] = np.array(colour) * s
        return image

    def look(yaw, pitch):
        a, b = np.radians([yaw, pitch])
        spin = np.array([[np.cos(a), -np.sin(a), 0], [np.sin(a), np.cos(a), 0], [0, 0, 1.]])
        tilt = np.array([[1., 0, 0], [0, np.sin(b), np.cos(b)], [0, -np.cos(b), np.sin(b)]])
        return tilt @ spin
    gold, black = (232, 178, 44), (92, 96, 104)
    rod = tube(long=13.)
    half = M.cube((60., 60., 60.), True).translate((0., 30., 0.))
    views = [draw([(body, gold)], look(60., -28.), (0., 0., -1.)),
             draw([(body, gold)], look(118., 24.), (0., 0., -1.)),
             draw([(body ^ half, gold), (rod ^ half, black)], look(0., 0.), (0., 0., -1.))]
    data = np.clip(np.hstack(views), 0, 255).astype(np.uint8)
    raw = b''.join(b'\0' + row.tobytes() for row in data)

    def chunk(kind, body_):
        return struct.pack('>I', len(body_)) + kind + body_ + struct.pack('>I', zlib.crc32(kind + body_))
    png = (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', data.shape[1], data.shape[0], 8, 2, 0, 0, 0))
           + chunk(b'IDAT', zlib.compress(raw, 9)) + chunk(b'IEND', b''))
    (p.OUT / 'preview.png').write_bytes(png)


def main():
    body = load(p.OUT / f'{p.NAME}-assembly.stl')
    upright = load(p.OUT / f'{p.NAME}-print.stl')
    turned = body.transform(p.PRINT)
    assert (turned - upright).volume() + (upright - turned).volume() < 1e-2
    result = dict(revision='R142', part=p.NAME, author=p.AUTHOR, units='mm',
                  coordinates='Tube end at z = 0, bore along +Z towards the keys',
                  print_from_fitted=p.PRINT.tolist(), wand_assembly_from_fitted=p.WAND.tolist(),
                  files={k: sha256((p.OUT / f).read_bytes()).hexdigest() for k, f in
                         ((f, f) for f in (f'{p.NAME}-assembly.stl', f'{p.NAME}-print.stl', f'{p.NAME}-foot-print.stl'))},
                  tube=dict(outside=2 * p.TUBE, inside=2 * p.BORE, bore_measured=False),
                  fit=fit(body), route=route(body), print=layers(upright), foot=footing(upright),
                  stem_sections=sections(body), physical_fit_verified=False)
    print(json.dumps(result, indent=1), flush=True)
    return result, body


def attempt(text):
    """Try dimensions without exporting: BACK=1.5,PAD=.12 changes only this run."""
    kept = {}
    for item in text.split(','):
        name, value = item.split('=')
        kept[name] = getattr(p, name)
        setattr(p, name, float(value))
    print('\n' + text, 'back modulus', [r['least_section_modulus_mm3'] for r in sections(p.plug()) if r['z_mm'] < p.ARMS][-1], flush=True)
    spring(.21, (3.45, 3.5, 3.55))
    for name, value in kept.items():
        setattr(p, name, value)


if __name__ == '__main__':
    if '--try' in sys.argv:
        for option in sys.argv[sys.argv.index('--try') + 1:]:
            attempt(option)
    else:
        report, part = main()
        picture(part)
        if '--spring' in sys.argv:
            # Two element sizes show how far the estimate can be trusted.
            report['spring_estimate'] = dict(modulus_MPa=E, poisson=NU, rigid_bore=True, friction_range=[.15, .35],
                                             runs={str(h): spring(h) for h in (.21, .14)})
            (p.OUT / 'geometry142.json').write_text(json.dumps(report, indent=1) + '\n')
