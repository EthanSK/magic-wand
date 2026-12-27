"""Compose Sense semantic roles from wand.json and the measured physical key map.

Firmware keeps its electrical wire channels; the host assigns their user roles.
No source here changes or flashes a board. — GPT-6.1 Sol
"""
from __future__ import annotations

import json
import re
from paths import ROOT


def direct_firmware(layout):
    """Keep the real GPIOs and their diagnostic labels together in the sketch."""
    sketch = ROOT / "device/sense/wand_sense/wand_sense.ino"
    source = sketch.read_text()
    names = {"mouseButton": layout["mouse"], "touch": layout["touch"], **layout["positions"]}
    pins = list(names.values())
    if (len(set(pins)) != 6 or not all(re.fullmatch(r"D(?:[0-9]|10)", pin) for pin in pins)
            or layout["mousePressed"] not in (0, 1)):
        raise ValueError("Invalid direct-wired Sense layout")
    start, end = "// BEGIN GENERATED SENSE WIRING", "// END GENERATED SENSE WIRING"
    rows = [start, "// Generated from replacement-keys.json by control_roles_build.py."]
    for key, pin in names.items():
        key = key.replace("mouseButton", "mouse-button").replace("-", "_").upper()
        rows.append(f"static const uint8_t {key}_PIN = {pin};")
    rows.append(f'static const bool MOUSE_ACTIVE_HIGH = {str(bool(layout["mousePressed"])).lower()};')
    rows.append(f'static const char TOUCH_STAMP[] = "t{layout["touch"][1:]}";')
    rows.append("#define WAND_PROBES " + ", ".join(f'{{{pin}, "{pin}"}}' for pin in pins))
    return {sketch: source[:source.index(start)] + "\n".join(rows) + "\n" + source[source.index(end):]}


def sense_lights(wand):
    # The Sense adapter is bundled directly in the receiver. Keep the Puck
    # program and its hashes unchanged.
    host = ROOT / "device" / "sense" / "wand-sense-host.js"
    palette = wand["senseLightFeedback"]["touchLight"]
    if set(palette) != {"touch", "press"} or any(
        len(rgb) != 3 or any(type(c) is not int or not 0 <= c <= 255 for c in rgb)
        for rgb in palette.values()
    ):
        raise ValueError("Invalid Sense touch light colours")
    corners = wand["senseLightFeedback"]["cornerLight"]
    if (set(corners) != set(wand["senseControlRoles"]["positions"].values())
            or any(len(rgb)!=3 or any(type(c) is not int or not 0<=c<=255 for c in rgb)
                   or not any(rgb) for rgb in corners.values())
            or len({tuple(rgb) for rgb in [*corners.values(),*palette.values()]}) != len(corners)+len(palette)):
        raise ValueError("Each Sense key needs a distinct colour")
    pulse = wand["senseLightFeedback"]["voicePulse"]
    if (not 1 <= pulse["minimumPercent"] <= pulse["peakPercent"] <= 100
            or not 0 < pulse["quietRatio"] < pulse["floorRatio"] < 1
            or not 0 < pulse["stepMs"] < pulse["cycleMs"] / 2
            or pulse["minimumPercent"] * pulse["floorRatio"] * 255 / 100 < 1):
        raise ValueError("Invalid Sense recording light levels or timing")
    start, end = "// BEGIN GENERATED TOUCH LIGHT", "// END GENERATED TOUCH LIGHT"
    source = host.read_text()
    return {host: (source[:source.index(start)] + start + "\n  var TOUCH_LIGHT = " +
                 json.dumps(palette) + ";\n  var CORNER_LIGHT = " + json.dumps(corners) + ";\n  var VOICE_PULSE = " + json.dumps(pulse) +
                 ";\n  " + source[source.index(end):])}


def artifacts():
    wand = json.loads((ROOT / "wand.json").read_text())
    keys = json.loads((ROOT / "hardware/xiao-wand-dashboard/replacement-keys.json").read_text())
    roles = wand["senseControlRoles"]
    direct = keys["directWired"]
    boundary = direct["minimumFirmware"]
    if not roles["minimumFirmware"] < boundary <= wand["versions"]["senseFirmware"]:
        raise ValueError("Invalid direct-wired firmware boundary")
    # The two-key grip changes the corners, never the OP1 or touch circuit.
    # Firmware 28 still needs its own uncalibrated mapping. — GPT-6.3 Astra
    grip = keys["twoKeyGrip"]
    if not boundary < grip["minimumFirmware"] <= wand["versions"]["senseFirmware"]:
        raise ValueError("Invalid two-key firmware boundary")
    positions = direct["positions"]
    if (set(grip["positions"]) != set(positions) or
            set(grip["positions"].values()) != set(positions.values())):
        raise ValueError("Two-key grip needs each corner pin exactly once")
    if set(positions) != set(keys["positions"]):
        raise ValueError("Missing direct-wired key position")
    # Ethan's “two wires” are the press contact and common ground. The extra
    # rest lead can still be probed on older builds and three-wire assemblies.
    mouse = keys["observedOP1"]
    optional_rest = mouse["optionalRestFromFirmware"]
    if type(optional_rest) is not int or optional_rest < roles["minimumFirmware"]:
        raise ValueError("Invalid OP1 rest contact firmware boundary")
    pins = {role: keys["positions"][position]["pin"] for role, position in roles["positions"].items()}
    overrides = keys.get("firmwarePinOverrides", {})
    role_overrides = {version: {role: changes[position] for role, position in roles["positions"].items() if position in changes}
                      for version, changes in overrides.items()}
    data = {"minimumFirmware": roles["minimumFirmware"], "positions": roles["positions"], "directWired": direct, "twoKeyGrip": grip,
            "mouse": {field: mouse[field] for field in ("press", "rest", "optionalRestFromFirmware")},
            "physicalPins": {position:entry["pin"] for position,entry in keys["positions"].items()}, "firmwarePinOverrides": overrides}
    dependencies = {d["name"]: d["url"] for d in wand["dependencies"]}
    links = {"hud": dependencies["Agentic Mouse"], "speech": dependencies["Agent Flow"],
             "screen": "https://support.apple.com/en-gb/guide/mac-help/mchl592e5686/mac"}
    js = ("// Generated by control_roles_build.py from wand.json and replacement-keys.json.\n"
          "// Electrical channels stay unchanged; these are the user's semantic roles.\n"
          f"export const SENSE_CONTROL_ROLES = {json.dumps(data, ensure_ascii=False, indent=2)};\n"
          f"export const KEY_LINKS = {json.dumps(links, indent=2)};\n"
          "const twoKey = {...SENSE_CONTROL_ROLES.directWired, ...SENSE_CONTROL_ROLES.twoKeyGrip};\n"
          "export function directWiring(firmware) {\n"
          "  if (firmware >= twoKey.minimumFirmware) return twoKey;\n"
          "  return firmware >= SENSE_CONTROL_ROLES.directWired.minimumFirmware ? SENSE_CONTROL_ROLES.directWired : null;\n"
          "}\n"
          "export function senseRolePin(role, firmware, swapped=false) {\n"
          "  if (!(firmware >= SENSE_CONTROL_ROLES.minimumFirmware)) return null;\n"
          "  if (swapped) role = role === 'hud' ? 'speech' : role === 'speech' ? 'hud' : role;\n"
          "  return sensePositionPin(SENSE_CONTROL_ROLES.positions[role], firmware);\n"
          "}\n"
          "export function sensePositionPin(position, firmware) {\n"
          "  const wiring = directWiring(firmware); if (wiring) return wiring.positions[position] ?? null;\n"
          "  return SENSE_CONTROL_ROLES.firmwarePinOverrides[firmware]?.[position] ?? SENSE_CONTROL_ROLES.physicalPins[position] ?? null;\n"
          "}\n"
          "export function sensePinRole(pin, firmware, swapped=false) {\n"
          "  return Object.keys(SENSE_CONTROL_ROLES.positions).find(role => senseRolePin(role, firmware, swapped) === pin) ?? null;\n"
          "}\n")
    swift = ["// Generated from wand.json roles and replacement-keys.json electrical identities.",
             "enum WandSenseControlRoles {", f"    static let minimumFirmware = {roles['minimumFirmware']}",
             '    static let rolePositions = [' + ', '.join(f'"{role}":"{position}"' for role,position in roles["positions"].items()) + ']',
             f'    static let previousContacts = ("{mouse["press"]}", "{mouse["rest"]}")',
             f"    static let directFirmware = {boundary}",
             f'    static let twoKeyFirmware = {grip["minimumFirmware"]}',
             f'    static let directMouse = "{direct["mouse"]}", directTouch = "{direct["touch"]}"',
             f'    static let mouseRest = {1-direct["mousePressed"]}',
             "    static func pin(_ requestedRole: String, firmware: Int, swapped: Bool = false) -> String? {",
             "        guard firmware >= minimumFirmware else {return nil}",
             '        let role = swapped ? (requestedRole == "hud" ? "speech" : requestedRole == "speech" ? "hud" : requestedRole):requestedRole']
    swift += ["        if firmware >= directFirmware {", "            switch role {"]
    for role, position in roles["positions"].items():
        swift.append(f'            case "{role}": return firmware >= twoKeyFirmware ? "{grip["positions"][position]}" : "{positions[position]}"')
    swift += ["            default: return nil", "            }", "        }"]
    for version, changes in sorted(role_overrides.items(), key=lambda row: int(row[0])):
        for role, pin in changes.items():
            swift.append(f'        if firmware == {int(version)} && role == "{role}" {{return "{pin}"}}')
    swift += ["        switch role {"]
    swift += [f'        case "{role}": return "{pin}"' for role, pin in pins.items()]
    reported_pin = json.dumps(keys["positions"]["bottom-right"]["pin"])
    for version, changes in overrides.items():
        if "bottom-right" in changes:
            reported_pin = f'firmware == {int(version)} ? "{changes["bottom-right"]}" : ({reported_pin})'
    swift += ["        default: return nil", "        }", "    }",
              "    static func reportedKeyPin(firmware: Int) -> String? {",
              "        guard firmware >= minimumFirmware else {return nil}",
              '        if firmware >= directFirmware {return pin("speech",firmware:firmware)}',
              f"        return {reported_pin}", "    }",
              "    static func checkInputs(firmware: Int) -> [(pin:String,label:String,rest:Int)] {",
              "        if firmware >= directFirmware {", "            return ["]
    for position in positions:
        role = next(role for role, pos in roles["positions"].items() if pos == position)
        swift.append(f'                (pin("{role}", firmware: firmware)!, "{position.replace("-", " ").title()}", 1),')
    swift += ['                (directMouse, "Mouse button", mouseRest),',
              '                (directTouch, "Touch pad", 0)', "            ]", "        }",
              "        var inputs: [(pin:String,label:String,rest:Int)] = ["]
    for position, entry in keys["positions"].items():
        pin = entry["pin"]
        replacements = [(int(version), changes[position]) for version, changes in overrides.items() if position in changes]
        expression = json.dumps(pin)
        for version, alternate in replacements:
            expression = f'firmware == {version} ? "{alternate}" : ({expression})'
        swift.append(f'            ({expression}, "{position.replace("-", " ").title()}", 1),')
    swift += [f'            ("{mouse["press"]}", "Mouse button", 1),', "        ]",
              f"        if firmware < {optional_rest} {{",
              f'            inputs.append(("{mouse["rest"]}", "Mouse rest contact", 0))',
              "        }", '        inputs.append(("D4", "Touch pad", 0))',
              "        return inputs", "    }", "}"]
    # Both controls explain the same physical LED. Keep their legend together.
    copy = wand["senseLightFeedback"]["touchLightCopy"]
    js += f"export const TOUCH_LIGHT_COPY = {json.dumps(copy, ensure_ascii=False)};\n"
    # Same physical switch above and on the pad. Keep the existing display key. — GPT-6.3 Astra
    js += f"export const INPUT_LIGHTS = {json.dumps({**wand['senseLightFeedback']['touchLight'], 'touchAndPress': wand['senseLightFeedback']['touchLight']['press'], **wand['senseLightFeedback']['cornerLight']})};\n"
    swift += ["enum WandTouchLightCopy {",
              *(f'    static let {key} = {json.dumps(value, ensure_ascii=False)}'
                for key, value in copy.items()), "}"]
    pulse = wand["senseLightFeedback"]["voicePulse"]
    swift += ["enum WandRecordingLight {",
              f'    static let defaultPeak = {pulse["peakPercent"]}',
              f'    static let range = {pulse["minimumPercent"]}...100', "}"]
    protocol = ROOT / "receiver/Sources/WandSenseProtocol.swift"
    source = protocol.read_text()
    start, end = "// BEGIN GENERATED SENSE CONTROL ROLES", "// END GENERATED SENSE CONTROL ROLES"
    a, b = source.index(start), source.index(end) + len(end)
    source = source[:a] + start + "\n" + "\n".join(swift) + "\n" + end + source[b:]
    return {ROOT / "hardware/xiao-wand-dashboard/control-roles.mjs": js, protocol: source,
            **direct_firmware({**direct, **grip}), **sense_lights(wand)}
