import * as THREE from 'three';
const cache = {};
export function canvasTex(key, wm, hm, draw, px = 256) {
  if (!cache[key]) { const c = document.createElement('canvas'); c.width = c.height = px; draw(c.getContext('2d'), px);
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.repeat.set(1 / wm, 1 / hm); cache[key] = t; }
  return cache[key];
}
let seed = 7; export const reseed = v => { seed = v; };
export const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const speckle = (g, n, count, size = 2, a = .08) => { for (let i = 0; i < count; i++) { g.fillStyle = `rgba(${rnd() > .5 ? '255,255,255' : '0,0,0'},${a})`; g.fillRect(rnd() * n, rnd() * n, size, size); } };
export const brickTex = () => canvasTex('brick', 1.2, 1.2, (g, n) => { g.fillStyle = '#d8c9b8'; g.fillRect(0, 0, n, n); const h = n / 12, w = n / 4;
  for (let r = 0; r < 12; r++) for (let i = -1; i < 5; i++) { g.fillStyle = `hsl(${12 + rnd() * 8},48%,${38 + rnd() * 10}%)`; g.fillRect(i * w + (r % 2) * w / 2 + 1, r * h + 1, w - 3, h - 3); } });
export const jaaliTex = () => canvasTex('jaali', 0.6, 0.6, (g, n) => { g.fillStyle = '#a9492f'; g.fillRect(0, 0, n, n); g.globalCompositeOperation = 'destination-out'; const q = n / 2;
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { const x = i * q + q / 2, y = j * q + q / 2, r = q * .36; g.beginPath(); g.moveTo(x, y - r); g.lineTo(x + r, y); g.lineTo(x, y + r); g.lineTo(x - r, y); g.fill(); }
  g.globalCompositeOperation = 'source-over'; g.strokeStyle = '#e0cdbb'; g.lineWidth = 3; for (let k = 0; k <= 2; k++) { g.beginPath(); g.moveTo(0, k * q); g.lineTo(n, k * q); g.stroke(); } });
export const meshTex = () => canvasTex('mesh', .3, .3, (g, n) => { g.clearRect(0, 0, n, n); g.strokeStyle = '#5d666c'; g.lineWidth = 7; for (let k = 0; k <= 4; k++) { const v = k * n / 4; g.beginPath(); g.moveTo(v, 0); g.lineTo(v, n); g.moveTo(0, v); g.lineTo(n, v); g.stroke(); } });
export const stoneTex = () => canvasTex('stone', 2.4, 2.4, (g, n) => { g.fillStyle = '#8d857a'; g.fillRect(0, 0, n, n); const h = n / 8;
  for (let r = 0; r < 8; r++) { let x = 0; while (x < n) { let w = 36 + rnd() * 50; if (n - x - w < 30) w = n - x; g.fillStyle = `hsl(${32 + rnd() * 10},${14 + rnd() * 10}%,${62 + rnd() * 16}%)`; g.fillRect(x + 1, r * h + 1, w - 2, h - 2); x += w; } } });
export const ribTex = (col, ribs = 5) => canvasTex('rib' + col + ribs, 1, 1, (g, n) => { g.fillStyle = col; g.fillRect(0, 0, n, n);
  for (let i = 0; i < ribs; i++) { const x = i * n / ribs; g.fillStyle = 'rgba(0,0,0,.22)'; g.fillRect(x, 0, 5, n); g.fillStyle = 'rgba(255,255,255,.25)'; g.fillRect(x + 5, 0, 5, n); } });
export const tileTex = (col, shingle) => canvasTex((shingle ? 'shg' : 'tile') + col, shingle ? 1.2 : .9, 1.2, (g, n) => { g.fillStyle = col; g.fillRect(0, 0, n, n); const rows = shingle ? 8 : 4, per = shingle ? 5 : 4, h = n / rows, w = n / per;
  for (let r = 0; r < rows; r++) for (let i = -1; i <= per; i++) { const x = i * w + (shingle ? (r % 2) * w / 2 : 0), y = r * h;
    if (shingle) { g.fillStyle = `rgba(${rnd() > .5 ? '255,255,255' : '0,0,0'},${rnd() * .18})`; g.fillRect(x + 1, y, w - 2, h - 2); g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(x, y, w, 2); }
    else { const gr = g.createLinearGradient(x, 0, x + w, 0); gr.addColorStop(0, 'rgba(0,0,0,.35)'); gr.addColorStop(.45, 'rgba(255,255,255,.22)'); gr.addColorStop(1, 'rgba(0,0,0,.35)'); g.fillStyle = gr; g.fillRect(x, y, w, h); g.fillStyle = 'rgba(0,0,0,.38)'; g.fillRect(x, y, w, 4); } } });
export const timberTex = () => canvasTex('timber', 1.2, 1.2, (g, n) => { const w = n / 8; for (let i = 0; i < 8; i++) { g.fillStyle = `hsl(${24 + rnd() * 6},42%,${30 + rnd() * 14}%)`; g.fillRect(i * w, 0, w, n); g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(i * w, 0, 2, n);
  for (let k = 0; k < 20; k++) { g.fillStyle = 'rgba(0,0,0,.12)'; g.fillRect(i * w + rnd() * w, rnd() * n, 1, 30 + rnd() * 60); } } });
export const panelTex = col => canvasTex('acp' + col, 2.4, 1.2, (g, n) => { g.fillStyle = col; g.fillRect(0, 0, n, n); g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, 0, n, 2); g.fillRect(0, 0, 2, n); g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(2, 2, n, 3); });
export const groundTex = type => canvasTex('g' + type, 2, 2, (g, n) => {
  const base = { natural: '#b9bd9c', lawn: '#6f9c4c', paver: '#a8a39b', brick: '#b06a50', gravel: '#bdb4a4', asphalt: '#55585c' }[type] || '#b9bd9c';
  g.fillStyle = base; g.fillRect(0, 0, n, n);
  if (type === 'paver' || type === 'brick') { const h = n / 10, w = n / 5; for (let r = 0; r < 10; r++) for (let i = -1; i < 6; i++) { const x = i * w + (r % 2) * w / 2; g.fillStyle = `rgba(${rnd() > .5 ? '255,255,255' : '0,0,0'},${rnd() * .14})`; g.fillRect(x, r * h, w - 2, h - 2); g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(x, r * h + h - 2, w, 2); g.fillRect(x + w - 2, r * h, 2, h); } }
  else speckle(g, n, type === 'lawn' ? 5000 : 2800, type === 'gravel' ? 3 : 2, type === 'gravel' ? .2 : .12);
});
export const floorTex = type => canvasTex('fl' + type, type === 'athangudi' ? 0.8 : 1.2, type === 'athangudi' ? 0.8 : 1.2, (g, n) => {
  if (type === 'athangudi') { const q = n / 2;
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { const x = i * q, y = j * q, c = x + q / 2, d = y + q / 2; g.fillStyle = '#e9dcc0'; g.fillRect(x, y, q, q); g.fillStyle = '#8f2f25';
      for (const [a, b] of [[x, y], [x + q, y], [x, y + q], [x + q, y + q]]) { g.save(); g.beginPath(); g.rect(x, y, q, q); g.clip(); g.beginPath(); g.arc(a, b, q * .3, 0, 7); g.fill(); g.restore(); }
      g.fillStyle = '#1f5b4c'; g.beginPath(); g.moveTo(c, d - q * .38); g.lineTo(c + q * .38, d); g.lineTo(c, d + q * .38); g.lineTo(c - q * .38, d); g.fill(); g.fillStyle = '#d99a2b'; g.beginPath(); g.arc(c, d, q * .14, 0, 7); g.fill(); g.strokeStyle = '#6b5a45'; g.lineWidth = 2; g.strokeRect(x, y, q, q); }
  } else if (type === 'wood') { const h = n / 8; for (let r = 0; r < 8; r++) { g.fillStyle = `hsl(28,40%,${42 + rnd() * 14}%)`; g.fillRect(0, r * h, n, h); g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(0, r * h, n, 1); g.fillRect(rnd() * n, r * h, 2, h); } }
  else { g.fillStyle = { concrete: '#a9a69f', epoxy: '#7f9aa3', tile: '#ddd6c8', terracotta: '#b66a48', stone: '#8e8a86' }[type]; g.fillRect(0, 0, n, n); speckle(g, n, type === 'epoxy' ? 200 : 1400, 2, .07);
    if (type !== 'epoxy') { g.strokeStyle = 'rgba(0,0,0,.22)'; g.lineWidth = 2; g.strokeRect(0, 0, n, n); } if (['tile', 'stone', 'terracotta'].includes(type)) { g.beginPath(); g.moveTo(n / 2, 0); g.lineTo(n / 2, n); g.moveTo(0, n / 2); g.lineTo(n, n / 2); g.stroke(); } }
});
