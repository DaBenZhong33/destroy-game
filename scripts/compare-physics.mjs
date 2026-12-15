import assert from 'node:assert/strict'
import { mkdtemp, rm, rmdir, writeFile } from 'node:fs/promises'
import { cpus, tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { chromium } from 'playwright'

async function compare(browser, dir, name) {
  const bundle = await build({
    stdin: {
      contents: `import * as engine from './${name}.mjs'
        import {run} from './scenarios.mjs'
        window.compare = () => run(engine)`,
      resolveDir: fileURLToPath(new URL('./physics/', import.meta.url))
    },
    platform: 'browser', target: 'es2022', bundle: true, minify: true, write: false
  })
  const file = join(dir, name + '.html')
  const js = bundle.outputFiles[0].text.replace(/<\/script/gi, '<\\/script')
  await writeFile(file, `<!doctype html><meta charset="UTF-8"><script>${js}</script>`)
  const page = await browser.newPage({ offline: true })
  const errors = []
  page.on('request', request => {
    if (request.url() !== pathToFileURL(file).href) errors.push(request.url())
  })
  page.on('pageerror', err => errors.push(err.message))
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()) })
  try {
    await page.goto(pathToFileURL(file).href)
    const result = await page.evaluate(() => window.compare())
    assert.deepEqual(errors, [])
    console.log(name, JSON.stringify({ bytes: Buffer.byteLength(js), ...result }, null, 2))
    return result
  } finally {
    await page.close()
  }
}

const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome' })
const dir = await mkdtemp(join(tmpdir(), 'orchard-physics-'))
try {
  console.log(browser.version(), cpus()[0].model)
  const cannon = await compare(browser, dir, 'cannon')
  const rapier = await compare(browser, dir, 'rapier')
  assert.ok(cannon.passed || rapier.passed, '两种引擎均未通过稳定性检查，暂不选型')
  const useRapier = !cannon.passed || (rapier.passed && cannon.timing.all.p99 > 0 &&
    rapier.timing.all.p99 <= cannon.timing.all.p99 * 0.9)
  console.log('选型：', useRapier ? 'Rapier' : 'cannon-es')
} finally {
  await browser.close()
  for (const file of ['cannon.html', 'rapier.html']) await rm(join(dir, file), { force: true })
  await rmdir(dir)
}
