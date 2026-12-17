---
name: magic-wand-measurements
description: Find, record and verify Magic Wand measurements and their sources. Use for actual weights, balance, dimensions, part or batch readings, bench observations and questions about what was measured versus estimated, even outside design work.
---

# Magic Wand measurements

Keep each observation with the build and conditions that give it meaning. Other work cites the original record.

## Continuous improvement

Read and follow the installed `skill-factory` skill’s `references/continuous-improvement.md` when using this skill. Preserve private evidence and retest the lookup if the index moves. Keep personal paths and measurement data out of this public skill.

## Skill usage announcement

Before using this skill, tell the user its name and why it applies using the `response-preferences` skill announcement format. Honour explicit silent-use exceptions.

## Find the evidence

1. Identify the part, build and condition the question concerns. A board alone, its holder and a wired assembly are different items.
2. In the user's private Agent Workspace, open the Magic Wand folder’s **Parts and purchase inventory.md**. For weights or balance, follow **Current assembly weight and balance record** to the matching dated record under **Weight and balance**. Check the record’s scope and source even when the latest date looks right.
3. For other observations follow the matching evidence in the private Magic Wand **Bench checks**, the component’s prototype record or the [model requirements](../model-user-requirements/SKILL.md) and its private evidence map. Consult the original report, photo, instrument log or relevant session if a reading is unclear. If the private records are unavailable, say what could be checked. Never turn a specification, CAD dimension or slicer estimate into a physical result.
4. Give the value, unit, what it includes, method and source link. Distinguish user reports from directly observed tests, calculations and estimates. Say which detail remains unknown before asking for a new measurement.

## Record a reading

- Update the owning private record or add a dated record alongside it and link it from the index. Include the build, part, date, reading, unit, method, conditions, source and any unknown attachments. Record instrument and precision when known. A more precise version of the same reading replaces its rounded value. Preserve independent readings and older builds.
- Keep raw readings once. Derive results from the inputs at full precision, showing the calculation and rounding only for presentation. Link other views to the source. Reopen the entry through its index, check its provenance and recompute any results.
- Keep design decisions in the model catalog and wiring assignments in their existing profiles. A measurement alone authorizes no redesign, print or device action.

## Example lookup

Use the inventory’s 17 December 2026 direct-wired build as the loose-wire example. Divide the combined weight by the count for an average per cut wire. Use the combined length in metres for mass per metre. These are batch averages before trimming and soldering. For a key holder, check whether the scale supported one end of a wand or weighed the detached part. A calculated weight of the permanent plastic is a separate estimate.

## User preferences

Read [user-preferences.md](user-preferences.md) only for unsettled preferences or questions about a past decision. The measurement evidence stays in its own records.
