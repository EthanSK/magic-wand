# R148 · Removable finger guards

[See the underside and release](../carbon-rod-holders/assembly/?version=r148&component=keys&view=finger_rest)
or [follow the socket assembly](../carbon-rod-holders/assembly/?version=r148&component=keys&view=key).

The two rounded finger guards now come off independently. This leaves room to
press the black sockets straight into the two-key frame. Each guard has one
upper catch and two short feet. The feet sit in closed pockets below the
switches. The shoulders take finger pressure. The catch resists pullout.
The wider outer pocket accommodates differences in the distance between feet.

## Fitting the first sample

1. Remove the brim from both guards, including the thin first layer inside
   the split tab. Check the spring moves easily, the through-hole is clear
   and the lower pockets are clean. Check the rounded surfaces for rough
   support marks or loose strands. Discard a cracked or split part.
2. With power disconnected, seat the wired black sockets first. Fit the
   switches and tuck the leads into the wire clips. Leave some slack.
3. From underneath, line up the long split tab first, with the hook facing
   away from the rod. Guide both feet into their pockets and push straight
   in until the hook clears the top. Avoid bending the guard to fit.
4. Check both feet sit flat, no wire is pinched and the catch has sprung
   outward. Test a gentle pull at each lower corner, both keys through
   their full travel and the DFRobot press and return, including near the
   edges. Stop if a foot lifts out, the spring whitens or a key rubs.
5. To remove a guard, ease the pressure on the catch, press its outer tab
   towards the rod from the key side and pull the guard straight out below.

## What the checks establish

- The [fit report](exports/fit.json) covers both straight socket approaches,
  66 guard positions, the moving controls with the guards in place, wires,
  battery and hinge. The original small push fit on the socket collars
  remains. The added solid PETG estimate is about 1.03 g for the pair
  including the changes to the frame.
- The [native and reopened slices](exports/plate/checks.json) measure
  the spring and latch, blind pocket floors, plug positions and the
  openings on actual deposited paths. The spring bends in the print plane.
  The old return supports have been removed and the shoulder supports end
  before the two catch openings.
- The nominal 0.43 mm catch overlaps the rim with about 0.17 mm axial play.
  The 0.65 mm release motion leaves limited margin if pushed fully sideways.
  The peel calculation assumes rigid parts rotating in one plane. No
  measurement yet establishes spring force, guard comfort, repeated release,
  ease of assembly or resistance to a sideways pull.
- The [19-part development plate](exports/plate/layout.3mf) and
  [part list](exports/plate/kit.json) cover the two-key kit, both guards,
  the [R147 XIAO kit](../carbon-rod-holders-r147-sense-beam/) including two
  spare pegs, and the cable clip. The marked carrier pad identifies this
  matched set. Keep the tiny beams and bearing faces free of lettering.
- [Guard requirements](../../../.agents/skills/model-user-requirements/catalog/carbon-rod/key-holder/guard.json)
  record the change in attachment under `guard-two-key-detachable`.

## Rebuild and check

Use the [CAD environment](../carbon-rod-holders-r124-lower-grip/#rebuild-and-check)
and [print kit tooling](../carbon-rod-holders/print-kits/) with the earlier
revision modules through R147 available. Use the geometry budget for the
Python jobs. Set WORK to an empty scratch directory. Run from here.

```sh
python3 design148.py
node verify148.mjs
python3 fit148.py
python3 plate148.py "$WORK"
python3 audit148.py "$WORK"
python3 ../../../.agents/skills/magic-wand-print-design/scripts/key_kit.py check \
    exports/plate/*-print-only.3mf --guide exports/assembly-guide.json \
    --scope wand --receipt exports/plate/kit.json
```
