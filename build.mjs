import {build} from 'esbuild';
import {readFile, writeFile} from 'node:fs/promises';

const code = await build({
  entryPoints:['src/main.js'], bundle:true, platform:'browser', target:'es2021',
  minify:true, write:false, legalComments:'inline', charset:'utf8',
});
const html = await readFile('src/index.html','utf8');
const css = await readFile('src/style.css','utf8');
await writeFile('纽约街角.html', html.replace('/*STYLE*/', () => css)
  .replace('/*GAME*/', () => code.outputFiles[0].text.replace(/<\/script/gi,'<\\/script')));
