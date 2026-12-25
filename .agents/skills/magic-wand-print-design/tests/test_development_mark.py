"""Exercise the two outputs on the same clean solid in the Wand CAD environment."""
from pathlib import Path
import sys
import unittest

import trimesh

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import development_mark as mark


class DevelopmentMark(unittest.TestCase):
    def setUp(self):
        self.blank = mark.mf.Manifold.cube((42, 8, 2)).translate((-21, -4, 0))
        self.args = dict(label="GPT 6.3", center=(0, 0, 2), backing_mm=1.5)

    def test_builds_do_not_share_a_recess(self):
        marked = mark.variant(self.blank, build="development", **self.args)
        plain = mark.variant(self.blank, build="manufacturer", **self.args)
        self.assertIs(plain, self.blank)
        self.assertEqual(plain.num_tri(), 12)
        recess = plain - marked
        self.assertGreater(recess.volume(), 0)
        self.assertAlmostEqual(recess.bounding_box()[2], 1.6)
        self.assertEqual(len(recess.decompose()), 6)  # Includes the decimal.
        self.assertEqual((marked - plain).volume(), 0)

    def test_welded_edges(self):
        for label in [*mark._GLYPHS, "Opus 5.6 R000", "GPT6.3 R000"]:
            with self.subTest(label=label):
                args = dict(self.args, label=label)
                part = mark.variant(self.blank, build="development", **args)
                mesh = part.to_mesh()
                self.assertTrue(trimesh.Trimesh(mesh.vert_properties[:, :3],
                                               mesh.tri_verts).is_volume)

    def test_reject_incomplete_and_unsupported_cuts(self):
        for change in (dict(center=(20, 0, 2)), dict(center=(0, 0, 2.1)),
                       dict(center=(0, 0, 1.9)), dict(backing_mm=1.8),
                       dict(depth=-.2), dict(label=""), dict(label="?"),
                       dict(build="unspecified")):
            with self.subTest(change=change), self.assertRaises(ValueError):
                args = {**self.args, "build": "development", **change}
                mark.variant(self.blank, **args)


if __name__ == "__main__":
    unittest.main()
