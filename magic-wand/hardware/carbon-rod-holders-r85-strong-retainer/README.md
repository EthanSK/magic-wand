# R85 matched OP1 retainer and key carrier

[Print file](exports/R85-Matched-Key-Carrier-Retainer-and-Paddle-A1-mini-PETG-print-only.3mf) · [Editable A1 mini plate](exports/layout.3mf) · [Hinge and retainer assembly](../carbon-rod-holders/assembly/?version=r85&component=keys&view=pin_hinge) · [File checks](exports/review.json)

Use the new sliding OP1 retainer **with its matching fixed key holder**. This plate also replaces the malformed moving cradle for the DFRobot board. Its shape is the R77 paddle on the R78 removable base. Reuse the R80 two-post bar, the two R59 board clips, the hinge pin and its retaining clip.

## What changed

The old sliding retainer had two places where a thick section met a flat arm almost end to end. The old print paths carried only 0.72 mm² of plastic continuously across each join. The precise place where the physical part first failed is unknown.

Claude Fable 5.2 authored the geometry. The reinforced hoods extend over the two arms. Shorter rail noses on the matching key carrier make room for the new overlap. The spring that holds the slide in the left rail can still flex independently. Use this retainer and carrier as a pair. The new slider meets the rail fronts on the older carrier. [Measured changes and compatible parts](exports/retainer85.json)

| Continuous section through the join | Earlier print file | R85 print file |
| --- | ---: | ---: |
| Left / right cross-sectional area | 0.719 / 0.718 mm² | 2.321 / 2.396 mm² |
| Layers carrying plastic through the join | 6 | 12 |
| Left / right vertical section modulus | 0.127 / 0.126 mm³ | 0.852 / 0.857 mm³ |

The section modulus describes how the printed shape resists bending. The area at the new joins is 94–98% of the 2.458 mm² rigid strip beside the latch. The taller joins have more material away from the centre of a vertical bend. Breaking force still requires a physical test. [Deposited sections](exports/retainer-sections.json)

## Assembly and removal

1. Let the plate cool. Support the thick key-holder body while removing its five base pieces. Cut any of the six release tabs that resist peeling. [Carrier removal diagram](../carbon-rod-holders-r81-breakaway-base/exports/removing-the-base.png)
2. Support the paddle body as you release its base. Hold the sliding retainer by its front bridge and peel its pad off at the single front tab. Keep the load off the arms and hinge bearings.
3. Thread the white plug through from below, fit the OP1 board and rest the assembled paddle on the switch. Slide the retainer level along both rails until the latch seats. Check that it captures the board and the paddle can click and return from the centre and both ends.

R85 keeps the R82 clearance below the paddle feet that improved the click, and the shorter lip still catches a foot if the paddle lifts. The model places the switch stop at 1.308°. In the same lift checks the new lip caught the paddle at 0.749–1.197°, compared with 0.699–1.131° for R82. The real switch feel, return, hand strength and ease of removal still need a physical check. [Click and insertion paths](exports/mechanism-fit.json) · [Travel between both stops](exports/seated-fit.json)

## Replacement cradle

The completed nine-piece R84 print showed rough strands near the front-left cradle, and the printed cradle was reported unusable. Its incoming shape and the post bar match the preceding compatible kit. The initiating cause of the damaged strands is unknown.

For this trial the paddle's requested outer wall, inner wall, top, gap-fill and solid-fill speeds are capped at 35 mm/s. The old gap fill requested 250 mm/s and its top surface 106 mm/s. Bridge and overhang moves remain at 16 mm/s. Actual head speed depends on the length of each move and its acceleration. [Print process and speeds](exports/print-process.json)

## Plate checks

Bambu Studio 2.9.2.62 sliced the editable project and reopened the resulting archive for a fresh slice. Both runs produced 276 layers with no slicer warnings. The A1 mini plate uses textured PEI, a 0.4 mm nozzle, 245 °C nozzle and 60 °C bed, plus its separate smooth-timelapse tower. The primary estimate is **2 h 48 min 3 s and 22.82 g PETG**.

The matching carrier gives each side of the retainer another 1.95 mm of entry space. Its two guide rails still capture 5.05 mm and 13.75 mm of the arms at the nominal latch centre. The latch stays at its original position. Each front corner of the rail has a short lead-in. Where this ends, the rounded slit that allows the left latch to flex remains open across all six printed layers, 0.34–0.36 mm wide at the rounded root and about 0.60 mm farther along. [Spring and arm sections](exports/retainer-sections.json)

The represented printed surfaces at both rail fronts are at least 0.214 mm apart with the latch centred along the rails. The smallest conservative gap is 0.128 mm when the slide is pushed the full 0.12 mm beyond that position and displaced sideways at the same time. The underlying CAD gap at that extreme is 0.188 mm. A fit test will show the effect of the printer, material and surface finish. [Both printed rail fronts](exports/rail-noses.json)

Each native slice was checked against 75 groups of assembly movements, including the hinge bores, carbon-rod passage, keystrokes, battery, slider and wired paddle. At the end of the rail lead-in, all 78 sampled slide/side-offset combinations cleared the spring anchor. The installed white connector clears the slider by 1.61 mm through insertion and removal.

Seven positions between the inward and outward stops were checked through 819 populated press poses. Across those poses the least clearance was 0.100 mm. A 0.35 mm board lift engaged the retainer at every position. The single front breakaway tab on the retainer measures 0.34 mm². The carrier's six separate breakaway tabs measure 1.15–1.85 mm². [Mechanism paths and connector entry](exports/mechanism-fit.json) · [Six carrier tabs, speeds and PETG settings](exports/print-process.json)

![Three parts and timelapse tower in the Bambu Studio preview](exports/tray.png)
