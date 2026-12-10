# Version-linked behaviour snapshots

User-requested — 2026-12-07: keep "daily example snapshots alongside a commit" and
"just like a short example" so we can correlate old working versions. Ethan left
the storage design to the agent and accepted local files related to the commit/version.

## When to save

- On each day of actual wand use during development, keep one short representative
  example from the existing receiver telemetry. Save another when firmware, motion,
  controls, calibration, mounting or hardware changes materially, and retain a before
  example when available. A few seconds can cover a single action; use a longer bounded
  sample when the behaviour needs it. Preserve failures as well as successful examples.
- For each completed commit, link the relevant example in its private manifest's
  `relatedCommits`. A documentation-only commit can reuse an existing example; it does
  not need another physical trial. When no compatible example exists, record why it is
  missing and the next useful trial, rather than inventing evidence or blocking unrelated
  authorized work. A source commit is not proof that its code was installed.
- Use the existing Interaction References workflow and private library, not Git binaries
  or a second catalogue. This is an agent workflow during authorized use, not continuous
  background recording or a new daily timer. Honour a request to wait for assembly.

## One evidence record

Use the existing private library's `Magic Wand/version-examples/` branch and root
`INDEX.md`. Preserve older named references in their original locations. Each example
has a `manifest.json`, immutable raw files with byte counts/SHA-256 hashes, `user-label.md`
and a short `README.md` explaining what it can and cannot establish.

Record:

- Exact installed receiver version/build and executable hash; device firmware, control
  code and available bootloader/protocol versions; the source commit proven to match
  those installed bytes. Store a dirty-source patch/hash privately when needed. Keep
  `relatedCommits` separate from `installedSourceCommit`.
- Host model/OS, device and sensor, transport, relevant settings/calibration with units,
  mounting/orientation and physical assembly state. Unknown stays unknown. Retain only
  settings needed for comparison; omit credentials and update keys.
- Capture times and clock domains, actual duration, packet gaps, reset/connection
  boundaries and dropped samples. A file's modification time is not its capture time.
  Keep board sampling, host receipt, pointer output and screen response distinct.
- The actual action and exact user feedback with source. Distinguish a timed/labelled
  trial, ordinary-use context, inferred segmentation and user-reported smoothness.
  Never turn a nearby positive remark into a measured latency or complete hardware pass.

Promote only the needed bounded part of temporary diagnostics. Explicitly retained
reference examples survive temporary capture cleanup. Do not start screen/audio capture,
flash firmware, change settings or emit mouse actions just to populate this history.
Shareable commits may name the reference and summarize its verified limits; raw data,
private source identifiers, machine paths and settings stay local.

## Lookup and verification

`scripts/inspect-behaviour.py` in this skill reads the existing library, lists examples
by receiver or commit, and verifies their raw hashes. It never records, rewrites or starts
hardware. Use `--library` only when the existing canonical library has a different location.

```sh
python3 .agents/skills/magic-wand-dev/scripts/inspect-behaviour.py --receiver 207 --verify
python3 .agents/skills/magic-wand-dev/scripts/inspect-behaviour.py --commit <source-commit> --verify
```

Before comparing versions, verify matching actions, settings, mounting, timestamps and
capture layers. Reuse the real old example; do not infer that it was smooth merely because
its version was once installed. Missing historical measurements remain missing. When a
new example supersedes a trial, link both rather than overwriting its raw evidence.
