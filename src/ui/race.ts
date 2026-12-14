import { bodies, cup, venues } from '../engine/catalog'
import { canBoost, DT, HZ, gust, LOCK_TICKS } from '../engine/dynamics'
import { FIRST_TO, MATCH_SECONDS, Match, neutral, replayAt, type Frame, type Side } from '../engine/match'
import { limit, type Position } from '../engine/math'
import { active, recordMatch } from '../profile'
import { find, type App, type Screen } from './context'
import { fmtId, icon, tool } from './icons'

function pad(side: Side) {
  return `<div class="control-bank team-${side}" data-player="${side}">
    <button data-input="brake" aria-label="${side+1}P 踏ん張る">${icon('brake')}制動</button>
    <button data-input="hop" aria-label="${side+1}P 跳ぶ">${icon('jump')}跳ぶ</button>
    <button data-input="boost" aria-label="${side+1}P 加速">${icon('charge')}<span>加速</span></button>
  </div>`
}

function meter(side: Side) {
  return `<div class="unit-data team-${side}"><span>${side+1}P</span><b></b><div class="gauge"><i></i></div><small></small></div>`
}

function hud(app: App, m: Match) {
  const duo = m.ticket.mode === 'duo'
  return `<section class="screen race ${duo ? 'two' : ''}">
    <div class="world"></div><div class="safe-field"></div>
    <div class="touch-area"></div>
    <div class="overlays" aria-hidden="true">
      <div class="unit-flag team-0">1P</div><div class="unit-flag team-1">${duo ? '2P' : 'CPU'}</div>
      <div class="sky-label">上空 2.15 m</div><div class="point-call"></div><div class="waypoint"></div>
    </div>
    <header class="live-bar">
      ${tool('pause','一時停止','pause')}
      <div class="scoreline">
        <span>${bodies[m.ticket.kit.body].name}</span><b class="score0">0</b>
        <div><strong class="time">${MATCH_SECONDS}</strong><small>${FIRST_TO}点先取</small></div>
        <b class="score1">0</b><span>${duo ? bodies[m.ticket.opponent.body].name : cup[m.ticket.rival].name.split('の').at(-1)}</span>
      </div>
      ${tool('camera','視点切替','camera')}
    </header>
    <div class="live-info"><span>${icon('wind')} <b class="wind-speed"></b></span>
      <span>${venues[m.ticket.venue].name}</span><span>${fmtId(active(app.p)?.id ?? 0)}</span></div>
    <div class="drive-overlay">
      <div class="meter-row">${meter(0)}${duo ? meter(1) : `<button data-action="auto" class="pilot">自動操縦</button>`}</div>
      <div class="touch-row">
        ${duo ? pad(0) + pad(1) : `<div class="stick"><div></div></div>
          <div class="altitude"><button data-input="up" aria-label="上昇">${icon('up')}</button><button data-input="down" aria-label="降下">${icon('down')}</button></div>
          ${pad(0)}`}
      </div>
    </div>
    <div class="race-layer"></div>
  </section>`
}

function brief(duo: boolean) {
  return `<div class="race-panel">
    <p class="kicker">KAZAMACHI CUP　/　競技規則</p>
    <h2>金の灯標を先に取ろう</h2>
    <div class="rule-sketch"><i class="team-0">1P</i><span>→</span><b>◆</b><span>←</span><i class="team-1">${duo ? '2P' : 'CPU'}</i></div>
    <p>機体は自動で走ります。金の輪の中心に相手より近い位置で<b>0.35秒</b>。${FIRST_TO}点先取か、時間切れで点の多い側が勝ち。</p>
    <p>${duo ? '左は1P、右は2P。' : '指を離すと自動操縦。'}遠くで<b>加速</b>、輪に入ったら<b>制動</b>を長押し。<b>跳ぶ</b>と相手を越えられます。</p>
    <button class="btn hot wide" data-action="begin">準備完了 ${icon('arrow')}</button>
    <button class="link" data-action="lobby">対戦受付に戻る</button></div>`
}

export function race(app: App): Screen {
  const { root, p, view, audio } = app
  const m = new Match(app.ticket!)
  const duo = m.ticket.mode === 'duo'
  const previous = p.stage
  root.innerHTML = hud(app, m)
  const race = find(root,'.race'), panel = find(root,'.race-layer')
  view.mount(find(root,'.world'),p.simple)
  view.enter(m.ticket,find(root,'.safe-field'))
  const scoreboard = [find(root,'.score0'),find(root,'.score1')]
  const flags = [find(root,'.unit-flag.team-0'),find(root,'.unit-flag.team-1')]
  const timer = find(root,'.time'), wind = find(root,'.wind-speed')
  const sky = find(root,'.sky-label'), call = find(root,'.point-call'), waypoint = find(root,'.waypoint')
  const gauges = Array.from(root.querySelectorAll<HTMLElement>('.unit-data')).map((el,i) => ({
    charge: find(el,'i'), label: find(el,'b'), info: find(el,'small'),
    boost: find(root,`.team-${i} [data-input="boost"]`),
    text: find(root,`.team-${i} [data-input="boost"] span`),
    brake: find(root,`.team-${i} [data-input="brake"]`),
  }))
  let state: 'brief'|'count'|'playing'|'pause'|'result'|'watch' = (duo || p.tutorial) ? 'brief' : 'count'
  let resumeTo: 'count'|'playing' = 'count'
  let countdown = 2.35, lastCount = 0, accumulator = 0, countdownShown = false
  const camera = find(root,'[data-action="camera"]')
  const autoCamera = () => !p.reduced && window.innerWidth <= window.innerHeight
  let override:boolean|undefined, follow=autoCamera(), redraw=true, stillTime=0
  const updateCamera = () => {
    follow = override ?? autoCamera()
    camera.setAttribute('aria-pressed',String(follow))
    camera.title = camera.ariaLabel = follow ? '全景に戻す' : '機体を追う'
    redraw = true
  }
  const resize = new ResizeObserver(updateCamera)
  resize.observe(find(root,'.safe-field'))
  updateCamera()
  let replayTime = 0, replaying = false, eventIndex = 0, callUntil = 0
  let stick: { x: number; z: number } | null = null
  const held = new Set<string>(), buttons = new Map<number,{ side: Side; input: string }>()
  const control = (side: Side, input: string) => {
    const c = m.controls[side]
    if (input === 'boost') c.boost = true
    if (input === 'hop') c.hop = true
  }
  function reset() {
    held.clear(); buttons.clear(); stick = null
    for (const c of m.controls) Object.assign(c,neutral(),{manual:c.manual})
    root.querySelectorAll<HTMLElement>('.held').forEach(el => el.classList.remove('held'))
    const knob = root.querySelector<HTMLElement>('.stick div')
    if (knob) knob.style.transform = ''
  }
  function position(el: HTMLElement, place: Position, offset = 0, dx = 0) {
    const point = view.project(place)
    const margin=el===sky?52:22
    const x=Math.max(margin,Math.min(innerWidth-margin,point.x+dx))
    el.style.transform = `translate3d(${Math.round(x)}px,${Math.round(point.y + offset)}px,0) translate(-50%,-100%)`
  }
  function draw(f: Frame) {
    view.play(p.reduced && f.captured ? {...f,captured:undefined} : f,f.tick / HZ,follow)
    const remain = Math.max(0,MATCH_SECONDS - f.tick/HZ)
    timer.textContent = String(Math.ceil(remain))
    timer.classList.toggle('last',remain < 10)
    const g = gust(m.field,f.tick/HZ)
    wind.textContent = '→↘↓↙←↖↑↗'[(Math.round(Math.atan2(g.z,g.x) * 4 / Math.PI) + 8) % 8] +
      ' ' + Math.hypot(g.x,g.z).toFixed(1) + ' m/s'
    const [a,b] = f.units.map(u => view.project(u))
    const close = Math.abs(a.x-b.x)<37 && Math.abs(a.y-b.y)<29
    for (const [i,u] of f.units.entries()) {
      scoreboard[i].textContent = String(f.score[i])
      position(flags[i],{ ...u,y:u.y + 2.14 },-7,close ? (a.x < b.x ? 1 : -1)*(i ? 16 : -16) : 0)
      flags[i].style.setProperty('--progress',String(u.lock / LOCK_TICKS * 100) + '%')
      const bar = gauges[i], s = m.units[i]
      if (bar) {
        bar.charge.style.transform = 'scaleX(' + s.charge + ')'
        bar.label.textContent = u.y.toFixed(1) + ' m'
        bar.info.textContent = Math.round(u.heat) + '°　' + Math.max(0, Math.round(100 - u.energy / s.spec.capacity * 100)) + '%'
        bar.info.classList.toggle('last',u.heat >= 72)
        bar.boost.classList.toggle('empty',!canBoost(s))
        bar.text.textContent = s.heat>=82 ? '高温' : s.used>=s.spec.capacity ? '予備' :
          s.charge<0.27 ? '充電中' : s.cooldown>0 ? s.cooldown.toFixed(1)+'s' : '加速'
        bar.boost.classList.toggle('held',u.boost>0)
        bar.brake.classList.toggle('held',u.brake)
      }
    }
    sky.hidden = f.goal.y === 0
    if (!sky.hidden) {
      const beacon=view.project(f.goal)
      const busy=[a,b].some(v => Math.abs(beacon.x-v.x)<52 && Math.abs(beacon.y-v.y)<37)
      position(sky,{ ...f.goal,y:f.goal.y+2.1 },busy ? -38 : -6)
    }
    const mark = m.controls[0].waypoint
    waypoint.hidden = !mark
    if (mark) position(waypoint,{ ...mark,y:0 })
    if (f.tick >= callUntil) call.hidden = true
    redraw = false
  }
  function setState() {
    race.dataset.phase = state
    panel.innerHTML = ''
    call.hidden = true
    if (state === 'brief') panel.innerHTML = brief(duo)
    if (state === 'pause') panel.innerHTML = `<div class="race-panel"><p class="kicker">TIME OUT</p><h2>一時停止</h2>
      <div class="action-grid"><button class="btn hot" data-action="resume">再開 ${icon('play')}</button>
      <button class="btn" data-action="guide">操作方法</button><button class="btn" data-action="again">やり直す</button>
      <button class="btn" data-action="lobby">対戦受付へ</button></div></div>`
    if (state === 'count') { lastCount = 0; panel.innerHTML = '<strong class="countdown"></strong>' }
    if (state === 'result') showResult()
    if (state === 'watch') watch()
  }
  function showResult() {
    const winner = m.winner, win = winner === 0, loss = winner === 1
    const title = winner === null ? '引き分け' : duo ? (winner + 1) + 'P の勝ち' : win ? '勝利！' : '惜敗'
    const exits = m.events.filter(e => e.kind === 'exit' && !e.side).length
    const push = m.events.filter(e => e.kind === 'contact').length
    const tip = exits > 1 ? '輪を通り過ぎた場面が' + exits + '回。制動を試すか、記録を研究室に持ち込もう。' :
      push > 2 ? '接触は' + push + '回。相手と重なる手前で跳んでみよう。' :
      '研究室に今回の走行記録を保存しました。実演に加えて走りを見直せます。'
    const advance = m.ticket.mode === 'cup' && win && previous < p.stage
    const cupWin = advance && p.stage === cup.length
    const next = advance && !cupWin
    panel.innerHTML = `<div class="race-panel results">
      <p class="kicker">${cupWin ? 'KAZAMACHI CUP　/　優勝' : venues[m.ticket.venue].name + '　/　試合終了'}</p>
      <h2>${cupWin ? '風待ち杯 優勝' : title}</h2>
      <div class="final-score"><b>${m.score[0]}</b><span>対</span><b>${m.score[1]}</b></div>
      <div class="stats"><div><span>競技時間</span><b>${(m.tick/HZ).toFixed(1)}<small>s</small></b></div>
      <div><span>走行距離</span><b>${m.units[0].path.toFixed(1)}<small>m</small></b></div>
      <div><span>消費電力量</span><b>${m.units[0].used.toFixed(1)}<small>Wh</small></b></div></div>
      <p>${advance ? cup[m.ticket.rival].club + 'から絵はがきが届きました。' : tip}</p>
      <div class="action-grid">
        <button class="btn hot" data-action="${next ? 'advance' : cupWin ? 'logbook' : 'again'}">${next ? '次の対戦へ' : cupWin ? '絵はがきへ' : loss ? '再挑戦' : 'もう一試合'}</button>
        <button class="btn" data-action="replay">${icon('replay')}リプレイ</button>
        <button class="btn" data-action="study">${icon('lab')}研究室</button>
        <button class="btn" data-action="lobby">対戦受付へ</button>
      </div>
      <button class="link" data-action="home">工房に戻る</button></div>`
  }
  function playFrame() {
    draw(replayAt(m.frames,Math.min(m.tick,replayTime*HZ+1e-8)))
    const range = find<HTMLInputElement>(panel,'.scrub input')
    range.value = String(Math.round(replayTime*HZ))
    find(panel,'.scrub output').textContent = replayTime.toFixed(1) + ' s'
    const latest = m.events.filter(e => e.tick <= replayTime * HZ + 1e-8).at(-1)
    find(panel,'.replay-note').textContent = latest ?
      (latest.side === null ? '' : (latest.side+1)+'P　') +
      ({point:'得点',boost:'加速',exit:'輪の外へ',contact:'接触',miss:'灯標交代'}[latest.kind]) : 'スタート'
  }
  function watch() {
    replayTime = 0; replaying = true
    panel.innerHTML = `<div class="scrub">
      <div class="scrub-top"><span class="replay-note"></span><button data-action="exits">次の取りこぼし</button><button data-action="points">次の得点</button></div>
      <div>${tool('run-replay','再生・停止','pause')}<input aria-label="再生位置" type="range" min="0" max="${m.tick}" step="1" value="0"><output></output>
      <button class="btn" data-action="result">結果へ</button></div></div>`
    find<HTMLInputElement>(panel,'input').oninput = e => {
      replayTime = (e.target as HTMLInputElement).valueAsNumber/HZ; replaying = false; playFrame(); syncReplay()
    }
    playFrame()
  }
  function syncReplay() {
    find(panel,'[data-action="run-replay"]').innerHTML = icon(replaying ? 'pause' : 'play')
  }
  function pause() {
    if (state === 'watch') { replaying=false; syncReplay(); return }
    if (state !== 'playing' && state !== 'count') return
    resumeTo = state
    reset(); state = 'pause'; setState()
  }
  function sample() {
    const key = (name:string) => Number(held.has(name))
    for (const i of [0,1] as const) {
      const c = m.controls[i]
      if (i && !duo) continue
      c.x = i ? key('ArrowRight') - key('ArrowLeft') : stick?.x ?? (key('KeyD') - key('KeyA'))
      c.z = i ? key('ArrowDown') - key('ArrowUp') : stick?.z ?? (key('KeyS') - key('KeyW'))
      const touch = (id: string) => Array.from(buttons.values()).some(b => b.side === i && b.input === id)
      c.lift = i ? key('PageUp') - key('PageDown') :
        key('KeyE') - key('KeyQ') + Number(touch('up')) - Number(touch('down'))
      c.brake = touch('brake') || held.has(i ? 'ShiftRight' : 'ShiftLeft')
    }
  }
  for (const btn of root.querySelectorAll<HTMLElement>('[data-input]')) {
    const side = Number(btn.closest<HTMLElement>('[data-player]')?.dataset.player ?? 0) as Side
    const input = btn.dataset.input!
    btn.onpointerdown = e => {
      if (state !== 'playing') return
      btn.setPointerCapture(e.pointerId)
      buttons.set(e.pointerId,{ side,input }); control(side,input)
      btn.classList.add('held')
    }
    btn.onlostpointercapture = e => { buttons.delete(e.pointerId); btn.classList.remove('held') }
    btn.onclick = e => { if (e.detail === 0 && state === 'playing') control(side,input) }
  }
  if (!duo) {
    const pad = find(root,'.stick'), knob = find(pad,'div')
    function drag(e:PointerEvent) {
      if (!pad.hasPointerCapture(e.pointerId)) return
      const b = pad.getBoundingClientRect(), r = b.width * 0.36
      stick = limit((e.clientX - b.left - b.width/2)/r,(e.clientY - b.top - b.height/2)/r)
      knob.style.transform = `translate(${stick.x*r}px,${stick.z*r}px)`
    }
    pad.onpointerdown = e => { if (state === 'playing') { pad.setPointerCapture(e.pointerId); drag(e) } }
    pad.onpointermove = drag
    pad.onlostpointercapture = () => { knob.style.transform = ''; stick = null }
    find(root,'.touch-area').onpointerdown = e => {
      if (state !== 'playing' || m.controls[0].manual) return
      m.controls[0].waypoint = view.pick(e.clientX,e.clientY)
    }
  }
  setState()
  draw(m.frame())
  return {
    act(name,button) {
      if (name === 'begin') { state = 'count'; p.tutorial = false; app.save(); setState() }
      if (name === 'pause') pause()
      if (name === 'resume') { state = resumeTo; setState() }
      if (name === 'camera') {
        override = !follow; updateCamera()
        app.notice(follow ? '追従カメラ' : '競技場全体')
      }
      if (name === 'auto') {
        const c=m.controls[0]
        c.manual = !c.manual; c.waypoint=null
        button.textContent = c.manual ? '手動操縦' : '自動操縦'
        button.setAttribute('aria-pressed',String(c.manual))
        race.classList.toggle('manual',c.manual)
        if (c.manual) app.notice('スティックで移動・高度は自動')
      }
      if (name === 'again') {
        if (state === 'result') app.ticket={ ...m.ticket,seed:Math.floor(Math.random()*1e9) }
        app.go('match'); return
      }
      if (name === 'advance') { app.lobby.rival = p.stage; app.go('lobby') }
      if (name === 'replay') { state = 'watch'; setState() }
      if (name === 'result') { state = 'result'; draw(m.frame()); setState() }
      if (name === 'run-replay') {
        if (replayTime >= m.tick/HZ) replayTime = 0
        replaying = !replaying; syncReplay()
      }
      if (name === 'exits' || name === 'points') {
        const events = m.events.filter(e => name === 'points' ? e.kind === 'point' : e.kind === 'exit' && e.side === 0)
        const event = events.find(e => e.tick > replayTime * HZ + 1) ?? events[0]
        if (!event) { app.notice('該当する場面はありません'); return }
        replayTime = Math.min(m.tick/HZ,(event.tick+1e-7)/HZ); replaying = false; playFrame(); syncReplay()
      }
    },
    key(e,down) {
      if (state === 'playing' && ['Space','Enter','ArrowDown','ArrowUp','ArrowLeft','ArrowRight','PageUp','PageDown'].includes(e.code)) e.preventDefault()
      if (e.repeat) return
      if (down && (e.code === 'KeyP' || e.code === 'Escape')) {
        if (state === 'pause') { state = resumeTo; setState() }
        else if (state === 'watch') { state = 'result'; draw(m.frame()); setState() }
        else pause()
        return
      }
      if (state !== 'playing') return
      if (down) {
        held.add(e.code)
        if (e.code === 'Space') control(0,'boost')
        if (e.code === 'KeyF') control(0,'hop')
        if (duo && e.code === 'Enter') control(1,'boost')
        if (duo && e.code === 'Slash') control(1,'hop')
      } else held.delete(e.code)
    },
    tick(dt) {
      stillTime+=dt
      if (app.low && stillTime>0.4) { redraw=true; stillTime=0 }
      if (state === 'watch') {
        if (replaying) {
          replayTime = Math.min(m.tick/HZ,replayTime+dt)
          playFrame()
          if (replayTime >= m.tick/HZ) { replaying = false; syncReplay() }
        } else if (redraw) playFrame()
        return
      }
      if (state === 'pause' || state === 'brief' || state === 'result') {
        if (redraw) draw(m.frame())
        return
      }
      if (state === 'count') {
        countdown -= dt
        const count = Math.ceil(countdown)
        if (count !== lastCount) {
          find(panel,'.countdown').textContent = count > 0 ? String(count) : 'GO!'
          audio.play(count > 0 ? 'count' : 'go')
          lastCount = count
        }
        if (redraw) draw(m.frame())
        if (countdown > 0) return
        state = 'playing'; race.dataset.phase = 'playing'; countdownShown = true
      }
      if (countdownShown && m.tick > 26) { panel.innerHTML = ''; countdownShown = false }
      accumulator += dt
      sample()
      while (accumulator >= DT && !m.done) { m.step(); accumulator -= DT }
      for (const s of m.sounds.splice(0)) audio.play(s)
      while (eventIndex < m.events.length) {
        const event = m.events[eventIndex++]
        if (event.kind === 'point' || event.kind === 'miss') {
          callUntil = m.tick + 42
          call.className = 'point-call team-' + event.side
          call.hidden = false; call.textContent = event.kind === 'miss' ? '灯標交代' :
            (event.side === 0 ? '1P' : duo ? '2P' : 'CPU') + '  +1'
          call.style.transform=''
          if (!p.reduced) {
            const key=scoreboard[event.side ?? 0]
            if (event.side!==null) key.animate([{transform:'scale(1.22)'},{transform:'scale(1)'}],{duration:300})
          }
        }
      }
      draw(m.frame())
      if (m.done) {
        state = 'result'
        reset(); recordMatch(p,m)
        if (p.stage>previous) app.lobby.rival=Math.min(p.stage,cup.length-1)
        app.save()
        audio.play(m.winner === null ? 'draw' : m.winner === 0 || duo ? 'win' : 'lose')
        setState()
      }
    },
    pause,
    leave() { resize.disconnect() },
  }
}
