# R91 key holder with two OP1 locating bumps

The two shallow bumps on the fixed carrier locate the OP1 board. Both use the **4.70 mm** target from the largest four-notch R88 gauge peg, which fitted one real mounting hole. A small catch on the narrow edge of the PCB holds it down while the paddle swings. The three metal switch sockets each have a separate hole through the carrier.

[Fit and remove the OP1 board](../carbon-rod-holders/assembly/?version=r91&component=keys&view=op1_clips) · [See the bare board](../carbon-rod-holders/assembly/?version=r91&component=op1_board) · [Identify the friction tests](../carbon-rod-holders/assembly/?version=r91&component=op1_comparator)

## Board fit

The R90 photographs showed a shorter PCB at the white connector than the original catalogue reconstruction. The three switch sockets still set the datum. The revised outline looked closer to the actual board. Its **5.70 mm** connector-end setback, **27.25 mm** length and **18.15 mm** between mounting-hole centres remain estimates. The assembled guide uses **4.76 mm** openings as one clearance example. The second hole size and the simultaneous fit of both holes still require the actual board. [R90 reference and evidence](../carbon-rod-holders-r90-op1-specimen/README.md) · [R88 printed gauge](../carbon-rod-holders-r88-op1-fit-trial/README.md)

The bumps have a **0.40 mm bearing** and a **0.20 mm tapered lead**, with a 0.16 mm reduction in radius at the tip. The holder prints these bumps sideways. Copying the gauge cylinder directly made the layer steps need a 4.89 mm opening. The compensated slice needs a centred circle of **4.716 mm** at the rounded end and **4.717 mm** at the connector end. The connector-side bump has a short rounded relief facing the white header. Its deposited edge clears the modelled header by **0.059 mm** during entry. These are measurements of the sliced paths. [Editable carrier geometry](design91.py) · [Native slice audit](exports/plate-audit.json)

## Fit the board

1. Lift the paddle and remove the mouse switch. Thread the loose white plug up through the opening alongside the installed rod. Turn it upright and connect it to the PCB above the holder.
2. Lower the board level. Start it about 0.6 mm towards the connector end so the plug body passes the shelf. Centre both holes over their bumps before the PCB meets them. Press on the laminate at its edges until it rests on the ledges and the side catch returns.
3. Fit the switch and lower the paddle. Check that the click releases and the board stays seated when the paddle lifts. To remove the board, take out the switch, free the lead and lift the board evenly at the short-end recess.

The carrier supports both PCB edges and has **41.3 mm²** of bearing directly beneath the switch in CAD. The edge catch has a 1.42 × 2.23 mm web with 12 mm of free length. The model checks 0.6–1.0 mm board thickness, 662 installation and removal poses, 105 click poses and opening through 40°. Actual retention force, connector dimensions and click feel remain physical checks. [Assembly and section checks](exports/motion91.json)

## Print and compare

The nine-object A1 mini PETG plate includes the **carrier, touch paddle, two-post bar, both touch-board clips, standard hinge pin, centre clip and spare centre clip**. The ninth object is a flat handle with three friction-test pegs that can each be tried on its own. The holder uses the original 4.70 mm target throughout this comparison.

| Notches in front of the peg | Nominal test diameter |
| --- | --- |
| Five | 4.80 mm |
| Six | 4.90 mm |
| Seven | 5.00 mm |

The primary and reopened slices each passed the same checks. The print file contains the primary slice, with a slicer estimate of **24.61 g** and **3 hours 27 seconds**. [Print file](exports/R91-Complete-Key-Holder-and-OP1-Fit-Tests-A1-mini-PETG-print-only.3mf) · [Editable plate](exports/layout.3mf) · [Release checks](exports/plate-review.json)
