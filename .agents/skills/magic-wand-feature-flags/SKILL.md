---
name: magic-wand-feature-flags
description: Use before adding or revising a Magic Wand feature, including gestures, visuals, Debug trials and returning an older behaviour. Covers switch reuse, versions, On/Off defaults, Main (Pinned) and More, badges, help, tests and installed verification. Also use when a feature seems missing or switched off.
---

# Magic Wand feature flags

This skill owns how Wand features are introduced, compared, presented and checked. Other skills can link here. The Receiver owns actual settings and the Debug model owns presentation.

## Continuous improvement

Keep this the single instruction source. When available, read and follow the shared [Skill Factory guidance](../../../../../.codex/skills/skill-factory/references/continuous-improvement.md) for verified improvements, routing and validation. For a standalone checkout, preserve explicit choices, record verified lessons in the component's [learnings](../../../magic-wand/LEARNINGS.md) and check the affected paths. Keep private evidence out of this repository.

## Skill usage announcement

Tell Ethan which skill is active and why before taking skill-directed action. Follow the Skill use format in `response-preferences` when available, including its silent-use exceptions.

## Before adding a feature

- “Every feature I ask you to add should be behind a feature flag by default.” This includes a new interaction, visual effect or diagnostic. Give it a working switch in Debug. Keep independent choices separate. A repair that restores an agreed behaviour can stay behind the owning switch. User-requested 24 Dec 2026.
- **New flags start ON, at the top of Main (Pinned feature flags), with Experimental.** “They should be on and in main.” This replaces the earlier More placement and blanket off-by-default trial. A specific decision about a particular feature wins. Do not bulk-enable existing switches, discard explicit overrides or combine incompatible options. Record any exception and its reason beside the relevant default or placement, and test it. User-corrected 27 Dec 2026.
- “If there's already an existing feature flag, use that instead, but just bring it to the top as if it was new so we don't make duplicates.” Check what the code actually does first. Tell Ethan which control was reused. Bring a revised feature back to the top, keep its on/off choice and put real earlier behaviours in its version menu. Update its trial status for a new experiment. User-requested 25 Dec 2026.
- Before changing input timing, read and follow the [delay boundaries](../../../magic-wand/AGENTS.md#boundaries). Explain the cost and get explicit confirmation before adding a delay. The default-on rule never authorizes latency. Keep safety, hardware compatibility and prerequisites intact.
- Keep appearance and input independent when they can be tried separately. For example, animating a highlight must leave the selected item and action unchanged. A different selection rule is a behaviour change.

## Follow one setting through the app

Before wiring or diagnosing a switch, read [how Debug flags work](../../../magic-wand/hardware/xiao-wand-dashboard/FEATURE-FLAGS.md) and follow the [control version rules](../../../magic-wand/AGENTS.md#control-versions).

1. Trace the actual key from [WandSettings.swift](../../../magic-wand/receiver/Sources/WandSettings.swift) to the running reader, native controls, MCP and [Debug model](../../../magic-wand/hardware/xiao-wand-dashboard/model.mjs). Use the same controller for changes and readback. Keep temporary settings out of browser storage. Display the current choice, default, any session override, and whether the active device and mode can use it. Explain inactive states, missing prerequisites and what to do next.
2. For one behaviour with multiple implementations, use one On/Off switch and `WandSetting.previews` as the version catalogue. Latest uses the actual newest behaviour. Name and explain each real older choice. A deliberate preview survives page reload and reconnect in the same Receiver session. Latest, Reset and a fresh Receiver session end it. Never restore a stale version silently. Keep independent On/Off choices intact.
   - “If we revert to an old version” give the rollback its own next version and show the original in parentheses. For example, **Latest · V4 (restores V2)** becomes **V4 (restores V2)** when V5 ships. Record the source once in the owning native preview catalogue (`restores: [4: 2]`). Keep the original entries and their behaviour. A manual V2 preview stays **V2 this session** even if Latest behaves the same. A partial return with changed behaviour is a new variant. Check both menu sizes, history, help and Reset in the app and browser. User-requested 1 Jan 2027.
3. Keep compatible flags independent. Enforce genuine exclusions in the controller and explain the alternatives, the selected state and the default. Group related ordinary cards visually with a shared outline or links across groups. Explain derived states on those cards. Avoid duplicate panels, switches and conflicting writers.
4. List exactly what Reset overrides will change in its help, including version previews and resulting values. Check the empty case. Preserve unrelated settings, calibration and presentation order. Durable defaults are agent-mediated. Keep the distinction between resetting the session and changing a default.

## Main, More and the card

- “I’m only going to look at the main one.” Keep every outstanding Experimental flag in Main for feedback, including older trials and revised controls. Check the whole catalogue with fresh and saved pin orders. Preserve explicit decisions to accept, dismiss or move a card and keep individual On/Off choices separate from placement. User-requested 27 Dec 2026.

- Promote or pin moves to Main. Demote, relegate or unpin moves to More. These change placement only. Most recently demoted first in More, using `movedToMore`, including earlier moves. Preserve the user's drag order for remaining pins. After explicit positions and demotion order, list default-on first and keep the labelled older or experimental group in More. Only the switch changes On/Off. Text, help, previews and dragging the handle must be safe to use. User-requested 13 and 23 Dec 2026.
- Use the Debug model for badges in both groups. Mark Visual, Behaviour or both. Use Debug for measurement-only flags and explain what they measure. Keep Experimental until Ethan explicitly accepts the feature or removes that label. Enabling, liking or moving a card alone does not graduate it. The 27 Dec acceptance of the then-current More list covered that set only. Explain what to try, the downside and how to revert. User-requested 24 and 27 Dec 2026.
- When a request might contradict an earlier one, check the [original decisions](user-preferences.md) for the same action, mode and gesture. Follow the latest clear request. Show **Previous contradiction** on the affected card wherever it appears. On hover and keyboard focus, explain what was requested before, when, what changed and which behaviour now applies. Use the card’s dated history as the source. If the earlier request was broader, say why it might apply without claiming it named this control. A different context, an old default alone or a compatible refinement does not warrant the badge. User-requested 29 Dec 2026.
- Only confirmed verdicts get “(Good)” or “(Bad)” before the name. Keep one current reason in `GOOD_REASONS` or `BAD_REASONS` with a developer note in help. Put Bad in More unless it adds delay, in which case keep it in Main. Recheck the reason after behaviour changes. A default, an off trial and uncertainty are all insufficient evidence for a rating. User-requested 23 Dec 2026.
- Keep “Added … ago” and show “Updated … ago” with the same formatter after an actual behaviour change. Explain what changed on hover. Builds, reordering and wording alone leave both dates intact. Include live input and a short visual example for each new feature. Show examples for Main and active options in More. Avoid running hidden previews or continuous heavy animations when idle.
- Use the shared [Wand help rules](../magic-wand-dev/SKILL.md#wand-help-and-wording). Give every control, badge, version and disabled state useful, pinnable help on hover and keyboard focus. Respect the user's hover delay, with direct activation immediate. Link named related flags to their cards. Include the original motivation and dated decision history on every On/Off control, including More. Distinguish a trial, a default and a confirmed decision. Explain what changed the user's mind. Verify reasons, leave unknowns clear, and omit private transcripts.
- Say “Uses Accessibility API” where applicable and explain why. Keep delay badges in both groups. Explain the affected action, how much time, when and whether it overlaps, replaces or adds to another wait. Separate conditional holds from measured processing and unknown device or display time. Keep the top summary honest and link to the breakdown. Avoid summing overlapping waits.

## Check the result and install regularly

- When a Debug control relies on a native capability or opens a native view, read and follow [the Debug checks](references/debug-checks.md) before starting the full build. Check the same path in the packaged app before installing.
- Compare the prior shipping catalogue with the candidate. For **each** new or revised control, check the actual native default, Main/More and position with fresh and saved order, badges, help and effective behaviour. Require a specific exception for a new off or More default. Check existing pins, unrelated settings and deliberate overrides separately. Check a clean start, upgrade, stale saved state, offline, reconnect and Reset.
- Compare identical inputs with the switch off, Latest on and **every real earlier version** explicitly selected. Test interactions, return to Latest and isolation of unrelated flags. Toggling, stale data, reload and reconnect must never silently downgrade a feature. Verify the action behind the label and its timing. Replay Visual-only changes both ways and check actions and selections match. Report any missing comparisons.
- “Test on the fleet.” Use an idle fleet Mac isolated from Ethan's desktop and audio. Stop on activity or focus changes. Use silent media with no audio stream. In browser and native Debug, open the actual menus and select options in Pinned, More and enlarged views. Check drag, keyboard, help pinning, outside click, Escape, narrow widths and live updates. Count missed clicks and accidental previews. Inspect rendered results visually. Fix regressions and repeat. User-requested 27 Dec 2026.
- Deliver each checked, usable change regularly through the [Wand workflow](../magic-wand-dev/SKILL.md#workflow) and [private installation procedure](../magic-wand-dev/references/receiver-installation.md). Keep recording and active use safe. Verify the running build, default, current value, preview, placement and actual output after installation. Distinguish source, tests, installed result and physical acceptance. Name any blocker and resume when safe. User-requested 27 Dec 2026.

## User preferences

When a previous decision or unresolved preference matters, read and follow [user-preferences.md](user-preferences.md) before deciding. Routine work needs no private lookup.
