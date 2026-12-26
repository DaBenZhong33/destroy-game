import {build} from 'esbuild';
import {readFile, writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {samples} from '../../scripts/interior/samples.mjs';

const path = name => fileURLToPath(new URL(name, import.meta.url));
const {outputFiles} = await build({
  entryPoints:[path('walk.mjs')], bundle:true, platform:'browser', target:'es2022',
  minify:true, write:false, charset:'utf8', legalComments:'inline',
});
const records = samples();
const html = (await readFile(path('walk-template.html'), 'utf8'))
  .replace('/*RECORDS*/', () => JSON.stringify(records, (k,v) => k === 'supports' ? undefined : v)
    .replaceAll('<', '\\u003c'))
  .replace('/*JS*/', () => outputFiles[0].text.replace(/<\/script/gi, '<\\/script'));
await writeFile(path('walk.html'), html, 'utf8');
console.log(path('walk.html'), records.length, '栋', records.reduce((n,b) => n+b.stories.length, 0), '层');
