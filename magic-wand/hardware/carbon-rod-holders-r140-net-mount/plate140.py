"""R140 offline slice. Retain the registered kit, transforms and working R139 settings."""
import os
from pathlib import Path
import sys
import numpy as np
import trimesh
from design140 import OUT, PRIOR, NEW, PART, LABEL, CREDIT, M, read, sha, r108, r110
from plate137 import feet, TIES, rounded, variant
from plate139 import (
    pair,
    metaval,
    unpack,
    write,
    save_frame,
    pose,
    export,
    reslice,
    checks,
    key_kit,
    CARRIER,
    FIXTURES as ALL_FIXTURES,
    PAD,
    CREDIT as PADDLE_CREDIT,
)
from plate139 import source, FITTINGS
from backing139 import LAYOUT as SOURCE

PLATE = OUT / "plate"
LAYOUT = PLATE / "layout.3mf"
KIT = "R140-Net-Mount-Key-Holder-A1-mini-PETG-print-only.3mf"
SCOPE = "keys"
MARK, PITCH = (0.0, 33.8, 0.8), 0.88
NAMES = key_kit.plan(NEW, scope=SCOPE)
FIXTURES = {k: v for k, v in ALL_FIXTURES.items() if k in NAMES}


def pads(shape: M) -> tuple[M, M]:
    """The full ring sits on the bed. Keep the old ties, clear both slide-on mouths."""
    base, tag = feet(shape)
    hole = M.cylinder(0.88, 6.48, 6.48, 120).translate((0, 0, -0.2))
    base = r110.on_grid(base - hole)
    tag += rounded(-19.5, 30.6, 19.5, 37.0, 0.8).extrude(0.8)
    args = dict(center=MARK, label=CREDIT, backing_mm=0.4, pitch=PITCH, depth=0.4)
    assert variant(tag, build="manufacturer", **args) is tag
    assert len(base.decompose()) == 1
    return base, r110.on_grid(variant(tag, build="development", **args))


def build(*, target=PLATE, names=NAMES, guide=NEW, label=LABEL, fixtures=FIXTURES,
          scope=SCOPE, revise_paddle=None, paddle_part=None, paddle_credit=PADDLE_CREDIT) -> Path:
    """Place the net mount and use either the fitted paddle or its replacement."""
    assert (revise_paddle is None) == (paddle_part is None)
    target.mkdir(exist_ok=True, parents=True)
    frame = read(SOURCE.with_suffix(".frame.json"))
    assert sha(SOURCE) == frame.pop("layout_sha256") and frame["guide"] == sha(PRIOR)
    assert frame["names"][: len(names)] == names and len(names) == len(key_kit.plan(guide, scope=scope))
    frame["names"] = names
    frame["parts"] = {name: frame["parts"][name] for name in names}
    data, mesh, cfg, bands = unpack(SOURCE)
    resources = mesh.find("{*}resources")
    plate, items = cfg.find("plate"), mesh.find("{*}build")
    keep = set()
    # Original daytime speeds for this set, including each locator. Keep
    # every painted region, per-height range, modifier and object transform.
    donors = {}
    for revision in {FITTINGS.get(k, (137,))[0] for k in names}:
        _, _, options, _ = unpack(source(revision))
        for part in options.findall("object"):
            name = metaval(part, "name")
            if name in names and revision == FITTINGS.get(name, (137,))[0]:
                donors[name] = part
    for index, (obj, item, inst) in enumerate(
        zip(cfg.findall("object"), list(items), plate.findall("model_instance"), strict=True), 1
    ):
        name = metaval(obj, "name")
        assert item.get("objectid") == obj.get("id") == metaval(inst, "object_id")
        if name not in names:
            cfg.remove(obj)
            items.remove(item)
            plate.remove(inst)
            bands.remove(bands.find(f"object[@id='{index}']"))
            continue
        keep.add(obj.get("id"))
        keep.update(p.get("id") for p in obj.findall("part"))
        for setting in list(obj.findall("metadata")):
            key = setting.get("key")
            if key.endswith("_speed"):
                original = donors[name].find(f"metadata[@key='{key}']")
                if original is None:
                    obj.remove(setting)
                else:
                    setting.set("value", original.get("value"))
    resources[:] = [node for node in resources if node.get("id") in keep]
    assert len(resources) == len(keep) and len(items) == len(names)
    obj = cfg.find("object")
    item = mesh.find("{*}build/{*}item")
    assert metaval(obj, "name") == CARRIER and obj.get("id") == item.get("objectid")
    row = frame["parts"][CARRIER]
    if revise_paddle is not None:
        revise_paddle(cfg, resources, items, frame)
    for key, entry in frame["parts"].items():
        src = (SOURCE.parent / entry["source"]).resolve(strict=True)
        assert sha(src) == entry["source_sha256"]
        if key == CARRIER:
            src = PART
        elif key == "Touch_Paddle" and paddle_part is not None:
            src = paddle_part
        entry.update(source=os.path.relpath(src, target), source_sha256=sha(src))
    mat = np.linalg.inv(pose(item)) @ row["assembly_to_machine"]
    body = r108.load(PART).transform(mat[:3])
    precise = r110.on_grid(r110.on_grid(body))
    assert abs(precise.volume() - body.volume()) < 0.003 and abs(precise.bounding_box()[2]) < 0.001
    assert len(precise.decompose()) == 1
    r110.tight(CARRIER, precise)
    for key, shape in zip(("1", "7100", "7101"), (precise, *pads(precise)), strict=True):
        meshdata = shape.to_mesh()
        trial = trimesh.Trimesh(meshdata.vert_properties[:, :3], meshdata.tri_verts, process=True)
        assert trial.is_volume and trial.is_watertight, key
        export(resources, obj, shape, key)
    pair.put(cfg.find("plate"), "plater_name", label)
    frame.pop("rod_entry_support")
    frame.update(
        guide=sha(guide),
        parent_layout_sha256=sha(SOURCE),
        development=dict(credit=paddle_credit, on=PAD, carrier=CREDIT),
    )
    row.update(donor_layout_sha256=sha(SOURCE))
    dst = write(target, data, mesh, cfg, bands, frame)
    save_frame(dst, frame)
    checks.NAMES = names
    checks.check_layout(dst, fixtures)
    return dst


if __name__ == "__main__":
    folder = Path(sys.argv[1])
    reslice(reslice(build(), folder / "primary"), folder / "reopened")
