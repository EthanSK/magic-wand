# R84 raised XIAO holder

The board, its keeper slots and the USB socket sit **3.30 mm higher** above the rod. The outside opening shrank from **13.60 mm to 10.14 mm wide**. The board now meets stops at both ends, so the reference plug can seat with its plastic head outside the holder. The printed trial uses the existing R83 keeper.

[Assembly guide](../carbon-rod-holders/assembly/?version=r84&component=xiao) · [Print-only plate](exports/R84-Raised-XIAO-Holder-A1-mini-PETG-print-only.3mf) · [Editable plate](exports/layout.3mf) · [Plate preview](exports/tray.png)

![R83 and R84 end sections beside the same USB socket](exports/usb-end.png)

## First print result

The first R84 trial was cancelled on layer 2 after extrusion was visibly raised and bunched on layer 1. It produced no usable holder. The four-pad layout remained recognizable, and the moving bed prevents the camera view from establishing whole-base detachment or a broken tie. The actual first-layer paths include solid fill across the feet and match R83's speeds; the initiating cause is unconfirmed. Keep the failed plastic for inspection. Clear, wash, dry and reseat the cooled plate before a retry, then check actual continuous deposition. [Bambu Lab recommends warm water and detergent for plate cleaning](https://blog.bambulab.com/quality-assurance-and-operations-update/). The separately [checked wide-base trial](wide-base/README.md) adds 62% contact area while retaining the same holder and six ties; it does not prove a cure. [Recorded outcome](exports/first-print-result.json)

## Fit the holder

1. Let the plate cool. Support the holder by its sides and cut the six narrow ties to the four flat feet. Peel each foot away from the outside and trim any remaining tabs flush. The separate timelapse tower is disposable.
2. With the electronics unpowered, bring the wired board in from the open back, USB end first. Keep the wrapped lower wires flat beside the rod and under the rear-left corner seat. Slide the board forward, then lower its back onto the corner seats. The socket should sit inside the rounded opening.
3. Bring the R83 keeper across behind the board with the two lower leads below its strap and the upper wires above it. Clear the corner prongs, then slide both ears along their grooves until the tooth seats. For removal, lift the rounded tab with a fingernail, draw the keeper back and move it to the side.
4. Check that the fitted plug seats fully, the keeper latches and the insulated wires stay clear of the conductive rod. If a lead bunches under the seat, withdraw the board and reposition that bend before trying again. Check the fit with the actual cable and fitted wires.

The plate contains **one changed holder**. Reuse the R83 keeper and cable clip. The key holder, retainer and hinge clips stay on their existing assemblies. The 8 mm rod route and both rings are unchanged.

## What was measured

- The opening is **10.14 × 4.15 mm**, with 1.58 mm corner radii. The Seeed socket rim is **8.94 × 3.21 mm**. The three end-face layers retain over 98% of the designed section. A separate check confirms continuous plastic above the opening on each layer. [End-face and stop sections](exports/structural-sections.json)
- The rear stops catch the straight rear edge of the board. Both stops have 2.37 mm² of plastic on their first working layer, with over 0.50 mm² at the straight edge on three successive layers. The longest free stretch in either first stop road is 1.47 mm, anchored at both ends and laid at 16 mm/s. The board has about 0.45 mm of nominal end-to-end travel.
- The source check placed all 24 Seeed USB solids through 1,202 sampled positions permitted by the board. The least shell clearance was 0.110 mm. The **12.6 × 6.7 mm** reference cable head reaches full seating with as little as **0.050 mm axial clearance** when the board is fully back. It is a reference head. The actual plug nose length, moulding and print tolerances can change seating. [USB measurements](exports/usb.json) · [Seeed original-board reference](../carbon-rod-holders-r83-wired-xiao/seeed-usb-records.json)
- There is 6.3 mm under the board above the deck and 8.1 mm above the rod. A **10 mm wide × 3 mm thick** wrapped example fits on a bend beside the rod. Across 213 positions, the example stays connected to two constant-length insulated branches while nine example upper leads move with the board. The lower jacket clears the holder by at least 0.350 mm and the closest battery lead by 0.147 mm. The moving keeper clears the seated wires by at least 0.718 mm through the latch and release motion. The widths, lengths and bends of the fitted wires remain unmeasured. [Connected wire and keeper checks](exports/service.json)
- Six load-bearing arms were measured at two heights. The narrow left web retains 7.64 mm² of its 7.71 mm² root section. The latch fin retains 4.77 mm² of a 4.99 mm² section near its narrowest point. Two short outer-wall turns have plastic at both ends, with a maximum free length of 1.62 mm. A single 1.11 mm free start is internal sparse infill at the far frame, outside the connector path. These sections describe deposited geometry. Actual strength, surface finish, release force and keeper action need a physical trial.
- The primary and once-reopened native slices have 51 clear working-space checks each, including the actual-width wire routes, USB shell, keeper, rod and service openings. The seated reference plug stays ahead of the bed plane at every checked legal pose. Support-free printing keeps the wire channel open. The four feet give the holder a 929 mm² connected first layer. Their six ties total 2.20 mm² across the first two layers. The separate tower base is 46.56 mm from the holder base. [Deposited working spaces](exports/working-routes.json) · [Base and tower](exports/bases.json) · [Disposable ties](exports/bed-and-ties.json)

## Rebuild

Use the repository CAD environment and its serial geometry-budget runner. Keep large intermediate files in verified scratch storage. Both native slices used Bambu Studio 02.09.01.70, A1 mini, 0.4 mm nozzle, textured PEI, external PETG at 245/60 °C and Smooth timelapse. Studio Preview showed one holder, its four disposable feet and a separate tower, 142 layers, 6.05 g and 52 minutes 46 seconds.

1. Run `design84.py` to export the permanent holder. Run `source84.py SEEED_STEP --scratch STEP_CACHE` on the original [Seeed STEP file or archive](https://files.seeedstudio.com/wiki/XIAO-BLE/seeed-studio-xiao-nrf52840-3d-model.zip) with Gmsh 4.15.2. The importer checks the STEP SHA-256 and the individual source body records.
2. Run `fit84.py usb STEP_CACHE MEASUREMENTS` and `fit84.py service STEP_CACHE MEASUREMENTS`. The two checks use the actual board and holder constraints, the assumed cable head, the wrapped example and its flexible insulated branches. `service84.py` supplies the same motion and wire geometry to the native audit and assembly guide.
3. Run `plate84.py PRIMARY`, then R83's `slice83.py PRIMARY` and `slice83.py REOPENED --reopen-from PRIMARY`. Use separate empty scratch folders. Run `native84.py FOLDER` on both. Run `routes84.py STEP_CACHE/seeed-usb-1169.stl MEASUREMENTS/yaw-legal.json PRIMARY REOPENED`, then `sections84.py PRIMARY REOPENED`.
4. Run `guide84.py` and `endview84.py STEP_CACHE/seeed-usb-1169.stl`. Generate the instructions wrapper with the existing `release61.package` in `PRIMARY/preview` for the one holder. Inspect the exact wrapper in Studio Preview. Run `release84.py PRIMARY REOPENED MEASUREMENTS`, then `guide84.py --current`. The complete guide keeps the existing pin hinge, OP1 retainer and full 500 mm rod. [Release checks](exports/review.json) · [Instructions checksum](exports/print-only.json)

Claude Fable 5.2 authored the changed holder. GPT-6.2 Astra measured the fit, prepared the print and checked the deposited paths.
