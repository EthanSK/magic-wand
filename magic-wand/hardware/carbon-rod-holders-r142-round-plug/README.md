# R142 · Rounded rod plug

[Fit the plug in Wand Assembly](../carbon-rod-holders/assembly/?version=r142&component=plug) ·
[See the whole Wand](../carbon-rod-holders/assembly/?version=r142&component=whole) ·
[Editable part](plug142.py) ·
[Fit checks](exports/geometry142.json) ·
[Slice checks](exports/checks.json)

The rounded end spreads contact across a 19 mm dome. A flat shoulder
seats on the end of the 8 mm carbon tube. Two curved arms flex inside
the nominal 7 mm bore. They share the grip with a third contact on the
solid back. The split and the gap behind the arms let them spring inward.
The head adds 13 mm beyond the tube. The stem goes 10.6 mm inside it.

## Fit and release

Fit the lower grip first. Peel the temporary pad away from the stem and
check that both gaps are clear. Feel the dome for a raised seam or loose
plastic. Push the narrow end straight in by hand until the shoulder seats.
Stop if it binds. Check for a secure hold with a light pull. Pull the
head straight out before changing the grip.

The bore comes from the tube specification. The spring estimates for
6.9, 7.0 and 7.1 mm bores assume a round opening and ideal material.
Actual fit, comfort and retention after repeated use need checking on
the physical rod. Check again after a few days.

## Adding the plug to a plate

The [qualification layout](exports/qualification.3mf) is an editable test
fixture. The 10 mm square is only there to identify individual paths during
testing. Never send this fixture. The [part manifest](exports/stock.json)
offers just the plug and peel pad. The print queue owns quantity and status.

Print stem down. The dome stays clear of the bed and supports. The
development mark is on the peel pad. The first two shoulder rings use
a wider, slower outside line. Inspect the overlap all the way around the
first ring on layer 54 and the clearance between the arms and the post.
Keep the regular plate and its timing intact.

Use the spare-space workflow to plan and compose a new candidate. Verify
the normal parts against their own original checks on both native passes.
Use [combined142.py](combined142.py) for the added parts. For each pass,
store the return value of `appended_sections(offer, archive, names)` in its
`sections` field, then run `compare_sections(work, report)` before packaging.
These checks also cover any [R138 grips](../carbon-rod-holders-r138-grip-lengths/)
on the same plate. Include each selected addition with `--extra` in the
Wand kit count. Check both OP1 plugs and the rest of the regular kit.
Inspect both previews, the first layers, mark, spring gaps, shoulder,
crown and tower on the actual candidate.

## Rebuild

Use the [Wand CAD environment](../carbon-rod-holders-r124-lower-grip/#rebuild-and-check)
and the project geometry budget. Include the earlier revision modules, the
project print-design scripts and the printer's spare-space scripts on the
module path. Use fresh private work directories for the native passes.
Start from the checked R141 assembly and plate.

```sh
python3 plug142.py
python3 check142.py --spring
python3 design142.py
python3 plate142.py "$WORK/test"
python3 audit142.py "$WORK/test"
python3 qualify142.py "$WORK/test"
python3 combined142.py "$WORK/rehearsal" generate
```

Inspect the actual rehearsal slices before running
`python3 combined142.py "$WORK/rehearsal" review --inspection "$OBSERVATIONS"`.
The rehearsal uses a temporary queue and the [complete R141 kit](../carbon-rod-holders-r141-braced-hinge/).
It sends nothing. Use `python3 design142.py --register` only when selecting R142
as the current assembly.
