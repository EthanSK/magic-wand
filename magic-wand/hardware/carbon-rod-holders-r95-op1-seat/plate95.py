"""Use the qualified A1 mini PETG setup for the R95 carrier by itself."""
import argparse
from pathlib import Path
import sys

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "carbon-rod-holders-r94-op1-mount-shift"))

import plate94

TITLE = "R95 key carrier with simplified OP1 seat"
PRINT = "R95-Key-Carrier-OP1-Seat-A1-mini-PETG-print-only.3mf"

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("out", type=Path)
    parser.add_argument("models", type=Path)
    parser.add_argument("--reuse-slices", action="store_true")
    args = parser.parse_args()
    plate94.main(args.out, args.models, args.reuse_slices, title=TITLE, print_name=PRINT)
