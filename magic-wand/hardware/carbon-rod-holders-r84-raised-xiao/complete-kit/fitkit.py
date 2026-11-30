"""Check the assembled interfaces in each loose part's position on the new print. — GPT-6.2 Astra"""
from pathlib import Path
import sys
from xml.etree import ElementTree as ET
from zipfile import ZipFile
import numpy as np

import kit84 as k

sys.path.insert(0, str(k.HERE.parent))
import audit82
import plate78
import plate79
import routes80
import routes84
import sections84
import working83 as wired
from openings53 import check_routes, read_native
from kit84 import read, write, digest

v = audit82.v


def route_groups():
    from unittest.mock import patch

    shared = plate78.routes()
    moving = shared["Touch_Paddle"]
    # R79 deliberately removes the reused paddle. Compose its correction with the
    # same already-initialised predecessor that supplied the moving part. — GPT-6.2 Astra
    with patch.object(
        plate79.old,
        "routes",
        return_value={n: dict(rows) for n, rows in shared.items()},
    ):
        updated = plate79.routes()
    return updated["Key_Carrier"], moving


def solids(folder, shell, legal, carrier_routes, paddle_routes, xiao_routes):
    arc = folder / k.ARCHIVE
    frame = read(folder / "layout.frame.json")["parts"]
    poses = {n: np.asarray(row["assembly_to_machine"]) for n, row in frame.items()}
    points, labels = read_native(arc)

    def body(name):
        return wired.h.h22.read(k.EXPORTS / frame[name]["source"]).transform(
            poses[name][:3]
        )

    def near(name, margin):
        bounds = np.array(body(name).bounding_box()).reshape(2, 3)
        reach = margin + points[:, 3:4] / 2
        return points[
            np.all(
                (points[:, :3] >= bounds[0] - reach)
                & (points[:, :3] <= bounds[1] + reach),
                axis=1,
            )
        ]

    groups = {}

    def examine(name, spaces, local=None, suffix=""):
        samples = points if local is None else local
        rows = check_routes(spaces, poses[name], samples, labels)
        groups[name + suffix] = rows
        print(
            name + suffix,
            len(rows),
            [
                (n, len(r["obstructed_poses"]))
                for n, r in rows.items()
                if r["obstructed_poses"]
            ],
            flush=True,
        )

    examine("Key_Carrier", carrier_routes)
    examine("Touch_Paddle", paddle_routes)
    modern = routes80.routes()
    for n in ("DFR_Clip_Left", "DFR_Clip_Right", "DFR_Post_Bar"):
        examine(n, modern[n], near(n, 0.50) if n == "DFR_Post_Bar" else None)
    float_limits = read(audit82.OUT / "retainer82.json")["click"][
        "retainer_side_float_in_the_holder_mm"
    ]
    click = audit82.check(
        folder,
        points,
        labels,
        frame,
        [-float_limits["toward_minus_u"], float_limits["toward_plus_u"]],
    )
    groups.update(click.pop("parts"))
    print("OP1 travel and two pin clips", flush=True)
    examine("XIAO_Rod_Holder", xiao_routes)
    keeper = "XIAO_Near_Keeper"
    shifted = wired.IDENTITY.copy()
    shifted[1, 3] = 12.0
    gauges = wired.all_envelopes([wired.IDENTITY, shifted])
    stop = wired.h.box(-7.0, 1.7, -1.6, 2.55, 9.3, 12.95)
    spaces = {}
    for name, g in gauges.items():
        spaces[name] = [g]
        lifted = g.translate((0, 0, -0.82)) ^ stop
        if not lifted.is_empty():
            spaces[name + "_raised_tab"] = [lifted]
    local = near(keeper, 1.0)
    raw_keeper = check_routes(spaces, poses[keeper], local, labels)
    examine(keeper, spaces, local[local[:, 5] != labels.index("Brim")])
    cfg = wired.h.h22.C
    ro = cfg["conductor_od_mm"] / 2
    centre = cfg["centres_mm"]
    cable_gauges = {
        "rod_bore": wired.mf.CrossSection.circle(3.85, 100),
        "rod_slit": wired.h.h22.rect(-6, -3.6, -0.35, 0.35),
        "cable_slit": wired.h.h22.rect(centre, centre + 5.5, -ro, ro),
    }
    for num, xy in enumerate(wired.h.h22.wire_centres(), 1):
        cable_gauges["conductor_" + str(num)] = wired.mf.CrossSection.circle(
            ro, 48
        ).translate(xy)
    cable = "Cable_Clip_12_Wire"
    examine(
        cable,
        {
            n: [g.extrude(cfg["axial_width_mm"] + 0.3).translate((0, 0, -0.15))]
            for n, g in cable_gauges.items()
        },
        near(cable, 1.0),
    )
    record = dict(
        archive_sha256=digest(arc),
        parts=groups,
        keeper_before_peeling_brim=raw_keeper,
        click=click,
        source_shell_sha256=digest(shell),
        seated_pose_limits_sha256=digest(legal),
    )
    write(folder / "fit-kit.json", record)
    failed = [
        (n, g, len(row["obstructed_poses"]), row["obstructed_poses"][:1])
        for n, rows in groups.items()
        for g, row in rows.items()
        if row["obstructed_poses"]
    ]
    assert not failed, failed


if __name__ == "__main__":
    shell, legal, *folders = map(Path, sys.argv[1:])
    carrier, paddle = route_groups()
    xiao = routes84.routes(shell, read(legal))
    for folder in folders:
        solids(folder, shell, legal, carrier, paddle, xiao)
