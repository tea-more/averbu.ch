// Build a portable, double-clickable copy outside the folder that gets published.
import { readFileSync, writeFileSync } from 'node:fs';

const read = file => readFileSync('dist/' + file, 'utf8');
const embed = (file, mime) => 'data:' + mime + ';base64,' + readFileSync('dist/' + file).toString('base64');
let html = read('index.html');
const script = html.match(/<script [^>]*src="([^"]+)"><\/script>/);
const link = html.match(/<link rel="stylesheet" [^>]*href="([^"]+)">/);
const js = read(script[1]).replace(/<\/script/gi, '<\\/script');
const css = read(link[1]).replace('../geist-mono.woff2', embed('geist-mono.woff2', 'font/woff2'));
html = html
  .replace(/\s*<link rel="preload" as="font"[^>]+>/, '')
  .replace('./hands-polished.png', embed('hands-polished.png', 'image/png'))
  .replace(script[0], '')
  .replace(link[0], () => '<style>' + css + '</style>')
  .replace('</body>', () => '<script type="text/plain" id="credits">' + read('credits.txt') +
    '</script>\n<script type="module">'  + js + '</script>\n</body>');
if (!html.includes('data:image/png;base64,') || !html.includes('data:font/woff2;base64,')) {
  throw Error('The offline preview is missing an embedded asset.');
}
writeFileSync('Preview.html', html);
