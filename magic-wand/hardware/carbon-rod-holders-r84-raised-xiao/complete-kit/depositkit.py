"""Compare every deposited line and arc with each owner's checked donor, including its breakaway feet. — GPT-6.2 Astra"""
from pathlib import Path
import sys
from xml.etree import ElementTree as ET
from zipfile import ZipFile

import numpy as np
from shapely import STRtree, points as point_geometry

import kit84 as k
from openings53 import read_native
from process83 import extract


def native(folder, wanted, delta):
    arc = folder / k.ARCHIVE
    with ZipFile(arc) as z:
        owners = {
            o.get("name"): int(o.get("identify_id"))
            for o in ET.fromstring(z.read("Metadata/slice_info.config"))
            .find("plate")
            .findall("object")
        }
    pts, labels = read_native(arc)
    types = np.isin(
        pts[:, 5],
        [i for i, n in enumerate(labels) if n not in ("Prime tower", "Skirt", "Brim")],
    )
    # Include the whole automatic keeper brim as a separate tested object. All other owners use manual pads.
    result = {}
    for n in wanted:
        pick = types if len(owners) == 1 else types & (pts[:, 6] == owners[n])
        rows = pts[pick][:, [0, 1, 3, 4, 7]].copy()
        rows[:, :2] -= np.asarray(delta[n])
        result[n] = rows
    if "XIAO_Near_Keeper" in wanted:
        rows = pts[pts[:, 5] == labels.index("Brim")][:, [0, 1, 3, 4, 7]].copy()
        rows[:, :2] -= np.asarray(delta["XIAO_Near_Keeper"])
        result["keeper_brim"] = rows
    return result


def unique_grid(rows):
    return np.unique(np.rint(rows[:, :4] * 1000).astype(np.int32), axis=0)


def deposited(a, b):
    coverage = []

    def levels(part):
        depth = np.rint(part[:, 4] * 5).astype(int)
        assert np.all(np.diff(depth) >= 0)
        return {
            int(depth[batch[0]]): unique_grid(part[batch])
            for batch in np.split(
                np.arange(len(depth)), np.where(np.diff(depth) != 0)[0] + 1
            )
        }

    aa, bb = levels(a), levels(b)
    assert set(aa) == set(bb) and len(aa) > 0
    for layer, reference in aa.items():
        sample = bb[layer]
        if np.array_equal(reference, sample):
            coverage.append([layer, 0.0, 0, len(reference)])
            continue

        def towards(left, right):
            # Compare all occupied centreline samples, including arcs, with bead radius and layer height.
            # The nearest centre bounds the occupied-radius change conservatively. — GPT-6.2 Astra
            tree = STRtree(point_geometry(right[:, :2]))
            (source, target), ds = tree.query_nearest(
                point_geometry(left[:, :2]), all_matches=False, return_distance=True
            )
            radius = np.maximum(0.0, (left[source, 2] - right[target, 2]) / 2)
            lift = np.abs(left[source, 3] - right[target, 3])
            return float(np.max(ds + radius + lift)) / 1000

        coverage.append(
            [
                layer,
                round(max(towards(reference, sample), towards(sample, reference)), 4),
                1,
                len(reference),
            ]
        )
    return dict(
        layers=len(aa),
        donor_samples=sum(c[3] for c in coverage),
        machine_registered_grid_mm=0.001,
        native_sample_step_mm=0.12,
        maximum_directed_sample_and_radius_delta_mm=max(c[1] for c in coverage),
        differences=[[c[0], c[1]] for c in coverage if c[2]],
    )


def compare(folder):
    dest = native(folder, k.PARTS, {n: row[1:] for n, row in k.PARTS.items()})
    process = extract(folder / k.ARCHIVE)
    owners = {}
    for group, donor in k.DONORS.items():
        selected = [n for n, v in k.PARTS.items() if v[0] == group]
        refs = native(donor, selected, {n: (0.0, 0.0) for n in selected})
        old = extract(donor / k.ARCHIVE)
        for name, reference in refs.items():
            if name != "keeper_brim":
                assert old["objects"][name] == process["objects"][name], name
            owners[name] = deposited(reference, dest.pop(name))
            owners[name]["donor_archive_sha256"] = k.digest(donor / k.ARCHIVE)
            print(
                name,
                owners[name]["maximum_directed_sample_and_radius_delta_mm"],
                flush=True,
            )
    assert not dest
    record = dict(archive_sha256=k.digest(folder / k.ARCHIVE), parts=owners)
    k.write(folder / "donor-deposition.json", record)
    return record


def match_reopened_holder(folder, donor_reopened):
    name = "XIAO_Rod_Holder"
    src = k.DONORS["raised"]
    donor_sha = k.digest(donor_reopened / k.ARCHIVE)
    assert (
        donor_sha
        == k.read(src / "reopened-OP1-hinge.gcode.native.json")["archive_sha256"]
    )
    group = {name: (0, 0)}
    before = native(donor_reopened, group, group)[name]
    after = native(folder, group, group)[name]
    qualified = deposited(before, after)
    k.write(
        folder / "wide-holder-roundtrip.json",
        dict(
            archive_sha256=k.digest(folder / k.ARCHIVE),
            donor_sha256=donor_sha,
            comparison=qualified,
        ),
    )
    print(
        "Reopened wide-holder donor registered difference",
        qualified["maximum_directed_sample_and_radius_delta_mm"],
        flush=True,
    )


if __name__ == "__main__":
    if sys.argv[1] == "--match-reopened-holder":
        match_reopened_holder(Path(sys.argv[2]), Path(sys.argv[3]))
    else:
        for name in sys.argv[1:]:
            compare(Path(name))
