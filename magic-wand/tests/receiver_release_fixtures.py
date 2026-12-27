"""Metadata fixtures only, without signing keys, app launches or remote operations."""
from __future__ import annotations

import base64
from pathlib import Path
import plistlib
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import receiver_release as release


class ReleaseTests(unittest.TestCase):
    def setUp(self):
        self.info = plistlib.loads((ROOT / "receiver/Info.plist").read_bytes())
        self.sha = "a" * 40
        self.target = release.plan(self.info, [], self.sha)

    def test_opt_in(self):
        self.assertFalse(any(key.startswith("SU") for key in self.info))
        for invalid in ["", "broken", base64.b64encode(bytes(32)).decode()]:
            with self.assertRaises(ValueError):
                release.options(invalid)
        opts = release.options(base64.b64encode(bytes(range(32))).decode())
        self.assertTrue(opts["SUFeedURL"].startswith("https://"))
        for key in ["SUEnableAutomaticChecks", "SUAutomaticallyUpdate"]:
            self.assertIs(opts[key], False)
        for key in ["SUVerifyUpdateBeforeExtraction", "SURequireSignedFeed", "SURequireFeedBundleIdentifier"]:
            self.assertIs(opts[key], True)

    def test_identity_and_advance(self):
        for key, value in [("CFBundleIdentifier", "other"), ("CFBundleVersion", "1.01"),
                           ("CFBundleShortVersionString", "tag-with-slash/")]:
            with self.assertRaises(ValueError):
                release.plan({**self.info, key: value}, [], self.sha)
        with self.assertRaises(ValueError):
            release.plan(self.info, [], "short")
        for tag in [self.target["tag"], "receiver-v999.0.0-1", "receiver-v0.0.1-900000000"]:
            with self.assertRaises(ValueError):
                release.plan(self.info, [{"tag_name": tag}], self.sha)
        self.assertEqual(self.target["sha"], self.sha)
        self.assertIn("/download/" + self.target["tag"] + "/", self.target["url"])

    def test_enclosure(self):
        # Deliberate non-cryptographic stand-ins. Hosted release verifies both
        # actual signatures via Sparkle before creating a draft.
        signature = base64.b64encode(bytes(range(64))).decode()
        feed = release.make_feed(self.target, 8, signature)
        self.assertEqual(release.check_feed(feed, 8, self.target), signature)
        with self.assertRaises(ValueError):
            release.check_feed(feed, 9, self.target)
        for key in ["version", "build", "minimum", "url"]:
            with self.assertRaises(ValueError):
                release.check_feed(feed, 8, {**self.target, key: "invalid"})
        with self.assertRaises(ValueError):
            release.check_feed(release.make_feed(self.target, 8, ""), 8, self.target)
        feed.find("./channel/" + release.SPARKLE + "bundleIdentifier").text = "wrong"
        with self.assertRaises(ValueError):
            release.check_feed(feed, 8, self.target)


if __name__ == "__main__":
    unittest.main()
