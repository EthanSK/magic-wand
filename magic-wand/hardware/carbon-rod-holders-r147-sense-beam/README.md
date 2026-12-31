# R147 · XIAO lower edge support

[Watch the USB-first fit](../carbon-rod-holders/assembly/?version=r147&component=xiao)
or inspect the [seated lock](../carbon-rod-holders/assembly/?version=r147&component=xiao&view=xiao_latch).

The holder now supports the straight lower edge of the XIAO board when
plugging in USB. A wall across this whole edge would intercept both battery
leads as the board drops into place. The holder carries the centre and
right section. A short lip on the slide closes the opening on the left.
The two faces have a 0.40 mm joint and a nominal 0.155 mm gap to the
board before contact. The slide still needs **both** locking pegs.
The USB end and side guides keep their existing fit.

## Fit and inspect

1. With the power disconnected, remove the feet and the slide's marked
   pull tab. Support the short lip while peeling the tab away. Keep the
   flat edge and both lips intact. Separate the plugs at their narrow necks.
2. Start the USB end first. Guide the battery pair through the side opening
   below the board, then lower the board. Keep the nine top wires over the beam.
3. Tilt the clip slightly to slip its short lip under the loose leads.
   Level it, check the leads run under the strap, then slide towards USB.
   Fit both pegs. To release, pull both pegs and reverse the motion.
4. Check for free wires, a fully seated board and no load on solder.
   With the power disconnected, try the plug gently in both directions.
   Check where the board meets the support and that neither corner rocks.
   Stop if anything binds. Printed fit, peel force and durability need a trial.

## Files and checks

- [Editable layout](exports/plate/layout.3mf) and [six-part PETG plate](exports/plate/R147-XIAO-Lower-Edge-A1-mini-PETG-print-only.3mf)
  for an A1 mini with a 0.4 mm nozzle and textured PEI.
  The [kit](exports/plate/kit.json) includes two spare pegs.
- [Fitting checks](exports/fit.json) cover the wire paths, loading, slide,
  release, peg travel and offsets. The added solid volume is about 30 mm³.
  A geometric contact width does not establish actual load sharing.
- [Native and reopened slice checks](exports/plate/checks.json) cover the
  central web, bridge landings, printed stop faces, the release layer under
  the short lip and all four plug tabs. The model and the printed layers
  differ slightly. The fixed face slices at 1.20 mm along the holder,
  the slide at about 1.265 mm.
- [XIAO requirements](../../../.agents/skills/model-user-requirements/catalog/carbon-rod/sense.json)
  include `sense-keeper-edge-stop` and `sense-edge-corner-load`.

## Rebuild

Use the [CAD environment](../carbon-rod-holders-r124-lower-grip/#rebuild-and-check),
the [plug kit tools](../carbon-rod-holders/print-kits/), the revision modules
through R146, the geometry budget and a fresh scratch directory for `WORK`.
Run from this directory. Register the assembly only when intentionally
advancing the current revision.

```sh
python3 design147.py
node verify147.mjs
python3 fit147.py
python3 plate147.py "$WORK"
python3 audit147.py "$WORK"
python3 ../../../.agents/skills/magic-wand-print-design/scripts/key_kit.py check \
    exports/plate/*-print-only.3mf --guide exports/assembly-guide.json \
    --scope xiao --receipt exports/plate/kit.json
```
