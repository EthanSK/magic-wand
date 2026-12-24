# R132 · Two keys and open clips

[Try the click](../carbon-rod-holders/assembly/?version=r132&component=press) ·
[Fit the clips](../carbon-rod-holders/assembly/?version=r132&component=keys&view=pin_hinge) ·
[Slide the battery in](../carbon-rod-holders/assembly/?version=r132&component=battery) ·
[Compare all six grips](../carbon-rod-holders/assembly/?version=r132&component=grip&view=hold-e)

## What changed

Two flat open clips replace the caps that previously reached into the
DFRobot board holes. The [clip outline](open132.py) fits the existing
stud neck and catches under its head. The ends spread as the clip slides
on, then close behind the neck. Both clips have the same shape.

The [switch guides](relief132.py) leave 0.20 mm on each side instead of
0.16 mm. The aim is to ease the slight drag felt with the close fit.
The long oval, guide depth, hinge and lift stop stay in place. The
[motion checks](exports/fit.json) cover a 0.809 mm stroke, small tilts,
lifting and both clip paths. The clip calculation allows the ends to
flex. It cannot establish how much force a printed clip needs.

## Fit

1. Seat the touch board on the two studs. Support the bar from below.
   Point the open ends of each clip towards the hinge and slide the
   clip flat under the head until the post sits between both arms.
   Stop if a post or the board starts bending. Slide away from the
   hinge to remove.
2. The [high hinge holder](../carbon-rod-holders-r129-long-hinge/#fit-and-service)
   includes a horizontal battery sleeve above the board, behind the rod.
   Slide the disconnected cell in from the right and insert the separate
   stop from beneath beside the leads. Check the pouch and leads move freely.
3. Check that pressing the black area above the touch pad still clicks
   and releases at the centre and on each side. Check both clips stay
   seated on repeated presses. Retention, click feel and bed adhesion
   still need a physical trial.

## Plate and checks

The [A1 mini PETG plate](exports/plate/R132-Open-Clips-Two-Keys-Six-Grips-A1-mini-PETG-print-only.3mf)
uses a 0.4 mm nozzle and textured PEI. It contains the twelve parts for
the two-key assembly, including the cell stop and a spare hinge pin clip,
and six alternative grips. Keep the existing XIAO holder and cable clip.
See the [layout and pad removal instructions](../carbon-rod-holders-r131-grip-trials/#printing-the-two-key-holder-with-all-six-grips).
On the earlier run the holder lifted with the brim. The two pads
under this holder add support above the first layer as well as bed contact.
Keep force off the clip arms when separating the tabs from the closed ends.

Use the [CAD environment](../carbon-rod-holders-r124-lower-grip/#rebuild-and-check)
with this directory and the earlier holder modules on the Python path.
Run the following in order under the project geometry budget with a fresh
work directory outside the checkout. The plate build slices and reopens
the result. The audit compares both runs and produces the print file.

```sh
python3 design132.py
python3 fit132.py
python3 plate132.py "$WORK"
python3 audit132.py "$WORK"
python3 design132.py --register
```

[Assembly inputs](exports/assembly-guide.json) · [Plate layout](exports/plate/layout.3mf) ·
[Source meshes and positions](exports/plate/layout.frame.json) ·
[Slice checks](exports/plate/checks.json) · [Print file hashes](exports/plate/print-only.json)
