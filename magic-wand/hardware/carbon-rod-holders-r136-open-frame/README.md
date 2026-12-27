# R136 · Two keys and removable battery rails

This archived plate omitted both OP1 board plugs. For a new build use
the [complete holder kit check](../../../.agents/skills/magic-wand-print-design/SKILL.md#complete-key-holder-plates).

[Key assembly](../carbon-rod-holders/assembly/?version=r136&component=keys) ·
[Press and release](../carbon-rod-holders/assembly/?version=r136&component=press) ·
[Battery](../carbon-rod-holders/assembly/?version=r136&component=battery)

The fixed holder keeps the long hinge and both mouse switch post seats.
A narrow diagonal ties each outer key frame into the hinge side. The
large panels inside the diagonals are gone. Four additional openings
clear the brace to the right of the left socket. The split ring nearest
the hinge grips the rod a little more firmly in the model. Both entries
taper in. The lower finger grip and XIAO assembly are unchanged.

The new paddle keeps the four R135 guides. Two rigid shelves catch
the paddle if it lifts. The battery has its own clearance above them.
There is no longer a through-bar or a pair of loops under the paddle.
A little upward play allows the switch to return freely. The two
stops also limit rocking, though movement at the hinge remains possible.

## Prototype fitting

1. With the plate cool, support the holder near each of the six tabs
   while cutting it free of the two pads. Trim the pin at its tips.
   Clear the outside brim from the rail unit, especially by the rear tie.
   Remove the paddle pad, the supports under the guides and inside the
   post openings, and the supports under the holder. Check both split
   rings, pin bores and toe slots for stray plastic.
2. Check that the 8 mm rod starts from either end, slides in without
   forcing and stays put when pressing either key firmly. Inspect the
   diagonal roots and the material between openings for cracks.
3. Fit the two existing OP1 board posts. Seat the touch board between
   its guides with the bar underneath it and fit the two open clips.
   Lower the paddle. Slide the empty rail unit from the hinge end,
   cable between the shelves. Seat both short feet under the bridges.
4. Slide the longer pin through the outer eyes, carrier and paddle.
   Push the centre clip into its groove. Keep the other clip as a spare.
   Press high on the black area, at the centre and at both lower corners.
   Check for drag, flex or sticking, a full return, and how much the
   paddle lifts. Check the board separately for sliding on its seat.
5. Inspect the rail interiors and the short spans across the pack slot.
   Remove any roughness. First try a smooth rigid blank matching the
   actual disconnected pack, including its wrapper and protected end.
   Check each corner and the entire insertion and withdrawal path.
   The viewer shows a nominal 27 mm pack. The shorter test shapes in
   [the fit report](exports/fit.json) are sensitivity checks.
6. Only use a pack that slides freely, stays seated and clears the
   moving paddle. Insert from the right with the leads slack at the
   opening. Stop if the pouch rubs, deforms or carries the stop load.
   Disconnect and remove the pack before removing the centre clip.
   Push the pin from one end and draw it out from the other. Slide
   the empty rails back before lifting the paddle.

## Development plate

[Editable layout](exports/plate/layout.3mf) ·
[A1 mini PETG print file](exports/plate/R136-Open-Frame-and-Guided-Paddle-A1-mini-PETG-print-only.3mf) ·
[Toolpath checks](exports/plate/checks.json) ·
[Archive receipt](exports/plate/print-only.json)

The rail unit prints from its rear tie. Leaving the lower pin eyes
open created two isolated starts when the arc closed. Each eye now
continues below the axle and has a pointed roof. The short bridges
across the pack slot are accessible from the open end for inspection.
Clear the rim and check the interiors with the blank before use.
The [retention check](exports/retention.json) covers the pin shoulders,
rail slide and second set of off-centre presses.

The nine objects are the carrier, guided paddle, battery rail unit,
hinge pin, two pin clips, touch board post bar and two touch board clips.
The camera tower, pads, brims and supports come off. The model credit
is on the disposable pads only. Use the clean [source](design136.py)
and [exported parts](exports/) for unmarked geometry.

The [matched comparison](exports/mass.json) uses bare parts sliced on
identical settings. It compares the R135 carrier, paddle, bar and pin
with the R136 carrier, paddle, rail unit and pin. Common parts cancel.
The [solid-volume estimate](exports/fit.json) shows which regions
account for the mass. Neither result is a scale reading. Actual strength,
wear, comfort, friction and removal still need a physical trial.

## Rebuild and check

Use the [CAD environment](../carbon-rod-holders-r124-lower-grip/#rebuild-and-check)
and the project geometry budget. Put the earlier holder modules on the
Python path. Use a fresh work directory outside the checkout. Register
only when making this revision current.

```sh
python3 design136.py
python3 fit136.py
python3 retention136.py
python3 plate136.py "$WORK"
python3 audit136.py "$WORK"
python3 mass136.py "$WORK/mass"
python3 design136.py --register
```
