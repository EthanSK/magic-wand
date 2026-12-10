"""Match each requested physical object exactly once, including in native build instances."""
from collections import Counter

CHANGED = {
    "Key_Carrier": "key-carrier.stl",
    "Touch_Paddle": "Touch_Paddle-assembly.stl",
    "Lift_Stop_Bar": "Lift_Stop_Bar-assembly.stl",
}
LOOSE = (
    "Hinge_Pin",
    "Pin_Clip",
    "Pin_Clip_Spare",
    "DFR_Post_Bar",
    "DFR_Clip_Left",
    "DFR_Clip_Right",
)
EXPECTED = tuple(CHANGED) + LOOSE


def same(items, expected, label):
    rows = Counter(items)
    wanted = Counter(expected)
    if rows != wanted:
        raise ValueError(
            f"{label}: missing {dict(wanted-rows)}, extra {dict(rows-wanted)}"
        )


def metaval(el, k):
    node = el.find(f"metadata[@key='{k}']")
    if node is None:
        raise ValueError(f"Missing native object metadata {k!r}")
    return node.get("value")


def inventory(model, options, profile, expected=EXPECTED, carrier_print_tools=()):
    ns = model.tag.partition("}")[0] + "}"
    owners = {o.get("id"): o for o in options.findall("object")}
    same(
        (metaval(o, "name") for o in owners.values()), expected, "physical object list"
    )
    build = list(model.find(ns + "build"))
    if any(it.get("printable", "1") != "1" for it in build):
        raise ValueError("A required object is disabled")
    same((it.get("objectid") for it in build), owners.keys(), "build instances")
    plates = options.findall("plate")
    if len(plates) != 1:
        raise ValueError(f"Expected one build plate; found {len(plates)}")
    same(
        (metaval(i, "object_id") for i in plates[0].findall("model_instance")),
        owners.keys(),
        "plate instances",
    )
    resources = {
        r.get("id"): r for r in model.find(ns + "resources") if r.tag == ns + "object"
    }
    for oid, o in owners.items():
        name = metaval(o, "name")
        normals = o.findall("part[@subtype='normal_part']")
        same(
            (metaval(it, "name") for it in normals),
            [name, *(carrier_print_tools if name == "Key_Carrier" else ())],
            name + " printable bodies",
        )
        parts = o.findall("part")
        if any(
            it.get("subtype")
            not in (
                "normal_part",
                "modifier_part",
                "support_enforcer",
                "support_blocker",
            )
            for it in parts
        ):
            raise ValueError(f"Unexpected volume kind on {name}")
        same(
            (it.get("objectid") for it in resources[oid].find(ns + "components")),
            [it.get("id") for it in parts],
            name + " component references",
        )
    if profile.get("enable_prime_tower") != "1" or profile.get("timelapse_type") != "1":
        raise ValueError("Missing native Smooth timelapse and tower configuration")
    # The tower comes from the single existing material and native Smooth setting. An
    # accessory/test object or an extra build instance to force a tower cannot pass above.
    return tuple(expected)


def native_plate(xml, expected=EXPECTED):
    plates = xml.findall("plate")
    if len(plates) != 1:
        raise ValueError("Expected one actual sliced plate")
    slices = plates[0].findall("object")
    same((o.get("name") for o in slices), expected, "native slicer actual objects")
    labels = [o.get("identify_id") for o in slices]
    if len(set(labels)) != len(labels):
        raise ValueError("Reused native object identifiers")
    return labels
