"""Build the keyboard-only recovery plate. The installed meshes stay unchanged."""
from pathlib import Path
import os
import sys
import numpy as np
import trimesh
import manifold3d as mf
import plate146 as p
from plate146 import read, sha

PLATE = p.OUT / "braced-keyboard"
FILE = "R145-Keyboard-Braced-A1-mini-PETG-print-only.3mf"


def prepare(work):
    """Build the layout and request both Studio passes in a fresh work area."""
    d = PLATE
    d.mkdir(exist_ok=True)
    guide = p.PRIOR
    n = p.key_kit.plan(guide, scope="keyboard")
    assert (
        n == ["Keyboard_Mount", "Wand_Ball"] == p.key_kit.plan(p.NEW, scope="keyboard")
    )
    f = read(p.LAYOUT.with_suffix(".frame.json"))
    assert (
        sha(p.LAYOUT) == f["layout_sha256"]
        and sha(p.KEYBOARD) == f["keyboard_layout_sha256"]
    )
    data, m, c, b = p.unpack(p.LAYOUT)
    res = m.find("{*}resources")
    build = m.find("{*}build")
    plate = c.find("plate")
    for obj in list(res):
        if obj.get("id") not in ("1450", "1451", "1452", "1453"):
            res.remove(obj)
    for o in c.findall("object")[:-2]:
        c.remove(o)
    for o in plate.findall("model_instance")[:-2]:
        plate.remove(o)
    del build[:-2]
    del b[:-2]
    assert (
        len(res) == 4 and len(c.findall("object")) == 2 and not len(c.find("assemble"))
    )
    p.pair.put(plate, "plater_name", "R145 Keyboard braced")
    frame = dict(
        names=n, guide=sha(guide), parent_layout_sha256=sha(p.LAYOUT), parts={}
    )
    for i, (obj, it, band, name) in enumerate(
        zip(c.findall("object"), build, b, n, strict=True)
    ):
        assert p.metaval(obj, "name") == name and it.get("objectid") == obj.get("id")
        band.set("id", str(i + 1))
        for rg in list(band):
            if rg.findtext('option[@opt_key="layer_height"]') != "0.2":
                band.remove(rg)
        row = f["parts"][name]
        source = (p.PLATE / row["source"]).resolve()
        assert (
            sha(source)
            == row["source_sha256"]
            == read(guide.parent / "geometry145.json")["parts"][name]["printed"][
                "sha256"
            ]
        )
        pos = np.array(row["print_to_machine"])
        # Keep the mount over its proven contact patch. Give the ball its own area near centre.
        if name == "Wand_Ball":
            pos[:2, 3] = [128.0, 84.0]
            original = p.r108.load(source)
            aids = fixture()
            added = aids - original
            print(
                "Fixture-only",
                added.volume(),
                added.bounding_box(),
                len(added.decompose()),
            )
            overlay = original ^ aids
            print(
                "Attachment paths",
                [(q.bounding_box(), round(q.volume(), 3)) for q in overlay.decompose()],
            )
            assert len(overlay.decompose()) == 5
            for q in overlay.decompose():
                x, y, z, u, v, w = q.bounding_box()
                assert w < 0.201 or (
                    z > 20.5
                    and w < 22.2
                    and min(abs(x), abs(u)) > 3.9
                    and min(abs(y), abs(v)) > 8.4
                )
            combined = (original + aids).simplify(0.0001)
            assert (
                len(combined.decompose()) == 1
                and abs((original - combined).volume()) < 0.01
            )
            out = d / "braced-print-only.stl"
            mesh = combined.to_mesh()
            trimesh.Trimesh(
                mesh.vert_properties[:, :3], mesh.tri_verts, process=False
            ).export(out)
            assert trimesh.load_mesh(out).is_volume
            row.update(
                checked_source=out.name,
                checked_source_sha256=sha(out),
                adhesion_aid_volume=round(added.volume(), 4),
            )
            p.export(res, obj, combined, "1452")
            for k, v in dict(
                brim_type="no_brim",
                brim_width="0",
                outer_wall_speed="18",
                inner_wall_speed="25",
                internal_solid_infill_speed="28",
                sparse_infill_speed="25",
                top_surface_speed="18",
                gap_infill_speed="20",
                overhang_2_4_speed="14",
                overhang_3_4_speed="11",
            ).items():
                p.pair.put(obj, k, v)
            print("Extra volume, original mm3", added.volume(), original.volume())
        else:
            pos[:2, 3] += [9.0, -9.0]
            assert p.metaval(obj, "brim_width") == "3.6"
            p.pair.put(obj, "brim_width", "9.0")
        it.set("transform", " ".join(map(str, pos[:3].T.ravel())))
        row.update(print_to_machine=pos.tolist(), source=os.path.relpath(source, d))
        frame["parts"][name] = row
        print(name, pos[:3, 3], trimesh.load_mesh(source).bounds + pos[:3, 3])
    layout = p.write(d, data, m, c, b, frame)
    p.save_frame(layout, frame)
    p.checks.NAMES = n
    p.checks.check_layout(layout)
    print("Layout", sha(layout))
    if work is not None:
        p.reslice(p.reslice(layout, work / "primary"), work / "reopened")
    return layout


def fixture():
    # A broad two-layer footing with a one-layer peel line around the bottom flat.
    # Nothing touches the round bearing. Radial relief keeps L2 off the sphere.
    pad = mf.CrossSection.square((32, 34), True).offset(
        6, mf.JoinType.Round, circular_segments=64
    )
    base = (pad.extrude(0.2) - ring(5.22, 0.2, 0)) + (
        pad.extrude(0.2).translate((0, 0, 0.2)) - ring(6.9, 0.2, 0.2)
    )
    # The four braces prop the sleeve's sloping lower corners far away from
    # the central bore. Each has a short narrow neck for side cutters.
    for sx in (-1, 1):
        for sy in (-1, 1):

            def section(x, y, z, w, t):
                return slab(sx * x, sy * y, z, w, t, 0.16)

            foot = section(11, 13, 0.24, 8, 8)
            root = section(10.5, 12.4, 2.8, 4.4, 4.4)
            head = section(5.45, 9.8, 18.85, 3.65, 3.28)
            tie = section(5.1, 8.95, 20.12, 2.15, 0.87)
            base += (
                mf.Manifold.batch_hull([foot, root])
                + mf.Manifold.batch_hull([root, head])
                + mf.Manifold.batch_hull([head, tie])
                + slab(sx * 5.1, sy * 8.95, 20.15, 2.15, 0.87, 1.95)
            )
    return base


def slab(x, y, z, dx, dy, h):
    return mf.Manifold.cube((dx, dy, h), True).translate((x, y, z + h / 2))


def ring(r, h, z):
    return mf.Manifold.cylinder(h + 0.2, r, r, 144).translate((0, 0, z - 0.1))


if __name__ == "__main__":
    prepare(Path(sys.argv[1]))
