# Replacement XIAO wiring — 6 December 2026

## Status

Normal firmware 15 remains installed on the original XIAO nRF52840 Sense replacement. Earlier normal-firmware trials verified touch, motion, both then-wired OP1 contacts and a named board-out key map. Subsequent physical rework first changed the observed OP1 rest contact to D8, then to D7 after further resoldering, while D6 stayed HIGH. A later labelled firmware-17 sequence re-established all four current key positions in the linked display record. Earlier mappings and detached-lead reports below describe their respective repair stages. Read [Later physical rewiring](#later-physical-rewiring--current-observations) before using the older maps or results. No new firmware or physical acceptance follows from this documentation update.

USB and the battery were reported disconnected during soldering. The preliminary input test and normal-firmware installation used USB with the battery reported unplugged. Ethan later switched to battery power and the receiver observed Bluetooth input and motion. That functional run does not verify charging, capacity or battery wiring safety; the earlier unplugged confirmation is not the current power state.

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

Record this as a user-observed sensor light after battery connection, not confirmation of the complete wiring, battery polarity, regulator or charging safety, motion sensors, four keys, or normal Wand firmware. At that session’s end, the last verified installed program was the temporary USB-only GPIO diagnostic. Ethan ended the session and intends to continue the remaining checks next session; no further physical test or firmware change was performed for this record.

## Continuation preparation

On resuming later on 6 December, no XIAO USB connection was present. A separate USB-only motion diagnostic was prepared and compiled for the original Sense, and its application-only upload package was checked. It uses the built-in sensor's internal I²C bus, leaving the external D4 touch connection alone. It has not been installed or physically tested; the GPIO diagnostic remains the last verified installed program. The bounded serial reader was also checked to preserve captured data when USB disconnects. Four-key mapping, motion readings and battery checks remain unfinished.

## Keep the old evidence separate

The [R58 firmware-14 wiring and bench record](../device/sense/README.md#r58-key-holder-inputs-firmware-14) and [89-press receiver evidence](../hardware/xiao-wand-dashboard/LEARNINGS.md#compare-the-two-op1-contacts-from-one-source) describe the old D6/D8 centre-click arrangement. They do not validate this D6/D0 arrangement, the new key wiring or the OP1 wire colours. Preserve that historical record unchanged.

## Earlier source compatibility check

Before firmware 15, the source declared `wand-sense-14`, routed normal controls through D6, D9 and D10, and reported D0, D1, D4, D6 and D8 as individual probes. It did not distinguish all four new key inputs. That old map was not installed onto the replacement loom.

Before a battery test, disconnect USB and leave the battery unplugged. Verify the board-side battery connector's route to BAT+ and BAT− and absence of shorts, then check the battery plug's actual polarity in voltage mode under the [board-transfer checklist](../../.agents/skills/magic-wand-wiring/references/board-transfer.md#before-power-then-only-the-authorised-test). Never use continuity/resistance mode across a live battery. The OP1 common wire's colour and separate continuity check also remain unrecorded.

## Normal firmware 15

The checked application-only package was flashed over USB and the board subsequently identified itself as `wand-sense-15`, with its IMU initialised. The receiver's saved board selection still named the old Sense, so it first rejected the replacement. Selection was changed to the exact USB-identified replacement through the existing private configuration. Only Wand Receiver was restarted, after Agent Flow's authoritative readiness check passed; Voice and OBS were left running.

The installed [firmware source](../device/sense/wand_sense/wand_sense.ino) preserves the existing three control channels and reports all seven wired inputs:

| Input | Firmware 15 use | Current USB evidence |
| --- | --- | --- |
| OP1 D0 press contact | Normal mouse-button channel | Low while pressed, high when released |
| OP1 D6 resting contact | Report only; never a held control or wake input | High while pressed, low when released in the same trials as D0 |
| D4 touch output | Report only, with pull-down | Repeated high/low transitions at the receiver |
| D7 key | Report only, with pull-up | Remains low at the baseline; physical press and release unverified |
| D8 key | Report only, with pull-up | High baseline; physical press and release unverified |
| D9 key | Existing speech channel, also reported separately | High baseline; physical position and press unverified |
| D10 key | Existing HUD channel, also reported separately | High baseline; physical position and press unverified |

For one retained real OP1 trial, D0/D6 were 0/1 on press and 1/0 on release, then repeated that sequence. Both change counters advanced together from 49 to 52. These are the two electrical contacts, not two short/long gestures. The resting contact is not a second mouse action. No wire colour or separate common-wire continuity result follows from these readings.

Real gyro and accelerometer packets reached the dashboard with changing values. USB/Bluetooth sessions briefly switched during initial setup; subsequent USB reception stayed live. That history does not establish a cable fault or long-term connection reliability. The paused debug stream needed a sensor-mode request through the existing receiver maintenance path before fresh motion readings continued. No additional flash was needed for that request.

Wand actions remain paused for the physical input checks: no desktop click, pointer, HUD or speech acceptance test is implied. Sensor-history recording is off. The four keys still need individual physical presses and an independence check, particularly the low D7 baseline. Battery-only use, charging safety and normal desktop control acceptance remain unfinished. Keep USB connected for this pass; no further battery-connector handling is needed for these checks.


### Four-key demonstration and later Bluetooth observations

The reported four-key sequence was top-left, top-right, bottom-left, bottom-right, then touch on/off and a centre click. Its retained USB rows contain three key press/release groups: D10, D9, D10. D7 stayed low with no changes and D8 stayed high with no changes. Three groups cannot uniquely identify four physical positions. A subsequent isolated top-left hold/release produced no observed key change while fresh receiver reports continued.

Later Bluetooth readings showed D8, D9 and D10 changing, while D7 remained low with zero changes. These later actions were not individually labelled, so they establish electrical activity on three key signals without assigning positions. A LOW D7 baseline does not prove the key is physically held: the switch, lead, ground path and board joint still need isolation. No reserved pin was read merely to populate a display.

The normal receiver later saw the board restart, with its uptime and counters reset; USB disappeared and Bluetooth telemetry returned, stopped and returned again. The initiating physical power change was not independently established. Fresh Bluetooth reports included motion and a roughly 3.34 V reading (a generic approximately 5% estimate). These readings do not establish full battery capacity, correct charging or a reliable battery-only runtime.

The updated local debug view shows D0–D10 at the top, with live levels/change counts for the seven reported pins and Not sampled for D1/D2/D3/D5. It keeps physical key assignments unverified and shows Touchpad plus both OP1 contacts separately, including recent both-open reports. Coalesced reports explicitly leave edge order and gap unknown. Early aim capture remains proposed, not installed; normal click confirmation remains on D0.


### Subsequent user-labelled position and battery run

The [displayed position record](../hardware/xiao-wand-dashboard/replacement-keys.json) is the editable source for current physical assignments. Ethan identified the top-right key as D9 while watching the live debug readings. This is a user-attributed position; it was not a separate continuity measurement. The other three positions remain unassigned. He later described a lead as barely attached by a strand and possibly touching solder or another contact. The exact lead and any short were not independently identified; this remains a physical inspection issue, not an established D7 fault location.

Ethan reported switching from USB to the battery and confirmed the live Bluetooth connection. The Mac no longer enumerated the USB device, and the selected replacement board subsequently delivered Bluetooth input and motion telemetry. This establishes a functional battery-powered radio run with the user's connection report. The observed roughly 3.34 V reading is low; its approximately 5% estimate is generic. Capacity, charging behaviour, individual joints and power stability remain unverified. No additional connector manipulation was performed by the agent.


## Current R95 layout and repair

On 7 December, the existing firmware-15 receiver delivered fresh Bluetooth readings from all four key signals. The [current physical position record](../hardware/xiao-wand-dashboard/replacement-keys.json) is the editable source for the map and each assignment’s provenance. The first named sequence independently identified the two top positions. Its bottom labels were transcribed identically, so those assignments stayed pending. A separate named bottom-left trial then produced four D10 press/release pairs while D7, D8 and D9 stayed high with unchanged counters. The remaining bottom-right assignment follows by elimination within the four-wire harness and the independent D8 press/release already captured in the first run. That first assignment was labelled **by elimination**. A later named bottom-right test registered D8 independently with the board out. After the XIAO was seated in the tight holder, D8 stayed HIGH with no further changes; Ethan physically confirmed that its lead had disconnected. Keep the physical D8 label, but final in-holder key acceptance is pending. He will leave the board unseated until the wider holder owned by the 3D Printing chat is ready. Ethan then added D7/top-left to the retest list. That fragment does not establish a second physically disconnected lead; both D7 and D8 need an in-holder retest.

The physical reference is the [R95 four-key carrier and OP1 seat](../hardware/carbon-rod-holders-r95-op1-seat/README.md): four keys around the centre paddle, retaining the existing OP1 posts, touch paddle and hinge hardware. Position names use Ethan’s live bench labels, not the XIAO USB connector’s orientation. This wiring record does not change the printable geometry or certify mechanical retention.

### Shared ground and sensor leads

The passive key contacts and OP1 common return to shared board GND. Each key signal uses a pull-up and reads LOW when its contact closes to that return. The reported common-ground loom was retained during the board-end transfer; individual splices and the OP1 common lead’s colour have not been separately continuity-identified. Do not assign the OP1 common from its colour. The DFRobot is a powered sensor: the reported old black power pigtail goes through the long red extension to 3V3, old red ground through the long black extension to GND, and old yellow signal through the new blue extension to D4. These colour descriptions are assembly reports for this exact cable, not general conventions.

### D7 repair and the observed result

Ethan reported lifting the D7 lead at the XIAO end: the disconnected bare pad still beeped to GND, while the loose lead did not. He cleared a suspected solder bridge near a grounded component and resoldered the lead. A live burst also showed D7 and D8 changing together while he suspected strands touching. Later named tests showed independent D7/D8 transitions, independent activity on all four key lines, and all four HIGH at rest. This supersedes the earlier flat-LOW D7 observation. It supports the functional result after rework; it does not prove the precise bridge location, a permanent internal board fault or the absence of every intermittent joint problem.

Touch D4 activity and OP1 D6/D0 activity remained visible. In separate reports D6 left rest before D0 confirmed press, then returned after D0 released; coalesced reports still cannot establish an exact physical edge gap. No pin remap, firmware change, receiver restart or new sensor recording was needed to identify this layout. Normal click remains D0-confirmed; the earlier-aim comparison candidate remains uninstalled.

### Wire-opening fit after the repair

After resoldering D7 on the replacement XIAO and confirming independent input activity, Ethan reported that the right-side wire opening had only just admitted the bundle before and is now very tight, making the XIAO hard to seat. This is a user-observed fit result for the current R95 wand assembly, not a measured clearance; the XIAO holder’s own printed revision was not re-identified in this wiring test. Keep the repaired joints unloaded and avoid forcing or pinching the bundle. Electrical activity does not establish that the board is fully seated or the wires are mechanically protected. This record authorises no redesign or print. Mechanical evidence ID: `r84-ground-bundle-tight`.

During the live-map readback, the receiver reported approximately 2.94 V and Not charging. This is the board’s voltage-based estimate, not a meter reading, capacity measurement or charging acceptance.


## Later physical rewiring — current observations

After the seating failures and further physical rework, Ethan identified the working click as D0/D8. The existing firmware-15 USB raw reports repeatedly showed D8 LOW at rest, then HIGH before D0 went LOW on press; D0 returned HIGH before D8 returned LOW. Some changes were coalesced. D6 remained HIGH with zero changes in that connection. These were the observed physical contact roles at that stage; firmware 15 still defines D0 as its normal press channel and D6 as the expected rest diagnostic. No firmware remap was performed. The earlier D0/D6 results remain evidence for the earlier wiring, not the current resting contact.

The four-key position record retains the earlier verified layout as history, but its current-map flag is now false after rewiring. D8 activity as a rest contact must not light the historical bottom-right key tile. A report of the bottom-right key and touch both appearing on D4 does not establish where their wires meet or a new key assignment. Verify current physical assignments from attributable observations; do not infer them from the old map or from a shared reported signal.

Ethan reported that two signal leads had been pulled out and believed they were D7 and D8. Later D8 rest-contact activity supersedes treating that pin as still detached. Keep these reports tied to their wiring state rather than assuming a single unchanged loom throughout the session.

He also identified the detached long red extension from the DFRobot’s original black lead as the power wire that came off XIAO 3V3. This matches the saved assembly trace; the actual sensor VCC/+ endpoint and a post-repair touch test remain pending. The original red pigtail through the long black extension remains the reported GND route, and old yellow through blue remains the reported D4 signal route. A detached D6 signal lead does not identify this power lead or any spare wire. These colour facts apply only to this traced cable.

Ethan confirmed that forcing the loom into the tight holder stressed and detached fragile leads. Keep the board unforced and the joints unloaded; the wider-holder work remains with the 3D Printing owner. This record and dashboard work does not authorise a hardware action, new print or firmware change. The prepared earlier-aim firmware candidate still expects D6 rest and must not be treated as compatible with the newly observed D8 rest without reconciling that plan.


### Latest resoldering: observed D7 rest contact

After further resoldering, Ethan identified D7 while operating OP1. Repeated USB raw reports showed D7 LOW at rest, D7 HIGH before D0 went LOW on press, then D0 HIGH before D7 returned LOW; some return edges arrived in one report. D6 and D8 stayed unchanged during these attributed cycles. The current observed pair is therefore **D0 press / D7 rest**. The preceding D0/D8 observation remains historical. Firmware 15 still uses D0 for normal click and expects D6 for its rest diagnostic; updating the dashboard does not remap firmware or install early aim.

All seven sampled pins had recorded changes in the broader connection, supporting Ethan's report of working inputs. Those unlabelled changes do not recover a current four-key position map. The historical map remains available but inactive; in particular D7 rest activity must not light the historical top-left key. D4 signal changes alone do not independently verify each touch-module power, ground and signal joint or replace an attributed post-repair touch trial.

During this check, receiver logs showed repeated USB/Bluetooth handoffs and USB telemetry timeouts. The Mac continued to expose the USB port. This is evidence of transport churn, not proof of a failed solder joint or normal five-minute sleep. A source path accepts Bluetooth identity while USB is active; its subsequent host commands can select the board's Bluetooth session. The causal fix and live acceptance remain separate from this wiring record.

After the live-map update, Ethan reported seeing one wire physically detached again. Its pad and function were not identified at that point. This supersedes blanket claims that every lead remains connected; it does not identify the detached lead as D7, D6 or touch power, and it is separate from the observed transport-handoff issue.

Ethan then identified the non-working physical control as bottom-left and asked for diagnosis from the presses already made. In the retained comparison, D6, D8 and D9 each changed while D10 remained HIGH with zero changes. D7 remained LOW as the observed resting contact, and no OP1 press was attributable in this particular run. Combined with the historical bottom-left/D10 assignment and his report of a detached wire, D10 is the strongest candidate for the missing bottom-left signal. This is not a newly isolated physical-position test or direct identification of the detached pad.

Ethan subsequently inspected the board and explicitly confirmed the loose lead was D10. This corroborates the bottom-left identification. He plans to resolder it; repair and the powered retest are not yet observed. Other current key positions remain unverified.

During the next soldering attempt, Ethan reported that the crowded XIAO-side joints were touching and feared the loom would need to be desoldered. No photograph or continuity check yet identifies which pads are bridged. This is a new user-reported clearance/assembly problem, not evidence that the receiver transport fault caused it. Keep the switch and sensor ends assembled where possible; do not assume a complete loom replacement is required.

Ethan asked future troubleshooting to compare the already-recorded button activity first, rather than immediately asking him to identify a loose pad. Use that comparison to narrow the missing signal, retaining the distinction between an inferred candidate and a physically confirmed wire.

### Approved bottom-left move to D2

Ethan approved moving only the bottom-left key signal from D10 to D2 for soldering clearance. Its other contact remains on shared GND, never 3V3. Firmware 17 is prepared to read D2 in the same logical HUD channel and report D2 instead of D10; the separate uninstalled firmware-16 early-aim experiment is not included. This is an approved plan, not yet a physically verified D2 connection or an installed firmware claim. OP1 D0/D7, the other key signals and D4 touch are not reassigned by this change.

Ethan then reported the D2 soldering complete. The current bottom-left entry records D2 as user-identified and requires firmware 17; it must show pending firmware or unknown input until that installation and powered press/release are verified. The prior D10 detached result remains history.

The user disconnected the battery and entered the original Sense bootloader with the board's RESET button. The Mac then enumerated that bootloader over USB. The checked application-only firmware 17 package was installed over serial DFU, and the receiver returned live USB packets identifying firmware 17. The new raw report contains D2 HIGH at rest and no D10 field. The named bottom-left press/release is the next acceptance check; no other key position was inferred.

After the bottom-left test request, D2 recorded an independent HIGH → LOW → HIGH cycle under firmware 17. Other key lines stayed unchanged through that cycle. During a later reported top-right problem, D9 stayed HIGH with zero changes while D2, D6 and D8 had activity. D9 is therefore the first signal path to inspect for that symptom; its detached/bridged state is not physically confirmed.

Later reports showed D9 changing again, including several independent press/release cycles. This supersedes treating the earlier flat reading as the current state. The cause of the interruption and its relationship to the physical top-right key still need attribution; raw activity is not proof that the joint is mechanically secure.


### Current labelled sequence after the D2 repair

The user performed top-right, top-left, bottom-left, bottom-right, touch, click down, click up. The retained firmware-17 USB rows show four isolated key press/release pairs in exactly that order: D8, D9, D2, D6. Each pair leaves the other key signals HIGH. The subsequent D4 HIGH/LOW response follows the touch action; D7 opens before D0 closes and both return on release. This supersedes the earlier unverified/failed key states. The current editable map is [replacement-keys.json](../hardware/xiao-wand-dashboard/replacement-keys.json). D6 is now a verified key signal, not the observed OP1 resting contact. Final holder seating and joint strain remain separate physical checks.

Before/after limits: Ethan reported resoldering the top-right lead and that it worked afterward; later D9 activity and the isolated labelled sequence corroborate that functional recovery. The earlier missing USB device became a detectable original Sense bootloader after RESET and returned as firmware 17 after upload. This does not establish whether its earlier absence came from sleep, hung application firmware, an intermittent USB path or power handling. Keep that unresolved USB cause separate from the confirmed receiver transport-priority defect and observed key repairs.


### Ground-joint rework pending

After the latest live tests, the user reported difficulty resoldering the XIAO ground connection. It is not yet established whether the copper pad is intact, lifted or torn. The previously identified key map is retained, but it does not establish current shared-ground continuity or mechanical security. Ground repair and an unpowered continuity/short check remain pending before renewed powered acceptance. Earlier device-clock restarts are recorded separately; they suggest a reset/power interruption but do not prove this joint caused them.

### Clip clearance and adopted D5 assignment — 10 December

The user reports that the D6 lead is hanging loosely and identifies repeated contact with the XIAO clip as a weak point in the soldering layout. Joint condition and causation were not independently inspected. For the next layout, keep joints clear of the clip's gripping and sliding contact area; the owning mechanical requirement is `sense-solder-joints-clear-of-clip`.

The user first proposed moving the bottom-right key signal from D6 to D5, then explicitly adopted D5 as the new assignment even though the wire is still physically on D6. Its existing ground return is retained. The editable [assignment record](../hardware/xiao-wand-dashboard/replacement-keys.json) keeps the last verified D6 map and the adopted D5 target separate. Firmware 19's prepared source samples D5 and leaves D6 unused. Receiver 214 selects the matching raw input by firmware version, preserving D6 for firmware 17/18. A source change or build does not establish a flash, physical move or tested D5 input.

Seeed documents D5 as GPIO/SCL. The original-Sense firmware uses Wire1 for its internal IMU, so D5 can serve as this digital input. Do not apply the older R58 notes reserving D5 to this later replacement loom. See [Seeed's pin multiplexing reference](https://wiki.seeedstudio.com/XIAO-BLE-Sense-Pin-Multiplexing/).


The user subsequently reported the ground soldering completed. Initial post-repair Bluetooth readings had an advancing board clock and working touch input; touchpad double-tap produced native recenter events. This records user-reported assembly completion and observed operation, not a microscope inspection, measured ground continuity or proof against future intermittent faults. The physical pad condition has not been independently identified.
