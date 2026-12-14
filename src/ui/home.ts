import { bodies, bodyIds, cup, letters, paints, parts, slotLabels, spec, stock, type Body, type Kit, type Paint, type Slot } from '../engine/catalog'
import { clamp, lerp } from '../engine/math'
import { active, current, type Profile } from '../profile'
import { find, type App, type Screen } from './context'
import { fmtId, heading, icon, pad, tool } from './icons'
import { wordmark } from './brand'
import { asset } from '../assets'

function identity() {
  return `<div class="harbor-id"><img src="${asset('mark.svg')}" alt=""><span><b>凪浦 第七工房</b><small>SETOUCHI　/　2056</small></span></div>`
}

function selector(p: Profile) {
  const b = bodies[p.body]
  return `${tool('prev','前の機体','left')}
    <button data-action="workshop" class="meet" title="機体を整備する"><small>${b.serial}　/　${b.kind}</small><strong>${b.name}</strong></button>
    ${tool('next','次の機体','right')}`
}

function harbor(app: App) {
  const { p } = app
  const mail = letters.slice(0,p.stage).some((_,i) => !p.read.includes(i))
  return `<section class="home screen">
    <div class="landscape"></div>
    <div class="birds" aria-hidden="true"><i></i><i></i><i></i></div>
    <div class="world" aria-hidden="true"></div>
    <div class="home-top">${identity()}
      <div class="tools">
        <div class="letter-button ${mail ? 'fresh' : ''}">${tool('logbook','島の絵はがきと戦績','mail')}</div>
        ${tool('audio',p.muted ? '音を出す' : '消音',p.muted ? 'mute' : 'sound')}
        ${tool('options','設定','settings')}
      </div>
    </div>
    <div class="home-main">
      ${wordmark()}
      <nav aria-label="工房メニュー" class="start-menu">
        <button data-action="lobby" class="ticket hot">
          <span>${icon('trophy')}</span><strong>対戦する</strong>${icon('right','tail')}
        </button>
        <button data-action="study" class="ticket">
          <span>${icon('lab')}</span><strong>研究室</strong>${icon('right','tail')}
        </button>
        <button data-action="workshop" class="ticket">
          <span>${icon('workshop')}</span><strong>機体整備</strong>${icon('right','tail')}
        </button>
      </nav>
    </div>
    <div class="model-slot" aria-label="機体を左右にドラッグして回転"></div>
    <div class="name-strip">${selector(p)}</div>
    <footer class="home-foot">
      <button data-action="guide">${icon('help')}遊び方</button>
      <span>${icon('flag')} ${p.stage === cup.length ? '風待ち杯　優勝' : '風待ち杯　' + cup[p.stage].stage}</span>
    </footer>
  </section>`
}

function paintShelf(kit: Kit) {
  return `<div class="paint-shelf"><span>外装色</span>
    ${(Object.keys(paints) as Paint[]).map(key => `<button style="--paint:${paints[key][1]}" title="${paints[key][0]}" aria-label="${paints[key][0]}" data-action="color" data-id="${key}" aria-pressed="${key === kit.paint}">${key === kit.paint ? icon('check') : ''}</button>`).join('')}
    <b>${paints[kit.paint][0]}</b></div>`
}

function metrics(kit: Kit) {
  const s = spec(kit)
  const data = [
    ['重量',s.mass,'kg'],['最高速',s.speed.toFixed(1),'m/s'],['駆動力',Math.round(s.accel*s.mass),'N'],
    ['応答時定数',Math.round(s.lag * 1000),'ms'],['観測遅れ',s.delay * 50,'ms'],['競技用電力枠',s.capacity.toFixed(1),'Wh'],
  ]
  return `<div class="stats">${data.map(([k,n,u]) => `<div><span>${k}</span><b>${n}<small>${u}</small></b></div>`).join('')}</div>`
}

function partsForm(p: Profile, slot: Slot) {
  const k = current(p), b = bodies[k.body], model = active(p)
  const different = !model && p.deployed[p.body]
  const slots = (Object.keys(parts) as Slot[]).map(key =>
    `<button data-action="slot" data-id="${key}" aria-pressed="${slot === key}">${slotLabels[key]}</button>`).join('')
  return `<div class="work-id"><div><span class="kicker">${b.serial}　 /　 ${b.kind}</span><h2>${b.name}</h2></div>${tool('about-body','機体の来歴','book')}</div>
    <p>${b.tip}</p>
    ${metrics(k)}
    ${paintShelf(k)}
    <div class="segmented" aria-label="交換箇所">${slots}</div>
    <div class="part-list">${Object.entries(parts[slot]).map(([id,part]) => {
      const on = k[slot] === id
      return `<button data-action="install" data-id="${id}" aria-pressed="${on}">
        <span class="radio">${on ? icon('check') : ''}</span>
        <span><b>${part.name}</b><small>${part.note}</small></span>
        <em>${part.mass > 0 ? '+' : ''}${part.mass} kg</em></button>`
    }).join('')}</div>
    <div class="model-state">${icon('chip')}${different ? '装備が変わったため標準制御で走行中' : '搭載中　' + fmtId(model?.id ?? 0)}<button class="link" data-action="study">研究室へ ${icon('arrow')}</button></div>
    <div class="row"><button class="btn" data-action="stock">標準装備</button><button class="btn hot" data-action="lobby">対戦へ ${icon('arrow')}</button></div>`
}

function bench(app: App) {
  return `<section class="bench screen">
    ${heading('NAGIURA　/　07', '機体整備','home',tool('tech','機体性能の読み方','help'))}
    <div class="bench-layout">
      <div class="turntable">
        <div class="world"></div>
        <div class="model-slot" aria-label="機体を左右にドラッグして回転"></div>
        <div class="model-tools">${icon('rotate')}<button data-action="spin">回転</button><button data-action="walk">走行</button><button data-action="lift">浮上</button></div>
        <div class="body-rail">${bodyOptions(app.p.body)}</div>
      </div>
      <section class="work-sheet"></section>
    </div>
  </section>`
}

export function bodyOptions(selected: Body, act = 'body') {
  return bodyIds.map((id,i) => `<button data-action="${act}" data-id="${id}" aria-pressed="${id === selected}"><small>${pad(i+1)}</small>${bodies[id].name}</button>`).join('')
}

export function showcase(app: App): Screen {
  const { p, root, view } = app
  const home = app.page === 'home'
  root.innerHTML = home ? harbor(app) : bench(app)
  const spot = find(root,'.model-slot')
  view.mount(find(root,'.world'),p.simple)
  let slot: Slot = 'motor'
  let angle = -0.52, target = angle, velocity = 0, impulse = 0, lift = 0, move = 0
  let spin = false, walking = false, flying = false
  let drag: { id: number; x: number; start: number; moved: number } | undefined
  function updateSheet() {
    if (home) find(root,'.name-strip').innerHTML = selector(p)
    else {
      find(root,'.work-sheet').innerHTML = partsForm(p,slot)
      find(root,'.body-rail').innerHTML = bodyOptions(p.body)
    }
  }
  function refresh() {
    updateSheet()
    view.show(current(p),home ? 'harbor' : 'bench',spot)
    view.paint(0,angle,0,0,0)
  }
  function choose(body: Body) {
    if (p.body === body) return
    p.body = body; app.save()
    target = angle = -0.52; velocity = 0
    app.audio.play('hello')
    refresh()
  }
  const step = (d: number) => choose(bodyIds[(bodyIds.indexOf(p.body) + d + bodyIds.length) % bodyIds.length])
  refresh()
  spot.onpointerdown = e => {
    if (drag) return
    spot.setPointerCapture(e.pointerId)
    drag = { id:e.pointerId,x:e.clientX,start:angle,moved:0 }
    velocity = 0; spin = false
    root.querySelector('[data-action="spin"]')?.setAttribute('aria-pressed','false')
  }
  spot.onpointermove = e => {
    if (drag?.id !== e.pointerId) return
    const d = e.clientX - drag.x
    target = drag.start + d * 6 / spot.clientWidth
    drag.moved = Math.max(drag.moved, Math.abs(d))
  }
  spot.onpointerup = e => {
    if (drag?.id !== e.pointerId) return
    if (drag.moved < 5) { app.audio.play('hello'); impulse = 1 }
    else velocity = clamp((target - angle) * 3,-2,2)
    drag = undefined
  }
  spot.onlostpointercapture = () => { drag = undefined }
  return {
    act(action,btn) {
      const id = btn.dataset.id!
      if (action === 'prev') step(-1)
      if (action === 'next') step(1)
      if (action === 'body') choose(id as Body)
      if (action === 'slot') { slot = id as Slot; updateSheet() }
      if (action === 'stock') {
        p.lineup[p.body] = { ...stock(p.body), paint: current(p).paint }
        app.save(); updateSheet(); app.notice('標準装備に戻しました')
      }
      if (action === 'install') {
        p.lineup[p.body] = { ...current(p),[slot]:id }
        impulse = 0.8; app.save(); app.audio.play('equip'); updateSheet()
      }
      if (action === 'color') { current(p).paint = id as Paint; app.save(); refresh() }
      if (action === 'spin') { spin = !spin; btn.setAttribute('aria-pressed',String(spin)) }
      if (action === 'walk') { walking = !walking; btn.setAttribute('aria-pressed',String(walking)) }
      if (action === 'lift') { flying = !flying; btn.setAttribute('aria-pressed',String(flying)) }
      if (action === 'about-body') {
        const b = bodies[p.body]
        app.open(b.name + 'の仕事',`<p class="kicker">${b.serial} / ${b.kind}</p><p class="story">${b.note}</p>`)
      }
      if (action === 'tech') app.open('機体性能の読み方',`<p>表示は部品を組んだときの設計値。実際の走りは風、摩擦、温度で変わります。</p>
        <h3>駆動力と重さ</h3><p>駆動力を重量で割った値が、乾燥路での加速度の目安。厚い冷却板は押し合いにも有利です。</p>
        <h3>応答と観測</h3><p>時定数は、入力を変えてから駆動が約63%まで立ち上がる時間。観測遅れはカメラや距離計の情報が届くまでの時間です。</p>
        <h3>競技用電力枠</h3><p>1試合に使える電力量。残り2割から出力を抑え、枠を使い切ると予備電源で走ります。</p>
        <h3>学習した制御</h3><p>装備を変えると標準制御に切り替わります。学習時の装備に戻すと、搭載していたモデルをまた使えます。塗装の変更は自由です。</p>`)
    },
    key(e,down) {
      if (down && !e.repeat && e.key.startsWith('Arrow')) {
        if (e.key === 'ArrowRight') step(1)
        if (e.key === 'ArrowLeft') step(-1)
      }
    },
    tick(dt,t) {
      if (spin) target += dt * 0.75
      if (!drag) { target += velocity * dt; velocity *= Math.exp(-4*dt) }
      angle = lerp(angle,target,1-Math.exp(-dt*20))
      impulse = Math.max(0,impulse - dt * 2.2)
      lift = lerp(lift,flying ? 1 : 0,1-Math.exp(-dt*5))
      move = lerp(move,walking ? 0.78 : 0,1-Math.exp(-dt*7))
      const clock = p.reduced && !walking && !flying ? 0 : t
      view.paint(clock,angle + (!drag && !spin ? Math.sin(clock * 0.54) * 0.055 : 0),impulse,move,lift)
    },
  }
}
