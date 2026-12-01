"""Maximum commanded extrusion speed by paddle feature after the first layer."""
from zipfile import ZipFile
from xml.etree import ElementTree as ET
from collections import defaultdict


def paddle_feeds(path):
    with ZipFile(path) as z:
        ids = {
            s.get("name"): int(s.get("identify_id"))
            for s in ET.fromstring(z.read("Metadata/slice_info.config"))
            .find("plate")
            .findall("object")
        }
        target = ids["Touch_Paddle"]
        feed = layer = 0
        owner = 0
        feature = ""
        highs = defaultdict(float)
        for raw in z.open("Metadata/plate_1.gcode"):
            s = raw.decode().strip()
            if s.startswith("; start printing object, unique label id:"):
                owner = int(s.split(":")[-1])
                continue
            if s.startswith("; stop printing object"):
                owner = 0
                continue
            if s.startswith("; FEATURE:"):
                feature = s.split(": ")[-1]
                continue
            if s.startswith("; CHANGE_LAYER") or s.startswith(";LAYER_CHANGE"):
                layer += 1
                continue
            code = s.split(";")[0].split()
            if not code or code[0] not in ("G0", "G1", "G2", "G3"):
                continue
            vals = {w[0]: float(w[1:]) for w in code[1:] if w[0] in "FEIXY"}
            feed = vals.get("F", feed)
            if (
                owner == target
                and layer > 1
                and vals.get("E", 0) > 0
                and any(k in vals for k in "XYI")
            ):
                highs[feature] = max(highs[feature], feed / 60)
    return {k: round(v, 2) for k, v in highs.items()}
