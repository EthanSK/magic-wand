"""Compose the R92 fixed carrier, two upright locators and six required loose fittings."""
from copy import deepcopy
import json
from os.path import relpath
import sys
from xml.etree import ElementTree as ET
from zipfile import ZIP_DEFLATED, ZipFile

import numpy as np

import design92 as d
import plate91 as old
from pathlib import Path

RETRY = old.HERE / "adhesion-retry/exports"
DONORS = {key: folder for key, folder in old.DONORS.items() if key != old.PADDLE}
NAMES = {d.CARRIER, *DONORS, *d.NAMES}
TITLE = "R92 tall OP1 posts and key holder"
ARCHIVE = old.ARCHIVE
PRINT = "R92-Tall-OP1-Posts-and-Key-Holder-A1-mini-PETG-print-only.3mf"


def paint_seams(resources):
    # Bambu's unsplit paint_seam facet tags encode ENFORCER=4, BLOCKER=8.
    # Constrain the actual wall starts to the recessed faces of each keyed
    # post. The final sliced path witness checks what Studio actually chose.
    for index, name in enumerate(d.NAMES):
        owner = next(o for o in resources if o.get("name") == name)
        mesh = owner.find(old.tag("mesh"))
        verts = np.array(
            [[float(v.get(k)) for k in "xyz"] for v in mesh.find(old.tag("vertices"))]
        )
        centre = np.array(d.EYES[index])
        count = 0
        for tri in mesh.find(old.tag("triangles")):
            ids = [int(tri.get(k)) for k in ("v1", "v2", "v3")]
            points = verts[ids]
            uv = points[:, :2] - centre
            if points[:, 2].max() < d.SEAT - d.BUTTON_Z - 0.3:
                continue
            in_groove = (
                abs(uv[:, 0]).max() < 0.69
                and uv[:, 1].min() > d.SEAM_FLATS[index] - 0.25
            )
            tri.set("paint_seam", "4" if in_groove else "8")
            count += int(in_groove)
        assert count >= 4, (name, count)


def build(folder):
    folder.mkdir(exist_ok=True, parents=True)
    target = folder / "layout.3mf"
    items = [
        dict(
            next(row for row in old.plate85.plate81.parts() if row["name"] == d.CARRIER)
        )
    ]
    items[0].update(
        source=d.MODELS / "key-carrier.stl", mesh_reference="models/key-carrier.stl"
    )
    for i, name in enumerate(d.NAMES):
        source = d.MODELS / (name + ".stl")
        local = np.eye(4)
        local[:3] = d.b.board_matrix()
        pose = np.linalg.inv(local)
        pose[2, 3] -= d.BUTTON_Z
        items.append(
            dict(
                name=name,
                source=source,
                mesh_reference=relpath(source, d.OUT),
                assembly_to_print=pose,
                bed_center=[112 + i * 16, 101],
                brim_mm=3.5,
                wall_settings={
                    "seam_position": "aligned",
                    "outer_wall_speed": "22",
                    "inner_wall_speed": "28",
                    "brim_object_gap": "0",
                },
            )
        )
    kit = old.plate85.plate82.plate80.kit
    kit.printer.write_layout(
        items,
        target,
        kit.kit64.kit63.plate.plate60.prior.p58.TOWER,
        TITLE,
        panel_builder=old.plate85.design81.panel_builder,
    )
    framepath = folder / "layout.frame.json"
    frame = old.read(framepath)
    with ZipFile(target) as draft, ZipFile(RETRY / "layout.3mf") as ref:
        files = {k: draft.read(k) for k in draft.namelist()}
        files[old.PROFILE] = ref.read(old.PROFILE)
        ref_ranges = ET.fromstring(ref.read(old.RANGES))
        ref_model = ET.fromstring(ref.read(old.MODEL))
        ref_config = ET.fromstring(ref.read(old.OPTIONS))
    model, config, ranges = (
        ET.fromstring(files[k]) for k in (old.MODEL, old.OPTIONS, old.RANGES)
    )
    resources, build = model.find(old.tag("resources")), model.find(old.tag("build"))
    paint_seams(resources)
    for name, donor in DONORS.items():
        record, _ = old.append_donor(name, donor, resources, build, config, ranges)
        record["source"] = relpath((old.OUT / record["source"]).resolve(), d.OUT)
        frame["parts"][name] = record

    # Exact successful retry bands follow the build indices, which changed when
    # the paddle and comparison gauge left the plate. Never copy ordinal IDs.
    def names(scene, settings):
        mapping = {
            o.get("id"): o.find("metadata[@key='name']").get("value")
            for o in settings.findall("object")
        }
        return {
            mapping[row.get("objectid")]: i
            for i, row in enumerate(scene.find(old.tag("build")), 1)
        }

    src, dst = names(ref_model, ref_config), names(model, config)
    ranges.clear()
    for name in {d.CARRIER, *DONORS}:
        for band in ref_ranges.findall(f"object[@id='{src[name]}']"):
            cp = deepcopy(band)
            cp.set("id", str(dst[name]))
            ranges.append(cp)
    old.value(config.find("plate"), "plater_name", TITLE)
    ET.register_namespace("", old.tag("")[1:-1])
    for key, node in ((old.MODEL, model), (old.OPTIONS, config), (old.RANGES, ranges)):
        files[key] = ET.tostring(node, encoding="utf-8", xml_declaration=True)
    with ZipFile(target, "w", ZIP_DEFLATED) as out:
        for k, data in files.items():
            out.writestr(k, data)
    frame["layout_sha256"] = old.digest(target)
    old.write(framepath, frame)
    old.plate85.embed(target)


if __name__ == "__main__":
    build(Path(sys.argv[1]))
