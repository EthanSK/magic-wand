---
name: magic-wand-dev
description: Use for Magic Wand firmware, native receiver, HUD or speech integration, installation, publication, hardware-prototype changes and version-linked behaviour snapshots. Keeps installed code, observed behaviour and published sources distinct.
---

# Magic Wand development

## Continuous improvement

Preserve Ethan's explicit project rules as requested in `AGENTS.md`. Improve this skill when
verified experience reveals a reusable decision or safeguard, keeping it concise and retaining
unrelated guidance. Put detailed evidence in `LEARNINGS.md`, not a growing task recap here.
Distinguish user-requested changes from agent-discovered lessons; mark the latter with a date
and evidence. Do not preserve guesses, private paths, logs or credentials in public files.
For the reasons behind user preferences, use the selective [preference lookup](references/user-preferences.md).

## Skill usage announcement

Tell Ethan which skill is being used and briefly why before taking skill-directed action.
Reuse an announcement for the same ongoing task; do not repeat it at every command.

## Workflow

1. Read [AGENTS.md](../../../magic-wand/AGENTS.md), the relevant [LEARNINGS.md](../../../magic-wand/LEARNINGS.md)
   sections and [SOURCES.md](../../../magic-wand/SOURCES.md). Inspect the actual source and Git state;
   preserve unrelated changes and identify the installed version before diagnosing hardware.
2. Use [BUILDING.md](../../../magic-wand/BUILDING.md) for the real build and connection architecture.
   This public checkout publishes sources; do not connect to, flash or restart hardware here.
   Authorized hardware changes run from the established private installation workflow.
For wand HUD controls, navigation, presentation, wording or lifecycle, read [the HUD interaction contract](references/hud-interaction.md) before editing. It preserves the detailed project rules previously in AGENTS.md.

3. Keep one Bluetooth owner: the installed receiver. Prefer diagnostics through its existing
   connection; opening a second connection can make a working device appear disconnected.
   Prepare and check updates before the short swap, preserving calibration and transaction recovery.
   For macOS Receiver replacement, follow the shared
   [temporary staging policy](../../../../../.codex/skills/development-workflow/references/macos-app-artifacts.md#temporary-staging-for-installed-apps)
   and the project [private installer interface](references/receiver-installation.md).
   The repository build command only builds/signs; historical inline swap commands and
   retained rollback paths are installation evidence, not reusable installation starters.
   Before any private installation, follow the Agent Flow recording/processing gate in the
   shared development-workflow local-installation reference. Do not restart while Ethan is
   using Agent Flow. Check its authoritative idle probe automatically; do not ask Ethan
   to declare idle when the app can report it. Recheck after the warning and leave Agent
   Flow itself running. A recording=false file alone is not the authoritative probe.
   Table-rest detection must not stop dictation or dismiss an explicitly open HUD.
   Ethan: “in the future just auto update.” For checked Wand application firmware
   in authorised development, use the existing private receiver updater automatically
   when idle. Ethan accepts the normal interrupted-transfer USB recovery risk for
   these updates. Keep the battery, identity, transfer and reconnect checks. This
   does not cover replacing the bootloader or a new risk. User-requested — 2026-12-12.
   For failed startup, missing callbacks or memory errors, first read the recovery lessons in
   `LEARNINGS.md` ("A partial live patch must not look ready" and "UART source echo is not a
   runtime response"). A matching runtime version is not proof of intact registered handlers.
   Prefer clearing interrupted console input and checking the actual callbacks before a full
   upload over a partial patch. Preserve saved code and establish a recovery path before `load()`.
   Report a receiver restart, a sent Puck reload, an observed device restart and restored cursor
   movement as separate facts; do not call the Puck restarted from a sent command alone.
   User-requested recovery guidance — 2026-10-24.
4. Do not add intentional movement latency without Ethan's fresh explicit confirmation.
   Function over aesthetics. When modifying controls, warn the person making the change
   about any proposed delay and get their explicit acknowledgement first. Explain how
   long, which actions would feel slower and whether waits add up. A brief flash when
   one action replaces another is intentional. Waiting just to hide it makes the control
   functionally worse. They can choose that trade-off once they understand it.
   Sensor sampling, delivered update rate and end-to-end latency are different measurements.
5. For wand CAD, mechanical previews or print projects, first read [magic-wand-print-design](../magic-wand-print-design/SKILL.md). Preserve the helix, monotonic shaft taper and both handed handles in the actual complete 3MF. For prototype changes, read [the prototype policy](../../../magic-wand/prototypes/README.md).
   Preserve the V1 baseline and feature flags. New hardware needs its own profile; do not
   silently redefine the original button positions, gestures, gains or colours.
6. Verify relevant source tests and the installed version, then distinguish hardware evidence
   from synthetic checks and Ethan's physical acceptance. Update `wand.json` with control,
   version or status changes. Import through `scripts/import_private.py`; do not publish
   private receipts, settings or logs. Regenerate with `python3 scripts/build.py`.
   Keep short, private examples of how it works tied to the installed version and source
   commit. Follow [behaviour snapshots](references/behaviour-snapshots.md) on actual-use days,
   after relevant changes and before completing a commit; reuse compatible evidence when
   nothing about behaviour changed. Check this history when comparing an old working version.
7. Select checks under the root [AGENTS.md](../../../AGENTS.md) policy, including its focused CAD/documentation checks and full-suite requirement for software/shared changes; perform applicable browser and real-device checks.
   Commit completed changes regularly. For an authorized publication, verify the remote
   commit, CI and deployed assets rather than stopping at a local commit.

For soldering, wiring identification or XIAO replacement, use [Magic Wand Wiring and Soldering](../magic-wand-wiring/SKILL.md) before proposing connections.

## New user experience work

Until Ethan says otherwise, use Opus without him asking for “implementing all new user experience related things”, including how movement and gestures feel. Use the existing subscription and session guidance. Codex reviews the code, tests it afterwards and owns delivery. Keep technical fixes with Codex and follow the project wording preference below. User-requested — 2026-12-25.

When a HUD interaction is removed or turned off, follow every path it changed. Check normal clicks, double and triple clicks, dragging and scrolling with Home and Current app left open as well as closed. Only an active menu interaction should take those inputs away.

For every new Wand animation and every pointer trail change, “do like a performance pass every time we implement” with Opus and Astra. Reuse the relevant session on the existing subscription. For the trail compare ordinary movement, fast sweeps repeated circles, scrolling with and without sparks, and monitor crossings before and after under the same conditions. Check frame-time spikes, gaps and idle work. Investigate regressions and improve what you can without slowing the pointer. Report what you measured, keeping visual frame costs separate from actual input-to-pointer latency. User-requested — 2026-12-25.

## Final request check

Ethan: “At the end of finishing work, you explicitly do a pass to make sure everything I asked for got done.” Before finishing, reread the original requests and every interruption, including corrections, handoffs and work done with Opus or other agents. Keep one checklist. For each question, give the answer. For each action, trace it to the actual change and the result of checking it. Check what was installed, what was observed on the physical Wand and what remains unverified separately. Finish missing work before reporting, or name the exact blocker. A subagent’s completion message alone is not verification.

## Debug feature flags

“Test on the fleet” so Ethan can keep using Agent Flow. Run interactive Wand checks on an idle fleet Mac, isolated from his active desktop and audio. Stop on a foreground change or user activity. For preview tests use media with no audio stream. Open each actual menu, choose an option and check what happened in Pinned, More and enlarged views. Cover offline, reconnect and a fresh session. Count missed clicks and unintended preview openings. User-requested — 2026-12-27.

Keep “Added … ago” and show “Updated … ago” beside it for a feature that changed. Use the actual date of the last behaviour change and explain what changed on hover. A new Receiver build, moving a card or editing its wording alone shouldn’t reset either date. Use the same relative-time formatter for both.

“Everything needs tooltips.” Every Wand control needs useful, plain-language help, including icons, menus, badges and disabled controls. Explain what happens and what to do if the control is unavailable. Use the shared help system. Verify hover and keyboard help, pinning, outside-click dismissal and Escape on the rendered controls, including during live updates and at narrow widths. User-requested — 2026-12-27.

When Ethan asks for clarification about Wand behaviour, read and follow [Tooltip systems and clarifications](../../../../../.codex/skills/development-workflow/references/frontend-design/guide.md#tooltip-systems-and-clarifications) for the relevant Debug tooltip or website explanation. User-requested — 2026-12-24.

Ethan calls the main group “Pinned feature flags”. Keep More feature flags separate. “Always keep the ones we demote in order of like freshness” — move the most recently demoted to the front of More, keeping the others in order. Use the dashboard model’s demotion order, independent of date added. Backfill earlier moves. “All badges should show us more” — give every badge useful, instant, pinnable hover and keyboard help. In particular, explain what uses Accessibility and why, and when a delay happens, how much and whether it overlaps. Reordering a pinned card changes only its position, never the setting or its default.


Use GPT-6.3 Astra for all user-facing wording in this project unless Ethan specifies otherwise, including the app, website, Debug, help, live readings, narration and demo captions. Ethan asks, “Make it simple for me and respectful of my attention and time.” When he requests Opus, it can do design. Keep the words with Astra. User-requested — 2026-12-23.

“Every feature I ask you to add should be behind a feature flag by default.” Make each new Wand feature easy to try and switch off through the existing settings controller and Debug view. “If there's already an existing feature flag, use that instead, but just bring it to the top as if it was new so we don't make duplicates.” Check existing controls and their actual behaviour first. Tell Ethan which switch was reused. For distinct versions of one behaviour, keep one On/Off control and a version menu. Latest is the default. A previous version is a session-only preview. Reset or a new session goes back to Latest. Ethan wants this “explicitly checked” across every flag. Compare identical inputs on each real older choice and Latest, including the unaffected switches. Verify the running behaviour behind the label, help and status, the return to Latest, and that stale saved data, updates, switching On or Off, reloads and reconnects cannot accidentally downgrade anything. Keep an explicit preview through a page reload in the same Receiver session. Never apply an old version to a later session. See WandSetting.previews for the single editable catalogue. Keep separate controls for independent choices. User-requested — 2026-12-24.

“For every feature flag, we should have a badge for if it’s a behavioural change or just a visual UI change.” Show Visual for appearance alone and Behaviour for changes to how the Wand works. Show both when a flag changes both. Explain the effect on hover and keyboard focus in Pinned and More. Keep the classification in the Debug feature model and check every card. For visual changes, replay the same inputs with the flag on and off to verify that actions, timing and selections stay the same. User-requested — 2026-12-27.

“Unpin” means move to More without changing the switch. “Anything that’s new” gets an Experimental badge by default until Ethan explicitly says it is no longer experimental or confirms it as part of the app. Use the Debug feature model as the single source. Pinning, setting a default, demoting or liking a feature does not by itself graduate it. Its help should explain what to try, the trade-off and how to get back to the usual behaviour. A trial label alone does not imply a different default. Use a separate Debug badge for a feature flag that only measures or reports what happens. Explain what it measures and what stays unchanged in the badge help. User-requested — 2026-12-24.

“New feature flags you add should be on by default” and unpinned in More, including flags that may add delay, unless Ethan explicitly chooses another default or pins them. Preserve existing pins and session choices. User-requested — 2026-12-23, clarified 2026-12-25.

For Drag notifications, keep Ethan’s “flipped and fast enough” correction separate from sensitivity. Preserve the direction and gain tested at the native event boundary in `magic-wand/tests/native-trackpad-scroll.test.mjs`. Check a confirmed banner, a missed hit, reversing mid-flick, the fixed pointer and ordinary Back and Forward independently. A navigation event means the banner path did not run. Do not change direction to tune speed. User-requested — 2026-12-27.

For gestures, “distance establishes whether the movement is intentional”, “direction consistency distinguishes movement from shaking” and “speed determines how strongly to respond”. Use net progress, so wobble cannot accumulate into travel. These are guidelines. Preserve explicit exceptions and existing feature decisions over the general rule. Apply the parts that fit the gesture. For fine selection, start moving from the current position as soon as direction is clear, without replaying discarded movement or waiting for a timer. User-requested — 2026-12-25.

“When I say demote, it means move it to more feature flags.” Change placement only unless a setting change is also requested. Keep delay badges and explanations in both groups. Say how much, what it affects and whether it adds to, overlaps or replaces another delay. Keep the first date a feature appeared. New flags need both a real input display and a short visual example. Show the example on every Main card and on active options in More. User-requested — 2026-12-23.

Ethan calls moving a flag into the main Feature Flags section “promote” and moving it into More Feature Flags “relegate”. These are placement changes. Keep the setting and its default unless he asks to change them. Only the switch toggles a flag. List default-on flags first in each group, with old or experimental options below a labelled divider in More. User-requested — 2026-12-13.

For flags Ethan says he likes, put “(Good)” before the name. Backfill confirmed likes only. Put the specific reason in the dashboard model’s `GOOD_REASONS` for the developer note beside help. A default or an uncertain preference is not a rating. Update the one current rating if his verdict changes. User-requested — 2026-12-23.

When Ethan says a feature flag is bad, put “(Bad)” at the beginning of its name in Bad under More (in Main if it adds delay), with his specific reason on hover. Add that reason once in the dashboard model’s `BAD_REASONS`. Keep the reason accurate if the behaviour changes. Do not infer “bad” from a flag being off or change defaults merely to label it. User-requested — 2026-12-23.

Scrolling should always feel as native as possible. For future smooth scrolling changes, keep native events and adjust the curve. A sideways swipe belongs to the app, including at an edge. Preserve the standard feel with trials off. Test slow and fast motion, extra flicks, turns, cancellation and release in both modes. User-requested — 2026-12-23.

“Tutorial card” and “cheat sheet” mean the same printed insert shipped with the Wand. Maintain the existing card in the project’s Notion board. Use the HUD gestures in `magic-wand/wand.json` for its instructions and verify them against Agentic Mouse for both HUD buttons. User-requested — 2026-12-23.

## Additive workflow profiles

Ethan: “we need different profiles for what kind of a computer user you are”; Sunny's additions must be “additive” and “slot in” without breaking existing functionality. Keep new user/workflow presets isolated to the selected profile and compose through existing controls. Preserve the coder profile, other profiles and physical mouse behaviour; verify those alongside the new profile before committing. Do not introduce a speculative profile architecture merely to satisfy this rule. User-requested — 2026-10-30.

## Completion

Ethan: “It doesn't count as working if you're doing hacks like temporary code
splits. You either have installed the full firmware properly onto the wand, or
you haven't.” Installation must persist the complete required device program
and startup path on the wand so removing and reinserting its battery does not
require reinstalling code. Temporary RAM patches are diagnostic or staging work,
not a completed installation. Verify saved bytes and a clean startup that loads
them without the receiver re-uploading missing firmware; check calibration and
the requested controls afterward. Report any unverified physical power-cycle
check explicitly. User-requested — 2026-10-24.

Ethan: “Make sure this is always checked and there's a cleanup rule and it's
properly managed and maintained.” Before a firmware install, inspect the actual
free storage and saved versions. Keep rollback copies on the Mac; remove obsolete
device images only after their bytes are backed up and the active startup path
is understood. Verify enough space for the complete replacement. Never compact
flash while running functions still reference its old locations; enter a checked
maintenance state first, then verify the saved image after compaction and restart.
The Puck's small storage is not a release archive. User-requested — 2026-10-24.

For the Sense input lights, “never instantly change the brightness”. Fade each
channel up or down from what is showing now, including on release. Let real
overlaps mix. Leave unrelated pulses running and never delay the action. Use
the same light output in [wand-sense-host.js](../../../magic-wand/device/sense/wand-sense-host.js)
for future states. Preserve immediate safety and firmware signals.
User-requested — 2026-12-24.

Keep all three LEDs lit throughout a firmware installation, including after an
interpreter reset while saved files are being written and verified. Restore the
ordinary mode indication only when the complete saved program is running.
User-requested — 2026-10-24.

Report what is installed, what is committed/published, what was tested, and any real remaining
physical check. Keep prototype snapshots reproducible and the working tree free of scratch.
