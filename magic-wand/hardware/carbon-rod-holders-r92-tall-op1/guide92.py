"""Derive R92 service motion from the delivered R91 guide and unchanged PCB reference."""
from copy import deepcopy
from os.path import relpath
import json
import sys

import numpy as np

import design92 as d
import guide91 as prior
from spring_view87 import TRIANGLE
from register_assembly import register_assembly

ACTORS = ("rounded_locator", "connector_locator")


def transfer_catch():
    # The proven side catch is unmodified. Transfer only its measured vertex
    # displacements; fail if any moving R91 vertex was lost in the R92 mesh.
    before = prior.OUT / "models/key-carrier.stl"
    target = before.with_name("key-carrier-release.stl")

    def vertices(path):
        return np.frombuffer(path.read_bytes()[84:], dtype=TRIANGLE)[
            "vertices"
        ].reshape(-1, 3)

    old, moved = vertices(before), vertices(target)
    ids = np.any(old != moved, axis=1)
    old, pick = np.unique(old[ids], axis=0, return_index=True)
    delta = moved[ids][pick] - old
    raw = (d.MODELS / "key-carrier.stl").read_bytes()
    facets = np.frombuffer(raw[84:], dtype=TRIANGLE).copy()
    pts = facets["vertices"].reshape(-1, 3)
    in_box = np.flatnonzero(
        np.all(
            (pts >= old.min(axis=0) - 0.001) & (pts <= old.max(axis=0) + 0.001), axis=1
        )
    )
    roi = pts[in_box].copy()
    for point, shift in zip(old, delta):
        matches = np.linalg.norm(roi - point, axis=1) < 0.001
        assert matches.any(), point
        pts[in_box[matches]] = roi[matches] + shift
    # Binary STL includes its normal and two attribute bytes in every facet.
    # Flattening the strided vertex field can copy, so assign it back explicitly.
    facets["vertices"] = pts.reshape(-1, 3, 3)
    assert np.max(np.linalg.norm(pts[in_box] - roi, axis=1)) > 0.60
    xyz = facets["vertices"]
    normals = np.cross(xyz[:, 1] - xyz[:, 0], xyz[:, 2] - xyz[:, 0])
    facets["normal"] = normals / np.maximum(
        np.linalg.norm(normals, axis=1)[:, None], 1e-15
    )
    (d.MODELS / "key-carrier-release.stl").write_bytes(raw[:84] + facets.tobytes())


def reposition(frame):
    if "board" not in frame:
        return
    rise = frame["board"][11] - d.SEAT
    delta = prior.ROT[:, 1] * (d.straight_board_rise(rise) - d.base.lower_offset(rise))
    if np.linalg.norm(delta) < 1e-9:
        return
    for name in (*prior.ACTORS, "plug", "op1_wire", "op1_lead"):
        if name in frame:
            frame[name] = prior.packed(
                prior.translate(delta) @ prior.guide87.matrix(frame[name])
            )


def service_steps(module):
    start = module["steps"][0]["samples"][0]
    stationary = {k: start[k] for k in ("carrier", "rod") if k in start}
    steps = []
    for i, name in enumerate(ACTORS):
        frames = []
        for lift in np.linspace(10, 0, 41):
            frame = deepcopy(stationary)
            for fitted in ACTORS[:i]:
                frame[fitted] = frame["carrier"]
            place = prior.guide87.matrix(frame["carrier"])
            frame[name] = prior.packed(place @ prior.translate([0, 0, lift]))
            frames.append(frame)
        steps.append(
            dict(
                title=[
                    "Fit the tall rounded-end post",
                    "Fit the short connector-end post",
                ][i],
                duration=3.2,
                caption="Aim the flat towards the white connector. Press the post down until its shoulder rests in the shelf and the finger underneath catches the button.",
                samples=frames,
            )
        )
    return steps


def main(register=False):
    transfer_catch()
    oldfile = prior.OUT / "assembly-guide.json"
    guide = json.loads(oldfile.read_text())
    guide["revision"] = "R92"
    guide["modules"].pop("op1_comparator", None)
    guide["print_components"]["keys"] = [
        d.CARRIER,
        *d.NAMES,
        "DFR_Post_Bar",
        "DFR_Clip_Left",
        "DFR_Clip_Right",
        "Hinge_Pin",
        "Pin_Clip",
        "Pin_Clip_Spare",
    ]
    guide["optional_components"][
        "note"
    ] = "Reuse the R91 touch paddle. The two locating posts and all six required loose fittings are on the replacement plate."
    for name, module in guide["modules"].items():
        actors = module["actors"]
        for key, attrs in actors.items():
            for field in ("file", "morphFile"):
                if field in attrs:
                    if key == "carrier" and attrs[field].startswith(
                        "models/key-carrier"
                    ):
                        continue
                    attrs[field] = relpath((prior.OUT / attrs[field]).resolve(), d.OUT)
        if "carrier" not in actors:
            continue
        assert actors["carrier"]["file"] == "models/key-carrier.stl"
        module["status"] = "R92 · fit trial"
        for i, key in enumerate(ACTORS):
            actors[key] = dict(
                label=["Rounded-end post", "Connector-end post"][i],
                file="models/" + d.NAMES[i] + ".stl",
                color="#bf6351",
            )
        for step in module["steps"]:
            if step["title"] == prior.DOWN:
                step[
                    "caption"
                ] = "Keep the board level. Align the lower hole with the tall post first, then lower both holes together until the board rests on its ledges and the side catch closes."
            if step["title"] == prior.UP:
                step[
                    "caption"
                ] = "With the switch removed and the lead free, lift both board edges evenly until the board clears the tall post. The posts stay locked in the carrier."
            for frame in step["samples"]:
                if "carrier" in frame:
                    for key in ACTORS:
                        frame[key] = frame["carrier"]
                if "op1_barrels" in actors:
                    reposition(frame)
        if "op1_barrels" in actors:
            module["steps"][:0] = service_steps(module)
            for anno in module.get("annotations", []):
                for i, label in enumerate(("Rounded end", "Connector end")):
                    if anno.get("title", "").startswith(label):
                        anno["point"][2] = d.SEAT + d.HEIGHTS[i]
                        anno["actor"] = ACTORS[i]
    guide["sources"] = dict(
        r91_guide_sha256=prior.digest(oldfile),
        meshes_sha256={
            f: prior.digest(d.OUT / f)
            for f in sorted(
                {
                    a[k]
                    for mod in guide["modules"].values()
                    for a in mod["actors"].values()
                    for k in ("file", "morphFile")
                    if k in a
                }
            )
        },
    )
    out = d.OUT / "assembly-guide.json"
    out.write_text(json.dumps(guide, separators=(",", ":"), allow_nan=False) + "\n")
    if register:
        register_assembly(
            out,
            "r92",
            "R92 · tall OP1 locating posts",
            make_current=True,
            group_keys=True,
        )


if __name__ == "__main__":
    main("--register" in sys.argv)
