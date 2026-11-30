"""Check the final native deposition, including the independent tower and all six pad ties. — GPT-6.2 Astra"""
from pathlib import Path
import sys
import numpy as np
from design84 import h, OUT, HOLDER
from plate84 import digest, read, write
from audit82 import v
from beads82 import pad_perimeter


def inspect(folder):
    archive = folder / v.ARCHIVE
    frame = read(folder / "layout.frame.json")
    assert frame["layout_sha256"] == digest(folder / "layout.3mf")
    binding = frame["parts"][HOLDER]
    assert binding["source_sha256"] == digest(OUT / binding["source"])
    receipt = read(folder / "OP1-hinge.gcode.native.json")
    assert (
        receipt["archive_sha256"] == digest(archive)
        and receipt["return_code"] == 0
        and not receipt["plates"][0]["warning_message"]
    )
    v.audit(archive, folder / "layout.3mf", folder / "separation-and-machine.json", {HOLDER})
    bases = v.bases(archive)
    write(folder / "bases.json", bases)
    v.verify(bases, minimum_base_mm2={HOLDER: 500})
    all_layers = v.inspect(archive)
    write(folder / "layers.json", all_layers)
    assert not all_layers["native_support_moves"]
    points, labels = v.read_native(archive)
    frame = np.asarray(binding["assembly_to_machine"])
    r = points[:, 3:4] / 2 + 0.06
    lower = (points[:, :2] - r).min(axis=0)
    upper = (points[:, :2] + r).max(axis=0)
    edges = [*lower, *(180.0 - upper)]
    body = h.h22.read(OUT / binding["source"]).transform(frame[:3])
    normal = ~np.isin(points[:, 5], [i for i, s in enumerate(labels) if s in ("Skirt", "Prime tower")])
    own = points[normal]
    early = [own[np.isclose(own[:, 7], n)] for n in [0.2, 0.4]]
    ties = pad_perimeter(early, body, offset=0.35)
    roots = ties["layers"][0]["crossings"]
    assert len(roots) == 6 and len(ties["layers"]) == 2
    centres = np.array([c["midpoint_xy_mm"] for c in roots])
    groups = {i: [] for i in range(6)}
    for road in ties["layers"][1]["crossings"]:
        distance = np.linalg.norm(centres - road["midpoint_xy_mm"], axis=1)
        ix = int(np.argmin(distance))
        assert distance[ix] < 0.45, (road, distance)
        groups[ix].append(road["width_mm"])
    assert all(g and sum(g) < 1.20 for g in groups.values()) and all(c["width_mm"] < 1.20 for c in roots)
    ties["second_layer_road_widths_per_first_layer_tie"] = groups
    report = dict(
        archive_sha256=digest(archive),
        inset_from_all_bed_edges_mm=[round(float(vv), 3) for vv in edges],
        ties=ties,
    )
    assert min(edges) > 0
    write(folder / "bed-and-ties.json", report)
    print("base, edges, ties", bases["parts"], edges, ties["section_mm2"], flush=True)


if __name__ == "__main__":
    inspect(Path(sys.argv[1]))
