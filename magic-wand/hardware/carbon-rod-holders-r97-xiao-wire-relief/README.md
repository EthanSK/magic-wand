# XIAO Sense holder with a wider right wire exit

The rebuilt ground splice and its wires were tight at the right-hand exit of the R84 holder. The revised opening widens from **4.72 mm to 8.20 mm** where the latch foot and the right support once narrowed it. The right support retains a 1.40 mm outer web, matching the left. The board seats, USB socket surround, rod grip and down-pressure from the [R83 sliding keeper](../carbon-rod-holders-r83-wired-xiao/README.md) stay as in [R84](../carbon-rod-holders-r84-raised-xiao/README.md).

With USB and the battery disconnected, feed the wires through before lowering the board. Check that the repaired D7 and D8 wires and the ground splice have slack before sliding the keeper home. The board should sit flat without pushing against any wire or solder joint. The clearance checks use example wire shapes. The ground-joint width and the fitted result remain to be checked on the assembled wand.

## Build and print

- [Editable holder](design97.py) and [assembly mesh](exports/XIAO_Rod_Holder-assembly.stl). Run `design97.py` in the existing CAD environment to export the two meshes and check the right relief against R84.
- [XIAO assembly viewer](../carbon-rod-holders/assembly/?version=r97&component=xiao). Run `guide97.py` after exporting the replacement holder to regenerate the viewer from the R84 assembly motion.
- [A1 mini PETG plate](exports/plate/R97-XIAO-Holder-Three-Keepers-A1-mini-PETG-print-only.3mf). The plate contains one revised holder, three unchanged sliding keepers and the removable timelapse tower.
- [Editable plate](exports/plate/layout.3mf), [section comparison](exports/plate/right-window.svg) and [slice checks](exports/plate/review.json). `plate97.py` reuses the established R84 orientation and support feet and checks the freshly sliced toolpaths.
