# R106 · Push-fit key sockets

This is a fit trial for the four black hot-swap sockets under the keys. Only the [key carrier](exports/key-carrier.stl) changes. The [R105 kit](../carbon-rod-holders-r105-touch-clearance/README.md) supplies the other parts. Try the tighter fit first. Only consider a removable clip over the plastic socket body if a socket still backs out after repeated presses. There is no separate socket clip on this plate. Physical fit remains unverified.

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

## Carrier-only trial

[Print-only file](exports/print/R106-Push-Fit-Key-Carrier-A1-mini-PETG-print-only.3mf) · [Editable Studio plate](exports/print/layout.3mf) · [Slice checks](exports/print/qualification.json) · [File identity](exports/print/print-only.json)

One upright carrier on textured PEI with gold PETG at 245/60 °C. Allow about 4 hours 16 minutes and 22.71 g with the removable braces, supports and timelapse tower. Cut the thin stabilizer ties before separating the brace. Check the rod opening for the first-layer brim and clear the key seats before fitting the sockets.

During the R105 trial the carrier and its supporting pad moved together, leaving the thin rim on the plate. The first cause is unknown. This plate increases the carrier rim from 3 to 5 mm and keeps the separate timelapse tower unchanged. It reduces travel acceleration and slows the upper section from 44 mm. In both programs the actual wall moves on layers 245–265 stay at or below 23 mm/s outside and 30 mm/s inside, with acceleration limits of 450 and 600 mm/s² respectively. Monitor the tall part against its rim even after a good first layer. Physical adhesion is unverified.

The carrier mesh is unchanged from the [socket review](exports/fit.json). Two print settings address places where the original program began a line with little to hold it up.

- Layer 97 lays the outside line first. Layer 182 uses straight bridge lines just over the upper-left key opening. In both slices, 36 longer runs flagged for inspection at the fixture and roof transitions had anchors at both ends. The 17.08 mm winding path at the left roof fits within a 2.40 × 2.03 mm patch.
- In the two final programs all 24 grip points reach their collars. Estimated local overlap ranges from 0.0465 to 0.0669 mm. At the changed roof, sampled sections of the switch and socket insertion paths show no overlap with the deposited plastic on a 0.002 mm grid. The opposite socket stays outside this layer.
- Both programs preserve the spaces for the R105 moving paddle and bar. With the switch fully pressed, the moving loops clear the pocket floor by at least 1.05 mm and the bar by 0.70 mm. These are slice estimates. Real surface irregularities, fit and key feel need a physical check.

## Reproduce

Run `python3 verify106.py` to check the saved carrier, guide, two slice reports, printer file and source hashes. To rebuild, use the [R105 environment](../carbon-rod-holders-r105-touch-clearance/README.md#reproducing-the-checks) with this directory first on the Python path. Run one geometry job at a time. Set `BUILD` and `PLATE` to separate empty scratch directories.

1. Run `design106.py` to generate the carrier and [geometry report](exports/design106.json). The report describes the state before slicing.
2. Run `review106.py "$BUILD"` to derive the [guide](exports/assembly-guide.json), carrier-only layout and offline review program.
3. Run `paths106.py "$BUILD"`, then `check106.py "$BUILD"` and `sections106.py "$BUILD"`. These compare the original R105 kit program with the new carrier and record the fit report and section above.
4. Run `review106.py --register`. Registration preserves existing versions and leaves later entries in place.
5. Run `plate106.py "$BUILD" "$PLATE"` to prepare the single gold carrier, slice it and repeat after reopening it. Run `fixture106.py`, `assess106.py` and `roof106.py` in sequence, each with `"$PLATE"` as its argument.
6. Inspect both native previews, the first-layer rim and ties, and the reported bridge paths. Run `release106.py "$PLATE"` and then `verify106.py`. The print-only file keeps the original reviewed printer instructions byte for byte.
