# R144 · Keyboard mount with the handle on the left

**Replaced by [R145](../carbon-rod-holders-r145-easy-swing/) before printing.** This hook opens towards you while the XIAO end swings away, so pointing means lifting the Wand over it.

**Unprinted concept.** [Open the keyboard assembly](http://127.0.0.1:8849/magic-wand/hardware/carbon-rod-holders/assembly/?version=r144&component=keyboard) with the [local viewer running](../carbon-rod-holders-r143-keyboard-mount/#files-and-checks) or [compare both positions on the website](https://ethansk.github.io/magic-wand/#extensions).

![Two-key holder on the left, ball in the middle and XIAO on the right](../../../docs/extensions/r144/park.webp)

## Fit and use

1. Start with the two-key holder on the left and the right end of the tube clear. Slide the sleeve on from the right with its ball underneath. The model places the ball 170 mm from the right end of the 500 mm tube.
2. Slide the cable clip and XIAO holder on from the right, with USB-C facing out. Leave off the lattice grip and rounded end plug for this setup. The handheld configurations remain available in their own views.
3. Point the XIAO away from you and press the ball into the socket. To park, raise the XIAO over the hook and tuck the bare tube underneath. The two-key holder rests on the left, parallel to the top edge.
4. To point, ease the tube out of the hook, lift the XIAO over it and swing the two keys towards you. The XIAO now points away from you. To remove the Wand, steady the keyboard and lift the ball straight out.

![Two-key holder towards the user and XIAO beyond the top edge of the keyboard](../../../docs/extensions/r144/aim.webp)

## Fit before printing

Use the [original fitting and lap tests](../carbon-rod-holders-r143-keyboard-mount/#what-to-try-first). Measure the ledge behind F6 and F7 and the charging plug first. The [reference model](exports/geometry144.json) assumes 3 mm of fixed deck with only 0.5 mm to the nearest keycap. The lowest mounted control sits about 28 mm above the reference key tops when parked. Clearance for fingers, balance on a lap and retention need a physical trial.

The pictured pose turns the keys 55° towards you from the parked position. At that angle the model allows the key side to tilt 36° up or 13.5° down before contact. The animation lifts the ball 2 mm within the jaws to clear the hook. Test that the jaws retain it through this movement. The wire models show local exits only. Check the actual harness length and leave slack clear of the sleeve and hook through the full swing. Start with an empty sleeve, a scrap tube and a dummy keyboard edge. Test the hook under load over a table before resting the Wand on your lap.

## Parts and checks

- [Clip with socket and rest](exports/Keyboard_Mount-print.stl) · The hook and support change sides. The port stays aligned with the case. Print on the left face to support the shelf, jaw springs and roof of the charging opening. The recessed mark identifies this clip.
- [Ball sleeve](exports/Wand_Ball-print.stl) · The R143 sleeve is unchanged and keeps its original mark. The keyboard view positions the two intact modules on opposite sides of the joint, preserving the two-key hinge and the XIAO orientation relative to the controls. R143 remains available for parking with the controls on the right.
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

Use `python3 keyboard144.py design --register` to select this revision when it is current. The [assembly guide](exports/assembly-guide.json) owns both stills. The [checks](../../tests/keyboard-extension.test.mjs) cover both sides and tie the guide to the meshes, plate, slices and illustrations. The split layout is checked against `keyboard-split-controls` using the full module extents and the animated poses. For `keyboard-point-away`, check the direction of both modules relative to the keyboard as the Wand turns. Record balance, retention and physical fit separately against the [keyboard requirements](../../../.agents/skills/model-user-requirements/catalog/carbon-rod/keyboard-mount.json).
