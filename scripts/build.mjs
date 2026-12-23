// Builds the web app into dist/.
import { build, transform } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), P = (...a) => path.join(ROOT, ...a), DIST = P('dist');
execFileSync(process.execPath, [P('scripts/check-shadow.mjs')], { stdio: 'inherit' });
const hash = (s) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 10), kb = (s) => (Buffer.byteLength(s) / 1024).toFixed(0) + ' KB';
const bundle = async (entry) => (await build({ entryPoints: [P(entry)], bundle: true, write: false, format: 'iife', target: 'es2021', minify: !process.env.DEBUG_BUILD, jsx: 'transform', jsxFactory: 'h', jsxFragment: 'Fragment', inject: [P('client/src/jsx-shim.js')], define: { 'process.env.NODE_ENV': '"production"' }, legalComments: 'none', logLevel: 'warning' })).outputFiles[0].text;
const js = await bundle('client/src/main.jsx');
const css = (await transform(fs.readdirSync(P('client/styles')).sort().map((f) => fs.readFileSync(P('client/styles', f), 'utf8')).join('\n').replace(/FONT:(\w+)/g, '/fonts/$1.woff2'), { loader: 'css', minify: true, target: ['chrome111', 'safari16.2', 'firefox113'] })).code;
const boot = fs.readFileSync(P('client/boot.js'), 'utf8');
// [character, name, search words, group, skin tones]
const emoji = JSON.stringify(JSON.parse(fs.readFileSync(P('client/emoji-source.json'), 'utf8')));
fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(path.join(DIST, 'fonts'), { recursive: true });
const put = (f, d) => fs.writeFileSync(path.join(DIST, f), d), v = { js: hash(js), css: hash(css), boot: hash(boot) };
put('app.js', js); put('app.css', css); put('boot.js', boot); put('emoji.json', emoji);
for (const f of ['favicon.svg', 'doodle.svg', 'pages.css', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png']) fs.copyFileSync(P('client', f), path.join(DIST, f));
for (const f of fs.readdirSync(P('client/fonts'))) fs.copyFileSync(P('client/fonts', f), path.join(DIST, 'fonts', f));
const html = fs.readFileSync(P('client/index.template.html'), 'utf8').replace('<!--HEAD-->', `<link rel="stylesheet" href="/app.css?v=${v.css}">\n<script src="/boot.js?v=${v.boot}"></script>\n<script src="/app.js?v=${v.js}" defer></script>`);
put('index.html', html);
put('sw.js', fs.readFileSync(P('client/sw.js'), 'utf8').replace('__VERSION__', hash(html + emoji)).replace('__SHELL__', JSON.stringify(['/', `/app.js?v=${v.js}`, `/app.css?v=${v.css}`, `/boot.js?v=${v.boot}`, '/fonts/figtree.woff2', '/favicon.svg', '/doodle.svg', '/manifest.webmanifest', '/icon-192.png', '/emoji.json'])));
console.log(`built  app.js ${kb(js)}  app.css ${kb(css)}  emoji.json ${kb(emoji)}`);
// The offline screen that is stored inside the Android app.
const A = P('android/assets'); fs.rmSync(A, { recursive: true, force: true }); fs.mkdirSync(path.join(A, 'fonts'), { recursive: true });
const putA = (f, d) => fs.writeFileSync(path.join(A, f), d);
putA('nearby.js', await bundle('client/src/nearby-main.jsx')); putA('app.css', css); putA('boot.js', boot); putA('emoji.json', emoji); for (const f of fs.readdirSync(P('client/fonts'))) fs.copyFileSync(P('client/fonts', f), path.join(A, 'fonts', f)); for (const f of ['favicon.svg', 'doodle.svg']) fs.copyFileSync(P('client', f), path.join(A, f));
putA('index.html', '<!doctype html><html lang="en" data-theme="dark"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="theme-color" content="#04070d"><title>Blue Cench</title><link rel="stylesheet" href="/app.css"><script src="/boot.js"></script></head><body><div id="app"></div><script src="/nearby.js"></script></body></html>');
