# R121 · Reinforced DFRobot touchpad holder

[Open the fitted hinge and click in Wand Assembly](../carbon-rod-holders/assembly/?version=r121&component=keys&view=pin_hinge)

Only the touchpad holder changes. Reuse the carrier, OP1 and short plugs,
touch board, posts, clips, slide and hinge from the
[R118 assembly](../carbon-rod-holders-r118-oval-contact/).
The [R120 holder](../carbon-rod-holders-r120-close-guide/) controlled
sideways movement in a first trial but broke at the join between the
filled rectangle and the rails during removal from the plate.

## Removing the part

Let the plate cool. Lift the flexible plate off the printer and bend it
gently away from the plastic. Support the whole face while peeling off
the thin outer brim. Avoid using the long sides as handles or levering
against the oval. The separate tower is disposable.

## Where the material goes

[The rails](design121.py) continue underneath the touch end at their full
4 mm depth before tapering away. The old join narrowed to a 1.6 mm sheet.
The rounded inner corners and two ribs spread the load into the frame
around the switch. The board seat, hinge, slide openings, oval, guides
and outside dimensions stay in the same positions.

The [section measurements](exports/author-motion.json) and
[sliced paths](exports/plate/checks.json) describe nominal sections and
deposited paths. They cannot predict a specific breaking force. The
[material change](exports/design121.json) is about 121 cubic millimetres
on the holder. The brim is 5 mm wide, down from 8 mm on R120.
On each side 20 layers cross the old break instead of eight. In the break
zone the minimum deposited section increased from about 3.2 to 9.8 square
millimetres. This comparison excludes the removable brim.

## Click and release

The design places the long oval against the button at the model's free
height, without compressing it. The height comparison uses the
[Omron D2FC reference drawing](https://components.omron.com/sites/default/files/datasheet_pdf/B152-E1.pdf#page=3).
Both slices put the unloaded face about 0.01 mm above the modelled button.
The oval can depress it by about 0.81 mm. At the end of that travel only
0.018 mm separates the printed outline from the switch case. A different
switch in the same OP1 can have a different operating height.
The [motion tests](exports/fit.json) include shifts and tilted presses.
[Side play](exports/yaw.json), [lift and slide clearance](exports/guide-check.json)
and [sliced oval and guide checks](exports/plate/checks.json) cover different
ways the face can miss the button or catch the case.

Try the correctly seated board with the short plug. Check a light click
high, low and at each side before and after inserting the slide. Release
fully between presses. If it drags or stays down, check seating and
clearance around the guides and plug before applying more force. Actual
actuation, force and durability need a fitted test.

## Rebuild and check

Use the [R120 setup](../carbon-rod-holders-r120-close-guide/#rebuild-and-check)
with this directory first on the module path. Run serially under the
project geometry budget. JOB is an absolute scratch directory outside
the checkout. These commands have no printer controls.

1. Build with `design121.py`. Check the mesh with `probe121.py` and `motion121.py`.
2. Run `plate121.py JOB` for the [editable layout](exports/plate/layout.3mf)
   and two native slices. Check both with `audit121.py JOB`.
3. Inspect the previews, base, joined rails, oval and guide sections.
   Run `package121.py JOB` and verify the [print receipt](exports/plate/print-only.json).
4. Run `motion121.py --register` to select R121 in Wand Assembly and
   inspect fitting, pressing and release.
