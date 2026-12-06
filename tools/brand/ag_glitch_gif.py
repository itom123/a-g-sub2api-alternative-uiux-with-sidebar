"""Render the glitching AG mark as a looping GIF (owner, 6 December 2026).

Same geometry and frame list as frontend/src/components/brand (AgGlitchMark.vue, glitchClock.ts): the logo's A and G
on an ink square; a burst of slice (bands slip sideways with coral and teal ghosts), one inverted blink, ASCII frames
where A and G become ~!@#$%^ signs under a teal scanline, a slip back, and rest. Output: frontend/public/ag-glitch.gif.

    python tools/brand/ag_glitch_gif.py [--size 256] [--out frontend/public/ag-glitch.gif]
"""
import argparse
import math
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

A = [(58, 356), (96, 164), (224, 164), (264, 356), (186, 356), (176, 342), (144, 342), (138, 356)]
G = [(288, 164), (454, 164), (454, 223), (349, 223), (349, 297), (396, 297), (396, 274), (375, 274), (375, 239), (454, 239), (454, 356), (288, 356)]
BANDS = [(0, 236), (236, 290), (290, 512)]
SLICE = [22, -34, 12]
SLICE_BACK = [-16, 26, -8]
SIGNS = "~!@#$%^"
INK, PAPER = (0, 0, 0), (255, 255, 255)
CORAL, TEAL = (232, 74, 95), (42, 157, 143)
# (phase, ms) as in glitchClock.ts, then a rest; the GIF loops forever.
FRAMES = [("rest", 2200), ("slice", 70), ("invert", 50), ("ascii", 70), ("ascii", 70), ("ascii", 70), ("ascii", 70), ("slice-back", 70), ("ascii", 60), ("slice", 60), ("rest", 900)]
S = 4  # supersampling: drawn at 2048 and scaled down for clean edges


def sign(tick: int, seat: int) -> str:
    n = abs(math.sin((tick + 1) * 12.9898 + seat * 78.233) * 43758.5453)
    return SIGNS[int((n - math.floor(n)) * len(SIGNS))]


def glyphs(colour, offset=(0, 0)):
    layer = Image.new("RGBA", (512 * S, 512 * S), (0, 0, 0, 0))
    draw = ImageDraw.Draw(layer)
    for shape in (A, G):
        draw.polygon([((x + offset[0]) * S, (y + offset[1]) * S) for x, y in shape], fill=colour + (255,))
    return layer


def frame(phase: str, tick: int, font) -> Image.Image:
    bg, fg = (PAPER, INK) if phase == "invert" else (INK, PAPER)
    img = Image.new("RGBA", (512 * S, 512 * S), bg + (255,))
    draw = ImageDraw.Draw(img)
    if phase == "invert":
        draw.rectangle([0, 0, 512 * S - 1, 512 * S - 1], outline=INK, width=24 * S)
    if phase == "ascii":
        for seat, cx in enumerate((161, 371)):
            draw.text((cx * S, 262 * S), sign(tick, seat), font=font, fill=fg, anchor="mm")
        y = 160 + (tick % 5) * 40
        scan = Image.new("RGBA", img.size, (0, 0, 0, 0))
        ImageDraw.Draw(scan).rectangle([0, y * S, 512 * S, (y + 10) * S], fill=TEAL + (153,))
        img = Image.alpha_composite(img, scan)
    elif phase in ("slice", "slice-back"):
        offsets = SLICE if phase == "slice" else SLICE_BACK
        for (top, bottom), dx in zip(BANDS, offsets):
            for colour, extra in ((CORAL, -14), (TEAL, 14), (fg, 0)):
                layer = glyphs(colour, (dx + extra, 0)).crop((0, top * S, 512 * S, bottom * S))
                img.alpha_composite(layer, (0, top * S))
    else:
        img = Image.alpha_composite(img, glyphs(fg))
    return img


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--size", type=int, default=256)
    parser.add_argument("--out", default=str(Path(__file__).resolve().parents[2] / "frontend" / "public" / "ag-glitch.gif"))
    args = parser.parse_args()
    font_path = next((p for p in ["C:/Windows/Fonts/consolab.ttf", "/System/Library/Fonts/Menlo.ttc", "/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf"] if Path(p).exists()), None)
    font = ImageFont.truetype(font_path, 250 * S) if font_path else ImageFont.load_default()
    rgb = [frame(phase, tick, font).resize((args.size, args.size), Image.LANCZOS).convert("RGB") for tick, (phase, _) in enumerate(FRAMES)]
    durations = [ms for _, ms in FRAMES]
    # One palette for every frame, taken from all of them, without dithering: per-frame palettes left coloured fringes.
    sheet = Image.new("RGB", (args.size * len(rgb), args.size))
    for index, image in enumerate(rgb):
        sheet.paste(image, (index * args.size, 0))
    palette = sheet.quantize(colors=48, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    images = [image.quantize(palette=palette, dither=Image.Dither.NONE) for image in rgb]
    images[0].save(args.out, save_all=True, append_images=images[1:], duration=durations, loop=0, disposal=2, optimize=True)
    print(f"{args.out}: {len(images)} frames, {Path(args.out).stat().st_size} bytes")


if __name__ == "__main__":
    main()
