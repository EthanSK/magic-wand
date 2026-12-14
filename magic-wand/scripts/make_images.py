#!/usr/bin/env python3
"""Package the fitted Wand render for the Dock, Debug and website.
Run python3 scripts/make_images.py with Pillow and the vendored web fonts.
Only changes to the scene require rerunning scripts/render_icon.py in Blender.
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
NIGHT = "#081928"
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
    glow = Image.new("RGBA", image.size)
    ImageDraw.Draw(glow).ellipse((710, 52, 1140, 525), fill=DISPLAY["mouse"] + "80")
    image.alpha_composite(glow.filter(ImageFilter.GaussianBlur(135)))
    # Composite the grid before flattening to RGB so the dots stay subtle.
    grid = Image.new("RGBA", image.size)
    dots = ImageDraw.Draw(grid)
    for x in range(30, width, 30):
        for y in range(30, height, 30):
            dots.ellipse((x - 1, y - 1, x + 1, y + 1), fill=(255, 255, 255, 18))
    image.alpha_composite(grid)
    image.alpha_composite(draw_mark(378), (754, 126))
    draw = ImageDraw.Draw(image)
    title = font("big-shoulders-display.woff2", 136, 800)
    body = font("atkinson-hyperlegible-next.woff2", 32, 600)
    small = font("atkinson-hyperlegible-mono.woff2", 24, 500)
    draw.text((72, 139), MANIFEST["name"], font=title, fill="#f2f8ff")
    # The original three-button tagline describes the Puck demo. The card
    # now pictures the four-key build, so use the shared description of motion.
    tagline = MANIFEST["summary"].partition(". ")[0].rstrip(".") + "."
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
        draw.text((76, 321 + index * 46), text, font=body, fill="#d6e8f8")
    draw.text((76, 525), MANIFEST["site"].removeprefix("https://").rstrip("/"), font=small, fill="#8bc7ea")
    return image.convert("RGB")


def main() -> None:
    # Keep the sRGB pixels but exclude Blender session paths, EXIF and render
    # timestamps from the published artwork and every derived size.
    with Image.open(MASTER) as source:
        if source.mode != "RGB" or source.width != source.height or source.width < 1024:
            raise ValueError("Expected a square RGB Wand render of at least 1024 pixels")
        pixels = source.copy()
    if pixels.info:
        pixels.info.clear()
        pixels.save(MASTER, optimize=True)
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
