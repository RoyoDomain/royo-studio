// A small Excel (.xlsx) writer with formulas and styles, and a multi-file ZIP writer.
const enc = new TextEncoder();
const CRC = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc32 = b => { let c = ~0; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return ~c >>> 0; };

async function deflate(bytes) {
  if (typeof CompressionStream === 'undefined') return null;
  try { const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw')); return new Uint8Array(await new Response(stream).arrayBuffer()); }
  catch { return null; }
}
// files: [{path, data: string | Uint8Array | Blob}] → Uint8Array of a ZIP archive
export async function zipFiles(files, onProgress) {
  const parts = [], central = []; let at = 0;
  const now = new Date(), time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1), date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const rec = (size, fields) => { const v = new DataView(new ArrayBuffer(size)); for (const [p, len, val] of fields) len === 4 ? v.setUint32(p, val, true) : v.setUint16(p, val, true); return new Uint8Array(v.buffer); };
  let done = 0;
  for (const f of files) {
    const name = enc.encode(f.path), raw = typeof f.data === 'string' ? enc.encode(f.data) : f.data instanceof Blob ? new Uint8Array(await f.data.arrayBuffer()) : f.data;
    const crc = crc32(raw), packed = /\.(jpg|jpeg|png|mp4|webm|zip|xlsx)$/i.test(f.path) ? null : await deflate(raw), use = packed && packed.length < raw.length, body = use ? packed : raw, method = use ? 8 : 0;
    const common = p => [[p, 2, 20], [p + 2, 2, 0x800], [p + 4, 2, method], [p + 6, 2, time], [p + 8, 2, date], [p + 10, 4, crc], [p + 14, 4, body.length], [p + 18, 4, raw.length], [p + 22, 2, name.length]];
    const local = rec(30, [[0, 4, 0x04034b50], ...common(4)]);
    central.push(rec(46, [[0, 4, 0x02014b50], [4, 2, 20], ...common(6), [42, 4, at]]), name);
    parts.push(local, name, body); at += local.length + name.length + body.length;
    onProgress?.(++done / files.length);
  }
  const size = central.reduce((a, b) => a + b.length, 0), end = rec(22, [[0, 4, 0x06054b50], [8, 2, files.length], [10, 2, files.length], [12, 4, size], [16, 4, at]]);
  const all = new Uint8Array(at + size + 22); let o = 0; for (const b of [...parts, ...central, end]) { all.set(b, o); o += b.length; }
  return all;
}

// ---------- xlsx ----------
const esc = t => String(t).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const colName = i => { let s = ''; for (i++; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s; return s; };

// ----- the look: dark ink bands, one red accent, quiet striped tables -----
const INK = 'FF14181F', ACCENT = 'FFD71921', SOFT = 'FF5D6672', RULE = 'FFD9DDE3', PANEL = 'FFF3F4F6', STRIPE = 'FFF8F9FA', GROUP = 'FFE4E7EB', INPUT = 'FFFFF8DB', WHITE = 'FFFFFFFF';
const NUMFMT = { general: 0, int: 3, num: 4, money: 164, pct: 165 };
// name → { n: number format, f: [size, colour, bold], bg, b: border, h: align, wrap, indent }
const STYLES = { base: {} };
const style = (name, q) => { STYLES[name] = q; };
// table body cells come plain and striped
for (const [name, q] of Object.entries({ text: { wrap: true, indent: 1 }, mid: { h: 'center' }, int: { n: 'int' }, num: { n: 'num' }, money: { n: 'money' }, pct: { n: 'pct' }, strong: { f: [10, INK, true], wrap: true, indent: 1 } })) {
  const body = { f: [10, INK], b: 'line', ...q }; style(name, body); style(name + 'Z', { ...body, bg: STRIPE });
}
for (const [name, n] of [['edit', 'num'], ['editInt', 'int'], ['editMoney', 'money']]) { const q = { n, f: [10, INK], b: 'line', bg: INPUT }; style(name, q); style(name + 'Z', q); }
style('brand', { f: [14, WHITE, true], bg: INK, indent: 1 });
style('title', { f: [18, INK, true], indent: 0 });
style('project', { f: [10.5, SOFT] });
style('info', { f: [9, INK], bg: PANEL, indent: 1, wrap: true });
style('infoEnd', { f: [9, INK], bg: PANEL, b: 'accent', indent: 1, wrap: true });
style('head', { f: [9.5, WHITE, true], bg: INK, b: 'line', h: 'center', wrap: true });
style('headL', { f: [9.5, WHITE, true], bg: INK, b: 'line', wrap: true });
style('section', { f: [11, INK, true], b: 'accent' });
style('group', { f: [10, INK, true], bg: GROUP, b: 'line', indent: 0 });
for (const [name, n] of [['stText', 'general'], ['stInt', 'int'], ['stNum', 'num'], ['stMoney', 'money'], ['stPct', 'pct']]) style(name, { n, f: [10, INK, true], bg: PANEL, b: 'total' });
for (const [name, n] of [['totText', 'general'], ['totNum', 'num'], ['totMoney', 'money']]) style(name, { n, f: [11.5, WHITE, true], bg: ACCENT });
style('kpiLabel', { f: [8.5, SOFT, true], bg: PANEL, h: 'center' });
for (const [name, n] of [['kpiText', 'general'], ['kpiMoney', 'money'], ['kpiInt', 'int'], ['kpiNum', 'num']]) style(name, { n, f: [16, INK, true], bg: PANEL, b: 'accent', h: 'center' });
style('note', { f: [8.5, SOFT], wrap: true });
style('sign', { f: [8.5, SOFT], b: 'sign' });
style('week', { f: [7.5, SOFT], b: 'line', h: 'center' });
style('weekHead', { f: [7.5, WHITE, true], bg: INK, h: 'center' });
const KEYS = Object.keys(STYLES);

function stylesXml() {
  const uniq = (list, xml) => { let i = list.indexOf(xml); if (i < 0) i = list.push(xml) - 1; return i; };
  const side = (tag, colour, kind = 'thin') => `<${tag} style="${kind}"><color rgb="${colour}"/></${tag}>`;
  const BORDERS = { none: '<border/>', line: `<border>${side('left', RULE)}${side('right', RULE)}${side('top', RULE)}${side('bottom', RULE)}</border>`, accent: `<border>${side('bottom', ACCENT, 'medium')}</border>`, total: `<border>${side('left', RULE)}${side('right', RULE)}${side('top', INK)}${side('bottom', INK)}</border>`, sign: `<border>${side('top', INK)}</border>` };
  const fonts = ['<font><sz val="10"/><name val="Arial"/></font>'], fills = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'], borders = ['<border/>'];
  const xfs = KEYS.map(k => {
    const q = STYLES[k], [size, colour, bold] = q.f || [10, INK];
    const font = uniq(fonts, `<font>${bold ? '<b/>' : ''}<sz val="${size}"/><color rgb="${colour}"/><name val="Arial"/></font>`);
    const fill = q.bg ? uniq(fills, `<fill><patternFill patternType="solid"><fgColor rgb="${q.bg}"/><bgColor indexed="64"/></patternFill></fill>`) : 0;
    const border = uniq(borders, BORDERS[q.b || 'none']);
    return `<xf numFmtId="${NUMFMT[q.n || 'general']}" fontId="${font}" fillId="${fill}" borderId="${border}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"${q.h ? ` horizontal="${q.h}"` : ''}${q.wrap ? ' wrapText="1"' : ''}${q.indent ? ` indent="${q.indent}"${q.h ? '' : ' horizontal="left"'}` : ''}/></xf>`;
  });
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="2"><numFmt numFmtId="164" formatCode="&quot;₹&quot;\\ #,##0"/><numFmt numFmtId="165" formatCode="0.0%"/></numFmts><fonts count="${fonts.length}">${fonts.join('')}</fonts><fills count="${fills.length}">${fills.join('')}</fills><borders count="${borders.length}">${borders.join('')}</borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="${xfs.length}">${xfs.join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles><dxfs count="1"><dxf><fill><patternFill patternType="solid"><bgColor rgb="${ACCENT}"/></patternFill></fill></dxf></dxfs></styleSheet>`;
}

// A sheet laid out row by row. Rows are numbered from 1, as Excel numbers them.
export class Sheet {
  constructor(name, cols, { landscape = false } = {}) { Object.assign(this, { name, cols, landscape, rows: [], heights: {}, merges: [], bars: [], marks: [], titles: null, freeze: 0, footer: '', logo: null }); this.stripe = false; }
  get next() { return this.rows.length + 1; }
  // how tall a row must be for its wrapped words to show in every program
  fit(cells, from = 0) {
    let lines = 1;
    cells.forEach((c, i) => { const q = c && typeof c === 'object' ? STYLES[c.s] : null; if (!q?.wrap || typeof c.v !== 'string') return; const room = Math.max(4, (c.span ? this.cols.slice(from + i, from + i + c.span).reduce((a, b) => a + b, 0) : this.cols[from + i]) * 10 / (q.f?.[0] || 10) * 1.05 - 1); lines = Math.max(lines, c.v.split('\n').reduce((a, t) => a + Math.max(1, Math.ceil(t.length / room)), 0)); });
    return lines;
  }
  add(cells, height) { const y = this.next; this.rows.push(cells); this.heights[y] = height || Math.max(18, this.fit(cells) * 13 + 5); return y; }
  // a striped table row: cells are [value, style] or { v, s, f }
  row(cells) { const z = this.stripe ? 'Z' : ''; this.stripe = !this.stripe; return this.add(cells.map(c => c && STYLES[c.s + z] ? { ...c, s: c.s + z } : c)); }
  // one cell stretched over several columns
  merged(parts, height) {
    const y = this.next, cells = Array(this.cols.length).fill(null);
    for (const { v = '', s, f, from = 0, to = this.cols.length - 1 } of parts) { cells[from] = { v, s, f, span: to - from + 1 }; for (let x = from + 1; x <= to; x++) cells[x] = { v: '', s }; if (to > from) this.merges.push(`${colName(from)}${y}:${colName(to)}${y}`); }
    const lines = Math.max(...parts.map(p => this.fit([cells[p.from || 0]], p.from || 0)));
    this.rows.push(cells); this.heights[y] = height || Math.max(18, lines * 13 + 5); return y;
  }
  gap(h = 8) { return this.add([], h); }
  banner(brand, title, project, info, logo) {
    this.logo = logo || null;
    this.merged([{ v: brand, s: 'brand' }], 40); this.merged([{ v: title, s: 'title' }], 30); this.merged([{ v: project, s: 'project' }], 18);
    info.forEach((t, i) => this.merged([{ v: t, s: i === info.length - 1 ? 'infoEnd' : 'info' }], 18)); this.gap(10);
  }
  // column headings; the same row is printed again at the top of every following page
  head(labels, left = []) { this.stripe = false; const y = this.add(labels.map((v, i) => ({ v, s: left.includes(i) ? 'headL' : 'head' })), Math.max(22, this.fit(labels.map(v => ({ v, s: 'head' }))) * 13 + 8)); this.titles ??= y; this.freeze ||= y; return y; }
  section(text) { this.gap(8); return this.merged([{ v: text, s: 'section' }], 22); }
  note(text) { return this.merged([{ v: text, s: 'note' }]); }
  signatures() {
    this.gap(34); const n = this.cols.length, total = this.cols.reduce((a, b) => a + b, 0);
    if (n < 3) return this.merged([{ v: 'Prepared by, checked by and client approval', s: 'sign' }]);
    // three spaces of about the same width, each at least one column wide
    let x = 0; const at = [0]; this.cols.forEach((w, i) => { x += w; if (at.length < 3 && i + 1 <= n - (3 - at.length) && x >= total * at.length / 3 - w / 2) at.push(i + 1); }); while (at.length < 3) at.push(at[at.length - 1] + 1);
    return this.merged(['Prepared by', 'Checked by', 'Client approval and date'].map((v, i) => ({ v, s: 'sign', from: at[i], to: (at[i + 1] ?? n) - 1 })));
  }
}

// sheets: Sheet objects. Only the used rows and columns are set as the print area, one page wide.
export async function xlsx(sheets) {
  const names = new Set(), list = sheets.map(q => { let n = q.name.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31); while (names.has(n)) n = n.slice(0, 28) + ' ' + names.size; names.add(n); q.name = n; return q; });
  const cellXml = (c, ref) => {
    if (c == null || c === '') return '';
    if (typeof c !== 'object') c = { v: c };
    const s = KEYS.indexOf(c.s || (typeof c.v === 'number' ? 'num' : 'base')), at = `r="${ref}" s="${Math.max(0, s)}"`;
    if (c.f) return typeof c.v === 'string' ? `<c ${at} t="str"><f>${esc(c.f)}</f><v>${esc(c.v)}</v></c>` : `<c ${at}><f>${esc(c.f)}</f>${Number.isFinite(c.v) ? `<v>${c.v}</v>` : ''}</c>`;
    if (typeof c.v === 'number') return Number.isFinite(c.v) ? `<c ${at}><v>${c.v}</v></c>` : `<c ${at}/>`;
    if (c.v == null || c.v === '') return `<c ${at}/>`;
    return `<c ${at} t="inlineStr"><is><t xml:space="preserve">${esc(c.v)}</t></is></c>`;
  };
  const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const rels = items => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${items.map(([type, target], i) => `<Relationship Id="rId${i + 1}" Type="${R}/${type}" Target="${target}"/>`).join('')}</Relationships>`;
  const logo = list.find(q => q.logo)?.logo, drawn = list.map((q, i) => q.logo ? i : -1).filter(i => i >= 0);
  // the logo sits at the right end of the dark band
  const drawingXml = q => {
    const px = q.cols.map(w => Math.round(w * 7 + 5)), k = Math.min(130 / q.logo.w, 44 / q.logo.h), w = Math.round(q.logo.w * k), h = Math.round(q.logo.h * k);
    let x = Math.max(0, px.reduce((a, b) => a + b, 0) - w - 6), col = 0; while (col < px.length - 1 && x >= px[col]) x -= px[col++];
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="${R}"><xdr:oneCellAnchor><xdr:from><xdr:col>${col}</xdr:col><xdr:colOff>${x * 9525}</xdr:colOff><xdr:row>0</xdr:row><xdr:rowOff>${Math.max(2, Math.round((53 - h) / 2)) * 9525}</xdr:rowOff></xdr:from><xdr:ext cx="${w * 9525}" cy="${h * 9525}"/><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="2" name="Logo"/><xdr:cNvPicPr/></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor></xdr:wsDr>`;
  };
  const sheetXml = (q, i) => {
    const last = colName(q.cols.length - 1), n = q.rows.length;
    const rows = q.rows.map((r, y) => `<row r="${y + 1}"${q.heights[y + 1] ? ` ht="${q.heights[y + 1]}" customHeight="1"` : ''}>${r.map((c, x) => cellXml(c, colName(x) + (y + 1))).join('')}</row>`).join('');
    let priority = 0;
    const rules = q.bars.map(ref => `<conditionalFormatting sqref="${ref}"><cfRule type="dataBar" priority="${++priority}"><dataBar><cfvo type="num" val="0"/><cfvo type="num" val="1"/><color rgb="${ACCENT}"/></dataBar></cfRule></conditionalFormatting>`).join('') + q.marks.map(m => `<conditionalFormatting sqref="${m.ref}"><cfRule type="expression" dxfId="0" priority="${++priority}"><formula>${esc(m.formula)}</formula></cfRule></conditionalFormatting>`).join('');
    const plain = t => String(t).replace(/&/g, 'and'), foot = plain(q.footer).slice(0, 120);
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${R}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="A1:${last}${n}"/><sheetViews><sheetView showGridLines="0" workbookViewId="0"${i ? '' : ' tabSelected="1"'}>${q.freeze ? `<pane ySplit="${q.freeze}" topLeftCell="A${q.freeze + 1}" activePane="bottomLeft" state="frozen"/>` : ''}</sheetView></sheetViews><sheetFormatPr defaultRowHeight="13.5"/><cols>${q.cols.map((w, j) => `<col min="${j + 1}" max="${j + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${rows}</sheetData>${q.merges.length ? `<mergeCells count="${q.merges.length}">${q.merges.map(m => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : ''}${rules}<printOptions horizontalCentered="1"/><pageMargins left="0.4" right="0.4" top="0.45" bottom="0.65" header="0.2" footer="0.3"/><pageSetup paperSize="9" orientation="${q.landscape ? 'landscape' : 'portrait'}" fitToWidth="1" fitToHeight="0"/><headerFooter><oddFooter>${esc(`&L&8${foot}&R&8${plain(q.name)}  ·  Page &P of &N`)}</oddFooter></headerFooter>${q.logo ? '<drawing r:id="rId1"/>' : ''}</worksheet>`;
  };
  const quoted = q => `'${q.name.replace(/'/g, "''")}'`;
  const defined = list.map((q, i) => `<definedName name="_xlnm.Print_Area" localSheetId="${i}">${esc(`${quoted(q)}!$A$1:$${colName(q.cols.length - 1)}$${q.rows.length}`)}</definedName>${q.titles ? `<definedName name="_xlnm.Print_Titles" localSheetId="${i}">${esc(`${quoted(q)}!$${q.titles}:$${q.titles}`)}</definedName>` : ''}`).join('');
  const files = [
    { path: '[Content_Types].xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${logo ? '<Default Extension="jpeg" ContentType="image/jpeg"/>' : ''}<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${list.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}${drawn.map(i => `<Override PartName="/xl/drawings/drawing${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>`).join('')}</Types>` },
    { path: '_rels/.rels', data: rels([['officeDocument', 'xl/workbook.xml']]) },
    { path: 'xl/workbook.xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${R}"><sheets>${list.map((q, i) => `<sheet name="${esc(q.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets><definedNames>${defined}</definedNames><calcPr fullCalcOnLoad="1"/></workbook>` },
    { path: 'xl/_rels/workbook.xml.rels', data: rels([...list.map((_, i) => ['worksheet', `worksheets/sheet${i + 1}.xml`]), ['styles', 'styles.xml']]) },
    { path: 'xl/styles.xml', data: stylesXml() },
    ...list.map((q, i) => ({ path: `xl/worksheets/sheet${i + 1}.xml`, data: sheetXml(q, i) })),
    ...(logo ? [{ path: 'xl/media/logo.jpeg', data: logo.data }] : []),
    ...drawn.flatMap(i => [{ path: `xl/worksheets/_rels/sheet${i + 1}.xml.rels`, data: rels([['drawing', `../drawings/drawing${i + 1}.xml`]]) }, { path: `xl/drawings/drawing${i + 1}.xml`, data: drawingXml(list[i]) }, { path: `xl/drawings/_rels/drawing${i + 1}.xml.rels`, data: rels([['image', '../media/logo.jpeg']]) }]),
  ];
  return zipFiles(files);
}
