import { build } from 'esbuild'
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { extname, join, relative, sep } from 'node:path'

// A local build with no module fetches, server, CDN, or file-system permissions.
const common={ bundle:true, platform:'browser', format:'iife', target:'es2022', minify:true,
  legalComments:'inline', write:false, charset:'utf8' }
const table={}
const media={'.webp':'image/webp','.svg':'image/svg+xml','.woff2':'font/woff2'}
const notices=[]
function pack(dir) {
  for (const entry of readdirSync(dir,{withFileTypes:true})) {
    const file=join(dir,entry.name)
    if (entry.isDirectory()) { pack(file); continue }
    const key=relative('public',file).split(sep).join('/')
    const type=media[extname(file)]
    if (type) table[key]='data:'+type+';base64,'+readFileSync(file,'base64')
    else if (file.endsWith('.txt')) notices.push(key+'\n'+readFileSync(file,'utf8'))
  }
}
pack('public')
const trainer=await build({...common, entryPoints:['src/engine/trainer.worker.ts']})
table['trainer.js']=trainer.outputFiles[0].text
const result=await build({...common,entryPoints:['src/main.ts'],outdir:'artifacts',
  define:{'import.meta.env.BASE_URL':'""','import.meta.url':'""'},
  plugins:[{name:'inline-css-assets',setup(builder) {
    builder.onResolve({filter:/^\//},({path,kind})=>{
      if (kind!=='url-token') return
      const url=table[path.slice(1)]
      if(!url) throw new Error('Missing CSS asset '+path)
      return {path:url,external:true}
    })
  }}],
})
const extract=ext=>result.outputFiles.find(f=>f.path.endsWith(ext)).text
const css=extract('.css')
const uiTable=Object.fromEntries(Object.entries(table).filter(([path])=>!path.startsWith('scenery/')&&!path.startsWith('type/')))
const js='const BRAINROBOTS_ASSETS='+JSON.stringify(uiTable)+';\n'+extract('.js')
const licenses=notices.join('\n\n').replaceAll('&','&amp;').replaceAll('<','&lt;')
const html=readFileSync('index.html','utf8')
  .replace('href="/mark.svg"',()=> 'href="'+table['mark.svg']+'"')
  .replace('</head>',()=>'<style>'+css+'</style>\n</head>')
  .replace('<script type="module" src="/src/main.ts"></script>',()=>
    '<pre id="licenses" hidden>'+licenses+'</pre>\n<script>'+js.replace(/<\/script/gi,'<\\/script')+'</script>')
if (html.includes('src="/src/') || /url\(["']?\//.test(css)) throw new Error('External asset left in portable build')
mkdirSync('artifacts',{recursive:true})
writeFileSync('artifacts/Brainrobots.html',html)
console.log('artifacts/Brainrobots.html  '+(Buffer.byteLength(html)/1048576).toFixed(2)+' MiB')
