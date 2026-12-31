"""Check the disposable four-corner braces, permanent matches, and both slices."""
import sys
from braced146 import PLATE, FILE
from pathlib import Path
from zipfile import ZipFile
from hashlib import sha256
from xml.etree import ElementTree as ET
from scipy.ndimage import label
import numpy as np, json
import plate146 as p
import audit146 as a
from plate146 import read, sha, checks, key_kit
from audit136 import program, save
from audit146 import verify118, clearances, inspect_layers, count


def audit(work):
    d = PLATE
    layout = d / "layout.3mf"
    f = read(layout.with_suffix(".frame.json"))
    guide = p.PRIOR
    names = key_kit.plan(guide, scope="keyboard")
    assert names == f["names"] == ["Keyboard_Mount", "Wand_Ball"]
    assert (
        f["layout_sha256"] == sha(layout)
        and f["guide"] == sha(guide) == read(guide.parent / "geometry145.json")["guide"]
    )
    for name in names:
        part = f["parts"][name]
        assert (
            sha(d / part["source"])
            == part["source_sha256"]
            == read(guide.parent / "geometry145.json")["parts"][name]["printed"][
                "sha256"
            ]
        )
    checks.NAMES = verify118.NAMES = names
    cfg = checks.check_layout(layout)
    motion = verify118.motion_settings(layout)
    record = dict(
        guide=sha(guide),
        layout=sha(layout),
        physical_fit_verified=False,
        parts=names,
        frame=f,
    )
    for k in ["primary", "reopened"]:
        folder = work / k
        src = folder / "Complete.gcode.3mf"
        native = read(src.with_suffix(".native.json"))
        assert (
            native["return_code"] == 0
            and native["archive_sha256"] == sha(src)
            and len(native["plates"]) == 1
            and not native["plates"][0]["warning_message"]
        )
        kit = key_kit.check(guide, [src], scope="keyboard")
        assert verify118.motion_settings(src, motion["profile"]) == motion
        with ZipFile(src) as archive:
            assert archive.testzip() is None
            raw = archive.read("Metadata/plate_1.gcode")
            xml = ET.fromstring(archive.read("Metadata/slice_info.config"))
            for n in ("plate_1.png", "top_1.png"):
                (folder / n).write_bytes(archive.read("Metadata/" + n))
            conf = json.loads(archive.read(checks.PROFILE))
            for key in (
                "printer_model",
                "nozzle_diameter",
                "filament_type",
                "filament_colour",
                "curr_bed_type",
                "enable_prime_tower",
                "timelapse_type",
                "nozzle_temperature",
                "textured_plate_temp",
            ):
                assert conf[key] == cfg[key], key
        assert cfg["printer_model"] == "Bambu Lab A1 mini" and cfg[
            "nozzle_diameter"
        ] == ["0.4"]
        assert cfg["curr_bed_type"] == "Textured PEI Plate" and cfg[
            "filament_type"
        ] == ["PETG"]
        assert cfg["nozzle_temperature"] == ["245"] and cfg["textured_plate_temp"] == [
            "60"
        ]
        checks.native_plate(xml, names)
        text, ids = program(src)
        assert list(ids) == names
        v, roles, _ = checks.q.extrusion_points(text, 0.05)
        print(k, ids, roles, flush=True)
        prime = v[:, 5] == roles.index("Prime tower")
        assert (v[:, :2] - v[:, 3:4] / 2).min() > 0 and (
            v[:, :2] + v[:, 3:4] / 2
        ).max() < 180
        assert set(v[prime, 7]) == set(v[:, 7]) and len(np.unique(v[:, 7])) == 445
        checks.audit(src, layout, folder / "machine.json", expected=set(names))
        machine = read(folder / "machine.json")
        assert (
            machine["machine"]["passed"]
            and machine["archive_sha256"] == sha(src)
            and set(machine["parts"]) == set(names)
        )
        tower = checks.measure(src)
        assert tower["minimum_other_part_gap_first_two_layers_mm"] > 2 and not any(
            j["unbacked_islands"] for j in tower["root_joints"]
        )
        sections = {}
        limits = []
        for name in names:
            rows = v[(v[:, 6] == ids[name]) & ~prime].astype(float)
            assert not any(
                role.startswith("Support") and (rows[:, 5] == i).any()
                for i, role in enumerate(roles)
            )
            lo = (rows[:, :2] - rows[:, 3:4] / 2).min(0)
            hi = (rows[:, :2] + rows[:, 3:4] / 2).max(0)
            print(name, lo, hi)
            assert min(lo.min(), (180 - hi).min()) > 6
            limits.append([lo, hi])
            stats = checks.footprint_stats(rows, roles)
            print("Foot", str(stats)[:340], flush=True)
            assert not stats["floating"] and stats["second_layer_join_mm2"] > 15
            actual = a.material(rows, roles, ids[name])
            spec = f["parts"][name].copy()
            if name == "Wand_Ball":
                spec.update(
                    source=spec["checked_source"],
                    source_sha256=spec["checked_source_sha256"],
                )
            sec = inspect_layers(actual, spec, folder / (name + ".png"), plate=d)
            if name == "Keyboard_Mount":
                sec["contact"] = a.contact(
                    name, actual, rows[rows[:, 5] == roles.index("Brim")], roles, folder
                )
                assert sec["contact"]["on_plate"]["rigid_tip_y_m_s2"] > 1.8
            else:
                assert (
                    stats["contact_mm2"] > 1850
                    and stats["second_layer_join_mm2"] > 1800
                    and stats["layers"] == 160
                )
                with np.load(folder / "Wand_Ball.npz") as z:
                    masks = z["occupancy"]
                    o = z["origin"]
                    grid = checks.GRID
                    Y, X = np.indices(masks.shape[1:]) * grid
                    X += o[0] - 128
                    Y += o[1] - 84
                    middle = np.hypot(X, Y) < 8.38
                    cnt = [label(s)[1] for s in masks]
                    print(
                        "Islands L1-120",
                        [
                            (i + 1, n)
                            for i, n in enumerate(cnt)
                            if i == 0 or cnt[i - 1] != n
                        ],
                    )
                    assert (
                        cnt[0] == 1
                        and all(i == 5 for i in cnt[2:98])
                        and cnt[103:106] == [1] * 3
                        and cnt[110] == 2
                        and label(masks)[1] == 1
                    )
                    area = np.array(
                        [
                            (s & t & middle).sum() * grid**2
                            for s, t in zip(masks[1:90], masks[:89])
                        ]
                    )
                    print("Actual central section", area.min(), area.argmin() + 2)
                    assert area.min() >= 31.59
                    ties = []
                    for sx in [-1, 1]:
                        for sy in [-1, 1]:
                            window = (sx * X > 3.2) & (sy * Y > 7.8)
                            area = np.array(
                                [
                                    (s & t & window).sum() * grid**2
                                    for s, t in zip(masks[2:110], masks[1:109])
                                ]
                            )
                            ties.append(round(float(area.min()), 3))
                    print("Min outer braces", ties)
                    assert min(ties) > 1.0
                    sec.update(tie_minimums=ties)
            sec.update(foot=stats)
            sections[name] = sec
            print(name, str(sec)[:450], flush=True)
        gap = limits[1][0][0] - limits[0][1][0]
        assert gap > 6
        interfaces = clearances(folder, layout=layout)
        print(interfaces, flush=True)
        assert interfaces["Wand_Ball"]["neck_min_join_mm2"] >= 31.59
        rates = a.printed_speeds(src)
        narrow = a.neck_fill(src)
        record[k] = dict(
            archive=sha(src),
            gcode_sha256=sha256(raw).hexdigest(),
            gap=float(gap),
            sections=sections,
            interfaces=interfaces,
            wall_speeds=rates,
            neck=narrow,
            tower=tower,
            tower_layers=445,
            machine=machine,
            native=native,
            kit=kit,
            filament=count(src),
        )
        save(folder / "assessment.json", record[k])
    for name in names:
        for field in ["contact_mm2", "second_layer_join_mm2", "with_brim_mm2"]:
            q, r = [
                record[k]["sections"][name]["foot"][field]
                for k in ("primary", "reopened")
            ]
            assert abs(q - r) < max(0.5, 0.02 * q)
    assert (
        abs(
            record["primary"]["filament"]["model_g"]
            - record["reopened"]["filament"]["model_g"]
        )
        < 0.05
    )
    save(d / "checks.json", record)
    out = checks.package(
        work / "primary/Complete.gcode.3mf",
        d / FILE,
        set(names),
        [d / "checks.json", layout.with_suffix(".frame.json")],
    )
    assert sha(out) == read(d / "print-only.json")["sha256"]
    with ZipFile(out) as z:
        assert z.testzip() is None
        assert (
            sha256(z.read("Metadata/plate_1.gcode")).hexdigest()
            == record["primary"]["gcode_sha256"]
        )
    save(d / "kit.json", key_kit.check(guide, [out], scope="keyboard"))
    print("Qualified", sha(out))


if __name__ == "__main__":
    audit(Path(sys.argv[1]))
