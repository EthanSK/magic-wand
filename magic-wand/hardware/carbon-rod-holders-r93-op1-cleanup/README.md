# R93 matching OP1 locating posts

Both slot-through knobs use the working short R92 profile, **4.70 mm in diameter and 3.00 mm above the board seat**. Their recessed seam, snap button and shoulder mate with the existing R92 carrier. [Assembly guide](../carbon-rod-holders/assembly/?version=r93&component=keys&view=op1_clips)

With the board out, aim the flat side of each knob towards the white connector. Press each knob in until its shoulder seats and the spring catches underneath. Thread the white plug up from below and connect it with the board above the holder. Lower the board evenly onto both posts, fit the switch and close the hinged paddle. Open the paddle, remove the switch and free the lead to lift the board again. The locating posts stay in the carrier.

## Cleanup around the board

The new paddle removes the two feet that caught on the retired slide-in retainer. The new carrier removes the remaining right-hand rail footprint beside the OP1 board. The click bump, guide surfaces, hinge and board retention stay in service. Both original pieces can be reused with the replacement knobs. The exact thin underside strand removed from the physical R92 print is unidentified. R92's slice had six deliberate breakaway ties on the carrier and zero generated support moves. Faint extrusion strings and remnants of modelled ties are both possible. [Editable source](design93.py)

## Replacement plate

The prepared plate is the two upright knobs, their compact brims and the disposable Smooth timelapse tower. The tower has **823 mm²** of connected bed contact, about **80% less** than the earlier R92 trial. Its layer-two root paths remain backed by the connected first layer. The Bambu Studio estimate is **15 min 43 sec**, using **1.12 g** of PETG including the tower.

Both the primary and reopened slices were checked. The actual print archive contains the checked primary G-code. At each knob the toolpaths produce a **2.95 mm** rise with a maximum bearing diameter of **4.701 mm**. The amended solid fits the previous holder in CAD. Printed fit in both board holes, snap force and ease of tower release require physical confirmation.

[Print file](exports/R93-Matched-OP1-Knobs-A1-mini-PETG-print-only.3mf) · [Editable plate](exports/layout.3mf) · [Slice checks](exports/knob-plate-review.json)

## Cleaned carrier and paddle plate

The separate follow-up replaces just the two bodies whose shapes changed. Fit the new knobs, and reuse the existing hinge pin, retaining clip, touch-board post bar and two touch-board clips. The tested original poses and functional-part adhesion pads are used with the slower R91 foundation layers. The taller disposable tower on this plate needs a larger brim than the knob tower. Its bed contact is **2,253 mm²**, about **44% less** than the previous full-size tower base. The sliced build time is **2 h 51 min 19 sec**, including the tower, at **21.60 g** of PETG.

[Print file](exports/cleanup-plate/R93-Cleaned-Key-Carrier-and-Paddle-A1-mini-PETG-print-only.3mf) · [First-layer layout](exports/cleanup-plate/first-layer.png) · [Slice checks](exports/cleanup-plate/cleanup-plate-review.json) · [OP1 insertion and spring checks](exports/cleanup-plate/op1-interface-review.json)

The follow-up can include one replacement short knob if an earlier knob is damaged. In the two-knob run, one knob tipped with its brim close to the last layer. The replacement uses the exact same upright solid and a 5.5 mm removable brim, increasing connected bed contact from about 52 to **145 mm²**. The three-piece print adds about 90 seconds and 0.14 g. Both exact slices were independently checked for the knob dimensions, carrier snap and plug routes, and paddle click contact. Run `cleanup_plate93.py` with `--replacement-knob` to build this option.

[Carrier, paddle and replacement knob print file](exports/cleanup-plus-knob/R93-Cleaned-Carrier-Paddle-and-Replacement-OP1-Knob-A1-mini-PETG-print-only.3mf) · [First-layer layout](exports/cleanup-plus-knob/first-layer.png) · [Slice checks](exports/cleanup-plus-knob/cleanup-plate-review.json)
