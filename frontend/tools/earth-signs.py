"""Builds what the earth of the landing page can read and write (src/components/home/earth/): matisse.webp, a sheet with pictures of the
signs it uses, set in EVA Matisse EB (owner, 26 December 2026), matisse.ts, which sign stands where, and lands.ts, the names of the
countries and oceans and where they lie.

EVA Matisse EB of Fontworks is the owner's own licensed copy, installed on the owner's PC. Only pictures of the signs in use leave that PC:
the font file is never copied, converted or put into this repository. Whoever builds this again needs the font installed; without it the
sheet that is here stays as it is. The countries: Natural Earth 1:50m (public domain, naturalearthdata.com).

    python tools/earth-signs.py <ne_50m_admin_0_countries.geojson>        (needs pillow and numpy)

The names are for reading, not for borders. Where people disagree about whom a place belongs to, nothing is written.
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

OUT = Path(__file__).resolve().parent.parent / 'src/components/home/earth'
FONT = Path(r'C:\Windows\Fonts\EVA-Matisse_Classic.ttf')
CELL, COLUMNS, FINE = 48, 24, 4
# What an impact is made of, and what runs out from it. The order within a family is by the ink each sign has.
FAMILIES = {'fire': '火灯炎灼焼焦熱燃爆', 'water': '氷水汐泡波海浪潮濤', 'wave': '衝撃波'}
NUMERALS = '壱弐参'
CITIES = ['ロンドン', 'アムステルダム', 'ロサンゼルス', '上海', '大阪', 'シンガポール']
SEAS = {200: '太平洋', 201: '大西洋', 202: 'インド洋', 203: '北極海', 204: '南極海', 205: '地中海'}
SHORT = {'CHN': '中国', 'USA': 'アメリカ', 'KOR': '韓国', 'PRK': '北朝鮮', 'ZAF': '南アフリカ', 'THA': 'タイ', 'MNG': 'モンゴル', 'MLI': 'マリ', 'ATA': '南極', 'COD': 'コンゴ', 'COG': 'コンゴ', 'CAF': '中央アフリカ', 'DOM': 'ドミニカ', 'ARE': 'アラブ首長国'}
SILENT = {'TWN', 'HKG', 'MAC', 'PSX', 'ISR', 'SAH', 'SOL', 'KOS', 'CYN', 'CYP', 'FLK', 'SGS', 'KAS', 'IOT', 'ATF', 'HMD'}
# Crimea, Kashmir and the Himalaya east of Bhutan: west, south, east, north.
QUIET = [(32, 44, 37, 47), (72, 31, 81, 38), (91, 26, 98, 30), (33, 29, 37, 34)]


def lands(path):
    """The country (1 to 199) or ocean (200 and up) of each square degree, row by row from the north."""
    fine = 6
    canvas = Image.new('L', (360 * fine, 180 * fine))
    draw = ImageDraw.Draw(canvas)
    names = ['']
    at = lambda ring: [((x + 180) * fine, (90 - y) * fine) for x, y in ring]
    shapes = []
    for feature in json.loads(Path(path).read_text(encoding='utf-8'))['features']:
        p, g = feature['properties'], feature['geometry']
        code, name = p['ADM0_A3'], SHORT.get(p['ADM0_A3'], p.get('NAME_JA') or '')
        polygons = g['coordinates'] if g['type'] == 'MultiPolygon' else [g['coordinates']]
        shown = name and code not in SILENT and '領' not in name and len(name) <= 10
        shapes.append((name if shown else '', polygons))
    ids = {}
    for name, polygons in shapes:
        if name and name not in ids:
            ids[name] = len(names)
            names.append(name)
    for name, polygons in shapes:
        for polygon in polygons:
            draw.polygon(at(polygon[0]), fill=ids.get(name, 255))
    big = np.asarray(canvas)
    out = np.zeros((180, 360), int)
    for y in range(180):
        for x in range(360):
            here = big[y * fine:(y + 1) * fine, x * fine:(x + 1) * fine]
            here = here[here > 0]
            out[y, x] = np.bincount(here).argmax() if here.size else 0
    # A coast of the picture is not the coast of the dots: the names reach two degrees into the water.
    for _ in range(2):
        grown = out.copy()
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
            other = np.roll(out, (dy, dx), (0, 1))
            grown = np.where(grown == 0, other, grown)
        out = grown
    sea = np.zeros((180, 360), int)
    for y in range(180):
        lat = 89.5 - y
        for x in range(360):
            lon = x - 179.5
            sea[y, x] = (203 if lat > 72 else 204 if lat < -58 else 205 if 31 < lat < 44 and -4 < lon < 35
                         else 202 if 24 <= lon < 98 and lat < 24 or 98 <= lon < 125 and lat < -12
                         else 0 if 98 <= lon < 132 and lat < 42 and lat >= -12 or 127 <= lon < 142 and lat >= 33
                         else 201 if -62 < lon < 24 and lat > -58 or -98 < lon <= -62 and 18 < lat and lon > -80 or -70 < lon <= -62
                         else 200 if lon >= 125 or lon < -80 or lon <= -70 and lat < 8 else 0)
    for west, south, east, north in QUIET:
        out[90 - north:90 - south, west + 180:east + 180] = 255
    return names, np.where(out == 255, 0, out), sea


def runs(row):
    text, start = [], 0
    for i in range(1, 361):
        if i == 360 or row[i] != row[start]:
            text.append(f'{base36(int(row[start]))}:{base36(i - start)}')
            start = i
    return '.'.join(text)


def base36(n):
    signs = '0123456789abcdefghijklmnopqrstuvwxyz'
    return (base36(n // 36) if n >= 36 else '') + signs[n % 36]


names, country, sea = lands(sys.argv[1])
words = [name for name in names if name] + list(SEAS.values()) + CITIES
listed = ''.join(dict.fromkeys(''.join(FAMILIES.values()) + '・' + ''.join(sorted(set(''.join(words))))))
assert len(set(listed)) == len(listed)
face = ImageFont.truetype(str(FONT), round(CELL * FINE * 1.02))
rows = -(-len(listed) // COLUMNS)
sheet = Image.new('L', (COLUMNS * CELL, (rows + 3) * CELL))


def picture(sign, side, size):
    """One sign in a square, its foot at 0.875 of the height."""
    big = Image.new('L', (side * FINE, side * FINE))
    font = face if size == CELL else ImageFont.truetype(str(FONT), round(side * FINE * 0.9))
    ImageDraw.Draw(big).text((side * FINE / 2, side * FINE * (0.875 if size == CELL else 0.86)), sign, font=font, fill=255, anchor='ms')
    return big.resize((side, side), Image.LANCZOS)


ink, room = {}, []
for i, sign in enumerate(listed):
    small = picture(sign, CELL, CELL)
    sheet.paste(small, (i % COLUMNS * CELL, i // COLUMNS * CELL))
    ink[sign] = np.asarray(small).mean()
    left, _, right, _ = small.point(lambda v: 255 if v > 40 else 0).getbbox()
    room.append((round(left / CELL * 100), round((right - left) / CELL * 100)))
for i, sign in enumerate(NUMERALS):
    sheet.paste(picture(sign, 3 * CELL, 3 * CELL), (i * 3 * CELL, rows * CELL))
Image.merge('LA', (Image.new('L', sheet.size, 255), sheet)).convert('RGBA').save(OUT / 'matisse.webp', quality=1, alpha_quality=70, method=6)

ordered = {name: signs if name == 'wave' else ''.join(sorted(signs, key=lambda sign: ink[sign])) for name, signs in FAMILIES.items()}
lines = lambda text: '\n'.join(f"  '{text[i:i + 150]}'," for i in range(0, len(text), 150))
(OUT / 'matisse.ts').write_text(f"""/**
 * Which sign stands where in matisse.webp: pictures of the few signs the earth writes with, set in EVA Matisse EB (owner's licence, 26
 * December 2026). Written by tools/earth-signs.py, not by hand. The font itself is not here and must not be put here.
 */
export const SIGNS = '{listed}'
export const [CELL, COLUMNS, ROWS] = [{CELL}, {COLUMNS}, {rows}]
/** Of each sign: where its ink begins and how wide it is, in hundredths of its square. */
export const ROOM = [{', '.join(f'{a}, {b}' for a, b in room)}]
/** By the ink each sign has, from little to much; the last is a word and stands in its order. */
export const FIRE = '{ordered['fire']}'
export const WATER = '{ordered['water']}'
export const WAVE = '{ordered['wave']}'
/** 壱 弐 参, three squares high each, under the others. */
export const NUMERALS = 3
""", encoding='utf-8', newline='\n')
table = ','.join(runs(np.where(country[y] > 0, country[y], 0)) for y in range(180))
water = ','.join(runs(sea[y]) for y in range(180))
(OUT / 'lands.ts').write_text(f"""/**
 * What the earth can read where its band passes: the names of the countries and oceans, in Japanese, and the square degrees they lie on.
 * From Natural Earth 1:50m (public domain, naturalearthdata.com) by tools/earth-signs.py, not by hand. For reading, not for borders:
 * where people disagree about whom a place belongs to, nothing is written.
 */
export const LANDS = {json.dumps(names, ensure_ascii=False)}
export const SEAS: Record<number, string> = {json.dumps(SEAS, ensure_ascii=False)}
/** Rows from the north; a row is runs of "which name : how many degrees" in base 36 from 180 degrees west. */
const COUNTRIES = [
{lines(table)}
].join('')
const OCEANS = [
{lines(water)}
].join('')

/** For each square degree two numbers: its country or 0, and its ocean or 0. */
export function readable(land: Uint8Array): Uint8Array {{
  const out = new Uint8Array(360 * 180 * 2)
  ;[COUNTRIES, OCEANS].forEach((text, part) => text.split(',').forEach((row, y) => {{
    let x = 0
    for (const run of row.split('.')) {{
      const [id, long] = run.split(':').map((value) => parseInt(value, 36)) as [number, number]
      for (const end = x + long; x < end; x++) if (Boolean(land[y * 360 + x]) === !part) out[(y * 360 + x) * 2 + part] = id
    }}
  }}))
  return out
}}
""", encoding='utf-8', newline='\n')
print(len(listed), 'signs,', len(names) - 1, 'countries;', *(f'{f} {(OUT / f).stat().st_size}' for f in ('matisse.webp', 'matisse.ts', 'lands.ts')))
print(ordered)
