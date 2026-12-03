# R92 key holder with tall OP1 locating posts

The OP1 board drops over two **4.70 mm** posts. The **6.40 mm** post goes at the rounded end and the **3.00 mm** post goes beside the white connector. Both dimensions are measured from the board seat. The installed touch paddle opens on the existing hinge. [Assembly guide](../carbon-rod-holders/assembly/?version=r92&component=keys&view=op1_clips)

## Assemble the holder

1. With the board out, line up the flat on each post with the flat in its hole. The recessed side faces the white connector. Press each post in from above until the shoulder seats. An integral spring on the underside catches the button at its foot. Gently lift each post to check the spring has caught.
2. Open the paddle, take out the mouse switch and thread the white plug up through the opening alongside the rod. Turn the plug upright and connect it above the holder. Align the rounded-end hole over the tall post before lowering the board. Lower it level over both posts until the edges rest on their ledges and the side catch returns.
3. Press the lead into its channel, fit the mouse switch and close the paddle. For board removal, take the switch out, release the lead and lift both board edges evenly. The carrier holds the posts with the board and paddle removed.
4. To replace a post, remove the board and loose OP1 lead first. Ease the spring sideways with a slim blunt probe while lifting the post. For the short post, approach straight from below. For the tall post, angle in from the side with the PCB edge catch, about 39° from straight up. A 0.7 mm probe clears both paths in CAD with the rod, keypad switches and battery installed. [Post release access](exports/post-release92.json)

## What changed after the R91 print

A raised line on one side of the previous lower post stopped the board seating. Sixty sections of each R91 mesh found no outlying ridge, with a maximum post radius of 2.347 mm. The R91 slice had three outer-wall starts on one side of the rounded-end post. Both old posts also printed sideways, and the planned layer edges occupied as much as 4.717 mm in diameter. A seam bead is a possible explanation. The failed print has no measured section to establish the cause. [R91 adhesion-retry slice](../carbon-rod-holders-r91-dual-op1/adhesion-retry/exports/)

The new posts print upright. Each has a tapered tip, a short relief at the foot and a narrow recess facing the connector. The sliced wall starts sit inside this recess. The maximum diameters across the full deposited envelopes are **4.701 mm** and **4.701 mm**. The outer bead edges at the wall starts sit at least **0.480 mm** and **0.760 mm** inside the working circle. The broad locating arcs retain the diameter of the largest R88 peg that fitted one real board hole. The connector-end post is shorter so the dressed touch paddle can press and open, and its connector-facing relief leaves room for the passing plug. [Editable geometry](design92.py) · [Exact sliced post sections and wall starts](exports/locators92.json)

The R90 board outline looked closer to the physical part. Its 18.15 mm hole spacing and the diameter of the other hole remain estimates. The CAD model uses a 4.76 mm example hole. With 4.70 mm posts, that example allows only 0.03 mm of radial movement per hole. The board should seat under light pressure. Both holes together, the spring force and the click with the actual components still need a physical check. [Board reference](../carbon-rod-holders-r90-op1-specimen/README.md) · [R88 fit gauge](../carbon-rod-holders-r88-op1-fit-trial/README.md)

## Paddle travel and board service

| Motion checked | Poses | Rounded-end post clearance | Connector-end post clearance |
| --- | ---: | ---: | ---: |
| Click and return, including switch height and lateral movement | 105 | ≥ 0.693 mm | ≥ 0.556 mm |
| Corner press with extra lean and hinge play | 65 | ≥ 0.438 mm | ≥ 0.477 mm |
| Opening to 40° at three lateral offsets | 243 | ≥ 0.794 mm | ≥ 1.399 mm |

These are conservative CAD gaps to the dressed paddle. The added carrier material, including the connector-side supporting web, clears the dressed paddle and hinge clip by at least 0.536 mm through the same poses. The flat on the short post clears the passing plug by 0.245 mm in the sliced model. The slot underneath each post allows its retaining finger to move sideways by a checked 0.48 mm. The sliced fingers have at least 1.235 mm² of material across their free lengths. [Motion and retention checks](exports/motion92.json) · [Sliced post and spring checks](exports/locators92.json)

## Replacement plate

The nine pieces are the carrier, tall and short OP1 posts, hinge pin, centre clip and spare, two-post touch-board bar and both touch-board clips. Reuse the R91 touch paddle. The plate inherits the R91 adhesion retry settings, including the slower carrier bands and its breakaway base. Studio estimates **2 h 40 min 30 s** and **19.92 g** of PETG. The primary and reopened projects passed the same checks. The print file contains the checked primary program. [Print file](exports/R92-Tall-OP1-Posts-and-Key-Holder-A1-mini-PETG-print-only.3mf) · [Editable plate](exports/layout.3mf) · [Release checks](exports/plate-review.json)
