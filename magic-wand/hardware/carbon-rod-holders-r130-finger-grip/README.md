# R130 finger grip

[Turn the grip](../carbon-rod-holders/assembly/?version=r130&component=grip)
or see it [on the Wand](../carbon-rod-holders/assembly/?version=r130&component=whole).
This option keeps the [high DFRobot hinge](../carbon-rod-holders-r129-long-hinge/)
and leaves the palm side free of finger rests. The [plain net sleeve](../carbon-rod-holders-r128-net-grip/) is still available.

## Fit and release

The taller end of the net points towards the keys. Slide it over the free
end of the 8 mm rod with the wires outside. Leave a small gap below the
guard. Turn the sleeve by its body to put both rounded rests on the finger
side. Stop if the sleeve binds.

Rest the little finger between the two projections. The ring and middle
fingers share the space above the angled one. To release, uncurl the
upper fingers, then the little finger. Both spaces open to the side.
Try pushing sideways at the tips as well as sliding the grip along
the rod. The longer reach gives more leverage to turn the sleeve.
Comfort, resistance to turning, wear and strength still need a hand trial.

## Plate and checks

The [plate](exports/plate/layout.3mf) contains one grip and one
[flat touch-board cap](../carbon-rod-holders-r125-board-clips/).
The cap is upside down inside a small frame, away from the grip.
The X-shaped tower is for the timelapse. Let the plate cool before
removing the pieces. Support the sleeve at the bottom when lifting it.
Trim the thin ring off the foot, separate the cap from its frame at
the small ties and clear any strings before fitting.

- [Fit](exports/fit.json) compares the grip and full assembly with R129.
  The [sleeve](grip130.py) retains two rows of rounded contact points.
- [Hand clearance](hand130.py) uses a round 24 mm gauge in the lower space
  and two 22 mm wide, 16 mm deep ovals above. The ring finger can enter
  above the sloping rest and settle down. The larger gauge is based on
  the index joint width in [FAA Appendix B, Table 2, item 13](https://hf.tc.faa.gov/hfds/download-hfds/hfds_pdfs/App_B_Tech_Ops_Anthropometrics.pdf#page=9).
  These are shape checks. They cannot predict how a particular hand will fit.
- [Slice checks](exports/plate/checks.json) cover the actual bead widths,
  contact rows, open diamonds, joins, cap channel and hand space in
  both native passes. [Weight estimates](exports/mass.json) compare the
  two bare grips without disposable brims, the cap or the tower.

## Rebuild

Use the [R124 setup](../carbon-rod-holders-r124-lower-grip/#rebuild-and-check)
with R130 first and all intervening revisions on the module path.
Run one script at a time under the project geometry budget.
Use a new absolute scratch directory outside the checkout for JOB.

1. Run `design130.py` and check the [assembly guide](exports/assembly-guide.json).
2. Run `plate130.py JOB`, `audit130.py JOB` and `mass130.py`.
3. Review both native previews, gauges, sections, side profiles,
   cap paths and net maps. Run `audit130.py JOB --package` and check
   the [print archive receipt](exports/plate/print-only.json).
4. When setting the current revision, run `design130.py --register`.
   Check placement and rotation in both views.

None of these scripts operates the printer.
