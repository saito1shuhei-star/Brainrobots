import { bodies, cloneKit, cup, letters, validateBuild, venueIds, venues, type Body, type Venue } from '../engine/catalog'
import { FIRST_TO, MATCH_SECONDS, opponent, type Mode } from '../engine/match'
import { active, current, registryOf } from '../profile'
import { find, type App, type Screen } from './context'
import { fmtId, heading, icon, pad, tool, type Icon } from './icons'
import { bodyOptions } from './home'
import { asset } from '../assets'

const modes: Record<Mode,string> = { cup: '風待ち杯', free: '自由対戦', duo: 'ふたり対戦' }
const conditions: Record<Venue,Icon> = { pier:'sun',hill:'wind',yard:'rain' }
export const photo = (v: Venue) => asset('photos/' + v + '.webp')
const letter = (i: number) => asset('letters/'+(i+1)+'.webp')

export function lobbyScreen(app: App): Screen {
  const { p, lobby: sel, root } = app
  if (sel.mode === 'cup') sel.rival = Math.min(sel.rival,p.stage)
  root.innerHTML = `<section class="screen meet-page">
    ${heading('NAGIURA　/　2056','対戦受付','home',tool('guide','遊び方','help'))}
    <div class="meet-inner"></div>
  </section>`
  const inner = find(root,'.meet-inner')
  function render() {
    const duo = sel.mode === 'duo', league = sel.mode === 'cup'
    const rival = cup[sel.rival]
    if (league) sel.venue = rival.venue
    const v = venues[sel.venue]
    const modeBar = Object.entries(modes).map(([id,text]) =>
      `<button data-action="mode" data-id="${id}" aria-pressed="${sel.mode === id}">${text}</button>`).join('')
    const opponents = cup.map((r,i) => {
      const locked = league && i > p.stage
      return `<button class="rival" data-action="rival" data-id="${i}" aria-pressed="${sel.rival === i}" ${locked ? 'disabled' : ''}>
        <span class="rival-number">${pad(i+1)}</span><span><small>${league ? r.stage + '　/　' + venues[r.venue].name : r.club}</small><b>${r.name}</b></span>
        ${icon(locked ? 'lock' : league && p.best[i] ? 'check' : 'right')}
      </button>`
    }).join('')
    const venueBar = venueIds.map(id => `<button data-action="venue" data-id="${id}" aria-pressed="${id === sel.venue}">${venues[id].name}</button>`).join('')
    const choice = (side: Body, code: string) => `<div class="player-choice"><p>${code === 'first' ? '1P' : '2P'}　${bodies[side].name}　/　${fmtId(active(p,p.lineup[side])?.id ?? 0)}</p><div class="body-rail">${bodyOptions(side,code)}</div></div>`
    inner.innerHTML = `<nav class="segmented modes" aria-label="対戦形式">${modeBar}</nav>
      <div class="match-paper">
        <div class="roster ${duo ? 'duo' : ''}">
          ${duo ? choice(p.body,'first')+choice(sel.second,'second')+`<p class="note">同じ画面でふたり対戦。機体は自動で灯標へ走ります。左右それぞれのボタンで、踏ん張る・跳ぶ・加速を指示します。</p>` :
            `<div class="roster-head"><span>${league ? '大会日程' : '対戦相手'}</span>${league ? `<span>${p.stage} / ${cup.length} 勝</span>` : ''}</div><div class="rivals">${opponents}</div>`}
        </div>
        <article class="venue-sheet">
          ${league ? '' : `<div class="segmented venue-picker" aria-label="競技場">${venueBar}</div>`}
          <div class="photo" style="background-image:url('${photo(sel.venue)}')">
            <div><span>${icon(conditions[sel.venue])} ${v.weather}　${v.temp}°C　/　風速 ${v.wind} m/s</span><h2>${v.name}</h2></div>
          </div>
          <div class="venue-notes">
            ${duo ? `<p>${v.tip}</p>` : `<div class="opposition"><img class="stamp" alt="" src="${letter(sel.rival)}"><div>
              <small>${rival.club}　/　${bodies[rival.body].name}</small>
              <h3>${rival.name}</h3></div></div>
              <p class="quote">「${rival.line}」</p><p class="note">${v.tip}</p>`}
            <div class="match-entry">
              ${duo ? `<span>${bodies[p.body].name}　対　${bodies[sel.second].name}</span>` :
                `<button class="link" data-action="workshop">${icon('workshop')} ${bodies[p.body].name}　/　${fmtId(active(p)?.id ?? 0)}</button>`}
              <button class="btn hot" data-action="start">試合開始 ${icon('arrow')}</button>
            </div>
          </div>
        </article>
      </div>
      <p class="rule-footer">${icon('target')}金の灯標に入って0.35秒。${MATCH_SECONDS}秒間で多く取るか、先に${FIRST_TO}点で勝利。</p>`
    const chosen = inner.querySelector<HTMLElement>('.rival[aria-pressed=true]')
    if (chosen && inner.clientWidth < 760) {
      const strip = find(inner,'.rivals')
      strip.scrollLeft = chosen.offsetLeft - strip.offsetLeft - 16
    }
  }
  render()
  return {
    act(action,btn) {
      const id = btn.dataset.id!
      if (action === 'start') {
        const reg = registryOf(p)
        const kit = cloneKit(current(p))
        const check1 = validateBuild(kit, reg)
        if (!check1.valid) {
          app.notice('1Pの装備エラーを解消してください: ' + check1.errors[0].message)
          return
        }
        const peer = sel.mode === 'duo' ? cloneKit(p.lineup[sel.second]) : opponent(sel.rival,kit)
        if (sel.mode === 'duo') {
          const check2 = validateBuild(peer, reg)
          if (!check2.valid) {
            app.notice('2Pの装備エラーを解消してください: ' + check2.errors[0].message)
            return
          }
        }
        if (peer.paint === kit.paint) peer.paint = kit.paint === 'marine' ? 'vermilion' : 'marine'
        const customModules = (p.customModules.parts.length || p.customModules.synergies.length)
          ? structuredClone(p.customModules)
          : undefined
        app.ticket = { kit, venue: sel.venue, rival: sel.rival, mode: sel.mode, opponent: peer,
          policy: active(p)?.result.network ?? null, opponentPolicy: active(p,peer)?.result.network ?? null,
          seed: Math.floor(Math.random() * 1000000000),
          ...(customModules ? { customModules } : {}) }
        app.go('match')
        return
      }
      if (action === 'mode') {
        sel.mode = id as Mode
        if (sel.mode === 'cup') sel.rival = Math.min(p.stage,cup.length - 1)
      } else if (action === 'rival') sel.rival = Number(id)
      else if (action === 'venue') sel.venue = id as Venue
      else if (action === 'first') { p.body = id as Body; app.save() }
      else if (action === 'second') sel.second = id as Body
      else return
      render()
    },
  }
}

export function logbook(app: App): Screen {
  const { p,root } = app
  const unread = letters.findIndex((_,i) => i < p.stage && !p.read.includes(i))
  let selected = unread >= 0 ? unread : Math.max(0,p.stage - 1)
  function render() {
    if (selected < p.stage && !p.read.includes(selected)) { p.read.push(selected); app.save() }
    const note = letters[selected], v = cup[selected].venue
    root.innerHTML = `<section class="screen letters">
      ${heading('NAGIURA　/　POST','島の絵はがき')}
      <div class="correspondence">
        <div class="post-summary"><div><small>試合数</small><b>${p.games}</b></div>
        <div><small>対CPU 勝利</small><b>${p.wins}</b></div><div><small>風待ち杯</small><b>${p.stage === cup.length ? '優勝' : p.stage + ' / ' + cup.length}</b></div>
        <div><small>学習モデル累計</small><b>${p.serial}</b></div></div>
        <div class="postcard">
          <div class="photo" style="background-image:url('${p.stage?letter(selected):photo(v)}')">
            <span class="postmark">NAGIURA<br>2056<br>${pad(selected+1)}</span>
          </div>
          <div class="post-text"><span class="kicker">${p.stage ? '第七工房　御中' : '第七工房より'}</span>
            <h2>${p.stage ? note[0] : '風待ち杯、開幕'}</h2>
            <p class="story">${p.stage ? note[1] : '漁の休みの日、港の機械は競技場に集まる。郵便局から預かったハコを連れて、今年はうちも出てみよう。ひとつ勝つごとに、町から絵はがきが届く。'}</p>
            <p>${p.stage ? cup[selected].club + '　/　最大 ' + p.best[selected] + ' 点差で勝利' : '2056 年　盛夏'}</p>
          </div>
        </div>
        <div class="pages">${letters.map((_,i) => `<button aria-label="${i+1}枚目" data-action="letter" data-id="${i}" ${i >= p.stage ? 'disabled' : ''} aria-pressed="${i === selected && p.stage > 0}">${i >= p.stage ? icon('lock') : pad(i+1)}</button>`).join('')}</div>
        <button class="btn hot" data-action="lobby">大会へ ${icon('arrow')}</button>
      </div>
    </section>`
  }
  render()
  return { act(name,button) { if (name === 'letter') { selected = Number(button.dataset.id); render() } } }
}
