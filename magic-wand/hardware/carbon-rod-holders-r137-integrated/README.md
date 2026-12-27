# R137 · Two keys and fixed battery rails

This archived plate omitted both OP1 board plugs. For a new build use
the [complete holder kit check](../../../.agents/skills/magic-wand-print-design/SKILL.md#complete-key-holder-plates).

[Keys and battery](../carbon-rod-holders/assembly/?version=r137&component=keys) ·
[Sense holder](../carbon-rod-holders/assembly/?version=r137&component=xiao)

The carrier, battery rails and two lift stops print as one piece. The
battery goes in last. The two stops below the battery take the upward
load as the thumb comes off the paddle. The centre stays open for fitting.
The raised hinge, black press area, switch, board retainers and four
touch-board corner guides remain in place.

## Fit the prototype

1. Separate the two carrier pads at their narrow ties while supporting
   the frame. Trim the pin at the ends. Remove the paddle pad, supports
   and loose strands. Inspect both slots, split rings, pin bores, stop
   faces, post holes and finger rests. Discard a cracked part.
2. Check the two flared entrances with the 8 mm rod. Check the keys,
   sockets and mouse board before fitting the paddle. Feed the white
   connector through the relieved opening. Reuse the two board plugs.
3. Leave the battery slot empty. Follow the [paddle path in the
   assembly](../carbon-rod-holders/assembly/?version=r137&component=keys).
   Start the heels slightly in front of the rails. Lower the paddle
   with a slight turn, then slide it back, straighten and fit the
   hinge pin and one pin clip. Keep the other clip as a spare.
4. Try the full press, both corners and release. The switch should
   return on its own and both heels should catch on lift. Inspect
   the printed surfaces if the paddle rubs or rocks.
5. Test the channel from the right with a rigid dummy matching the
   actual pack, including seams. Leave room for the lead exit. Reject
   a rough, tight, damaged or unsupported fit. Never use a pouch cell
   as a shim or structural stop. Remove the battery before the paddle.

## What the checks cover

The [fit checks](exports/fit.json) include the channel, rod sections
and connector entry. The [motion checks](exports/motion.json) cover
184 fitting positions, off-centre presses, pin play and lift. A nominal
0.23 mm gap across each inclined stop leaves room for return. The model
allows about 0.9 mm lift at the free end before contact. Real play, wear,
printed strength and click force still need a hand test.

The [eight-part plate](exports/plate/print-only.json) contains one
carrier, one paddle, a touch-board post bar, two board clips, a hinge
pin and two pin clips. The development mark is on a removable pad.
The [path checks](exports/plate/checks.json) and [cross sections](exports/sections.json)
cover both native slices including the rail roofs, feet, braces, pin
holes and key windows. The [Sense check](exports/sense.json) covers the
two separate USB-end openings. The Sense holder is outside this plate.

The [matched slices](exports/mass.json) compare carrier, rails, paddle
and pin without supports or temporary pads. Common accessories cancel.
This estimates plastic in use. The entire print consumes more material.

## Rebuild and check

Use the [CAD environment](../carbon-rod-holders-r124-lower-grip/#rebuild-and-check)
and the project geometry budget. Put the earlier holder modules on
the Python path. Use a fresh work directory outside the checkout.
Register only when making this revision current.

```sh
python3 design137.py
python3 guide137.py
python3 fit137.py
python3 motion137.py
python3 plate137.py "$WORK"
python3 audit137.py "$WORK"
python3 tracks137.py "$WORK"
python3 mass137.py "$WORK/mass"
python3 xiao137.py "$WORK/sense"
python3 guide137.py --register
```
