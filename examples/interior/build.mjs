import {build} from 'esbuild';
import {readFile, writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {samples} from '../../scripts/interior/samples.mjs';

const path = name => fileURLToPath(new URL(name, import.meta.url));
const {outputFiles} = await build({
  entryPoints: [path('viewer.mjs')], bundle: true, platform: 'browser', target: 'es2022',
  minify: true, write: false, charset: 'utf8', legalComments: 'inline',
});
const template = await readFile(path('template.html'), 'utf8');
const css = await readFile(path('viewer.css'), 'utf8');
const records = samples();
const html = template
  .replace('/*CSS*/', () => css)
  .replace('/*RECORDS*/', () => JSON.stringify(records,
    (key, value) => key === 'supports' ? undefined : value).replaceAll('<', '\\u003c'))
  .replace('/*JS*/', () => outputFiles[0].text.replace(/<\/script/gi, '<\\/script'));
await writeFile(path('index.html'), html, 'utf8');
console.log(path('index.html'), records.length, '栋', records.reduce((n, b) => n + b.stories.length, 0), '层');
