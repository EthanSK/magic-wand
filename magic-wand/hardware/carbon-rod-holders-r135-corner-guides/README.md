# R135 · Touch board corner guides

[Fit the DFRobot board](../carbon-rod-holders/assembly/?version=r135&component=keys) ·
[Press and release](../carbon-rod-holders/assembly/?version=r135&component=press)

The moving paddle has a curved stop at each upper corner of the board
and a short guide on each side. Each stands 0.8 mm above the seat.
The gaps between them let the fixed battery rails pass when the hinge
opens. Both clips slide on as before. The upper black press area, long
hinge, switch guides and oval contact keep their previous dimensions.

## Fit and limits

The [slide check](exports/play.json) compares rigid parts with no friction.
The board can slide about 0.13 mm each way on the two fixed posts in
both versions. Their bar can also move 0.09 mm inside the paddle.
If both move together, the guides limit straight sideways travel to
0.14 mm each way, down from 0.22 mm. Rotation on fixed posts is unchanged.

The [reference board](exports/sensor-down.stl) has the original holes
and envelope. The 2 mm corner radius is an estimate from a front photo.
The [motion check](exports/fit.json) also tests radii from 1.75 to 2.5 mm.
A squarer board or print variation could use up the small clearance.
Test the fit by hand before relying on it.

1. Remove the cooled brim and peel off the marked pad from the flat
   board seat. Support the rails close to the pad. Clear both post holes
   and inspect the four little stops before fitting anything.
2. Reuse the [R134](../carbon-rod-holders-r134-low-rails/) frame, post
   bar, clips, hinge and lift stop. Lower the board straight down with
   its two upper corners inside the guides. It should sit flat without
   force before the clips go on.
3. Check for side play and free return after pressing both the gold
   pad and the black area. Check the lead and pack clear the paddle.
   Remove the pack and lift stop before swinging the hinge open.

## Development plate

The [A1 mini PETG file](exports/plate/R135-Corner-Guides-A1-mini-PETG-print-only.3mf)
prints the paddle only, with removable support and a timelapse tower.
The model credit goes on the pad so the board sits on a clean surface.
Use the [unmarked paddle](exports/Touch_Paddle-assembly.stl) for clean
geometry. The pad and development plate are excluded from manufacturing.

[Source](design135.py) · [Assembly](exports/assembly-guide.json) ·
[Editable plate](exports/plate/layout.3mf) · [Placement](exports/plate/layout.frame.json) ·
[Slice checks](exports/plate/checks.json) · [Print file hashes](exports/plate/print-only.json)

Use the [CAD environment](../carbon-rod-holders-r124-lower-grip/#rebuild-and-check)
and the project geometry budget. Include the earlier holder modules on
the Python path and use an empty work directory outside the checkout.
The last command updates the current assembly only for this release.

```sh
python3 design135.py
python3 fit135.py
python3 play135.py
python3 plate135.py "$WORK"
python3 audit135.py "$WORK"
python3 design135.py --register
```
