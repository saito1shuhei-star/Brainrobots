import { HZ } from '../engine/dynamics'
import { limit, type Planar } from '../engine/math'
import { teacher } from '../engine/policy'
import type { Correction, DataOptions, RecordSet } from '../engine/study'
import { find, type App } from './context'
import { icon } from './icons'

type Samples = Pick<RecordSet,'manual'|'corrections'>
const reasons = {exit:'輪から離脱',contact:'接触後',away:'遠ざかる',cruise:'通常走行'}
const colors = { before:'#fff4d3', after:'#72ebd0', lamp:'#ffc254' }
const sign = (x:number) => (x>0?'+':'')+x.toFixed(2)

function compass(o: Correction, original:Planar | undefined, target:Planar, editable:boolean) {
  const cx=113, cy=111, side=79, dx=o.dx, dz=o.dz, dist=Math.hypot(dx,dz)
  function vector(v:Planar,color:string,dashed=false) {
    const len=Math.hypot(v.x,v.z)*side, angle=Math.atan2(v.z,v.x)*180/Math.PI
    if (len<4) return `<circle r="5" fill="${color}" />`
    return `<g transform="rotate(${angle})" fill="${color}"><path d="M0 0H${len}" fill="none"
      stroke-width="3.5" stroke="${color}" ${dashed?'stroke-dasharray="5 4"':''}/>
      <path d="M${len} 0l-11 5 2-5-2-5Z"/></g>`
  }
  const d = 94/Math.max(1e-6,dist)
  return `<svg class="scope direction-chart" viewBox="0 0 426 220" aria-label="灯標の方角と駆動指令。上が競技場の奥です">
    <g transform="translate(${cx},${cy})">
      <circle r="${side}" stroke="#a9e3d4" stroke-width="1.3" fill="#123f47"/>
      <circle r="40" stroke="#82b8b0" stroke-dasharray="4 3" fill="none"/>
      <path d="M-79 0H79M0-79V79" stroke="#8eafa6" opacity=".75"/>
      <path d="M0 -9L7 0 0 9-7 0Z" transform="translate(${dx*d} ${dz*d})" fill="${colors.lamp}"/>
      ${original?vector(original,colors.before,true):''}
      ${vector(target,colors.after)}
      <circle r="3.5" fill="white"/>
    </g>
    <g transform="translate(235,32)" font-size="14">
      <text fill="${colors.lamp}">◆　灯標の方角</text>
      <text y="26" font-size="18" fill="#fff6d8">水平 ${dist.toFixed(2)} m</text>
      <text y="62" fill="${colors.before}">${original?'試合の指令':'試合の指令なし'}</text>
      <text y="87" font-size="18" fill="${colors.before}">${original?sign(original.x)+'　'+sign(original.z):'—'}</text>
      <text y="123" fill="${colors.after}">${editable?'教える指令':'手本なら'}</text>
      <text y="148" font-size="18" fill="${colors.after}">${sign(target.x)}　${sign(target.z)}</text>
    </g></svg>`
}

// The dialog always writes to a separate draft. Closing it cannot modify the match or a stored model.
export class EditLog {
  private skipped = { corrections:new Set<number>(), manual:new Set<number>() }
  private constructor(private entries:Samples) {}

  static from(samples?:Samples) {
    if (!samples || !samples.corrections.length && !samples.manual.length) return
    return new EditLog(structuredClone({corrections:samples.corrections,manual:samples.manual}))
  }
  selection():Samples {
    return {
      corrections:this.entries.corrections.filter((_,i)=>!this.skipped.corrections.has(i)),
      manual:this.entries.manual.filter((_,i)=>!this.skipped.manual.has(i)),
    }
  }

  open(app:App, options:DataOptions, commit:(s:EditLog)=>void) {
    const draft=new EditLog(structuredClone(this.entries))
    draft.skipped=structuredClone(this.skipped)
    let mode:keyof Samples=draft.entries.corrections.length?'corrections':'manual', index=0
    let automatic=options.useLog, human=options.useHuman
    app.open('試合記録を編集','<div class="training-log"></div>','lab-dialog')
    const panel=find(app.dialog,'.training-log')
    const byId=(key:string) => find<HTMLButtonElement>(panel,'[data-log="'+key+'"]')
    function render() {
      const isAuto = mode==='corrections', list=draft.entries[mode], exclude=draft.skipped[mode]
      const enabled=isAuto?automatic:human
      const correction=isAuto ? draft.entries.corrections[index] : undefined
      const input=draft.entries.manual[index]
      const obs=correction??input.obs
      const original=isAuto?correction?.steer:input.steer
      const tick=correction?.tick??(!isAuto?input.tick:undefined)
      const enabledCount=list.length-exclude.size
      const label=isAuto?reasons[correction?.cause??'cruise']:'自分の操作'
      panel.innerHTML=`<div class="segmented">
        <button data-log="corrections" aria-pressed="${isAuto}" ${!draft.entries.corrections.length?'disabled':''}>修正例　${draft.entries.corrections.length}</button>
        <button data-log="manual" aria-pressed="${!isAuto}" ${!draft.entries.manual.length?'disabled':''}>手動　${draft.entries.manual.length}</button>
        </div>
        <div class="panel-head"><b>${label}　${tick===undefined?'':(tick/HZ).toFixed(2)+' s'}</b>
          <div class="mini-pager"><button data-log="prev" aria-label="前の例">${icon('left')}</button>
          ${index+1} / ${list.length}<button data-log="next" aria-label="次の例">${icon('right')}</button></div></div>
        <div class="compass"></div>
        <p class="note">${isAuto?'円の中をドラッグして修正指令を指定。上下左右のキーでも調整できます。':'試合の指令をそのまま使います。緑は同じ観測に対する手本の指令です。'} 上が奥、右が横の正方向です。</p>
        <div class="stats"><div><span>速度</span><b>${Math.hypot(obs.vx,obs.vz).toFixed(1)}<small>m/s</small></b></div>
          <div><span>観測遅れ</span><b>${Math.round(obs.delay*1000)}<small>ms</small></b></div>
          <div><span>採用</span><b>${enabledCount}<small>/ ${list.length}</small></b></div></div>
        <input class="log-scroll" aria-label="記録番号" type="range" min="0" max="${list.length-1}" value="${index}">
        <div class="split-links"><button data-log="exclude" class="link">${exclude.has(index)?'この例を戻す':'この例を外す'}</button>
          ${isAuto?'<button data-log="default" class="link">手本に戻す</button>':''}
          <button data-log="all" class="link">全件戻す</button></div>
        ${isAuto?'<div class="split-links"><button data-log="incidents" class="link">離脱・接触・逆走だけ採用</button><small class="amended"></small></div>':''}
        <label class="check"><input type="checkbox" ${enabled&&enabledCount?'checked':''} ${!enabledCount?'disabled':''}>${isAuto?'修正例':'手動操縦'}を次の実演に加える</label>
        <button data-log="apply" class="btn hot wide">この選択で実演を準備 ${icon('check')}</button>
        <p class="note">元の試合記録は残ります。「実演を収集」してから学習を開始してください。</p>`
      const chart=find(panel,'.compass')
      function draw() {
        const goal=correction?.target??teacher(obs,options.style)
        chart.innerHTML=compass(obs,original,goal,isAuto)
        if (isAuto) find(panel,'.amended').textContent=correction?.target?'手直し済み':'自動の手本'
        chart.classList.toggle('excluded',exclude.has(index))
      }
      draw()
      if (correction) {
        chart.setAttribute('tabindex','0')
        chart.setAttribute('aria-label','修正指令。矢印キーで調整')
        chart.classList.add('editable')
        const adjust=(x:number,z:number)=>{
          correction.target=limit(x,z)
          automatic=true; exclude.delete(index)
        }
        function drag(e:PointerEvent) {
          if (!chart.hasPointerCapture(e.pointerId)) return
          const b=chart.getBoundingClientRect(), scale=426/b.width
          adjust(((e.clientX-b.left)*scale-113)/79,((e.clientY-b.top)*scale-111)/79)
          draw()
        }
        chart.onpointerdown=e=>{
          const b=chart.getBoundingClientRect()
          if ((e.clientX-b.left)/b.width>0.51) return
          chart.setPointerCapture(e.pointerId); drag(e)
        }
        chart.onpointermove=drag
        chart.onlostpointercapture=()=>render()
        chart.onkeydown=e=>{
          if (!e.key.startsWith('Arrow')) return
          e.preventDefault()
          const goal=correction.target??teacher(correction,options.style)
          adjust(goal.x+0.05*(Number(e.key==='ArrowRight')-Number(e.key==='ArrowLeft')),
            goal.z+0.05*(Number(e.key==='ArrowDown')-Number(e.key==='ArrowUp')))
          render(); find(panel,'.compass').focus({preventScroll:true})
        }
        byId('default').onclick=()=>{ delete correction.target;render() }
        byId('incidents').onclick=()=>{
          exclude.clear()
          draft.entries.corrections.forEach((v,i)=>{ if(!v.cause||v.cause==='cruise') exclude.add(i) })
          automatic=true;render()
        }
      }
      byId('all').onclick=()=>{exclude.clear();render()}
      byId('exclude').onclick=()=>{ if(exclude.has(index)) exclude.delete(index); else exclude.add(index); render() }
      const toggle=find<HTMLInputElement>(panel,'[type=checkbox]')
      toggle.onchange=()=>{ if(isAuto) automatic=toggle.checked; else human=toggle.checked }
      for (const key of ['corrections','manual'] as const) byId(key).onclick=()=>{mode=key;index=0;render()}
      const scroll=find<HTMLInputElement>(panel,'.log-scroll')
      scroll.onchange=()=>{index=scroll.valueAsNumber;render()}
      byId('prev').onclick=()=>{index=(index+list.length-1)%list.length;render()}
      byId('next').onclick=()=>{index=(index+1)%list.length;render()}
      byId('apply').onclick=()=>{
        const selection=draft.selection()
        options.useLog=automatic && selection.corrections.length>0
        options.useHuman=human && selection.manual.length>0
        app.close();commit(draft)
      }
    }
    render()
  }
}
