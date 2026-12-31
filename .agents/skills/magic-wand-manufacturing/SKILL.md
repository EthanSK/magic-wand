---
name: magic-wand-manufacturing
description: Plan Magic Wand manufacturing from prototypes to repeat builds, pilot batches and production handoff. Use for material, colour and finish choices, build configuration, assembly, sourcing briefs and quality checks. CAD, slicing, wiring and real printer execution retain their own owners.
---

# Magic Wand manufacturing

Turn a checked Wand design into a repeatable, inspectable build without treating a prototype, successful slice or supplier capability as production acceptance. Manufacturing is expected to become a major part of this project. User-requested — 2026-12-06.

## Continuous improvement

Where installed, read and follow Skill Factory’s shared guidance in `references/continuous-improvement.md`.

Potentially improve this skill as part of using it, but don't add every finding. When Ethan explicitly requests generic behavior or clearly expresses an interest in how this skill should work normally, favor a small same-task update to the existing guidance for that general case. His statement establishes his preference: no repeated examples, reproduced failure or explicit “save this” request is needed. Preserve his wording, conditions and scope; don't turn ordinary curiosity, hypothetical questions or task-only requests into lasting defaults. Follow existing destination and approval rules.

For agent-discovered findings, make a quick judgment: is this verified lesson likely to be useful again frequently enough, save meaningful repeated work, or prevent a serious future mistake? Its expected benefit must justify the extra instructions and maintenance. Assume agents are capable and getting better; skip routine advice they can reasonably work out and isolated incident facts. When an improvement has credible future value, err on the side of a concise useful update without a lengthy audit or waiting for another failure. This filters agent-initiated learning, not Ethan's explicit requested instructions or preferences.

For a qualifying lesson, update this skill during the same task without waiting for a separate request. Prefer refining or merging existing guidance to appending another rule. Update its instructions, scripts, tests, or references as appropriate, retest affected behavior, and validate the skill before finishing. After every modification, review whether `SKILL.md` remains a concise operating contract and router; move conditional detail into directly linked references when that reduces irrelevant context without hiding universal safeguards or fragmenting the skill unnecessarily. Preserve reusable knowledge; do not record guesses, duplicate guidance, secrets, credentials, or transient runtime state.

Mark agent-initiated additions or material changes with a visible `Self-improved — YYYY-MM-DD` note beside the affected guidance, including a quick reason and an evidence reference. For scripts or larger changes, use a concise `Self-improved` section identifying the affected file or section, reason, evidence, and validation performed. Keep lengthy audit evidence in a directly linked reference. Do not label changes preserving Ethan's expressed general-behavior preferences as self-improved, invent historical provenance, or overwrite intervening manual changes.

## Skill usage announcement

Whenever this skill is used, tell Ethan in commentary before taking any skill-directed action. Name the skill and briefly say why it applies. Use the **Skill use** announcement format defined in `response-preferences` when available, and preserve explicit silent-use exceptions.

## Scope and owners

This skill owns build configuration, readiness between manufacturing stages, assembly repeatability, quality criteria and the production handoff. It is Wand-specific; do not apply its hardware assumptions to Control Stones.

When sourcing a manufacturer, read and follow **Manufacturing** in the user's global `AGENTS.md` and the vetting skill it points to. Before recommending or choosing any factory, disclosing non-public designs or commissioning samples or orders, require a documented check for copying and selling customers’ products without permission. Include outsourced prints, assembly and subcontractors. If the guidance or evidence is missing, keep the candidate unvetted and pause those steps. Keep findings in the private supplier plan. User-requested — 2026-12-31.

| Work | Owner |
| --- | --- |
| Mechanical requirements, corrections and fitted feedback | [model-user-requirements](../model-user-requirements/SKILL.md) |
| CAD, printable parts, assembly guides and model-author roles | [magic-wand-print-design](../magic-wand-print-design/SKILL.md) |
| Actual sliced holes, supports, removal routes and weak points | [printability-audit](../printability-audit/SKILL.md) |
| Loom, pads, soldering, board identity and electrical checks | [magic-wand-wiring](../magic-wand-wiring/SKILL.md) |
| Firmware, receiver, profiles, publication and private installation | [magic-wand-dev](../magic-wand-dev/SKILL.md) |
| Printer setup, material loading and authorised print execution | Installed `3d-printing` skill |
| Current product plans, supplier research, quantities, costs and provisional palette | Installed `magic-wand-notion` and `learned-user-preferences` workflows |

Read the owning component's instructions and the relevant owners above for the work actually requested. Planning does not require running CAD, a slice or hardware tests. Keep verified technical lessons in the existing [component learnings](../../../magic-wand/LEARNINGS.md), rather than creating another incident log.

## Establish the build and its evidence

1. Find the existing manufacturing and prototype plans through the private planning owner. Read the relevant product/production research before proposing a new supplier route or board. Update the existing plan; link its canonical preference and decisions from related design or sourcing plans instead of copying maintained text. Keep observations, preferences, candidates and approved specifications distinct.
2. Identify the intended complete unit: mechanical family/revisions, actual bought-part variants, hardware profile, firmware/control version and assembly method. Use the [assembly catalog](../../../magic-wand/hardware/carbon-rod-holders/assembly/catalog.json) for selectable revisions and the matching [prototype records](../../../magic-wand/prototypes/README.md) for hardware evidence. The newest catalog entry is not necessarily the last physically working build. Preserve immutable baselines.
3. Keep each value with its existing owner: CAD parameters, requirement IDs, profile facts and `wand.json`. Compose the build's parts list and handoff from those sources; do not introduce a competing pin map, dimension list or manually synchronised BOM. Identify bought parts and consumables not yet specified, including connectors, insulation, tape and adhesive. Research candidates are not fitted parts or approved substitutions.
4. Record the exact evidence for the requested stage. Separate source/export checks, actual slice inspection, completed printing, cleaned-part fit, assembled function and Ethan's physical acceptance. Keep the exact source revision, artifact hashes, process/settings and specimen identity with results; private unit identifiers and calibration stay private. A physical failure reopens the affected checks despite an earlier CAD pass.

## Materials, colour, finish and tolerances

- Consult the canonical private palette before making design or manufacturing choices. A liked prototype appearance or wire colour is a provisional aesthetic preference until adopted for a particular part/process. Do not infer electrical function from colour, change the wiring scheme, or settle exact RGB, filament, supplier or finish from an informal reaction.
- Compare material/process candidates against the actual part's needs: appearance and touch, fit-critical surfaces, spring/friction behaviour, loaded sections, cleanup, assembly and repeatability. Keep digital appearance, physical samples and accepted finish distinct. Record unresolved choices in the plan without selecting them as final.
- Derive fit targets from actual specimens and the last successful assembly. Record nominal dimensions, measurement uncertainty and observed variation separately; do not invent a universal clearance or tolerance from one fit. Check the complete populated and prewired insertion, closure and removal routes, not just the seated pose.
- A change of material, colour formulation, finish thickness, print process, orientation, nozzle, settings or bought-part variant may invalidate prior fit/strength evidence. Identify the affected interfaces and requalify them with representative samples and the owning CAD/slice checks. Do not carry a PETG prototype's flexible catch or friction fit unchanged into another process on assumption alone.

## Move from prototype to repeat builds

Choose the next stage from current evidence and the actual requested quantity; do not treat the following as permission to execute it.

- **Fitted prototype:** settle the exact build, cleanup, component fit, insulation, assembly routes and functional trial through the owners. Explicitly retain unverified force, strength, fatigue, comfort and durability.
- **Repeatability trial:** repeat the proposed process and assemble representative bought-part specimens. Record variation, failed fits, cleanup/rework and assembly time. One successful print or one fitted sample does not establish batch yield or production tolerance.
- **Pilot:** define assembly instructions, meaningful per-unit acceptance checks and how defects/rework are handled before making the batch. Use the existing plan's sample-approval and quantity gates; do not invent an order size. Keep pass/fail criteria measurable or observably explicit, with thresholds justified by requirements and trials rather than invented numbers.
- **Production handoff:** freeze the agreed build and sample/process evidence below. Unresolved fit, identity, assembly or acceptance criteria block a production-ready claim. A supplier's different process or proposed substitution returns the affected features to qualification.

For assembly and QA, cover the complete Wand rather than PCB assembly alone: supplied parts, printing and cleanup, mechanical retention, protected battery and wiring, programming, pairing/calibration, functional checks and packaging as applicable. Use the wiring owner's unpowered checks before an authorised powered test. The carbon frame is not electrical insulation; inspect the actual solder, leads and insulating barrier through the assembly routes. Firmware programming and live acceptance belong to the private installation workflow, never this public checkout.

## Sourcing brief and production handoff

Apply the [manufacturer check](#scope-and-owners) before a quote upload or handoff, including when a supplier changes sites or subcontracts work.

Before preparing any supplier or manufacturer files, even for a prototype, read and follow [Development engraving](../magic-wand-print-design/SKILL.md#development-engraving). Verify the actual outgoing package is free of development marks.

For an actual sourcing or handoff task, prepare only the relevant items in the existing plan/package:

- The agreed unit configuration and source commit; editable CAD, generated exports, matching assembly guide and hashes. Identify printable parts, bought references, disposable helpers and reused parts.
- The parts/consumables list referencing canonical owners; exact variants and approved substitutions, customer-supplied versus maker-supplied items, and unresolved identities.
- Fit-critical features and requirement IDs, intended material/finish/process, sample approval criteria and which changes require requalification. Link dimensions to their source rather than transcribing them.
- Illustrated assembly and cleanup order, access/retention checks, per-unit inspection and functional test procedure, acceptance/rejection and rework rules; preserve a retained approved sample where agreed.
- The programming/test interface and matching firmware/receiver versions, with private pairing, calibration, credentials and unit records separated from distributable sources.
- The actual requested scope and quantity: parts fabrication, complete assembly, programming/testing, packaging and shipping as applicable. Distinguish one-off setup/tooling, recurring unit work, waste/rejects, shipping and other landed costs; label unknowns.
- Evidence gaps, outstanding decisions and release authority. Before a sale or shipment, identify applicable product, radio, battery and transport qualification questions using current authoritative sources; do not imply compliance from a prototype or supplier capability.

Keep supplier claims sourced and dated in private research. A capability page, advertised price, MOQ or preliminary estimate is not an exact quote for the intended build. Reverify the relevant claims before using old research; record an actual quote's scope, exclusions, quantity, currency, validity and sample terms privately.

Drafting a plan or recording a to-do does not authorise vendor contact, uploading CAD to a quotation portal, orders, print starts or hardware changes. Use explicit current authorization for external actions. Keep private Notion identities, quotes, receipts, personal data, device identifiers and raw logs out of public files. Follow the root Git/check policy for checked source changes; this skill does not add a release or installation step to planning-only work.

## Evidence that changes manufacturing decisions

Read these when qualifying the corresponding interface or process; they are historical evidence, not a current production specification.

- [R87 physical fit feedback](../../../magic-wand/hardware/carbon-rod-holders-r87-friction-op1/fit-feedback.md) and [R90 fitted-specimen correction](../../../magic-wand/hardware/carbon-rod-holders-r90-op1-specimen/README.md): catalogue artwork and nominal motion checks did not establish the bought PCB's shape or successful seating. Repeated views of one artwork were not independent confirmation.
- [Support-filled working spaces](../../../magic-wand/LEARNINGS.md#2026-11-05--a-sliced-hole-is-not-clear-while-support-fills-it): inspect all extrusion types and the full cleanup/insertion route, not just slicer exit status.
- [Holder fit boundary](../../../magic-wand/hardware/carbon-rod-holders/README.md#fit-boundary): actual battery/solder/insulation envelopes matter; printed support does not insulate conductive carbon.
- [Mechanics report source](../../../magic-wand/hardware/assembly-blueprint/mechanics/report-source.md): derived calculations compose canonical inputs; assumed mass or hand pivot is not measured performance or comfort.

## User preferences

Read [user-preferences.md](user-preferences.md) when these instructions leave an open question about what the user wants from manufacturing, or when asked about an earlier decision or its reason. Settled work needs no history lookup. The current product palette and production choices stay with their canonical private plan.

## Completion

The requested plan or handoff names its build, evidence, open decisions and concrete next step. Verify saved private planning edits and return their actual links. Validate changed guidance, discovery links and repository privacy; commit and push only completed in-scope public sources. Report planning, quoted work, a released file, an assembled sample and accepted production as separate outcomes.
