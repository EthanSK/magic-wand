# R102 · rod grips

The fitted XIAO holder rotated on the carbon rod. The key holder stayed in place.
Both felt slightly loose, so the key holder gets the smaller of the two adjustments.

| Part | Relaxed inside diameter before | R102 | Inward step per side |
| --- | ---: | ---: | ---: |
| XIAO holder, both split rings | 7.90 mm | 7.82 mm | 0.04 mm |
| Key carrier, front split ring | 7.80 mm | 7.76 mm | 0.02 mm |

These are design sizes for the nominal 8 mm rod. The rings flex as the rod slides
through them. Their entry rims, the key carrier's rear ring and the sleeve are
unchanged. The shallow adjustment tapers out through the existing lead-ins.

## What to reuse

- Keep the XIAO board, USB opening, wire routing and matching keeper. The
  [R101 keeper](../carbon-rod-holders-r101-flex-keeper/) is still a separate trial.
  It clips the board into the holder. The two split rings grip the rod.
- Keep the [R100 touch assembly](../carbon-rod-holders-r100-raised-touch-hinge/),
  hinge pin, clips, OP1 plugs and slide-in paddle stop. The stop limits lift on
  release. With the paddle down, slide it through both guides from the right.
  Pull it back out to open the paddle. See **Slide in the paddle stop** in the guide.
- Changing the rod fit requires the corresponding holder body only. Each plate
  contains one body with its own removable print aids. The two plates are independent.

## Checks and limits

[Design checks](exports/check102.json) compare the source meshes and all four
exports, including the moving catch. The design reports describe the CAD stage
only. The separate [XIAO](exports/print-xiao/qualification.json) and
[key carrier](exports/print-keys/qualification.json) reports cover slicing.
Each compares the original native toolpaths with a new slice and an independent
slice from the reopened file. The sampled inner radius uses the inside edge of
the printed line, including the width the slicer assigned to it. It estimates the
shape the slicer requested. It cannot establish the dimensions of cooled plastic.

One triangle on the key entry has a height under 0.00015 mm. Its individual
normal still turns about 77° against a 5.57° slope limit. The checks record this
exception explicitly. They require the triangle to face outward against its three
neighbours, keep its area within 1%, deviate by less than 0.001 mm from the
surrounding planes, and meet the original slope limit over the surface patch.
That patch turned 2.22°. The original inverted triangle fails this check.
The same checks cover the native layout and both slicer saves.

Remove the disposable bases and all brim before checking fit. On the key plate
the first layer of brim crosses the extended rod axis at the foot. Keep the split
rings and the battery rails intact. Check the clean opening before inserting the
rod end first. Stop if it binds. A physical trial still needs to establish how
easily each holder slides on, whether it stays put during use and whether it
continues to grip after repeated removal.

## Reproduction

Run the scripts below from this directory in the project's geometry environment,
one at a time. Use an empty build directory and the normal scratch wrapper.
Use the same Bambu Studio build and profiles as the predecessor plates.

```sh
python3 design102.py
python3 check102.py
python3 guide102.py
python3 plate102.py xiao "$BUILD/xiao"
python3 plate102.py keys "$BUILD/keys"
python3 audit102.py "$BUILD/xiao" "$BUILD/keys"
python3 surface102.py "$BUILD/keys"
# Check the published file hashes and reused animation against the prior revision.
python3 verify102.py
```

The plate builder reads the compact R99 XIAO layout and reconstructs the
stabilized R100 key layout from its original preparation scripts. It checks
the old geometry hashes before transferring changed vertices to the machine
coordinate system. Keep the checked supports and seam settings. The assembly
STLs omit the print aids. The print-only archives contain the primary G-code
whose hash is recorded in each report. Check the machine, plate and material
again before an actual print.
