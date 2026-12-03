"""Measure R92 against the assembled, dressed paddle and PCB service paths."""
from functools import lru_cache
from itertools import product
import json
import sys

import numpy as np

import design92 as d
import guide92 as g
import motion87
import motion91
from routes82 import operating_poses

xform = g.prior.guide87.matrix


def volume(a, b):
    return max(0.0, float((a ^ b).volume()))


def spring(index, fixed, catch):
    """Check delivered cutouts, positive axial capture and the curved snap-in path."""
    eye = d.EYES[index]
    post = d.post(index)
    beam = d.arm(index)
    anchor = d.anchor(index)
    socket = fixed - beam + anchor
    points = np.linspace(0, 6.0, 121)
    initial = []
    deflected = []
    tested = 0.0
    full = d.flex(index, d.LATCH_TRAVEL)
    assert volume(full - anchor, socket) < 1e-6
    for rise in points:
        p = post.translate((0, 0, float(rise)))
        initial.append(volume(p, beam))
        deflected.append(volume(p, full))
        tested = max(tested, volume(p, socket), volume(p, catch))
    shoulder = volume(post.translate((0, 0, -0.10)), socket)
    capture = volume(post.translate((0, 0, 0.42)), beam)
    assert (
        tested < 0.00001
        and max(deflected) < 0.00001
        and shoulder > 0.1
        and capture > 0.09
    ), (tested, max(deflected), shoulder, capture)
    # Independent root proof before combining the anchor and the elastic arm.
    old, _ = d.base.carrier()
    stock = old - d.base.union(d.pocket(i) for i in range(2))
    joint = volume(anchor, stock)
    assert joint > 0.6, (index, joint)
    width = 1.12
    return dict(
        spring_into_fixed_stock_mm3=round(joint, 4),
        rooted_beam_overlap_mm3=round(volume(anchor, beam), 4),
        seated_static_overlap_mm3=round(volume(post, fixed), 6),
        blocked_down_010_mm3=round(shoulder, 4),
        blocked_up_042_mm3=round(capture, 4),
        maximum_rigid_insertion_overlap_mm3=round(tested, 6),
        maximum_unyielded_finger_overlap_mm3=round(max(initial), 4),
        maximum_released_finger_overlap_mm3=round(max(deflected), 6),
        deflection_checked_mm=d.LATCH_TRAVEL,
        free_beam_length_mm=-d.ROOT,
        web_width_mm=width,
        elastic_cantilever_strain_estimate_percent=round(
            150 * width * d.LATCH_TRAVEL / d.ROOT**2, 2
        ),
        physical_snap_force_measured=False,
    )


def workspace(meshes, steps, stationary, catch):
    # Check the wires with their viewer-interpolated shape, not either end STL
    # held rigid through the motion. Reuse identical frames of the reverse path.
    attrs = json.loads((d.OUT / "assembly-guide.json").read_text())["modules"][
        "pin_hinge"
    ]["actors"]
    wires = {a: motion91.morpher(d.OUT, attrs[a]) for a in ("op1_wire", "op1_lead")}

    @lru_cache(maxsize=128)
    def bent(weight):
        return d.b.to_world(d.base.bend_catch(catch, weight * d.base.CATCH_MOTION))

    cached = {}
    out = {}
    for step, frames in steps.items():
        if step not in (
            "Thread the white plug up from below",
            "Turn the plug upright above the holder",
            "Push the board onto the plug",
            g.prior.DOWN,
            "Press the lead into its channel",
            "Free the lead from its channel",
            g.prior.UP,
            "Pull the board off the plug",
            "Tip the plug so its lead hangs down",
            "Lower the plug back through the opening",
            "Fit the mouse switch",
            "Lift out the mouse switch",
        ):
            continue
        limits = {}
        for frame in frames:
            weights = frame.get("morphs", {})
            for a in (
                *g.prior.ACTORS,
                "plug",
                "op1_wire",
                "op1_lead",
                "switch",
                "terminals",
            ):
                if a not in frame:
                    continue
                dw = weights.get(a, 0.0) if a in wires else 0.0
                cw = weights.get("carrier", 0.0)
                key = a, tuple(frame[a]), dw, cw
                if key not in cached:
                    shape = (wires[a](dw) if a in wires else meshes[a]).transform(
                        xform(frame[a])[:3]
                    )
                    cached[key] = volume(shape, stationary) + volume(shape, bent(cw))
                limits[a] = max(limits.get(a, 0.0), cached[key])
        out[step] = dict(
            poses=len(frames),
            maximum_overlap_by_actor_mm3={k: round(v, 6) for k, v in limits.items()},
        )
        print(step, out[step], flush=True)
    for step, item in out.items():
        for name, q in item["maximum_overlap_by_actor_mm3"].items():
            assert q < (0.03 if name == "op1_silk" else 0.001), (step, name, q)
    return out


class Pose:
    """Compose the same translate/rotate calls used by the delivered hinge."""

    def __init__(self, mat=None):
        self.mat = np.eye(4) if mat is None else mat

    def translate(self, xyz):
        return Pose(g.prior.translate(xyz) @ self.mat)

    def rotate(self, angles):
        from trimesh.transformations import euler_matrix

        return Pose(euler_matrix(*np.radians(angles)) @ self.mat)


def first_height(triangles, radius):
    """Lowest point of any triangle within the upright circular probe.

    Extrema lie at an enclosed vertex, an edge/circle intersection or the
    downhill point of the circle on the triangle plane. Vertical faces are
    covered by their edges, including edges projected to a single point.
    """
    if not len(triangles):
        return 99.0
    xy = triangles[:, :, :2]
    z = triangles[:, :, 2]
    vertex_distance = np.sum(xy**2, axis=2)
    lowest = np.min(z, where=vertex_distance <= radius**2, initial=99.0)
    delta = np.roll(xy, -1, axis=1) - xy
    dz = np.roll(z, -1, axis=1) - z
    aa = np.sum(delta**2, axis=2)
    bb = np.sum(xy * delta, axis=2)
    discr = bb**2 - aa * (vertex_distance - radius**2)
    real = (aa > 1e-19) & (discr >= 0)
    root = np.sqrt(np.maximum(discr, 0))
    for numerator in (-bb + root, -bb - root):
        t = numerator / np.maximum(aa, 1.0e-19)
        lowest = min(
            lowest, np.min(z + t * dz, where=real & (t >= 0) & (t <= 1), initial=99.0)
        )
    normal = np.cross(
        triangles[:, 1] - triangles[:, 0], triangles[:, 2] - triangles[:, 0]
    )
    good = abs(normal[:, 2]) > 1e-12
    if good.any():
        good_xy = xy[good]
        slope = -normal[good, :2] / normal[good, 2, None]
        down = (
            -radius * slope / np.maximum(np.linalg.norm(slope, axis=1)[:, None], 1e-15)
        )
        diff = down[:, None, :] - good_xy
        edge = delta[good]
        sense = edge[:, :, 0] * diff[:, :, 1] - edge[:, :, 1] * diff[:, :, 0]
        inside = (sense.min(axis=1) >= -1e-10) | (sense.max(axis=1) <= 1e-10)
        down_z = z[good, 0] + np.sum(slope * diff[:, 0], axis=1)
        lowest = min(lowest, np.min(down_z, where=inside, initial=99.0))
    return float(lowest)


def cradle_poses(fitted):
    b = d.b
    stop = motion87.first_contact(
        lambda a: volume(
            motion87.hinge.rotate(fitted["cap"], a),
            fitted["switch"].translate((0, 0, -0.2)),
        )
        > 0.001,
        4.0,
    )
    pivot = np.array([0.0, b.STATION[1], b.FREE_TOP - 0.8])
    extreme = []
    initial = Pose()
    for roll, dx in ((0, 0), (0, -0.16), (0, 0.16), (0.45, -0.08), (-0.45, 0.08)):
        for a in np.linspace(-0.5, stop, 21):
            sh = (
                motion87.hinge.rotate(initial, a)
                .translate(-pivot)
                .rotate((0, roll, 0))
                .translate(pivot + [dx, 0, 0])
            )
            extreme.append(("click and return", a, sh))
    for label, a, sh in operating_poses(initial, stop, [0.0]):
        extreme.append(("corner variation", a, sh))
    for a, dx in product(np.linspace(0, 40, 81), (-0.16, 0, 0.16)):
        extreme.append(
            ("opening", a, motion87.hinge.rotate(initial, -a).translate((dx, 0, 0)))
        )
    return extreme


def headroom(fitted):
    b = d.b
    # Keep the independent triangle surfaces of all parts of the dressed cradle.
    # A circular cylinder enclosing each post is conservative at both its lead and seam.
    triangles = []
    for name in motion87.MOVING:
        mesh = fitted[name].to_mesh()
        triangles.append(mesh.vert_properties[:, :3][mesh.tri_verts])
    triangles = np.concatenate(triangles).astype(float)
    centres = [np.asarray(b.board_point(*eye)) for eye in d.EYES]
    result = {}
    for label, a, transform in cradle_poses(fitted):
        row = result.setdefault(
            label,
            dict(
                poses=0,
                minimum_post_gaps_mm=[99.0, 99.0],
                first_obstacle_height_mm=[99.0, 99.0],
            ),
        )
        row["poses"] += 1
        # Broad phase uses all three vertices and includes all triangles that could
        # intersect the inflated cylinder. It never rejects a triangle by its centroid.
        moved = triangles @ transform.mat[:3, :3].T + transform.mat[:3, 3]
        lower, upper = moved.min(axis=1), moved.max(axis=1)
        for i, centre in enumerate(centres):
            r = d.R + 2.0
            mask = (
                np.all(lower[:, :2] <= centre + r, axis=1)
                & np.all(upper[:, :2] >= centre - r, axis=1)
                & (upper[:, 2] >= d.BUTTON_Z - 2.0)
            )
            selected = moved[mask] - np.r_[centre, d.SEAT]
            first = first_height(selected, d.R)
            low, high = 0.0, 2.0
            for _ in range(12):
                gap = (low + high) / 2
                if first_height(selected, d.R + gap) >= d.HEIGHTS[i] + gap:
                    low = gap
                else:
                    high = gap
            # Increasing radius and height together also encloses a sphere
            # offset of the post. Round down to keep the reported lower bound.
            row["minimum_post_gaps_mm"][i] = min(
                row["minimum_post_gaps_mm"][i], float(np.floor(low * 1000) / 1000)
            )
            row["first_obstacle_height_mm"][i] = min(
                row["first_obstacle_height_mm"][i], round(first, 4)
            )
    print("Clearances", result, flush=True)
    assert (
        min(min(row["minimum_post_gaps_mm"]) for row in result.values()) > 0.33
    ), result
    return result


def old_ridge():
    # Measure the delivered closed R91 mesh, not its ideal peg primitive. Select
    # the connected face surrounding each hole centre at every height occupied
    # by its sidewall, including the first 0.005 mm above the seating plane.
    mesh = d.base.former.old.frame(d.b.load(d.base.TARGET))
    results = []
    for eye in d.EYES:
        heights = list(np.arange(0.005, 0.5951, 0.01))
        envelope = []
        for h in heights:
            window = d.mf.CrossSection.circle(3.4, 160).translate(eye)
            rings = (mesh.slice(d.SEAT + h) ^ window).decompose()
            seed = d.mf.CrossSection.circle(0.3, 32).translate(eye)
            own = [part for part in rings if (part ^ seed).area() > 0.25]
            assert len(own) == 1
            pts = np.vstack(own[0].to_polygons()) - eye
            envelope.append(float(np.linalg.norm(pts, axis=1).max()))
        results.append(
            dict(
                eye_uv_mm=eye,
                height_range_mm=[heights[0], heights[-1]],
                section_count=len(heights),
                maximum_radius_on_connected_post_mm=round(max(envelope), 5),
            )
        )
    return dict(carrier_sha256=g.prior.digest(d.base.TARGET), mesh=results)


def main():
    fixed, catch = d.carrier()
    meshes, steps = motion87.populated_module(d.OUT)
    rest = steps["Press the lower half of the pad"][0]
    fit = {k: s.transform(xform(rest[k])[:3]) for k, s in meshes.items() if k in rest}
    posts = d.base.union(fit[name] for name in g.ACTORS)
    clearance = headroom(fit)
    retention = [spring(i, fixed, catch) for i in range(2)]
    reference = g.prior.OUT / "motion91.json"
    baseline = json.loads(reference.read_text())
    assert baseline["carrier_sha256"] == g.prior.digest(g.prior.d.TARGET)
    # PCB seats, switch height and pivot/dressed paddle are unchanged. The
    # original rigid collision suite is hash-bound. All additional stock is
    # confined to the two posts and low snap anchors, checked in this revision.
    click = dict(
        inherited_report_sha256=g.prior.digest(reference),
        inherited_click=baseline["click"],
        new_post_clearance=clearance,
    )
    service = workspace(meshes, steps, d.b.to_world(fixed) + posts + fit["rod"], catch)
    out = dict(
        physical_fit_verified=False,
        carrier_sha256=g.prior.digest(d.MODELS / "key-carrier.stl"),
        guide_sha256=g.prior.digest(d.OUT / "assembly-guide.json"),
        posts_nominal_diameter_mm=2 * d.R,
        post_heights_mm=d.HEIGHTS,
        provisional_hole_reference_mm=d.base.EXAMPLE_BORE,
        unmeasured_eye_pitch_mm=round(d.EYES[1][1] - d.EYES[0][1], 4),
        clearances=clearance,
        r91_ridge_comparison=old_ridge(),
        untested_variables=[
            "actual second hole and spacing",
            "PETG snap force",
            "assembled float, wear and printed residue",
        ],
        retention=retention,
        click=click,
        service=service,
    )
    (d.OUT / "motion92.json").write_text(json.dumps(out, indent=2) + "\n")


def added_stock_clearance(fixed, fitted):
    """Conservative gaps from the dressed paddle to the permanent added carrier stock."""
    old, _ = d.base.carrier()
    added = d.b.to_world(fixed - old)
    pieces = [p for p in added.decompose() if p.volume() > 1e-6]
    boxes = [np.array(p.bounding_box()).reshape(2, 3) for p in pieces]
    faces = []
    for name in (*motion87.MOVING, "pin_clip"):
        mesh = fitted[name].to_mesh()
        faces.append(mesh.vert_properties[:, :3][mesh.tri_verts])
    faces = np.concatenate(faces).astype(float)
    groups = {}
    for label, _, transform in cradle_poses(fitted):
        moved = faces @ transform.mat[:3, :3].T + transform.mat[:3, 3]
        lo, hi = moved.min(axis=1), moved.max(axis=1)
        lower_bound = 9.0
        for a, b in boxes:
            distance = np.maximum(0, np.maximum(a - hi, lo - b))
            lower_bound = min(
                lower_bound, float(np.sqrt(np.min(np.sum(distance**2, axis=1))))
            )
        groups[label] = min(lower_bound, groups.get(label, 9.0))
    print(
        "Added carrier stock to moving cradle, conservative box gaps",
        groups,
        flush=True,
    )
    assert all(v > 0.33 for v in groups.values()), groups
    return dict(
        positive_added_volume_mm3=round(sum(p.volume() for p in pieces), 3),
        minimum_conservative_gaps_mm={
            k: float(np.floor(v * 1000) / 1000) for k, v in groups.items()
        },
    )


def check_post_release():
    """Check a blunt probe can actually reach the spring with the carbon rod installed."""
    fixed, catch = d.carrier()
    mesh, steps = motion87.populated_module(d.OUT)
    frame = steps["Press the lower half of the pad"][0]
    fitted = {
        name: part.transform(xform(frame[name])[:3])
        for name, part in mesh.items()
        if name in frame
    }
    rod = d.base.former.old.frame(mesh["rod"].transform(xform(frame["rod"])[:3]))
    guide = json.loads((d.OUT / "assembly-guide.json").read_text())["modules"]["key"]
    assembled = guide["steps"][-1]["samples"][-1]
    other = []
    for name, actor in guide["actors"].items():
        if name == "battery" or name.startswith(("socket_", "switch_")):
            relative = np.linalg.inv(xform(assembled["carrier"])) @ xform(
                assembled[name]
            )
            other.append(
                d.base.former.old.frame(
                    d.b.load(d.OUT / actor["file"]).transform(relative[:3])
                )
            )
    surroundings = d.base.union([rod, *other])
    results = {}
    for i, (slope, t) in enumerate(((0.8, 2.15), (0.0, 2.30))):
        eye = np.asarray(d.EYES[i])
        # The approach comes from the underside on the -u side. A vertically
        # sheared column encloses a round probe of diameter 0.90/sqrt(1+slope²).
        top = d.CLIP_Z + 0.49
        xy = eye + t * d.T - 1.28 * d.N
        probe = (
            d.cylinder(-25, top, 0.45)
            .transform([[1, 0, slope, -top * slope], [0, 1, 0, 0], [0, 0, 1, 0]])
            .translate((*xy, 0))
        )
        pushed = probe.translate((*(-d.LATCH_TRAVEL * d.N), 0))
        swept = d.mf.Manifold.batch_hull([probe, pushed])
        beam = d.arm(i)
        rigid = fixed - beam + d.anchor(i) + catch + surroundings + d.post(i)
        rigid_overlap = volume(rigid, swept)
        contact_before = volume(probe, beam)
        attempted_push = volume(pushed, beam)
        released = volume(pushed, d.flex(i, d.LATCH_TRAVEL))
        assert (
            rigid_overlap < 1e-5
            and contact_before < 1e-4
            and attempted_push > 0.04
            and released < 1e-4
        ), (i, rigid_overlap, contact_before, attempted_push, released)
        results[d.NAMES[i]] = dict(
            round_probe_diameter_mm=round(0.90 / np.sqrt(1 + slope**2), 3),
            angle_from_below_deg=round(float(np.degrees(np.arctan(slope))), 1),
            tip_uvz_mm=[*np.round(xy, 4), top],
            release_travel_mm=d.LATCH_TRAVEL,
            maximum_rigid_swept_overlap_mm3=round(rigid_overlap, 6),
            interference_without_finger_deflection_mm3=round(attempted_push, 6),
            overlap_with_released_finger_mm3=round(released, 6),
        )
    report = dict(
        physical_access_verified=False,
        carrier_sha256=g.prior.digest(d.MODELS / "key-carrier.stl"),
        guide_sha256=g.prior.digest(d.OUT / "assembly-guide.json"),
        present=["rod", "battery", "four keypad switches and sockets", "both locators"],
        removed=["OP1 board", "mouse switch", "loose OP1 lead"],
        probes=results,
        new_fixed_stock_to_cradle=added_stock_clearance(fixed, fitted),
    )
    (d.OUT / "post-release92.json").write_text(json.dumps(report, indent=2) + "\n")
    print(results, flush=True)


if __name__ == "__main__":
    if sys.argv[1:] == ["--post-service"]:
        check_post_release()
    else:
        main()
