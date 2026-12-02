"""Build the fitted-board candidate and check its actual meshes on the R88 gauge."""
from hashlib import sha256
import json
from pathlib import Path
import sys

import numpy as np

HERE = Path(__file__).resolve().parent
OUT = HERE / "exports"
sys.path.insert(0, str(HERE.parent / "carbon-rod-holders-r89-op1-reference"))
import guide89 as previous
import reference89 as pcb
from reference89 import footprint
from register_assembly import register_assembly, write_json

# The user calls this the "top hole": the one between the switch and the header.
# The photographs directly constrain the end measured FROM this eye. The fitted
# switch conceals all three sockets and the thumb hides the opposite end. Keep
# those datums fixed instead of scaling the PCB to make the end appear shorter.
UPPER_EYE = footprint.EYE_UV[1][1]
EYE_TO_EDGE = 5.70
CONNECTOR_END = UPPER_EYE + EYE_TO_EDGE
ROW_TO_EDGE = 1.85
HEADER_ROW = CONNECTOR_END - ROW_TO_EDGE


def specimen_outline() -> list[tuple[float, float]]:
    # R87's perimeter has two sampled corner arcs beyond the widening shoulder.
    # Translate those arcs together to retain their radius and the full width.
    shortening = footprint.CONNECTOR_END - CONNECTOR_END
    return [(u, v - shortening if v > footprint.SHOULDER_END else v)
            for u, v in footprint.POLYGON]


def board_view() -> dict:
    view = previous.board_view()
    view.update(
        label="OP1 board · fitted specimen", status="Photo-based candidate",
        note="The wide end follows the fitted board photographs. The switch is removed here so both mounting holes and all three sockets are visible.",
        frameBounds=[[-4.1, -10.5, -3.5], [4.1, CONNECTOR_END + .2, 3.5]],
        frameEachStep=True, annotationsByStep=True)
    title = "Hole nearest the connector"
    face = previous.packed(np.eye(4))
    view["steps"].insert(1, previous.step(
        title, "This candidate puts the wide end 5.7 mm beyond the centre of the hole. The three soldered pins have moved toward the switch. The distance between the two holes still needs a physical check.",
        [{name: face for name in previous.PARTS}], 5.,
        [[-4.6, 6, -3.4], [4.6, CONNECTOR_END + .8, 3.4]]))
    view["annotations"] = [
        dict(actor="core", side="left", step=title, title="Connector-side hole",
             point=[footprint.EYE_UV[1][0], UPPER_EYE, pcb.T]),
        dict(actor="core", side="right", step=title, title="PCB end",
             point=[footprint.WIDE_U[1] - .5, CONNECTOR_END, pcb.T]),
    ]
    return view


def gauge_view() -> dict:
    # The lower hole and insertion axes are unchanged. The earlier motion acts
    # on this revision's board meshes and the same previously printed fixture.
    view = previous.gauge_view()
    view["note"] = ("Use the bare board and hold the R88 gauge above the bench so the "
                    "socket barrels can pass through. Compare the hole and the board end separately.")
    step = next(s for s in view["steps"] if s["title"] == "Compare the two end marks")
    step["caption"] = ("With the nearer hole on its peg, this candidate ends close to the near pointer. "
                       "The farther pointer shows the old catalogue end. Compare the edge to the "
                       "pointers while reading the other hole against the recessed T.")
    return view


def audit() -> dict:
    # Reuse the same tests on the files actually offered in the viewer. Each
    # of the four peg approaches is checked separately, including the too-large one.
    checks = previous.audit(OUT, connector_end=CONNECTOR_END, minimum_header_inset=.0)
    mask = previous.load_export(OUT / "mask.stl")
    shell = previous.load_export(OUT / "header.stl")
    front = previous.load_export(OUT / "terminals.stl")
    mask_bounds = np.array(mask.bounding_box()).reshape((2, 3))
    shell_bounds = np.array(shell.bounding_box()).reshape((2, 3))
    pins_bounds = np.array(front.bounding_box()).reshape((2, 3))
    pcb_end = mask_bounds[1, 1]
    row = pins_bounds[:, 1].mean()
    # Positive separation in this axis proves no part of the shell can cover
    # any of the full opening, including when viewed from the underside.
    eye_to_shell = shell_bounds[0, 1] - (UPPER_EYE + footprint.EYE_DIAMETER / 2)
    assert eye_to_shell > .07
    assert abs(pcb_end - CONNECTOR_END) < 1e-5
    assert abs(pcb_end - row - ROW_TO_EDGE) < 1e-5
    assert abs(mask_bounds[0, 1] - footprint.SHORT_END) < 1e-5
    assert np.allclose(np.diff(footprint.SOCKET_V), [5.08, 5.08])
    checks.update(
        connector_hole_to_end_mm=round(pcb_end - UPPER_EYE, 3),
        header_pin_row_to_end_mm=round(pcb_end - row, 3),
        shell_face_to_full_hole_axial_gap_mm=round(eye_to_shell, 3),
        board_length_with_inherited_lower_end_mm=round(np.ptp(mask_bounds[:, 1]), 3),
        connector_end_from_gauge_peg_mm=round(pcb_end - footprint.EYE_UV[0][1], 3),
        leading_edge_vs_shorter_gauge_mark_mm=round(
            pcb_end - footprint.EYE_UV[0][1] - previous.gauge.EDGE_MARKS[0], 3),
        lower_end_and_socket_datum="Inherited nominal values. Hidden in the specimen photographs.",
        socket_pitch_mm=footprint.SOCKET_PITCH)
    return checks


def main() -> None:
    pcb.build(OUT, polygon=specimen_outline(), connector_end=CONNECTOR_END,
                       header_v=HEADER_ROW)
    checks = audit()
    modules = {"op1_board": board_view(), "op1_gauge": gauge_view()}
    paths = sorted({a["file"] for module in modules.values() for a in module["actors"].values()})
    hashes = {p: sha256((OUT / p).read_bytes()).hexdigest() for p in paths}
    guide = dict(schema_version=2, units="mm", revision="R90", physical_fit_verified=False,
                 modules=modules, sources={"meshes_sha256": hashes},
                 print_components={"op1_board": [], "op1_gauge": [previous.gauge.PART_NAME]})
    write_json(OUT / "reference-check.json", checks)
    write_json(OUT / "assembly-guide.json", guide)
    register_assembly(OUT / "assembly-guide.json", "r90",
                      "R90 · OP1 fitted board and printed gauge", make_current=True)
    print(json.dumps(checks, indent=2))


if __name__ == "__main__":
    main()
