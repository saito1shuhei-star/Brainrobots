import { evaluateKit } from '../engine/catalog'
import { challenge, grips, delays, REPEATS, summarize, type Challenge, type Score } from '../engine/study'
import { registryOf, type ModelRecord } from '../profile'
import { pathScope } from './charts'
import { download, find, type App } from './context'
import type { Review } from './evaluation'
import { fmtId, icon } from './icons'

interface Cell { condition:Challenge; a:Score; b:Score }
export function limits(app:App, m:ModelRecord, review:Review) {
  const { spec: kit, behavior } = evaluateKit(m.job.kit, registryOf(app.p))
  const names=[fmtId(review.baseId),fmtId(m.id)]
  const nets=[review.baseline,m.result.network]
  const count=grips.length*delays.length
  app.open('路面と遅延の限界試験',`<div class="stress">
    <p>滑りやすさと、観測が届くまでの待ち時間を変えます。同じ初速と風向きで各${REPEATS}走。数字は灯標を取れた回数です。</p>
    <div class="stress-settings">
      <label>基準の風速<select name="wind">${[0,5,10,15].map(v=>`<option ${v===5?'selected':''} value="${v}">${v} m/s</option>`).join('')}</select></label>
      <label>観測欠落率<select name="loss">${[0,10,25,50].map(v=>`<option value="${v}">${v}%</option>`).join('')}</select></label>
    </div>
    <div class="segmented">${names.map((n,i)=>`<button data-pick="${i}" aria-pressed="${!!i}">${i?'B':'A'}　${n}</button>`).join('')}</div>
    <div class="panel-head"><b>路面係数 ↓</b><small>追加の遅延（ms）→</small></div>
    <div class="heat-grid"></div>
    <div class="limit-key"><span>0 走</span><i></i><span>12 走</span></div>
    <div class="inspection"></div>
    <p class="note">基準は潮見桟橋。欠落した観測の周期では直前の駆動指令を維持します。縦軸はゲーム内の駆動力の倍率です。機体固有の観測遅れは${kit.delay*50} ms。各マスは同じ12配置で比較し、通常の走行試験とは別に集計します。</p>
    <button class="btn wide" id="grid-csv" disabled>限界試験 CSV ${icon('download')}</button>
  </div>`,'lab-dialog')
  const panel=find(app.dialog,'.stress'), grid=find(panel,'.heat-grid'), info=find(panel,'.inspection')
  const wind=find<HTMLSelectElement>(panel,'[name=wind]'), loss=find<HTMLSelectElement>(panel,'[name=loss]')
  const save=find<HTMLButtonElement>(panel,'#grid-csv')
  let selected=1, cell=2*delays.length+3, token=0
  const values:Cell[]=[]
  function inspect() {
    const item=values[cell]
    if (!item) return
    const { a,b,condition:c }=item
    const [first,second]=nets.map(net=>challenge(kit,net,c,review.seed,b.worst,true,behavior))
    const trace=pathScope(first,second)
    info.innerHTML=`<p class="note">路面 ${c.grip.toFixed(2)}　観測遅れ 合計 ${(kit.delay+c.delay)*50} ms</p>
    <table class="compare"><thead><tr><th>条件</th><th>獲得</th><th>平均時間</th><th>電力量</th></tr></thead>
      <tbody>${[a,b].map((s,i)=>`<tr><td>${i?'B':'A'}</td><td>${s.success} / ${s.n}</td><td>${s.time.toFixed(2)} s</td><td>${s.energy.toFixed(3)} Wh</td></tr>`).join('')}</tbody></table>
      <p class="note">Bの最も遅い走行　/　破線 A ・ 朱線 B</p>${trace.html}`
    trace.progress(info,trace.duration)
  }
  function show() {
    grid.innerHTML='<span></span>'+delays.map(d=>' <span>'+d*50+'</span>').join('')+
      values.map(({condition:c,a,b},i)=>{
        const s=selected?b:a, n=s.success
        const color=n===REPEATS?'#00645e':n>=9?'#3b8374':n>=6?'#a1c2a2':n>=3?'#e6ca85':n?'#e6915b':'#b9392a'
        return (i%delays.length===0?' <span>'+c.grip.toFixed(2)+'</span>':'')+
          `<button aria-label="路面${c.grip}、追加${c.delay*50}ミリ秒、${n}走獲得" data-cell="${i}" aria-pressed="${i===cell}" style="background:${color};color:${n>=9||n===0?'#fffbe5':'#153335'}">${n}</button>`
      }).join('')
    grid.querySelectorAll<HTMLButtonElement>('button').forEach(btn=>btn.onclick=()=>{
      cell=Number(btn.dataset.cell)
      grid.querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed','false')
      btn.setAttribute('aria-pressed','true');inspect()
    })
  }
  function run() {
    const local=++token
    values.length=0;save.disabled=true
    grid.innerHTML=''
    const windSpeed=Number(wind.value), failure=Number(loss.value)/100
    function row() {
      if(local!==token||!panel.isConnected||!app.dialog.open) return
      const grip=grips[values.length/delays.length]
      for (const delay of delays) {
        const condition={wind:windSpeed,loss:failure,grip,delay}
        const [a,b]=nets.map(net=>summarize(Array.from({length:REPEATS},(_,i)=>challenge(kit,net,condition,review.seed,i,false,behavior))))
        values.push({condition,a,b})
      }
      show()
      if (values.length===count) {save.disabled=false;inspect()}
      else {info.textContent='試験中　'+values.length+' / '+count;requestAnimationFrame(row)}
    }
    info.textContent='試験中　0 / '+count
    requestAnimationFrame(row)
  }
  wind.onchange=loss.onchange=run
  panel.querySelectorAll<HTMLButtonElement>('[data-pick]').forEach(btn=>btn.onclick=()=>{
    selected=Number(btn.dataset.pick)
    panel.querySelectorAll('[data-pick]').forEach(el=>el.setAttribute('aria-pressed',String(el===btn)))
    show()
  })
  save.onclick=()=>{
    const csv=['model,seed,wind,loss,grip,extra_delay_ms,runs,success,time_s,energy_Wh,exits']
    for (const {a,b,condition:c} of values) for(const [i,s] of [a,b].entries()){
      csv.push([names[i],review.seed,c.wind,c.loss,c.grip,c.delay*50,s.n,s.success,s.time,s.energy,s.exits].join(','))
    }
    download('nagiura-limits-'+names[1]+'.csv',csv.join('\r\n'),'text/csv')
  }
  run()
}
