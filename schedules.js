// Door, window, room and steel schedules as one spreadsheet file (CSV).
const q = v => /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v);
export function toSchedules(s, M, unit) {
  const ft = unit === 'ft', L = v => ft ? (v / .3048).toFixed(2) : v.toFixed(3), A = v => ft ? (v * 10.7639).toFixed(1) : v.toFixed(2);
  const u = ft ? 'ft' : 'm', au = ft ? 'sq ft' : 'sq m';
  const level = i => M.levels[i]?.name ?? i, rows = [];
  const group = (title, head, list) => {
    if (!list.length) return;
    const n = new Map(); for (const r of list) { const k = JSON.stringify(r); n.set(k, (n.get(k) || 0) + 1); }
    rows.push([title], [...head, 'Number'], ...[...n].map(([k, c]) => [...JSON.parse(k), c]), []);
  };
  const open = M.walls.flatMap(w => w.openings.map(o => ({ ...o, w })));
  const opening = o => [level(o.w.level), o.type || '', L(o.u1 - o.u0), L(o.y1 - o.y0), L(o.y0)];
  const isDoor = o => !!o.door || o.y0 < .05;
  group('Doors and openings to the floor', ['Floor', 'Type', `Width ${u}`, `Height ${u}`, `Sill ${u}`], open.filter(isDoor).map(opening));
  group('Windows and vents', ['Floor', 'Type', `Width ${u}`, `Height ${u}`, `Sill ${u}`], open.filter(o => !isDoor(o)).map(opening));
  group('Rooms', ['Floor', 'Name', `Area ${au}`], M.rooms.map(r => [level(r.level), r.name || r.type || '', A(r.area)]));
  const sec = v => v?.sec?.name ?? v?.sec ?? '';
  group('Steel columns', ['Kind', 'Section', `Height ${u}`], M.columns.map(c => [c.kind || 'column', sec(c), L(c.y1 - c.y0)]));
  group('Steel beams, rafters, purlins and bracing', ['Kind', 'Section', `Length ${u}`], M.members.concat(M.beams).map(m => [m.role || m.kind || 'member', sec(m), L(Math.hypot(...m.b.map((x, i) => x - m.a[i])))]));
  return '﻿' + rows.map(r => r.map(q).join(',')).join('\r\n');
}
