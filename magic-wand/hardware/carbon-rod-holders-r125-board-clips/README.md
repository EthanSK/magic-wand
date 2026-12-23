# R125 flat touch caps

The [assembly](../carbon-rod-holders/assembly/?version=r125&component=keys&view=pin_hinge)
shows the **matched bar and two identical caps** on the existing
[R123 paddle](../carbon-rod-holders-r123-touch-fit/). Step 12 shows how
they go on. Step 18 shows the press and step 25 shows removal.

## Fit and removal

Let the plate cool. Cut the single thin tie on each frame, well away
from the posts and the teeth. Trim the remaining tag flush. Use the new
bar under the paddle and seat the touch board flat. Support the bar.
The open side of each cap faces the hinge. Raise the closed end slightly,
slide the opening under the post head and lower the back so its tiny
tooth drops beside the post, just inside the board hole. Lift that end
slightly before sliding the cap back off. Stop if it binds or bends the
board. Leave the screw-free hinge, slide and switch parts as they are.

The [plate](exports/plate/R125-Flat-Caps-and-Grip-A1-mini-PETG-print-only.3mf)
also includes one [R124 grip](../carbon-rod-holders-r124-lower-grip/#fit-and-removal).
The thin base ring comes off before fitting. The X-shaped tower and all
three frames are disposable.

## What to test

The [model](design125.py) keeps the locating surfaces of the posts lower
in the holes. The flat caps have shoulders under the heads and a tooth
to resist sliding out. The [fit checks](exports/fit.json) compare the
room under each head, the board movement and the path past the hole rim.
The [slice checks](exports/plate/checks.json) use the actual R123 paddle
paths for the post entry check. The measured hole size, plastic flex,
holding force and comfort on a particular board still need a real test.
Try both edges of the pad. Check for a light click, free return and
whether the caps stay seated as the thumb lifts.

## Rebuild and check

Use the [R124 setup](../carbon-rod-holders-r124-lower-grip/#rebuild-and-check)
with this directory first on the module path. Run serially under the
project geometry budget. JOB is an absolute scratch folder outside the
checkout. CRADLE is the archived R123 primary native slice matching
the R123 checks. The commands below do not control the printer.

1. Run `design125.py` then `fit125.py --register` and inspect the assembly.
2. Run `plate125.py JOB` to build the [editable layout](exports/plate/layout.3mf)
   and the primary and reopened slices.
3. Run `audit125.py JOB CRADLE`. Inspect both native plate previews, grip
   sections and cap layers. Run `audit125.py JOB --package` and check
   the [print receipt](exports/plate/print-only.json).
