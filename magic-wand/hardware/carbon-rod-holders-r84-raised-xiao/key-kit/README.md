# R84 nine-piece key-holder trial

[Print file](exports/R84-Nine-Key-Holder-Parts-No-XIAO-A1-mini-PETG-print-only.3mf) · [Editable plate](exports/layout.3mf) · [Assembly guide](../exports/assembly-guide.json) · [Checked files and hashes](exports/review.json)

The plate prints nine pieces for the hinged key holder. It uses **23.78 g of PETG** and takes an estimated **2 h 51 min 22 s**, including the separate Smooth timelapse tower. The machine profile is an A1 mini with a 0.4 mm nozzle, textured PEI, 245 °C nozzle and 60 °C bed.

| Count | Printed piece | Assembly |
| ---: | --- | --- |
| 1 | Fixed key carrier | Support the carrier as you cut the six tabs and remove its five base pieces. [Removal diagram](../../carbon-rod-holders-r81-breakaway-base/exports/removing-the-base.png) |
| 1 | Moving touch paddle | Support the body when freeing the base. |
| 1 | DFRobot two-post bar | Both board-retaining posts are on this piece. |
| 2 | Left and right DFRobot board clips | One clip per post. |
| 1 | Standard hinge pin | Slide through the aligned hinge holes. |
| 2 | Hinge-pin retaining clips | Seat one in the pin groove and keep one spare. |
| 1 | OP1 slide-in retainer | Support its front bridge while peeling its pad away. |

![Nine key-holder pieces and separate timelapse tower in the native slice](exports/tray.png)

## Changes since the failed complete-kit trial

The [previous twelve-piece trial](../complete-kit/README.md) stopped on layer 9 after red plastic collected on the regular hinge-pin clip’s pad. The sliced clip had continuous bed contact and was complete by layer 6. The later nozzle paths on layers 7–9 cleared the clip. The cause of the loose plastic remains unconfirmed.

- This plate omits the XIAO holder, its sliding keeper and the cable clip. It keeps the nine key-holder shapes, their positions and their breakaway supports. The estimate drops by 25 min 56 s and 4.01 g. The slicer’s whole-minute progress markers put the first layer at about 24 minutes, down from 29.
- On each pin clip, the first layer still prints at 20–30 mm/s. The remaining five layers have a maximum commanded speed of **35 mm/s**, including the short gap-fill and top-surface roads. The old slice requested up to 245.33 mm/s on short gap fill and 106.08 mm/s on the top. These are requested machine speeds. The actual head speed on a short road depends on acceleration. Studio kept the original acceleration commands. [Measured speeds and clip support](exports/six-layer-clip.json)
- Both clips have a continuous **17.78 mm²** first-layer body footprint and a single **0.55 mm²** connection to the disposable pad. Over 93% of the second-layer body sits on the first. Both clip openings stayed clear. The larger first-layer path differences were confined to the pads, at least 3.02 mm outside each functional clip’s bounds. [Pad comparison](exports/clip-floor.json) · [Clip and carrier sections](exports/key-support.json)

## Checks on the print file

Bambu Studio 2.9.2.62 sliced the plate, then reopened the native archive and sliced it again. Both runs produced all nine components, 276 layers and no slicer warning. The print file contains the primary slice’s untouched instructions.

- Both slices passed 79 passage and motion checks for the keys, hinge, carbon rod, battery, touch board and retainer. Every component had first- and second-layer attachment. The carrier’s six tabs kept their checked combined cross-section of 8.97 mm². [Passages and motion](exports/key-fit.json) · [Layer support](exports/layers.json)
- The closest first-layer bases are 4.86 mm apart. The normal component toolpaths have a minimum projected gap of 4.799 mm. Every deposited road, including its width and sampling allowance, stays at least 2.419 mm inside the bed. [Base measurements](exports/bases.json) · [Machine and spacing](exports/separation-and-machine.json)
- The seven pieces without speed changes match the earlier sampled paths within 0.060 mm. For the two clips, the maximum difference within 0.7 mm of each body’s bounds is 0.022 mm on the first layer. The next five layers match on the comparison grid. [All nine path comparisons](exports/key-deposition.json) · [Reopened checks](exports/reopened-key-fit.json)

Physical adhesion, clean clip release and mating fit still depend on the print. The clip speed change is a trial.

## Rebuild

Use the project CAD environment and serial geometry runner. Give the primary and reopened slices separate scratch directories. The print meshes come from the [complete layout’s checked donors](../complete-kit/README.md).

1. Run `keyplate84.py PRIMARY` to compose the nine owners.
2. Run `../../carbon-rod-holders-r83-wired-xiao/slice83.py PRIMARY`, then the same script with `REOPENED --reopen-from PRIMARY`.
3. Run `keycheck84.py` with each of `structure`, `routes`, `compare` and `floor`, followed each time by `PRIMARY REOPENED`.
4. Run `keycheck84.py wrap PRIMARY` and `releasekey84.py PRIMARY REOPENED` to bind the final print file to its guide, inventory, both native slices and source hashes.
