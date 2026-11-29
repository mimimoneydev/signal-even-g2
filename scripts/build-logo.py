#!/usr/bin/env python3
"""Create the 512x512 Signal logo at 4x and downsample it."""

from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
OUT_DIR = ROOT / "docs" / "brand"
OUT_DIR.mkdir(parents=True, exist_ok=True)

S = 4
SIZE = 512 * S
BG = "#07100C"
PANEL = "#0E1B14"
GREEN = "#9FE870"
GREEN2 = "#5DC98A"
LINE = "#234A33"
WHITE = "#E9F4EC"


def font(size: int, mono: bool = False):
    path = "/System/Library/Fonts/Menlo.ttc" if mono else "/System/Library/Fonts/Helvetica.ttc"
    return ImageFont.truetype(path, size * S)


def draw_logo(transparent: bool = False) -> Image.Image:
    img = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0) if transparent else BG)
    d = ImageDraw.Draw(img)

    if not transparent:
        d.rounded_rectangle((18*S, 18*S, 494*S, 494*S), radius=78*S, fill=PANEL, outline=LINE, width=3*S)

    # Smart-glasses outline behind the mark.
    d.rounded_rectangle((74*S, 176*S, 232*S, 304*S), radius=42*S, outline=GREEN2, width=9*S)
    d.rounded_rectangle((280*S, 176*S, 438*S, 304*S), radius=42*S, outline=GREEN2, width=9*S)
    d.arc((222*S, 214*S, 290*S, 278*S), 200, 340, fill=GREEN2, width=9*S)
    d.line((74*S, 214*S, 40*S, 196*S), fill=GREEN2, width=9*S)
    d.line((438*S, 214*S, 472*S, 196*S), fill=GREEN2, width=9*S)

    # Main S.
    f = font(250, mono=False)
    bbox = d.textbbox((0, 0), "S", font=f, stroke_width=8*S)
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
    d.text(((SIZE - tw)//2 - bbox[0], (SIZE - th)//2 - bbox[1] - 14*S), "S",
           font=f, fill=GREEN, stroke_width=8*S, stroke_fill=GREEN)

    # Signal arcs.
    d.arc((382*S, 86*S, 462*S, 166*S), 210, 330, fill=GREEN, width=8*S)
    d.arc((398*S, 102*S, 446*S, 150*S), 210, 330, fill=GREEN, width=8*S)
    d.ellipse((417*S, 121*S, 429*S, 133*S), fill=GREEN)

    d.text((SIZE//2, 430*S), "SIGNAL", font=font(34, mono=True), fill=WHITE, anchor="mm")

    return img.resize((512, 512), Image.Resampling.LANCZOS)


main = draw_logo(False)
main.save(OUT_DIR / "signal-logo-512.png", "PNG", optimize=True)

transparent = draw_logo(True)
transparent.save(OUT_DIR / "signal-logo-512-transparent.png", "PNG", optimize=True)

print(OUT_DIR / "signal-logo-512.png")
print(OUT_DIR / "signal-logo-512-transparent.png")
