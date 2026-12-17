# R107 · XIAO wire clip

[Open the XIAO holder in Wand Assembly](../carbon-rod-holders/assembly/?version=r107&component=xiao).
Use **Check the grip** to see the clip seated. The full wand uses the same fitting sequence.

This revision replaces just the sliding keeper on the R102 holder. It retains
the spring sides and stops. A low strap bears gently on the insulated leads.
Their upward spring helps the sides stay in their grooves. Grip depends on
friction and the wire routing. There is no centre hook or positive lock.

## Trial fit

- Keep the logo up and the battery pair under the board. Spread the nine top
  wires in a single layer under the strap. Leave slack at each solder joint
  and keep the thick ground splice outside the contact area.
- Lower the clip over the wires. Start both sides level and slide towards
  USB. Check that the ends sit in their tracks and the wires can still bend.
  Stop if a joint moves, a lead kinks or the insulation gets pinched.
- Gently tug the plastic, then check for movement during normal handling.
  Slide both sides straight back before lifting the clip out. Check for
  insulation marks and repeat after several cycles to assess wear.

The example wire paths illustrate the mechanical fit. They are not a pin map
or measurements of the installed wiring. The geometry checks cannot establish
holding force, actual joint loading or durability. See the [Sense requirements](../../../.agents/skills/model-user-requirements/catalog/carbon-rod/sense.json)
under `sense-keeper-wire-loop` and `sense-keeper-loop-fit-report`.

## Reproduce and check

Use the project's guarded geometry environment and the R101–R106 dependencies.
Run `design107.py`, `check107.py`, `plate107.py` and `guide107.py`. The guide
uses the R106 assembly, the R107 keeper and the example from `route107.py`.
The source manifests describe the unsliced model. For print qualification,
slice `exports/plate/layout.3mf` twice in fresh Studio processes via
[the project slicer](../carbon-rod-holders-r45-open-keyways/slice45.py).
Give `audit107.py` both resulting sliced 3MF paths, primary first. It checks
both toolpaths and packages the single-part print file. The brim and
timelapse tower are disposable.

Run `python3 verify107.py` to check the saved mesh, assembly, slice evidence
and [print-only file](exports/plate/R107-XIAO-Wire-Keeper-A1-mini-PETG-print-only.3mf)
without contacting a printer.
