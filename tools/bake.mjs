import { mkdirSync, writeFileSync } from 'node:fs'
import { build } from 'esbuild'
import { launch } from './browser.mjs'

// Bake only the lightweight renderer assets. No web server is required.
const bundle=await build({entryPoints:['tools/render-art.ts'], write:false, bundle:true, format:'iife',globalName:'renderArt'})
const browser=await launch()
const dir='public/flat'
mkdirSync(dir,{recursive:true})
function save(name,url) {
  if (!url.startsWith('data:image/webp;')) throw new Error('WebP encoding unavailable')
  const bytes=Buffer.from(url.split(',')[1],'base64')
  writeFileSync(dir+'/'+name+'.webp',bytes)
  console.log(name,Math.round(bytes.length/1024)+' KiB')
}
try {
  const page=await browser.newPage()
  await page.addScriptTag({content:bundle.outputFiles[0].text})
  for(const v of ['pier','hill','yard']) save(v,await page.evaluate(id=>renderArt.court(id),v))
  for(const body of ['hako','mugi','tagane','tsubame']) {
    for (const paint of ['vermilion','honey','marine','sage']) {
      save(body+'-'+paint, await page.evaluate(pair=>renderArt.machine(pair),[body,paint]))
    }
  }
} finally { await browser.close() }
