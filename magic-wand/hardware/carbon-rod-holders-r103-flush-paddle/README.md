# R103 · Flush touch paddle

Replace the raised DFRobot cradle and its slide-in lift stop together. The
[guide](exports/assembly-guide.json) reuses the R102 assembly, including the
original raised hinge, pin and clip, two-post strip, both flat board clips,
OP1 switch and two locating posts. Keep those parts. The [print plate](exports/print/R103-Flush-Paddle-and-Stop-A1-mini-PETG-print-only.3mf)
contains the two replacements, their disposable print aids and the timelapse
tower. Use the version with the original matching guide slots in the carrier.

## Fitting

1. Peel away the brim and the removable support from the flat board seat. It
   covers the entrances to both post holes. Check them in the light before
   fitting the two-post strip. Leave the two rectangular loops on the underside
   intact. Avoid pulling on those loops, the fork or the hinge.
2. Fit the touch board and clips. The rounded plastic lip reaches the same
   height as the gold touch area and stops 0.54 mm before the board edge.
   The lip gives a mechanical click only.
3. With the hinge assembled, lower the paddle. Feed the fork from the right
   through the fixed guides and both loops until the two tips spring out.
   If it binds, withdraw the bar and check alignment and loose strands.
   Keep the slender fork free of brim. Remove the bar before opening the paddle.
4. Compare presses high on the gold face, at the centre and on the lip, with
   and without the bar. Check release and repeated sticky-finger taps. Reject
   binding, a changed click, a loose stop or whitening near either loop.

## Why the pivot stays put

One underside loop broke in use. The cause is unknown. Both walls grow from
1.45 to 1.97 mm across, the narrow front section from 0.80 to 1.08 mm. Round
inside corners ease the transition. The lower bearing edge stays at the old
height and the opposite edge moves 0.21 mm away to allow the downstroke.
The split tip has a lead-in and flat shoulders that survive slicing.

[Motion checks](exports/motion.json) put the lip at the electrode height. A
rigid 0.992 degree rotation pushes the switch by about 0.81 mm. The centre
can lift about 1.04 mm before the bar catches it at nominal height. At full
press with the bar high, the plastic clears it by 0.405 mm and the connector
by 0.295 mm. The smallest paddle-to-carrier distance is about 0.104 mm.
Plunger travel and the switch stop are model references. The actual trip
force, wear, wiring and printed tolerances still need a fitted trial.

The upper edge has a shorter lever arm. Ideal force there is 1.24 times the
centre force. Moving the OP1 and posts 1 mm toward the hinge already cuts
into the existing seat and plug path. Moving the rod grip alone leaves the
switch and the board in the same place. The projection stays on this trial.

## Plate audit and reproduction

[Seat and slot measurements](exports/print/interface-paths.json) and
[toolpath sections](exports/paths.png) show the 0.2 mm seat release gap,
partial support under about 164 of 261 square millimetres of new surface,
and solid anchors at both ends of each short bridge. After support removal
the narrowest margin to the conservative post envelope is only 0.045 mm.
The [two slices](exports/print/qualification.json) put five continuous layers
under each opening and leave both sides of the fork free. Inspect the bridge
undersides for droop. A slice cannot establish actual release or strength.

Run in the project geometry environment under the geometry lease in this
order. The plate builder needs an empty agent scratch directory, the standard
A1 mini Bambu Studio profiles and the R100 accessory project. It writes an
intermediate native sliced archive in addition to the editable project and
the checked print-only file. The assembly STLs are in fitted coordinates.

```sh
python3 design103.py
python3 check103.py
python3 plate103.py
python3 fitpaths103.py
python3 guide103.py
python3 verify103.py
```
