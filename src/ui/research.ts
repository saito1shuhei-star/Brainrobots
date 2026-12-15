import { bodies, cloneKit, evaluateKit, specKey, validateBuild, type Venue } from '../engine/catalog'
import { inputs, type Curve, type Goal } from '../engine/policy'
import {
  checkIds, collect, defaultData, defaultTraining, examine, REPEATS, study, trial,
  objectives, type Check, type DataOptions, type Practice, type RecordSet, type StudyJob, type StudyResult,
} from '../engine/study'
import { active, current, recentLog, recordStudy, registryOf, type ModelRecord } from '../profile'
import { comparePlot, lossPlot, networkMap, pathScope, plot, blue, type Metric } from './charts'
import { EditLog } from './teaching'
import { limits } from './limits'
import { download, find, type App, type Screen } from './context'
import { duel, registry, resultView, totalView, type Review } from './evaluation'
import { fmtId, heading, icon, pad, tool } from './icons'
import {
  collectPanel, experimentHeader, learningStatus, partsName, practicePlot, testStand, trainPanel, type Collection,
} from './labPanels'
import { notebook } from './notes'
import { asset, portable } from '../assets'

type Tab = 'data'|'train'|'test'|'ledger'
const tabs: Record<Tab,string> = { data:'実演収集', train:'模倣学習', test:'走行試験', ledger:'配備台帳' }
const nextSeed = (seed:number) => (Math.imul(seed,1664525)+1013904223) & 0x3fffffff

export function research(app:App): Screen {
  const { p,root,dialog } = app
  let options:DataOptions = { ...defaultData(), useLog:!!recentLog(p)?.corrections.length }
  let config = defaultTraining()
  let tab:Tab = 'data', data:Collection|undefined, demo = 0
  let set:RecordSet|undefined
  let samples=EditLog.from(recentLog(p))
  let archived=false
  let selected = p.models.find(m => specKey(m.job.kit) === specKey(current(p))) ?? p.models[0]
  let review:Review|undefined
  let clock = 0, scope: ReturnType<typeof pathScope>|undefined
  let moving = !p.reduced, completed:ModelRecord|undefined, curve:Curve[] = []
  let extra:Practice[]=[]
  let scheduler: Worker|undefined, busy = false, runToken = 0
  let workerURL: string|undefined
  let retryTimer = 0
  const reg = () => registryOf(p)
  const machineEval = () => evaluateKit(current(p), reg())
  const machine = () => machineEval().spec
  root.innerHTML = `<section class="screen laboratory">
    ${heading('PHYSICAL AI　/　07','研究室','home',`<button class="handbook" data-action="notes">${icon('book')}研究ノート</button>`+tool('lab-guide','研究の進め方','help'))}
    <div class="lab-inner"><div class="specimen-slot"></div><nav class="lab-tabs" aria-label="研究の手順"></nav>
      <div class="lab-panels"></div>
      <footer class="lab-foot">仮想試験　/　物理演算 60 Hz ・ 制御 20 Hz　　学習と推論はこの端末で実行</footer>
    </div></section>`
  const area = find(root,'.laboratory'), panels = find(root,'.lab-panels')
  function source():RecordSet {
    const log = samples?.selection()
    return { options:{...options}, corrections:options.useLog ? log?.corrections ?? [] : [], manual:options.useHuman ? log?.manual ?? [] : [] }
  }
  function latest() {
    samples=EditLog.from(recentLog(p)); archived=false
    options.useLog=!!recentLog(p)?.corrections.length
    options.useHuman=false
  }
  function reset() {
    demo=0; set=undefined; data=undefined; completed=undefined; curve=[]
  }
  function gather(from?:RecordSet) {
    const check = validateBuild(current(p), reg())
    if (!check.valid) {
      app.notice('装備エラーを解消してください: ' + check.errors[0].message)
      return false
    }
    set = from ?? source()
    data = collect(machine(),set)
    demo=0; completed=undefined; curve=[]
    return true
  }
  function pickModel(model:ModelRecord) {
    selected = model
    const { result,job } = selected
    review = { a:result.base, b:result.candidate, seed:job.examSeed, check:'storm', run:result.base.by.storm.worst,
      metric:'error',baseId:model.previous,baseline:job.baseline }
  }
  function scopeUI() {
    const el = panels.querySelector<HTMLInputElement>('#trace-time')
    if (el) el.oninput = () => {
      moving=false; clock=el.valueAsNumber; scope?.progress(panels,clock); syncPlay()
    }
    if (scope) scope.progress(panels,clock)
    syncPlay()
  }
  function syncPlay() {
    const key = panels.querySelector('[data-action="animate"]')
    if (key) key.innerHTML = icon(moving?'pause':'play')
  }
  function render(rewind=false) {
    const top = area.scrollTop
    if (tab==='train' && !data) tab='data'
    if (tab==='test' && !selected) tab='data'
    find(root,'.specimen-slot').innerHTML = experimentHeader(p)
    find(root,'.lab-tabs').innerHTML = Object.entries(tabs).map(([id,title],i) =>
      `<button aria-pressed="${id===tab}" data-action="tab" data-id="${id}" ${busy || (id==='train'&&!data) || (id==='test'&&!selected) ? 'disabled' : ''}><span>${pad(i+1)}</span>${title}</button>`).join('')
    scope=undefined; clock=0; moving=!p.reduced
    panels.dataset.tab = tab
    if (tab === 'data') {
      if (data) scope=pathScope(data.demos[demo],null)
      panels.innerHTML=collectPanel(p,options,data,demo,scope?.html ?? '',samples?.selection(),archived)
    }
    if (tab==='train') panels.innerHTML=trainPanel(options,config,data!,curve,busy,!!completed,extra)
    if (tab==='test') {
      if (!review) pickModel(selected)
      const r=review!, ev=evaluateKit(selected.job.kit, reg()), m=ev.spec, b=ev.behavior
      const base=trial(m,r.baseline,r.check,r.seed,r.run,true,b)
      const candidate=trial(m,selected.result.network,r.check,r.seed,r.run,true,b)
      scope = pathScope(base,candidate)
      panels.innerHTML=resultView(p,selected,r,base,candidate,scope.html)
      const compare=panels.querySelector<HTMLSelectElement>('.compare-source select')
      if (compare) compare.onchange=()=>{
        r.baseId=Number(compare.value)
        r.baseline=r.baseId===selected.previous ? selected.job.baseline : p.models.find(v=>v.id===r.baseId)?.result.network??null
        r.a=examine(m,r.baseline,r.seed,b)
        r.run=r.a.by[r.check].worst
        render()
      }
      const metric=find<HTMLSelectElement>(panels,'.metric-picker')
      metric.onchange=()=>{
        r.metric=metric.value as Metric
        find(panels,'.metric-plot').innerHTML=comparePlot(base,candidate,r.metric)
      }
    }
    if (tab==='ledger') panels.innerHTML=registry(p)
    scopeUI()
    area.scrollTop=rewind ? 0 : top
  }
  function navigate(next:Tab) { tab=next; render(true) }
  function inspect(model:ModelRecord) { pickModel(model); navigate('test') }
  function releaseWorker() {
    scheduler?.terminate(); scheduler=undefined
    if (workerURL) URL.revokeObjectURL(workerURL)
    workerURL=undefined
  }
  function stop() {
    busy=false
    runToken++
    releaseWorker()
    clearTimeout(retryTimer)
  }
  function progress(c:Curve|Practice) {
    if ('cycle' in c) extra.push(c)
    else curve.push(c)
    const status=panels.querySelector<HTMLElement>('.learning-status')
    if (status) status.innerHTML=learningStatus(config,curve,true,extra)
  }
  function trainModel() {
    if (!data || !set || busy) return
    const check = validateBuild(current(p), reg())
    if (!check.valid) {
      app.notice('装備エラーを解消してください: ' + check.errors[0].message)
      return
    }
    const customModules = (p.customModules.parts.length || p.customModules.synergies.length)
      ? structuredClone(p.customModules)
      : undefined
    const job:StudyJob={
      kit:cloneKit(current(p)),config:{...config},set,baseline:active(p)?.result.network??null,examSeed:53291,
      ...(customModules ? { customModules } : {}),
    }
    const token=++runToken
    busy=true; curve=[]; extra=[]; completed=undefined; app.audio.play('train'); render()
    function failure() {
      if (token!==runToken) return
      stop(); curve=[]; render(); app.notice('学習を完了できませんでした。実演数を減らしてお試しください。')
    }
    function finish(result:StudyResult) {
      if (token!==runToken) return
      try {
        const model=recordStudy(p,job,result)
        stop(); pickModel(model); curve=result.curve; extra=result.refinement??[]; completed=model
        app.save(); app.audio.play('ready'); render()
        app.notice(fmtId(model.id)+' の学習と、未使用の配置での走行試験が終わりました')
      } catch { failure() }
    }
    function local() {
      if (token!==runToken) return
      releaseWorker(); curve=[]; extra=[]
      const iterator=study(job)
      function advance() {
        if (token!==runToken) return
        try {
          const next=iterator.next()
          if (next.done) finish(next.value)
          else { progress(next.value); retryTimer=window.setTimeout(advance,0) }
        } catch { failure() }
      }
      advance()
    }
    try {
      if (portable) {
        workerURL = URL.createObjectURL(new Blob([asset('trainer.js')],{type:'text/javascript'}))
        scheduler = new Worker(workerURL)
      } else scheduler = new Worker(new URL('../engine/trainer.worker.ts',import.meta.url),{type:'module'})
      scheduler.onerror=e=>{ e.preventDefault(); local() }
      scheduler.onmessage=({data:message})=>{
        if (token!==runToken) return
        if (message.progress) progress(message.progress)
        else if (message.result) finish(message.result)
        else failure()
      }
      scheduler.postMessage(job)
    } catch { local() }
  }
  function mount(m:ModelRecord) {
    const kit=m.job.kit, switchKit=specKey(kit)!==specKey(current(p))
    if (switchKit) {
      p.body=kit.body
      p.lineup[kit.body]={ ...cloneKit(kit), paint:p.lineup[kit.body].paint }
      reset(); options=defaultData(); latest()
    }
    p.deployed[kit.body]=m.id
    app.close(); app.save(); app.audio.play('deploy'); render()
    app.notice(bodies[p.body].name+'に '+fmtId(m.id)+' を搭載しました')
  }
  function confirmKit(m:ModelRecord, action:'mount'|'clone') {
    const kit=m.job.kit
    function apply() {
      if (action==='mount') { mount(m); return }
      p.body=kit.body
      p.lineup[p.body]={...cloneKit(kit),paint:p.lineup[p.body].paint}
      options={ ...m.job.set.options }
      config={...m.job.config}
      samples=EditLog.from(m.job.set)
      archived=!!samples
      if (!samples) samples=EditLog.from(recentLog(p))
      gather(structuredClone(m.job.set)); app.close();app.save();navigate('train')
    }
    if (specKey(kit)===specKey(current(p))) { apply(); return }
    app.open('学習時の装備に変更しますか',`<p>${fmtId(m.id)} は${bodies[kit.body].name}専用です。機体と装備を下記に変更し、塗装は維持します。</p>
      <p>${partsName(kit, reg())}</p><div class="row"><button class="btn" data-action="close">やめる</button>
      <button class="btn hot" id="apply">変更して${action==='mount'?'搭載':'実験'}</button></div>`)
    find(dialog,'#apply').onclick=apply
  }

  function report() {
    if (!review) return
    const ev = evaluateKit(selected.job.kit, reg())
    const csv=['model,seed,condition,run,policy,success,time_s,energy_Wh,exits,closest_m,peak_m_s']
    for (const key of checkIds) for (let i=0;i<REPEATS;i++) {
      for (const [side,net] of [review.baseline,selected.result.network].entries()) {
        const trace=trial(ev.spec,net,key,review.seed,i,false,ev.behavior)
        csv.push([fmtId(side?selected.id:review.baseId),review.seed,key,i+1,side?'B':'A',
          Number(trace.success),trace.time,trace.energy,trace.exits,trace.closest,trace.peak].join(','))
      }
    }
    download('nagiura-'+fmtId(selected.id)+'-'+review.seed+'.csv',csv.join('\r\n'),'text/csv')
  }
  function network() {
    const net=completed?.result.network
    app.open('観測から駆動へ',`${networkMap(config.width,net)}
      <p>${net?'線は学習した重みです。緑は正、朱色は負。濃いほど絶対値が大きくなります。':'学習前の接続図です。入力ごとの信号を全ての隠れ層の素子に送ります。'}</p>
      <p class="note">入力　${inputs.join('、')}。上下移動は別の制御器で扱います。</p>
      <h3>水平方向の指令</h3><p>隠れ層と出力に tanh を使う全結合ネットワークです。水平2軸で重みを共有し、反転した入力も合わせて左右の偏りを抑えます。</p>`)
  }
  render()
  return {
    leave:stop,
    cancel(){ if (busy) { stop();curve=[];render() } else app.go('home') },
    tick(dt) {
      if (!scope || !moving || dialog.open) return
      clock=(clock+dt)%(scope.duration+0.85)
      scope.progress(panels,clock)
      const slider=panels.querySelector<HTMLInputElement>('#trace-time')
      if (slider) slider.value=String(Math.min(clock,scope.duration))
    },
    act(name,button) {
      const id=button.dataset.id!
      if (name==='notes') {app.open('研究ノート',notebook(),'library');return}
      if (name==='lab-guide') {
        app.open('研究の進め方',`<h3>01　手本を集める</h3><p>まずは初期設定で「実演を収集」。仮想の走行データを集め、操作の手本を作ります。</p>
        <h3>02　動きを学習</h3><p>「学習を開始」でこの端末の中で小型モデルを学習します。別の画面へ移動すると進行中の学習が止まります。</p>
        <h3>03　候補を比べる</h3><p>獲得数、時間、電力を確認して搭載。次の試合の自動操縦に使われます。未搭載の候補も配備台帳に残ります。</p>
        <h3>04　試合を持ち帰る</h3><p>直近の走行から修正例を追加。左右の操作をまねさせたいときは試合でスティックかWASDを使ってください。記録は各機体につき最新の1試合です。</p>`);return
      }
      if (name==='stop') {stop(); curve=[]; render(); app.notice('学習を中止しました'); return}
      if (busy && name!=='network' && name!=='samples') return
      if (name==='tab') {navigate(id as Tab);return}
      if (name==='new') {reset(); options=defaultData(); latest(); config=defaultTraining(); navigate('data');return}
      if (name==='latest') {reset();latest();render();return}
      if (name==='curate' && samples) {
        samples.open(app,options,updated=>{
          samples=updated; reset(); render()
        })
        return
      }
      if (name==='id-test' || (name==='adjust' && !options.calibrated)) {
        app.open('駆動のシステム同定',testStand(current(p), reg()),'lab-dialog');return
      }
      if (['style','runs','venue','spread','adjust','calibrate','correct','human','shuffle'].includes(name)) {
        if (name==='style') options.style=id as DataOptions['style']
        if (name==='runs') options.runs=Number(id)
        if (name==='venue') options.venue=id as Venue
        if (name==='spread') options.spread=!options.spread
        if (name==='adjust') options.calibrated=false
        if (name==='calibrate') {options.calibrated=true;app.close()}
        if (name==='correct') options.useLog=!options.useLog
        if (name==='human') options.useHuman=!options.useHuman
        if (name==='shuffle') options.seed=nextSeed(options.seed)
        reset();render();return
      }
      if (name==='collect') {
        if (!gather()) return
        render();app.audio.play('ready')
        if (panels.clientWidth<820) find(panels,'.lab-viz').scrollIntoView({block:'start'})
        return
      }
      if (name==='demo-next' || name==='demo-back') {demo=(demo+options.runs+(name==='demo-next'?1:-1))%options.runs;render();return}
      if (name==='animate') { moving=!moving;syncPlay();return }
      if (name==='demo-details' && data) {
        const run=data.demos[demo]
        app.open('手本走行 '+pad(demo+1),`<p>最高速度 ${run.peak.toFixed(2)} m/s　離脱 ${run.exits} 回</p>
          ${plot([{name:'水平速度',values:run.points.map(pt=>pt.speed),color:blue}],'時間（秒）','速度（m/s）',run.time)}
          ${plot([{name:'横',values:run.points.map(pt=>pt.ax),color:blue},{name:'奥行き',values:run.points.map(pt=>pt.az),color:'#d54928',dash:true}],'時間（秒）','駆動指令',run.time)}`,'lab-dialog')
        return
      }
      if (name==='to-train') {navigate('train');return}
      if (name==='to-test' && completed) {inspect(completed);return}
      if (name==='samples' && data && set) {
        const n=set.options
        app.open('実演の内訳',`<p>配置シード　${n.seed}</p>
        <p>手本${n.runs}走のうち、学習用${n.runs*3/4}走、検証用${n.runs/4}走。1回の観測につき横と奥行きの2つの指令を使います。</p>
        <p>追加した修正例　${set.corrections.length}件<br>手動操縦　${set.manual.length}件</p>
        <p class="note">試合の修正例は輪の離脱・接触・遠ざかる場面を優先。手動操縦は加速・制動中を除く最大160件の直近入力です。</p>`);return
      }
      if (name==='network') {network();return}
      if (name==='search') {
        if (id==='off') delete config.search
        else config.search=id as Goal
        curve=[]; extra=[]; completed=undefined; render();return
      }
      if (name==='epochs' || name==='rate' || name==='width') {config[name]=Number(id); curve=[]; completed=undefined;render();return}
      if (name==='train') {trainModel();return}
      if (name==='factory') {p.deployed[p.body]=0;app.save();render();app.notice('標準制御に戻しました');return}
      if (name==='inspect'||name==='fit'||name==='clone') {
        const m=p.models.find(m=>m.id===Number(id))!
        if (name==='inspect') inspect(m)
        else confirmKit(m,name==='clone'?'clone':'mount')
        return
      }
      if (!selected || !review) return
      if (name==='check') {
        review.check=id as Check;review.run=review.a.by[review.check].worst;render()
        if (panels.clientWidth<820) find(panels,'.lab-viz').scrollIntoView({block:'start'})
      }
      if (name==='trial-next'||name==='trial-back') {review.run=(review.run+REPEATS+(name==='trial-next'?1:-1))%REPEATS;render()}
      if (name==='worst') {review.run=review.b.by[review.check].worst;render()}
      if (name==='deploy') confirmKit(selected,'mount')
      if (name==='aggregate') app.open('全条件の集計',totalView(review))
      if (name==='duel') app.open('同じ機体で自動対戦',duel(selected,review,p.customModules))
      if (name==='limits') limits(app,selected,review)
      if (name==='export-report') report()
      if (name==='history') {
        const {set:s,config:c}=selected.job
        app.open(fmtId(selected.id)+' の学習記録',`<p>${partsName(selected.job.kit, reg())}</p>
        <p>実演 ${s.options.runs}走 ・ 隠れ層 ${c.width} ・ 学習率 ${c.rate} ・ ${c.epochs}周</p>
        ${lossPlot(selected.result.curve)}
        ${c.search&&selected.result.refinement?.length ? `<h3>追加練習　${objectives[c.search].title}</h3>${practicePlot(selected.result.refinement)}` : ''}
        ${networkMap(c.width,selected.result.network)}
        <p class="note">緑が正、朱色が負の重みです。濃い線ほど絶対値が大きくなります。</p>`,'lab-dialog')
      }
      if (name==='retest') {
        const seed=nextSeed(review.seed), ev=evaluateKit(selected.job.kit, reg())
        review={...review, seed,a:examine(ev.spec,review.baseline,seed,ev.behavior),b:examine(ev.spec,selected.result.network,seed,ev.behavior)}
        review.run=review.a.by[review.check].worst
        render();app.notice('別の配置で再試験しました。台帳の元の成績は維持します')
      }
    },
  }
}
