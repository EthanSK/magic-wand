# Private macOS Receiver replacement

Read the shared [temporary staging policy](../../../../../../.codex/skills/development-workflow/references/macos-app-artifacts.md#temporary-staging-for-installed-apps)
and [local installation safeguards](../../../../../../.codex/skills/development-workflow/references/local-installation.md)
before an authorized installation. This reference owns only the Receiver-specific interface.

## Producer and callers

The root `npm run receiver` calls the component command, which calls
`magic-wand/scripts/build_receiver.sh`. That script builds/signs
`magic-wand/build.noindex/Wand Receiver.app`; it does not install or launch anything.
This local build has no updater. Use the [signed app release procedure](../../../../magic-wand/RECEIVER_UPDATES.md)
for the GitHub release and Sparkle feed. The first signed install still uses
the guarded replacement below. Check the downloaded app against the published
commit and verify both signatures and notarization before any replacement.
Website publication and firmware updates are separate.

The private installation workflow must use
[`ReceiverReplacement`](../../../../magic-wand/scripts/receiver_replacement.py)
for filesystem replacement, rather than repeating the historical inline renames.
Prepare the helper with the checked private source snapshot, recording its source commit
and matching bytes. Run installation from that private workflow, never this checkout.
Completed one-off commands/receipts and old recovery paths remain historical evidence;
they are not future commands to copy or a reason to recreate a retained rollback folder.

## Receiver-specific integration

The helper performs no process control, device connection, input or notification.
The private caller supplies the existing canonical installed app path and a private journal
outside Applications. Keep bundle identity `com.ethansk.wand-receiver`, executable
`WandReceiver`, the compatible designated signing requirement and the existing LaunchAgent
with `--background`. Preserve all settings, calibration and the single hardware owner.

Use the following interface inside the private caller, with its existing runtime checks:

```python
from receiver_replacement import ReceiverReplacement

with ReceiverReplacement(installed_app, transaction_journal,
                         receiver_stopped=exact_receiver_process_has_exited) as replacement:
    replacement.prepare(checked_candidate)
    # Existing advance notice; fresh authoritative Agent Flow idle acknowledgement;
    # normal Receiver shutdown and verified exit. Leave Agent Flow running.
    replacement.swap()
    # Existing LaunchAgent bootstrap, same identity/settings checks and installed
    # runtime review. Call complete only after these checks pass.
    replacement.complete()
```

The comments above are required caller work, not executable checks. A new private caller
must retain the real existing guard/shutdown/startup operations there. If startup or review
fails, stop the exact candidate normally before leaving the context so its exception recovery
can restore the outgoing app. If the stopped-receiver guard fails, the helper preserves the
transaction for recovery instead of replacing a running receiver. Do not catch that failure
and call `complete`. A normal context exit without `complete` deliberately leaves pending work.

On re-entry, a live recorded owner or held journal lock prevents takeover. A dead owner's
transaction is reconciled against its recorded bundle fingerprints and staging ownership;
recovery that changes the installed path still requires the stopped-receiver guard. Unexpected
files or changed installed/recovery copies are preserved for investigation. Reuse the same
journal until that transaction is resolved; do not evade it with a new journal filename.

Only `prepare`, `swap`, `complete` and guarded recovery are production operations. The injected
directory/signature callbacks exist for disposable tests and must not replace the native
provider/signature validation in the private installer. No CLI is provided to bypass its caller.

### Receiver updates during use

Keep the last release check inside the retry loop. A button can go down between two successful checks and the handover. Before pausing, retry transient activity with the same verified build and repeat both checks. Test this by making the second check report a held button once. Verify that the old Receiver keeps running until both checks pass again and that only one restart occurs. A changed application identity or signature must still stop the install.

Self-improved — 2027-01-01. The Receiver 361 install stopped before quitting when a button went down after the countdown. The installer kept the old Receiver running and reused the signed build once both checks passed.

“You can just install it while I'm using it.” For an authorised Receiver update, give the prominent, coloured advance notice and allow normal pointer movement and thumb contact. Distinguish touch from held buttons using the current board’s verified layout. Do not ask Ethan to stop using the computer or create an idle gap. Wait automatically for a safe handover and check again immediately before stopping the app. Protect held actions, unsaved work, the HUD, review, transfers and Agent Flow. Keep retrying through temporary activity without repeated notices. Stop on a changed target or failed verification. User-requested 29 and 31 Dec 2026.

If a physical press or a recording cancels the handover after pausing but before quitting, check the original process ID and signed executable immediately. Resume that same instance through its action control and confirm input is enabled. It still owns the session. Restore trial settings and wait for a new process ID only after an actual restart. Check both cancellation paths before retrying.

Use the existing restart light on supported connected Wands. Claim the private `update.inprogress` marker exclusively just for shutdown so the running Receiver requests the loading colours. Never overwrite or clear another update’s marker. Clear this install’s marker on exit or failure. Leave sleeping boards asleep. Verify the new process, controls, session overrides and action state. Report physical light behaviour only if observed. This is an app restart and needs no firmware write.

## Agent Flow boundary

The private Receiver installer checks the exact running Agent Flow process and build through Agent Flow's current authoritative idle probe before and after the restart warning, then rechecks before the Receiver swap. Busy or unknown capture blocks replacement. Leave Agent Flow running. An idle-only speech-admission probe does not establish that background transcription and delivery are finished. Check those states as well if the work could interrupt them. A recording status file alone is insufficient.

Do not send real recording or stop shortcuts or stop notifications during tests, diagnostics or installation checks. Do not use table-rest detection or simulated input to stop dictation and make the probe pass.

## Non-installing verification

From the repository root:

```sh
python3 magic-wand/tests/receiver_replacement_fixtures.py -v
node --test magic-wand/tests/receiver-replacement.test.mjs
python3 shared/checks/privacy.py
```

These fixtures use fake app contents and a test signature validator. They test filesystem
transactions, not signing or installed-runtime behavior. One macOS fixture asks Foundation
for a real empty replacement directory and checks its volume/location, then removes it.
They never build, sign, start, stop or install a real app.
