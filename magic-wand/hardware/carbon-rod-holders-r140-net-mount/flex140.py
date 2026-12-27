"""Compare radial compliance with the full-wrap R128 handle. No printer control."""
from pathlib import Path
import json
import os
import subprocess
import sys
import tempfile
import numpy as np

from design140 import NEW, OUT, PART, PHASE, LENGTH, END, sha, r108, read, recipe
from design128 import GRIP, net
from kit111 import save
from load140 import E, NU, sample
import load140


def compare() -> None:
    # Both models use the actual previously exported meshes in assembly pose.
    assert read(GRIP.parent / "fit.json")["part"] == sha(GRIP)
    ref = r108.load(GRIP)
    ref = ref.translate((0, -ref.bounding_box()[1], 0))
    assert abs(ref.bounding_box()[4] - net.LENGTH) < 0.001
    slope = recipe()
    body = r108.load(PART)
    end = body.bounding_box()[4]
    summary = dict(
        guide=sha(NEW),
        source=sha(PART),
        handle=sha(GRIP),
        assumed_MPa=E,
        poisson=NU,
        external_diameter_mm=8.0,
        physical_test=False,
        models={},
    )
    python = os.environ.get("WAND_SOLVER_PYTHON", sys.executable)
    for name, mesh, levels, phase, contact in (
        ("R128", ref, [net.MID + net.WAISTS[0][0] * net.STEP], 180 - net.HALF, net.HOLD),
        ("R140", body, [end - LENGTH + END, end - END], PHASE, slope.WAISTS[0][1]),
    ):
        rows = summary["models"][name] = []
        for step in [0.5, 0.4]:
            with tempfile.TemporaryDirectory() as temp:
                data = Path(temp) / "mesh.npz"
                half = name == "R128"
                np.savez(
                    data,
                    **sample(mesh, step, half_handle=half),
                    half=half,
                    levels=levels,
                    phase=phase,
                    interference=4.0 - contact,
                )
                env = dict(os.environ, OPENBLAS_NUM_THREADS="1", VECLIB_MAXIMUM_THREADS="1")
                row = json.loads(
                    subprocess.check_output([python, "-I", load140.__file__, "--solve", str(data)], env=env)
                )
                print(name, step, row, flush=True)
                rows.append(row)
    pairs = zip(summary["models"]["R128"], summary["models"]["R140"], strict=True)
    summary["reaction_ratio"] = [round(b["summed_reaction_N"] / a["summed_reaction_N"], 3) for a, b in pairs]
    print("Ratio", summary["reaction_ratio"], flush=True)
    save(OUT / "flex.json", summary)


if __name__ == "__main__":
    compare()
