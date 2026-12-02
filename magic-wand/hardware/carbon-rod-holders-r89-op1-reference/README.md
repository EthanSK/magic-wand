# R89 OP1 Universal switch board

[Inspect the bare board and turn it over](../carbon-rod-holders/assembly/?version=r89&component=op1_board) · [Try the board on the printed R88 gauge](../carbon-rod-holders/assembly/?version=r89&component=op1_gauge) · [Open the R87 wand assembly](../carbon-rod-holders/assembly/?version=r87&component=keys&view=pin_hinge)

R89 shows the Endgame Gear **EGG-SP-U1** switch board on its own. The dark solder mask covers both faces. The laminate is visible around the outside and inside the two unplated mounting holes. Three pale metal rims on the switch face lead into the three copper tubes underneath. At the wide end, a separate row of three soldered pins belongs to the small white connector. The reference shows the board with the removable cable and switch unplugged. [Manufacturer’s kit gallery, third image](https://endgamegear.com/products/op1-universal-switch-set) · [Larger kit image from the distributor](https://archisite.co.jp/wp-content/uploads/2024/08/Endgame-Gear-OP1-Switch-Set-Universal_0003.jpg)

## What the references establish

The kit image shows both faces. The larger image is another copy of that artwork. A physical installation video also shows the types of connector and contact. These sources do not provide a dimensioned drawing for either supplied board. The previously reported discrepancy at the connector end of the real board remains open. [Physical installation](https://www.youtube.com/watch?v=LdRiF6_1-FE&t=66s) · [Earlier fitted observations and stock-board comparison](../carbon-rod-holders-r87-friction-op1/fit-feedback.md)

| Feature | Evidence and model choice |
| --- | --- |
| Three switch sockets | The 5.08 mm switch-terminal pitch gives the image scale. Their copper sleeves project about 3.3 mm below the model. The switch-facing rims, sleeve bores and projecting barrels are separately visible. |
| Three connector pins | The rectified switch-face image gives about 1.5 mm between the roots and approximately 1.8 mm of projection from the face. The R89 reference uses 1.50 mm pitch and 1.75 mm rise. The solder fillets and internal mating details are approximate. |
| White board connector | In the kit image the fixed housing sits underneath and inside the wide board end. R89 models a 5.50 × 3.15 × 2.75 mm housing, about 0.5 mm inside that end. These are visual estimates. The connector series, mating-plug dimensions and wire bend are unmeasured. |
| Mounting holes | R89 keeps the kit image reconstruction of 4.4 mm diameter and 18.15 mm centre spacing. The near tip of the recessed T on the printed gauge can be seen through the second hole. Neither spacing nor diameter has been measured on the fitted board. |
| Connector-end hole to board edge | Re-reading the switch face gives about 7.8 mm from the hole centre to that end. The other face gives about 8.2 mm. The model uses 8.05 mm. The stock OP1 8K v2 comparison has a 5.55 mm setback and a different outline. The user reports the real hole looks closer to the end. |
| Laminate outline and thickness | R89 reuses the R87 exact-kit footprint estimate, 29.6 mm long and 0.8 mm thick. It keeps the physically promising rounded end until a fit trial supplies a better datum. |

The image measurements can be repeated from the published raster and the two plane transforms in the [R87 measurement source](../carbon-rod-holders-r87-friction-op1/measure87.py). In each corrected view take the middle switch socket as the origin, with the connector to the right. At 32 pixels/mm and image origin (448, 224), the connector-end hole centre and edge are about (740, 990) along horizontal x on the switch face, and (754, 1016) on the underside. The three solder roots on the switch face are about 47 pixels apart across the board. Both scale estimates come from the same artwork.

## How to read the printed gauge

1. Hold the gauge above the bench. Start with the 3.8 mm peg by the single notch. Lower the rounded-end mounting hole over it. The barrels pass through the open slot and the connector sits beyond the seat. Stop at resistance.
2. With the board flat, line the row of three tubes up with the slot. Look straight down through the connector-end hole. The centre of the recessed T is 18.15 mm from the peg. A hole offset from that T and a short board end are separate observations.
3. While keeping the board still, compare its laminate edge with the **two side pointers**. The nearer one is 23.70 mm from the peg. The farther one is 26.20 mm. They represent the two candidate end lengths with the same lower-hole datum. The viewer labels both in **Compare the two end marks**. A loose peg permits sideways play and rotation, so this is a comparison by eye.
4. Lift the tubes clear before moving sideways to the next peg. The second, third and fourth are 4.1, 4.4 and 4.7 mm. Record the closest peg that still lets the actual board sit flat and lift off freely. This trial establishes seating and location. Retention under a click needs the assembled holder.

The guide uses the exact [R88 gauge STL](../carbon-rod-holders-r88-op1-fit-trial/exports/op1-fit-gauge.stl). Every reference mesh was reopened for the [seating checks](exports/reference-check.json). The 3.8 and 4.1 mm approaches cleared the nominal board, 4.4 mm was size-on-size and 4.7 mm interfered. At the shown lift the copper tubes clear the tallest gauge feature by 3.10 mm. The printable [R88 plate and slice](../carbon-rod-holders-r88-op1-fit-trial/README.md) belong to the preceding revision.

[Editable board source](reference89.py) · [Guide, regeneration and checks](guide89.py) · [Generated viewer recipe](exports/assembly-guide.json)
