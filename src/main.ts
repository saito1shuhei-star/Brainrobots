import './styles/base.css'
import './styles/home.css'
import './styles/competition.css'
import './styles/race.css'
import './styles/research.css'
import { makeDisplay } from './art/display'
import { flatDisplay } from './art/flat'
import { cup } from './engine/catalog'
import { decode, loadProfile, storeProfile } from './profile'
import { Soundscape } from './sound'
import { lobbyScreen, logbook } from './ui/competition'
import { type App, type Page, type Screen, download, find } from './ui/context'
import { showcase } from './ui/home'
import { icon, tool } from './ui/icons'
import { race } from './ui/race'
import { research } from './ui/research'

const screens: Record<Page,(a:App)=>Screen> = { home:showcase, workshop:showcase, match:race, lobby:lobbyScreen, logbook, study:research }
const root = find(document,'#app'), dialog = document.createElement('dialog'), note = document.createElement('div')
note.className = 'notice'
note.setAttribute('role','status')
note.hidden = true
dialog.setAttribute('aria-labelledby','dialog-title')
document.body.append(dialog,note)

const loaded = loadProfile()
let profile = loaded.profile, issue = loaded.issue, screen: Screen = {}, messageTimer = 0
let stamp = performance.now(), time = 0, failed = false, canSave = !issue
function display() {
  if (!failed) {
    try {
      const canvas = document.createElement('canvas')
      if (canvas.getContext('webgl2',{ alpha:true,antialias:true,powerPreference:'high-performance' })) {
        canvas.addEventListener('webglcontextlost',e => {
          e.preventDefault()
          if (failed) return
          failed = true
          app.view.dispose()
          app.view = flatDisplay(document.createElement('canvas'))
          app.low = true
          app.go(app.page === 'match' ? 'lobby' : app.page)
          app.notice('描画を軽量表示に切り替えました')
        })
        return makeDisplay(canvas)
      }
    } catch (e) { console.warn('3D画面を初期化できませんでした。', e) }
  }
  failed = true
  return flatDisplay(document.createElement('canvas'))
}
const app: App = {
  root, dialog, p:profile, view:display(), low:failed, audio:new Soundscape(), page:'home',
  lobby: { mode:'cup', venue:'pier', rival:Math.min(profile.stage,cup.length-1), second:'mugi' },
  go(page) {
    if (page === 'match' && !app.ticket) page = 'lobby'
    app.close()
    screen.leave?.()
    app.view.clear()
    root.replaceChildren()
    app.page = page
    app.audio.setScene(page === 'match' ? 'match' : page === 'study' ? 'lab' : 'harbor')
    document.documentElement.classList.toggle('still',profile.reduced)
    root.dataset.page = page
    screen = screens[page](app)
    stamp = performance.now(); time = 0
    root.setAttribute('tabindex','-1')
    root.focus({preventScroll:true})
  },
  notice(text) {
    const parent = dialog.open ? dialog : document.body
    if (note.parentNode !== parent) parent.append(note)
    note.textContent = text; note.hidden = false
    clearTimeout(messageTimer)
    messageTimer = window.setTimeout(app.dismiss,dialog.open ? 4600 : 2350)
  },
  dismiss() {
    clearTimeout(messageTimer)
    note.hidden = true
  },
  save() {
    if (canSave && storeProfile(profile)) { issue = ''; return }
    if (!issue) issue = '記録を保存できません。設定からファイルに書き出してください。'
    app.notice(issue)
  },
  open(title,content,css = '') {
    app.dismiss()
    dialog.className = css
    dialog.innerHTML = `<header><h2 id="dialog-title">${title}</h2>${tool('close','閉じる','close')}</header><div class="dialog-body">${content}</div>`
    if (!dialog.open) dialog.showModal()
    dialog.scrollTop = 0
  },
  close() { app.dismiss(); if (dialog.open) dialog.close() },
}

function sound() {
  app.audio.setVolume(profile.muted ? 0 : profile.music,profile.muted ? 0 : profile.effects)
  const key = document.querySelector<HTMLButtonElement>('[data-action="audio"]')
  if (key) {
    key.innerHTML = icon(profile.muted?'mute':'sound')
    key.ariaLabel = key.title = profile.muted ? '音を出す' : '消音'
  }
}

function options() {
  const volume = (k:'music'|'effects',title:string) => `<label class="volume"><span>${title}</span>
    <input type="range" min="0" max="100" value="${Math.round(100*profile[k])}" data-volume="${k}"><output>${Math.round(100*profile[k])}</output></label>`
  app.open('設定',`<div class="sound-controls">${volume('music','音楽')}${volume('effects','効果音')}</div>
    <div class="choices">
      <label><input type="checkbox" data-setting="muted" ${profile.muted?'checked':''}>消音</label>
      <label><input type="checkbox" data-setting="simple" ${profile.simple?'checked':''}>影と解像度を抑える</label>
      <label><input type="checkbox" data-setting="reduced" ${profile.reduced?'checked':''}>演出を控えめにする</label>
      <label><input type="checkbox" data-setting="tutorial" ${profile.tutorial?'checked':''}>次の試合前にルールを表示</label>
    </div>
    <h3>工房の記録</h3>
    <p class="note">${issue || 'このブラウザに自動保存します。ほかの端末に移すときはファイルを書き出してください。'}</p>
    <div class="row"><button class="btn" data-action="export">${icon('download')}書き出す</button>
    <button class="btn" data-action="import">${icon('upload')}読み込む</button><input type="file" accept=".json,application/json" hidden></div>
    <p class="note">BRAINROBOTS　2.0　/　${failed?'軽量2D表示':'WebGL 2'}　旧版の保存データは別に保持されます。</p>`)
  for (const el of dialog.querySelectorAll<HTMLInputElement>('[data-volume]')) el.oninput=()=>{
    profile[el.dataset.volume as 'music'|'effects'] = el.valueAsNumber/100
    el.nextElementSibling!.textContent = el.value
    sound(); app.save()
  }
  for (const el of dialog.querySelectorAll<HTMLInputElement>('[data-setting]')) el.onchange=()=>{
    profile[el.dataset.setting as 'simple'|'muted'|'reduced'|'tutorial'] = el.checked
    sound(); app.save()
    document.documentElement.classList.toggle('still',profile.reduced)
    if (el.dataset.setting === 'simple') { app.go('home'); options() }
  }
  const file = find<HTMLInputElement>(dialog,'input[type="file"]')
  file.onchange = async () => {
    const selected = file.files?.[0]
    if (!selected) return
    try {
      const incoming = selected.size <= 3000000 ? decode(await selected.text()) : null
      if (!incoming) { file.value = ''; app.notice('このファイルは読み込めません。2.0の工房記録を選んでください。'); return }
      if (!file.isConnected || !dialog.open) return
      app.open('記録を入れ替えますか',`<p>対戦 ${incoming.games} 回、学習 ${incoming.serial} 回の記録で、現在の工房を上書きします。</p>
        <div class="row"><button class="btn" data-action="close">やめる</button><button class="btn hot" id="replace">入れ替える</button></div>`)
      find(dialog,'#replace').onclick = () => {
        profile = app.p = incoming; canSave = true; issue = ''
        app.lobby.rival = Math.min(profile.stage,cup.length-1)
        app.ticket = undefined
        sound(); app.go('home'); app.save()
        if (!issue) app.notice('記録を読み込みました')
      }
    } catch { app.notice('ファイルを開けませんでした') }
    file.value = ''
  }
}

function guide() {
  app.open('風待ち杯の遊び方',`<p class="story">2056年、瀬戸内の凪浦。漁が休みの日は、郵便や船の点検を担うロボットが一堂に集まります。</p>
    <h3>01　灯標を取る</h3><p>青い足輪の1Pがあなたの相棒です。金色の輪に入り、相手より中心に近い位置を0.35秒保つと1点。空中の灯標には自動で上昇します。細い白い輪は次の位置です。</p>
    <p>7点先取か、55秒で得点の多い側が勝ち。6秒間どちらも取れなければ次の灯標へ移ります。</p>
    <p>船の荷下ろし用の電動ホイストを改造した「空中レール」が、背中のハーネスを支えています。全機が地上3 mまで上がれます。電力枠は機体側の消費だけを計ります。</p>
    <h3>02　操縦を手伝う</h3><p>自動で走る機体に、タップで寄り道を指示。左スティックで自分でも走れます。「自動操縦」を押すと水平移動を手動にできます。</p>
    <p>遠くで「加速」、着く直前から「制動」を長押し。接触を避けるなら「跳ぶ」。操作には青いゲージを使い、72°Cから徐々に出力が落ちます。残量の%は電力枠です。</p>
    <table><thead><tr><th>キーボード</th><th>1P</th><th>2P</th></tr></thead><tbody>
      <tr><td>移動</td><td>WASD</td><td>矢印</td></tr><tr><td>上昇 / 降下</td><td>E / Q</td><td>PgUp / PgDn</td></tr>
      <tr><td>加速 / 跳ぶ</td><td>Space / F</td><td>Enter / ／</td></tr><tr><td>制動</td><td>左Shift</td><td>右Shift</td></tr></tbody></table>
    <p>一時停止は P または Esc。ふたり対戦は同じ画面で、左右のボタンを分けて使います。</p>
    <h3>03　走りを教える</h3><p>試合が終わったら研究室へ。手本走行の実演を集めて学習し、走行試験の結果を比べてください。「機体に搭載」で次の試合の自動操縦が変わります。</p>`)
}

document.addEventListener('click', e => {
  const button = (e.target as Element).closest<HTMLElement>('[data-action]')
  if (!button || button.matches(':disabled')) return
  const action = button.dataset.action!
  app.dismiss()
  if (action !== 'audio') app.audio.play(action === 'home' || action === 'close' ? 'back' : 'tap')
  if (Object.hasOwn(screens,action)) { app.go(action as Page); return }
  switch (action) {
    case 'close': app.close(); break
    case 'audio': profile.muted = !profile.muted; sound(); app.save(); app.audio.play('tap'); break
    case 'options': options(); break
    case 'guide': guide(); break
    case 'export': download('nagiura-2056.json',JSON.stringify(profile)); break
    case 'import': find<HTMLInputElement>(dialog,'input[type=file]').click(); break
    default: screen.act?.(action,button)
  }
})
dialog.addEventListener('click',e => {
  if (e.target !== dialog) return
  const b = dialog.getBoundingClientRect()
  if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) app.close()
})
function unlock() { app.audio.unlock() }
window.addEventListener('pointerdown',unlock,{ passive:true })
window.addEventListener('keydown',e => {
  if (!e.repeat) unlock()
  if (dialog.open) return
  if (e.key === 'Escape' && app.page !== 'match') {
    if (screen.cancel) screen.cancel()
    else if (app.page !== 'home') app.go('home')
    return
  }
  screen.key?.(e,true)
})
window.addEventListener('keyup',e => screen.key?.(e,false))
window.addEventListener('blur',() => screen.pause?.())
document.addEventListener('visibilitychange',() => {
  if (document.hidden) screen.pause?.()
  stamp = performance.now()
})
function frame(now: number) {
  const dt = Math.min(0.15,Math.max(0,(now-stamp)/1000))
  const fps = app.page === 'match' ? 60 : profile.simple ? 24 : 40
  if (!document.hidden && dt >= 1/fps-0.001) {
    time += dt; stamp = now
    screen.tick?.(dt,time)
  }
  requestAnimationFrame(frame)
}
sound()
app.go('home')
if (issue) app.notice(issue)
requestAnimationFrame(frame)
