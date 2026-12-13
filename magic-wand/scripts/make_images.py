#!/usr/bin/env python3
"""Package the single Wand artwork master for the Dock, Debug and website.
Run python3 scripts/make_images.py with Pillow and the vendored web fonts.
"""
from __future__ import annotations

import base64
import io
import json
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

sys.path.insert(0, str(Path(__file__).resolve().parent))
from paths import ROOT, REPOSITORY, DOCS
MANIFEST = json.loads((ROOT / "wand.json").read_text())
NIGHT = "#1f173d"
DISPLAY = {light["mode"]: light["display"] for light in MANIFEST["lights"]}
MASTER = ROOT / "receiver" / "WandArtwork.png"


def draw_mark(size: int, *, dock: bool = False) -> Image.Image:
    # The master is full bleed. Match the inset of macOS application icons
    # while letting the small favicon occupy its entire available square.
    side = round(size * .81) if dock else size
    with Image.open(MASTER) as source:
        assert source.width == source.height and source.width >= 1024
        art = source.convert("RGB").resize((side, side), Image.Resampling.LANCZOS)
    mask = Image.new("L", (side * 3, side * 3))
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, side * 3 - 1, side * 3 - 1),
                                          radius=side * .67, fill=255)
    art.putalpha(mask.resize((side, side), Image.Resampling.LANCZOS))
    if not dock:
        return art
    canvas = Image.new("RGBA", (size, size))
    pad = (size - side) // 2
    canvas.alpha_composite(art, (pad, pad))
    return canvas


def mark_svg() -> str:
    # Self-contained for browsers that block external resources in SVG favicons.
    data = io.BytesIO()
    draw_mark(96).save(data, format="PNG", optimize=True)
    payload = base64.b64encode(data.getvalue()).decode("ascii")
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96">'
            f'<title>Magic Wand</title><image width="96" height="96" '
            f'href="data:image/png;base64,{payload}"/></svg>\n')


def font(name: str, size: int, weight: int) -> ImageFont.FreeTypeFont:
    face = ImageFont.truetype(str(DOCS / "fonts" / name), size)
    try:
        face.set_variation_by_axes([weight])
    except OSError:
        pass
    return face


def social_card() -> Image.Image:
    width, height = 1200, 630
    image = Image.new("RGBA", (width, height), NIGHT)
    glow = Image.new("RGBA", image.size, (0, 0, 0, 0))
    ImageDraw.Draw(glow).ellipse((760, 70, 1100, 410), fill=DISPLAY["mouse"] + "90")
    image.alpha_composite(glow.filter(ImageFilter.GaussianBlur(70)))
    draw = ImageDraw.Draw(image)
    # Dot grid, as on the demo stage.
    for x in range(30, width, 30):
        for y in range(30, height, 30):
            draw.ellipse((x - 1, y - 1, x + 1, y + 1), fill=(255, 255, 255, 18))
    image.alpha_composite(draw_mark(340), (794, 144))
    title = font("big-shoulders-display.woff2", 168, 800)
    body = font("atkinson-hyperlegible-next.woff2", 34, 600)
    small = font("atkinson-hyperlegible-mono.woff2", 24, 500)
    draw.text((72, 132), "Magic Wand", font=title, fill="#f2eff9")
    tagline = MANIFEST["tagline"]
    words, lines, line = tagline.split(), [], ""
    for word in words:
        trial = (line + " " + word).strip()
        if draw.textlength(trial, font=body) > 640:
            lines.append(line)
            line = word
        else:
            line = trial
    lines.append(line)
    for index, text in enumerate(lines):
        draw.text((76, 342 + index * 46), text, font=body, fill="#f2eff9")
    draw.text((76, 540), "ethansk.github.io/magic-wand", font=small, fill="#aea7cf")
    return image.convert("RGB")


def main() -> None:
    (DOCS / "assets").mkdir(exist_ok=True)
    (DOCS / "icon.svg").write_text(mark_svg())
    for size in (32, 180, 192, 512):
        draw_mark(size).save(DOCS / "assets" / f"icon-{size}.png", optimize=True)
    social_card().save(DOCS / "assets" / "social.png", optimize=True)
    (ROOT / "hardware/xiao-wand-dashboard/mark.png").write_bytes((DOCS / "assets/icon-192.png").read_bytes())
    draw_mark(1024, dock=True).save(ROOT / "receiver" / "AppIcon.icns", format="ICNS")
    print("Wrote docs/icon.svg, docs/assets/icon-{32,180,192,512}.png docs/assets/social.png and receiver/AppIcon.icns")


if __name__ == "__main__":
    main()
