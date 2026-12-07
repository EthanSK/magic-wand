"""One R97 wire-relieved XIAO holder and three unchanged R83 'slots' (keepers)."""
from copy import deepcopy
from hashlib import sha256
import json
import os
from pathlib import Path
import re
import shutil
import sys
from unittest.mock import patch
from xml.etree import ElementTree as ET
from zipfile import ZIP_DEFLATED, ZipFile

import numpy as np

HERE = Path(__file__).resolve().parent
OUT = HERE / "exports"
PUBLIC = OUT / "plate"
HOLDER = "XIAO_Rod_Holder"
KEEPER = "XIAO_Near_Keeper"
KEEPERS = (KEEPER, KEEPER + "_2", KEEPER + "_3")
NAMES = {HOLDER, *KEEPERS}
PRINT = "R97-XIAO-Holder-Three-Keepers-A1-mini-PETG-print-only.3mf"
TITLE = "R97 XIAO holder and three keepers"
R84 = HERE.parent / "carbon-rod-holders-r84-raised-xiao"
sys.path.insert(0, str(R84 / "complete-kit"))
for sibling in HERE.parent.glob("carbon-rod-holders-r*"):
    sys.path.append(str(sibling))
import plate94
import kit84 as kit
import check84kit
import fitkit
import routes84
import wiring83
import sections84
from plate84 import resource, decode, tag, read, write, digest, embed
from beads82 import deposited_layers, pad_perimeter

v = check84kit.v
d = routes84.d
SOURCE = OUT / (HOLDER + "-assembly.stl")


def main(folder: Path, shell: Path) -> None:
    reopened = folder / "reopened"
    if "--reuse-slices" not in sys.argv:
        layout = compose(folder)
        primary, _ = plate94.native.slice_file(folder, layout)
        reopened.mkdir(exist_ok=True)
        for name in ("layout.3mf", "layout.frame.json"):
            shutil.copyfile(folder / name, reopened / name)
        plate94.native.slice_file(reopened, primary)
    assert digest(shell) == "151e21639bbafdd5dc28b7d9c2d4f684b1cdd2dada1430d3089d2fab720a28d5"
    assert digest(folder / "layout.3mf") == digest(reopened / "layout.3mf")
    with patch.dict(routes84.top, {"D7_example": d7_example()}):
        spaces = routes84.routes(shell, read(d.OUT / "yaw-legal.json"))
    assert {"top_D8", "top_D7_example"} <= spaces.keys()
    # A clearance gauge for the wider passage, not a measurement of Ethan's splice.
    spaces["right_splice_window"] = [d.h.box(2.65, 10.15, -5, 5, 7.50, 10.15)]
    compare_windows(folder, spaces["right_splice_window"][0])
    reports = {}
    for label, directory in (("primary", folder), ("reopened", reopened)):
        print("Auditing", label, flush=True)
        reports[label] = check(directory, spaces)
    with patch.object(kit, "PRINT", PRINT), patch.object(kit, "PARTS", dict.fromkeys(NAMES)):
        check84kit.wrap(folder)
    write(folder / "review.json", dict(job=TITLE, parts=sorted(NAMES), checks=reports,
          shell_sha256=digest(shell), source_sha256=digest(SOURCE), print_sha256=digest(folder/PRINT),
          splice_measured=False, physical_fit_verified=False))
    for src, dst in ((folder, PUBLIC), (reopened, PUBLIC/"reopened")):
        dst.mkdir(parents=True, exist_ok=True)
        for name in src.glob("*.json"):
            if src == reopened and name.name == "layout.frame.json":
                continue
            shutil.copyfile(name, dst/name.name)
    for name in ("layout.3mf", kit.ARCHIVE, PRINT, "right-window.svg"):
        shutil.copyfile(folder/name, PUBLIC/name)
        assert digest(folder/name) == digest(PUBLIC/name)


def compose(folder: Path) -> Path:
    # Preserve the actual R84 wide foot donor and the keeper's slower bridge layers.
    with patch.object(kit, "PARTS", {n: kit.PARTS[n] for n in (HOLDER, KEEPER)}):
        kit.layout(folder)
    layout = folder / "layout.3mf"
    frame = read(layout.with_suffix(".frame.json"))
    parts = frame["parts"]
    with ZipFile(layout) as z:
        files = {k: z.read(k) for k in z.namelist()}
    model, config, ranges = [ET.fromstring(files[k]) for k in (kit.MODEL, kit.OPTIONS, kit.RANGES)]
    resources = model.find(tag("resources"))
    build = model.find(tag("build"))
    plate = config.find("plate")
    kit.value(plate, "plater_name", TITLE)
    options = json.loads(files["Metadata/project_settings.config"])
    options["prime_tower_brim_width"] = str(plate94.previous.TOWER_BRIM_MM)
    files["Metadata/project_settings.config"] = json.dumps(options, indent=2).encode()
    objects = {o.get("id"): o for o in resources}
    owners = {kit.owner_name(o): o for o in config.findall("object")}
    holder, keeper = list(build)
    assert holder.get("objectid") == owners[HOLDER].get("id")
    core, pads = objects[holder.get("objectid")].find(tag("components"))
    xf = np.asarray(parts[HOLDER]["assembly_to_machine"])
    xf[:3, 3] -= np.asarray(holder.get("transform").split()[9:], float)
    shape = d.h.h22.read(SOURCE).transform(xf[:3])
    original = objects[core.get("objectid")]
    foot = decode(objects[pads.get("objectid")])
    for mid in (.1, .3):
        bonds = lambda body: sorted(p.area() for p in (body.slice(mid) ^ foot.slice(mid)).decompose())
        assert len(bonds(shape)) == 6 and np.allclose(bonds(shape), bonds(decode(original)), atol=.004)
    resources.remove(original)
    resource(resources, tag, int(core.get("objectid")), HOLDER, shape)
    parts[HOLDER].update(source=os.path.relpath(SOURCE, PUBLIC), source_sha256=digest(SOURCE))
    assert digest(d.R83_KEEPER) == parts[KEEPER]["source_sha256"] == d.R83_KEEPER_SHA
    parts[KEEPER]["source"] = os.path.relpath(d.R83_KEEPER, PUBLIC)
    # Earlier keeper was loose beside its brim at finish. Keep the peel edge and narrow the gap by 0.05 mm.
    owners[KEEPER].find("metadata[@key='brim_object_gap']").set("value", "0.10")
    parent = objects[keeper.get("objectid")]
    assert len(parent.find(tag("components"))) == 1
    # Each keeper has its own native object, name, bridge settings and checks.
    for index, name in enumerate(KEEPERS[1:], 3):
        dx = -48 * (index - 2)
        new_id = str(max(int(a.get("id")) for a in resources) + 1)
        owner = deepcopy(owners[KEEPER])
        owner.set("id", new_id)
        owner.find("metadata[@key='name']").set("value", name)
        config.insert(index-1, owner)
        clone = deepcopy(parent)
        clone.set("id", new_id)
        clone.set("name", name)
        resources.append(clone)
        item = deepcopy(keeper)
        item.set("objectid", new_id)
        tf = item.get("transform").split()
        tf[9] = str(float(tf[9]) + dx)
        item.set("transform", " ".join(tf))
        build.append(item)
        inst = ET.SubElement(plate, "model_instance")
        for key, value in (("object_id", new_id), ("instance_id", "0"), ("identify_id", new_id)):
            ET.SubElement(inst, "metadata", key=key, value=value)
        band = deepcopy(ranges.find("object[@id='2']"))
        band.set("id", str(index))
        ranges.append(band)
        parts[name] = deepcopy(parts[KEEPER])
        parts[name]["assembly_to_machine"][0][3] += dx
    ET.register_namespace("", tag("")[1:-1])
    for key, tree in ((kit.MODEL, model), (kit.OPTIONS, config), (kit.RANGES, ranges)):
        files[key] = ET.tostring(tree, encoding="utf-8", xml_declaration=True)
    with ZipFile(layout, "w", ZIP_DEFLATED) as z:
        for name, data in files.items():
            z.writestr(name, data)
    write(layout.with_suffix(".frame.json"), frame)
    embed(layout)
    return layout


def d7_example() -> list:
    # R83 omitted D7. Add an independent outboard lane beside the existing D8 example,
    # without relabelling switch positions or claiming a measured solder/bend envelope.
    with patch.object(wiring83, "ACTIVE", wiring83.ACTIVE | {"D7"}):
        route = wiring83.routes()[0]["D7"]
    for i, (_, y, z) in enumerate(route[3:], 3):
        route[i] = (6.25, y, z)
    return route


def compare_windows(folder: Path, gauge) -> None:
    """Section both assembly meshes normal to USB at Y=0. Show actual frame with +X right."""
    old = d.h.h22.read(d.OUT / SOURCE.name)
    new = d.h.h22.read(SOURCE)
    frame = lambda shape: shape.rotate((-90, 0, 0)).slice(0)
    gauge_area = frame(gauge)
    assert (old ^ gauge).volume() > 0 and (new ^ gauge).volume() < 1e-5
    d7, d8 = [routes84.swept(line, [fitkit.wired.IDENTITY], include_float=False)
              for line in (d7_example(), routes84.top["D8"])]
    lead_gap = d7.min_gap(d8, 2.)
    assert lead_gap > .10
    rows = []
    svg = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1040 514" width="1040" height="514">',
           '<rect width="1040" height="514" fill="#121a23"/>',
           '<g font-family="Helvetica, sans-serif" fill="#f1f6fb">',
           '<text x="34" y="40" font-size="22">XIAO wire exit · looking toward USB</text>']
    for i, (label, shape) in enumerate((("R84", old), ("R97", new))):
        section = frame(shape)
        core = section ^ sections84.rectangle(0, 14, 8.49, 8.51)
        intervals = sorted([list(a.bounds()) for a in core.decompose()])
        gap = round(intervals[1][0] - intervals[0][2], 3)
        rows.append(dict(revision=label, at_z_mm=8.5, gap_mm=gap, intervals=intervals,
                         gauge_overlap_mm3=round((shape ^ gauge).volume(), 5)))
        svg.append(f'<text x="{34 + i*510}" y="83" font-size="20">{label} · {gap:.2f} mm clear at the latch foot</text>')
        svg.append(f'<g transform="translate({265+i*510} 383) scale(15 -15)">')
        for part, color in ((section, "#b2c6de"), (gauge_area, "#3dd2c5"), (section ^ gauge_area, "#ff825e")):
            path = " ".join("M " + " L ".join(f"{x:.4f} {y:.4f}" for x,y in poly) + " Z" for poly in part.to_polygons())
            svg.append(f'<path fill-rule="evenodd" fill="{color}" d="{path}"/>')
        svg.append('</g>')
    svg.extend(['<text x="34" y="487" font-size="16">Teal shows a 7.50 × 2.65 mm test section. Orange marks interference. The actual splice is unmeasured.</text>', '</g></svg>'])
    (folder / "right-window.svg").write_text("\n".join(svg))
    write(folder / "right-window.json", dict(sections=rows, D7_D8_example_gap_mm=lead_gap, D7_example_before_lift=d7_example(), gauge_bounds_mm=list(gauge.bounding_box()),
          old_sha256=digest(d.OUT/SOURCE.name), new_sha256=digest(SOURCE)))


def check(folder: Path, spaces: dict) -> dict:
    archive = folder / kit.ARCHIVE
    frame = read(folder / "layout.frame.json")
    receipt = read(archive.with_suffix(".native.json"))
    assert receipt["archive_sha256"] == digest(archive) and receipt["return_code"] == 0
    assert not receipt["plates"][0]["warning_message"]
    assert "got warnings:" not in (folder / "native/slice.log").read_text()
    assert frame["layout_sha256"] == digest(folder / "layout.3mf")
    assert set(frame["parts"]) == NAMES
    for row in frame["parts"].values():
        assert digest((PUBLIC/row["source"]).resolve()) == row["source_sha256"]
    with ZipFile(archive) as z:
        program = z.read("Metadata/plate_1.gcode")
        plate = ET.fromstring(z.read("Metadata/slice_info.config")).find("plate")
        owners = plate.findall("object")
        assert len(owners) == 4 and {o.get("name") for o in owners} == NAMES
        assert all(o.get("skipped") == "false" for o in owners)
        filament, = plate.findall("filament")
        assert filament.get("type") == "PETG" and filament.get("used_for_support") == "false"
        cfg = json.loads(z.read("Metadata/project_settings.config"))
        assert cfg["printer_model"] == "Bambu Lab A1 mini" and cfg["nozzle_diameter"] == ["0.4"]
        assert cfg["curr_bed_type"] == "Textured PEI Plate" and float(cfg["layer_height"]) == .2
    v.audit(archive, folder/"layout.3mf", folder/"separation-and-machine.json", NAMES)
    bases = v.bases(archive)
    write(folder/"bases.json", bases)
    assert set(bases["parts"]) == NAMES | {"wipe_tower"}
    v.verify(bases, minimum_base_mm2={HOLDER:1458, **dict.fromkeys(KEEPERS, 689), "wipe_tower":1200})
    assert bases["tower"]["minimum_other_part_gap_first_two_layers_mm"] > 3
    layers = v.inspect(archive)
    write(folder/"layers.json", layers)
    assert set(layers["parts"]) == NAMES and not layers["native_support_moves"]
    assert all(not r["completely_unsupported_starts"] for r in layers["parts"].values())
    print("Checking structural sections", flush=True)
    with patch.object(sections84.d, "OUT", OUT):
        sections84.inspect(folder)
    print("Checking working spaces", flush=True)
    routes84.check(folder, spaces)
    interfaces = fittings(folder, frame["parts"])
    write(folder/"interfaces.json", interfaces)
    return dict(archive_sha256=digest(archive), gcode_sha256=sha256(program).hexdigest(),
                filament=filament.attrib, holder_routes=len(spaces), minimum_gap_mm=bases["minimum_base_gap_mm"],
                keeper_routes={k: len(interfaces[k]["routes"]) for k in KEEPERS},
                proofs={f.name:digest(f) for f in folder.glob("*.json") if f.name not in ("review.json","print-only.json","layout.frame.json")})


def fittings(folder: Path, frames: dict) -> dict:
    archive = folder/kit.ARCHIVE
    early = deposited_layers(archive, 16)
    points, labels = fitkit.read_native(archive)
    holder = d.h.h22.read(SOURCE).transform(np.asarray(frames[HOLDER]["assembly_to_machine"])[:3])
    ties = pad_perimeter(early[HOLDER][:2], holder, offset=.35)
    assert 1.9 < ties["section_mm2"] < 2.4 and len(ties["layers"][0]["crossings"]) == 6
    result = dict(archive_sha256=digest(archive), holder_ties=ties)
    shifted = fitkit.wired.IDENTITY.copy()
    shifted[1,3] = 12.
    stop = d.h.box(-7.,1.7,-1.6,2.55,9.3,12.95)
    spaces = {}
    gauges = fitkit.wired.all_envelopes([fitkit.wired.IDENTITY,shifted])
    gauges["D7_example"] = routes84.swept(d7_example(), [fitkit.wired.IDENTITY, shifted])
    for name, g in gauges.items():
        spaces[name] = [g]
        lifted = g.translate((0,0,-.82)) ^ stop
        if not lifted.is_empty():
            spaces[name+"_raised_tab"] = [lifted]
    donor = read(kit.DONORS["fittings"]/"wired-routes.json")
    for name in KEEPERS:
        pose = np.asarray(frames[name]["assembly_to_machine"])
        body = d.h.h22.read(d.R83_KEEPER).transform(pose[:3])
        bounds = np.asarray(body.bounding_box()).reshape(2,3)
        reach = 1. + points[:,3:4]/2
        local = points[np.all((points[:,:3]>=bounds[0]-reach)&(points[:,:3]<=bounds[1]+reach),axis=1)]
        peeled = fitkit.check_routes(spaces,pose,local[local[:,5]!=labels.index("Brim")],labels)
        assert all(not r["obstructed_poses"] for r in peeled.values()), peeled
        records = fitkit.wired.weld_sections(early[name],pose)
        neck = fitkit.wired.paw_neck(early[name],pose)
        for side, rows in records.items():
            assert all(abs(a["area_mm2"]-b["area_mm2"]) < .05 for a,b in zip(rows,donor["keeper_shoulder_welds"][side],strict=True))
        assert all(abs(a["deposited_section_mm2"]-b["deposited_section_mm2"]) < .04 for a,b in zip(neck,donor["right_paw_neck"],strict=True))
        bridges, overlaps = keeper_bridge(folder,archive,name)
        result[name] = dict(routes=peeled, welds=records, neck=neck, bridges=bridges, overlaps=overlaps)
    return result


def keeper_bridge(folder: Path, arc: Path, keeper: str) -> tuple[list, list]:
    current=kit.read(folder/"layers.json")["parts"]
    with ZipFile(arc) as native:
        lines = native.read("Metadata/plate_1.gcode").decode().splitlines()
    flags = current[keeper]["runs_requiring_review"]
    assert len(flags)==5 and all(r["two_anchors"] and r["layer"]==9 and r["mm"]<=12.65 for r in flags), flags
    wanted = {
        i
        for row in current[keeper]["runs_requiring_review"]
        if row["mm"] > 5
        for i in row["gcode_lines"]
    }
    records = []
    fan = 0.0
    speed = None
    width = None
    feature = None
    for i, line in enumerate(lines, 1):
        if line.startswith("; LINE_WIDTH:"):
            width = float(line.split(":")[1])
        if line.startswith("; FEATURE:"):
            feature = line.split(":")[1].strip()
        if line.startswith("M106 "):
            channel = re.search(r"\bP(\d+)", line)
            pwm = re.search(r"\bS([\d.]+)", line)
            if (not channel or channel.group(1) == "1") and pwm:
                fan = float(pwm.group(1))
        elif line.strip() == "M107":
            fan = 0.0
        if line.startswith(("G0 ", "G1 ", "G2 ", "G3 ")):
            field = re.search(r"\bF([\d.]+)", line)
            if field:
                speed = float(field.group(1)) / 60.0
        if i in wanted:
            records.append(
                dict(
                    line=i,
                    speed_mm_s=speed,
                    fan_pwm=fan,
                    width_mm=width,
                    feature=feature,
                )
            )
    assert len(records) == len(wanted) == 5 and all(
        row["speed_mm_s"] <= 16.01 for row in records
    )
    spans = {
        row["gcode_lines"][0]: row
        for row in current[keeper]["runs_requiring_review"]
        if row["mm"] > 5
    }
    walls = [r for r in records if r["feature"] == "Overhang wall"]
    (fill,) = [r for r in records if r["feature"] == "Gap infill"]
    assert (
        len(walls) == 4
        and all(w["fan_pwm"] == 255 for w in walls)
        and fill["fan_pwm"] >= 127.5
    )
    centre = spans[fill["line"]]
    fy = centre["midpoint_machine_xy"][1]
    sides = []
    for sign in (-1, 1):
        choices = [
            w
            for w in walls
            if w["line"] < fill["line"]
            and sign * (spans[w["line"]]["midpoint_machine_xy"][1] - fy) > 0
        ]
        wall = min(
            choices, key=lambda w: abs(spans[w["line"]]["midpoint_machine_xy"][1] - fy)
        )
        laid = spans[wall["line"]]
        overlap = (fill["width_mm"] + wall["width_mm"]) / 2 - abs(
            laid["midpoint_machine_xy"][1] - fy
        )
        assert (
            overlap >= 0.04
            and laid["extent_machine_xy"][0] <= centre["extent_machine_xy"][0]
            and laid["extent_machine_xy"][2] >= centre["extent_machine_xy"][2]
        )
        sides.append(round(overlap, 4))
    return records,sides


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]))
