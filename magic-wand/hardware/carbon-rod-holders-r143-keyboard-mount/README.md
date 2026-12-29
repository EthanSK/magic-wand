# R143 · Keyboard mount

**Unprinted concept for the two-key carbon Wand.** Rest a compact Apple Magic Keyboard on your lap, type, then reach over the function row to steer the Wand. The aim is to use a pointer while leaning back, without reaching across a desk or speaking commands.

[Compare the newer left-facing positions](https://ethansk.github.io/magic-wand/#extensions) · [Assembly guide data](exports/assembly-guide.json) · [Prototype plate](exports/plate/layout.3mf) · [Offline slice checks](exports/plate/checks.json)

![The Wand resting across the top edge of the keyboard](../../../docs/extensions/park.webp)

## How it works

- **Clip.** Slide the fork on from behind. The three points line up with the gaps around F6 and F7. The lip bears on the fixed deck and a spring tongue grips underneath. Leave the charging port accessible.
- **Joint.** With the end plug removed, slide the slotted sleeve over the exposed 8 mm tube from the tail, then replace the plug. Turn the tail towards you to clear the hook. Press the 16 mm ball down between the jaws. The slots leave room for the jaws to flex.
- **Typing.** Ease the tail under the hook on the left. The controls rest to the right. Friction alone would have to resist the weight of the controls on a long lever. The hook takes that load while the socket can stay easy to move.
- **Pointing.** Support the control end, raise it slightly and swing the tail out towards you. Keep a hand on the grip as you aim. Swing the tail clear before lifting the ball straight out for freehand use. The sleeve stays on the Wand.

![The Wand turned and tilted for pointing](../../../docs/extensions/aim.webp)

The two views use the same full-length Wand and camera. This version parks with the controls on the right. While pointing, the tail sweeps over the keys. In the pictured position the tail reaches the reference keyboard after about 9.5° of upward tilt from level. Check your reach before pushing further.

For the handle on the left, use the [R145 clip](../carbon-rod-holders-r145-easy-swing/). Its hook sits on the right and opens the way the Wand swings to point. The earlier [R144 clip](../carbon-rod-holders-r144-left-keyboard/) needs the Wand lifted over the hook. All three use the same ball sleeve.

## What to try first

Run these checks over a table with the electronics disconnected. Start with a scrap tube and a dummy keyboard edge. Keep the Wand supported when fitting or removing it. A spring that turns white, needs tools or leaves a mark is too tight.

1. **Keyboard.** Measure the fixed metal behind F6 and F7, the thickness and slope at each contact, and the charging plug with its cable bent naturally. Compare them with the CAD. Allow for protective film or pads. Slide the clip onto the case only. Stop if a contact rides up a key, rubs a cap or blocks a connector. Press each nearby key through its full travel and let it spring back.
2. **Wand.** Find the balance point of the actual build with the cable arranged as it will be used. Check the exposed tube and the longest fitted grip. Load the joint away from the keyboard. Check the spring gaps, the neck and the tube surface after each of the first few insertions. Never use the sensor board, battery, cable or key carrier as a lever.
3. **Rest.** Hold the board at a normal lap angle. Let go of the Wand for a minute with a hand underneath. Check for sag, clip movement or the keyboard tipping. Repeat after typing for two minutes. The board can transmit every keystroke to the motion sensor.
4. **Aim.** Use the same pointer settings to hit 20 small targets attached and freehand. Compare the time and missed clicks. Check horizontal and vertical motion separately, then hold on a target for ten seconds. Try the other hand. After repeated use, inspect the slot roots for cracks and check the resting angle again.

If clicks rock the keyboard or aiming starts with a jump, try freehand use with the mount as a rest. A tighter joint can make the jump worse. A parked support or a different balance point is worth trying before a stiffer socket. Keep any dock-only version labelled separately.

## Why the joint sits here

The [R142 assembly](../carbon-rod-holders-r142-round-plug/) supplies the controls, wiring, grip, tube and rounded end. The [longest lower grips](../carbon-rod-holders-r138-grip-lengths/) occupy the shaft up to about 130 mm below the control origin. A joint at the theoretical balance point might land inside that grip. The extension uses exposed tube instead.

A fork between moving keys could trap a key or lift its cap. Use the two key positions to spread the load across the fixed case. A side mount leaves the centre free but puts more of the load over one leg. A forward-facing Wand also swings its tail towards the body. The first trial keeps the shaft across the back. Check the arc on your own lap, including the far end.

The [compact keyboard dimensions](https://www.classic-phones.com/products/magic-keyboard-small-white-mk2a3) describe the overall envelope. They do not establish the thickness of the rear lip, the width of the ledge, the exact location of the port or the shape of your keycaps. The keyboard is a reference model. Full-size keyboards, tablet cases and other generations need their own measurements.

## Files and checks

[Open the local assembly](http://127.0.0.1:8849/magic-wand/hardware/carbon-rod-holders/assembly/?version=r143&component=keyboard) after starting `npm run serve:assembly --workspace magic-wand` from the repository root. Select **R143 → Keyboard mount**. The [left-facing website comparison](https://ethansk.github.io/magic-wand/#extensions) also works without a local checkout.

- [Clip and joint](mount143.py) owns the dimensions. [Reference keyboard](keyboard143.py) shares them. [Assembly](design143.py) takes the complete fitted Wand from R142. The [motion report](exports/geometry143.json) records assumed dimensions and sampled clearances. The keycaps, case and charging lead are scenery.
- The separate [clip](exports/Keyboard_Mount-print.stl) and [ball sleeve](exports/Wand_Ball-print.stl) are the only printed parts for this extension. The clip prints on its right side to keep the springs in the plane of the layers. The ball stands on its flat foot. The editable A1 mini PETG plate uses a 0.4 mm nozzle, 0.2 mm layers and no supports. Keep it separate from the normal Wand kit.
- [Layer checks](exports/plate/checks.json) cover first contact, floating starts, bead positions, the jaw gap, spring legs, charging opening, hook, sleeve bore, slit and neck on the original and reopened slices. Each component has a recessed development mark. These checks describe the toolpaths. Plastic shrinkage, wear, grip on the tube and the force needed to release the Wand need physical tests.

### Prototype review

**Suitable for an empty fit trial after checking dimensions.** The guide gives 0.5 mm between the clip and the nearest keycap on a 3 mm rear ledge. Measure that ledge first. The parked Wand has about 24 mm of vertical clearance above the reference caps. The model does not include fingers.

Both native slices retain the spring legs and leave the sleeve split open by about 1.5 mm. The thin points on the fork are locators. Apply pressure at the solid shelf, never on those tips. The hook is a long lever across layers, so support it when testing the release. The socket needs to flex in the plane of the layers without a leg folding inward. Check the tube with a scrap piece first because the bead scan predicts a tight fit.

Watch the ball’s small flat foot during the first layers. The plate uses no brim. If that edge starts to lift, stop the trial and review adhesion before trying a brim and checking the new slice. Keep the round contact area clean. Never force the sleeve, hook or jaws.

## Rebuild

Use the [Wand CAD environment](../carbon-rod-holders-r124-lower-grip/#rebuild-and-check) with this directory, the earlier hardware revisions, print design helpers and printer scripts on the Python path. Run the geometry jobs serially with the project geometry budget. Give Bambu Studio a fresh scratch directory per run. Use an absolute path outside the checkout for `WORK`.

```sh
python3 design143.py
python3 ../carbon-rod-holders-r129-*/hinge129.py exports/assembly-guide.json
python3 plate143.py "$WORK/slices"
python3 audit143.py "$WORK/slices"
blender -b --factory-startup --python-exit-code 1 --python render143.py -- "$WORK/images"
```

The last command needs Blender with Cycles and `cwebp`. Both illustrations are rendered from the named stills in the assembly guide. Inspect the projections and the actual motion. Use `python3 design143.py --register` only when selecting this revision as current.

## For the next builder

Record the keyboard model, contact dimensions, Wand configuration and balance, material, print orientation, time spent mounted and first sign of slipping or binding. Keep physical observations separate from the slice report. The [requirements](../../../.agents/skills/model-user-requirements/catalog/carbon-rod/keyboard-mount.json) distinguish the lap-use goal from candidate mechanisms. The assembly and website illustrate a proposed motion. They make no changes to pointer settings or firmware.
