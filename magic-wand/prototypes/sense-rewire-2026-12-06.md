# Replacement XIAO wiring — 6 December 2026

## Status

Ethan reported that he was done with the soldering on 6 December 2026. This records user-reported assembly completion against the latest communicated wiring plan. Individual joints, continuity, polarity, input behaviour and board identity have not been independently checked. It is not a verified electrical profile, a firmware installation or a completed bench test.

USB and the battery were reported disconnected during soldering. Current physical power state has not been independently inspected; keep both disconnected for the next checks. The intended firmware target is the original XIAO nRF52840 Sense, but the replacement's exact variant and installed firmware remain unverified.

## Reported plan at assembly completion

| Part or cable | Reported board-side connection | Still to establish |
| --- | --- | --- |
| Four blue key signal wires | One each to D7, D8, D9 and D10 | Which physical key is on each pin; individual joint continuity |
| DFRobot old black power wire | Through the long red extension to 3V3 | End-to-end continuity and no power short |
| DFRobot old red ground wire | Through the long black extension to GND | End-to-end continuity |
| DFRobot old yellow touch signal | Through the new blue extension to D4 | End-to-end continuity and touch level when later tested |
| Two OP1 signal wires | One each to D6 and D0 | Which contact closes on press and which closes at rest |
| OP1 common | Intended to reach GND; cable colour/contact identity unverified | Identify COM and verify its continuity to board GND |
| Battery connection | Not electrically verified by this completion report | Exact board variant, BAT pad polarity and absence of shorts |

The blue DFRobot signal extension supersedes the earlier proposed green extension. Colour does not establish function elsewhere. In particular, white must not be labelled OP1 common/GND without a trace or continuity result. The OP1 D6/D0 press/rest assignment was deliberately provisional and may be swapped in software after testing.

## Keep the old evidence separate

The [R58 firmware-14 wiring and bench record](../device/sense/README.md#r58-key-holder-inputs-firmware-14) and [89-press receiver evidence](../hardware/xiao-wand-dashboard/LEARNINGS.md#compare-the-two-op1-contacts-from-one-source) describe the old D6/D8 centre-click arrangement. They do not validate this D6/D0 arrangement, the new key wiring or the OP1 wire colours. Preserve that historical record unchanged.

## Source compatibility and next step

The checked [current firmware source](../device/sense/wand_sense/wand_sense.ino) declares `wand-sense-14`, routes normal controls through D6, D9 and D10, and reports D0, D1, D4, D6 and D8 as individual probes. It does not report D7 as a key or distinguish all four new key inputs. This is a source inspection, not a readback from the replacement board.

Next, while unpowered, identify the OP1 common contact and verify it reaches GND, then check the wiring for shorts and correct battery polarity under the [board-transfer checklist](../../.agents/skills/magic-wand-wiring/references/board-transfer.md#before-power-then-only-the-authorised-test). Do not energise an unresolved common/power connection.

After those checks and confirmation of the exact board variant, prepare a non-actuating input test for D0, D4, D6 and D7–D10 through the private installation workflow. Use the results to assign OP1 press/rest and physical key positions before configuring normal controls. Preparing that test, flashing, powering, receiver detection and user acceptance are separate steps; none is completed by this record.
