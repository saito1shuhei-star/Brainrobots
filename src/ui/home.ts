import {
  bodies,
  bodyIds,
  cloneKit,
  cup,
  evaluateKit,
  exportBuildShare,
  importBuildShare,
  letters,
  paints,
  previewInstall,
  sampleModulePackTemplate,
  SLOT_IDS,
  slotLabels,
  stock,
  validateBuild,
  validateModulePackInput,
  type Body,
  type BuildEvaluation,
  type Kit,
  type ModuleRegistry,
  type Paint,
  type RegisteredPart,
  type SavedBuild,
  type Slot,
  type ValidationIssue,
} from '../engine/catalog'
import { clamp, lerp } from '../engine/math'
import { active, current, findCustomModuleUsage, registryOf, type Profile } from '../profile'
import { download, find, type App, type Screen } from './context'
import { fmtId, heading, icon, pad, tool } from './icons'
import { wordmark } from './brand'
import { asset } from '../assets'

function esc(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function identity() {
  return `<div class="harbor-id"><img src="${asset('mark.svg')}" alt=""><span><b>凪浦 第七工房</b><small>SETOUCHI　/　2056</small></span></div>`
}

function selector(p: Profile) {
  const b = bodies[p.body]
  return `${tool('prev', '前の機体', 'left')}
    <button data-action="workshop" class="meet" title="機体を整備する"><small>${b.serial}　/　${b.kind}</small><strong>${b.name}</strong></button>
    ${tool('next', '次の機体', 'right')}`
}

function harbor(app: App) {
  const { p } = app
  const mail = letters.slice(0, p.stage).some((_, i) => !p.read.includes(i))
  return `<section class="home screen">
    <div class="landscape"></div>
    <div class="birds" aria-hidden="true"><i></i><i></i><i></i></div>
    <div class="world" aria-hidden="true"></div>
    <div class="home-top">${identity()}
      <div class="tools">
        <div class="letter-button ${mail ? 'fresh' : ''}">${tool('logbook', '島の絵はがきと戦績', 'mail')}</div>
        ${tool('audio', p.muted ? '音を出す' : '消音', p.muted ? 'mute' : 'sound')}
        ${tool('options', '設定', 'settings')}
      </div>
    </div>
    <div class="home-main">
      ${wordmark()}
      <nav aria-label="工房メニュー" class="start-menu">
        <button data-action="lobby" class="ticket hot">
          <span>${icon('trophy')}</span><strong>対戦する</strong>${icon('right', 'tail')}
        </button>
        <button data-action="study" class="ticket">
          <span>${icon('lab')}</span><strong>研究室</strong>${icon('right', 'tail')}
        </button>
        <button data-action="workshop" class="ticket">
          <span>${icon('workshop')}</span><strong>機体整備</strong>${icon('right', 'tail')}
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

function metrics(ev: BuildEvaluation) {
  const s = ev.spec
  const data = [
    ['重量', s.mass, 'kg'],
    ['最高速', s.speed.toFixed(1), 'm/s'],
    ['駆動力', Math.round(s.accel * s.mass), 'N'],
    ['応答時定数', Math.round(s.lag * 1000), 'ms'],
    ['観測遅れ', s.delay * 50, 'ms'],
    ['競技用電力枠', s.capacity.toFixed(1), 'Wh'],
  ]
  const sub = [
    `制動 ${(s.brakeRate / 6.8).toFixed(2)}x`,
    `加速 ${(s.boostPower / 1.95).toFixed(2)}x`,
    `冷却 ${s.cooling.toFixed(2)}x`,
    `押合 ${s.stability.toFixed(2)}x`,
    `受風 ${s.area.toFixed(2)}x`,
    `風補償 ${Math.round(ev.behavior.windComp * 100)}%`,
  ]
  return `<div class="stats">${data.map(([k, n, u]) => `<div><span>${k}</span><b>${n}<small>${u}</small></b></div>`).join('')}</div>
    <div class="sub-stats">${sub.map(item => `<span>${item}</span>`).join('')}</div>`
}

function budgetPanel(ev: BuildEvaluation) {
  const costOver = ev.cost > ev.costLimit
  const massOver = ev.mass < ev.massRange[0] || ev.mass > ev.massRange[1]
  const ratio = Math.min(100, Math.round((ev.cost / Math.max(1, ev.costLimit)) * 100))
  const synergies = ev.synergies.length
    ? `<div class="synergy-list">${ev.synergies.map(syn => `<div class="synergy-chip">${icon('check')}<div><b>${esc(syn.name)}</b><small>${esc(syn.note)}</small></div></div>`).join('')}</div>`
    : `<p class="note">相性ボーナス：パーツのタグ（空力・冷却・高出力・俊敏・精密・省電力）を揃えると発動します。</p>`
  const issues = (ev.errors.length || ev.warnings.length)
    ? `<div class="build-issues">
        ${ev.errors.length ? `<div class="issue-box is-error" role="alert"><strong>装備エラー（出撃不可）</strong><ul>${ev.errors.map(e => `<li>${esc(e.message)}</li>`).join('')}</ul></div>` : ''}
        ${ev.warnings.length ? `<div class="issue-box is-warn"><strong>注意</strong><ul>${ev.warnings.map(w => `<li>${esc(w.message)}</li>`).join('')}</ul></div>` : ''}
      </div>`
    : ''
  return `<div class="build-budget">
    <div class="budget-row">
      <div class="budget-meter ${costOver ? 'over' : ''}">
        <div class="budget-head"><span>積載コスト</span><b>${ev.cost} / ${ev.costLimit}</b></div>
        <div class="budget-bar"><i style="width:${ratio}%"></i></div>
      </div>
      <div class="budget-mass ${massOver ? 'over' : ''}">
        <span>許容重量</span><b>${ev.mass} <small>/ ${ev.massRange[0]}〜${ev.massRange[1]} kg</small></b>
      </div>
    </div>
    ${synergies}
    ${issues}
  </div>`
}

function partHints(part: RegisteredPart, reg: ModuleRegistry) {
  const hints: string[] = []
  if (part.compatibleBodies) {
    hints.push('対応: ' + part.compatibleBodies.map(b => reg.bodies[b].name).join('・'))
  }
  if (part.requiresTags?.length) {
    hints.push('要タグ: ' + part.requiresTags.join(', '))
  }
  if (part.conflictsWith?.length) {
    const names = part.conflictsWith.map(rule => {
      if (rule.startsWith('tag:')) return `タグ:${rule.slice(4)}`
      return reg.partsById.get(rule)?.name ?? rule
    })
    hints.push('併用不可: ' + names.join('・'))
  }
  return hints
}

function partsForm(p: Profile, slot: Slot) {
  const reg = registryOf(p)
  const k = current(p), b = reg.bodies[k.body], model = active(p)
  const ev = evaluateKit(k, reg)
  const different = !model && p.deployed[p.body]
  const slots = SLOT_IDS.map(key =>
    `<button data-action="slot" data-id="${key}" aria-pressed="${slot === key}">${slotLabels[key]}</button>`).join('')
  return `<div class="work-id"><div><span class="kicker">${b.serial}　 /　 ${b.kind}</span><h2>${b.name}</h2></div>${tool('about-body', '機体の来歴', 'book')}</div>
    <p>${b.tip}</p>
    ${budgetPanel(ev)}
    ${metrics(ev)}
    ${paintShelf(k)}
    <div class="workshop-tools">
      <button class="btn" data-action="builds">${icon('copy')}ビルド保存・共有 (${p.builds.length})</button>
      <button class="btn" data-action="modules">${icon('chip')}カスタム定義 (${p.customModules.parts.length})</button>
    </div>
    <div class="segmented slot-tabs" aria-label="交換箇所">${slots}</div>
    <div class="part-list">${reg.partsBySlot[slot].map(part => {
      const on = k.slots[slot] === part.id
      const preview = on ? ev : previewInstall(k, slot, part.id, reg)
      const hints = partHints(part, reg)
      return `<button data-action="install" data-id="${esc(part.id)}" aria-pressed="${on}">
        <span class="radio">${on ? icon('check') : ''}</span>
        <span class="part-body">
          <span class="part-title"><b>${esc(part.name)}</b>${part.custom ? '<em class="badge-custom">自作</em>' : ''}${!on && !preview.valid ? '<em class="badge-warn">要調整</em>' : ''}</span>
          <small>${esc(part.note)}</small>
          ${(part.tags.length || hints.length) ? `<span class="part-meta">${part.tags.map(t => `<code>${esc(t)}</code>`).join('')}${hints.map(h => `<span class="part-rule">${esc(h)}</span>`).join('')}</span>` : ''}
        </span>
        <span class="part-cost"><b>C${part.cost}</b><em>${part.mass > 0 ? '+' : ''}${part.mass} kg</em></span>
      </button>`
    }).join('')}</div>
    <div class="model-state">${icon('chip')}${different ? '装備が変わったため標準制御で走行中' : '搭載中　' + fmtId(model?.id ?? 0)}<button class="link" data-action="study">研究室へ ${icon('arrow')}</button></div>
    <div class="row"><button class="btn" data-action="stock">標準装備</button><button class="btn hot" data-action="lobby" ${ev.valid ? '' : 'disabled'}>対戦へ ${icon('arrow')}</button></div>
    ${ev.valid ? '' : '<p class="note">コスト上限または相性エラーを解消すると対戦・研究へ出撃できます。</p>'}`
}

function renderIssueList(errors: ValidationIssue[]) {
  if (!errors.length) return ''
  return `<div class="issue-box is-error" role="alert"><strong>検証エラー（${errors.length}件）</strong><ul>${errors.map(err => `<li><code>${esc(err.path)}</code> ${esc(err.message)}</li>`).join('')}</ul></div>`
}

function buildSummaryText(kit: Kit, reg: ModuleRegistry) {
  return SLOT_IDS.map(s => reg.partsById.get(kit.slots[s])?.name ?? kit.slots[s]).join(' / ')
}

function openBuildsDialog(app: App, refresh: () => void) {
  const { p, dialog } = app
  function renderDialog(message = '', errors: ValidationIssue[] = [], shareJson = '') {
    const reg = registryOf(p)
    const k = current(p)
    const ev = evaluateKit(k, reg)
    const defaultName = `${reg.bodies[k.body].name}・改`
    const savedRows = p.builds.length
      ? p.builds.map(b => {
          const check = validateBuild(b.kit, reg)
          return `<article class="build-card">
            <div class="build-card-head">
              <div><strong>${esc(b.name)}</strong><small>${reg.bodies[b.kit.body].name}　C${check.cost}/${check.costLimit}　${check.mass} kg</small></div>
              ${check.valid ? '' : '<em class="badge-warn">要修正</em>'}
            </div>
            <p class="note">${esc(buildSummaryText(b.kit, reg))}</p>
            ${b.note ? `<p class="note">${esc(b.note)}</p>` : ''}
            <div class="build-card-actions">
              <button class="btn" data-build-act="load" data-id="${esc(b.id)}">装備する</button>
              <button class="link" data-build-act="export" data-id="${esc(b.id)}">JSON書き出し</button>
              <button class="link" data-build-act="copy" data-id="${esc(b.id)}">コピー</button>
              <button class="link" data-build-act="remove" data-id="${esc(b.id)}">一覧から外す</button>
            </div>
          </article>`
        }).join('')
      : '<p class="note">保存されたビルドはまだありません。</p>'

    app.open('ビルド保存・共有', `<div class="workshop-modal">
      ${message ? `<p class="note">${esc(message)}</p>` : ''}
      ${renderIssueList(errors)}
      <section class="modal-section">
        <h3>現在の機体を保存（${reg.bodies[k.body].name} / C${ev.cost}/${ev.costLimit}）</h3>
        <div class="build-form">
          <input id="build-name" type="text" maxlength="36" placeholder="ビルド名" value="${esc(defaultName)}">
          <input id="build-note" type="text" maxlength="120" placeholder="メモ（任意・用途や会場など）">
          <div class="row">
            <button class="btn hot" id="save-build" ${ev.valid ? '' : 'disabled'}>現在のビルドを保存</button>
            <button class="btn" id="export-current-build">${icon('download')}現在のビルドをJSON書き出し</button>
            <button class="btn" id="copy-current-build">${icon('copy')}共有JSONを表示</button>
          </div>
          ${ev.valid ? '' : '<p class="note">現在の装備にエラーがあるため保存できません（書き出しのみ確認用に使えます）。</p>'}
        </div>
      </section>
      <section class="modal-section">
        <h3>保存済みビルド（${p.builds.length} / 24）</h3>
        <div class="build-list">${savedRows}</div>
      </section>
      <section class="modal-section">
        <h3>共有ビルドの読み込み（インポート）</h3>
        <p class="note"><code>brainrobots-build</code> 形式のJSONを読み込みます。自作モジュールを含むビルドも自動で検証して復元します。</p>
        <div class="row">
          <button class="btn" id="pick-build-file">${icon('upload')}JSONファイルを選ぶ</button>
          <input id="import-build-file" type="file" accept=".json,application/json" hidden>
          <button class="btn hot" id="import-build-apply">検証して読み込む</button>
        </div>
        <textarea id="import-build-text" class="json-box" rows="6" placeholder="ここに共有用JSONを貼り付けるか、上でJSONファイルを選んでください">${esc(shareJson)}</textarea>
      </section>
    </div>`, 'lab-dialog')

    const textEl = find<HTMLTextAreaElement>(dialog, '#import-build-text')
    const fileEl = find<HTMLInputElement>(dialog, '#import-build-file')

    find(dialog, '#save-build').onclick = () => {
      const liveReg = registryOf(p)
      const check = evaluateKit(current(p), liveReg)
      if (!check.valid) {
        renderDialog('', check.errors)
        return
      }
      const name = find<HTMLInputElement>(dialog, '#build-name').value.trim() || defaultName
      const note = find<HTMLInputElement>(dialog, '#build-note').value.trim()
      const entry: SavedBuild = {
        id: 'b-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6),
        name: name.slice(0, 36),
        note: note.slice(0, 120),
        kit: cloneKit(current(p)),
        updatedAt: Date.now(),
      }
      p.builds = [entry, ...p.builds].slice(0, 24)
      app.save()
      app.notice(`ビルド「${entry.name}」を保存しました`)
      renderDialog(`「${entry.name}」を保存しました。`)
    }

    find(dialog, '#export-current-build').onclick = () => {
      const name = find<HTMLInputElement>(dialog, '#build-name').value.trim() || defaultName
      const note = find<HTMLInputElement>(dialog, '#build-note').value.trim()
      const share = exportBuildShare(name, current(p), registryOf(p), note)
      download(`brainrobots-build-${current(p).body}.json`, JSON.stringify(share, null, 2))
    }

    find(dialog, '#copy-current-build').onclick = async () => {
      const name = find<HTMLInputElement>(dialog, '#build-name').value.trim() || defaultName
      const note = find<HTMLInputElement>(dialog, '#build-note').value.trim()
      const shareText = JSON.stringify(exportBuildShare(name, current(p), registryOf(p), note), null, 2)
      textEl.value = shareText
      try {
        await navigator.clipboard?.writeText(shareText)
        app.notice('共有JSONをクリップボードにコピーしました')
      } catch {
        app.notice('下のテキスト欄に共有JSONを表示しました')
      }
    }

    find(dialog, '#pick-build-file').onclick = () => fileEl.click()
    fileEl.onchange = async () => {
      const file = fileEl.files?.[0]
      if (!file) return
      textEl.value = await file.text()
      fileEl.value = ''
    }

    find(dialog, '#import-build-apply').onclick = () => {
      const imported = importBuildShare(textEl.value, registryOf(p))
      if (!imported.ok) {
        renderDialog('', imported.errors, textEl.value)
        return
      }
      const { name, note, kit, newCustomModules } = imported.value
      if (newCustomModules.parts.length || newCustomModules.synergies.length) {
        p.customModules = {
          parts: [...p.customModules.parts, ...newCustomModules.parts],
          synergies: [...p.customModules.synergies, ...newCustomModules.synergies],
        }
      }
      p.body = kit.body
      p.lineup[kit.body] = cloneKit(kit)
      const entry: SavedBuild = {
        id: 'b-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6),
        name,
        note,
        kit: cloneKit(kit),
        updatedAt: Date.now(),
      }
      p.builds = [entry, ...p.builds].slice(0, 24)
      app.save()
      app.close()
      refresh()
      app.notice(`ビルド「${name}」を読み込みました`)
    }

    dialog.querySelectorAll<HTMLButtonElement>('[data-build-act]').forEach(btn => {
      btn.onclick = async () => {
        const act = btn.dataset.buildAct!
        const id = btn.dataset.id!
        const target = p.builds.find(b => b.id === id)
        if (!target) return
        const liveReg = registryOf(p)
        if (act === 'load') {
          const check = validateBuild(target.kit, liveReg)
          if (!check.valid) {
            renderDialog('', check.errors)
            return
          }
          p.body = target.kit.body
          p.lineup[p.body] = { ...cloneKit(target.kit), paint: p.lineup[p.body].paint }
          app.save()
          app.close()
          refresh()
          app.notice(`ビルド「${target.name}」を装備しました`)
          return
        }
        if (act === 'export') {
          const share = exportBuildShare(target.name, target.kit, liveReg, target.note)
          download(`brainrobots-build-${target.kit.body}.json`, JSON.stringify(share, null, 2))
          return
        }
        if (act === 'copy') {
          const shareText = JSON.stringify(exportBuildShare(target.name, target.kit, liveReg, target.note), null, 2)
          textEl.value = shareText
          try {
            await navigator.clipboard?.writeText(shareText)
            app.notice(`「${target.name}」の共有JSONをコピーしました`)
          } catch {
            app.notice('下のテキスト欄に共有JSONを表示しました')
          }
          return
        }
        if (act === 'remove') {
          p.builds = p.builds.filter(b => b.id !== id)
          app.save()
          renderDialog(`「${target.name}」を一覧から外しました。`)
        }
      }
    })
  }
  renderDialog()
}

function openModulesDialog(app: App, refresh: () => void) {
  const { p, dialog } = app
  function renderDialog(message = '', errors: ValidationIssue[] = [], draft = '') {
    const partList = p.customModules.parts.length
      ? p.customModules.parts.map(part => `<div class="custom-item">
          <div><b>${esc(part.name)}</b> <small>(${slotLabels[part.slot]} / <code>${esc(part.id)}</code> / C${part.cost} / ${part.mass > 0 ? '+' : ''}${part.mass}kg)</small></div>
          <button class="link" data-mod-remove="part" data-id="${esc(part.id)}">解除</button>
        </div>`).join('')
      : '<p class="note">登録済みの自作パーツはありません。</p>'
    const synList = p.customModules.synergies.length
      ? p.customModules.synergies.map(syn => `<div class="custom-item">
          <div><b>${esc(syn.name)}</b> <small>(<code>${esc(syn.id)}</code>)</small></div>
          <button class="link" data-mod-remove="synergy" data-id="${esc(syn.id)}">解除</button>
        </div>`).join('')
      : ''

    app.open('カスタム定義（JSON）', `<div class="workshop-modal">
      <p class="note"><code>brainrobots-modules</code> v1 形式のJSONを読み込むと、コード変更なしで新パーツ・シナジーを追加できます。必須項目・ID形式・数値範囲を自動で検証します。</p>
      ${message ? `<p class="note">${esc(message)}</p>` : ''}
      ${renderIssueList(errors)}
      <div class="row">
        <button class="btn" id="insert-module-template">テンプレートを挿入</button>
        <button class="btn" id="pick-module-file">${icon('upload')}JSONファイル読込</button>
        <input id="module-json-file" type="file" accept=".json,application/json" hidden>
      </div>
      <textarea id="module-json-input" class="json-box" rows="8" placeholder="brainrobots-modules 形式（または単一パーツ）のJSONを入力してください">${esc(draft)}</textarea>
      <div class="row">
        <button class="btn hot wide" id="apply-module-json">${icon('check')}検証して追加</button>
      </div>
      <section class="modal-section">
        <h3>登録済みカスタム定義（パーツ ${p.customModules.parts.length} / シナジー ${p.customModules.synergies.length}）</h3>
        <div class="custom-list">${partList}${synList}</div>
      </section>
    </div>`, 'lab-dialog')

    const inputEl = find<HTMLTextAreaElement>(dialog, '#module-json-input')
    const fileEl = find<HTMLInputElement>(dialog, '#module-json-file')

    find(dialog, '#insert-module-template').onclick = () => {
      inputEl.value = sampleModulePackTemplate()
    }
    find(dialog, '#pick-module-file').onclick = () => fileEl.click()
    fileEl.onchange = async () => {
      const file = fileEl.files?.[0]
      if (!file) return
      inputEl.value = await file.text()
      fileEl.value = ''
    }
    find(dialog, '#apply-module-json').onclick = () => {
      const res = validateModulePackInput(inputEl.value, registryOf(p))
      if (!res.ok) {
        renderDialog('', res.errors, inputEl.value)
        return
      }
      const nextParts = [...p.customModules.parts]
      for (const incoming of res.value.parts) {
        const idx = nextParts.findIndex(item => item.id === incoming.id)
        if (idx >= 0) nextParts[idx] = incoming
        else nextParts.push(incoming)
      }
      const nextSynergies = [...p.customModules.synergies]
      for (const incoming of res.value.synergies) {
        const idx = nextSynergies.findIndex(item => item.id === incoming.id)
        if (idx >= 0) nextSynergies[idx] = incoming
        else nextSynergies.push(incoming)
      }
      p.customModules = { parts: nextParts, synergies: nextSynergies }
      app.save()
      refresh()
      app.notice(`カスタム定義を追加しました（パーツ ${res.value.parts.length}件・シナジー ${res.value.synergies.length}件）`)
      renderDialog(`追加しました：パーツ ${res.value.parts.length}件・シナジー ${res.value.synergies.length}件`)
    }

    dialog.querySelectorAll<HTMLButtonElement>('[data-mod-remove]').forEach(btn => {
      btn.onclick = () => {
        const kind = btn.dataset.modRemove!
        const id = btn.dataset.id!
        if (kind === 'part') {
          const usedIn = findCustomModuleUsage(p, id)
          if (usedIn.length) {
            renderDialog('', [{
              path: id,
              code: 'module_in_use',
              message: `パーツ "${id}" は使用中のため解除できません（${usedIn.join('・')}）`,
            }])
            return
          }
          p.customModules = {
            ...p.customModules,
            parts: p.customModules.parts.filter(item => item.id !== id),
          }
        } else {
          p.customModules = {
            ...p.customModules,
            synergies: p.customModules.synergies.filter(item => item.id !== id),
          }
        }
        app.save()
        refresh()
        renderDialog(`"${id}" を解除しました。`)
      }
    })
  }
  renderDialog()
}

function bench(app: App) {
  return `<section class="bench screen">
    ${heading('NAGIURA　/　07', '機体整備', 'home', tool('tech', '機体性能の読み方', 'help'))}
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
  return bodyIds.map((id, i) => `<button data-action="${act}" data-id="${id}" aria-pressed="${id === selected}"><small>${pad(i + 1)}</small>${bodies[id].name}</button>`).join('')
}

export function showcase(app: App): Screen {
  const { p, root, view } = app
  const home = app.page === 'home'
  root.innerHTML = home ? harbor(app) : bench(app)
  const spot = find(root, '.model-slot')
  view.mount(find(root, '.world'), p.simple)
  let slot: Slot = 'head'
  let angle = -0.52, target = angle, velocity = 0, impulse = 0, lift = 0, move = 0
  let spin = false, walking = false, flying = false
  let drag: { id: number; x: number; start: number; moved: number } | undefined
  function updateSheet() {
    if (home) find(root, '.name-strip').innerHTML = selector(p)
    else {
      find(root, '.work-sheet').innerHTML = partsForm(p, slot)
      find(root, '.body-rail').innerHTML = bodyOptions(p.body)
    }
  }
  function refresh() {
    updateSheet()
    view.show(current(p), home ? 'harbor' : 'bench', spot)
    view.paint(0, angle, 0, 0, 0)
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
    drag = { id: e.pointerId, x: e.clientX, start: angle, moved: 0 }
    velocity = 0; spin = false
    root.querySelector('[data-action="spin"]')?.setAttribute('aria-pressed', 'false')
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
    else velocity = clamp((target - angle) * 3, -2, 2)
    drag = undefined
  }
  spot.onlostpointercapture = () => { drag = undefined }
  return {
    act(action, btn) {
      const id = btn.dataset.id!
      if (action === 'prev') step(-1)
      if (action === 'next') step(1)
      if (action === 'body') choose(id as Body)
      if (action === 'slot') { slot = id as Slot; updateSheet() }
      if (action === 'stock') {
        const nextKit = stock(p.body, registryOf(p))
        nextKit.paint = current(p).paint
        p.lineup[p.body] = nextKit
        app.save(); updateSheet(); app.notice('標準装備に戻しました')
      }
      if (action === 'install') {
        const prev = current(p)
        p.lineup[p.body] = { ...cloneKit(prev), slots: { ...prev.slots, [slot]: id } }
        impulse = 0.8; app.save(); app.audio.play('equip'); updateSheet()
      }
      if (action === 'color') { current(p).paint = id as Paint; app.save(); refresh() }
      if (action === 'builds') openBuildsDialog(app, refresh)
      if (action === 'modules') openModulesDialog(app, refresh)
      if (action === 'spin') { spin = !spin; btn.setAttribute('aria-pressed', String(spin)) }
      if (action === 'walk') { walking = !walking; btn.setAttribute('aria-pressed', String(walking)) }
      if (action === 'lift') { flying = !flying; btn.setAttribute('aria-pressed', String(flying)) }
      if (action === 'about-body') {
        const b = bodies[p.body]
        app.open(b.name + 'の仕事', `<p class="kicker">${b.serial} / ${b.kind}</p><p class="story">${b.note}</p>`)
      }
      if (action === 'tech') app.open('機体性能の読み方', `<p>表示は5スロットの部品と相性を組んだ設計値。実際の走りは風、摩擦、温度で変わります。</p>
        <h3>5スロットとコスト上限</h3><p>頭部・胴体・腕部・脚部・コアの5箇所を組み替えます。機体ごとに積載コスト上限と許容重量が決まっており、超過・不適合・排他競合があると出撃できません。</p>
        <h3>相性（シナジー）と行動特性</h3><p>同じ系統のタグを揃えると追加補正が発動します。コアや風向アレイは標準制御の風補償や制動余裕にも影響します。</p>
        <h3>ビルド共有と自作モジュール</h3><p>「ビルド保存・共有」でJSON書き出し・復元が可能。「カスタム定義」から自作パーツJSONを追加すると整備・研究・対戦で使えます。</p>
        <h3>学習した制御</h3><p>装備を変えると標準制御に切り替わります。学習時の装備に戻すと、搭載していたモデルをまた使えます。塗装の変更は自由です。</p>`)
    },
    key(e, down) {
      if (down && !e.repeat && e.key.startsWith('Arrow')) {
        if (e.key === 'ArrowRight') step(1)
        if (e.key === 'ArrowLeft') step(-1)
      }
    },
    tick(dt, t) {
      if (spin) target += dt * 0.75
      if (!drag) { target += velocity * dt; velocity *= Math.exp(-4 * dt) }
      angle = lerp(angle, target, 1 - Math.exp(-dt * 20))
      impulse = Math.max(0, impulse - dt * 2.2)
      lift = lerp(lift, flying ? 1 : 0, 1 - Math.exp(-dt * 5))
      move = lerp(move, walking ? 0.78 : 0, 1 - Math.exp(-dt * 7))
      const clock = p.reduced && !walking && !flying ? 0 : t
      view.paint(clock, angle + (!drag && !spin ? Math.sin(clock * 0.54) * 0.055 : 0), impulse, move, lift)
    },
  }
}
