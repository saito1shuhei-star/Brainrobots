import { build } from 'esbuild'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { launch } from './browser.mjs'

const bundle=await build({entryPoints:['tools/postcard.ts'],write:false,bundle:true,format:'iife',globalName:'album'})
const sky='data:image/webp;base64,'+readFileSync('public/scenery/nagiura.webp','base64')
const browser=await launch()
try {
  const page=await browser.newPage()
  await page.addScriptTag({content:bundle.outputFiles[0].text})
  mkdirSync('public/letters',{recursive:true})
  for(let n=0;n<6;n++) {
    const url=await page.evaluate(([i,sky])=>album.illustrate(i,sky),[n,sky])
    const bytes=Buffer.from(url.split(',')[1],'base64')
    writeFileSync('public/letters/'+(n+1)+'.webp',bytes)
    console.log('No.'+(n+1),Math.round(bytes.length/1024)+' KiB')
  }
} finally {await browser.close()}
