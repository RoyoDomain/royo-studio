#!/usr/bin/env python3
# Makes pdffonts.js: the app's own fonts as TrueType plus letter widths, so board PDFs keep the same look
# and stay sharp. Run once after changing a font:  python3 tools/pdffonts.py   (needs fontTools, brotli, reportlab)
import base64, io, json, os
from fontTools.ttLib import TTFont
from reportlab.pdfbase import _fontdata
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
CODES = range(32, 256)
def uni(c):
    try: return ord(bytes([c]).decode('cp1252'))
    except UnicodeDecodeError: return None
out = {}
for key, file, name in [('SG', 'space-grotesk-latin-400-normal', 'SpaceGrotesk-Regular'), ('SGB', 'space-grotesk-latin-700-normal', 'SpaceGrotesk-Bold'),
                        ('SM', 'space-mono-latin-400-normal', 'SpaceMono-Regular'), ('SMB', 'space-mono-latin-700-normal', 'SpaceMono-Bold')]:
    f = TTFont(os.path.join(root, 'fonts', file + '.woff2')); f.flavor = None
    assert 'glyf' in f, 'not a TrueType font'
    b = io.BytesIO(); f.save(b)
    k = 1000 / f['head'].unitsPerEm; cmap = f.getBestCmap(); hmtx = f['hmtx']
    w = [round(hmtx[cmap[uni(c)]][0] * k) if uni(c) in cmap else 0 for c in CODES]
    h = f['head']; asc = f['hhea'].ascent; desc = f['hhea'].descent; cap = getattr(f['OS/2'], 'sCapHeight', asc)
    out[key] = {'name': name, 'w': w, 'bbox': [round(v * k) for v in (h.xMin, h.yMin, h.xMax, h.yMax)], 'asc': round(asc * k), 'desc': round(desc * k), 'cap': round(cap * k), 'ttf': base64.b64encode(b.getvalue()).decode()}
for key, name in [('TR', 'Times-Roman'), ('TB', 'Times-Bold'), ('TI', 'Times-Italic'), ('TBI', 'Times-BoldItalic')]:
    table = _fontdata.widthsByFontGlyph[name]; enc = _fontdata.encodings['WinAnsiEncoding']
    out[key] = {'name': name, 'w': [table.get(enc[c], 0) if enc[c] else 0 for c in CODES]}
with open(os.path.join(root, 'pdffonts.js'), 'w') as fh:
    fh.write('// Made by tools/pdffonts.py. Space Grotesk and Space Mono: SIL Open Font Licence 1.1 (see fonts/).\n')
    fh.write('export const FONTS = ' + json.dumps(out, separators=(',', ':')) + ';\n')
for k, v in out.items(): print(k, v['name'], sum(1 for x in v['w'] if x), len(v.get('ttf', '')))
