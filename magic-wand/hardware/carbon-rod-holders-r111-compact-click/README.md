# R111 · Compact key holder and touchpad

Open the main [Wand Assembly](../carbon-rod-holders/assembly/?version=r111&component=keys).
Use the full key sequence for installation and the axle view for removal.
The [trial plate](exports/plate/print-only.json) includes the complete set of loose
key fittings and both XIAO lock pegs. It reuses the R107 wire keeper.
The checks below cover the models and deposited paths. Physical fit is unverified.

## Keys and the touch board

* Fit the new carrier and touch paddle together. The hinge and its clip move
  5 mm towards the keys. The holder is about 60.90 mm long along the rod.
  The upper keycaps must clear the sliding lift stop, which sets a lower limit
  on how far the hinge can move without changing that mechanism.
  The same hinge pin, centre clip, lift stop and two flat touch-board clips
  still fit in the model. Fresh copies and a spare centre clip are on the plate.
* Seat the OP1 board first. Insert the two headed OP1 posts from above with
  their flats facing the plug, then fit the switch. Each head spans more than
  the 4.76 mm model hole. The lead channel and a small local snap into the
  carrier remain. Release the posts from below before lifting the board.
* Use the new two-post bar with the new paddle. Pass the solid posts up through
  the bare paddle together. Hold the bar in its seat, lower the touch board
  onto the posts and slide both flat clips onto the necks. The bar can fall out
  until both clips are on. Keep the leads slack.
* The rounded lower lip is part of the paddle. Leave it attached. The foot
  grows from 0.8 to 1.1 mm with reinforced ends. The switch roof stays thin.
  The battery moves 1.8 mm towards the click end. The short outer rail exposes
  more of one corner. Front clearance is only about 0.05 mm on the model.
  Check the wrapped cell and leads slide in freely without pressure or rubbing.
* Install the sliding lift stop only after the paddle is lowered. Withdraw it
  before opening the hinge. Both top and bottom presses must click and release
  freely with the stop fitted. Compare both corners, central and low presses
  with and without the stop. Stop at any catch or a post that requires bending.

### Evidence and limits

The old spring tips crossed into the printed passage on insertion. The new
2.85 × 3.24 mm openings guide 15.50 mm spaced solid posts. The sliced path
leaves at least 0.22 mm at the upper portion in the centred check. The
smallest gap at the seat is about 0.11 mm. See [moving paths](exports/moving-slice.json) for both sides.
The nominal 3 mm holes in the purchased board have **not** been measured.
The printed corner envelope is about 2.80 mm, leaving about 0.10 mm per side
there. A damaged entrance, bead spread or strands can consume that allowance.
This does not predict insertion force, clip fatigue or layer strength.

[Design checks](exports/design111.json) and [independent motion checks](exports/fit.json)
separate button travel from surrounding plastic. The switch surround relief
grows from 0.62 to 2.25 mm. The actuator stays over the button for a model
stroke of 0.809 mm. The 525 sampled positions include lateral and lengthwise
offsets and small rotations. Both OP1 heads stay over 1.5 mm from the paddle.
A separate [twist check](exports/yaw.json) rotates the paddle both ways at
rest, midway and at full click. In all six cases the carrier limits rotation
before the switch case. The switch tip still passes close to the button rim. The smallest combined
lean clearance at the carrier in the design check is only 0.005 mm.
Contact with that stop is possible on a print. Test the return rather than
inferring it from animation. Wire loads, friction, backlash and spring force
are outside these rigid tests. The lift stop allows roughly 2.5 to 4.2 degrees
of opening depending on where the bar sits in its slots.

The [carrier paths](exports/carrier-slice.json) check the removable base,
all eight plastic socket collars and the rod opening. Remove the sacrificial
first-layer rim across the rod opening. The [moving paths](exports/moving-slice.json)
use a 0.4 mm nozzle and 0.2 mm layers. Print the two-post bar on its back
to run filament along the posts. Its temporary tie is at the base of the U.
Neither slice is a job to send to a printer.

Requirements covered by the keys include `r110-blocked-click`, `compact-pivot-return`,
`touch-off-axis-return`, `r110-post-push-through`, `op1-positive-head`,
`r110-lip-removal`, `touch-lip-root`, `battery-short-outer-guide`,
`r110-two-post-breaks` and `touch-post-easy-entry`.

## XIAO keeper

Open the [XIAO sequence](../carbon-rod-holders/assembly/?version=r111&component=xiao).
Keep the logo and nine upper wires facing away from the rod and the battery
pair underneath. Leave a relaxed loop under the R107 strap. Slide the strap
fully towards USB. Push one small, tapered peg down into the new slot behind
each side tab. Leave the heads proud for removal. Stop when the taper seats.
Pull both pegs up before sliding the strap back. The R102 holder alone has
nowhere to seat these pegs.

The geometry stops the strap sliding back out when a plug is inserted.
The pegs themselves rely on a taper fit. The [motion checks](exports/lock-fit.json)
cover sliding, withdrawal, board installation, the unchanged USB end and the
illustrative wire and battery routes. Keep the plug straight and check that
the actual splice fits freely and the pegs stay seated over repeated cycles.
Stop if the board shifts, a wire is pulled or the battery is under pressure.

The upright slot wall prints in 0.20 mm steps. The plate allows 0.08 mm
on each leaning face of the flat-printed stem for the opposing layer edges.
The head and the 2.4 mm width stay unchanged. Use the prepared plate,
not an assembly mesh. The [slice checks](exports/plate/checks.json) measure
both pegs in both slots along the full insertion path. They cannot establish
holding force, wear or the actual soldered wire route.

This covers `sense-usb-keeper-release` and `sense-usb-cross-lock`.

## Reproducing the trial

Use the [R105 environment](../carbon-rod-holders-r105-touch-clearance/README.md)
with the subsequent revision directories through R111 on the Python path,
newest first. Run each geometry job serially under the project guard in its
own scratch directory. Use one fresh, absolute working directory for JOB.

1. Run `design111.py`, `sense111.py` and `guide111.py` for the fitted geometry.
   Run `interfaces111.py`, `yaw111.py` and `lockcheck111.py` for independent
   motion checks. Run `plate111.py` separately for `carrier`, `moving`, `holder`
   and `peg`. Use `guide111.py --register` when adding the revision.
2. Run `kit111.py JOB` to build the [editable plate](exports/plate/layout.3mf),
   slice and reopen it. Run `fixture111.py JOB` to check the [four breakaway
   ties and foot removal](exports/plate/fixture.json), then `audit111.py JOB`
   to check both slices and package the original paths. Run `bridges111.py JOB`
   to review the [rod landing and socket bridge](exports/plate/bridges.json).
3. Run `verify111.py --release` to match the assembly, fitting inventory,
   executable paths and reports. Inspect the loaded preview before use.

The upright carrier has two low ties and two side ties. Cut these four ties
before pulling away the temporary foot. Clear the split rod support and peel
the first-layer rim off the bore. Leave the rounded touch lip and hinge intact.
The small parts have separate pads. Free each at its pad joint without bending
the posts or pulling the jaws apart.
