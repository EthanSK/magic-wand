# XIAO holder and spare plugs

Use the [kit planner](../../../../.agents/skills/magic-wand-print-design/scripts/key_kit.py)
with the matching assembly guide before preparing a plate. The [XIAO close-up](../assembly/?version=r142&component=xiao&view=xiao_latch)
shows the two fitted T-shaped plugs that lock the sliding keeper. Each gets
one spare on a normal holder print. The spare labels come from those two
installed parts. The shape, fit allowance and number of slots stay the same.

| R142 layout | Contents | Files |
| --- | --- | --- |
| XIAO | Holder, keeper, two plugs and two spares | [Editable](exports/xiao/layout.3mf) · [Print-only](exports/xiao/R142-XIAO-Holder-and-Spare-Plugs-A1-mini-PETG-print-only.3mf) · [Parts](exports/xiao/kit.json) · [Checks](exports/xiao/checks.json) |
| Full Wand | Complete two-key assembly including both OP1 posts, the XIAO kit and cable clip | [Editable](exports/wand/layout.3mf) · [Print-only](exports/wand/R142-Wand-and-Spare-XIAO-Plugs-A1-mini-PETG-print-only.3mf) · [Parts](exports/wand/kit.json) · [Checks](exports/wand/checks.json) |

These are alternate layouts for the A1 mini with the 0.4 mm nozzle, PETG and
textured PEI plate. Choose the requested scope once. A key-only kit and an
explicit parts-only request keep their own counts. Check the current spare-space
queue separately, including any pending [rounded rod end](../../carbon-rod-holders-r142-round-plug/).
Rebuild and verify the combined plate if adding anything. These layouts
record no queue reservations or completed prints.

For a key holder and keyboard mount requested together, use
`--scope keys+keyboard`. The [combined plate](../../carbon-rod-holders-r146-wire-clips/)
has both complete kits, including the ball sleeve and both mouse switch posts.

## Removing the pad

Keep the entire T, including its wide head. The four plugs lie flat. Each has
a separate pad attached to the **end of the head** by one short first-layer
join. Once cool and off the plate, support the head and bend the pad away
at that join. Avoid bending the tapered stem. On the old R141 print, peel
the thin surrounding brim away from the T instead.

Check that the plug releases cleanly and both plugs slide into the keeper
without forcing them. Check retention and removal with the fitted board
and leads clear. Physical adhesion, peel force and keeper fit still need
confirmation on a real print.

## Rebuild and verify

Use the [Wand CAD environment](../../carbon-rod-holders-r124-lower-grip/#rebuild-and-check)
and the project geometry budget, with the revision modules through R142 and
the print-design scripts on the module path. Run here with fresh scratch space
for `WORK`. The builder uses the [R141 layout](../../carbon-rod-holders-r141-braced-hinge/exports/plate/layout.3mf)
after checking the installed parts against the [R142 guide](../../carbon-rod-holders-r142-round-plug/exports/assembly-guide.json).

```sh
kit=../../../../.agents/skills/magic-wand-print-design/scripts/key_kit.py
guide=../../carbon-rod-holders-r142-round-plug/exports/assembly-guide.json
for scope in xiao wand; do
    python3 "$kit" plan --guide "$guide" --scope "$scope"
    python3 peg_tabs.py "$WORK" "$scope"
    python3 check_peg_tabs.py "$WORK" "$scope"
    python3 "$kit" check "exports/$scope/"*-print-only.3mf \
        --guide "$guide" --scope "$scope" --receipt "exports/$scope/kit.json"
done
```

For [sense-lock-peg-spares and sense-lock-peg-cleanup](../../../../.agents/skills/model-user-requirements/catalog/carbon-rod/sense.json),
inspect both native passes. Check each labelled plug for intact walls, a
single connected first layer, a separate pad on the second layer, clear
tapered sides and engagement in both slots. Inspect the new plate preview
and repeat the receipt check on the exact selected file before sending.
