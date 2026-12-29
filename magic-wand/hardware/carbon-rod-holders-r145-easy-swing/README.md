# R145 · Keyboard mount that swings straight to pointing

**Fit-test prototype.** [Open the keyboard assembly](http://127.0.0.1:8849/magic-wand/hardware/carbon-rod-holders/assembly/?version=r145&component=keyboard) with the [local viewer running](../carbon-rod-holders-r143-keyboard-mount/#files-and-checks) or [compare both positions on the website](https://ethansk.github.io/magic-wand/#extensions).

![Two-key holder on the left, ball in the middle and XIAO on the right](../../../docs/extensions/r145/park.webp)

## What changed from R144

- **The hook opens away from you.** The XIAO end swings that way when you point, so the tube now slides straight out. On [R144](../carbon-rod-holders-r144-left-keyboard/) the hook faced you. Every change between typing and pointing meant lifting the ball 2 mm in its socket and carrying the XIAO over the top.
- **The hook wraps further round the tube,** 40° past the top instead of 28°. When the keyboard leans towards you, the keys want to swing down and pull the tube out of the hook. The longer lip is there to stop that.
- **The joint can be made firmer.** Each jaw has a small ledge outside. Loop a small rubber band around both jaws, above the ledges, and add a turn for more friction. Without a band the ball turns as freely as before.
- **The points around F6 and F7 are shorter,** which leaves more room for keycaps that sit closer to the rear edge.

The sleeve and ball are unchanged from R143 and keep that mark.

## Before you fit your Wand

**The leads need to be longer.** The XIAO moves to the other side of the ball, about 155 mm further from the keys than on the handheld Wand. Add slack for the swing on top of that. Check the available slack with the Wand switched off. If it falls short, use longer leads or an extension before moving the XIAO. Keep the leads clear of the clip and the rest throughout the swing.

1. Hold the two-key holder on the left. Slide the sleeve on from the right with its ball underneath, before anything else goes on that end. The model puts the ball 170 mm from the right end of the 500 mm tube.
2. Slide on the cable clip and XIAO holder, with USB-C facing out. Bring the leads round one side of the sleeve, clear of the jaws. Keep them under the tube where it meets the hook, because the top of the tube rests against it.
3. Leave off the lattice grip and the rounded end plug. Your hand goes on the bare tube beyond the keys, so smooth or tape its cut end first. Carbon fibre splinters.
4. Point the XIAO away from you and press the ball into the socket.

To rest the Wand, swing the keys to the left and lift them slightly so the tube slides under the hook. To point, lift the keys slightly and swing them towards you. To remove it, steady the keyboard and pull the ball straight up.

![Two-key holder towards the user and XIAO beyond the top edge of the keyboard](../../../docs/extensions/r145/aim.webp)

## What to try first

Test the ball sleeve on a spare tube first. You can print just that part for a separate trial. The hole is 7.84 mm in the model and the tube is nominally 8 mm, so it should take a firm push with a twist. If it will not slide on by hand, stop and check the bore. Do not force it.

Then follow the [original fitting and lap tests](../carbon-rod-holders-r143-keyboard-mount/#what-to-try-first), starting with the bare metal behind F6 and F7 and the charging plug. Test the empty clip on a spare edge before fitting it to the keyboard. Stop if any key catches or the clip needs forcing. With the Wand fitted, check the following over a table.

1. **Lean.** Rest the Wand under the hook and tilt the keyboard towards you. The 40° lip is a design angle. The actual limit depends on balance and friction. Find where the tube actually slips out, then type for two minutes and check again.
2. **Release.** Swing between typing and pointing 20 times. The ball should stay seated. The tail only needs to dip about 1 mm at the hook.
3. **Friction.** Let go while pointing. If the keys drop, add the rubber band. Check that aiming still starts smoothly and that the ball still pulls out by hand.

Balance, grip on the tube, lap comfort, layer strength of the hook and the life of the spring legs are all unmeasured.

The [geometry report](exports/geometry145.json) gives 0.88 mm clearance to the nearest reference key. Across 42 simulated combinations of ledge depth, gaps, key shape, pitch and sideways alignment, the smallest clearance was 0.23 mm. These are design checks. The actual keyboard and lead still need measuring.

## Parts

[Download the two-part A1 mini PETG print file](exports/plate/R145-Keyboard-Mount-A1-mini-PETG-print-only.3mf). Check the printer, nozzle, material and plate settings before use. This is the `keyboard` component of the existing Wand assembly. It includes only the following parts.

- [Clip with socket and rest](exports/Keyboard_Mount-print.stl). Prints on its left face without supports.
- [Ball sleeve](exports/Wand_Ball-print.stl). Prints standing on the flat under the ball.
- [Editable A1 mini PETG plate](exports/plate/layout.3mf) with both parts, the [slice checks](exports/plate/checks.json) and the [print kit](exports/plate/kit.json).

The two meshes are in their print orientations. Keep that orientation, use PETG with 0.2 mm layers and a 0.4 mm nozzle, and leave supports off. This orientation keeps the spring legs in the layer plane.

## Rebuild and verify

[The revision profile](keyboard145.py) selects this variant of the [shared mount](../carbon-rod-holders-r143-keyboard-mount/mount143.py) and [motion](../carbon-rod-holders-r143-keyboard-mount/design143.py). Use the [same environment and serial checks](../carbon-rod-holders-r143-keyboard-mount/#rebuild), with a fresh absolute scratch path for WORK.

```sh
python3 keyboard145.py design
python3 ../carbon-rod-holders-r129-*/hinge129.py exports/assembly-guide.json
python3 keyboard145.py plate "$WORK/slices"
python3 keyboard145.py audit "$WORK/slices"
python3 keyboard145.py kit "$WORK/slices"
blender -b --factory-startup --python-exit-code 1 --python keyboard145.py -- render "$WORK/images"
python3 keyboard145.py design --register
```

The `keyboard-print-component` requirement is checked from the assembly through to the exact print file. The kit step uses the [kit planner](../../../.agents/skills/magic-wand-print-design/scripts/key_kit.py) with `--scope keyboard`. Add `--only Wand_Ball` for the sleeve trial. The [checks](../../tests/keyboard-extension.test.mjs) cover all three mounts. Record physical results against the [keyboard requirements](../../../.agents/skills/model-user-requirements/catalog/carbon-rod/keyboard-mount.json).
