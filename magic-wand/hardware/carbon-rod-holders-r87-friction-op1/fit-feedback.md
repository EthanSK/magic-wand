# OP1 board fit after the R87 print

The physical OP1 board would not seat in the printed carrier. The lower end and the two hole diameters looked close to the user. The upper hole in the viewer appeared too far from the board’s end. The user wants a broad, shallow, round locating boss and suggested a second one if the board can still drop into place.

## Board references

The purchased part is the **Endgame Gear OP1 Universal Switch Set, EGG-SP-U1**, which has two socket boards. The dimensions below compare the universal-board reconstruction used in R87 with a separate measurement of a stock OP1 8K v2 assembly. Endgame Gear lists the universal kit separately from its pre-soldered switch boards. The stock STL omits the three universal socket barrels. [Universal kit](https://endgamegear.com/products/op1-universal-switch-set) · [Kit part number](https://archisite.co.jp/products/endgame-gear/op1-switch-pack/) · [Stock switch pack](https://endgamegear.com/products/op1-switch-pack-kailh)

| Dimension, mm | R87 universal-board image estimate | Independently traced stock-board STL |
|---|---:|---:|
| Laminate thickness | 0.80 | 0.70 |
| Overall length | 29.60 | 27.40 |
| Mounting hole diameter | 4.40 | 4.80 |
| Hole centre spacing | 18.15 | 18.25 |
| Rounded end to near hole centre | 3.40 | 3.60 |
| Connector end to near hole centre | 8.05 | 5.55 |

Distances to an end use the centre of the adjacent hole and the extreme board edge along the board’s length. The stock and universal references agree within 0.10 mm on hole spacing, while the connector-end setbacks differ by 2.50 mm. That difference could arise from the board outline. The evidence does not establish a 2.50 mm hole shift on the purchased board. The existing fitted photo obscures both hole rims. Neither a fabrication drawing for the universal PCB nor measurements of the individual fitted board were available. [R87 image reconstruction](exports/reference87.json) · [Independent stock CAD archive](https://gabesmousemods.com/) · [CAD author’s measurement method](https://www.reddit.com/r/MouseModding/comments/1qbibws/come_get_your_pcb_models/)

## Carrier and insertion

The R87 peg was deliberately offset 2.09 mm sideways on a spring. The nominal 2.62 mm peg has a 0.28 mm gripping band and a 1.52 mm lead-in, for 1.80 mm total height above the seat. Its sliced gripping width was 2.575 mm. The assembly check allowed the offset peg to bend sideways. The physical trial shows this geometry does not let this board seat reliably. [CAD](design87.py) · [Actual slice](exports/plate-structure.json)

In the seated R87 viewer geometry, the nearest distances to the carbon rod are 6.20 mm for the PCB laminate, 2.90 mm for the metal sockets and 1.51 mm for the fitted plug. These distances depend on the reconstructed board and connector shapes. A centred, 4.0 mm diameter, 0.50 mm high cylindrical probe cleared the modelled moving plug, sockets, housing, wire and switch in the sampled guide poses at either mounting eye. Beneath the connector-end probe there was material under virtually its whole footprint; beneath the rounded-end probe the old spring and pocket leave only about 26% at 0.10 mm below the seating plane. A shallow locator there needs a supported root. Two probes clearing the modelled plug path does not establish that two round pegs will line up with the real PCB. [Guide and moving parts](exports/assembly-guide.json)

## Physical check for the replacement

First compare several clearly identifiable shallow boss diameters on the real hole with the switch removed. Then seat the board on the chosen lower locator, clear all three socket barrels and the white plug underneath, and check where the upper hole and edge actually fall. A sight opening at the upper end allows this reading without a second pin forcing the board into an assumed position. Compare the upper end with the three electrical sockets as a second reference. In the assembled holder the switch must click and release across the paddle without the board rocking or lifting. Keep the known hinge, rod and key geometry for the full carrier.
