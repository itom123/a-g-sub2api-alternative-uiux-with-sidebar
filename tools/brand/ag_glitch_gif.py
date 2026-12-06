"""Render the glitching AG mark as looping GIFs (owner, 6 December 2026).

Same mark, geometry and frames as frontend/src/components/brand (agMark.ts, AgGlitchMark.vue, glitchClock.ts): the AG
STUDIO glyphs with no tile; a burst of slice (bands slip sideways with coral and teal ghosts), one blink to outlines,
ASCII frames where A and g become ~!@#$%^ under a teal scanline, a slip back, and rest. The background is transparent,
so the mark sits on whatever is behind it; GIF transparency is all-or-nothing, so each file is smoothed against the
background it is made for:

    frontend/public/ag-glitch.gif       dark glyphs, for light backgrounds
    frontend/public/ag-glitch-dark.gif  light glyphs, for dark backgrounds

    python tools/brand/ag_glitch_gif.py [--width 320]
"""
import argparse
import math
import re
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[2]
MARK = (ROOT / "frontend" / "src" / "components" / "brand" / "agMark.ts").read_text(encoding="utf-8")
WIDTH = float(re.search(r"AG_MARK_WIDTH = ([\d.]+)", MARK).group(1))
HEIGHT = 100.0
PATHS = [re.search(rf"{name} = '([^']+)'", MARK).group(1) for name in ("AG_MARK_A", "AG_MARK_G")]
SEATS = [(51, 52), (149, 50)]
PAD = 12
BANDS = [(-PAD, 34), (34, 56), (56, HEIGHT + PAD)]
SLICE = [9, -14, 5]
SLICE_BACK = [-7, 11, -3]
SIGNS = "~!@#$%^"
CORAL, TEAL = (232, 74, 95), (42, 157, 143)
# (phase, ms) as in glitchClock.ts, then a rest; the GIF loops forever.
FRAMES = [("rest", 2200), ("slice", 70), ("invert", 50), ("ascii", 70), ("ascii", 70), ("ascii", 70), ("ascii", 70), ("slice-back", 70), ("ascii", 60), ("slice", 60), ("rest", 900)]
S = 6  # supersampling


def polygon(path: str) -> list[tuple[float, float]]:
    """The mark's paths use only M, L, C and Z; curves are flattened into 24 steps."""
    points: list[tuple[float, float]] = []
    tokens = re.findall(r"[MLCZ]|-?[\d.]+", path)
    i, cur = 0, (0.0, 0.0)
    while i < len(tokens):
        op = tokens[i]; i += 1
        if op in "ML":
            cur = (float(tokens[i]), float(tokens[i + 1])); i += 2
            points.append(cur)
        elif op == "C":
            c1 = (float(tokens[i]), float(tokens[i + 1])); c2 = (float(tokens[i + 2]), float(tokens[i + 3])); end = (float(tokens[i + 4]), float(tokens[i + 5])); i += 6
            for step in range(1, 25):
                t = step / 24
                u = 1 - t
                points.append((u**3 * cur[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t**3 * end[0], u**3 * cur[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t**3 * end[1]))
            cur = end
    return points


SHAPES = [polygon(path) for path in PATHS]


def sign(tick: int, seat: int) -> str:
    n = abs(math.sin((tick + 1) * 12.9898 + seat * 78.233) * 43758.5453)
    return SIGNS[int((n - math.floor(n)) * len(SIGNS))]


def to_px(x: float, y: float) -> tuple[float, float]:
    return ((x + PAD) * S, (y + PAD) * S)


def glyph_layer(size, colour, dx=0.0, outline=False):
    layer = Image.new("RGBA", size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(layer)
    for shape in SHAPES:
        pts = [to_px(x + dx, y) for x, y in shape]
        if outline:
            draw.line(pts + [pts[0]], fill=colour + (255,), width=3 * S, joint="curve")
        else:
            draw.polygon(pts, fill=colour + (255,))
    return layer


def frame(phase: str, tick: int, ink, matte, font) -> Image.Image:
    size = (round((WIDTH + PAD * 2) * S), round((HEIGHT + PAD * 2) * S))
    img = Image.new("RGBA", size, matte + (255,))
    if phase == "ascii":
        draw = ImageDraw.Draw(img)
        for seat, (cx, cy) in enumerate(SEATS):
            draw.text(to_px(cx, cy), sign(tick, seat), font=font, fill=ink, anchor="mm")
        y = 10 + (tick % 5) * 18
        scan = Image.new("RGBA", size, (0, 0, 0, 0))
        ImageDraw.Draw(scan).rectangle([0, to_px(0, y)[1], size[0], to_px(0, y + 4)[1]], fill=TEAL + (178,))
        img = Image.alpha_composite(img, scan)
    elif phase in ("slice", "slice-back"):
        offsets = SLICE if phase == "slice" else SLICE_BACK
        for (top, bottom), dx in zip(BANDS, offsets):
            box = (0, round(to_px(0, top)[1]), size[0], round(to_px(0, bottom)[1]))
            for colour, extra in ((CORAL, -6), (TEAL, 6), (ink, 0)):
                band = glyph_layer(size, colour, dx + extra).crop(box)
                img.alpha_composite(band, (0, box[1]))
    else:
        img = Image.alpha_composite(img, glyph_layer(size, ink, outline=phase == "invert"))
    return img


def render(out: Path, width: int, ink, matte, font) -> None:
    height = round(width * (HEIGHT + PAD * 2) / (WIDTH + PAD * 2))
    rgb = [frame(phase, tick, ink, matte, font).resize((width, height), Image.LANCZOS).convert("RGB") for tick, (phase, _) in enumerate(FRAMES)]
    # One palette for every frame, without dithering (per-frame palettes left coloured fringes); the matte is index 0
    # and transparent.
    sheet = Image.new("RGB", (width * len(rgb), height))
    for index, image in enumerate(rgb):
        sheet.paste(image, (index * width, 0))
    palette = sheet.quantize(colors=63, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    colours = palette.getpalette()[: 63 * 3]
    full = Image.new("P", (1, 1))
    full.putpalette(list(matte) + colours + [0, 0, 0] * (256 - 64))
    frames = []
    for image in rgb:
        indexed = image.quantize(palette=full, dither=Image.Dither.NONE)
        frames.append(indexed)
    frames[0].save(out, save_all=True, append_images=frames[1:], duration=[ms for _, ms in FRAMES], loop=0, disposal=2, transparency=0, optimize=False)
    print(f"{out}: {len(frames)} frames, {width}x{height}, {out.stat().st_size} bytes")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--width", type=int, default=320)
    args = parser.parse_args()
    font_path = next((p for p in ["C:/Windows/Fonts/consolab.ttf", "/System/Library/Fonts/Menlo.ttc", "/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf"] if Path(p).exists()), None)
    font = ImageFont.truetype(font_path, 104 * S) if font_path else ImageFont.load_default()
    public = ROOT / "frontend" / "public"
    render(public / "ag-glitch.gif", args.width, (17, 19, 17), (255, 255, 255), font)
    render(public / "ag-glitch-dark.gif", args.width, (242, 242, 242), (11, 11, 11), font)


if __name__ == "__main__":
    main()
