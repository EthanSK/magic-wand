# R91 key holder adhesion retry

[Reviewed A1 mini PETG print file](exports/R91-Adhesion-Retry-Complete-Key-Holder-and-OP1-Fit-Tests-A1-mini-PETG-print-only.3mf) · [Nine-part plate and native slice checks](exports/plate-review.json)

On the first R91 print, a raised strand was first visible in the paddle-shaped opening on layer two at 21:26 GMT. By 21:36 on layer three the nozzle was dragging a growing tangle across the comparator and small pads. The camera then showed a flat piece travelling with the nozzle. Ethan confirmed the holder had come away from the plate. The camera angle leaves the identity of the loose piece and the point of first detachment uncertain.

The successful R85 print used the same paddle footprint. Both slices put **3,882 mm²** of connected paddle material against the bed and carry **3,875 mm²** of the second layer on that base. The first R91 carrier had **2,072 mm²** of connected contact, within 1 mm² of R85. Both print files ran paddle walls at 35 mm/s on layers two and three and reached 134.6 mm/s on some carrier fill lines there. [R85 base measurements](../../carbon-rod-holders-r85-strong-retainer/exports/bases.json) · [First R91 base measurements](../exports/bases.json)

The retry slows the lines laid down while those bases are forming. The native slice and its reopened copy both emit **15 mm/s** walls and **20 mm/s** bottom fill on layer one of all nine objects. On layers two and three the carrier and paddle peak at **25 mm/s**. Layer four returns to the original speeds and the remaining layers use the released R91 settings. [Primary slice speeds](exports/primary-early-feeds.json) · [Reopened slice speeds](exports/reopened-early-feeds.json)

The retry finished at layer 276 with both heaters off. The late camera view showed all nine print positions still on the plate, with some fine strands visible. The plate and nozzle were cleared and the firmware changed between attempts, so the result does not isolate the effect of speed. The OP1 board still needs to seat on both locating bumps in a physical test.

The nine meshes and their positions are identical, including the breakaway ties, both locating bumps and the **5-, 6- and 7-notch** fit tests. The heater commands match the original, including its 245 °C nozzle and 60 °C textured plate. The slicer estimates **3 h 11 min 55 s** and **24.61 g**. The first three layers account for about 55 minutes. [Original R91 parts and assembly guide](../README.md) · [Editable retry plate](exports/layout.3mf) · [Settings and geometry hashes](exports/retry-settings.json)

The measured first-layer footprints in the retry are 2,072.13 mm² for the carrier and 3,882.00 mm² for the paddle. The smallest gap between bases is still 4.86 mm. [Sliced base measurements](exports/bases.json)

The slicer rearranged some paddle fill lines. Comparing the full width of each line shows the paddle’s first-layer walls match and its fill covers the original area to within 0.065 mm in both directions. On layers two and 24 that difference is below 0.008 mm. [Deposited paddle comparison](exports/primary-paddle-occupied.json)

Run `python3 plate_retry.py` in this directory to regenerate the plate from the released R91 layout. The generator checks each part against its recorded hash.
