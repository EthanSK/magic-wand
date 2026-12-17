---
name: magic-wand-wiring
description: Identify Magic Wand wiring and guide soldering, OP1/Choc/DFRobot lead checks, or XIAO Sense board replacement. Use when starting a soldering session and for pin maps, wire colours, ground junctions and transferring an assembled loom. Does not own Control Stones wiring, firmware installation or CAD design.
---

# Magic Wand Wiring and Soldering

## Continuous improvement

Where installed, read and follow Skill Factory’s shared guidance in `references/continuous-improvement.md`. Preserve Ethan's explicit wiring preferences and corrections in the owning project guidance during the same task. For agent-discovered lessons, retain only verified findings likely to help future wiring work or prevent a serious mistake; skip guesses and isolated incidents. Keep this skill a concise workflow and source index, and put measured facts in the existing assembly/profile records below. Improve the relevant guidance, validate links and affected behaviour, and preserve unrelated edits. Mark agent-initiated changes with a date, reason and evidence; distinguish them from user-requested changes. Keep private photos, device identifiers, raw logs and transient state out of public files.

## Skill usage announcement

Tell Ethan this skill is being used and briefly why before skill-directed action, using his response-preference format. Reuse the announcement during the same ongoing task.

## Scope and source priority

Ethan asked for a wiring/soldering skill that collects the material spread across the project, including the earlier OP1 setup that worked with Wand Receiver. User-requested — 2026-12-05.

When Ethan says “I’m soldering” or is starting to solder now, use the installed `philips-hue-lights` skill’s “Soldering at the desk” preference once if available. Skip plans, questions and quoted speech. Check for an existing session or another agent handling it first. Never repeat it during that session or override a later manual choice. User-requested — 2026-12-17.

1. Identify the exact board variant, assembly revision and installed firmware from current evidence. Original XIAO nRF52840 Sense and Sense Plus are different boards. Read the owning component's instructions and [Magic Wand Dev](../magic-wand-dev/SKILL.md); this public checkout never flashes, reconnects or restarts hardware or installed controller apps.
2. Consult the matching records below before proposing a connection. Current source shows what a build would read; it does not prove what is installed. A continuity check identifies the actual loom, while the matching firmware defines the required inputs. Resolve a disagreement before energising or changing either.
3. Give a compact, build-specific table of function, old pad, new pad and board side. Name physical key positions separately from board orientation. Use colours only when traced or otherwise verified for the exact cable.
4. For an assembled loom or replacement board, follow [board-side transfer and checks](references/board-transfer.md). Preserve connected switches, touch module, splices and common ground unless their alteration is explicitly part of the task.
5. Keep proposed, user-reported, bench-detected, receiver-detected and user-accepted behaviour distinct. Record an authorised new verified arrangement in its owning profile and linked explanation, not as another pin map in this skill. Keep private test artifacts outside the published sources.

## Find the wiring and its evidence

| Question | Editable source | How to use it |
| --- | --- | --- |
| What was reported and checked for the replacement XIAO? | [6 December 2026 rewiring record](../../../magic-wand/prototypes/sense-rewire-2026-12-06.md) | Reported loom, preliminary USB touch/OP1 results, and remaining key, common and battery checks. This is not the tested R58 map. |
| What was connected on the R58 build? | [R58 inputs and physical checks](../../../magic-wand/device/sense/README.md#r58-key-holder-inputs-firmware-14) | Exact historical firmware-14 map and which inputs were actually fitted/tested. |
| What are the versioned observations? | [Sense R58 profile](../../../magic-wand/prototypes/sense-r58.json) | Read `baselineBeforeR58`, `r58.pins`, `physicalChecks` and `switchModel` together. |
| Did the old OP1 setup reach Wand Receiver? | [Compare the two OP1 contacts from one source](../../../magic-wand/hardware/xiao-wand-dashboard/LEARNINGS.md#compare-the-two-op1-contacts-from-one-source) | Receiver-log provenance for the 89 observed presses; precise contact timing and macOS click acceptance remain separate. |
| Which pins does this source build read? | [Sense firmware](../../../magic-wand/device/sense/wand_sense/wand_sense.ino) and [profile architecture](../../../magic-wand/BUILDING.md#xiao-nrf52840-sense-wand) | Check actual definitions and the corresponding release; do not confuse source with installed firmware. |
| How does the wired board fit its holder? | [R83 wired-board fit](../../../magic-wand/hardware/carbon-rod-holders-r83-wired-xiao/README.md#fit-the-parts) and [wire-envelope source](../../../magic-wand/hardware/carbon-rod-holders-r83-wired-xiao/wiring83.py) | Mechanical example only: its routes, diameters and slack are not a measured electrical loom. Use the actual holder revision. |
| How are the battery and keys physically arranged? | [R58 mechanical assembly](../../../magic-wand/hardware/carbon-rod-holders-r58-smooth-click/README.md#battery-tray) | Mechanical space and routing context; CAD clearance does not verify electrical connections. |

## Do not merge different versions or kinds of proof

- The earlier three-button Sense profile used D8 for the mouse button. The R58 firmware-14 record has a different press/rest arrangement. Read the matching versioned map rather than combining entries from both.
- The recorded R58 centre-click events establish that the old OP1 wiring reached Wand Receiver. They do not establish a separate macOS click acceptance test, the switch model or the colours of its three leads. Do not assume white is GND.
- Old diagrams and draft plans can predate a changed pin assignment. Check their revision against the verified profile; do not promote a proposed new layout to existing or tested wiring.
- Keep the current full pin map in the owning profile/README. Link subsequent verified colour research there after checking its evidence; do not maintain a competing map here.
- Enclosure and printable cable-route changes belong to the project's model-design and printability skills. Control Stones has its own [component instructions](../../../control-stones/AGENTS.md) and [wiring notes](../../../control-stones/docs/wiring-notes.md).

## User preferences

Read [user-preferences.md](user-preferences.md) only when a relevant preference or earlier decision is unsettled. It routes to private evidence; it does not override current instructions or grant permission for future actions.
