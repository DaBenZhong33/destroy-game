import { build } from 'esbuild';
import { readFile, writeFile } from 'node:fs/promises';

const { outputFiles } = await build({
  entryPoints: ['src/game/app/main.ts'],
  bundle: true, platform: 'browser', target: 'es2022', write: false,
  minify: true, charset: 'utf8', legalComments: 'inline',
});
const html = await readFile('src/game/index.html', 'utf8');
const css = (await Promise.all(['ui/game', 'ui/tools', 'persistence/menu','ui/importer','ui/sampleGuide'].map(name =>
  readFile(`src/game/${name}.css`, 'utf8')))).join('\n');
const js = outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
await writeFile('纽约街角-预览.html', html.replace('/*STYLE*/', () => css).replace('/*GAME*/', () => js));
