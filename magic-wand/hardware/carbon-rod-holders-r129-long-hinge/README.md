# R129 · Two keys and high hinge

[Press the assembled board](../carbon-rod-holders/assembly/?version=r129&component=press) ·
[Fit the parts](../carbon-rod-holders/assembly/?version=r129&component=keys) ·
[See the complete rod](../carbon-rod-holders/assembly/?version=r129&component=whole)

The horizontal battery sits at the top of the holder, behind the rod.
The section of black board above the gold pad stays exposed for holding
a mechanical click while scrolling. The two low keys, curved finger rests,
OP1 switch and [net grip](../carbon-rod-holders-r128-net-grip/) stay in place.
The [short board pivot](../carbon-rod-holders-r127-direct-dfrobot/) and
[diagonal Grove trial](../carbon-rod-holders-r126-two-keys/) remain available.

## Long hinge

Check the [two-key requirements](../../../.agents/skills/model-user-requirements/catalog/carbon-rod/key-holder/two-key.json)
before making changes. The locked decision is **two-key-long-hinge**.
The [hinge check](hinge129.py) measures the fitted assembly against
[R125](../carbon-rod-holders-r125-board-clips/). R122 through R125 have the
same 60.90 mm length along the rod and 41.72 mm from the OP1 button to
the hinge axis. The earlier paddle, matching bar, flat caps, pin, keeper
and removable lift stop are reused. This leaves the board thickness and
battery position independent of the length check.

The [motion check](exports/fit.json) compares all 61 frames with the long
hinge and checks a 9 mm circular contact on the black surface between the
caps. In the table, positive distance means the press turns the switch
end down. A negative distance turns it the other way.

| Press position along the rod, mm | R127 short pivot, mm | R129 long hinge, mm |
| --- | ---: | ---: |
| OP1 button | 19.97 | 41.72 |
| Near the centre of the gold pad | 16.15 | 37.90 |
| Black area, 15 mm up from the origin | 1.15 | 22.90 |
| Black area, 20 mm up | −3.85 | 17.90 |
| Black area, 24 mm up | −7.85 | 13.90 |

At 15 mm up the board the ideal thumb force is 1.82 times the switch
force, compared with 17.37 on the short pivot. At 20 mm it is 2.33 times
the switch force. These are static ratios. Friction, actual thumb contact,
switch force, touch detection and comfort need physical checks.

## Fit and service

- **two-key-lower-row, two-key-reach.** The original lower-key centres
  stay 21 mm either side of the centreline. Check both rolled thumb presses
  while holding the centre. The printed socket ribs and finger supports
  retain the earlier approach from underneath.
- **two-key-battery.** The disconnected 27 × 11.8 × 3.9 mm pouch slides in
  from the right. Its lower edge is 1.25 mm beyond the upper board edge
  along the rod. The pocket clears the nominal pack by at least 0.25 mm
  through insertion. The stop pushes in from underneath beside the leads.
  For removal, disconnect, pull the stop out by its head and slide the
  pack back out to the right. Check real lead slack and pouch clearance.
- **op1-pigtail-strain, wire-external.** Feed the OP1 plug up from below.
  Let its tail turn out through the side gap before the pack. The older
  straight route intersected the new pocket during insertion. The fit check
  follows the plug and the changing lead shape. The actual bundle size,
  slack and bend radius still need checking.
- **hinge-board-seat, touch-clip-capture.** Dry fit without the battery.
  Keep the R123 bar spacing. With nominal 3 mm holes, a rigid 15.5 mm
  pitch clears the posts. At 15.0 mm the projected radius needed is
  1.60 mm. The actual hole pitch is unmeasured. Stop if the board needs
  force or bows. Follow the [flat cap fitting sequence](../carbon-rod-holders-r125-board-clips/#fit-and-removal).
  Check release at both sides and the upper black area, then separately
  check whether touch stays off during a held click. No adhesive is required.
- **two-key-keep-strength.** Two 2.5 mm side webs carry the stationary
  sleeve, clear of the rod and both moving stops. The printed sleeve
  throat and the long paddle rails were checked layer by layer. Physical
  strength, print removal, grip, switch travel and release remain unverified.

## Carried mass

The [matched slices](exports/mass.json) compare the parts that change.
The carrier goes from 11.38 g to 11.53 g including the new battery stop.
The remaining click hardware matches by file digest. The extra 0.14 g
comes off any savings from removing keys. Count the separate
[grip saving](../carbon-rod-holders-r128-net-grip/exports/mass.json) only
when comparing against a build with the earlier split grip. The print
tower, brims, support, frames and spare clip stay off the wand.

## Plate and checks

The [editable plate](exports/plate/layout.3mf) and
[offline print package](exports/plate/R129-Long-Hinge-Two-Keys-A1-mini-PETG-print-only.3mf)
contain the twelve objects for **complete-key-kit**, including one hinge
pin, a centre clip and spare, the lift stop, both OP1 posts, the touch
paddle, its bar and two flat caps, the carrier and the battery stop.
Reuse the grip, XIAO holder and cable clip. Neither a print nor a physical
fit is recorded by these files.

Remove the broad outer brim from the hinge and sleeve end. Support each
finger rest while removing its open props from outside. Keep the socket
openings, rod bore and stop slot clear. Peel the paddle rim from its broad
side. Cut the frame ties away from the cap teeth, bar and pin. Keep one
pin clip as a spare. Discard the tower, frames, supports and brims.

Use the [guarded CAD workflow](../../../.agents/skills/printability-audit/references/geometry-budget.md)
and the R126–R128 CAD dependencies. Run each Python entry point through
the guard. Use a fresh scratch root for the slicer.

1. Run `design129.py`, `guide129.py`, then `fit129.py`. Check
   `hinge129.py exports/assembly-guide.json` against the proposed guide.
2. Run `plate129.py JOB`, then `audit129.py JOB` on its two native slices.
   Inspect the [checks](exports/plate/checks.json), cap and guide sections,
   the motion and the tower footprint. Run `mass129.py MASS_JOB` separately.
3. For this release only, `guide129.py --register` checks the hinge and
   updates the assembly catalog. Run `hinge129.py` with no argument
   to check the default. Inspect the assembled click and whole rod.
