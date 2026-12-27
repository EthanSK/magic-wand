"""Prepare and check the Mac Receiver release. Never handles private key material."""
from __future__ import annotations

import base64
from hashlib import sha256
import json
import os
from pathlib import Path
import plistlib
import re
import sys
from xml.etree import ElementTree

ROOT = Path(__file__).resolve().parents[1]
REPOSITORY = "EthanSK/magic-wand"
RELEASES = f"https://github.com/{REPOSITORY}/releases"
FEED = f"{RELEASES}/latest/download/appcast.xml"
SPARKLE = "{http://www.andymatuschak.org/xml-namespaces/sparkle}"
TAG = re.compile(r"receiver-v(\d+\.\d+\.\d+)-(\d+)")


def require(ok: bool, reason: str) -> None:
    if not ok:
        raise ValueError(reason)


def public_key(text: str) -> str:
    decoded = base64.b64decode(text, validate=True)
    require(len(decoded) == 32 and any(decoded), "Missing or invalid Sparkle public key")
    return text


def options(key: str) -> dict:
    return dict(SUFeedURL=FEED, SUPublicEDKey=public_key(key),
                SUEnableAutomaticChecks=False, SUAutomaticallyUpdate=False,
                SUVerifyUpdateBeforeExtraction=True, SURequireSignedFeed=True, SURequireFeedBundleIdentifier=True)


def version(info: dict) -> tuple[str, str]:
    name = info["CFBundleShortVersionString"]
    build = info["CFBundleVersion"]
    require(info["CFBundleIdentifier"] == "com.ethansk.wand-receiver" and
            info["CFBundleExecutable"] == "WandReceiver" and
            bool(re.fullmatch(r"[0-9]+\.[0-9]+\.[0-9]+", name)) and
            bool(re.fullmatch(r"[1-9][0-9]{0,14}", build)), "Unexpected Receiver identity or version")
    return name, build


def plan(info: dict, releases: list, sha: str) -> dict:
    name, build = version(info)
    require(bool(re.fullmatch("[a-f0-9]{40}", sha)), "Expected the checked commit")
    for item in releases:
        previous = TAG.fullmatch(item["tag_name"])
        if previous:
            require(int(previous[2]) < int(build) and
                    tuple(map(int, previous[1].split("."))) < tuple(map(int, name.split("."))),
                    "Both version and build must advance beyond every previous release or draft")
    tag = f"receiver-v{name}-{build}"
    archive = f"Wand-Receiver-{name}-{build}-arm64.zip"
    return dict(tag=tag, archive=archive, sha=sha, version=name, build=build, feed=FEED,
                url=f"{RELEASES}/download/{tag}/{archive}", minimum=info["LSMinimumSystemVersion"])


def configure(app: Path, key: str) -> None:
    path = app / "Contents/Info.plist"
    info = plistlib.loads(path.read_bytes())
    version(info)
    require(not any(k in info for k in options(key)), "Release-only keys already in the developer plist")
    path.write_bytes(plistlib.dumps({**info, **options(key)}))


def make_feed(manifest: dict, size: int, signature: str) -> ElementTree.ElementTree:
    ElementTree.register_namespace("sparkle", SPARKLE[1:-1])
    rss = ElementTree.Element("rss", version="2.0")
    channel = ElementTree.SubElement(rss, "channel")
    ElementTree.SubElement(channel, "title").text = "Wand Receiver"
    ElementTree.SubElement(channel, SPARKLE + "bundleIdentifier").text = "com.ethansk.wand-receiver"
    item = ElementTree.SubElement(channel, "item")
    ElementTree.SubElement(item, "title").text = manifest["version"]
    for name, field in [("version", "build"), ("shortVersionString", "version"), ("minimumSystemVersion", "minimum")]:
        ElementTree.SubElement(item, SPARKLE + name).text = manifest[field]
    ElementTree.SubElement(item, "enclosure", {"url": manifest["url"], "length": str(size),
                         "type": "application/octet-stream", SPARKLE + "edSignature": signature})
    return ElementTree.ElementTree(rss)


def check_feed(feed: ElementTree.ElementTree, size: int, manifest: dict) -> str:
    require(feed.findtext("./channel/" + SPARKLE + "bundleIdentifier") == "com.ethansk.wand-receiver",
            "Appcast bundle mismatch")
    items = feed.findall("./channel/item")
    require(len(items) == 1, "Expected one current appcast release")
    item = items[0]
    for name, field in [("version", "build"), ("shortVersionString", "version"), ("minimumSystemVersion", "minimum")]:
        require(item.findtext(SPARKLE + name) == manifest[field], "Wrong appcast " + name)
    enclosures = item.findall("enclosure")
    require(len(enclosures) == 1, "Expected a single full archive")
    attributes = enclosures[0].attrib
    require(attributes["url"] == manifest["url"] and
            int(attributes["length"]) == size > 0, "Wrong enclosure URL or size")
    signature = attributes[SPARKLE + "edSignature"]
    require(len(base64.b64decode(signature, validate=True)) == 64, "Missing update signature")
    return signature


def check_bundle(app: Path, manifest: dict, key: str) -> None:
    info = plistlib.loads((app / "Contents/Info.plist").read_bytes())
    require(version(info) == (manifest["version"], manifest["build"]), "Wrong packaged version")
    require(info.get("LSMinimumSystemVersion") == manifest["minimum"], "Deployment target changed")
    require(all(k in info and type(info[k]) is type(v) and info[k] == v for k, v in options(key).items()),
            "Appcast trust or opt-in defaults changed")
    framework = app / "Contents/Frameworks/Sparkle.framework"
    require((framework / "Sparkle").is_file() and (app / "Contents/Resources/LICENSES/Sparkle.txt").is_file(),
            "Sparkle binaries or notice missing")


def main(command: str, path: Path) -> None:
    key = os.environ["SPARKLE_PUBLIC_ED_KEY"]
    public_key(key)
    if command == "configure":
        configure(path, key)
        return
    if command == "plan":
        releases = [r for page in json.loads(path.read_text()) for r in page]
        info = plistlib.loads((ROOT / "receiver/Info.plist").read_bytes())
        manifest = plan(info, releases, os.environ["GITHUB_SHA"])
        manifest["updateKeySHA256"] = sha256(base64.b64decode(key)).hexdigest()
        if any(TAG.fullmatch(r["tag_name"]) and not r["draft"] for r in releases):
            previous = json.loads((path.parent / "previous-release.json").read_text())
            require(previous.get("updateKeySHA256") == manifest["updateKeySHA256"],
                    "The installed public update key changed. Stop and review migration.")
        with Path(os.environ["GITHUB_ENV"]).open("a") as env:
            for field in ["tag", "archive", "build", "version", "feed"]:
                print(f"RECEIVER_{field.upper()}={manifest[field]}", file=env)
        print(json.dumps(manifest, indent=2))
        return
    manifest = json.loads((Path(os.environ["RUNNER_TEMP"]) / "release.json").read_text())
    if command == "feed":
        size = (path / manifest["archive"]).stat().st_size
        feed = make_feed(manifest, size, sys.stdin.read().strip())
        check_feed(feed, size, manifest)
        feed.write(path / "appcast.xml", encoding="utf-8", xml_declaration=True)
    elif command == "check-feed":
        size = (path / manifest["archive"]).stat().st_size
        print(check_feed(ElementTree.parse(path / "appcast.xml"), size, manifest))
    elif command == "check-bundle":
        check_bundle(path, manifest, key)
    elif command == "checksum":
        for filename in (manifest["archive"], "appcast.xml", "release.json"):
            print(sha256((path / filename).read_bytes()).hexdigest(), " " + filename)
    else:
        raise ValueError("Unknown release command")


if __name__ == "__main__":
    main(sys.argv[1], Path(sys.argv[2]))
