# R86 press-in OP1 board holder

[See the board, hinge and click in the assembly guide](../carbon-rod-holders/assembly/?version=r86&component=keys&view=pin_hinge)

Two springs built into the fixed key holder catch the long edges of the OP1 circuit board. The old sliding retainer is omitted. In R85 the same retainer held the board and reached over the feet of the moving paddle. The fitted slider made clicking unreliable. The exact point that rubbed on the physical part was not identified.

## Fit the board

1. With the paddle clear and the mouse switch removed, thread the white plug up from underneath. Connect the OP1 board above the holder and guide the lead without tension.
2. Align the board’s three metal socket barrels with the holes in the floor. Press evenly on the two long board edges until the catches spring back over both edges. The board should sit flat.
3. Fit the switch and reuse the existing touchpad paddle, post bar, two board clips, hinge pin and pin clip. Lower the paddle onto the switch. Check the click and return from the centre and both lower corners.
4. To remove the OP1 board, clear the paddle, remove the switch and free the lead. Use the small recess under the front edge to start lifting. Lift the board evenly so the lower slopes on the catches release it.

This replacement needs one printed part, the fixed key holder. The large adhesion base and small local supports come off after the print cools. Support the holder close to the joint and cut any resistant tie at its narrow section. [Base removal diagram](../carbon-rod-holders-r81-breakaway-base/exports/removing-the-base.png)

## Mechanical checks

Each catch overlaps the nominal board edge by 0.75 mm. The moving parts cleared the fixed holder throughout 85 simulated click poses, including tilted and sideways positions. The loaded paddle opened through 40 degrees at three lateral positions. The centre clip was checked both following the paddle around the pin groove and lagging by four degrees. The guide illustrates a 35-degree lift.

The board outline and eyelet sizes come from a photographic reference. The retaining force on the actual board, spring life, click feel and wire slack require a fitted check. [Carrier geometry](exports/design86.json) · [Assembled motion checks](exports/motion86.json)

## Print file

[Print the one-part A1 mini plate](exports/R86-Sliderless-OP1-Key-Carrier-A1-mini-PETG-print-only.3mf) · [Editable plate](exports/layout.3mf) · [Board fit and release](exports/board-fit86.json) · [Native slice and reopened-file checks](exports/plate-review.json)

The print uses the existing 0.4 mm nozzle, textured PEI and red PETG profile. The plate contains one carrier on its removable base and a separate timelapse tower. The estimate is 18.43 g and about 2 hours 20 minutes. The first catch shape started a contour in free air. The final shape grows the catch tip from the spring and slopes the end of the relief into the floor.
