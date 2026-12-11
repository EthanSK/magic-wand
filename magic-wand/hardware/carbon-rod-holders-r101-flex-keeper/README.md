# R101 XIAO keeper: sprung ears and an earlier, deeper catch

A keeper-only candidate. It replaces the R83 `XIAO_Near_Keeper` on the unchanged R99 holder.
The A1 mini PETG slice and an independently reopened slice produced identical toolpaths.
R101 has not been physically printed or fitted. This revision carries no print-start authorization.

Ethan: "It would be nice if the thing that clips into the [XIAO] holder had a bit more, like,
I don't know, bendy, outwards friction on the clips, because right now it falls out, I think."
Then: "It doesn't even clip onto the holder thing like it's meant to because it bends up" and
"It needs a bit of redesign, I dunno."

What bends on his printed keeper, and where his wires touch it, is not known. The changes
answer three weaknesses that the two models themselves show (measured by GPT-6.2 Astra).

## What changed from R83 in CAD

| | R83 | R101 |
|---|---|---|
| Ears in the grooves | rigid, 0.20 mm clear of the walls, no grip | outer 0.9 mm of each ear is a sprung rail; its crown is bent in 0.10 mm by the groove wall |
| Tooth drops behind the stop | in the last 0.19 mm of travel | in the last 0.44 mm |
| Keeper sitting 0.20 mm high in its grooves (all they allow) | 0.06 mm of catch left | 0.11 mm on the first face, and a second face (the land) with the stop's full 0.28 mm |
| Latched keeper can come back before the stop | 0.19 mm | 0.44 mm (the rails are designed to add friction) |

1. **Sprung rails.** A 0.6 mm slit along each ear frees its outer edge as a rail, rooted
   behind the holder and free at the front. A low rounded crown presses on the groove wall
   from 3.4 mm before home. It is friction, not a lock, and it pushes sideways only.
2. **Tooth rear face 0.25 mm further forward.** Any part of the tooth still on the crest
   holds the whole tongue up, so the old rear face was also what demanded the last 0.19 mm.
   That is why the old 0.19 mm play could not be kept together with an earlier drop.
3. **A land on the tooth's tip side, one print layer deeper.** The bent tongue is 0.2 mm
   higher there than at the tooth's root side, so the land needs no more bend to pass the crest.
   It holds a keeper that sits high. It does not help if only the tongue is pushed up.

The tooth's underside is drawn at Z 9.75 (R83: 9.80): 11 layers of 0.2 mm from the bed
face, and the land 12. Both the R83 reference job and the R101 job deposit eleven layers at the primary tooth.

Not changed: paws, tongue, nail tab, the open 13 mm over the wires, the open right band, the
strap between the sides (its two hidden ends are 1.6 mm shorter), ear thickness, install
height. Material is added only in two places: the crowns inside the grooves and the land
under the tongue.

## Native slice and fit limits

The [independent slice report](exports/native-slice101.json) compares the actual paths in the
R83 cap job, the R99 holder job and the R101 keeper job. The R99 stop lands at Y −0.60 mm
on the 0.20 mm layer grid. That gives the tooth about **0.40 mm** to drop before home,
up from **0.15 mm** on R83. The secondary catch meets the stop after about 0.90 mm of
withdrawal if the keeper sits high and the central tongue can settle. A wire pushing up
on the tongue can lift both catches clear.

The side rails print about 0.90 mm wide through eight layers. The toolpaths leave a
0.60 mm slit and give approximately 0.11 mm of outward interference per side.
The deeper catch is one 0.20 mm layer, with about 0.42 mm² of contact to the layer
underneath. No unsupported starts appeared. The five rear-strap bridge roads have
an anchor at each end, as on R83.

For a future fit trial, clear the outer brim from both spring tips. Keep the wires away
from the centre tab, guide both ears into their grooves and check that a gentle pull
catches. For removal, ease the pull, keep the ears level and lift the rounded tab.
The modelled full lift clears the primary stop by about 0.09 mm at normal height.
Holding the keeper at the very bottom of the grooves consumes that allowance.
Actual friction, holding force, bend under wire load and durability still need a physical test.

The [print-only file](exports/plate/R101-XIAO-Spring-Keeper-A1-mini-PETG-print-only.3mf)
contains one keeper. Its G-code matches the independently checked native slice byte for byte.
The 16-layer job estimates 14 minutes 41 seconds and 1.13 g including the Smooth timelapse tower.

## Files

- `design101.py` builds the keeper and writes `exports/XIAO_Near_Keeper-assembly.stl`,
  `exports/XIAO_Near_Keeper-SOURCE-REQUIRES-PREPARATION.stl` (print pose, top face on the
  bed as R25 and R83) and `exports/manifest101.json` (hashes, print-to-assembly transform).
- `check101.py` writes `exports/keeper101.json`: the slide in, catch, release and slide out
  against the R99 holder, measured alongside R83. This author receipt describes the pre-slice CAD check.
- `plate101.py layout exports/plate` rebuilds the [editable layout](exports/plate/layout.3mf)
  from the R97 keeper settings and the R101 print mesh. The regenerated thumbnails show R101.
  After slicing with the repository’s `slice45.py`, `plate101.py package NATIVE.3mf exports/plate`
  accepts only the G-code hash from the independent report. The [package receipt](exports/plate/print-only.json)
  records the native, G-code and print-only file hashes.
- `guide101.py` builds the [assembly guide](exports/assembly-guide.json) from the checked R101
  keeper, the unchanged R99 holder and the R100 key assembly. It shows the spring sides and
  central tongue moving independently through insertion and deliberate release.
- The assembly file is in the R17 to R83 frame, like the R83 keeper file. Installed on an
  R84 or later holder it sits 3.30 mm higher in Z.

## Not known, and what to look at

- Printed PETG stiffness, rail preload after it has sat bent, friction, wear, latch force.
  The forces and strains in the report are arithmetic with an assumed 2000 MPa.
- If the printed parts are 0.10 mm looser than drawn, the rails do not touch: no worse
  than R83, no better.
- The two keeper jobs have matching 2.20 mm primary tooth paths; Ethan’s physical keeper and
  the actual extruded parts have not been measured.
- On the fitted part: which piece rises (tongue, strap or an ear out of its groove), and
  is a wire under the tongue or under a paw.

Geometry and CAD checks by Claude Fable 5.2. The subsequent slice and viewer checks are recorded separately.
