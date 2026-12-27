# Wand Receiver app updates

The default [build](BUILDING.md) is a local, ad-hoc build. It contains no update
feed, updater or signing material. A first signed release must be installed once
using the normal guarded app replacement. The public release is for Apple silicon.
Allow the new signed identity in macOS privacy settings if macOS requests it.
Keep the existing settings, calibration files, device profile and login job.

In the signed app, use **Check for Updates…** from the Wand menu bar item or
the app menu. Background checks and automatic installation are separate opt-ins.
The app keeps these choices through Sparkle. Neither setting flashes the Wand.
Manual checks can find updates with background checks off.

## Safe handoff

Before restarting, the Receiver waits for an idle input owner and checks Agent Flow
using its request/reply protocol. It shows a five-second warning and rechecks.
Finish a recording, gesture, diagnostic capture, or active firmware operation
before updating. Temporary settings defer automatic restart until they are cleared
or the user ends the session. A pending silent download can install on normal Quit.
The app never sends a speech command or renews the device wake lease to check for updates.

The supported direct LaunchAgent uses the app executable with `--background` and
`KeepAlive` enabled. A bounded marker keeps a newly spawned old image from
opening Bluetooth during replacement. Launch Services yields to that same job
on relaunch. No agent is rewritten or unloaded. A missing or unconfirmed job on
a background launch disables the updater. Standalone launches use Sparkle directly.

## Release procedure

1. Advance the app version and build in the normal project sources. Update
   `wand.json` and regenerate through `scripts/build.py`. Check the source locally
   with the full root `npm run check` and review the intended commit on main.
2. Set the repository's signing inputs once. The Actions secrets are
   `APPLE_CERTIFICATE_P12_BASE64`, `APPLE_CERTIFICATE_PASSWORD`, `APPLE_ID`,
   `APPLE_TEAM_ID`, `APPLE_APP_SPECIFIC_PASSWORD` and
   `SPARKLE_ED25519_PRIVATE_KEY`. Use the matching base64 public key as the
   repository variable `SPARKLE_PUBLIC_ED_KEY`. Retain the same identity for
   existing clients. Never use a firmware key or put any secret in Git.
3. Dispatch [Publish Wand Receiver](../.github/workflows/receiver-release.yml)
   from main with the full checked commit as `source_sha`. Pushes don't trigger
   releases. The GitHub-hosted Mac builds the selected app with the pinned
   [Sparkle distribution](https://github.com/sparkle-project/Sparkle/blob/2.11.1/Package.swift).
   It signs the nested code, notarizes the app, staples the ticket, and signs
   the final archive and bundle-specific feed. Only the exact verified outputs
   of the draft release are promoted to latest.
4. Check the exact download and the latest feed against the shipped
   `SHA256SUMS`, the app's public key and the release commit. Verify Gatekeeper,
   stapling, Developer ID and both versions. Exercise manual and automatic update
   from the previous signed client, including busy and cancelled cases. Check
   normal launch, one background owner, Accessibility and Bluetooth permissions,
   unchanged device identity, calibration and settings after restart. Verify
   app readiness independently of physical Wand acceptance.
5. If packaging fails, leave the last good release in place. An existing draft,
   tag or published build cannot be overwritten by the workflow. Inspect and
   reconcile interrupted releases before retrying. Advance both versions for
   a replacement release. Never sidestep a signature mismatch or roll the
   public feed back to an older build.

For local installation, continue to use the
[private replacement interface](../.agents/skills/magic-wand-dev/references/receiver-installation.md).
Never run an installer or connect hardware from this checkout.
