"""Check the retained R104 opening pattern in both R105 slices."""
import json
from pathlib import Path
import sys

from kit105 import OUT, prev
from windows104 import measure


def run(folder):
    points = json.loads((OUT / "design105.json").read_text())["holder"]["deck_diamonds_at_xy_mm"]
    observations = {}
    for tag, root in [("primary", folder), ("reopened", folder / "reopened")]:
        item = measure(root / "OP1-hinge.gcode.3mf")
        assert [hole["xy"] for hole in item["holes"]] == points
        assert min(h["min_clear_diagonal_mm"] for h in item["holes"]) > 2.50
        assert len(item["links"]) == 2 and min(link["min_sampled_mm"] for link in item["links"]) >= 0.80
        observations[tag] = item
    prev.write_json(OUT / "windows.json", observations)


if __name__ == "__main__":
    run(Path(sys.argv[1]))
