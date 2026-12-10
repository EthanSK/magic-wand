# XIAO Sense holder with the enlarged right wire exit

Look down at the Seeed Studio label with the USB socket pointing away. The larger opening for the shared ground splice is at the near right. [R98](../carbon-rod-holders-r98-xiao-ground-relief/README.md) enlarged the near-left opening. R99 restores that left side to the earlier geometry and adds room on the side the user identified on the printed holder. [Seeed Studio front pinout](https://files.seeedstudio.com/wiki/XIAO-BLE/XIAO_nRF52840_Sense_front_pinout.png)

At the lower pinch the right opening is 8.52 mm wide and the left is 4.65 mm. At mid-height they are 11.75 mm and 10.15 mm. The right arm and a short support web below the latch change. The keeper still engages at the original position.

Reuse the [R83 sliding keeper](../carbon-rod-holders-r83-wired-xiao/README.md). Guide the unpowered board's wires into the holder before seating it. The ground splice and repaired D7 and D8 leads need slack throughout seating and keeper insertion. One modeled 8.5 × 4.0 mm splice route clears the holder by 0.25 mm at its tightest point. The size, routing and fit of the real bundle still need a physical check.

## Model and print

- [Editable CAD](design99.py) and [holder mesh](exports/XIAO_Rod_Holder-assembly.stl).
- [XIAO assembly preview](../carbon-rod-holders/assembly/?version=r99&component=xiao). Run `guide99.py` after exporting the replacement holder.
- [Right exit cross-section](exports/plate/right-exit.svg) and [measured CAD clearances](exports/plate/right-exit.json).
- [Editable plate](exports/plate/layout.3mf), [A1 mini PETG print file](exports/plate/R99-XIAO-Right-Ground-Holder-A1-mini-PETG-print-only.3mf) and [slice review](exports/plate/review.json). The plate contains one holder and a disposable timelapse tower.

## Smaller rim for the timelapse tower

The flat rim still took too much force to remove after the previous reduction. The updated plate uses an 8 mm brim setting for the 28.4 mm camera tower in place of 12 mm. The one-layer rim now contacts 1,305 mm² of the bed, down from 1,949 mm². Both slices kept the measured joint at the foot and all 14 checked interfaces above it supported. The primary slice reproduced the original holder's deposited paths. Removal force and adhesion are still unverified on a physical print with this setting.

Use the [compact-tower plate](exports/plate/compact-tower/layout.3mf) as a reference when preparing new plates with comparable tower height. Check taller towers separately. `plate99.py` now generates the compact setting by default. Pass `--original-tower` to reproduce the previous configuration. [A1 mini print file](exports/plate/compact-tower/R99-XIAO-Compact-Tower-A1-mini-PETG-print-only.3mf) · [Measured slice comparison](exports/plate/compact-tower/trial.json)
