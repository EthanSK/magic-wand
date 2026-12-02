# R90 OP1 board from the fitted specimen

[Inspect the connector end on the bare board](../carbon-rod-holders/assembly/?version=r90&component=op1_board) · [Compare the board on the R88 gauge](../carbon-rod-holders/assembly/?version=r90&component=op1_gauge) · [Compare the R89 catalogue board](../carbon-rod-holders/assembly/?version=r89&component=op1_board)

The fitted OP1 board has less laminate beyond the mounting hole nearest the connector than R89 showed. R89 improved the appearance of the contacts and connector, but imported the R87 footprint reconstructed from the two faces in a single kit illustration. Both views therefore supported the same assumption. The owner identified the right board type. The photographs establish a mismatch in the connector end, while its manufacturing revision remains unknown. [R87 measurement source](../carbon-rod-holders-r87-friction-op1/measure87.py) · [R89 reference](../carbon-rod-holders-r89-op1-reference/README.md) · [Manufacturer’s universal kit](https://www.endgamegear.co.uk/en-gb/accessories/op1-universal-switch-pack)

## What changed

All distances run along the board. The connector-end mounting hole is the round opening between the switch and the row of three connector pins. The switch sockets are the three separate contacts under the switch.

| Along-board distance | R89 | R90 candidate | Evidence |
| --- | ---: | ---: | --- |
| Connector-side hole centre to PCB end | 8.05 mm | **5.70 mm** | Two views of the fitted board show a much shorter end. |
| Connector pin row to PCB end | 2.10 mm | 1.85 mm | The solder row is close to the edge in both views. The housing underneath is obscured. |
| Switch housing end to adjacent hole centre | 2.90 mm | 2.90 mm | The visible gap is consistent with the nominal switch housing and the old hole centre. |
| Mounting hole centre spacing | 18.15 mm | 18.15 mm | The switch and fingers obscure the lower datum. Retained provisionally. |
| Overall PCB length | 29.60 mm | 27.25 mm | Conditional on the earlier rounded-end outline. The full board cannot be measured in the photographs. |

The model shortens the wide end by 2.35 mm and brings the connector pin row and housing 2.10 mm toward the switch. The switch sockets retain their 5.08 mm pitch. The provisional mounting-hole diameter remains 4.4 mm. The outline transformation keeps the widening shoulder, corner radii and the opposite end intact.

## Reading the photographs

The two views show a fitted switch, the connector-side eye and the row of soldered pins. Trace the projected longitudinal axis of the switch. Project the hole centre, row and laminate edge onto that axis and divide each separation by the projected housing length. Use the laminate edge near the middle of the end to exclude the cable behind the board and the protruding pin tips. The sharper view carries most of the weight.

The hole-to-end gap reads about 0.4–0.5 of the switch length, against 0.63 in R89. Using the existing 12.8 mm housing as an approximate scale gives roughly 5–6 mm. A working sensitivity range of **4.7–6.7 mm** allows for several pixels of tracing variation, tilt, the switch surface being above the board and uncertain exact housing length. This range describes image-reading uncertainty. The hole-to-switch gap is roughly 2–3 mm in the two projections. Neither view exposes the hidden socket centres or a legible switch marking. [Earlier nominal housing and socket datum](../carbon-rod-holders-r53-guided-op1/build53.py)

R90 keeps the former underside housing dimensions and aligns it with the relocated solder row. The header stays 0.275 mm inside the new end and its near edge clears the full mounting aperture by 0.075 mm in projection. Those are properties of the display mesh. The real housing clearance, board thickness, lower edge, lower hole centre and seating force still require a physical fit check.

## Check the existing gauge

With the switch and cable removed, seat the rounded-end hole on a freely fitting peg and centre the socket tubes over the open slot. Compare the connector-side hole to the engraved T and the board edge to the two side pointers **without moving the board between readings**. A displaced hole relative to the T would justify changing hole spacing independently of the board length.

The R90 board edge falls 23.85 mm from the lower peg in the model. This is near the 23.70 mm pointer. R89 reached the 26.20 mm pointer. Hand alignment and play on a freely fitting peg limit the precision of that comparison. The four station approaches were checked at 36 positions each against the reopened R88 gauge mesh. The existing physical gauge and carrier are unchanged.

[Editable model and guide generator](guide90.py) · [Reopened-mesh checks](exports/reference-check.json) · [Original printed gauge](../carbon-rod-holders-r88-op1-fit-trial/README.md)
