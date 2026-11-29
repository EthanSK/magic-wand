# R83 wired XIAO holder and keeper

The keeper now has a low strap behind the board and a right-hand opening for a low return wire. The two corner prongs still hold the board down. The USB recess follows the shape of a seated cable plug. This is a fit trial for a board that already has its wires attached.

[Assembly guide](../carbon-rod-holders/assembly/?version=r83&component=xiao) · [Checked A1 mini print](exports/R83-Wired-XIAO-and-Click-Retainer-A1-mini-PETG-print-only.3mf) · [Editable plate](exports/layout.3mf) · [Plate preview](exports/tray.png)

## Fit the parts

1. Let the plate cool. Support the holder by its sides. Clip the six narrow connections to its four flat feet before peeling the feet away. Two feet now attach 3 mm farther out on the shoulders so they clear the recessed USB opening. Trim the remaining tabs flush.
2. Peel the thin brim from the flat side of the keeper. Its outside edge is also joined to the narrow strip in the spring slot. Lift the strip away with the brim, trim both ears and check that the spring lifts freely. Keep removal force off the corner prongs.
3. Place the keeper beside the holder. Insert the USB end of the wired board and lower the other end onto its seats. Bring the keeper across behind the holder, with the top wires above the strap and the two battery wires below it. Leave the two bare corner seats clear.
4. Slide the ears along both grooves. A low returning wire can pass through the opening on the right of the spring. Wires crossing the left spring need enough slack to clear its rising tip. Pull gently to check the stop. To remove the keeper, lift its rounded tab, slide it back, then move it sideways clear of the wires.

The example starts at nine top pads and the original two underside BAT pads. It includes a 1 mm wire whose centre drops to 1.5 mm above the PCB during insertion. The actual lead count, solder height and bends have not been measured. The purchased carbon tube is 8 mm across and 500 mm long. The separate cable clip provides twelve positions.

## USB and keeper clearances

- The mouth is 13.6 mm wide, with 0.7 mm lower corner radii and a 0.4 mm local recess. The previous opening was 15.2 mm wide. A wall fitted to the 8.94 × 3.21 mm metal rim alone would leave just 0.326 mm between the forward PCB clearance and the deepest plug face. The new surround allows the full reference moulding to seat.
- The original Seeed STEP includes 24 separate USB bodies, including the metal mounting feet. They cleared the holder end at 21 loading poses and 18 board positions. The 12.6 × 6.7 mm plug reference retained at least 0.126 mm clearance, including the rear stop. The PCB kept its 0.174 mm clearance to the front wall. The owned cable still needs a physical seating check. [Seeed mechanical references](https://wiki.seeedstudio.com/XIAO_BLE/#resources) · [Full connector check](exports/usb-clearances.json)
- The routed example cleared the fixed cradle and moving keeper through 30 board poses, eight extremes of board play, sideways keeper introduction, and 212 distinct slide and spring poses. Minimum keeper clearances were 0.145 mm to the upper loom and 0.218 mm to the battery leads. The example leads also cleared one another, the raised board components and the rod. The separate guide actors follow the same checked branches. [Harness check](exports/harness-clearances.json)

## What is on the plate

| Functional part | Quantity | Use |
| --- | ---: | --- |
| R83 XIAO rod holder and keeper | 1 each | Fit as a pair around the wired XIAO |
| Cable clip | 1 | Unchanged slotted twelve-position clip |
| R82 OP1 retainer | 1 | Replace the sliding retainer on the assembled keys |
| R82 hinge-pin clip | 2 | Fit one in the existing pin groove and keep one spare |

The separate Smooth timelapse tower is disposable. Reuse the installed key holder, paddle, DFRobot post bar and board clips, and hinge pin. The six functional owners are separately selectable. [Inventory and hashes](exports/review.json)

## Checked print

Both the original and once-reopened native slices completed without slicer warnings. The A1 mini profile uses a 0.4 mm nozzle, 0.20 mm layers, PETG at 245 °C and a 60 °C textured PEI plate. The primary estimate is **58 min 19 s, 6.73 g, 142 layers**. The print-only file contains the checked primary instructions. The reopened instructions have their own hash and review.

- All deposited footprints, including brim and tower, fit within the 180 × 180 mm bed. The four conservative bed-edge margins are 2.49, 2.45, 23.94 and 22.28 mm. The smallest gap between the first two layers of adjacent footprints is 4.86 mm. The holder has 780 mm² of connected bed contact, the keeper 711 mm² including its brim, and the tower 3,540 mm². Both native slices had zero unsupported starting islands. [Bed edges](exports/bed-edges.json) · [Footprints](exports/bases.json)
- The 0.55 mm side strips of the USB surround survive across three actual layers. The least coverage of either individual strip is 95.5%. The new roof bridges up to 13.39 mm with support at both ends. The keeper bridges up to 12.60 mm. Its two landings each have at least 9.47 of 9.50 mm² of deposited material across the joint. The measured right-side connection carries at least 4.74 mm² in the tested cross-sections. [Deposited sections and bridge roads](exports/wired-routes.json) · [Independent reopened check](exports/reopened-wired-routes.json)
- The first two bridge layers on each changed part have a local 16 mm/s speed cap. Both native instruction sets bring the holder roof across at 16 mm/s with 100% part cooling. The keeper overhangs run at 16 mm/s with 100% cooling and its centre infill at 16 mm/s with 60% cooling. The filament’s early fan-off setting changed from three layers to two so the holder roof can cool on layer three. The first two bed-contact layers retain their original cooling. Actual PETG sag, handling strength and adhesion still need the trial.
- The upper-wire and spring-slot checks found removable first-layer brim. The slit strip belongs to the continuous outside brim, with 0.150 mm measured to permanent roads in the slit. After brim removal the spring slit and the wired routes are clear. The holder’s sacrificial ties cross its outline on the first two layers only. The R82 slider keeps its single 0.34 mm² release tie, and its two pin clips retain the checked throat and mating dimensions. [Brim release](exports/brim-release.json) · [Retainer and clip paths](exports/click-routes.json)

After printing, inspect the underside of the USB roof and the keeper strap for droop. With the electronics unpowered, check that the actual USB cable seats fully and that the keeper latches and releases with the fitted leads clear. Printed fit, latch force and support release force remain unmeasured.

## Rebuild and review

Use the existing Magic Wand CAD environment, the serial geometry-budget runner and verified scratch storage. Bambu Studio 02.09.01.70 produced the native archives. The USB reference check additionally uses Gmsh 4.15.2 and the [vendor STEP archive](https://files.seeedstudio.com/wiki/XIAO-BLE/seeed-studio-xiao-nrf52840-3d-model.zip). The script verifies the STEP hash before matching all 24 bodies. Keep the source STEP and temporary native jobs in scratch.

1. Run `design83.py` for the two printable meshes and author measurements. Run `guide83.py --draft` for the current R82 assembly with only the XIAO guide, wire examples and related captions changed. The whole-wand view composes the same actors on the complete rod. Importing the entire older XIAO-era guide would discard the current pin hinge and OP1 retainer.
2. Run `harness83.py exports/harness-clearances.json` and `usb83.py SOURCE_STEP exports/usb-clearances.json --scratch SCRATCH/step`. Use the normal repository CAD module search paths for the revision's named predecessors.
3. Run `plate83.py PRIMARY`, `slice83.py PRIMARY` and, in a separate clean directory, `slice83.py REOPENED --reopen-from PRIMARY`. The scripts use the vendor's isolated headless slicer. Each folder retains its native instructions and input receipt.
4. For **both** folders run `native83.py FOLDER`, `working83.py FOLDER`, `brim83.py FOLDER`, then `process83.py FOLDER/OP1-hinge.gcode.3mf > FOLDER/donor-process.json`. Inspect the actual fit, support and bridge records. Run `release83.py PRIMARY REOPENED` for the checked package and `guide83.py --current` to register the bound guide. The release checks producer hashes, owner-specific settings, both actual cuts, the matching instructions and the two full-plate native reports.

Claude Fable 5.2 authored the two changed printable parts. GPT-6.2 Astra measured the CAD, prepared the combined plate and checked the deposited roads.
