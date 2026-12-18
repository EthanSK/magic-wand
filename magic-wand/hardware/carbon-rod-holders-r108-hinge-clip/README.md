# R108 · Hinge pins and small spares

The first plate contains **three hinge pins** and seven smaller parts. Those
are the R105 paddle stop for comparison, the two-post touch bar and both
touch-board clips, the two different OP1 posts, and the R107 XIAO wire keeper.
The X-shaped timelapse tower and the peel pads are disposable. Keep the
two short touch clips separate from the hinge-pin retainer.

## Hinge retainer

The [assembly](../carbon-rod-holders/assembly/?version=r108&component=keys&view=pin_hinge)
also shows the stronger clip design. The **first plate does not contain a
hinge clip**. Its lower-seating successor is for the following plate.
The R82 grip had only 0.335 mm between the slit corner and the grip step.
That is a plausible weak point. The actual fracture was not examined.
R108 splits the bending between two round-ended slots and keeps a solid
centre. The mouth is 1.50 mm across for the 1.90 mm pin waist. Insert
from behind and check that both legs pass the waist. Unclip by the grip,
without levering on either leg.

The [comparison](exports/clip108.json) uses an elastic model and assumed
material properties. Pull-off force and fatigue life require a fitted test.
To open the paddle, slide the bar out first. An earlier animation turned
the clip rigidly with the paddle through 52°. Both the original and
replacement clips contact the holder at about 38° in that pose. The guide
now demonstrates 30°. Stop if there is resistance. See the
[frame checks](exports/service.json) for the click and open motions.

## Reproduce

Run the guarded geometry environment with the R105–R107 dependencies.
Use design108.py, check108.py, guide108.py and service108.py in order.
Run plate108.py for the ten small spares. Slice exports/plate/layout.3mf
twice with the [Studio runner](../carbon-rod-holders-r45-open-keyways/slice45.py)
in separate directories. Pass the two resulting sliced project paths to
audit108.py, primary first. Run verify108.py for the offline check of the
model, assembly and [A1 mini PETG file](exports/plate/R108-Hinge-Pins-and-Spares-A1-mini-PETG-print-only.3mf).
The model manifest describes only the source mesh. The plate report lists
the parts actually included and has separate toolpath checks.
