"""Rebuild only the early-layer speed settings of the released R91 kit."""
import argparse
from copy import deepcopy
from hashlib import sha256
import json
from os.path import relpath
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZipFile

HERE = Path(__file__).resolve().parent
OUT = HERE / "exports"
RELEASE = HERE.parent / "exports"
TITLE = "R91 adhesion retry - key holder and three OP1 fit tests"
MODEL = "3D/3dmodel.model"
OBJECTS = "Metadata/model_settings.config"
PROFILE = "Metadata/project_settings.config"
RANGES = "Metadata/layer_config_ranges.xml"
FIRST_SETTINGS = {"initial_layer_speed": ["15"], "initial_layer_infill_speed": ["20"]}
# The carrier's normal solid infill reaches 134.6 mm/s in layers two and three.
# Keep the same underlying lines while making the first 0.6 mm gentler for
# both large bases. Keep the low bridge speed and all cooling settings.
FOUNDATION_FEEDS = (
    "outer_wall_speed",
    "inner_wall_speed",
    "internal_solid_infill_speed",
    "sparse_infill_speed",
    "top_surface_speed",
    "gap_infill_speed",
    "overhang_2_4_speed",
    "overhang_3_4_speed",
)
BASES = ("Key_Carrier", "Touch_Paddle")
FOUNDATION_START = 0.2
FOUNDATION_END = 0.6


def digest(path):
    return sha256(path.read_bytes()).hexdigest()


def foundation_range(ranges, build_position):
    # Bambu maps layer bands by one-based BUILD POSITION, independently of
    # the internal resource ID on the nine named objects.
    owner = ranges.find(f"object[@id='{build_position}']")
    if owner is None:
        owner = ET.SubElement(ranges, "object", {"id": str(build_position)})
    intersecting = [
        row
        for row in owner.findall("range")
        if float(row.get("min_z")) < FOUNDATION_END
        and float(row.get("max_z")) > FOUNDATION_START
    ]
    if intersecting:
        assert len(intersecting) == 1
        previous = intersecting[0]
        assert float(previous.get("min_z")) == FOUNDATION_START
        assert float(previous.get("max_z")) > FOUNDATION_END
        band = deepcopy(previous)
        previous.set("min_z", str(FOUNDATION_END))
    else:
        band = ET.Element("range")
        ET.SubElement(band, "option", {"opt_key": "layer_height"}).text = "0.2"
    band.set("min_z", str(FOUNDATION_START))
    band.set("max_z", str(FOUNDATION_END))
    for name in FOUNDATION_FEEDS:
        option = band.find(f"option[@opt_key='{name}']")
        if option is None:
            option = ET.SubElement(band, "option", {"opt_key": name})
        option.text = str(min(25, int(option.text or 25)))
    owner.insert(0, band)


def write_json(path, value):
    path.write_text(json.dumps(value, indent=2, ensure_ascii=False) + "\n")


def build(folder=OUT):
    folder = folder.resolve()
    folder.mkdir(exist_ok=True, parents=True)
    baseline = RELEASE / "layout.3mf"
    frame = json.loads((RELEASE / "layout.frame.json").read_text())
    release = json.loads((RELEASE / "plate-review.json").read_text())
    assert digest(baseline) == release["layout_sha256"] == frame["layout_sha256"]
    target = folder / "layout.3mf"
    assert target.resolve() != baseline.resolve()
    with ZipFile(baseline) as before, ZipFile(target, "w") as after:
        config = ET.fromstring(before.read(OBJECTS))
        resources = ET.fromstring(before.read(MODEL))
        index = {
            row.get("objectid"): i
            for i, row in enumerate(resources.find("{*}build"), 1)
        }
        positions = {
            o.find("metadata[@key='name']").get("value"): index[o.get("id")]
            for o in config.findall("object")
        }
        assert set(positions) == set(frame["parts"]) and len(positions) == 9
        ranges = ET.fromstring(before.read(RANGES))
        for name in BASES:
            foundation_range(ranges, positions[name])
        config.find("plate/metadata[@key='plater_name']").set("value", TITLE)
        profile = json.loads(before.read(PROFILE))
        old = {k: profile[k] for k in FIRST_SETTINGS}
        assert old == {
            "initial_layer_speed": ["20"],
            "initial_layer_infill_speed": ["30"],
        }
        profile.update(FIRST_SETTINGS)
        replacements = {
            OBJECTS: ET.tostring(config, encoding="utf-8", xml_declaration=True),
            RANGES: ET.tostring(ranges, encoding="utf-8", xml_declaration=True),
            PROFILE: (
                json.dumps(profile, indent=4, ensure_ascii=False) + "\n"
            ).encode(),
        }
        for entry in before.infolist():
            after.writestr(
                entry, replacements.get(entry.filename, before.read(entry.filename))
            )
    with ZipFile(baseline) as before, ZipFile(target) as after:
        assert after.namelist() == before.namelist()
        assert {
            k for k in before.namelist() if before.read(k) != after.read(k)
        } == replacements.keys()
        geometry_hash = sha256(after.read(MODEL)).hexdigest()
    for part in frame["parts"].values():
        path = (RELEASE / part["source"]).resolve(strict=True)
        assert digest(path) == part["source_sha256"]
        part["source"] = relpath(path, folder)
    frame["layout_sha256"] = digest(target)
    write_json(folder / "layout.frame.json", frame)
    write_json(
        folder / "retry-settings.json",
        dict(
            original_layout_sha256=release["layout_sha256"],
            retry_layout_sha256=frame["layout_sha256"],
            geometry_member_sha256=geometry_hash,
            identical_meshes_and_plate_poses=9,
            changed_profile=FIRST_SETTINGS,
            foundation_layers=[2, 3],
            foundation_objects=list(BASES),
            foundation_feed_ceiling_mm_s=25,
            changed_layer_options=list(FOUNDATION_FEEDS),
            original_and_retry_nozzle_c=245,
            original_and_retry_textured_bed_c=60,
        ),
    )
    return target


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path, nargs="?", default=OUT)
    print(build(parser.parse_args().folder))
