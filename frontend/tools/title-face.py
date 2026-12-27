"""Builds the two cuts of the slogans on the earth of the landing page: title.woff2 for the large signs and title-small.woff2, lighter, for
the small words, both in src/components/home/journey.

A Chinese face as near to EVA Matisse EB as an open one comes (owner, 26 December 2026: "actual chinese font that is close to matisse
eva"): Swei B2 Sugar CJK SC (獅尾B2加糖宋體) by Chun Yu Yao, drawn from Source Han Serif, SIL OFL 1.1 (public/fonts/SweiB2Sugar-LICENSE.txt).
Matisse itself is Japanese and has no sign for 绝, 稳, 隐, 转, 发 and sixteen more. Of the open faces measured on some 60 signs this one
comes nearest in ink and in the weight of its level strokes, and it has the same soft corners.

The files hold only the signs of home.journey.* in the Chinese and the English language file, so they stay small. After a new word:

    python tools/title-face.py <SweiB2SugarCJKsc-Black.ttf> <SweiB2SugarCJKsc-SemiBold.ttf>        (needs fonttools and brotli)

titleSigns.ts tells the tests which signs are in them.
"""
import re
import sys
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont

HERE = Path(__file__).resolve().parent.parent
OUT = HERE / 'src/components/home/journey'


def words(language, which):
    text = (HERE / f'src/i18n/locales/{language}/landing.ts').read_text(encoding='utf-8')
    part = text[text.index('journey: {'):]
    return ''.join(re.findall(r"%s: '([^']*)'" % which, part[:part.index('\n    },')])).replace('\\n', '')


def signs_of(which):
    # The comma between two words of a title card is the setter's (cards.ts).
    return ''.join(sorted((set(words('zh', which)) | set(words('en', which).upper()) | ({'、'} if which == 'big' else set())) - {' '}))


def build(source, name, signs, weight):
    font = TTFont(source)
    options = subset.Options()
    options.layout_features = []
    options.hinting = False
    options.notdef_outline = True
    options.name_IDs = []
    cutter = subset.Subsetter(options)
    cutter.populate(unicodes=[ord(sign) for sign in signs] + [32])
    cutter.subset(font)
    missing = set(signs) - {chr(code) for code in font.getBestCmap()}
    assert not missing, missing
    table = font['name']
    table.names = []
    for number, text in {
        0: 'Made from Swei B2 Sugar CJK SC, (c) Chun Yu Yao; Source Han Serif, (c) 2017-2022 Adobe (http://www.adobe.com/)',
        1: 'AG Title', 2: 'Regular', 4: f'AG Title {name}', 6: f'AGTitle-{name}',
        13: 'SIL Open Font License 1.1', 14: 'https://openfontlicense.org',
    }.items():
        table.setName(text, number, 3, 1, 0x409)
    font['OS/2'].usWeightClass = weight
    font.flavor = 'woff2'
    font.save(OUT / f'{name}.woff2')
    print(name, len(signs), 'signs', (OUT / f'{name}.woff2').stat().st_size, 'bytes')


large, small = signs_of('big'), signs_of('small')
build(sys.argv[1], 'title', large, 900)
build(sys.argv[2], 'title-small', small, 600)
quoted = [text.replace('\\', '\\\\').replace("'", "\\'") for text in (large, small)]
(OUT / 'titleSigns.ts').write_text(
    f"/** The signs that are in title.woff2 and title-small.woff2. Written by tools/title-face.py, not by hand. */\nexport const TITLE_SIGNS = {{ big: '{quoted[0]}', small: '{quoted[1]}' }}\n",
    encoding='utf-8', newline='\n')
