import { bodies, specKey, venueIds, venues, type CustomModules } from '../engine/catalog'
import { Match } from '../engine/match'
import type { Policy } from '../engine/policy'
import { checkIds, checks, objectives, REPEATS, type Check, type Exam, type Score, type Trace } from '../engine/study'
import { active, ARCHIVE_SIZE, current, registryOf, type ModelRecord, type Profile } from '../profile'
import { comparePlot, metrics, type Metric } from './charts'
import { fmtId, icon, pad } from './icons'
import { machineImage, partsName } from './labPanels'

function delta(v: number, decimals = 0) {
  const n = Number(v.toFixed(decimals))
  return (n > 0 ? '+' : '') + n.toFixed(decimals)
}

function metricsTable(a: Score,b: Score) {
  const fields = [
    ['獲得',a.success,b.success,0,' / '+a.n],
    ['平均時間',a.time,b.time,2,' s'],
    ['時間の標準偏差',a.sd,b.sd,2,' s'],
    ['平均電力量',a.energy,b.energy,3,' Wh'],
    ['輪からの離脱',a.exits,b.exits,0,' 回'],
  ] as const
  return `<table class="compare"><thead><tr><th>項目</th><th>A</th><th>B</th><th>差</th></tr></thead><tbody>
    ${fields.map(([label,u,v,d,unit],index) => {
      const change = Number((v-u).toFixed(d)) * (index === 0 ? 1 : -1)
      return `<tr><td>${label}</td><td>${u.toFixed(d)}${unit}</td><td>${v.toFixed(d)}${unit}</td><td class="${change > 0?'gain':change<0?'cost':''}">${delta(v-u,d)}</td></tr>`
    }).join('')}</tbody></table>`
}

function verdict(a:Score,b:Score) {
  const bonus=b.success-a.success, time=b.time-a.time, wh=b.energy-a.energy
  const count = bonus ? '候補は獲得が'+Math.abs(bonus)+'走'+(bonus > 0?'増え':'減り')+'ました。' : '獲得数は同じです。'
  const speed = Math.abs(time) < 0.005 ? '平均時間はほぼ同じ。' : '平均で'+Math.abs(time).toFixed(2)+'秒'+(time<0?'短縮。':'長くかかります。')
  const energy = Math.abs(wh)<0.001 ? '' : '消費は'+Math.abs(wh).toFixed(3)+' Wh'+(wh<0?'減。':'増。')
  return count+speed+energy
}

export interface Review {
  a: Exam; b: Exam; seed: number
  baseId:number; baseline:Policy
  check: Check; run: number; metric: Metric
}

function comparisonSource(p:Profile,m:ModelRecord,review:Review) {
  const candidates=p.models.filter(it=>it.id!==m.id&&it.id!==m.previous&&specKey(it.job.kit)===specKey(m.job.kit))
  const pick=(id:number,label:string)=>`<option value="${id}" ${review.baseId===id?'selected':''}>${label}</option>`
  if (!m.previous&&!candidates.length) return ''
  return `<label class="compare-source">Aの比較元<select>${pick(0,'標準制御')}
    ${m.previous?pick(m.previous,fmtId(m.previous)+'（学習時）'):''}
    ${candidates.map(it=>pick(it.id,fmtId(it.id))).join('')}</select></label>`
}

export function resultView(p:Profile, m: ModelRecord, review: Review, a: Trace,b: Trace,scope:string) {
  const {check,run,metric} = review
  const kit = m.job.kit, sameKit = specKey(kit) === specKey(current(p))
  const onboard = sameKit && active(p)?.id === m.id
  const base = review.a.total, candidate = review.b.total
  const table = checkIds.map(c => {
    const v = review.a.by[c], w = review.b.by[c]
    return `<button class="score-option" data-action="check" data-id="${c}" aria-pressed="${check===c}">
      <span>${checks[c].name}</span>
      <span class="score-sticks"><i style="width:${v.success/v.n*100}%"></i><i style="width:${w.success/w.n*100}%"></i></span>
      <strong>${v.success} → ${w.success}</strong>${icon('right')}
    </button>`
  }).join('')
  const colors = `<p class="plot-keys"><span>A　${fmtId(review.baseId)}</span><span>B　${fmtId(m.id)}</span></p>`
  return `<section class="lab-controls">
    <div class="panel-head"><h2>${bodies[kit.body].name}の走行試験</h2><button data-action="history" class="link">学習曲線</button></div>
    ${colors}
    ${comparisonSource(p,m,review)}
    <div class="exam-summary"><span>全${base.n}走の獲得数</span><b>${base.success} <em>→</em> ${candidate.success}</b></div>
    <p>${verdict(base,candidate)}</p>
    <div class="score-list">${table}</div>
    <p class="note">各条件${REPEATS}走。上段がA、下段がB。初期位置と乱数列をそろえています。4秒で未獲得なら失敗。</p>
    <button class="btn ${onboard?'ocean':'hot'} wide" data-action="${onboard?'lobby':'deploy'}">${onboard?'搭載済み・対戦へ':sameKit?'機体に搭載':'装備を合わせて搭載'} ${icon('arrow')}</button>
    <div class="split-links"><button class="link" data-action="duel">${icon('duo')}自動対戦で比較</button>
      <button class="link" data-action="retest">配置を変えて再試験</button></div>
    <button class="btn wide" data-action="limits">${icon('chart')}路面と遅延の限界試験</button>
    <div class="split-links"><small>試験シード　${review.seed}</small><button class="link" data-action="export-report">試験CSV ${icon('download')}</button></div>
  </section>
  <section class="lab-viz">
    <div class="panel-head"><h3>${checks[check].name}</h3>
      <div class="mini-pager"><button data-action="trial-back" aria-label="前の走行">${icon('left')}</button>${pad(run+1)} / ${REPEATS}<button data-action="trial-next" aria-label="次の走行">${icon('right')}</button></div>
    </div>
    <p class="note">${checks[check].detail}</p>
    ${scope}
    <div class="trace-bar"><button data-action="animate" aria-label="再生と停止">${icon('pause')}</button>
    <input id="trace-time" type="range" step="0.01" aria-label="試走の再生位置" min="0" max="${Math.max(a.time,b.time)}" value="0">
    <button class="link" data-action="worst">Bの最遅走へ</button></div>
    <div class="sample-grade"><span>A　${a.success?a.time.toFixed(2)+' s':'未獲得'}</span><span>B　${b.success?b.time.toFixed(2)+' s':'未獲得'}</span></div>
    <details class="exam-plot" open><summary>走行データ</summary>
      <select aria-label="グラフの指標" class="metric-picker">${Object.entries(metrics).map(([k,[name]])=>`<option value="${k}" ${k===metric?'selected':''}>${name}</option>`).join('')}</select>
      <div class="metric-plot">${comparePlot(a,b,metric)}</div>
    </details>
    <h4>${checks[check].name}　/　${REPEATS}走の集計</h4>
    ${metricsTable(review.a.by[check],review.b.by[check])}
    <button class="link" data-action="aggregate">全条件の集計を見る ${icon('right')}</button>
  </section>`
}

export function totalView(review:Review) {
  return `<p>成功は、各走行で4秒以内に灯標を獲得した回数です。時間は失敗を4秒として平均し、電力量は成功または時間切れまでを積算します。</p>
    ${metricsTable(review.a.total,review.b.total)}
    <p class="note">AとBは同じ配置、風、初速、観測ノイズの組です。標準偏差は今回の試験内のばらつきです。新しい配置でも結果が同じか再試験できます。</p>`
}

export function registry(p:Profile) {
  const here = current(p)
  const reg = registryOf(p)
  return `<section class="lab-controls">
    <div class="panel-head"><h2>配備台帳</h2><span>${p.models.length} / ${ARCHIVE_SIZE}</span></div>
    <p>${bodies[p.body].name}　/　搭載中　<b>${fmtId(active(p)?.id ?? 0)}</b></p>
    <p class="note">直近の学習結果を最大${ARCHIVE_SIZE}件保存。上限に達すると、各機体の配備先を残し、古い未配備のモデルから入れ替わります。</p>
    <div class="row"><button class="btn" data-action="factory" ${p.deployed[p.body]===0?'disabled':''}>標準制御に戻す</button><button class="btn hot" data-action="lobby">対戦へ ${icon('arrow')}</button></div>
    <button data-action="new" class="link">${icon('plus')}新しい実験</button>
  </section><section class="lab-viz models">
    ${p.models.map(m => {
      const { kit, config, set } = m.job, candidate=m.result.candidate.total
      return `<article class="record"><div class="record-head">
        <img src="${machineImage(kit)}" alt=""><div><h3>${fmtId(m.id)}　${bodies[kit.body].name}</h3>
        <small>${partsName(kit, reg)}</small></div>
        ${p.deployed[kit.body]===m.id?`<b>${active(p,p.lineup[kit.body])?.id===m.id?'搭載中':'装備待ち'}</b>`:''}
      </div>
      <p>獲得 ${candidate.success} / ${candidate.n}　平均 ${candidate.time.toFixed(2)} 秒</p>
      <p class="note">${set.options.runs} 走 ・ ${set.options.style==='swift'?'先着':'省電力'} ・ 隠れ層 ${config.width} ・ ${config.epochs} 周${config.search?' ・ 追加 '+objectives[config.search].title:''}</p>
      <div class="record-buttons">
        <button class="link" data-action="clone" data-id="${m.id}">条件を使う</button>
        <button class="link" data-action="inspect" data-id="${m.id}">試験結果</button>
        <button class="btn" data-action="fit" data-id="${m.id}" ${active(p)?.id===m.id && specKey(kit)===specKey(here)?'disabled':''}>搭載</button>
      </div></article>`
    }).join('') || '<p>まだ学習記録がありません。最初の実験を始めてみましょう。</p>'}
  </section>`
}

export function duel(m: ModelRecord, review:Review, customModules?: CustomModules) {
  const {kit} = m.job
  const {seed,baseline}=review
  const candidate = m.result.network
  let wins = 0, losses = 0
  const rows = venueIds.map((venue,i) => {
    let left = 0, right = 0
    for (let j=0;j<3;j++) {
      for (const flip of [0,1]) {
        const match = new Match({ kit, opponent:kit, policy: flip?baseline:candidate, opponentPolicy:flip?candidate:baseline,
          rival:0, seed:seed+394*i+61*j, mode:'duo', venue, customModules })
        while (!match.done) match.step()
        left += match.score[1-flip]; right += match.score[flip]
        if (match.winner!==null) { if (match.winner===flip) wins++; else losses++ }
      }
    }
    return `<tr><td>${venues[venue].name}</td><td>${left}</td><td>${right}</td></tr>`
  }).join('')
  return `<p class="kicker">A　${fmtId(review.baseId)}　/　B　${fmtId(m.id)}</p>
    <p>同じ機体で左右を交替し、各会場6試合。Bは<b>${wins}勝 ${losses}敗 ${18-wins-losses}分</b>でした。</p>
    <table><thead><tr><th>会場</th><th>A 合計点</th><th>B 合計点</th></tr></thead><tbody>${rows}</tbody></table>
    <p class="note">加速・制動・跳躍の手動操作を加えず、獲得までの移動制御を比べています。相手との接触やバッテリー残量も結果に影響します。</p>`
}
