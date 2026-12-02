"""Check delivered R91 assembly poses, sections, independent retention and fit limits."""
from functools import lru_cache
from itertools import product
import json
import math

import numpy as np
import trimesh

import catch91
import design91 as d
import guide91 as g
import motion87


def overlap(first, second):
    return max(0.0, float((first ^ second).volume()))


def solver(
    lower_d, upper_d, pitch_error, transverse_error, header_distance, printed_d=None
):
    """Allowed board translation while crossing the near edge of the header.

    Each interval follows the round bearing's radial difference. The board
    can centre itself on entry. This is a geometric envelope, not a tolerance
    measured on the purchased PCB or print.
    """
    diameter = d.DIAMETER if printed_d is None else printed_d
    lower = (lower_d - diameter) / 2
    upper = (upper_d - diameter) / 2
    if lower < 0 or upper < abs(transverse_error):
        return None
    upper = math.sqrt(upper * upper - transverse_error * transverse_error)
    lo = max(-lower, -upper - pitch_error, diameter / 2 - header_distance - pitch_error)
    hi = min(lower, upper - pitch_error)
    return [round(lo, 5), round(hi, 5)] if lo <= hi + 1e-8 else None


def report_fit(fixed, catch):
    eyes = d.EYES
    bearings = []
    for x, y in eyes:
        disk = d.mf.CrossSection.circle(d.DIAMETER / 2, 96).translate((x, y))
        area = disk.area()
        backed = (disk ^ fixed.slice(d.SEAT - 0.10)).area()
        bands = []
        for height in (0.02, 0.2, 0.395, 0.50, 0.59):
            section = fixed.slice(d.SEAT + height) ^ disk.offset(0.01)
            bounds = section.bounds()
            bands.append(
                dict(
                    height_mm=height,
                    diameters_mm=[
                        round(bounds[2] - bounds[0], 4),
                        round(bounds[3] - bounds[1], 4),
                    ],
                )
            )
        assert backed / area > 0.92 and min(bands[1]["diameters_mm"]) > 4.33
        bearings.append(
            dict(
                centre_uv=[x, y],
                backed_at_minus_010_percent=round(100 * backed / area, 3),
                sections=bands,
            )
        )
    free = catch ^ d.b.box(-8, 0, -9, d.CATCH_ROOT - 0.01, 0, 15)
    assert overlap(fixed, free) < 1e-7 and overlap(fixed, catch) > 8.0
    land = d.b.box(-2.75, 2.75, -4.45, 8.35, d.SEAT - 0.10, d.SEAT)
    support = overlap(land, fixed) / 0.1
    edge = {}
    for side in (-1, 1):
        u = 0.5 if side == 1 else -2.6
        window = d.b.box(u, u + 2.1, -3.8, 7.8, d.SEAT - 0.10, d.SEAT)
        edge[str(side)] = round(overlap(window, fixed) / 0.1, 3)
    assert min(edge.values()) > 6 and support > 28
    header_distance = (
        d.specimen.HEADER_ROW - d.specimen.pcb.HEADER_LENGTH / 2 - eyes[1][1]
    )
    limit = d.DIAMETER / 2 - header_distance
    cases = []
    for diam, err, dx, lip in product(
        (4.70, 4.80, 4.90, 5.00),
        (-0.10, 0.0, 0.10),
        (0.0, 0.05),
        (header_distance, 2.45),
    ):
        interval = solver(diam, diam, err, dx, lip)
        cases.append(
            dict(
                eye_diameter_mm=diam,
                pitch_error_mm=err,
                upper_transverse_error_mm=dx,
                eye_to_header_lip_mm=round(lip, 3),
                allowed_longitudinal_shift_mm=interval,
            )
        )
    assert solver(4.8, 4.8, 0, 0, header_distance) is None
    assert solver(4.7, 4.7, 0, 0, 2.45) == [-0.0, 0.0]
    curves = {str(t): catch91.profile(t) for t in (0.6, 0.8, 1.0)}
    closure = []
    for t, c in curves.items():
        board = (
            d.mf.CrossSection([d.specimen.specimen_outline()])
            .extrude(float(t))
            .translate((0, 0, d.SEAT))
        )
        peak = float(c[:, 1].max())
        pre = overlap(board, catch)
        held = overlap(board.translate((0, 0, 0.85)), catch)
        assert pre < 0.00001 and held > 0.10 and peak < d.CATCH_MOTION
        closure.append(
            dict(
                thickness_mm=float(t),
                peak_catch_motion_mm=round(peak, 3),
                seated_overlap_mm3=round(pre, 5),
                captive_overlap_at_085_lift_mm3=round(held, 5),
            )
        )
    # Test the actual generated bearing profile, including its rounded
    # connector-facing relief. The two minimum-radius circles are not a
    # fabrication claim about the bought board. Trial both offset directions.
    true_cases = []
    rings = [
        np.vstack(d.peg(*xy).slice(d.SEAT + 0.20).to_polygons()) - xy for xy in eyes
    ]
    upper_lip_gap = header_distance - float(rings[1][:, 1].max())
    for aperture, dp, du in product(
        (4.70, 4.76, 4.80, 4.90), (-0.10, 0.0, 0.10), (-0.05, 0.0, 0.05)
    ):
        shifts = np.linspace(-0.15, 0.15, 301)
        required_lower = np.linalg.norm(
            rings[0][None, :, :] - np.c_[0 * shifts, shifts][:, None, :], axis=2
        ).max(axis=1)
        required_upper = np.linalg.norm(
            rings[1][None, :, :] - np.c_[0 * shifts + du, shifts + dp][:, None, :],
            axis=2,
        ).max(axis=1)
        feasible = shifts[
            (np.maximum(required_lower, required_upper) <= aperture / 2 + 1e-7)
            & (upper_lip_gap + shifts + dp >= 0)
        ]
        true_cases.append(
            dict(
                hole_diameters_mm=aperture,
                upper_pitch_error_mm=dp,
                upper_lateral_error_mm=du,
                feasible_position_mm=None
                if len(feasible) == 0
                else [round(feasible.min(), 4), round(feasible.max(), 4)],
            )
        )
    assert upper_lip_gap > 0.1 and any(
        c["feasible_position_mm"] is not None for c in true_cases
    )
    return dict(
        confirmed="One R88 printed 4.70 mm nominal gauge peg fitted the physical board.",
        assumed="The actual hole diameter, second eye, pitch, connector envelope, printed carrier geometry and pull-out force remain unmeasured.",
        cad_bounded_fit_scenarios=true_cases,
        upper_cad_header_margin_mm=round(upper_lip_gap, 4),
        bumps=bearings,
        estimated_pitch_mm=18.15,
        reference_bore_example_mm=d.EXAMPLE_BORE,
        r90_header_lip_to_upper_eye_centre_mm=round(header_distance, 3),
        uncompensated_perfect_circle_minimum_common_eye_for_r90_lip_mm=round(
            d.DIAMETER + 2 * limit, 3
        ),
        example_tip_vs_board_upper_face_mm=round(
            d.footprint.THICKNESS - d.gauge.BAND - d.gauge.LEAD, 3
        ),
        far_tip_of_board_and_plug_advance_mm=d.ENTRY_OFFSET,
        final_descent_shift_mm=d.FINAL_APPROACH,
        uncompensated_perfect_circle_scenarios=cases,
        catch_web_mm=[d.CATCH_WEB, round(d.CATCH_TOP - d.CATCH_BOTTOM, 2)],
        catch_anchor_overlap_mm3=round(overlap(catch, fixed), 4),
        free_span_weld_mm3=round(overlap(free, fixed), 7),
        catch_bend_free_length_mm=d.CATCH_ROOT - d.CATCH_HEAD,
        catch_deflection_checks=closure,
        travel_checked_mm=d.CATCH_MOTION,
        ideal_beam_strain_percent_at_max_checked=round(
            150 * d.CATCH_WEB * d.CATCH_MOTION / (d.CATCH_ROOT - d.CATCH_HEAD) ** 2, 3
        ),
        directly_beneath_switch_seat_area_mm2=round(support, 3),
        two_edge_bearings_mm2=edge,
    )


def morpher(folder, actor):
    # Raw corresponding triangle vertices, as interpolated by the WebGL viewer.
    aa = trimesh.load_mesh(folder / actor["file"], process=False)
    bb = trimesh.load_mesh(folder / actor["morphFile"], process=False)
    assert np.array_equal(aa.faces, bb.faces)

    @lru_cache(maxsize=128)
    def shape(weight):
        raw = d.mf.Mesh(
            np.array(
                aa.vertices * (1 - weight) + bb.vertices * weight, dtype=np.float32
            ),
            np.array(aa.faces, dtype=np.uint32),
        )
        raw.merge()
        return d.mf.Manifold(raw)

    return shape


def service(meshes, steps, fixed, catch):
    module = json.loads((d.OUT / "assembly-guide.json").read_text())["modules"][
        "pin_hinge"
    ]
    attrs = module["actors"]
    moving_wires = {a: morpher(d.OUT, attrs[a]) for a in ("op1_wire", "op1_lead")}
    rest = steps["Press the lower half of the pad"][0]
    rod = meshes["rod"].transform(g.guide87.matrix(rest["rod"])[:3])
    # All other carrier surfaces stay in the collision check, including the
    # rod collar and the underside guard, while the snap catch flexes.
    stationary = d.b.to_world(fixed) + rod

    @lru_cache(maxsize=128)
    def bent(weight):
        return d.b.to_world(d.bend_catch(catch, weight * d.CATCH_MOTION))

    checks = {}
    actors = (*g.ACTORS, "plug", "op1_wire", "op1_lead")
    distinct = {}
    for title in (
        "Thread the white plug up from below",
        "Turn the plug upright above the holder",
        "Push the board onto the plug",
        g.DOWN,
        "Press the lead into its channel",
        "Free the lead from its channel",
        g.UP,
        "Pull the board off the plug",
        "Tip the plug so its lead hangs down",
        "Lower the plug back through the opening",
    ):
        worst = {}
        for frame in steps[title]:
            weights = frame.get("morphs", {})
            for a in actors:
                if a not in frame:
                    continue
                wire_weight = weights.get(a, 0.0) if a in moving_wires else 0.0
                pose = frame[a]
                key = (a, tuple(pose), wire_weight, weights.get("carrier", 0.0))
                if key not in distinct:
                    mesh = (
                        moving_wires[a](wire_weight) if a in moving_wires else meshes[a]
                    )
                    body = mesh.transform(g.guide87.matrix(pose)[:3])
                    hit = overlap(body, stationary) + overlap(body, bent(key[-1]))
                    distinct[key] = round(hit, 6)
                worst[a] = max(worst.get(a, 0.0), distinct[key])
        print(title, worst, flush=True)
        checks[title] = dict(
            samples=len(steps[title]), maximum_overlap_by_actor_mm3=worst
        )
    return checks


def main():
    fixed, catch = d.carrier()
    report = report_fit(fixed, catch)
    meshes, steps = motion87.populated_module(d.OUT)
    rest = steps["Press the lower half of the pad"][0]
    fitted = {
        name: mesh.transform(g.guide87.matrix(rest[name])[:3])
        for name, mesh in meshes.items()
        if name in rest
    }
    for target, extra in (
        ("board", ("op1_mask", "op1_silk")),
        ("sockets", ("op1_tails", "op1_barrels")),
    ):
        fitted[target] = d.union([fitted[target], *(fitted[x] for x in extra)])
    attrs = json.loads((d.OUT / "assembly-guide.json").read_text())["modules"][
        "pin_hinge"
    ]["actors"]
    fitted["op1_wire"] = morpher(d.OUT, attrs["op1_wire"])(1.0).transform(
        g.guide87.matrix(rest["op1_wire"])[:3]
    )
    report["carrier_sha256"] = g.digest(d.TARGET)
    report["guide_sha256"] = g.digest(d.OUT / "assembly-guide.json")
    report["service"] = service(meshes, steps, fixed, catch)
    report["click"] = motion87.test_click(fitted)
    d.write_json("motion91.json", report)
    # The reference artwork puts 0.012 mm decorative ink above/below the
    # physical PCB. The underside ink rests on the bearing under compression.
    # Check it separately from penetrations of the actual rigid laminate.
    worst = max(
        max(
            value
            for key, value in item["maximum_overlap_by_actor_mm3"].items()
            if key != "op1_silk"
        )
        for item in report["service"].values()
    )
    ink = max(
        item["maximum_overlap_by_actor_mm3"].get("op1_silk", 0)
        for item in report["service"].values()
    )
    assert worst < 0.001 and ink < 0.03, (worst, ink)
    print("R91 geometry and motion qualified", report["carrier_sha256"], flush=True)


if __name__ == "__main__":
    main()
