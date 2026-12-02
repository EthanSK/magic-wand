"""Check shallow OP1 locating bosses and all three comparator pegs in deposited roads."""
import json
from itertools import product
from zipfile import ZipFile

import manifold3d as mf
import numpy as np

import gauge91 as gauge
from build53 import board_matrix
from design66 import _convex
from openings53 import check_routes, paths
from plate91 import OUT
from routes82 import populated_module, relative_poses, relative_sweep
from support51 import GRID, footprint


def covered(probes, roads):
    from shapely import STRtree, points as planar_points

    centres = roads[:, :3].copy()
    centres[:, 2] -= roads[:, 4] / 2
    radius = roads[:, 3] / 2
    half_layer = roads[:, 4] / 2
    tree = STRtree(planar_points(centres[:, :2]))
    query, samples = tree.query(
        planar_points(probes[:, :2]), predicate="dwithin", distance=float(max(radius))
    )
    delta = probes[query] - centres[samples]
    eligible = (np.square(delta[:, :2]).sum(axis=1) <= radius[samples] ** 2) & (
        abs(delta[:, 2]) <= half_layer[samples]
    )
    found = np.zeros(len(probes), dtype=bool)
    found[query[eligible]] = True
    return found


def print_sections(archive, machine, eyes, seat, nominal):
    """Intersect fine-sampled laid bead cylinders with PCB-parallel planes."""
    from shapely import MultiPoint

    assert np.allclose(machine[:3, 2], [0.0, 1.0, 0.0])
    with ZipFile(archive) as src:
        settings = json.loads(src.read("Metadata/project_settings.config"))
        lines = src.read("Metadata/plate_1.gcode").decode().splitlines()
    starts = {
        round(float(line.split(":")[1]) * 5): i
        for i, line in enumerate(lines)
        if line.startswith("; Z_HEIGHT:")
    }
    sample = 0.025
    angles = np.arange(180) * np.pi / 180
    axes = np.column_stack((np.cos(angles), np.sin(angles)))
    baseline = json.loads((gauge.original.OUT / "plate-review.json").read_text())
    bands = [
        row["diameter_range_mm"] for row in baseline["numbered_stations"][-1]["boss_layers"][:2]
    ]
    flat_range = [min(row[0] for row in bands), max(row[1] for row in bands)]
    results = []
    for eye in eyes:
        lower = np.r_[np.asarray(eye) - 3.2, seat - 0.15]
        upper = np.r_[np.asarray(eye) + 3.2, seat + 1]
        corners = (
            np.asarray(list(product(*zip(lower, upper)))) @ machine[:3, :3].T + machine[:3, 3]
        )
        first = int(corners[:, 2].min() * 5) - 2
        last = int(corners[:, 2].max() * 5) + 3
        points, _, _ = paths.extrusion_points(
            "\n".join(lines[starts[first] : starts[last]]), sample
        )
        points[:, :2] += np.fromstring(settings["extruder_offset"][0], sep="x")
        centre = points[:, :3].astype(float)
        centre[:, 2] -= points[:, 4] / 2
        local = (centre - machine[:3, 3]) @ machine[:3, :3]
        in_range = np.all((local >= lower) & (local <= upper), axis=1)
        centre, local = centre[in_range], local[in_range]
        width, height = points[in_range, 3:5].T / 2
        part = np.linalg.norm(local[:, :2] - eye, axis=1) < nominal / 2 + 0.6
        rows = []
        for level in np.arange(0.05, 0.626, 0.025):
            plane = seat + level
            on = part & (abs(local[:, 2] - plane) < width)
            if not on.any():
                continue
            dx = np.sqrt(np.maximum(0, width[on] ** 2 - (local[on, 2] - plane) ** 2))
            edge = []
            for ix, iz in product((-1, 1), repeat=2):
                p = centre[on].copy()
                p[:, 0] += ix * dx
                p[:, 1] = plane + machine[1, 3]
                p[:, 2] += iz * height[on]
                edge.extend(((p - machine[:3, 3]) @ machine[:3, :3])[:, :2] - eye)
            hull = np.array(MultiPoint(edge).convex_hull.exterior.coords)
            diameter_direction = np.ptp(hull @ axes.T, axis=0)
            radial = np.linalg.norm(hull, axis=1)
            extreme = hull[np.argmax(radial)]
            max_radius = max(radial)
            row = dict(
                height_from_seat_mm=round(float(level), 3),
                directional_diameter_range_mm=np.round(
                    [min(diameter_direction), max(diameter_direction)], 3
                ).tolist(),
                maximum_direction_width_angle_deg=int(np.argmax(diameter_direction)),
                extreme_uv_mm=np.round(extreme, 4).tolist(),
                extreme_machine_xz_mm=np.round(
                    (machine[:3, :3] @ [*extreme, 0])[[0, 2]], 4
                ).tolist(),
                board_v_displacement_range_mm=np.round(
                    [hull[:, 1].min(), hull[:, 1].max()], 4
                ).tolist(),
                minimum_centred_round_eye_diameter_mm=round(float(2 * max_radius), 3),
            )
            if level < 0.40:
                row["extra_centred_eye_diameter_vs_flat_r88_mm"] = round(
                    float(2 * max_radius - flat_range[1]), 3
                )
            rows.append(row)
        assert len(rows) > 16, (eye, rows)
        bearing = [row for row in rows if row["height_from_seat_mm"] <= 0.35]
        widest = max(row["minimum_centred_round_eye_diameter_mm"] for row in bearing)
        results.append(
            dict(
                centre_uv_mm=eye,
                reference_flat_r88_bearing_mm=flat_range,
                nominal_diameter_mm=nominal,
                sampled_bearing_max_centred_eye_mm=widest,
                extra_centred_eye_vs_r88_upper_mm=round(widest - flat_range[1], 3),
                sample_interval_mm=sample,
                sections=rows,
            )
        )
    return results


def boss_sections(points, pose, eyes, seat, diameter):
    local_board = np.eye(4)
    local_board[:3] = board_matrix()
    machine = pose @ local_board
    grid = 0.06
    line = np.arange(-2.67, 2.68, grid)
    u, v = np.meshgrid(line, line)
    uv = np.column_stack([u.ravel(), v.ravel()])
    radii = np.linalg.norm(uv, axis=1)
    levels = np.array([-0.16, -0.05, 0.03, 0.17, 0.33, 0.50, 0.67, 0.76])
    output = []
    for eye in eyes:
        anchor = np.r_[eye, seat] @ machine[:3, :3].T + machine[:3, 3]
        nearby = points[np.max(abs(points[:, :3] - anchor), axis=1) < 4.1]
        assert len(nearby) > 100
        rows, masks = [], []
        for level in levels:
            local = np.column_stack((uv + eye, np.full(len(uv), seat + level)))
            probe = local @ machine[:3, :3].T + machine[:3, 3]
            on = covered(probe, nearby)
            xy = uv[on]
            width = np.ptp(xy, axis=0) + grid if len(xy) else np.zeros(2)
            masks.append(on)
            rows.append(
                dict(
                    height_from_seat_mm=float(level),
                    width_uv_mm=np.round(width, 3).tolist(),
                    material_in_boss_disk_mm2=round(
                        float(np.count_nonzero(on & (radii < diameter / 2))) * grid**2, 3
                    ),
                )
            )
        # Trace the real peg into plastic below its seat. Tape or nominal CAD
        # contact would not rescue a disconnected or under-extruded peg.
        root = np.logical_and.reduce(masks[:5]) & (radii < diameter / 2)
        root_area = float(np.count_nonzero(root)) * grid**2
        assert root_area > 0.70 * np.pi * (diameter / 2) ** 2, (eye, rows, root_area)
        bands = rows[3:5]
        assert all(
            4.30 < min(row["width_uv_mm"]) and max(row["width_uv_mm"]) < 4.98 for row in bands
        ), (eye, rows)
        assert min(rows[5]["width_uv_mm"]) > 3.8 and not masks[7].any(), (eye, rows)
        output.append(
            dict(
                centre_uv_mm=eye,
                sections=rows,
                common_deposited_root_mm2=round(root_area, 3),
                sample_grid_mm=grid,
            )
        )
    return output


def translation_sweep(mesh, poses, convex_parts):
    """Sweep each straight segment of the assembly path without filling its bends."""
    transforms = np.asarray(poses)
    assert np.allclose(transforms[:, :, :3], transforms[0, :, :3])
    position = transforms[:, :, 3]
    retain = [0]
    directions = np.diff(position, axis=0)
    lengths = np.linalg.norm(directions, axis=1)
    assert np.all(lengths > 0), lengths
    directions = directions / lengths[:, None]
    for i in range(1, len(directions)):
        if not np.allclose(directions[i], directions[i - 1], atol=2e-6):
            retain.append(i)
    retain.append(len(position) - 1)
    parts = (
        _convex(mesh.transform(transforms[0]))
        if convex_parts
        else mesh.transform(transforms[0]).decompose()
    )
    return [
        mf.Manifold.batch_hull(
            [
                part.translate(position[a] - position[0]),
                part.translate(position[b] - position[0]),
            ]
        )
        for part in parts
        for a, b in zip(retain, retain[1:])
    ]


def catch_sections(points, pose):
    """Measure the catch's backed beam, and check its complete swing into the relief."""
    import design91 as design

    local_board = np.eye(4)
    local_board[:3] = board_matrix()
    machine = pose @ local_board
    local = (points[:, :3] - machine[:3, 3]) @ machine[:3, :3]
    nearby = points[
        (abs(local[:, 0] - design.CATCH_U) < 2.7)
        & (local[:, 1] > design.CATCH_HEAD - 2)
        & (local[:, 1] < design.CATCH_ROOT + 2.7)
        & (local[:, 2] > 7.3)
        & (local[:, 2] < 13.1)
    ]
    assert len(nearby) > 200
    pitch = 0.065
    base_u = design.CATCH_U - design.CATCH_WEB / 2
    tip_u = base_u + design.CATCH_WEB
    xs = np.arange(base_u + pitch / 2, tip_u, pitch)
    zs = np.arange(design.CATCH_BOTTOM + pitch / 2, design.CATCH_TOP, pitch)
    u, z = np.meshgrid(xs, zs)
    rows = []
    for y in np.arange(design.CATCH_HEAD + 1.9, design.CATCH_ROOT + 0.7, 0.25):
        points_on_beam = np.column_stack((u.ravel(), np.full(u.size, y), z.ravel()))
        cloud = points_on_beam @ machine[:3, :3].T + machine[:3, 3]
        area = float(covered(cloud, nearby).sum()) * pitch**2
        rows.append([round(float(y), 3), round(area, 3)])
    assert min(row[1] for row in rows) > 1.65, rows
    # Validate the freed outside flank independently of the bought board.
    # Discard its narrow seam allowance where the unbent part already prints.
    # The outer 55% of the motion must stay clear for the full spring length.
    clear = []
    for y in np.arange(design.CATCH_HEAD - 0.38, design.CATCH_ROOT - 2.55, 0.20):
        fraction = np.clip(
            (design.CATCH_ROOT - y) / (design.CATCH_ROOT - design.CATCH_HEAD), 0, 1
        )
        offset = design.CATCH_MOTION * fraction * fraction * (3 - fraction) / 2
        if offset < 0.23:
            continue
        stations = np.column_stack(
            (
                np.repeat([base_u - offset, base_u - 0.65 * offset], zs.size),
                np.full(zs.size * 2, y),
                np.tile(zs, 2),
            )
        )
        cloud = stations @ machine[:3, :3].T + machine[:3, 3]
        hits = int(covered(cloud, nearby).sum())
        clear.append([round(float(y), 3), round(float(offset), 3), hits])
    assert clear and not any(row[2] for row in clear), clear
    return dict(
        beam_section_by_station_mm2=rows,
        minimum_beam_section_mm2=min(row[1] for row in rows),
        outer_swing_clearance_samples=clear,
        intended_tip_travel_mm=design.CATCH_MOTION,
        physical_force_and_fatigue_verified=False,
    )


def audit_bosses(archive, points, labels, pose):
    import design91 as design

    mesh, steps = populated_module(OUT)
    move_board = ["Seat the board on both bumps", "Lift the board off both bumps"]
    routes = {}
    for actor in ("sockets", "op1_barrels", "op1_tails", "housing", "plug", "op1_wire"):
        poses = relative_poses(steps, move_board, actor, "carrier")
        assert float(np.ptp(np.asarray(poses)[:, 2, 3])) >= 10
        routes[actor + "_full_board_lowering_and_lift"] = translation_sweep(
            mesh[actor], poses, actor == "op1_wire"
        )
    routes["white_plug_entire_route_from_below"] = relative_sweep(
        mesh,
        steps,
        [
            "Thread the white plug up from below",
            "Turn the plug upright above the holder",
            "Tip the plug so its lead hangs down",
            "Lower the plug back through the opening",
        ],
        "plug",
        "carrier",
    )
    for actor in ("switch", "terminals"):
        routes[actor + "_installation_and_removal"] = relative_sweep(
            mesh, steps, ["Fit the mouse switch", "Lift out the mouse switch"], actor, "carrier"
        )
    report = check_routes(routes, pose, points, labels)
    assert all(
        row["nearby_samples"] > 0 and not row["obstructed_poses"] for row in report.values()
    ), report
    local_board = np.eye(4)
    local_board[:3] = board_matrix()
    eyes = [list(eye) for eye in design.EYES]
    sections = boss_sections(points, pose, eyes, design.SEAT, gauge.WINNER)
    shape = print_sections(archive, pose @ local_board, eyes, design.SEAT, gauge.WINNER)
    for row in shape:
        expected = row["reference_flat_r88_bearing_mm"][1]
        assert row["sampled_bearing_max_centred_eye_mm"] <= expected + 0.04, row
    # This is clearance to the R90 specimen reconstruction, with the modelled
    # board centred on both pegs. The real header position remains unmeasured.
    upper = shape[1]
    front_lip = 2.275
    max_forward = max(row["board_v_displacement_range_mm"][1] for row in upper["sections"])
    clearance = round(front_lip - max_forward, 4)
    upper["minimum_modelled_header_front_lip_clearance_mm"] = clearance
    assert clearance > 0, upper
    return (
        dict(
            bosses=[{**a, "round_eye_comparison": b} for a, b in zip(sections, shape)],
            catch=catch_sections(points, pose),
        ),
        report,
    )


def comparator_cloud(archive, transform):
    with ZipFile(archive) as src:
        code = src.read("Metadata/plate_1.gcode").decode()
        profile = json.loads(src.read("Metadata/project_settings.config"))
    # Read all owners and bead types through the comparator's full height.
    start = code.split("; CHANGE_LAYER", 12)
    points, _, _ = paths.extrusion_points("; CHANGE_LAYER".join(start[:12]), 0.04)
    points[:, :2] += np.fromstring(profile["extruder_offset"][0], sep="x")
    assert np.allclose(transform[:3, :3], np.eye(3)) and transform[2, 3] == 0
    points[:, :3] -= transform[:3, 3]
    bound = (
        (points[:, 0] > -11) & (points[:, 0] < 47) & (points[:, 1] > -12) & (points[:, 1] < 19)
    )
    return points[bound]


def audit_comparator(archive, transform):
    points = comparator_cloud(archive, transform)
    layers = np.rint(points[:, 7] * 5).astype(int)
    axes = np.column_stack(
        (np.cos(np.arange(180) * np.pi / 180), np.sin(np.arange(180) * np.pi / 180))
    )
    origin = np.array([-3.8, -3.8])
    output = []
    for x, diameter, notches in zip(gauge.STATIONS, gauge.DIAMETERS, gauge.NOTCH_COUNTS):
        local = points.copy()
        local[:, 0] -= x
        xy, radius = local[:, :2], local[:, 3] / 2
        near_peg = np.max(abs(xy), axis=1) < 3.2
        previous = footprint(local[near_peg & (layers == 8)], origin, (78, 78))
        rows = []
        for layer in (9, 10, 11):
            pick = near_peg & (layers == layer)
            assert pick.sum() > 50, (notches, layer)
            projection = xy[pick] @ axes.T
            lower = (projection - radius[pick, None]).min(axis=0)
            upper = (projection + radius[pick, None]).max(axis=0)
            widths = upper - lower
            target = diameter - (gauge.original.CHAMFER if layer == 11 else 0)
            assert max(abs(widths - target)) < 0.13, (
                notches,
                layer,
                widths.min(),
                widths.max(),
            )
            mask = footprint(local[pick], origin, (78, 78))
            backing = np.count_nonzero(mask & previous) / np.count_nonzero(mask)
            assert backing > 0.92, (notches, layer, backing)
            assert np.max(abs((upper + lower) / 2)) < 0.10, (notches, layer)
            rows.append(
                dict(
                    layer=layer,
                    diameter_range_mm=[
                        round(float(widths.min()), 3),
                        round(float(widths.max()), 3),
                    ],
                    deposited_area_mm2=round(float(mask.sum()) * GRID**2, 3),
                    backed_fraction=round(backing, 4),
                )
            )
            previous = mask
        barrel = []
        for y in gauge.original.SOCKET_Y:
            clearance = np.linalg.norm(xy - [gauge.original.SOCKET_X, y], axis=1) - (
                radius + 0.02 + 1.2
            )
            barrel.append(round(float(clearance.min()), 4))
        assert min(barrel) > 0.015, (notches, barrel)
        for index in range(notches):
            nx = 2.3 * (index - (notches - 1) / 2)
            for y, intact in ((-9.70, False), (-8.75, True)):
                d = np.linalg.norm(xy - [nx, y], axis=1) - radius
                assert bool((d[layers == 8] < 0.035).any()) == intact, (notches, index, y)
        for side in (-1, 1):
            shoulder = (layers == 8) & (side * xy[:, 0] > 2.5) & (side * xy[:, 0] < 3.1)
            assert all(
                np.count_nonzero(shoulder & (abs(xy[:, 1] - y) < 0.6))
                for y in gauge.original.SOCKET_Y
            ), (notches, side)
        connector = np.hypot(
            np.maximum(0, abs(xy[:, 0]) - 3.8), np.maximum(0, 21.85 - xy[:, 1])
        )
        connector_gap = round(float((connector - radius - 0.02).min()), 3)
        assert connector_gap > 0.10, (notches, connector_gap)
        output.append(
            dict(
                notches=notches,
                nominal_diameter_mm=diameter,
                boss_layers=rows,
                socket_clearance_lower_bounds_mm=barrel,
                connector_clearance_mm=connector_gap,
            )
        )
    for smaller, larger in zip(output, output[1:]):
        for lower, upper in zip(smaller["boss_layers"], larger["boss_layers"]):
            assert upper["diameter_range_mm"][0] > lower["diameter_range_mm"][1] + 0.02, output
    return output
