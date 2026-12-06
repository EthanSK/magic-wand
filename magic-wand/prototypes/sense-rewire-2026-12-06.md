# Replacement XIAO wiring — 6 December 2026

## Status

Ethan reported that he was done with the soldering on 6 December 2026. The subsequent USB bench test identified the original XIAO nRF52840 Sense through its application and bootloader descriptors, installed a temporary USB-only input test, and observed the touch and OP1 signals. This is still a partial bench record: individual joints, battery polarity, shorts and the four physical key assignments have not been verified.

USB and the battery were reported disconnected during soldering. The preliminary input test used USB, with instructions to leave the battery disconnected. A later user-reported battery observation is recorded below; battery-only operation and charging have not been independently verified. The temporary test reports inputs only; normal Wand controls have not been configured for this new loom.

## Reported plan at assembly completion

| Part or cable | Reported board-side connection | Still to establish |
| --- | --- | --- |
| Four blue key signal wires | One each to D7, D8, D9 and D10 | Which physical key is on each pin; individual joint continuity |
| DFRobot old black power wire | Through the long red extension to 3V3 | End-to-end continuity and no power short |
| DFRobot old red ground wire | Through the long black extension to GND | End-to-end continuity |
| DFRobot old yellow touch signal | Through the new blue extension to D4 | USB test observed both levels during Ethan's reported touches; separate continuity and physical-joint checks remain |
| Two OP1 signal wires | One each to D6 and D0 | USB hold/release test identified D0 as press and D6 as resting contact; wire colours remain unverified |
| OP1 common | Intended to reach GND; cable colour/contact identity unverified | Identify COM and verify its continuity to board GND |
| Battery connection | Not electrically verified | Connector-to-BAT-pad routing, actual battery polarity and absence of shorts |

The blue DFRobot signal extension supersedes the earlier proposed green extension. Colour does not establish function elsewhere. In particular, white must not be labelled OP1 common/GND without a trace or continuity result. The initial OP1 D6/D0 assignment was deliberately provisional; the USB trial below now supplies the observed press/rest roles.

## Preliminary USB results

- **Touch:** the XIAO reported D4 changing between low and high while Ethan reported repeated touches and the sensor LED lighting. The MCU readings, rather than the LED alone, establish that the signal reaches the board. This is a preliminary functional check, not a battery or solder-joint test.
- **OP1:** Ethan sent several clicks, held while counting one, two, then released. The recorded held state was D0 low / D6 high; released was D0 high / D6 low. Two sustained held intervals lasted about 2.6 and 2.3 seconds. Both inputs register and have opposite settled states. This identifies D0 as the press contact and D6 as the resting contact for this loom; it does not identify cable colours or verify macOS click behaviour.
- **Four keys:** no individual physical key test has been attributed. D7 read low at the initial baseline; D8 and D9 later changed in the broader session. Those readings do not establish which key is on which pin or that the four key circuits are isolated correctly.
- **Motion sensors:** the installed test reads GPIO only. It does not initialise or read the gyroscope or accelerometer, and no motion readings were recorded. Neither sensor has been verified in this replacement-board session.
- **Battery:** no meter-confirmed polarity, connector routing, short check, independently verified battery-only run or charging result has been recorded. Working USB inputs do not verify the BAT circuit. The temporary firmware provides USB readings only, so it does not establish wireless operation on battery power.

The temporary input firmware has no mouse, keyboard or Bluetooth control actions. A rebuild of the older firmware-14 source was retained as a recovery option; it is not a backup of the replacement board's previously unidentified program, and its old pin map must not be applied automatically to the new loom. Private source, builds and raw captures remain outside this public repository.

## End-of-session battery observation

Before ending Voice, Ethan reported connecting the battery, initially seeing no XIAO light, then seeing a light on the DFRobot sensor. He inferred that battery power and the soldering were good. He had earlier reported unplugging USB, but no independent connection-state readback was available for this observation.

Record this as a user-observed sensor light after battery connection, not confirmation of the complete wiring, battery polarity, regulator or charging safety, motion sensors, four keys, or normal Wand firmware. The last verified installed program remains the temporary USB-only GPIO diagnostic. Ethan ended the session and intends to continue the remaining checks next session; no further physical test or firmware change was performed for this record.

## Continuation preparation

On resuming later on 6 December, no XIAO USB connection was present. A separate USB-only motion diagnostic was prepared and compiled for the original Sense, and its application-only upload package was checked. It uses the built-in sensor's internal I²C bus, leaving the external D4 touch connection alone. It has not been installed or physically tested; the GPIO diagnostic remains the last verified installed program. The bounded serial reader was also checked to preserve captured data when USB disconnects. Four-key mapping, motion readings and battery checks remain unfinished.

## Keep the old evidence separate

The [R58 firmware-14 wiring and bench record](../device/sense/README.md#r58-key-holder-inputs-firmware-14) and [89-press receiver evidence](../hardware/xiao-wand-dashboard/LEARNINGS.md#compare-the-two-op1-contacts-from-one-source) describe the old D6/D8 centre-click arrangement. They do not validate this D6/D0 arrangement, the new key wiring or the OP1 wire colours. Preserve that historical record unchanged.

## Source compatibility and next step

The checked [current firmware source](../device/sense/wand_sense/wand_sense.ino) declares `wand-sense-14`, routes normal controls through D6, D9 and D10, and reports D0, D1, D4, D6 and D8 as individual probes. It does not report D7 as a key or distinguish all four new key inputs. This is a source inspection, not a readback from the replacement board.

Before a battery test, disconnect USB and leave the battery unplugged. Verify the board-side battery connector's route to BAT+ and BAT− and absence of shorts, then check the battery plug's actual polarity in voltage mode under the [board-transfer checklist](../../.agents/skills/magic-wand-wiring/references/board-transfer.md#before-power-then-only-the-authorised-test). Never use continuity/resistance mode across a live battery. The OP1 common wire's colour and separate continuity check also remain unrecorded.

Continue the non-actuating USB test to assign all four physical keys and check their independence before configuring normal controls. Keep preparation, flashing, observed inputs, receiver detection and user acceptance separate; only the limited USB results above are established.
