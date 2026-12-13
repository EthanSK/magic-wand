# R106 · Push-fit key sockets

This is a fit trial for the four black hot-swap sockets under the keys. Only the [key carrier](exports/key-carrier.stl) changes. The [R105 kit](../carbon-rod-holders-r105-touch-clearance/README.md) remains the printing release. R106 has an assembly preview and an offline slice review. There is no printer package or physical result for R106.

## Where the grip comes from

The two round plastic collars on each socket locate it in the carrier. The metal contacts inside the socket grip the switch pins. The switch housing has its own seat above. Closing the whole opening could block the solder tab or make it hard to seat the socket flat.

[The design](design106.py) adds four tapered ribs around the inner collar and two on the inward side of the outer collar. This leaves the wire and solder pocket open. The ribs start to grip during the final straight push. Their tips overlap the guide's nominal 2.90 mm plastic collars by 0.06 mm on the inner collar and 0.05 mm on the outer. The small tips can yield locally. Real collar sizes and the force needed to seat them are unknown.

![Model and sliced sections for the lower-right socket](exports/socket-section.png)

## Checks and limits

- The [fit report](exports/fit.json) compares the four installed positions, including the lower-right socket labelled 2 in the model and D6 on the replacement wiring. The reference sizes come from the guide mesh. The exact revision and dimensions of the holder on which the socket slipped are unconfirmed.
- The added material clears the modelled terminal pieces during all four approaches, the switches and the battery. The model allows deliberate overlap only on the plastic collars at seating. The animation keeps the original assembly motions. Actual solder shapes and wire bends vary.
- The A1 mini PETG slice uses a 0.4 mm nozzle, 0.20 mm layers and the established upright carrier fixture. The estimated material edge reaches all 24 grip locations. The two D6 collars went from roughly 0.05 and 0.07 mm radial clearance to about 0.07 and 0.05 mm of overlap at the closest points. These figures use rounded extrusion profiles. They cannot predict the as-printed dimensions or holding force.
- The 329-layer check found no unsupported starts and no support paths inside the collar envelope. A supported start alone cannot establish adhesion or how cleanly the support will release.
- For a physical trial, check the socket sits flat with modest finger pressure, the switch seats fully and the key feels unchanged. Check for loose plastic. Compare socket position and contact before and after repeated presses without adhesive. With the switch removed, check the socket can come out straight by its housing without pulling the wires. Stop if it binds.

## Reproduce

Run `python3 verify106.py` to check the saved carrier, guide, slice evidence and source hashes. To rebuild, use the [R105 environment](../carbon-rod-holders-r105-touch-clearance/README.md#reproducing-the-checks) with this directory first on the Python path. Run one geometry job at a time. Set `BUILD` to an empty scratch directory.

1. Run `design106.py` to generate the carrier and [geometry report](exports/design106.json). The report describes the state before slicing.
2. Run `review106.py "$BUILD"` to derive the [guide](exports/assembly-guide.json), carrier-only layout and offline review program.
3. Run `paths106.py "$BUILD"`, then `check106.py "$BUILD"` and `sections106.py "$BUILD"`. These compare the original R105 kit program with the new carrier and record the fit report and section above.
4. Run `review106.py --register` and `verify106.py`. Registration preserves existing versions and leaves later entries in place.
