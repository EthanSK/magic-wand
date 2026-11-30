# R84 wide-base holder trial

This plate prints the same raised XIAO holder with **four wider removable feet**. It reuses the existing R83 keeper and cable clip. The holder face, USB opening, rod rings, board stops and assembled wire path have the same dimensions as R84.

[Checked A1 mini instructions](exports/R84-Raised-XIAO-Wide-Base-A1-mini-PETG-print-only.3mf) · [Editable plate](exports/layout.3mf) · [Plate preview](exports/tray.png) · [R84 assembly guide](../../carbon-rod-holders/assembly/?version=r84&component=xiao)

## Why the feet changed

The original R84 physical trial formed an uneven clump around the middle of the first layer. It was stopped on layer two. The camera did not resolve which roads or feet lifted, or the first contact between the nozzle and the clump. The original file does contain solid first-layer fill in all four feet.

This trial uses the existing 8 mm outward extension for broad, solid pads. It gives the holder more contact with the plate. The start of the failure remains unresolved. A clean, dry, correctly seated textured plate and a continuous first layer still need to be checked at the printer.

## Deposited plastic

| Measurement | Original R84 | Wide-base trial |
|---|---:|---:|
| Connected holder base on layer one | 929.23 mm² | 1,503.68 mm² |
| Feet and ties | 4 feet, 6 ties | 4 feet, 6 ties |
| Total tie section across two layers | 2.20 mm² | 2.205 mm² |
| Closest holder-base to tower-base gap | 46.56 mm | 39.10 mm |
| Filament | 6.05 g | 6.33 g |
| Estimated duration | 52 min 47 sec | 54 min 30 sec |

- The four feet are 0.4 mm high. Native paths cover **99.24–99.50%** of each foot on layer one and **99.69–99.73%** on layer two. The narrow ties lie in their original positions. Additional pad material starts at least 0.79 mm from each measured tie centre. Let the plate cool, support the holder by its sides, cut the six ties from the exposed bed face and peel the four feet outward individually. Trim the stubs flush. Actual release force still needs a physical trial. [Pad and process measurements](exports/feet-and-process.json) · [Six tie sections](exports/bed-and-ties.json)
- Enlarging the feet changed where straight top-fill lines landed on one small front board stop. The final plate uses concentric top fill on **layer four only**. That puts a road inside each stop. The two fully backed front-stop faces are **1.818 and 1.817 mm²**. The two rear stops retain 2.37 mm² each and their first working roads remain anchored at both ends. [Printed stop and arm sections](exports/structural-sections.json)
- The native primary slice and its reopened re-slice passed the same 51 working-space checks. The reference plug's smallest modeled axial gap is still 0.050 mm. Seating the owned USB cable, routing the real wires and operating the keeper remain physical checks. The original R84 guide and its USB, rod and wire geometry remain the references. [Native working routes](exports/working-routes.json) · [Original fit checks](../exports/review.json)
- The A1 mini uses the same 0.4 mm nozzle, textured PEI, 245/60 °C external PETG and separate Smooth timelapse tower. The first layer uses 20 mm/s perimeters and 30 mm/s solid fill, with the print fan off for the first two layers. The closest deposited point anywhere on the plate is over 2.44 mm inside the bed. The holder base itself stays at least 14.5 mm inside it. [Base and tower](exports/bases.json) · [Final release record](exports/review.json)

## Reproduce

1. In the existing repository CAD environment and serial geometry-budget runner, run `retry84.py PRIMARY`. It reads the original R84 editable file and applies R37's `solid_pads` to the four existing feet. It checks that all six original intersections with the holder are identical and preserves the holder build transform. Large intermediate files belong in verified scratch storage.
2. Use R83's `slice83.py PRIMARY` and `slice83.py REOPENED --reopen-from PRIMARY`. Run R84's `native84.py FOLDER` for both folders, followed by `sections84.py PRIMARY REOPENED` and `routes84.py SEEED_SHELL_STL ../exports/yaw-legal.json PRIMARY REOPENED`. The shell STL is Seeed solid 1169 from the [R84 source extraction](../README.md).
3. Use `release61.package` to build `PRIMARY/preview/R84-Raised-XIAO-Wide-Base-A1-mini-PETG-print-only.3mf` from the primary native instructions, with `XIAO_Rod_Holder` as the single owner. Run `qualify84.py PRIMARY REOPENED`. It verifies the original R84 CAD identity and native process settings, the one layer-four pattern change, both sets of deposited paths, the frozen G-code and the wrapper. [File and report hashes](exports/print-only.json)
