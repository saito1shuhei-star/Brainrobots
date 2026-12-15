import { bodies, defaultRegistry, SLOT_IDS, spec, venueIds, venues, type Kit, type ModuleRegistry } from '../engine/catalog'
import { mean } from '../engine/math'
import { sizeOf, type Curve, type TrainOptions } from '../engine/policy'
import { generations, identify, lanes, objectives, pairs, type collect, type DataOptions, type Practice, type RecordSet } from '../engine/study'
import { active, current, recentLog, registryOf, type Profile } from '../profile'
import { blue, ink, lossPlot, networkMap, orange, plot } from './charts'
import { fmtId, icon, pad } from './icons'
import { asset } from '../assets'

export const partsName = (k: Kit, reg: ModuleRegistry = defaultRegistry) =>
  SLOT_IDS.map(slot => reg.partsById.get(k.slots[slot])?.name ?? k.slots[slot]).join(' ・ ')
export const machineImage = (k:Kit) => asset('machines/'+k.body+'-'+k.paint+'.webp')
export type Collection = ReturnType<typeof collect>

export function experimentHeader(p: Profile) {
  const k = current(p)
  return `<div class="specimen">
    <img src="${machineImage(k)}" alt="">
    <div><small>${bodies[k.body].serial}　/　${fmtId(active(p)?.id ?? 0)}</small><b>${bodies[k.body].name}</b></div>
    <span>${partsName(k, registryOf(p))}</span>
    <button data-action="workshop" class="link">${icon('workshop')}整備</button></div>`
}

export function switcher(name:string,label:string,value: number|string,options: (string|number)[][]) {
  return `<div class="input-row"><div class="input-title">${label}</div>
    <div class="segmented" aria-label="${label}">${options.map(([id,text]) =>
      `<button aria-pressed="${id===value}" data-action="${name}" data-id="${id}">${text}</button>`).join('')}</div></div>`
}

function toggle(action:string,title:string,desc:string,checked:boolean,disabled=false) {
  return `<button class="toggle" data-action="${action}" aria-pressed="${checked}" ${disabled ? 'disabled' : ''}>
    <span><b>${title}</b><small>${desc}</small></span><i></i></button>`
}

export function testStand(kit: Kit, reg: ModuleRegistry = defaultRegistry) {
  const machine = spec(kit, reg), data = identify(machine)
  return `<p>信号を切り替えて駆動の応答を3秒間計測しました。最初の2秒で機体の個体差を推定し、残り1秒で予測のずれを調べています。</p>
    ${plot([
      { name:'設計値', color:ink, values:data.before.pred, dash:true },
      { name:'仮想計測', color:orange, values:data.measured },
      { name:'同定後', color:blue, values:data.after.pred, dash:true },
    ],'時間（秒）','加速度（m/s²）',3,2/3)}
    <div class="stats">
      <div><span>出力倍率</span><b>${data.gain.toFixed(3)}</b></div>
      <div><span>設計時定数</span><b>${Math.round(machine.lag*1000)}<small>ms</small></b></div>
      <div><span>推定時定数</span><b>${Math.round(data.lag*1000)}<small>ms</small></b></div>
    </div>
    <p>検証区間の加速度のずれ（RMSE）<br><strong>${data.before.rmse.toFixed(3)} → ${data.after.rmse.toFixed(3)} m/s²</strong></p>
    <p class="note">仮想試験台の結果です。同定値を使うと、手本走行での駆動の立ち上がりと出力倍率が変わります。</p>
    <button class="btn hot wide" data-action="calibrate">同定値を採用 ${icon('check')}</button>`
}

export function collectPanel(p:Profile,o:DataOptions,data:Collection | undefined,run:number,scope:string,
  samples?: Pick<RecordSet,'corrections'|'manual'>, archived=false) {
  const log = recentLog(p)
  const training = data?.lesson.train.length ?? 0, test = data?.lesson.valid.length ?? 0
  const count = samples?.corrections.length ?? 0, manual = samples?.manual.length ?? 0
  const experiment = data ? `<div class="panel-head"><h3>手本走行　${pad(run+1)} / ${o.runs}</h3>
    <div class="mini-pager"><button data-action="demo-back" aria-label="前の走行">${icon('left')}</button><button data-action="demo-next" aria-label="次の走行">${icon('right')}</button></div></div>
    ${scope}
    <div class="trace-bar"><button data-action="animate" aria-label="再生と停止">${icon('pause')}</button>
      <input id="trace-time" type="range" step="0.01" aria-label="手本の再生位置" min="0" max="${data.demos[run].time}" value="0">
      <button class="link" data-action="demo-details">計測値</button></div>
    <div class="sample-grade"><span>${run%4 === 3 ? '検証用' : '学習用'}　/　${data.demos[run].success ? '獲得' : '時間切れ'}</span>
    <span>${data.demos[run].time.toFixed(2)} s　${data.demos[run].energy.toFixed(2)} Wh</span></div>
    <div class="stats"><div><span>学習サンプル</span><b>${training/2}</b></div><div><span>検証サンプル</span><b>${test/2}</b></div>
    <div><span>平均時間</span><b>${mean(data.demos.map(d=>d.time)).toFixed(2)}<small>s</small></b></div></div>
    <p class="note">${venueIds.map(v=>venues[v].name+' '+data.counts[v]+'走').join('　')}。4走に1走は検証専用。試合の追加データは学習専用です。</p>
    <button data-action="to-train" class="btn hot wide">模倣学習へ ${icon('arrow')}</button>` :
    `<div class="lab-intro">
      <div class="intro-art"><img src="${machineImage(current(p))}" alt="">
        <div class="crosshair"></div><b>${bodies[p.body].serial}</b><small>20 Hz　/　走行制御</small>
      </div>
      <h3>${log?'試合の続きを、試験台で。':'灯標の真ん中で止まれるか。'}</h3>
      <p>${log?venues[log.venue].name+'の走行記録が届きました。修正例を手本と混ぜて、次の試合に備えましょう。':'まずは手本を集めよう。駆動をかける瞬間と緩める瞬間を、相棒が学習します。'}</p>
      <p class="note">手本はこの端末で走る制御器が作ります。学習後に比較試験を行い、気に入った走りだけを機体へ。</p>
    </div>`
  return `<section class="lab-controls">
    <div class="panel-head"><h2>実演を集める</h2><button class="link" data-action="id-test">${icon('chart')}駆動を計測</button></div>
    ${switcher('style','手本の走り方',o.style,[['swift','先着を狙う'],['eco','省電力で走る']])}
    ${switcher('runs','手本の数',o.runs,[[12,'12 走'],[32,'32 走'],[64,'64 走']])}
    <div class="toggles">
    ${toggle('spread','環境を混ぜる','3会場の風・路面・遅延・駆動を変えて走行',o.spread)}
    ${o.spread?'':switcher('venue','会場を固定',o.venue,venueIds.map(v=>[v,venues[v].name]))}
    ${toggle('adjust','駆動の同定値を使う',o.calibrated?'仮想試験台から求めた応答を使用':'設計値を使用。タップで仮想計測',o.calibrated)}
    ${toggle('correct','試合の修正例を加える',count?'離脱・接触などの '+count+' 件に手本の指令を付け直す':'同じ装備で対戦すると使えます',o.useLog,!count)}
    ${toggle('human','自分の操作をまねる',manual?'試合中に手動で走った '+manual+' 件をそのまま使う':'試合で1PのスティックかWASDを使うと記録',o.useHuman,!manual)}
    </div>
    ${samples ? `<div class="split-links log-options"><button data-action="curate" class="link">${icon('tape')}試合記録を編集</button>
      ${archived?'<button class="link" data-action="latest">最新の記録に戻す</button>':'<small>学習用のコピー</small>'}</div>` : ''}
    <div class="seed"><small>配置シード　${o.seed}</small><button class="link" data-action="shuffle">配置を変更</button></div>
    <button class="btn ${data?'':'hot'} wide" data-action="collect">${icon('tape')}${data?'同じ条件でもう一度':'実演を収集'}</button>
  </section><section class="lab-viz">${experiment}</section>`
}

export function trainPanel(o:DataOptions,config:TrainOptions,data:Collection,curve: Curve[],busy:boolean,completed:boolean,extra:Practice[]) {
  return `<section class="lab-controls">
    <div class="panel-head"><h2>走りをまねる</h2><button data-action="samples" class="link">実演の内訳</button></div>
    <p>${o.style==='swift'?'先着':'省電力'}の手本を${o.runs}走。観測と操作の組を<b>${data.lesson.train.length/2}件</b>使い、駆動指令を予測するモデルを育てます。</p>
    <fieldset ${busy?'disabled':''}>
      ${switcher('width','隠れ層の大きさ',config.width,[[8,'8'],[16,'16'],[32,'32']])}
      ${switcher('epochs','学習の周回数',config.epochs,[[8,'8 周'],[20,'20 周'],[40,'40 周']])}
      ${switcher('rate','学習率',config.rate,[[0.003,'0.003'],[0.012,'0.012'],[0.03,'0.03']])}
      ${switcher('search','模倣の後の追加練習',config.search??'off',[['off','なし'],['time','先着'],['power','省電力'],['steady','静止']])}
    </fieldset>
    ${config.search ? `<p class="note">進化戦略で重みを少しずつ変え、${generations}世代で計${lanes*(1+generations*pairs*2)}走。獲得なら8点、輪の離脱ごとに0.6点と、次のコストを引きます。</p>
      <p class="note"><b>${objectives[config.search].title}のコスト</b>　${objectives[config.search].cost}</p>`:
      '<p class="note">隠れ層を大きくすると表現できる動きが増えます。まずは模倣だけで試し、次に追加練習の目標を選んでみましょう。</p>'}
    <button class="btn hot wide" data-action="${busy?'stop':completed?'to-test':'train'}">${busy?'学習を中止':completed?'走行試験の結果へ':'学習を開始'} ${icon(busy?'close':completed?'arrow':'play')}</button>
    ${completed?'<button class="link" data-action="train">同じ設定で再学習</button>':''}
  </section>
  <section class="lab-viz">
    <div class="panel-head"><h3>運動方策　/　MLP</h3><button class="link" data-action="network">${icon('chip')}回路を見る</button></div>
    <div class="stats"><div><span>重みとバイアス</span><b>${sizeOf(config.width)}</b></div>
      <div><span>検証サンプル</span><b>${data.lesson.valid.length/2}</b></div><div><span>更新方法</span><b>Adam</b></div></div>
    <div class="learning-status" aria-live="polite">${learningStatus(config,curve,busy,extra)}</div>
  </section>`
}

export function practicePlot(history:Practice[]) {
  const latest=history.at(-1)!, first=history[0]
  const fields=[
    ['獲得',first.success,latest.success,0,' / '+lanes],
    ['平均時間',first.time,latest.time,2,' s'],
    ['平均電力量',first.energy,latest.energy,3,' Wh'],
    ['終了時の速度',first.speed,latest.speed,2,' m/s'],
  ] as const
  return `<div class="sample-grade"><span>追加練習　/　進化戦略</span><b>${latest.cycle} / ${generations} 世代</b></div>
    ${plot([{name:'採用した方策',values:history.map(pt=>pt.reward),color:blue}],'世代','練習での平均報酬',latest.cycle)}
    <table class="compare"><thead><tr><th>練習用の${lanes}走</th><th>模倣後</th><th>現在</th></tr></thead>
      <tbody>${fields.map(([title,a,b,precision,unit])=>`<tr><td>${title}</td><td>${a.toFixed(precision)}${unit}</td><td>${b.toFixed(precision)}${unit}</td></tr>`).join('')}</tbody></table>
    <p class="note">このコースでの報酬を使って候補を選びます。初めて走る配置での性能は、走行試験で確認してください。</p>`
}

export function learningStatus(config:TrainOptions,curve: Curve[],busy:boolean,extra:Practice[]) {
  const here=curve.at(-1)
  if (!here) return `${networkMap(config.width)}<p class="note">1軸につき10個の入力から駆動指令を1つ計算します。横と奥行きの両方で同じ重みを使います。</p>`
  return `${extra.length?practicePlot(extra):''}
    <div class="sample-grade"><span>${busy&&!extra.length?'模倣学習中':'模倣学習完了'}</span><b>${here.epoch} / ${config.epochs} 周</b></div>
    <progress value="${here.epoch}" max="${config.epochs}"></progress>
    ${lossPlot(curve)}
    <p>検証誤差　<b>${here.valid.toFixed(5)}</b></p>
    <p class="note">検証用の実演で手本とのずれを測っています。灯標を取れるかは、別の配置で自律走行して確かめます。</p>`
}
