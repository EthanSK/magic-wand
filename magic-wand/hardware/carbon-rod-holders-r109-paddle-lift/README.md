# R109 · Hinge clip and paddle travel

[Axle assembly](../carbon-rod-holders/assembly/?version=r109&component=keys&view=pin_hinge).
For the existing key holder, fit the centre clip from behind the pin. The
outer grip sits 0.30 mm farther in. Keep the short flat touch-board clips
on their own posts. The slide bar enters from the right, with both shallow
reliefs facing the bottoms of the loops. Remove the bar before opening
the hood. The hinge remains the pivot during a click.

The clip uses the solid bridge and two independent spring legs from R108.
Modelled pull-off force is 1.38 N with assumed PETG stiffness and friction,
compared with 0.28 N for the original R82 clip. These are comparisons, not
measurements. The tip position still clears the plug by 0.83 mm at rest.
The bar gives the R105 paddle about 0.46 mm extra rise at the pad centre
without altering the click. Both hinge gaps measure 0.16 mm in CAD. The
OP1 board sits 3.625 mm clear of the paddle at rest. Check cable tension
and compare with the stop removed if the fitted gap is uneven.

Run design109.py then check109.py under the project geometry runner. The
latter builds the assembly and checks insertion, release, click and service
opening against the real meshes. Register with guide109.py. Plate109 lists
the changed parts for the combined print alongside the next carrier and
paddle. There is no separate R109 print job.
