# XIAO Sense holder with more room for the ground splice

The fitted XIAO has its Seeed Studio label facing away from the carbon rod. In that orientation, look down at the board with the USB port pointing away. The revised wire exit is at the near left, opposite the one widened in [R97](../carbon-rod-holders-r97-xiao-wire-relief/README.md). The [board pinout](https://files.seeedstudio.com/Bazaar/product_pdf/101991465.pdf#page=7) locates the ground pad. The spliced wire bundle can route to a different side.

The lower pinch widens from **4.65 mm to 8.69 mm**. The final slice clears a representative 10 × 4 mm splice by 0.34 mm. The sloped arm is backed from below so its first paths have material to print on, with the added backing outside the splice passage.

Reuse the [R83 sliding keeper](../carbon-rod-holders-r83-wired-xiao/README.md). With USB and the battery disconnected, guide the wires in before seating the board. The keeper should press the board down without squeezing the ground splice or pulling on D7 and D8. The splice dimensions and exact path on the assembled wand still need a physical fit check.

## Model and print

- [Editable CAD](design98.py) and [holder mesh](exports/XIAO_Rod_Holder-assembly.stl). Run `design98.py` in the project CAD environment to generate the meshes.
- [XIAO assembly viewer](../carbon-rod-holders/assembly/?version=r98&component=xiao). Run `guide98.py` after exporting the holder to regenerate the viewer.
- [A1 mini PETG plate](exports/plate/R98-XIAO-Ground-Relief-Holder-A1-mini-PETG-print-only.3mf) with one holder, peel-off feet and a separate timelapse tower. The slice estimates 51 minutes and 5.84 g of PETG.
- [Editable plate](exports/plate/layout.3mf), [exit section](exports/plate/left-exit.svg) and [slice checks](exports/plate/review.json). Run `plate98.py` to regenerate and check the plate with the same A1 mini profile.
