"""Check the native carrier, removable base, tower, process and established fit routes."""
from pathlib import Path
import sys
import numpy as np
from build53 import board_matrix

from plate87 import CARRIER, NAMES, REFERENCE, OUT, SOURCE, v
from plate81 import verify_bases
from sections81 import line_section

sys.path.insert(0, str(REFERENCE.parent))
from checkplate86 import contact_layers
from process83 import extract
import review78

sys.path.insert(
    0, str(REFERENCE.parents[1] / "carbon-rod-holders-r84-raised-xiao/complete-kit")
)
from fitkit import route_groups


def carrier_routes():
    import design87 as design
    from routes82 import populated_module, relative_poses, relative_sweep
    from design66 import _convex
    import manifold3d as mf

    cfg = design.config()
    mesh, steps = populated_module(OUT)
    spaces, _ = route_groups()
    # Keep the existing whole-carrier gauges, replacing the slider and old
    # OP1 proxies with the calibrated PCB and hardware in the actual guide.
    for name in list(spaces):
        if name in (
            "lid_from_front",
            "actual_retainer_insertion_and_removal",
            "switch_from_above",
            "seated_wire_outlet",
        ) or name.startswith("op1_"):
            del spaces[name]
    load_board = ["Press the OP1 board onto the peg", "Lift the OP1 board off the peg"]
    for actor in ("board", "sockets", "housing", "plug", "op1_wire"):
        poses = np.asarray(relative_poses(steps, load_board, actor, "carrier"))
        assert np.allclose(poses[:, :2, :], poses[0, :2, :]) and np.allclose(
            poses[:, 2, :3], poses[0, 2, :3]
        )
        low = poses[np.argmin(poses[:, 2, 3])]
        rise = np.ptp(poses[:, 2, 3])
        assert np.isclose(rise, 16.0)
        fitted = mesh[actor].transform(low)
        if actor == "board":
            arm, _, _, _ = design.arm_geometry(cfg)
            # The full vertical extrusion preserves the holes of the corrected
            # PCB outline between all animation poses, including its edge bevels.
            bottom, top = np.array(fitted.bounding_box()).reshape(2, 3)[:, 2]
            solid = (
                fitted.project().extrude(top - bottom + rise).translate((0, 0, bottom))
            )
            sweep = [solid - design.b.to_world(arm)]
        else:
            pieces = _convex(fitted) if actor == "op1_wire" else fitted.decompose()
            sweep = [
                mf.Manifold.batch_hull([piece, piece.translate((0, 0, rise))])
                for piece in pieces
            ]
        spaces["fitted_" + actor + "_lowering_and_removal"] = sweep
    for actor in ("switch", "terminals"):
        spaces["fitted_" + actor + "_access"] = relative_sweep(
            mesh,
            steps,
            ["Fit the mouse switch", "Lift out the mouse switch"],
            actor,
            "carrier",
        )
    spaces["fitted_plug_from_below"] = relative_sweep(
        mesh,
        steps,
        [
            "Thread the white plug up from below",
            "Turn the plug upright above the holder",
        ],
        "plug",
        "carrier",
    )
    return spaces


def actual_entry(archive, pose, cfg):
    """Cut the native bead cylinders in horizontal PCB planes through the printed peg."""
    from itertools import product
    import json
    from zipfile import ZipFile
    from shapely import MultiPoint
    from openings53 import paths

    transform = np.eye(4)
    transform[:3] = board_matrix()
    transform = pose @ transform
    # This carrier prints on its end. PCB z is exactly the machine's +Y.
    assert np.allclose(transform[:3, 2], [0.0, 1.0, 0.0])
    eye = np.array(cfg["eye_uv"])
    u = eye[0] + cfg["bias_u"]
    radius = cfg["peg_diameter"] / 2
    seat = cfg["seat_z"]
    lower = np.array(
        [
            min(u - radius - 0.4, u - cfg["tip_inset_u"] - cfg["tip_radius"] - 0.4),
            eye[1] - radius - 0.4,
            seat - 0.25,
        ]
    )
    upper = np.array(
        [
            u + radius + 0.4,
            eye[1] + radius + 0.4,
            seat + cfg["lead_height"] + cfg["grip_band"] + 0.4,
        ]
    )
    corners = (
        np.array(list(product(*zip(lower, upper)))) @ transform[:3, :3].T
        + transform[:3, 3]
    )
    first, last = int(corners[:, 2].min() / 0.2) - 2, int(corners[:, 2].max() / 0.2) + 3
    with ZipFile(archive) as file:
        config = json.loads(file.read("Metadata/project_settings.config"))
        lines = file.read("Metadata/plate_1.gcode").decode().splitlines()
    marks = {
        round(float(line.split(":")[1]) * 5): i
        for i, line in enumerate(lines)
        if line.startswith("; Z_HEIGHT:")
    }
    roads, _, _ = paths.extrusion_points(
        "\n".join(lines[marks[first] : marks[last]]), 0.025
    )
    roads[:, :2] += np.fromstring(config["extruder_offset"][0], sep="x")
    xyz = roads[:, :3].astype(float)
    xyz[:, 2] -= roads[:, 4] / 2
    local = (xyz - transform[:3, 3]) @ transform[:3, :3]
    select = np.all((local >= lower) & (local <= upper), axis=1)
    xyz = xyz[select]
    radii = roads[select, 3] / 2
    half_height = roads[select, 4] / 2
    z = local[select, 2]
    highest = float(np.max(z + radii))
    cad_highest = v.read(OUT / "design87.json")["actual_bevel"]["actual_top_z_mm"]
    assert abs(highest - cad_highest) < 0.38, (highest, cad_highest)
    heights = np.unique(
        np.r_[
            np.arange(seat + 0.18, highest - 0.025, 0.025),
            highest - 0.05,
            highest - 0.025,
            highest - 0.002,
        ]
    )
    rings = []
    for h in heights:
        hit = abs(z - h) < radii
        dx = np.sqrt(np.maximum(0.0, radii[hit] ** 2 - (z[hit] - h) ** 2))
        corners = []
        for sign_x, sign_z in product((-1, 1), repeat=2):
            machine = xyz[hit].copy()
            machine[:, 0] += sign_x * dx
            machine[:, 1] = h + transform[1, 3]
            machine[:, 2] += sign_z * half_height[hit]
            corners.extend(
                ((machine - transform[:3, 3]) @ transform[:3, :3])[:, :2] - eye
            )
        assert corners
        rings.append(np.array(MultiPoint(corners).convex_hull.exterior.coords))
    d = min(cfg["hole_diameter_range_mm"])
    rr = d / 2 - 0.06
    results = []
    for reg_u, reg_v in product((-0.8, 0.8), (-0.5, 0.5)):
        low = []
        high = []
        gaps = []
        for ring in rings:
            shifted = ring + [reg_u, reg_v]
            gaps.append(float(rr - np.max(np.linalg.norm(shifted, axis=1))))
            radicand = rr**2 - shifted[:, 1] ** 2
            if np.min(radicand) < 0:
                low.append(cfg["pocket_travel"] + 1.0)
                high.append(0.0)
            else:
                span = np.sqrt(radicand)
                low.append(max(0.0, float(np.max(shifted[:, 0] - span))))
                high.append(
                    min(cfg["pocket_travel"], float(np.min(shifted[:, 0] + span)))
                )
        clear = []
        for i, h in enumerate(heights):
            j = np.searchsorted(
                heights, h + max(cfg["board_thickness_range_mm"]), side="right"
            )
            clear.append(min(high[i:j]) - max(low[i:j]))
        results.append(
            dict(
                register_uv_mm=[reg_u, reg_v],
                entry_mm=gaps[-1],
                at_025_depth_mm=gaps[-2],
                minimum_motion_interval_mm=min(clear),
                peak_motion_mm=max(low),
            )
        )
    return dict(
        lowest_test_above_seat_mm=0.18,
        maximum_board_thickness_mm=max(cfg["board_thickness_range_mm"]),
        road_sample_mm=0.025,
        plane_step_mm=0.025,
        top_z_mm=highest,
        apex_depth_mm=0.002,
        hole_mm=d,
        cad_top_z_mm=cad_highest,
        radial_growth_mm=0.06,
        scenarios=results,
        minimum_entry_mm=min(r["entry_mm"] for r in results),
        minimum_motion_interval_mm=min(
            r["minimum_motion_interval_mm"] for r in results
        ),
    )


def friction_sections(points, labels, pose, native_peak_motion):
    import design87 as design

    cfg = design.config()
    board = np.eye(4)
    board[:3] = board_matrix()
    transform = pose @ board
    centre = points[:, :3].copy()
    centre[:, 2] -= points[:, 4] / 2
    eye_u, eye_v = cfg["eye_uv"]
    peg_u = eye_u + cfg["bias_u"]
    lane = cfg["spring_lane_u"]
    root_v = eye_v + cfg["spring_run"]
    lo, hi = cfg["beam_z"]
    radius = cfg["peg_diameter"] / 2
    seat = cfg["seat_z"]
    pitch = 0.08
    # Test positive extrusion using native bead width, layer height and print
    # orientation. Include all extrusion owners, since helpers may block gaps.
    region = design.b.to_world(
        design.b.box(
            -12,
            12,
            eye_v - 5,
            max(root_v + 5, max(v for _, v in cfg["outline"]) + 1),
            lo - 1,
            seat + 3,
        )
    ).transform(pose[:3])
    a, b = np.array(region.bounding_box()).reshape(2, 3)
    pick = np.all((centre >= a - 1) & (centre <= b + 1), axis=1)
    centre = centre[pick]
    local = points[pick]

    def occupied(uvz):
        test = np.atleast_2d(uvz) @ transform[:3, :3].T + transform[:3, 3]
        subset = np.all(
            (centre >= test.min(0) - 0.7) & (centre <= test.max(0) + 0.7), axis=1
        )
        xyz = centre[subset]
        radii2 = (local[subset, 3] / 2) ** 2
        half_height = local[subset, 4] / 2
        hits = []
        for group in np.array_split(test, max(1, len(test) // 24)):
            near = np.all(
                (xyz >= group.min(0) - 0.7) & (xyz <= group.max(0) + 0.7), axis=1
            )
            delta = group[:, None, :] - xyz[near]
            inside = (np.sum(delta[:, :, :2] ** 2, axis=2) <= radii2[near]) & (
                np.abs(delta[:, :, 2]) <= half_height[near]
            )
            hits.extend(inside.any(axis=1))
        return np.asarray(hits)

    def section_u_z(station, u0, u1, z0, z1):
        xx, zz = np.meshgrid(
            np.arange(u0 + pitch / 2, u1, pitch), np.arange(z0 + pitch / 2, z1, pitch)
        )
        grid = np.column_stack((xx.ravel(), np.full(xx.size, station), zz.ravel()))
        return round(float(occupied(grid).sum()) * pitch**2, 4)

    web = []
    for station in np.arange(eye_v + 4.3, root_v + 1.01, 0.25):
        half = cfg["web_width"] / 2
        web.append(section_u_z(station, lane - half, lane + half, lo, hi))
    assert min(web) > 0.65 * (hi - lo) * cfg["web_width"], min(web)
    # Probe the through-thickness peg diameter at the board's actual contact
    # band and still include any infill gap rather than measuring the STL.
    band = seat + cfg["grip_band"] * 0.5
    us = np.arange(peg_u - radius - 0.4, peg_u + radius + 0.41, 0.025)
    mask = occupied(
        np.column_stack((us, np.full(len(us), eye_v), np.full(len(us), band)))
    )
    assert mask.any()
    low, high = us[mask].min(), us[mask].max()
    assert abs(high - low - cfg["peg_diameter"]) < 0.45, (
        low,
        high,
        cfg["peg_diameter"],
    )
    # Quantify a connected core through the dogleg, where the round peg meets
    # its bending strip. The centreline follows the author's design stations.
    bend = sorted(
        [
            (eye_v, peg_u, radius),
            (eye_v + 2.7, lane + 0.65, 0.88),
            (eye_v + 4.15, lane, cfg["web_width"] / 2),
        ]
    )
    dog = []
    for station in np.arange(eye_v + 0.05, eye_v + 4.16, 0.15):
        u = np.interp(station, [q[0] for q in bend], [q[1] for q in bend])
        rad = np.interp(station, [q[0] for q in bend], [q[2] for q in bend])
        dog.append(section_u_z(station, u - rad, u + rad, lo, hi))
    assert min(dog) > 0.60 * (hi - lo) * cfg["web_width"], min(dog)
    lands = {}
    for station in cfg["positive_edge_stations"]:
        edge = design.measure_outline(cfg["outline"], station)[1]
        lands[str(station)] = section_u_z(station, edge, edge + 1.25, seat, seat + 0.5)
    assert min(lands.values()) > 0.24, lands
    floor = design.b.to_world(
        design.b.box(
            lane - 0.35, lane + 0.35, eye_v + 4.5, root_v - 0.9, lo - 0.49, lo - 0.17
        )
    )
    # Measure the free pocket to the side that receives the peg, over the
    # worst-case predicted travel from the measured board/hole uncertainty.
    travel = max(
        native_peak_motion,
        max(row["peak_spring_motion_mm"] for row in design.fit_cases(cfg)),
    )
    shift = design.b.to_world(
        design.b.box(
            peg_u - radius - travel + 0.11,
            peg_u - radius - 0.10,
            eye_v - 0.24,
            eye_v + 0.24,
            hi + 0.21,
            seat - 0.16,
        )
    )
    # The diagonal backing below the nose travels with the arm. Assign each
    # real road to the moving arm only if its centre is inside that arm and
    # outside the stationary CAD shell on the same layer. Subtract the arm
    # before STL quantization to avoid submicron residual skins. Ambiguous
    # roads remain stationary so that they can block release.
    from shapely import Polygon, contains_xy

    arm = design.arm_geometry(cfg)[0]
    arm_machine = design.b.to_world(arm).transform(pose[:3])
    fixed_machine = (
        design.compose(cfg)[0].transform(pose[:3]) ^ region
    ) - arm_machine
    bounds = np.asarray(arm_machine.bounding_box()).reshape(2, 3)
    subset = np.flatnonzero(
        np.all((centre >= bounds[0] - 0.35) & (centre <= bounds[1] + 0.35), axis=1)
    )
    moving = np.zeros(len(local), bool)
    levels = np.rint(local[subset, 7] * 5).astype(int)

    def surface(shape, height):
        polygon = Polygon()
        for loop in shape.slice(height).offset(0.13).to_polygons():
            polygon = polygon.symmetric_difference(Polygon(loop))
        return polygon

    for layer in np.unique(levels):
        ids = subset[levels == layer]
        h = layer * 0.2 - 0.1
        x, y = centre[ids, :2].T
        belongs = contains_xy(surface(arm_machine, h), x, y)
        stationary = contains_xy(surface(fixed_machine, h), x, y)
        moving[ids] = belongs & ~stationary
    assert moving.sum() > 100 and (~moving).sum() > 100
    free_region = design.b.box(-15, 8, eye_v - 5, root_v - 1.0, 5.0, 14.0)
    bent = [
        design.b.to_world(design.bend_arm(arm, t, cfg) ^ free_region)
        for t in np.linspace(0.0, travel, 9)
    ]
    raw_pocket = v.check_routes({"pocket": [shift]}, pose, local, labels)["pocket"]
    openings = v.check_routes(
        {
            "under_web": [floor],
            "lateral_peg_travel": [shift],
            "moving_arm_against_stationary_roads": bent,
        },
        pose,
        local[~moving],
        labels,
    )
    assert all(
        q["nearby_samples"] and not q["obstructed_poses"] for q in openings.values()
    ), openings
    # A translated copy of the travel gauge must hit the printed peg at the
    # same elevation. This binds an otherwise empty pocket scan to real roads.
    shift_in_world = np.array(board_matrix())[:, 0] * (radius + travel / 2)
    collision_control = v.check_routes(
        {"peg": [shift.translate(shift_in_world)]}, pose, points, labels
    )["peg"]
    assert collision_control["obstructed_poses"], collision_control
    board_uvz = (centre - transform[:3, 3]) @ transform[:3, :3]
    u, vc, z = board_uvz.T
    layers = np.rint(local[:, 7] * 5).astype(int)
    body_masks = {
        "peg": ((u - peg_u) ** 2 + (vc - eye_v) ** 2 < radius**2)
        & (z > hi)
        & (z < seat + cfg["grip_band"] + cfg["lead_height"]),
        "web": (abs(u - lane) < cfg["web_width"] / 2)
        & (vc > eye_v + 4.15)
        & (vc < root_v)
        & (z > lo)
        & (z < hi),
    }
    layer_ranges = {}
    for name, mask in body_masks.items():
        indices = np.unique(layers[mask])
        assert len(indices) > 3 and np.all(np.diff(indices) == 1), (name, indices)
        layer_ranges[name] = dict(
            first=int(indices[0]), last=int(indices[-1]), layers=len(indices)
        )

    from shapely import Polygon, contains_xy

    polygon = Polygon(cfg["outline"])
    xmin, ymin, xmax, ymax = polygon.bounds
    uu, vv = np.meshgrid(np.arange(xmin, xmax, 0.25), np.arange(ymin, ymax, 0.25))
    footprint = contains_xy(polygon, uu, vv)
    grid = np.column_stack(
        (uu[footprint], vv[footprint], np.full(footprint.sum(), seat - 0.16))
    )
    # Find actual board bearing under both ends and both sides. Measuring a
    # single solid pad can conceal a seat that rocks across the switch row.
    installed = occupied(grid)
    bearings = {}
    for name, mask in (
        ("negative_u", grid[:, 0] < 0),
        ("positive_u", grid[:, 0] > 0),
        ("forward", grid[:, 1] < eye_v),
        ("rear", grid[:, 1] > eye_v),
    ):
        bearings[name] = round(float(np.count_nonzero(installed & mask)) * 0.25**2, 3)
    assert min(bearings.values()) > 1.0, bearings
    return dict(
        min_web_area_mm2=min(web),
        min_root_area_mm2=min(web[-4:]),
        min_dogleg_area_mm2=min(dog),
        peg_grip_band_z_mm=band,
        peg_deposited_u_extent_mm=[float(low), float(high)],
        peg_width_mm=float(high - low),
        grid_pitch_mm=pitch,
        edge_land_areas_mm2=lands,
        required_max_travel_mm=travel,
        free_pockets=openings,
        raw_pocket_with_moving_arm=raw_pocket,
        moving_road_samples=int(moving.sum()),
        stationary_road_samples=int((~moving).sum()),
        peg_gauge_positive_control=collision_control,
        deposited_layer_ranges=layer_ranges,
        board_bearing_regions_mm2=bearings,
    )


def inspect(folder):
    archive = folder / v.ARCHIVE
    frames = v.read(folder / "layout.frame.json")
    assert frames["layout_sha256"] == v.digest(folder / "layout.3mf")
    assert set(frames["parts"]) == NAMES
    frame = frames["parts"][CARRIER]
    assert frame["source_sha256"] == v.digest(OUT / SOURCE)
    receipt = v.read(folder / "OP1-hinge.gcode.native.json")
    assert receipt["return_code"] == 0 and receipt["archive_sha256"] == v.digest(
        archive
    )
    layers = v.inspect(archive)
    assert set(layers["parts"]) == NAMES and not layers["native_support_moves"]
    v.write(folder / "layers.json", layers)
    assert not layers["parts"][CARRIER]["completely_unsupported_starts"], layers[
        "parts"
    ][CARRIER]["completely_unsupported_starts"]
    assert all(not plate["warning_message"] for plate in receipt["plates"])
    assert "got warnings:" not in (folder / "native/slice.log").read_text()
    v.audit(
        archive, folder / "layout.3mf", folder / "separation-and-machine.json", NAMES
    )
    bases = v.bases(archive)
    reference_base = v.read(REFERENCE / "plate-structure.json")["bases"]["parts"][
        CARRIER
    ]
    verify_bases(
        bases,
        minimum_base_mm2={CARRIER: 0.96 * reference_base["first_layer_total_mm2"]},
    )
    spans = review78.inspect(folder, baseline=REFERENCE)
    ref81 = REFERENCE.parents[1] / "carbon-rod-holders-r81-breakaway-base/exports"
    pose = np.array(frame["assembly_to_machine"])
    assert np.allclose(
        pose,
        v.read(ref81 / "layout.frame.json")["parts"][CARRIER]["assembly_to_machine"],
        atol=0.001,
    )
    cloud = contact_layers(archive, pose)
    ties = {}
    for station in v.read(ref81 / "release-contacts.json")["stations"]:
        ref = station["r81"]
        cut = line_section(cloud, ref["start_xy_mm"], ref["end_xy_mm"])
        assert abs(cut["area_mm2"] - ref["area_mm2"]) < 0.09
        assert cut["occupied_layers"] == ref["occupied_layers"]
        ties[station["station"]] = cut
    process = extract(archive)
    assert process["global_options"] == extract(REFERENCE / v.ARCHIVE)["global_options"]
    assert process["first_layer_targets_c"] == {"nozzle": 245.0, "bed": 60.0}
    assert process["ending_targets_c"] == {"nozzle": 0.0, "bed": 0.0}
    spaces = carrier_routes()
    rod = v.rod_bore(archive, pose)
    assert rod["min_radius_mm"] >= 3.75, rod
    points, labels = v.read_native(archive)
    fit = v.check_routes(spaces, pose, points, labels)
    assert all(not item["obstructed_poses"] for item in fit.values()), {
        key: item for key, item in fit.items() if item["obstructed_poses"]
    }
    import design87

    entry = actual_entry(archive, pose, design87.config())
    v.write(folder / "peg-entry.json", entry)
    assert (
        entry["minimum_entry_mm"] > 0 and entry["minimum_motion_interval_mm"] > 0
    ), entry
    v.write(
        folder / "plate-structure.json",
        dict(
            archive_sha256=v.digest(archive),
            carrier_sha256=frame["source_sha256"],
            bases=bases,
            rod_passage=rod,
            release_contacts=ties,
            changed_spans=spans,
            print_process=process,
            clearance_routes=fit,
            friction_seat=friction_sections(
                points,
                labels,
                pose,
                max(r["peak_motion_mm"] for r in entry["scenarios"]),
            ),
            peg_entry=entry,
        ),
    )


if __name__ == "__main__":
    inspect(Path(sys.argv[1]))
