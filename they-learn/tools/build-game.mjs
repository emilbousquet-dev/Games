// Packs the whole game. dist/they-learn.html = one file you can double click. dist/web/ = the same game for a web page.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import esbuild from 'esbuild';

const root = path.resolve(new URL('..', import.meta.url).pathname), at = (...p) => path.join(root, ...p);
const files = { fighters: fs.readFileSync(at('assets/fighters.bin')) }; for (const f of fs.readdirSync(at('assets/sounds')).sort()) files[f.replace('.mp3', '')] = fs.readFileSync(at('assets/sounds', f));
const head = {}, parts = []; let offset = 0; for (const [k, b] of Object.entries(files)) { head[k] = [offset, b.length]; parts.push(b); offset += b.length; }
const json = Buffer.from(JSON.stringify(head)), size = Buffer.alloc(4); size.writeUInt32LE(json.length); const pack = Buffer.concat([size, json, ...parts]);
const js = (await esbuild.build({ entryPoints: [at('src/main.js')], bundle: true, minify: true, format: 'iife', write: false, legalComments: 'none', target: 'es2022' })).outputFiles[0].text;
const font = [400, 600].map(w => `@font-face{font-family:Cinzel;font-weight:${w};src:url(data:font/woff2;base64,${fs.readFileSync(at(`assets/font/cinzel-latin-${w}-normal.woff2`)).toString('base64')}) format("woff2")}`).join('\n');
const page = fs.readFileSync(at('src/page.html'), 'utf8').replace('/*FONT*/', () => font), fill = s => page.replace('<!--GAME-->', () => s);
fs.mkdirSync(at('dist/web'), { recursive: true });
fs.writeFileSync(at('dist/they-learn.html'), fill(`<script type="text/plain" id="pack">${zlib.gzipSync(pack, { level: 9 }).toString('base64')}</script>\n<script>${js.replaceAll('</script', '<\\/script')}</script>`));
fs.writeFileSync(at('dist/web/index.html'), fill(`<script>window.PACK_SIZE=${pack.length}</script>\n<script src="game.js"></script>`)); fs.writeFileSync(at('dist/web/game.js'), js); fs.writeFileSync(at('dist/web/game.bin'), pack);
for (const f of ['dist/they-learn.html', 'dist/web/index.html', 'dist/web/game.js', 'dist/web/game.bin']) console.log(f, (fs.statSync(at(f)).size / 1e6).toFixed(2), 'MB');
