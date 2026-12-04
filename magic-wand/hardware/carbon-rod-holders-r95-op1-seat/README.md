# R95 OP1 seat

This key carrier restores the R93 mounting position and connector clearance. The surface of the upper circular opening remains open towards the white connector. R94 thickened the ledge below it, 0.84 mm beneath the board seat, and reduced the nominal plug clearance from 0.245 mm to 0.145 mm. The circular openings retain the 18.15 mm centre spacing. The two matching 4.70 × 3.00 mm posts and underside catches are carried forward from R93.

The change applies to the fixed key carrier. Reuse the two posts, touch paddle and hinge hardware. Actual PCB fit, retention and durability require a physical trial.

The two raised edge guides now sit level with the board seat. The long edge catch sits at seat level behind its short hook and ramp. The posts locate the board and the hook stops it lifting with the paddle open. The catch is more flexible because its beam is 1.65 mm high, down from 2.23 mm. The bearing surfaces under the switch retain their previous area. [Assembly guide](../carbon-rod-holders/assembly/?version=r95&component=keys&view=op1_clips)

Both native slices use A1 mini PETG with 0.20 mm layers. The plate contains the carrier and a removable timelapse tower. Both slices preserve the six breakaway ties. [Fit and slice checks](exports/op1-fit-review.json) · [Editable plate](exports/carrier-plate/layout.3mf) · [Print file](exports/carrier-plate/R95-Key-Carrier-OP1-Seat-A1-mini-PETG-print-only.3mf)

`design95.py` derives the carrier from the original R93 mounting datum and exports the catch positions for the assembly viewer. `guide95.py` reuses the R93 board, post and paddle motions. `plate95.py` runs the carrier-plate builder in the established orientation.
