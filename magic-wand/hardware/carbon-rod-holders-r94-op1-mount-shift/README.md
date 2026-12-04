# R94 OP1 mount shift

Both locating holes, all three switch passages and the mating board seat move **0.20 mm** toward the rounded end of the OP1 board. The two locating centres are still **18.15 mm** apart. The white plug entrance has a local relief so the wall beside it can grow without trapping the plug. [Assembly guide](../carbon-rod-holders/assembly/?version=r94&component=keys&view=op1_clips)

Six sections of the recessed journal ledge below the upper opening measure **0.56 mm**, up from **0.46 mm** on R93. The visible surface rim still opens into the plug cutout. The revised assembly has **0.145 mm** nominal clearance at the closest sampled section of the plug's descent. Both native slices produced more continuous material through the strip. They preserve both snap springs and passed eleven insertion and clearance checks. The same paddle passed 105 press poses and 81 opening angles. Physical fit and printed strength remain untested. [Measurements and checks](exports/op1-fit-review.json)

The replacement plate contains the carrier and the disposable camera tower. Reuse the R93 knobs, paddle, hinge and other fittings. Both slices preserved all six breakaway ties from the previous plate. The profile is A1 mini PETG with 0.20 mm layers. [Print file](exports/carrier-plate/R94-Key-Carrier-OP1-Mount-Shift-A1-mini-PETG-print-only.3mf) · [Editable plate](exports/carrier-plate/layout.3mf) · [First-layer view](exports/carrier-plate/first-layer.png)

`design94.py` reuses the R93 mechanical source and exports the moved carrier and catch animation mesh. `guide94.py` derives the guide and uses unchanged assemblies from R93. `plate94.py` builds the replacement plate in the verified carrier orientation and qualifies the original and reopened slices.
