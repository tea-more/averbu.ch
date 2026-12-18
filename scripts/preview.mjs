// Build a portable, double-clickable copy outside the folder that gets published.
import { readFileSync, writeFileSync } from 'node:fs';
import { LAST } from '../src/sequence.js';

const read = file => readFileSync('dist/' + file, 'utf8');
const b64 = file => readFileSync('dist/' + file).toString('base64');
const frames = Array.from({ length: LAST + 1 }, (_, i) => b64('frames/' + String(i).padStart(3,'0') + '.webp'));
let html = read('index.html');
const script = html.match(/<script [^>]*src="([^"]+)"><\/script>/);
const link = html.match(/<link rel="stylesheet" [^>]*href="([^"]+)">/);
const js = read(script[1]).replace(/<\/script/gi, '<\\/script');
const css = read(link[1]).replace(/\.\.\/([\w-]+\.woff2)/g,
  (_, file) => 'data:font/woff2;base64,' + b64(file));
html = html
  .replace(/\s*<link rel="preload" as="font"[^>]+>/g, '')
  .replace('./frames/000.webp', 'data:image/webp;base64,' + frames[0])
  .replace(script[0], '')
  .replace(link[0], () => '<style>' + css + '</style>')
  .replace('</body>', () => '<script type="text/plain" id="credits">' + read('credits.txt') +
    '</script>\n<script type="application/json" id="embedded-frames">' + JSON.stringify(frames.slice(1)) +
    '</script>\n<script type="module">' + js + '</script>\n</body>');
if (!html.includes('data:image/webp;base64,') || !html.includes('data:font/woff2;base64,')) {
  throw Error('The offline preview is missing an embedded asset.');
}
writeFileSync('Preview.html', html);
console.log('Preview.html contains ' + frames.length + ' embedded frames.');
