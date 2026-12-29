# R144 · Keyboard mount with the handle on the left

**Unprinted concept.** [Open the keyboard assembly](http://127.0.0.1:8849/magic-wand/hardware/carbon-rod-holders/assembly/?version=r144&component=keyboard) with the [local viewer running](../carbon-rod-holders-r143-keyboard-mount/#files-and-checks) or [compare both positions on the website](https://ethansk.github.io/magic-wand/#extensions).

![Wand horizontal with the controls on the left and tail secured on the right](../../../docs/extensions/r144/park.webp)

Support the handle and sweep it to the left until the tube lines up with the top edge. The handle and the two keys now sit to the left of the ball. The weight of that end pushes the short tail up into the hook on the right. This gives the Wand a rest without relying on friction in the pivot.

To point, lift the handle a little to lower the tail, then swing the tail towards you until it clears the hook. Keep a hand on the grip. To remove the Wand, hold the keyboard steady and lift the ball straight out once the tail is clear.

![The tail swings clear of the hook and the handle points away from the keyboard](../../../docs/extensions/r144/aim.webp)

## Fit before printing

Use the [original fitting and lap tests](../carbon-rod-holders-r143-keyboard-mount/#what-to-try-first). Measure the ledge behind F6 and F7 and the charging plug first. The [reference model](exports/geometry144.json) assumes 3 mm of fixed deck with only 0.5 mm to the nearest keycap. In the parked position the lowest part of the Wand sits 24 mm above the cap tops. Clearance for fingers, balance on a lap and retention need a physical trial.

The pictured pointing pose turns 40° away from the keyboard. In the model the plug at the end of the tube approaches the board after about 10° of upward tilt. Downward tilt can bring the grip into the charging cable. Route it clear or unplug it. Start with an empty sleeve, a scrap tube and a dummy keyboard edge. Test the hook under load over a table before resting the Wand on your lap.

## Parts and checks

- [Clip with socket and rest](exports/Keyboard_Mount-print.stl) · The hook and support change sides. The port stays aligned with the case. Print on the left face to support the shelf, jaw springs and roof of the charging opening. The recessed mark identifies this clip.
- [Ball sleeve](exports/Wand_Ball-print.stl) · The R143 sleeve is unchanged and keeps its original mark. The assembly rotates the complete Wand, preserving the controls, plug and locked two-key hinge. R143 remains available for parking with the controls on the right.
- [Editable A1 mini PETG plate](exports/plate/layout.3mf) · Two parts, about 21 g in the [offline slices](exports/plate/checks.json). Both passes retained the spring legs, hook, port opening and sleeve slot without supports or floating starts. Check the small flat under the ball for lifting. The tight sleeve, 1.5 mm spring sections and cross-layer hook need a gentle trial for fit and cracking. No strength or friction measurement has been made.

## Rebuild and verify

[The revision profile](keyboard144.py) selects the left-facing variant of the [shared mount](../carbon-rod-holders-r143-keyboard-mount/mount143.py) and [motion](../carbon-rod-holders-r143-keyboard-mount/design143.py). Use the [same environment and serial checks](../carbon-rod-holders-r143-keyboard-mount/#rebuild), with a fresh absolute scratch path for WORK.

```sh
python3 keyboard144.py design
python3 ../carbon-rod-holders-r129-*/hinge129.py exports/assembly-guide.json
python3 keyboard144.py plate "$WORK/slices"
python3 keyboard144.py audit "$WORK/slices"
blender -b --factory-startup --python-exit-code 1 --python keyboard144.py -- render "$WORK/images"
```

Use `python3 keyboard144.py design --register` to select this revision when it is current. The [assembly guide](exports/assembly-guide.json) owns both stills. The [checks](../../tests/keyboard-extension.test.mjs) cover both sides and tie the guide to the meshes, plate, slices and illustrations. Record physical results separately against the [keyboard requirements](../../../.agents/skills/model-user-requirements/catalog/carbon-rod/keyboard-mount.json).
