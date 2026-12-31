import { build } from 'esbuild';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const p3 = process.argv.includes('--p3');
const p1 = process.argv.includes('--p1');
const { outputFiles } = await build({
  plugins: p1 || p3 ? [(await import('./voxel/p1-meter.mjs')).default] : [],
  entryPoints: ['src/game/app/entry.ts'],
  bundle: true, platform: 'browser', target: 'es2022', write: false,
  minify: true, charset: 'utf8', legalComments: 'inline',
});
const html = await readFile('src/game/index.html', 'utf8');
const css = (await Promise.all(['ui/game', 'ui/tools','ui/importer','ui/sampleGuide','ui/ruleLab'].map(name =>
  readFile(`src/game/${name}.css`, 'utf8')))).join('\n');
const js = outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
if (p3) await mkdir('checks',{recursive:true});
await writeFile(p3 ? 'checks/p3.html' : p1 ? 'p1.tmp.html' : '纽约街角-预览.html',
  html.replace('/*STYLE*/', () => css).replace('/*GAME*/', () => js));
