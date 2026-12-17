import fs from 'fs'; import * as es from 'esbuild';
import { createHash } from 'crypto';
const r = await es.build({ entryPoints: ['app.js'], bundle: true, minify: true, format: 'iife', write: false, legalComments: 'inline' });
const js = r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
// the fonts travel inside the page, so it looks the same with no internet
const FAMILY = { doto: 'Doto', 'space-grotesk': 'Space Grotesk', 'space-mono': 'Space Mono' };
const RANGE = { latin: 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD', 'latin-ext': 'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF' };
const fonts = fs.readdirSync('fonts').filter(f => f.endsWith('.woff2')).sort().map(f => { const m = f.match(/^(.+?)-(latin-ext|latin)-(\d+)-normal\.woff2$/); return `@font-face{font-family:'${FAMILY[m[1]]}';font-weight:${m[3]};font-style:normal;font-display:swap;unicode-range:${RANGE[m[2]]};src:url(data:font/woff2;base64,${fs.readFileSync('fonts/' + f).toString('base64')}) format('woff2')}`; }).join('\n');
const html = fs.readFileSync('shell.html', 'utf8').replace('/*FONTS*/', () => fonts + '\n/* Doto, Space Grotesk and Space Mono: SIL Open Font Licence 1.1 */').replace('/*APP*/', () => js);
fs.mkdirSync('out', { recursive: true });
fs.writeFileSync('out/Royo_Steel_Studio.html', html);
console.log((html.length / 1024).toFixed(0) + ' kB');

// the web version: the same page, plus what makes it installable and usable offline
fs.mkdirSync('dist', { recursive: true });
const web = html.replace('<title>', () => '<link rel="manifest" href="/manifest.webmanifest" crossorigin="use-credentials">\n<link rel="icon" href="/icon-192.png">\n<title>');
fs.writeFileSync('dist/index.html', web);
for (const f of ['manifest.webmanifest', 'icon-192.png', 'icon-512.png']) fs.copyFileSync('web/' + f, 'dist/' + f);
fs.writeFileSync('dist/sw.js', fs.readFileSync('web/sw.js', 'utf8').replace('__BUILD__', createHash('sha1').update(web).digest('hex').slice(0, 10)));
