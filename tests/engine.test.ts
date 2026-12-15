import test from 'node:test'
import assert from 'node:assert/strict'
import {
  bodyIds,
  createRegistry,
  cup,
  defaultRegistry,
  evaluateKit,
  exportBuildShare,
  importBuildShare,
  SLOT_IDS,
  spec,
  specKey,
  stock,
  validateBuild,
  validateModulePackInput,
  venueIds,
  type Body,
  type Kit,
} from '../src/engine/catalog'
import { burst, canBoost, captureDistance, confine, contact, HZ, integrate, lock, LOCK_TICKS, MAX_HEIGHT, observe, PERIOD, propulsion, spawn, weather } from '../src/engine/dynamics'
import { random } from '../src/engine/math'
import { FIRST_TO, MATCH_SECONDS, Match, opponent, replayAt, type Ticket } from '../src/engine/match'
import { framing, depth, height } from '../src/art/framing'
import { command, features, inputs, predict, sizeOf } from '../src/engine/policy'
import { challenge, collect, defaultData, defaultTraining, examine, generations, identify, REPEATS, study, trial, type StudyJob } from '../src/engine/study'
import { active, ARCHIVE_SIZE, current, decode, freshProfile, recentLog, recordMatch, recordStudy } from '../src/profile'

const zero = {x:0,y:0,z:0}
function lesson(body: Body='hako'): StudyJob {
  return {
    kit:stock(body),baseline:null,examSeed:53291,config:defaultTraining(),
    set:{options:defaultData(),corrections:[],manual:[]},
  }
}
function finish<T,U>(gen:Generator<T,U>):U {
  let r=gen.next()
  while (!r.done) r=gen.next()
  return r.value
}
function ticket(rival=0,seed=1031,body:Body='hako'):Ticket {
  const kit=stock(body)
  return {mode:'cup',kit,opponent:opponent(rival,kit),rival,venue:cup[rival].venue,seed,policy:null,opponentPolicy:null}
}
const job = lesson()
const candidate = finish(study(job))
const run = (m:Match) => {
  while (!m.done) m.step()
  return m
}

test('5スロット装備の能力値・仮想駆動計測・データ駆動パーツの整合性を検証',()=>{
  const keys = new Set<string>()
  for (const body of bodyIds) {
    const base = stock(body)
    const ev = evaluateKit(base)
    assert.ok(ev.valid)
    assert.equal(ev.synergies.length, 0)
    assert.equal(ev.behavior.windComp, 0)
    keys.add(specKey(base))
    for (const slot of SLOT_IDS) {
      for (const part of defaultRegistry.partsBySlot[slot]) {
        const kit: Kit = { ...base, slots: { ...base.slots, [slot]: part.id } }
        const result = evaluateKit(kit)
        keys.add(specKey(kit))
        assert.ok(Object.values(result.spec).every(v => typeof v === 'string' || (v > 0 && Number.isFinite(v))))
        if (result.valid) {
          const measured = identify(result.spec)
          assert.equal(measured.measured.length, 181)
          assert.ok(measured.after.rmse < measured.before.rmse)
          assert.ok(Math.abs(measured.lag / result.spec.lag - 1.3) < 0.1)
          assert.ok(measured.gain > 0.86 && measured.gain < 0.94)
        }
      }
    }
  }
  assert.ok(keys.size > 60)
})

test('観測遅延は履歴を使う。風、観測誤差と筐体の倍率はシードで再現される',()=>{
  const s=spawn(spec(stock('hako')),zero),w=weather('pier',447)
  const rand=random(505)
  assert.deepEqual(w,weather('pier',447))
  w.noise=0
  for(let i=0;i<=6;i++) {
    s.x=i
    const o=observe(s,{x:12,z:0,y:0},w,i*3,rand)
    assert.equal(o.delay,PERIOD*Math.min(2,i))
    assert.equal(o.dx,12-Math.max(0,i-2))
  }
})

test('上空と地上を区別し、連続加速や過熱、予備電源時の出力を制限',()=>{
  const s=spawn(spec(stock('hako')),zero)
  assert.equal(captureDistance(s,zero),0)
  assert.ok(captureDistance(s,{...zero,y:2})>1)
  const w=weather('pier',5)
  assert.ok(burst(s))
  assert.ok(!canBoost(s))
  s.height=MAX_HEIGHT
  for (let i=0;i<180;i++) integrate(s,w,i)
  assert.ok(s.y>2.95 && s.y<=3 && s.used>0 && canBoost(s))
  s.heat=84; assert.ok(propulsion(s)<1 && !canBoost(s))
  s.heat=30; s.used=s.spec.capacity
  assert.ok(!canBoost(s));assert.equal(propulsion(s),0.62)
})

test('接触で運動量を保ち、高低差が十分ならすれ違える',()=>{
  const a=spawn(spec(stock('tagane')),{...zero,x:-0.5}), b=spawn(spec(stock('mugi')),{...zero,x:0.5})
  a.vx=4;b.vx=-3
  const total=a.vx*a.spec.mass+b.vx*b.spec.mass
  assert.ok(contact(a,b))
  assert.ok(Math.abs(total - a.vx*a.spec.mass - b.vx*b.spec.mass)<1e-8)
  a.y=2.25; b.x=a.x
  assert.ok(!contact(a,b))
  a.x=24; a.vx=6
  assert.ok(confine(a) && a.x<=10 && a.vx<0)
})

test('検証用の走行には試合の修正例も手動指令も混ざらない',()=>{
  const unit=spec(job.kit)
  const base=collect(unit,job.set)
  const obs=observe(spawn(unit,zero),{...zero,x:5},weather('hill',25),0,random(7))
  const altered={options:{...job.set.options,useLog:true,useHuman:true},corrections:[obs],manual:[{obs,steer:{x:0.29,z:-0.77}}]}
  const more=collect(unit,altered)
  assert.deepEqual(more.lesson.valid,base.lesson.valid)
  assert.equal(more.lesson.train.length,base.lesson.train.length+4)
  assert.equal(more.lesson.train.at(-1)?.answer,-0.77)
  assert.equal(more.lesson.train.at(-2)?.answer,0.29)
  const fixed=collect(unit,{...job.set,options:{...job.set.options,spread:false}})
  assert.equal(fixed.counts.pier,32)
  assert.notDeepEqual(fixed.lesson.train,base.lesson.train)
  for(const k of venueIds) assert.ok(base.counts[k]>0)
})

test('勾配更新・検証・試験は再現可能。ネットの左右反転と各軸の出力範囲を維持',()=>{
  const unit=spec(job.kit), {network,curve}=candidate
  const replay=finish(study(job))
  assert.deepEqual(replay,candidate)
  assert.equal(network.weights.length,sizeOf(network.width))
  assert.equal(curve.length,job.config.epochs+1)
  assert.ok(curve.at(-1)!.valid<curve[0].valid * 0.4)
  assert.ok(network.weights.every(Number.isFinite))
  const obs=observe(spawn(unit,zero),{...zero,x:6,z:2},weather('hill',25),0,random(7))
  const x=features(obs,'x')
  assert.equal(x.length,inputs.length)
  assert.equal(predict(network,x),-predict(network,x.map((v,i)=>i<5?-v:v)))
  const drive=command(network,obs)
  assert.ok(Math.hypot(drive.x,drive.z)<=1.0000001)
  assert.notDeepEqual(drive,command(null,obs))
})

test('試験は同じシードで各条件12走。到着時刻、軌跡と集計値の対応を保つ',()=>{
  const s=spec(job.kit)
  const a=trial(s,null,'storm',job.examSeed,0),b=trial(s,candidate.network,'storm',job.examSeed,0)
  assert.deepEqual(a.points[0],b.points[0])
  assert.deepEqual(a.goal,b.goal)
  assert.notDeepEqual(a.points,b.points)
  assert.equal(a.time,a.points.at(-1)!.t)
  assert.equal(b.energy,b.points.at(-1)!.energy)
  const other=examine(s,candidate.network,245)
  assert.equal(other.total.n,5*REPEATS)
  assert.equal(other.total.success,Object.values(other.by).reduce((a,v)=>a+v.success,0))
  assert.notDeepEqual(other,candidate.candidate)
  assert.ok(candidate.candidate.total.success >= 50)
  assert.ok(candidate.candidate.total.exits < candidate.base.total.exits)
})

test('比較元の変更は候補の重みを変えない。別の手本や駆動同定は結果を変える',()=>{
  const again=finish(study({...job,baseline:candidate.network}))
  assert.deepEqual(again.base,candidate.candidate)
  assert.deepEqual(again.network,candidate.network)
  for(const option of [{style:'eco' as const},{calibrated:true},{spread:false}]){
    const j=lesson()
    Object.assign(j.set.options,option)
    assert.notDeepEqual(finish(study(j)).network,candidate.network)
  }
})

test('全機体で全CPUと完走し、得点・時刻・電力量・競技場の境界を守る',()=>{
  for(const body of bodyIds)for(let i=0;i<cup.length;i++){
    const m=run(new Match(ticket(i,18838,body)))
    assert.ok(Math.max(...m.score)===FIRST_TO||m.tick===MATCH_SECONDS*HZ)
    assert.ok(m.tick<=MATCH_SECONDS*HZ)
    assert.equal(m.events.filter(e=>e.kind==='point').length,m.score[0]+m.score[1])
    assert.equal(m.frames.at(-1)!.tick,m.tick)
    assert.ok(m.frames.every(f=>f.units.every(u=>Number.isFinite(u.heat)&&Math.hypot(u.x,u.z)<9.39 && u.y>=0 && u.y<=MAX_HEIGHT && u.lock<=LOCK_TICKS)))
    const at=m.tick
    m.step()
    assert.equal(at,m.tick)
  }
})

test('自動操縦は比較元と同じ条件で動き、搭載したネットの指令を試合で使う',()=>{
  const base=ticket()
  const a=run(new Match(base)), b=run(new Match({...base,policy:candidate.network}))
  assert.deepEqual(a.events,run(new Match(base)).events)
  assert.notDeepEqual(a.frames[1].units[0],b.frames[1].units[0])
  assert.deepEqual(a.frames[1].units[1],b.frames[1].units[1])
  assert.equal(b.manual.length,0)
  assert.ok(b.corrections().length>0)
})

test('手動・ふたり・再生用スナップショットと試合後の記録を分離',()=>{
  const m=new Match({...ticket(),mode:'duo'})
  const p=freshProfile()
  m.controls[0].x=1;m.controls[1].z=-1
  for(let i=0;i<50;i++)m.step()
  recordMatch(p,m)
  assert.equal(p.games,0)
  assert.ok(m.manual.length>0 && m.manual[0].steer.x===1)
  assert.ok(m.units[1].vz<0)
  const first=m.frames[1].score.slice()
  recordMatch(p,run(m))
  assert.deepEqual(m.frames[1].score,first)
  assert.equal(p.stage,0)
  assert.equal(p.wins,0)
  assert.ok(recentLog(p)?.manual.length)
  assert.deepEqual(decode(JSON.stringify(p)),p)
  p.lineup.hako.slots.head='fusion'
  assert.equal(recentLog(p),undefined)
})

test('保存・復元、装備の一致、台帳からの復帰、壊れた入力の拒否',()=>{
  const p=freshProfile()
  const id=recordStudy(p,job,candidate).id
  p.deployed.hako=id
  for(let i=0;i<ARCHIVE_SIZE+3;i++) recordStudy(p,job,candidate)
  assert.equal(p.models.length,ARCHIVE_SIZE)
  assert.equal(active(p)?.id,id)
  current(p).paint='marine'
  assert.equal(active(p)?.id,id)
  current(p).slots.torso='fin'
  assert.equal(active(p),undefined)
  current(p).slots.torso='air'
  assert.equal(active(p)?.id,id)
  assert.deepEqual(decode(JSON.stringify(p)),p)
  assert.equal(decode('{'),null)
  assert.equal(decode(JSON.stringify({...p,body:'<img>'})),null)
  p.models[0].result.network.weights.pop()
  assert.equal(decode(JSON.stringify(p)),null)
})

test('灯標の占有は連続21ステップ。途中で譲ると最初から数える',()=>{
  const rig=spawn(spec(job.kit),zero)
  for(let n=1;n<LOCK_TICKS;n++) assert.equal(lock(rig,true),false)
  assert.equal(lock(rig,false),false)
  assert.equal(rig.lock,0)
  for(let n=1;n<LOCK_TICKS;n++) assert.equal(lock(rig,true),false)
  assert.equal(lock(rig,true),true)
})

test('各得点の前後と最終時刻を再生しても、点数の先取りや取りこぼしがない',()=>{
  const m=run(new Match(ticket(1)))
  let score=0
  for(const point of m.events.filter(v=>v.kind==='point')){
    const before=replayAt(m.frames,point.tick-.01),after=replayAt(m.frames,point.tick)
    assert.equal(before.score[0]+before.score[1],score++)
    assert.equal(after.score[0]+after.score[1],score)
    assert.notDeepEqual(before.goal,after.goal)
  }
  assert.ok(score>=FIRST_TO)
  assert.deepEqual(replayAt(m.frames,m.tick+1).score,m.score)
  assert.deepEqual(replayAt(m.frames,-1),m.frames[0])
})

test('機体・空中の灯標・接地点が追従カメラの範囲内に入り、縦横の切替にも追随',()=>{
  const camera=framing()
  const m=run(new Match(ticket(3)))
  for(const [w,h] of [[320,274],[390,550],[700,330],[1100,700]]) for(const f of m.frames) {
    const {scale,centerX,centerY}=camera(f,w,h,true)
    for(const p of [...f.units,f.goal]){
      assert.ok(Math.abs(p.x-centerX)*scale<w/2)
      assert.ok(Math.abs(depth*p.z-height*p.y-centerY)*scale<h/2)
      assert.ok(Math.abs(depth*p.z-centerY)*scale<h/2)
    }
  }
})

test('全6戦を勝ち抜き、再挑戦とふたり対戦では大会の記録を巻き戻さない',()=>{
  const p=freshProfile()
  const kit: Kit = { ...stock('hako'), slots: { ...stock('hako').slots, legs: 'sprint', head: 'event', torso: 'fin' } }
  const trained=finish(study({...job,kit}))
  for(let i=0;i<cup.length;i++){
    let attempts=0
    while(p.stage===i&&attempts<20) {
      const t=ticket(i,2007+17*attempts++)
      recordMatch(p,run(new Match({...t,kit,opponent:opponent(i,kit),policy:trained.network})))
    }
    assert.equal(p.stage,i+1)
    assert.ok(p.best[i]>0)
  }
  recordMatch(p,run(new Match(ticket(0))))
  const best=[...p.best]
  recordMatch(p,run(new Match({...ticket(4),mode:'duo'})))
  assert.equal(p.stage,cup.length)
  assert.deepEqual(p.best,best)
  assert.equal(decode(JSON.stringify(p))?.stage,cup.length)
})

test('修正指令は手本より優先して学習専用に入り、元の試合例は変わらない',()=>{
  const p=freshProfile()
  recordMatch(p,run(new Match(ticket(3))))
  const source=recentLog(p)!.corrections[0]
  const corrected={ ...source,target:{x:0.75,z:-0.06} }
  const set={ ...job.set,corrections:[corrected],options:{ ...job.set.options,useLog:true } }
  const fixed=collect(spec(job.kit),set)
  assert.equal(fixed.lesson.train.at(-2)?.answer,0.75)
  assert.equal(fixed.lesson.train.at(-1)?.answer,-0.06)
  assert.deepEqual(fixed.lesson.valid,collect(spec(job.kit),job.set).lesson.valid)
  assert.equal(source.target,undefined)
  const record=recordStudy(p,{...job,set},finish(study({...job,set})))
  assert.deepEqual(decode(JSON.stringify(p))?.models[0],record)
})

test('追加練習は報酬が下がる変異を棄却する。試験シードを変えても同じ重みを得る',()=>{
  const tuned=lesson()
  tuned.config.search='power'
  const result=finish(study(tuned)), history=result.refinement!
  assert.equal(history.length,generations+1)
  for(let i=1;i<history.length;i++) assert.ok(history[i].reward>=history[i-1].reward)
  assert.ok(history.at(-1)!.energy<history[0].energy)
  assert.notDeepEqual(result.network,candidate.network)
  const other=finish(study({...tuned,examSeed:826193}))
  assert.deepEqual(other.network,result.network)
  assert.notDeepEqual(other.candidate,result.candidate)
  const p=freshProfile()
  recordStudy(p,tuned,result)
  assert.deepEqual(decode(JSON.stringify(p)),p)
})

test('限界試験では欠測中に直前の指令を保持し、通常試験から配置を分ける',()=>{
  const cfg={wind:0,grip:1,delay:0,loss:0}
  const drive=(loss:number)=>challenge(spec(job.kit),candidate.network,{...cfg,loss},job.examSeed,0,true)
  const a=drive(0),b=drive(1)
  assert.deepEqual(a.points[0],b.points[0])
  assert.ok(b.points.every(pt=>pt.ax===0&&pt.az===0))
  assert.ok(a.points.some(pt=>pt.ax!==0))
  assert.notDeepEqual(a.goal,trial(spec(job.kit),candidate.network,'pier',job.examSeed,0).goal)
  assert.deepEqual(b,drive(1))
})

test('コスト上限・相性・機体適合・前提タグ・併用禁止・重量のバリデーションを検証', () => {
  const overCost: Kit = {
    body: 'tsubame',
    paint: 'marine',
    slots: { head: 'fusion', torso: 'fin', arms: 'capacitor-rail', legs: 'sprint', core: 'overdrive-core' },
  }
  const resCost = validateBuild(overCost)
  assert.equal(resCost.valid, false)
  assert.ok(resCost.errors.some(e => e.code === 'cost_exceeded'))

  const badBody: Kit = { ...stock('tsubame'), slots: { ...stock('tsubame').slots, arms: 'dock-bumper' } }
  const resBody = validateBuild(badBody)
  assert.equal(resBody.valid, false)
  assert.ok(resBody.errors.some(e => e.code === 'body_incompatible'))

  const conflict: Kit = {
    ...stock('hako'),
    slots: { ...stock('hako').slots, torso: 'foil', core: 'overdrive-core' },
  }
  const resConflict = validateBuild(conflict)
  assert.equal(resConflict.valid, false)
  assert.ok(resConflict.errors.some(e => e.code === 'part_conflict'))
  assert.ok(resConflict.errors.some(e => e.code === 'missing_required_tag'))

  const aeroKit: Kit = {
    body: 'tsubame',
    paint: 'marine',
    slots: { head: 'vane-array', torso: 'shroud-cell', arms: 'gyro-fin', legs: 'coast', core: 'wind-core' },
  }
  const resAero = validateBuild(aeroKit)
  assert.equal(resAero.valid, true)
  assert.ok(resAero.synergies.some(s => s.id === 'aero-trim'))
  assert.equal(resAero.behavior.windComp, 1)
  assert.ok(resAero.spec.area < spec(stock('tsubame')).area)

  const precisionKit: Kit = {
    body: 'hako',
    paint: 'vermilion',
    slots: { head: 'fusion', torso: 'air', arms: 'brake-anchor', legs: 'coast', core: 'wind-core' },
  }
  const resPrecision = validateBuild(precisionKit)
  assert.equal(resPrecision.valid, true)
  assert.ok(resPrecision.synergies.some(s => s.id === 'wet-precision'))

  const heavyPack = validateModulePackInput({
    format: 'brainrobots-modules',
    schemaVersion: 1,
    parts: [
      { id: 'ballast-torso', slot: 'torso', name: '超重錘', note: '重量試験', cost: 1, mass: 40, tags: [], stats: {} },
      { id: 'ballast-legs', slot: 'legs', name: '重脚', note: '重量試験', cost: 1, mass: 40, tags: [], stats: {} },
    ],
  })
  assert.equal(heavyPack.ok, true)
  if (heavyPack.ok) {
    const heavyReg = createRegistry({ parts: heavyPack.value.parts, synergies: [] })
    const overMass: Kit = { ...stock('tsubame'), slots: { ...stock('tsubame').slots, torso: 'ballast-torso', legs: 'ballast-legs' } }
    const resMass = validateBuild(overMass, heavyReg)
    assert.equal(resMass.valid, false)
    assert.ok(resMass.errors.some(e => e.code === 'mass_out_of_range'))
  }
})

test('行動ルール補正（風補償コア）と二次物理パラメータが制御と試合に反映される', () => {
  const baseSpec = spec(stock('hako'))
  const obs = { dx: 0.4, dz: 0, vx: 0, vz: 0, ax: 0, az: 0, wx: 5, wz: 0, delay: 0.1, accel: 10, speed: 6.6, lag: 0.1 }
  const windKit: Kit = { ...stock('hako'), slots: { ...stock('hako').slots, head: 'vane-array', core: 'wind-core' } }
  const windEval = evaluateKit(windKit)
  assert.ok(windEval.valid)
  const stockCmd = command(null, obs)
  const windCmd = command(null, obs, windEval.behavior)
  assert.ok(windCmd.x < stockCmd.x)

  const anchorKit: Kit = { ...stock('hako'), slots: { ...stock('hako').slots, arms: 'brake-anchor' } }
  const anchorSpec = spec(anchorKit)
  assert.ok(anchorSpec.brakeRate > baseSpec.brakeRate)
  assert.ok(anchorSpec.stability > baseSpec.stability)
})

test('JSONモジュール定義の検証・エラー検出・コード変更なし追加・ビルド共有・旧セーブ移行', () => {
  const invalidJson = validateModulePackInput('{bad')
  assert.equal(invalidJson.ok, false)
  if (!invalidJson.ok) assert.equal(invalidJson.errors[0].code, 'invalid_json')

  const invalidFields = validateModulePackInput({
    format: 'brainrobots-modules',
    schemaVersion: 1,
    parts: [
      { id: 'BAD ID', slot: 'head', name: '', note: 'x', cost: 99, mass: 100, stats: { driveMul: 9 } },
    ],
  })
  assert.equal(invalidFields.ok, false)
  if (!invalidFields.ok) assert.ok(invalidFields.errors.length >= 4)

  const builtinDup = validateModulePackInput({
    format: 'brainrobots-modules',
    schemaVersion: 1,
    parts: [
      { id: 'stereo', slot: 'head', name: '重複テスト', note: '重複', cost: 1, mass: 0, tags: [], stats: {} },
    ],
  })
  assert.equal(builtinDup.ok, false)
  if (!builtinDup.ok) assert.equal(builtinDup.errors[0].code, 'duplicate_builtin_id')

  const customPack = validateModulePackInput({
    format: 'brainrobots-modules',
    schemaVersion: 1,
    packName: '試験パック',
    parts: [
      {
        id: 'custom-pulse-core',
        slot: 'core',
        name: '試験パルスコア',
        note: '自作モジュール試験用コア',
        cost: 4,
        mass: 1,
        tags: ['aero', 'eco'],
        stats: { lagMul: 0.9, powerMul: 0.92 },
        behavior: { factoryGain: 1.1, windComp: 0.4 },
      },
    ],
  })
  assert.equal(customPack.ok, true)
  if (!customPack.ok) return

  const customModules = { parts: customPack.value.parts, synergies: customPack.value.synergies }
  const customReg = createRegistry(customModules)
  const customKit: Kit = { ...stock('hako'), slots: { ...stock('hako').slots, core: 'custom-pulse-core' } }
  const customEval = evaluateKit(customKit, customReg)
  assert.equal(customEval.valid, true)
  assert.ok(customEval.spec.lag < spec(stock('hako')).lag)

  // Worker 経由と同じ customModules 付き StudyJob・Match が動作すること
  const customStudy = finish(study({ ...lesson('hako'), kit: customKit, customModules }))
  assert.ok(customStudy.candidate.total.success >= 45)
  const customMatch = run(new Match({
    ...ticket(0, 4242, 'hako'),
    kit: customKit,
    customModules,
  }))
  assert.ok(customMatch.done)

  // ビルド共有エクスポート/インポート（自作モジュール自動同梱）
  const share = exportBuildShare('カスタム試験機', customKit, customReg, '凪浦テスト')
  assert.equal(share.embeddedModules?.parts.length, 1)
  const imported = importBuildShare(JSON.stringify(share), defaultRegistry)
  assert.equal(imported.ok, true)
  if (imported.ok) {
    assert.deepEqual(imported.value.kit, customKit)
    assert.equal(imported.value.newCustomModules.parts.length, 1)
  }

  // 不正なビルド共有の拒否
  const badShare = importBuildShare(JSON.stringify({ ...share, kit: { ...customKit, slots: { ...customKit.slots, arms: 'dock-bumper' }, body: 'tsubame' } }), defaultRegistry)
  assert.equal(badShare.ok, false)

  // 旧3スロット形式 (motor/sensor/pack) のセーブデータ自動移行と不正データ拒否
  const legacyProfile = {
    ...freshProfile(),
    lineup: {
      hako: { body: 'hako', paint: 'vermilion', motor: 'sprint', sensor: 'event', pack: 'fin' },
      mugi: { body: 'mugi', paint: 'honey', motor: 'coast', sensor: 'stereo', pack: 'air' },
      tagane: { body: 'tagane', paint: 'sage', motor: 'torque', sensor: 'fusion', pack: 'air' },
      tsubame: { body: 'tsubame', paint: 'marine', motor: 'coast', sensor: 'stereo', pack: 'foil' },
    },
  }
  const migrated = decode(JSON.stringify(legacyProfile))
  assert.ok(migrated !== null)
  assert.equal(migrated?.lineup.hako.slots.legs, 'sprint')
  assert.equal(migrated?.lineup.hako.slots.head, 'event')
  assert.equal(migrated?.lineup.hako.slots.torso, 'fin')
  assert.equal(migrated?.lineup.hako.slots.arms, 'standard-arm')
  assert.equal(migrated?.lineup.hako.slots.core, 'standard-core')

  const corrupted = { ...freshProfile() }
  corrupted.lineup.hako.slots.head = 'unknown-part'
  assert.equal(decode(JSON.stringify(corrupted)), null)
})
