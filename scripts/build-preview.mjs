import { build } from 'esbuild';
import { readFile, writeFile } from 'node:fs/promises';

const { outputFiles } = await build({
  plugins: process.argv.includes('--p1') ? [(await import('./voxel/p1-meter.mjs')).default] : [],
  entryPoints: ['src/game/app/main.ts'],
  bundle: true, platform: 'browser', target: 'es2022', write: false,
  minify: true, charset: 'utf8', legalComments: 'inline',
});
const html = await readFile('src/game/index.html', 'utf8');
const css = (await Promise.all(['ui/game', 'ui/tools','ui/importer','ui/sampleGuide'].map(name =>
  readFile(`src/game/${name}.css`, 'utf8')))).join('\n');
const js = outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
await writeFile(process.argv.includes('--p1') ? 'p1.tmp.html' : '纽约街角-预览.html',
  html.replace('/*STYLE*/', () => css).replace('/*GAME*/', () => js));
