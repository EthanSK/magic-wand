# R81 breakaway base for the fixed key holder

The fixed hinge on the completed R80 key holder tore during removal from its disposable base. Three of its six tabs each had about 6.1 mm² of plastic across the release section. The fracture's exact starting point is unknown. The hair-thin strands seen on the print were stringing. The six much thicker connectors were modeled into the base. The print file contains no slicer-generated support.

R81 divides the broad base into five pieces that can be freed one at a time. Four pieces have one tab each. The piece beside the right key rim has two. The permanent carrier, its bearing reinforcement and all seven loose fittings use their original meshes and print positions. The moving touch paddle is the compatible existing part. [Installed assembly guide](../carbon-rod-holders/assembly/?version=r80&component=keys&view=pin_hinge)

## Removing the base

1. Let the plate cool. Gently flex the removable build sheet under the broad pieces to free the print. Support the thick key-holder body as it lifts.
2. With the print off the sheet, follow the numbers on the map. Fold each base piece back, away from the holder. The raised rib gives a grip. Keep pressure off both hinge bearings.
3. If a tab bends and remains attached, support the body and snip the tab through its opening. The fifth piece has two tabs. Trim the small remnants after removal.

![Six release tabs and five individually removable pieces](exports/removing-the-base.png)

## Trial plate

The eight printed objects are the fixed key carrier, the two-post DFRobot bar, the OP1 retainer, both flat board clips, one hinge pin, its retaining clip and a spare clip. The separate smooth-timelapse tower is disposable.

[A1 mini PETG print file](exports/R81-Breakaway-Base-A1-mini-PETG-print-only.3mf) · [Plate preview](exports/tray.png)

Both native slices give the following cross-sectional areas, measured in the deposited plastic 0.24 mm outside the holder at each tab.

| Tab location | R80 | R81 |
| --- | ---: | ---: |
| Left and right shoulders, each | 1.56 mm² | 1.15 mm² |
| Left end | 1.52 mm² | 1.61 mm² |
| Left rail | 6.08 mm² | 1.61 mm² |
| Right rim, inner | 6.07 mm² | 1.61 mm² |
| Right rim, outer | 6.07 mm² | 1.85 mm² |
| **All six tabs** | **22.86 mm²** | **8.97 mm²** |

The three largest tabs lose about 70–73% of their section. The already-small left-end tab now has a base piece of its own. The carrier and its helper pieces keep about 95% of R80's first-layer footprint. Both slices leave the hinge bay free of attachments. Actual removal force, including the force needed to lift the holder off the build sheet, remains unmeasured.

Each shoulder tab starts on layer three. A two-layer extension of its base piece supports the first strand from below. The layer-one and layer-two extensions stay at least 0.90 mm clear of the holder in the slice and leave the cut plane open. The longest stretches of new strand between anchors measure 1.49 mm on the left and 1.48 mm on the right. The two shoulder pieces have 0.11 mm nominal clearance from the holder at the end of the 90° fold. If one resists, use its snip opening. [Layer-three extrusion checks](exports/new-spans.json)

Each slice passed 70 assembly-path checks across 839 positions. The bearing and its reinforcing web were checked on 41 printed layers per side. The pin and both pin clips match R80 on every layer of the 0.1 mm comparison grid.

Bambu Studio Preview opened a print-only copy of the same machine instructions. It showed all eight kit positions and a separate timelapse tower with no warning. The checked file estimates 2 h 32 min 27 s and 20.29 g of Generic PETG for 276 layers on the A1 mini with a 0.4 mm nozzle and textured PEI plate.

[Editable base geometry](design81.py) · [Native slice and complete-plate checks](plate81.py) · [Measured tab sections, attachment and removal routes](exports/release-contacts.json) · [Deposited hinge and fitting sections](exports/hinge-deposition.json) · [Primary and reopened results](exports/review.json)

## Reproducing the check

Use the existing R80 CAD and Bambu Studio native-slice environment. The R81 audit uses SciPy to identify connected pieces in each layer, measure their gaps and find the earlier extrusion beneath a new shoulder strand. This revision was checked with SciPy 1.18.1. From the geometry environment, run `python3 -m pip install 'scipy==1.18.1'` if it is missing.

`plate81.py layout <primary>` builds the native project. Slice that layout with the existing isolated A1 mini workflow, then run `plate81.py audit <primary>` under the geometry supervisor. Reopen the resulting sliced 3MF as the input to the second native slice, repeat the audit in a separate folder, and run `plate81.py package <primary> <reopened>`. Both audit receipts and native projects are checked during packaging.

Physical bed adhesion, tab release and hinge survival will be established by removing an actual R81 print. The affected requirements are `r80-hinge-release-result`, `base-release`, `base-removal`, `proportionate-bases`, `adhesion`, `hinge-stability` and `complete-key-kit`.
