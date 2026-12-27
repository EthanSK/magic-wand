"""Compare local elastic movement under off-centre presses. GPT-6.3 Astra.

This is a stiffness comparison, not a strength or friction test. Sample both
released meshes and the actual nominal rod intersections. Condense the
solid cells onto a rigid deck. Tie each sampled rod contact to a fixed tube.
This isolates the change to the rod mount, excluding tube, switch and hand.
"""
from pathlib import Path
from itertools import product
import json
import os
import subprocess
import sys
import tempfile

import numpy as np

# Use the material assumptions from R108. The actual blend and layer bond
# are unknown. Deliberately do not reuse a PETG-on-PETG friction number.
E, NU = 2000.0, 0.38
CORNERS = np.array(list(product((0, 1), repeat=3)))
LOADS = {
    "left_key": (-21.0, 0.0),
    "right_key": (21.0, 0.0),
    "button": (0.4, -3.82),
    "edge_left": (-9.0, -7.44),
    "edge_right": (9.0, -7.44),
    "black": (0.0, 20.0),
}


def element(h: float) -> np.ndarray:
    """Trilinear bricks, 2x2x2 Gauss integration, engineering shear."""
    shear = E / (2 * (1 + NU))
    lam = E * NU / ((1 + NU) * (1 - 2 * NU))
    D = np.eye(6) * shear
    D[:3, :3] = lam + 2.0 * shear * np.eye(3)
    K = np.zeros((24, 24))
    signs = 2 * CORNERS - 1.0
    for pt in signs / np.sqrt(3.0):
        d = np.array(
            [
                signs[:, i] * np.prod(np.delete(1.0 + pt * signs, i, axis=1), axis=1) / (4 * h)
                for i in range(3)
            ]
        )
        B = np.zeros((6, 24))
        for k in range(3):
            l = (k + 1) % 3
            B[k, k::3] = d[k]
            B[k + 3, k::3] = d[l]
            B[k + 3, l::3] = d[k]
        K += B.T @ D @ B * (h / 2.0) ** 3
    assert np.linalg.matrix_rank(K) == 18
    # A linear strain patch under uniaxial stress, sides free to contract.
    u = (h * CORNERS * np.array([1.0, -NU, -NU])).ravel()
    assert np.isclose(u @ K @ u, E * h**3)
    return K


def solve(data) -> dict:
    from scipy.spatial import cKDTree
    from scipy.sparse import coo_matrix
    from scipy.sparse.linalg import splu
    from scipy.ndimage import label

    h = float(data["pitch"])
    labels, n = label(data["occupied"])
    main = 1 + np.bincount(labels.ravel())[1:].argmax()
    cells = np.argwhere(labels == main)
    discarded = 1 - len(cells) / np.count_nonzero(labels)
    # The crop can clip the outer ends of neighbouring parts, leaving
    # disconnected pieces. No disconnected cell may supply a load path.
    assert discarded < 0.05, discarded
    grid, idx = np.unique((cells[:, None, :] + CORNERS).reshape(-1, 3), axis=0, return_inverse=True)
    pos = grid * h + data["origin"]
    targets = data["touch"]
    dist, node = cKDTree(pos).query(targets)
    assert dist.max() < 1.4 * h, (h, dist.max())
    ground = np.zeros(len(pos), bool)
    ground[node] = True
    deck = pos[:, 2] > pos[:, 2].max() - h * 0.5
    assert ground.sum() > 18 and not np.any(ground & deck)
    dof = np.arange(len(pos) * 3).reshape(-1, 3)
    elems = dof[idx].reshape(-1, 24).astype(np.int32)
    ke = element(h)
    # Scatter in bounded blocks to avoid allocating a dense mesh matrix.
    F = 0
    for block in np.array_split(elems, len(elems) // 1200 + 1):
        k = coo_matrix(
            (
                np.tile(ke.ravel(), len(block)),
                (np.repeat(block, 24, axis=1).ravel(), np.tile(block, (1, 24)).ravel()),
            ),
            shape=(pos.size, pos.size),
        ).tocsr()
        F = F + k
    if "phase" in data:
        return compression(data, pos, dof, F, node, deck, len(cells))
    assert deck.sum() > 45
    internal = ~(deck | ground)
    # Condense all deck nodes to six rigid degrees of freedom (rotations
    # about the rod centre at y=25). Scatter free nodes identically.
    x, y, z = (pos[deck] - [0.0, 25.0, 0.0]).T
    transform = np.tile(np.eye(3, 6), (len(x), 1, 1))
    transform[:, 0, 4], transform[:, 0, 5] = z, -y
    transform[:, 1, 3], transform[:, 1, 5] = -z, x
    transform[:, 2, 3], transform[:, 2, 4] = y, -x
    i, j = np.nonzero(transform.reshape(-1, 6))
    inner = dof[internal].ravel()
    n = len(inner)
    mapping = coo_matrix(
        (
            np.r_[np.ones(n), transform.reshape(-1, 6)[i, j]],
            (np.r_[inner, dof[deck].ravel()[i]], np.r_[np.arange(n), n + j]),
        ),
        shape=(pos.size, n + 6),
    ).tocsr()
    K = (mapping.T @ F @ mapping).tocsc()
    fac = splu(K, permc_spec="MMD_AT_PLUS_A", diag_pivot_thresh=0.0, options={"SymmetricMode": True})
    loads = np.zeros((K.shape[0], 6))
    loads[-6:] = np.eye(6)
    sol = fac.solve(loads)
    err = np.max(abs(K @ sol - loads))
    assert err < 1.0e-7
    flexibility = sol[-6:, :]
    assert np.allclose(flexibility, flexibility.T) and np.linalg.eigvalsh(flexibility).min() > 0.0
    cases = {}
    for label, (x, y) in LOADS.items():
        force = np.array((0.0, 0.0, -1.0, 25.0 - y, x, 0.0))
        w = flexibility @ force
        cases[label] = dict(
            vertical_mm=round(float(force @ w), 6),
            roll_deg=round(float(np.degrees(w[4])), 5),
            pitch_deg=round(float(np.degrees(w[3])), 5),
        )
    return dict(
        pitch_mm=h,
        elements=len(cells),
        discarded_fraction=round(float(discarded), 6),
        tied_nodes=int(ground.sum()),
        deck_nodes=int(deck.sum()),
        cases=cases,
    )


def sample(body, h: float, *, half_handle: bool = False) -> dict:
    from shapely import Polygon, contains_xy

    # Lateral span includes the old jaws, new sleeve and their roots.
    # Y starts just before the first R139 contact, clear of the connector arm.
    origin = np.array([-6.5, 8.0, -6.5])
    limit = [6.5, 42.1, 7.05]
    if half_handle:
        origin = np.array([-8.5, 0.0, -8.5])
        limit = [8.5, 37.7, 8.5]
    shape = np.ceil((limit - origin) / h).astype(int)
    grid = [a + (np.arange(n) + 0.5) * h for a, n in zip(origin, shape)]
    xx, zz = np.meshgrid(grid[0], grid[2], indexing="ij")
    occupied = np.zeros(shape, dtype=bool)
    p = np.arange(0, 2 * np.pi, 0.5 * h / 4.0)
    tx, tz = 3.998 * np.cos(p), 3.998 * np.sin(p)
    touch = []
    s = body.rotate((90, 0, 0))
    for i, y in enumerate(grid[1]):
        colliding = np.zeros(len(p), bool)
        for contour in s.slice(y).to_polygons():
            if len(contour) < 3:
                continue
            poly = Polygon(contour)
            occupied[:, i, :] ^= contains_xy(poly, xx, -zz)
            colliding ^= contains_xy(poly, tx, -tz)
        for x, z in zip(tx[colliding], tz[colliding]):
            touch.append((x, y, z))
    return dict(pitch=h, origin=origin, occupied=occupied, touch=np.array(touch))


def compression(data, pos, dof, F, node, deck, count):
    """Estimated resistance to opening the ten pads, with the rod free to centre.

    Impose average radial travel on each central patch. The tube may translate
    and tilt. Distribute reaction equally over samples in a patch. Omit friction,
    layer effects, end burrs and crushing. Compare layouts, not absolute forces.
    """
    from scipy.sparse.linalg import splu

    half = bool(data["half"])
    active = np.ones(pos.shape, dtype=bool)
    if half:
        # The R128 bare grip mirrors about mid-height. Constrain the
        # symmetry plane axially and remove the three in-plane rigid modes.
        face = pos[:, 1] > pos[:, 1].max() - float(data["pitch"]) * 0.5
        active[face, 1] = False
        ends = np.where(face)[0]
        x = pos[ends, 0]
        active[ends[x.argmax()], [0, 2]] = False
        active[ends[x.argmin()], 2] = False
    else:
        active[deck] = False
    f = active.ravel()
    mat = F[f, :][:, f].tocsc()
    solver = splu(mat, permc_spec="MMD_AT_PLUS_A", diag_pivot_thresh=0.0, options={"SymmetricMode": True})
    y = data["touch"][:, 1]
    angle = np.arctan2(data["touch"][:, 2], data["touch"][:, 0])
    phase = np.deg2rad(float(data["phase"]))
    levels = data["levels"]
    # Uniform loads over the central +/- 0.5 mm and +/- 8 degrees, with
    # the same physical area on the two designs. Use true polar angles.
    B = np.zeros((pos.size, 5 * len(levels)))
    C = []
    for row, level in enumerate(levels):
        for i in range(5):
            a = phase + i * 2 * np.pi / 5.0
            hit = (abs(y - level) < 0.505) & (np.cos(angle - a) > np.cos(np.deg2rad(8)))
            assert hit.any(), (a, level)
            orient = np.array([np.cos(a), np.sin(a)])
            for component, weight in zip((0, 2), orient, strict=True):
                np.add.at(B[:, 5 * row + i], dof[node[hit], component], weight / hit.sum())
            mode = np.zeros(2 * len(levels))
            mode[2 * row : 2 * row + 2] = orient
            C.append(mode)
    C = np.array(C)
    B = B[f]
    U = solver.solve(B)
    Q = B.T @ U
    assert np.linalg.eigvalsh(Q).min() > 0.0
    equilibrated = np.block([[Q, -C], [C.T, np.zeros((C.shape[1], C.shape[1]))]])
    radius = float(data["interference"])
    sol = np.linalg.solve(equilibrated, np.r_[np.full(Q.shape[0], radius), np.zeros(C.shape[1])])
    reaction = sol[: Q.shape[0]]
    assert np.linalg.norm(C.T @ reaction) < 1e-5 and np.all(reaction > 0.0), reaction
    return dict(
        pitch_mm=float(data["pitch"]),
        elements=count,
        travel_mm=radius,
        rows=2,
        using_symmetry=half,
        pad_reaction_N=np.round(reaction, 2).tolist(),
        summed_reaction_N=round(float(reaction.sum() * (2 if half else 1)), 2),
        centring_offsets_mm=sol[len(reaction) :].round(4).tolist(),
    )


def compare() -> None:
    from design140 import source, r108, PART, NEW, OUT, sha
    from kit111 import save

    summary = dict(
        guide=sha(NEW),
        source=sha(PART),
        assumed_MPa=E,
        poisson=NU,
        force_N=1.0,
        load_xy_mm=LOADS,
        rod_diameter_mm=8.0,
        no_slip=True,
        physical_test=False,
        models={},
    )
    python = os.environ.get("WAND_SOLVER_PYTHON", sys.executable)
    for name, body in [("R139", source()), ("R140", r108.load(PART))]:
        rows = summary["models"][name] = []
        for step in [0.50, 0.40]:
            with tempfile.TemporaryDirectory() as temp:
                data = Path(temp) / "mesh.npz"
                np.savez(data, **sample(body, step))
                env = dict(os.environ, OPENBLAS_NUM_THREADS="1", VECLIB_MAXIMUM_THREADS="1")
                row = json.loads(
                    subprocess.check_output([python, "-I", __file__, "--solve", str(data)], env=env)
                )
                print(name, step, row, flush=True)
                rows.append(row)
    save(OUT / "load.json", summary)


if __name__ == "__main__":
    if "--solve" in sys.argv:
        print(json.dumps(solve(np.load(sys.argv[-1]))))
    else:
        compare()
