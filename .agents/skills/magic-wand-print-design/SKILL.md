---
name: magic-wand-print-design
description: Revise Magic Wand printable hardware, CAD, assembly previews and Bambu projects, including prototype engraving and clean manufacturer exports. Preserve the helix, tapered silhouette, both handed grips and tested interfaces. Use the requirements catalog before changes and audit the actual slice.
---

# Magic Wand print design

Read this skill before any wand CAD, print-layout or mechanical preview change. Follow the repository's magic-wand-dev skill and hardware lessons. Mechanical print versions are separate from firmware control versions.

For product material, colour or finish choices and moving a fitted prototype toward repeat builds or production, use [magic-wand-manufacturing](../magic-wand-manufacturing/SKILL.md). Consult its canonical private preference route before settling appearance; keep CAD authoring and the slice audit with their existing owners. User-requested — 2026-12-06.

Before changing any part, invoke [model-user-requirements](../model-user-requirements/SKILL.md). Look back at earlier requests and hands-on results, including the last fitted version that felt right. Capture new direction and use the still-applicable requirements in the design, assembly, print inventory and checks.

Before running CAD, exporters or geometry probes, follow the printability audit's [allocation-efficient geometry workflow](../printability-audit/references/geometry-budget.md). Use complete batched queries and serial owned jobs; fix excessive allocation rather than imposing hard RAM limits or a host-pressure gate. This applies to implementation and reviewers alike. User-corrected — 2026-11-06.

## Continuous improvement

Where installed, read and follow Skill Factory’s shared guidance in `references/continuous-improvement.md`.

Preserve Ethan's explicit project rules and useful verified mechanical lessons here or in the owning component's LEARNINGS.md. Refine guidance when it changes future design decisions; preserve unrelated rules, distinguish measured evidence from physical acceptance and keep guesses, private transcripts, paths, receipts and credentials out of public files. Mark agent-discovered material workflow additions Self-improved with date, reason and evidence; user-requested changes retain their own attribution. Validate affected models/checks and the skill before finishing.

## Skill usage announcement

Tell Ethan this skill is active and briefly why, using response-preferences when available. Reuse the announcement for the same ongoing model work.

## Model changes

User-corrected — 2026-12-22. “Use Opus from now on until I say otherwise” for Magic Wand mechanical design. Use the latest supported Opus through the installed `invoke-claude` workflow with the existing subscription for the CAD implementation. Follow the latest explicit user choice. This replaces the 19 December Codex-only author choice for this work. Keep independent verification and a single physical print owner in the printing chat. Model preference alone never starts a print or authorizes API billing.

- Recover relevant prior work, requirements, intentions, design decisions and fitted results first. Reuse measured references, checker and export commands. Distinguish intended wiring and nominal dimensions from the actual connected assembly. Include wires, solder joints and the entire keeper closure path. Make missing measurements explicit.
- Edit the owning CAD, including shape, mechanism, interfaces and ergonomics. Use targeted probes and iterate until the measured constraints are met or the remaining physical uncertainty is clear.
- Check the exported assembly and actual sliced paths independently of the authoring calculations. Cover holes, supports, likely snap points, the viewer, packaging and publication through their existing workflows. Consolidate measured failures, correct the source and rerun every affected check. Skip ceremonial reviews.

Read [user-preferences.md](user-preferences.md) only when an unsettled design or model-authoring choice needs the original preference context.

## Development engraving

User-requested — 2026-12-25. Follow [development-design-mark](../model-user-requirements/catalog/all.json) from the next Wand build. “So I know which model did the recent design.”

- For development prints, engrave the verified design model and version on each independently testable design. Take the latest geometry author's identity from the actual design run. A reviewer, slicer, reprint or print operator doesn't change that credit. Keep attribution with the revision source and derive the short text and plate record from it. Include the part revision when space permits. Preserve distinct credits on mixed plates. Never guess a model from a default. If unknown, use the revision and flag the missing credit.
- Start from the clean parametric solid. For a flat face, [development_mark.variant](scripts/development_mark.py) takes the unmarked Manifold solid with the outward normal along +Z, `build="development"`, `label`, `center=(x,y,z)` on the face and `backing_mm` for the necessary remaining solid wall. Transform back before export. Use the [paired output tests](tests/test_development_mark.py) when revising the helper.
- A face-up trial with the R134 A1 mini settings (0.4 mm nozzle, 0.2 mm layers) resolved 4 mm capitals at 0.8 mm pitch and the compact `GPT 6.3` at 3 mm high (`pitch=.6`), both 0.4 mm deep. This is slice evidence only. Recheck for the actual material, surface and orientation.
- Prefer a visible unloaded face away from skin, sliding fits, wires, clips and stress points. Shorten the label or split it across lines before shrinking strokes. For tiny or thin parts with no safe face, mark their existing removable pad or runner where feasible and record which parts it identifies. Otherwise flag the omission. Keep the working part strong. Inspect the marked mesh, remaining walls and actual extrusions across every lettering layer for readable text, including decimal points and orientation.
- For **any manufacturer build**, including samples, generate from the same unmarked source with `build="manufacturer"` or bypass the cut altogether. Never send the marked prototype archive. Reopen the outgoing geometry, drawings, previews and any supplied slice. Check against the clean solid for no letters or recesses, including on disposable helpers. Keep development files out of the handoff.

## Prototype holder priorities

User-requested — 2026-11-07: think through the whole held assembly from the actual components before redesigning it, so avoidable fitting and comfort mistakes do not keep requiring another print.

- The parent agent gathers the bought component identities, authoritative drawings, relevant earlier decisions and working-reference photos, then gives the model author the whole source-linked fit brief. Separate fitted or measured parts from catalogue assumptions, basket ideas and later orders. Inspect the photos themselves; preserve unresolved dimensions as unknown rather than certifying a generic CAD reference as the bought assembly.
- Use the [carbon-rod catalog](../model-user-requirements/catalog/carbon-rod/) for the working fit, lightening, skin contact and assembly requirements. Inspect the complete prewired insertion and withdrawal path, the fitted finger-rest area and the loaded roots. Compare mass, remaining section and sliced paths against the last working reference.
- For any original or replacement key holder, follow [Complete key-holder plates](#complete-key-holder-plates) before slicing and again before Send.
- Use the [purchased tube mesh](../../../magic-wand/hardware/carbon-rod-holders/README.md#carbon-rod-in-3d-models) for component and whole-rod views. Check retained and released poses with the correct bought geometry.
- Check deposited plastic on both base layers and through the tower foot. Compare the [R48 wide pad](../../../magic-wand/hardware/carbon-rod-holders-r48-edge-click/README.md#wide-pad-print-retry) on heavy parts. Inspect cut points, local ties on fixed faces, brim clearance and slicer collisions. Keep wells and sliding routes open.
- Generate the guide alongside each new model version from its actual meshes and checked motion. Register it in the [assembly catalog](../../../magic-wand/hardware/carbon-rod-holders/assembly/catalog.json), keep old versions selectable, and make the latest checked revision the default. Identify disposable print helpers separately from installed parts.
- User-requested — 2026-12-17: “Everything needs to go in the wand assembly.” Before sharing **any** design detail, intermediate result or review request, integrate the change into the normal Wand Assembly from the real CAD. Open the user-facing viewer, update an existing tab that still points at an older revision and visually check the changed part in place, with the relevant motion and surrounding parts visible. Check the default and the exact component link. A separate preview, an export or a successful load alone cannot establish what the user sees. Include that working link from the first design update. Continue authorised work without waiting for another approval. Report operational or safety issues promptly.
- User-requested — 2026-11-20: “always send me the link to the 3D model in the viewer.” Include a clickable viewer link to the relevant revision and component in every Magic Wand 3D-model handoff. Verify that the link renders the intended model before sending it. When only disposable print helpers change, reuse the assembly guide for the same permanent geometry.

These prototype-holder priorities do not import the full Shard wand's helix or loop geometry into carbon-rod accessories. Keep the applicable design's established interfaces and ergonomic layout.

## Complete key-holder plates

User-corrected — 2026-12-27. “Every single time, it should print with all the components it needs.” [complete-key-kit](../model-user-requirements/catalog/carbon-rod/key-holder/kit.json) applies even to unchanged fittings. A short list of changes or an earlier plate cannot narrow the kit.

- Run [key_kit.py](scripts/key_kit.py) from this skill. Use `plan --scope keys` for a holder and `plan` for the full Wand. Build from the matching assembly. The full Wand adds the XIAO assembly and cable fittings. Optional grip trials stay in the spare-space workflow. A named request for specific parts only can use repeated `--only PART` with the original request in the private record.
- User-requested — 2026-12-28. Include spare keeper plugs whenever printing a XIAO holder. Use `plan --scope xiao` for that holder alone or `plan` for the full Wand. [XIAO print kits](../../../magic-wand/hardware/carbon-rod-holders/print-kits/) applies [sense-lock-peg-spares and sense-lock-peg-cleanup](../model-user-requirements/catalog/carbon-rod/sense.json). Check the peel tab on each copy in both slices. Count only the installed plugs in the viewer. Archived fitted-only layouts reproduce past jobs.
- Use `plan --scope keyboard` for the [keyboard mount](../../../magic-wand/hardware/carbon-rod-holders-r145-easy-swing/). It fits a Wand that already exists, so the clip and ball are a kit of their own and never join the full Wand's list. Its `kit` build stage writes the checked print-only file.
- For an explicit request to print the key holder and keyboard mount together, use `--scope keys+keyboard`. Check both complete kits against one guide and the new combined slice. Keep any rod end for handheld use off the mounted Wand.
- Use the same scope and guide with `check FILE.3mf [SECOND.3mf ...]` on each complete set of native slices, the reopened slices and finally the exact print-only files before Send. Use `--guide PATH` for a specific matching revision. Keep labelled split plates together in the count. Declare each approved spare-space part with `--extra PART` and still check the original plate unchanged. Never count supports, brims or a second copy of the wrong fitting.
- Resolve every missing, skipped, empty or unexpected part. Check the guide, mapped meshes, deposited details and removal access. Save the checked receipt. Run the same check on the actual Send selection with `--receipt PATH` to compare the guide, archive and G-code hashes before sending. At finish compare the plate to that list, recording obscured or failed pieces separately.

## Printed-loop and Shard design checks

Use the [printed-loop requirements](../model-user-requirements/catalog/printed-loop.json) and the applicable variant. Read the frozen [V20 design principles](../../../magic-wand/hardware/printed-loop-wand/v20/design-principles.json) for its anchors, offsets and band dimensions. Use the [Shard R2 source](../../../magic-wand/hardware/printed-loop-wand/shard-tube-r2/README.md) for its distinct loop mechanism and trial recipe.

Check the fitted and bare wand on both hands. Compare the cap, controls, cell, wire passage and detachable loop through their entire travel. Preserve old revisions and delivered files. Keep editable sources and regenerated exports together and deliver the new revision and supporting files to Downloads.

## Before calling it final

User-corrected — 2026-11-18: Start from the large per-part bases specified above, then use each part’s print history to refine them. Every time a component pops off the bed, enlarge its own footprint for the next attempt. When a key-holder support lifts, widen the affected support foot. Keep a proven broad base on a part that stayed attached. If the base stayed on the bed, inspect the break or tear-off ties before changing the footprint. Irregular feet may fit around one another. Keep them independently removable, clear of nearby parts, hardware openings and the wipe tower. For the key holder, verify that its local supports carry the overhangs and can slide out.

User-corrected — 2026-11-11: “not regularly, but just before printing and then iteration.” Slice and inspect the finished candidate before printing each iteration. Use the printed result and Ethan's feedback to revise the design, then slice and check the next finished candidate before its print. Repeat affected checks when a repair changes the checked print file. Reuse unchanged checked results; a commit alone does not require another slice. This supersedes regular interval slicing and the earlier before-committing wording. Keep the final printability audit and checks of the delivered file.

Before finishing every model or print project, use the repository's [printability-audit](../printability-audit/SKILL.md). It owns the independent assessment of actual holes, support removal and likely snap points, with minimal design changes. Measure the resulting meshes and deposited paths independently of the input dimensions.

Map each requested change to a source parameter or feature and a check. Compare old/new assembled views, not just the print plate. Check the core-radius profile for monotonic taper; explicitly check the helix is generated. Inspect both handed handles and count both in the actual 3MF build. Check new joints inside the chosen silhouette instead of making the silhouette fit arbitrary collars.

Run manifold, wire/board/USB, joint motion and lid capture checks as applicable. Slice in the actual PETG setup and compare like-for-like material estimates, including supports. Support contact blockers do not alone stop tree branches or descending normal-support columns entering hollow passages; block their landing-source regions where needed and inspect sliced paths. Separate CAD clearance, slicer evidence and physical print acceptance. If the battery product is still unknown, retain its provisional status rather than inventing a fit.

## Verified design lessons

These dated examples explain trial outcomes and earlier directions. Resolve current requirements from the catalog before applying them to another revision. Before work, read the applicable lessons here and in magic-wand/LEARNINGS.md. Preserve worthwhile verified improvements during the same task; this does not create a background learning process.

- 2026-10-26 — Explicit user correction: the V3 candidate lost the helix and used narrow spans between wider joint collars. Preserve the helix and a monotonic shaft silhouette while hollowing/thinning the interior. Source geometry and assembled preview establish the regression; neither the old nor replacement design is physically strength-verified.
- 2026-10-26 — Explicit project requirement: complete means both handed handles. Exporting a right-hand STL separately does not meet that requirement if the opened complete 3MF has only the left handle.

- 2026-10-26 — Explicit button-mount correction: use a small rounded thin plate that slides down from above directly into integral wand guides. No bulky cassette, separate printed cap/keeper or glue. Keep the bought keycap distinct from printed parts. Back the socket recess and use a small cable outlet rather than a generic large opening into the hollow grip. Check the full insertion path in both hands and past neighbouring buttons; an assembled pose alone is insufficient.
- 2026-10-26 — Mass comparisons must contain exactly one complete wand per row (one handed grip plus matching shared parts). Report printed-parts mass separately from support/brim and keep original print settings distinct from a matched-settings comparison.

- 2026-10-26 — Explicit handle correction: keep the mug loop at the butt with removable-cap clearance, controls above and clear of it, and greater outward projection in the upper/thumb region than in the lower return. The user corrected the earlier sloping-arm interpretation: keep loop orientation and button angles unchanged. Vent holes must reach the inner hand-contact face, not only the broad side faces. Check both hands and the whole assembled relationship; isolated button coordinates are insufficient. CAD passage probes and sampled sliced paths establish clearance, not physical comfort or cooling.

- 2026-10-26 — Current loop requirement: detachable without unplugging wiring, using the same mounts on both handed stems. Check the entire released slide past caps, positive radial/lift capture and a small print coupon. A geometric spring-deflection envelope does not establish PETG force or fatigue life. The user rejected the open-braid interpretation: keep the supporting tube and entire raised helix strips continuous. Cut independent elongated slots between those strips, preserving longitudinal lands and local solid collars/hardware protection. Do not turn the helix itself into holes. Use elongated loop slots instead of little bores. Inspect sliced paths and actual single-wand extrusion mass.

- 2026-10-26 — The subsequent narrow-slot V10 fallback was also rejected: it was too closed and the little apertures looked arbitrary. Preserve the solid decorative strips and established silhouette while using broad, regular curved cells with separate continuous axial rails and short connecting webs. A rejection of an unsupported braid does not authorize a nearly closed tube. Compare assembled old/new views at useful scale; keep aesthetics, opening area, sliced mass and physical strength as separate claims. V11 is a checked candidate, not user acceptance.

- 2026-10-27 — Explicit V12 refinement: slightly smaller individual handle openings, more flowing Art Nouveau leaf curves, smoother and slightly thicker connecting lines. Preserve the established helix, taper, controls, both hands and mechanisms. Verify reinforcement in the final hollowed solid: V11's nominal 1.4 mm grip rails were trimmed to 1 mm by the later core subtraction. V12 adds grip rails after hollowing, removing hardware clearances separately; material probes establish added depth, not breaking strength.

- 2026-10-27 — Verified cam preload check: test contact throughout the rigid mount’s available float, not only at the nominal assembled pose. A tiny spring-tooth interference can disappear before the dovetail takes up its clearance. V14 retains tooth contact through its free radial travel and separately checks the seated/released spring envelopes, two-handed motion, independent hard stops and printed coupon. These geometric checks do not measure PETG force or fatigue.

- 2026-10-27 — Current switch correction: remove the projecting square pocket surrounds. Recess the thin mounting plate/socket into the existing curved stem, retaining them with small side claws and lower stops; the bought keycap is the visible cover. The V16 radial clip entry supersedes the older top-slide-guide requirement. Keep actual socket holes and button positions. Wires never retain the switch mechanically. Check released-claw insertion, positive capture and full cap stroke in both hands; print the small fit test before the stems.
- 2026-10-27 — Verified orientation correction: V15 rotated its thin XY switch plate 90 degrees and printed it upright despite a comment claiming it was flat. Inspect the actual exported transform and lowest-face contact area. V16 turns the broad plate face onto the bed, leaving its small rear feet upwards; its 2.5 mm print height replaces the prior 17.2 mm height. Check the prepared project, not the comment.

- 2026-10-27 — Verified deeper-switch interference: after moving pockets inward, hidden detachable-loop reinforcement was unioned after the switch clearances and filled part of the right thumb socket seat. Subtract control pockets and clip relief from that reinforcement before union, and check every socket and switch in both handed stems. The sliced extrusion check detected ordinary wall paths inside the right socket despite the earlier left-only component check. Geometry and toolpath clearance remain distinct from physical fit.

- 2026-10-27 — Latest handle correction supersedes V17: both loop ends must run directly inward into the wand, with matching broad seats and substantial captured pegs entering recessed holes. Do not replace a dangling toe with a rounded U return, bulb or a handle hovering on exposed thin pins. Inspect top and bottom in close-up, attached and removed; check inserted shoulder material, nominal clearance, load-bearing stops and the complete locking/release motion. A visually continuous seat and geometric capture do not establish printed strength. Slim the lower grip while preserving the wire bore, battery cap and complete helix outside necessary local mounting openings.

## Main Shard mechanical repair — latest correction (2026-10-28)

The user explicitly instructed work on main again, on top of its Shard Tube model. The separate V20 snapshot remains preserved. This instruction overrides the earlier snapshot-branch-only workflow for this repair.

- Actual physical assembly failures override a previous CAD-only “passed” claim. Do not defend a tight or fragile nominal fitting as physically working. Keep the butt/control anchors while replacing the failed mechanism.
- Current R2 loop candidate uses two recessed curved hook receivers: radial entry with the loop 4 mm low, upward slide into closed load stops, then a separate keeper inserted inward, turned 90° and pulled outward 0.65 mm into anti-turn notches. Push inward before turning back to release. This replaces the failed whole-loop cam and flexible catch. Remove the battery cap for the handle's travel; close it only after seating the handle. Verify the whole moving loop and whole locked loop+key, not only a peg or nominal pose. Physical fit/strength remain unverified.
- The user rejected the separate projecting square switch parts, carrier tracks and fragile printed claws. Use the bought Choc switch's own clips with an integral grip seat. Boolean every required post/pin/socket/wire void from the final union, after rails and receiver reinforcement. Each grip must export as one closed normal mesh. Slicer negative volumes are not a substitute for physical CAD openings.
- Verify the full battery/sled insertion from outside the open bottom, not only a cell already seated in its chamber. Keep an open ladder sled and thin guides, not a solid battery-shaped block. Use conservative rectangular cell geometry where the actual cell shape is unknown; do not conceal interference with rounded reference corners. Keep purchased dimensions provisional until verified.
- The optional heavier screw cap belongs below the hand. R2 adds 18 mm below the butt using 45% gyroid, 3 walls and 5 top/bottom layers; retain a lighter interchangeable cap. This is a tested print recipe candidate, not a permanent requirement to increase wand mass.
- Do CAD Boolean work outside Bambu Studio. Export the completed normal solids for slicing. Distinguish legitimate labelled print-support helpers from physical hole definitions. Retain the unchanged Shard cradle's checked back-flat/manual-low-back support recipe; unsupported orientations have actual floating starts. Check sliced support as well as model extrusion in its board/USB/wire/lock spaces.
