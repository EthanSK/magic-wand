"""Measure upright pin wall starts, deposited envelopes, latch sections and service clearances."""
from collections import defaultdict
import json
import math
from pathlib import Path
import sys
from xml.etree import ElementTree as ET
from zipfile import ZipFile

import numpy as np
from shapely import unary_union

import design92 as d
import guide92 as g
import plate92
import deposits91 as accepted
from openings53 import check_routes, read_native
from routes82 import populated_module, relative_poses, relative_sweep

sys.path.insert(0, str(d.base.HERE / "adhesion-retry"))
from paddle_coverage import stroke


def envelope(archive, frames):
    with ZipFile(archive) as file:
        owners = {
            int(o.get("identify_id")): o.get("name")
            for o in ET.fromstring(file.read("Metadata/slice_info.config")).findall(
                "plate/object"
            )
        }
        text = file.read("Metadata/plate_1.gcode").decode().splitlines()
        cfg = json.loads(file.read("Metadata/project_settings.config"))
    assert np.allclose(np.fromstring(cfg["extruder_offset"][0], sep="x"), 0)
    xy = np.zeros(2)
    h = 0.0
    owner = None
    role = ""
    width = 0.42
    start = True
    relative = False
    relative_e = True
    groups = {n: defaultdict(list) for n in d.NAMES}
    starts = {n: defaultdict(list) for n in d.NAMES}
    for n, line in enumerate(text, 1):
        if line.startswith("; Z_HEIGHT:"):
            h = float(line.split(":")[1])
            if h > 13:
                break
        elif line.startswith("; start printing object,"):
            owner = owners[int(line.rsplit(":", 1)[1])]
            start = True
        elif line.startswith("; stop printing object,"):
            owner = None
        elif line.startswith("; FEATURE:"):
            role = line.split(":", 1)[1].strip()
            start = True
        elif line.startswith("; LINE_WIDTH:"):
            width = float(line.split(":", 1)[1])
        words = line.partition(";")[0].split()
        if not words:
            continue
        cmd = words[0]
        if cmd in ("G90", "G91"):
            relative = cmd == "G91"
        if cmd in ("M82", "M83"):
            relative_e = cmd == "M83"
        if cmd not in ("G0", "G1", "G2", "G3", "G92"):
            continue
        args = {w[0]: float(w[1:]) for w in words[1:] if w[0] in "XYEIJR"}
        end = (
            xy + np.array([args.get("X", 0), args.get("Y", 0)])
            if relative and cmd != "G92"
            else np.array([args.get("X", xy[0]), args.get("Y", xy[1])])
        )
        moving = np.any(xy != end) or cmd in ("G2", "G3")
        if (
            owner in groups
            and moving
            and cmd != "G92"
            and args.get("E", 0) > 0
            and not role.startswith(("Brim", "Skirt"))
        ):
            assert relative_e
            groups[owner][h].append(stroke(xy, end, cmd, args, width))
            if start and role == "Outer wall":
                starts[owner][h].append((xy.copy(), width, n))
            start = False
        elif moving or args.get("E", 0) < 0:
            start = True
        xy = end
    result = {}
    local = np.eye(4)
    local[:3] = d.b.board_matrix()
    for i, name in enumerate(d.NAMES):
        machine = np.asarray(frames[name]["assembly_to_machine"]) @ local
        assert (
            np.allclose(machine[:3, :3], np.eye(3))
            and abs(machine[2, 3] + d.BUTTON_Z) < 1e-5
        )
        center = machine[:2, 3] + d.EYES[i]
        sections = []
        seams = []
        band = []
        body_r = []
        for top, roads in sorted(groups[name].items()):
            sh = unary_union(roads)
            ring = np.asarray(sh.convex_hull.exterior.coords) - center
            radius = np.linalg.norm(ring, axis=1).max()
            v = float(ring[:, 1].max())
            rel = top - d.SEAT + d.BUTTON_Z - 0.1
            row = dict(
                centre_height_above_seat_mm=round(rel, 4),
                maximum_centred_radius_mm=round(float(radius), 4),
                across_u_mm=round(float(np.ptp(ring[:, 0])), 4),
                connector_facing_extent_mm=round(v, 4),
                deposited_area_mm2=round(sh.area, 4),
            )
            sections.append(row)
            if rel < 0:
                continue
            body_r.append(radius)
            if 0.36 <= rel <= d.HEIGHTS[i] - d.POST_LEAD:
                band.append(row)
            for start, width, line_no in starts[name][top]:
                uv = start - center
                margin = d.R - float(np.linalg.norm(uv)) - width / 2
                seams.append(
                    dict(
                        height_mm=round(rel, 4),
                        line=line_no,
                        relative_uv_mm=np.round(uv, 4).tolist(),
                        bead_radius_mm=round(width / 2, 4),
                        outside_bead_to_working_circle_mm=round(margin, 4),
                    )
                )
        assert band and len(seams) >= len(band)
        data = dict(
            nominal_diameter_mm=2 * d.R,
            nominal_height_mm=d.HEIGHTS[i],
            sliced_height_from_nominal_seat_mm=round(
                max(groups[name]) - d.SEAT + d.BUTTON_Z, 4
            ),
            largest_round_eye_required_mm=round(float(max(body_r) * 2), 4),
            maximum_band_across_u_mm=max(r["across_u_mm"] for r in band),
            minimum_band_across_u_mm=min(r["across_u_mm"] for r in band),
            passing_plug_clearance_to_bearing_mm=round(
                2.025
                - max(
                    r["connector_facing_extent_mm"]
                    for r in sections
                    if r["centre_height_above_seat_mm"] >= 0
                ),
                4,
            )
            if i == 1
            else None,
            minimum_seam_edge_inside_circle_mm=min(
                r["outside_bead_to_working_circle_mm"] for r in seams
            ),
            seam_starts=seams,
            sections=sections,
        )
        result[name] = data
        print(
            "Pin",
            name,
            {k: v for k, v in data.items() if not isinstance(v, list)},
            flush=True,
        )
    return result


def pin_and_beam_checks(archive, frame, points, labels):
    world = np.asarray(frame["assembly_to_machine"])
    brd = np.eye(4)
    brd[:3] = d.b.board_matrix()
    machine = world @ brd
    mesh, steps = populated_module(d.OUT)
    titles = [g.prior.DOWN, g.prior.UP]
    routes = {}
    for actor in ("plug", "housing", "op1_tails", "op1_barrels", "sockets", "op1_wire"):
        route = relative_poses(steps, titles, actor, "carrier")
        routes[actor + "_while_board_moves"] = accepted.translation_sweep(
            mesh[actor], route, actor == "op1_wire"
        )
    actions = [
        "Thread the white plug up from below",
        "Turn the plug upright above the holder",
        "Tip the plug so its lead hangs down",
        "Lower the plug back through the opening",
    ]
    routes["white_plug_service"] = relative_sweep(
        mesh, steps, actions, "plug", "carrier"
    )
    for a in ("switch", "terminals"):
        routes[a + "_installation_removal"] = relative_sweep(
            mesh,
            steps,
            ["Fit the mouse switch", "Lift out the mouse switch"],
            a,
            "carrier",
        )
    for i, eye in enumerate(d.EYES):
        body = d.keyed(d.ROOF + 0.02, d.SEAT - 0.85, d.BUTTON_R, 1.15)
        routes[d.NAMES[i] + "_keyed_button_passage"] = [
            d.b.to_world(body.translate((*eye, 0)))
        ]
    report = check_routes(routes, world, points, labels)
    print(
        "Route conflicts",
        {k: len(v["obstructed_poses"]) for k, v in report.items()},
        flush=True,
    )
    assert all(
        not v["obstructed_poses"] and v["nearby_samples"] for v in report.values()
    ), report
    springs = {}
    for i, eye in enumerate(d.EYES):
        near0 = np.r_[eye, d.CLIP_Z + 0.6] @ machine[:3, :3].T + machine[:3, 3]
        near = points[np.max(abs(points[:, :3] - near0), axis=1) < 13]

        def fill(local):
            return accepted.covered(
                np.array(local) @ machine[:3, :3].T + machine[:3, 3], near
            )

        areas = []
        air = []
        for t in np.arange(d.ROOT + 0.3, 0.51, 0.20):
            nn, zz = np.meshgrid(
                np.arange(-2.99, -1.37, 0.05) + 0.025,
                np.arange(d.CLIP_Z, d.CLIP_Z + d.CLIP_T, 0.05) + 0.025,
            )
            uv = np.asarray(eye) + t * d.T + nn.reshape(-1, 1) * d.N
            local = np.column_stack([uv, zz.ravel()])
            areas.append(round(float(fill(local).sum()) * 0.05**2, 4))
            ratio = np.clip((t - d.ROOT) / (-d.ROOT), 0, 1)
            lateral = d.LATCH_TRAVEL * ratio * ratio * (3 - ratio) / 2
            if lateral > 0.22:
                uv = np.asarray(eye) + t * d.T + (-3.03 - lateral) * d.N
                air.extend(
                    fill(
                        [
                            [*uv, z]
                            for z in np.arange(
                                d.CLIP_Z + 0.12, d.CLIP_Z + d.CLIP_T - 0.1, 0.13
                            )
                        ]
                    )
                )
        print(
            "Latch",
            i,
            "weakest area",
            min(areas),
            "occupied outer sweep samples",
            sum(air),
            flush=True,
        )
        assert min(areas) > 0.72 and not any(air), (i, min(areas), sum(air))
        springs[d.NAMES[i]] = dict(
            minimum_deposited_finger_section_mm2=min(areas),
            witness_cross_sections=len(areas),
            outer_travel_probes=len(air),
            obstructed_clearance_probes=int(sum(air)),
        )
    return report, springs


def main(folder):
    archive = folder / plate92.ARCHIVE
    frames = plate92.old.read(folder / "layout.frame.json")["parts"]
    balls = envelope(archive, frames)
    for name, entry in balls.items():
        assert (
            4.65 < entry["minimum_band_across_u_mm"]
            and entry["largest_round_eye_required_mm"] < 4.76
        ), (name, entry)
        assert entry["minimum_seam_edge_inside_circle_mm"] > 0.10, (
            name,
            entry["minimum_seam_edge_inside_circle_mm"],
        )
        assert (
            abs(
                entry["sliced_height_from_nominal_seat_mm"] - entry["nominal_height_mm"]
            )
            <= 0.11
        )
    assert balls[d.NAMES[1]]["passing_plug_clearance_to_bearing_mm"] > 0.15
    points, labels = read_native(archive)
    routes, beams = pin_and_beam_checks(archive, frames[d.CARRIER], points, labels)
    record = dict(
        archive_sha256=g.prior.digest(archive),
        layout_sha256=g.prior.digest(folder / "layout.3mf"),
        assembly_guide_sha256=g.prior.digest(d.OUT / "assembly-guide.json"),
        full_road_envelopes=True,
        posts=balls,
        service_routes=routes,
        latches=beams,
        physical_fit_verified=False,
    )
    (folder / "locators92.json").write_text(json.dumps(record, indent=2) + "\n")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
