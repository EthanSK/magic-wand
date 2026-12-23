# R122 · XIAO edge stop

[See the slide in Wand Assembly](../carbon-rod-holders/assembly/?version=r122&component=xiao)

Replace just the sliding keeper. Reuse the [R117 holder and both locking
pegs](../carbon-rod-holders-r117-braced-carrier/). The [R107 keeper](../carbon-rod-holders-r107-wire-keeper/)
could press on the solder above the board. The two new arms reach 0.8 mm
lower and end beside the bare board edge. The short shelves above the board
limit lift. The pegs keep the slide from backing out when USB is plugged in.

## Fitting

Let the plate cool and flex it away from the part. Support the slide across
its width while separating its thin brim. The X-shaped tower is disposable.

1. With power disconnected, seat the board logo up. Leave the battery pair
   underneath. Route the nine upper leads loosely under the strap. Keep the
   ground splice outside the slide path.
2. Line up both grooves and slide towards USB. Both feet should face the
   bare end of the board. Stop if the slide binds, a lead moves at a pad, or
   an arm touches a solder joint.
3. Fit both existing pegs. Check that the board stays seated and the plug
   path is clear. Remove both pegs before sliding the keeper back out.

## Checks and limits

In the [fitted model](exports/fit.json), the two feet meet the board after
0.21 mm of motion. The fixed holder meets it at 0.22 mm. Printing tolerances
can change which face takes the load first. The important point is that
both stops bear below the solder. The modelled solder gap was at least
1.1975 mm along the nominal slide and 1.0475 mm across the sampled seat
offsets. A separate [check](verify122.py) combined opposing extremes,
including more motion than the fixed seat normally allows. The minimum
across those 48 additional positions was 0.9275 mm.
The feet cleared the example wire fan by 0.21 mm or more. Clearance to the
fixed seat falls to about 0.01 mm at an extreme offset. The original broad
strap still bears on slack insulation. Hand-soldered joints, wire shapes,
friction and the actual fit need checking on the assembled wand.

The [print-only plate](exports/plate/R122-XIAO-Edge-Stop-A1-mini-PETG-print-only.3mf)
contains one keeper. Both [slices](exports/plate/checks.json) include the
contact faces on twelve successive layers. The A1 mini profile uses a
0.4 mm nozzle, 0.2 mm layers, textured PEI and gold PETG. The timelapse
tower ends at layer 13 with the part.

## Rebuilding

Use the project's CAD environment and geometry budget. Run
`plate122.py <work-directory>` to generate the keeper from [design122.py](design122.py),
derive the R121 assembly and slice the layout twice. Run `fit122.py` and
`audit122.py <work-directory>` to check motion and the deposited paths
and package the reviewed G-code. Only when promoting this revision, run
`fit122.py --register` to select it as the current assembly. Run
`verify122.py` to check the released files and short-tower tests offline.

Requirements include `sense-keeper-edge-stop`, `sense-stop-solder-report`,
`sense-usb-cross-lock`, `sense-keeper-wire-loop` and
`sense-solder-joints-clear-of-clip`.
