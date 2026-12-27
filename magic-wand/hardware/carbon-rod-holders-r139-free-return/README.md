# R139 · Free return under fixed battery rails

[Fit the holder and paddle](../carbon-rod-holders/assembly/?version=r139&component=keys) ·
[Fit the XIAO](../carbon-rod-holders/assembly/?version=r139&component=xiao) ·
[Plate contents](exports/supported/kit.json)

The fitted R137 paddle could stay pressed down against the plastic
under the battery rails. R139 trims the two inclined shoulders on the
moving paddle. The fixed frame, 41.72 mm hinge spacing, accessible black
strip, switch contact, corner guides and flat open board clips stay the
same. The rigid shoulders catch excess lift. The battery carries no
stop load in the model.

## What is on this plate

For a future R139 build, use the [supported layout](exports/supported/layout.3mf)
and its [matching print file](exports/supported/R139-Backed-Entry-Full-Wand-A1-mini-PETG-print-only.3mf).
The [original layout](exports/plate/layout.3mf) records the first run.
Both contain the same 15 pieces, including one spare.
The ten-piece holder set has one frame with integral rails, one paddle,
one two-post bar, the two rectangular DFRobot clips, **both OP1 board
plugs**, one hinge pin, its centre clip and a spare centre clip. The
five remaining pieces are the lightened Sense holder, its slide, two
locking pegs and the cable clip. The plate contains no trial sleeves.

The [kit check](../../../.agents/skills/magic-wand-print-design/scripts/key_kit.py)
reads the matching assembly. It counts real labelled parts and checks
their deposited walls in the primary slice, the reopened slice and the
final file. The two OP1 plugs have different ends. Both are separate
objects. Never substitute an earlier partial plate for a complete kit.

## Removable backing

The edge near the rod grip split looked rough on camera. The first
arc and the edge of the deck above the opening both project beyond the
plastic below. The [comparison](exports/supported/backing.json) measures
the projected tracks in two local windows. A long path can curve or turn
back on itself, so its length is not a straight bridge span.

The revised layout extends the removable foot under the open arc and
adds a local support under the deck. Both leave a 0.20 mm release gap.
The [two slice checks](exports/supported/checks.json) include the split,
bore and route out of the window. The added plastic comes off. The
installed meshes and their positions match the first layout. Separation,
surface finish and any effect on the grip still need a physical test.

Before assembly, cut the four ties on the wide foot. Ease the backing
towards the build plate without spreading the split. Lift the deck
support through the open key side while the frame is empty. Inspect the
opening and the rod grip for loose strands and cracks before fitting.

## Fit and service

1. Let the plate cool. Support each joint close to the cut as you
   remove the pads and ties. Clear the channels, pin bores and both
   inclined stop faces. Check the thin clips, split rings, rails and
   posts for cracks or loose layers.
2. Fit the keys and sockets. Feed the switch connector through its
   opening. Fit one OP1 plug at the rounded end and the other beside
   the connector. Check that the board seats flat and the switch
   releases freely.
3. Keep the battery slot empty. Support the post bar as you slide the
   two open clips over the DFRobot studs toward the hinge. Start the
   paddle just forward of the rails. Lower it with the small turn
   shown in the assembly, slide home and straighten. Fit the pin and
   one centre clip. Keep the second centre clip as a spare.
4. Press the centre, each corner and the black strip above the touch
   surface. Try slow release, double taps and a gentle lift. The switch
   should reset each time. The paddle should have a little free rise
   and then stop against the rails. Check for rubbing or rocking.
5. Check the channel with a smooth rigid blank matching the pack and
   its seams. Slide the disconnected pack in from the right **last**.
   Keep the lead exit clear. Reject a tight, rough or unsupported fit.
   Recheck release. Stop if the battery or its leads take any load or
   the click changes. Remove the battery before removing the hinge.

## Travel and uncertainty

The [motion check](exports/motion.json) covers the press and return,
off-centre movement and assembly path. The [fit check](exports/fit.json)
compares free rise with the older slide stop. The model allows a 0.809 mm
switch stroke. The black strip can rise about 0.64 mm above rest, up from
0.35 mm on R137. The older R123 stop allowed about 0.69 mm at that point.
The nominal plastic stop engages at 2.08 degrees. With the stop height
shifted by ±0.20 mm, the closest paddle-to-pack clearance at engagement
is 0.59 mm. These are rigid shapes. Actual battery dimensions, surface
finish and spring force still matter.

The nominal gap perpendicular to the stop went from 0.23 to 0.42 mm.
The [earlier plate](exports/heel-comparison.json) left 0.067 mm between
rectangles enclosing the deposited lines. The [two new slices](exports/plate/checks.json)
leave 0.250 and 0.255 mm at the same sections. The reported failure
is consistent with that small original margin. Its exact cause remains
unmeasured.

The [sensitivity check](exports/tolerance.json) also tests the switch
surround at 21 positions. In the most tilted cases it can touch a side
after only 0.09 mm of additional sideways shift. This guide limits play
and can also cause drag. Check the action under a sideways thumb load.

Under combined 0.35° roll, 0.12° yaw and 0.15 mm hinge displacement in
both directions toward the stops, holding the button at its original
height leaves only about 0.01 mm of estimated path clearance. Moving
the entire assembly of switch and paddle together relative to the
stops can instead use up the allowance by 0.025 mm. These are
deliberate stress cases using the smallest path gap and worst model
shift together. Their frequency and physical fit are unknown.

## Rebuild and verify

Use the [CAD environment](../carbon-rod-holders-r124-lower-grip/#rebuild-and-check)
and the project geometry budget. Use separate fresh external
directories for `WORK` and `BACKING_WORK`.
Run these from the R139 directory. Only register the revision while
making it current.

```sh
python3 design139.py
python3 motion139.py
python3 fit139.py
python3 plate139.py "$WORK"
python3 audit139.py "$WORK"
python3 tolerance139.py
python3 design139.py --register
python3 ../../../.agents/skills/magic-wand-print-design/scripts/key_kit.py check \
  exports/plate/*-print-only.3mf --guide exports/assembly-guide.json \
  --receipt exports/plate/kit.json
python3 backing139.py "$BACKING_WORK"
python3 contact139.py "$BACKING_WORK"
python3 ../../../.agents/skills/magic-wand-print-design/scripts/key_kit.py check \
  exports/supported/*-print-only.3mf --guide exports/assembly-guide.json \
  --receipt exports/supported/kit.json
```

The [cross sections](exports/supported/sections.json) include rails, hinge holes,
key openings and the removable supports. The [packaging checks](exports/supported/print-only.json)
bind the final machine program to the primary native slice. Check the
actual selected file, preview, printer and material again before use.
Neither the model nor the slice establishes physical acceptance.
