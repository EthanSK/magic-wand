"""Compose the complete sliderless key kit and three-station OP1 fit gauge."""
import argparse
from copy import deepcopy
import json
from os.path import relpath
from pathlib import Path
import sys
from xml.etree import ElementTree as ET
from zipfile import ZIP_DEFLATED, ZipFile

import numpy as np
from gauge91 import PART_NAME as GAUGE

HERE = Path(__file__).resolve().parent
OUT = HERE / "exports"
HARDWARE = HERE.parent
R84 = HARDWARE / "carbon-rod-holders-r84-raised-xiao/key-kit/exports"
R85 = HARDWARE / "carbon-rod-holders-r85-strong-retainer/exports"
R87 = HARDWARE / "carbon-rod-holders-r87-friction-op1/exports"
sys.path.insert(0, str(R85.parent))
import plate85
from plate52 import digest, tag, value

CARRIER = "Key_Carrier"
PADDLE = "Touch_Paddle"
CARRIER_SOURCE = OUT / "models/key-carrier.stl"
GAUGE_SOURCE = OUT / "op1-fit-comparator.stl"
DONORS = {
    PADDLE: R85,
    "DFR_Post_Bar": R84,
    "DFR_Clip_Left": R84,
    "DFR_Clip_Right": R84,
    "Hinge_Pin": R84,
    "Pin_Clip": R84,
    "Pin_Clip_Spare": R84,
}
NAMES = {CARRIER, GAUGE, *DONORS}
TITLE = "R91 complete key holder and three OP1 fit tests"
ARCHIVE = "OP1-hinge.gcode.3mf"
PRINT = "R91-Complete-Key-Holder-and-OP1-Fit-Tests-A1-mini-PETG-print-only.3mf"
MODEL = "3D/3dmodel.model"
OPTIONS = "Metadata/model_settings.config"
RANGES = "Metadata/layer_config_ranges.xml"
PROFILE = "Metadata/project_settings.config"


def read(path):
    return json.loads(path.read_text())


def write(path, data):
    path.write_text(json.dumps(data, indent=2) + "\n")


def named_object(config, name):
    return next(
        o
        for o in config.findall("object")
        if o.find("metadata[@key='name']").get("value") == name
    )


def append_donor(name, directory, resources, build, config, ranges):
    archive = directory / "layout.3mf"
    frame_file = archive.with_suffix(".frame.json")
    donor_frame = read(frame_file)
    assert donor_frame["layout_sha256"] == digest(archive)
    with ZipFile(archive) as donor:
        model, settings, bands = (
            ET.fromstring(donor.read(key)) for key in (MODEL, OPTIONS, RANGES)
        )
    owner = named_object(settings, name)
    owner_id = owner.get("id")
    build_index, instance = next(
        (i, item)
        for i, item in enumerate(model.find(tag("build")), 1)
        if item.get("objectid") == owner_id
    )
    item_index = len(build) + 1
    models = {item.get("id"): item for item in model.find(tag("resources"))}
    parent = models[owner_id]
    next_id = 1 + max(int(item.get("id")) for item in resources)
    remap = {}
    for component in parent.find(tag("components")):
        previous_id = component.get("objectid")
        child = models[previous_id]
        assert child.find(tag("mesh")) is not None
        new_id = str(next_id)
        next_id += 1
        remap[previous_id] = new_id
        child.set("id", new_id)
        component.set("objectid", new_id)
        resources.append(child)
    for part in owner.findall("part"):
        part.set("id", remap[part.get("id")])
    new_id = str(next_id)
    parent.set("id", new_id)
    owner.set("id", new_id)
    instance.set("objectid", new_id)
    resources.append(parent)
    config.insert(len(config.findall("object")), owner)
    build.append(instance)
    inst = ET.SubElement(config.find("plate"), "model_instance")
    for key, val in (("object_id", new_id), ("instance_id", "0"), ("identify_id", new_id)):
        ET.SubElement(inst, "metadata", key=key, value=val)
    for band in bands.findall(f"object[@id='{build_index}']"):
        band.set("id", str(item_index))
        ranges.append(band)
    frame = deepcopy(donor_frame["parts"][name])
    source = directory / frame["source"]
    assert digest(source) == frame["source_sha256"]
    frame["source"] = relpath(source, OUT)
    return frame, donor_frame["layout_sha256"]


def layout(folder):
    folder.mkdir(parents=True, exist_ok=True)
    carrier = dict(next(row for row in plate85.plate81.parts() if row["name"] == CARRIER))
    carrier.update(source=CARRIER_SOURCE, mesh_reference=relpath(CARRIER_SOURCE, OUT))
    gauge = dict(
        name=GAUGE,
        source=GAUGE_SOURCE,
        mesh_reference=relpath(GAUGE_SOURCE, OUT),
        assembly_to_print=np.eye(4),
        bed_center=[124, 101.05],
        brim_mm=0,
        wall_settings={"brim_type": "no_brim"},
    )
    kit = plate85.plate82.plate80.kit
    target = folder / "layout.3mf"
    kit.printer.write_layout(
        [carrier, gauge],
        target,
        kit.kit64.kit63.plate.plate60.prior.p58.TOWER,
        TITLE,
        panel_builder=plate85.design81.panel_builder,
    )
    frame_path = target.with_suffix(".frame.json")
    frame = read(frame_path)
    with ZipFile(target) as draft, ZipFile(R87 / target.name) as reference:
        files = {key: draft.read(key) for key in draft.namelist()}
        files[PROFILE] = reference.read(PROFILE)
    model, config, ranges = (ET.fromstring(files[key]) for key in (MODEL, OPTIONS, RANGES))
    resources, build = model.find(tag("resources")), model.find(tag("build"))
    frame["donor_layout_sha256"] = {}
    for name, donor in DONORS.items():
        row, sha = append_donor(name, donor, resources, build, config, ranges)
        frame["parts"][name] = row
        frame["donor_layout_sha256"][
            donor.parent.parent.name if donor == R84 else donor.parent.name
        ] = sha
    assert set(frame["parts"]) == NAMES
    value(config.find("plate"), "plater_name", TITLE)
    ET.register_namespace("", tag("")[1:-1])
    for key, node in ((MODEL, model), (OPTIONS, config), (RANGES, ranges)):
        files[key] = ET.tostring(node, encoding="utf-8", xml_declaration=True)
    with ZipFile(target, "w", ZIP_DEFLATED) as archive:
        for key, data in files.items():
            archive.writestr(key, data)
    frame["layout_sha256"] = digest(target)
    write(frame_path, frame)
    plate85.embed(target)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    layout(parser.parse_args().folder)
