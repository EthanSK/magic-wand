# R88 OP1 board fit gauge

[Open the four-station fit guide](../carbon-rod-holders/assembly/?version=r88&component=op1_gauge)

This small PETG gauge tests the purchased Endgame Gear OP1 Universal Switch Set (EGG-SP-U1). R87's offset peg made the physical board hard to seat. Each R88 station has a centred round peg on a solid seat. Two 0.2 mm layers form the straight bearing surface. A third layer forms a short lead-in. All four pegs stand 0.6 mm above the seat.

| Notches on handle | Nominal peg diameter |
| --- | --- |
| One | 3.8 mm |
| Two | 4.1 mm |
| Three | 4.4 mm |
| Four | 4.7 mm |

## Try the board

1. Let the print cool. Hold the gauge by the notched edge with space underneath for the metal sockets. Remove the black switch from the OP1 board. The white plug and lead can hang off the open end.
2. Start at one notch. Align the large hole nearest the rounded end with the peg and lower the bare board level. The three sockets pass through the long slot. Check that both board edges rest flat, the board lifts off easily and the wiring hangs freely.
3. Lift clear before trying the next peg. Stop when the next peg resists. Record the notch count of the closest fit that still seats and releases easily. If even the smallest binds, or the largest still rattles, record that instead.
4. With the board seated, look through the other mounting hole. Is the middle of the recessed T centred in the hole, or toward one edge? The two marks alongside the white connector show the shorter and longer board-end estimates. Check where the actual green board ends relative to them.

The T is 18.15 mm from the peg. The two side marks are 23.70 and 26.20 mm from the peg. They combine that same pitch with the two estimated distances from the upper hole to the board end (5.55 and 8.05 mm). The independently traced stock board has a 0.10 mm longer pitch than the universal-board estimate. A second locating peg can be considered once the real spacing and insertion are established. A fitted gauge measures the hole and seating separately from retention under click load in the complete holder.

[Previous fit and dimensional evidence](../carbon-rod-holders-r87-friction-op1/fit-feedback.md) · [Seating-path check](exports/seating-check.json) · [Gauge STL](exports/op1-fit-gauge.stl) · [Editable geometry](design88.py)

## Printing

The A1 mini PETG plate contains the gauge and a separate smooth-timelapse tower. It uses 11 layers and an estimated 3.15 g in about 24 minutes. Reopening and slicing the layout again produced identical toolpaths. The sliced bearing diameters were within 0.01 mm of the four nominal values. Plastic shrinkage and the actual board can change the fit.

[Print file](exports/R88-OP1-Fit-Gauge-A1-mini-PETG-print-only.3mf) · [Editable plate](exports/layout.3mf) · [Deposited-plastic checks](exports/plate-review.json)
