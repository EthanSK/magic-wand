# R146 · Two keys with push-in wire clips

[Fit the wires in Wand Assembly](../carbon-rod-holders/assembly/?version=r146&component=keys&view=wire_clips) ·
[Try the keyboard positions](../carbon-rod-holders/assembly/?version=r146&component=keyboard) ·
[Failed trial layout](exports/wide-base/layout.3mf) ·
[Failed wide-base trial archive](exports/wide-base/R146-Key-Wires-and-Keyboard-Wide-Base-A1-mini-PETG-print-only.3mf)

The [two-key holder](exports/key-carrier.stl) has two open hooks on each
side, underneath at the hinge end. Each pair carries a key's signal and
ground. The openings face opposite ways, so a straight tug meets a lip.
You can still fit a wired socket without threading a connector through a hole.
The four hooks add about 0.21 g at a solid PETG density of 1.27 g/cm³.

## Fit the leads

1. With the power off and battery out, remove the supports from the
   underside. Pull them away from the deck. Check the four openings in
   good light. Stop if a lip is obstructed, split or rough.
2. Fit the sockets and the [braced paddle and hinge](../carbon-rod-holders-r141-braced-hinge/).
   Support the soldered end of each pair and feed slack from the hinge end.
   Keep the bare joints, splices and any thicker wrapping out of the hooks.
3. Make a shallow S in the two loose insulated wires. The opening near
   the key faces the rod. The other faces outwards. Slip each wire through
   both openings, then straighten the pair side by side under the lips.
   To release, feed slack back in and reverse the same motion.
4. Leave slack at both ends and check for rubbing, pinching or movement
   at the joints. Test both keys and the full paddle stroke, including the
   upper black area and off-centre clicks. The paddle must return freely.
   Check again after fitting the rod and sliding in the battery last.

The viewer uses blue for signal and dark grey for ground. It illustrates
routing only. Check the actual connections separately. The nominal jacket is
[0.8 mm on this silicone lead](https://www.adafruit.com/product/3164).
Try a loose length of the actual wire first. The jacket should slip in by
hand and come out without a nick. Keep the two leads loose enough to move
without pulling on a pad.

## Combined plate history

The [part list](exports/wide-base/kit.json) combines the complete key kit
with exactly one [R145 mount and ball sleeve](../carbon-rod-holders-r145-easy-swing/).
It reuses the existing electronics and XIAO holder. Both OP1 posts, both
touch-board clips, the post bar, long pin and a spare pin clip are included.
The X-shaped tower, support, pads and single-layer outer brim come off.
The carrier and paddle tags are on the removable pads. The keyboard
pieces keep their own R145 and R143 development marks.

- After cooling, hold the ball itself and peel the thin outer rim away
  from its flat. Avoid twisting the sleeve or cutting into the round
  bearing surface. Check for any raised edge before testing the socket.
- Peel the thin brim off both feet of the tall mount after cooling. Hold
  the foot itself steady. Keep the spring arms and the hook clear while
  removing the brim. Check all edges before trying the clip.
- Try the empty clip on a spare edge and the ball sleeve on a bare tube
  first. Stop if either needs forcing. Follow the [R145 fit tests](../carbon-rod-holders-r145-easy-swing/#what-to-try-first).
- In keyboard mode the ball separates the two-key holder from the XIAO.
  The keys park on the left and swing towards you. The XIAO swings away.
  Leave the hand grip and end plug off. The leads need about 155 mm more
  reach than the handheld arrangement plus slack for the swing. Keep them
  clear of the jaws and tube rest. Check full travel before connecting power.

## Keyboard mount on its own

The [keyboard plate](exports/braced-keyboard/layout.3mf) uses only the
[R145 clip and ball sleeve](../carbon-rod-holders/assembly/?version=r145&component=keyboard).
The ball sits on a 44 × 46 mm disposable foot with four small braces.
These support the sleeve at the corners above the round bearing.
The installed parts have the same shape as before.
The foot has about 2,000 mm² of first-layer contact, compared with
682 mm² on the failed wider rim. A large footprint alone cannot guarantee adhesion.

Once cool, support the sleeve while snipping the four thin ties where
they join the sleeve. Peel the foot away from the flat on the ball.
Remove the brim from the tall clip. Check for rough spots and try the
fit with a bare tube and an empty keyboard edge before routing wires.

[Print-only file](exports/braced-keyboard/R145-Keyboard-Braced-A1-mini-PETG-print-only.3mf)
· [Two parts](exports/braced-keyboard/kit.json)
· [Checks](exports/braced-keyboard/checks.json)

To rebuild in the same CAD environment, use a fresh scratch directory
for `WORK`. Run `python3 braced146.py "$WORK"` followed by
`python3 check_braced146.py "$WORK"`. Both scripts work offline.

## Ball sleeve and bed contact

Both combined plates failed at the ball sleeve. Keep these files for
comparison only. The recording of the second run shows the ball rocking
with its enlarged rim, settling briefly, then tipping over as one piece.
The key holder and fixed keyboard mount stayed attached. The print head
obscures the first contact. Retest the sleeve on its own with a different
support or orientation before combining it with a key kit.

In the first trial (`exports/plate`), the ball tipped under the head and
moved onto the carrier pad. Check the bed contact of the mount and
the ball sleeve separately.

The revised plate shifts only the ball by 4.5 mm. The single-layer rim
grows its bed contact from about 97 to 682 mm² with over 7 mm free to the
sheet edge and the carrier. The checks compare deposited line widths
all around the flat and verify the next two layers join it.

Through the narrowing section the slicer fills the inside one direction
per layer, alternating diagonals. This removes a centre crossing in the
original grid. The outside stays unchanged. The core uses 35% fill at
up to 25 mm/s from 8.4 to 18.6 mm above the bed. Check actual path
directions and speeds after reopening. The overlap of successive layers
through the shoulder and neck must remain at least as large as the old
minimum. These are print checks. The cause of the initial release and
the strength of the physical joint remain unconfirmed.

## Evidence and limits

The [fit report](exports/fit.json) checks the actual viewer paths. It covers
121 distinct wire positions at a 0.90 mm test diameter and checks the
key, paddle, battery, press and keyboard sequences. A straight displacement
test shows geometric obstruction. It cannot predict the force to release a
flexible wire or prove that the insulation will survive repeated use.

Both [Studio passes](exports/wide-base/checks.json) check all 12 objects, the
removable material, deposited lip and stem widths, clearances around the
wire path and hinge, and the mount's openings. The mount prints on its
side to retain the tested spring orientation. The brim joins the two bed
contacts on the first layer. The tipping comparison assumes a rigid foot
and uniform density. Adhesion, brim removal, friction, spring life and
the fit of the actual wiring still need a physical trial.

## Rebuild and check

Use the [CAD environment](../carbon-rod-holders-r124-lower-grip/#rebuild-and-check)
with the [keyboard dependencies](../carbon-rod-holders-r143-keyboard-mount/#rebuild)
and the [project geometry checks](../../../.agents/skills/printability-audit/SKILL.md).
Start with the checked R141 and R145 exports and a fresh scratch directory
for `WORK`. Run the following stages serially from this folder. Run the
last stage only to make this revision current.

```sh
python3 clips146.py
python3 guide146.py
python3 fit146.py
python3 plate146.py "$WORK"
python3 audit146.py "$WORK"
python3 audit146.py "$WORK" --package
python3 ../../../.agents/skills/magic-wand-print-design/scripts/key_kit.py check exports/wide-base/*-print-only.3mf --scope keys+keyboard --guide exports/assembly-guide.json --receipt exports/wide-base/kit.json
python3 guide146.py --register
```

The [print receipt](exports/wide-base/print-only.json) links the checked files
to the exact exported print program. Re-run the plate checks for different
settings, placements or optional parts.
