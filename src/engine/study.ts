import {
  createRegistry, DEFAULT_BEHAVIOR, evaluateKit, venueIds,
  type BehaviorProfile, type CustomModules, type Kit, type Spec, type Venue,
} from './catalog'
import {
  captureDistance, confine, DT, HZ, integrate, lock, observe, spawn, STRIDE, weather,
  type Observation, type Rig, type Weather,
} from './dynamics'
import { clamp, mean, random, round, type Position, type Planar } from './math'
import { command, label, teacher, train, type Curve, type Goal, type Lesson, type Network, type Policy, type TrainOptions } from './policy'

export interface TracePoint extends Position {
  t: number; speed: number; error: number; energy: number; heat: number; ax: number; az: number
}

export interface Trace {
  points: TracePoint[]
  goal: Position
  success: boolean
  time: number
  energy: number
  closest: number
  exits: number
  peak: number
  arrivalSpeed: number
}

export interface DataOptions {
  venue: Venue
  runs: number
  spread: boolean
  style: 'swift' | 'eco'
  calibrated: boolean
  useLog: boolean
  useHuman: boolean
  seed: number
}

export interface Correction extends Observation {
  tick?: number
  cause?: 'exit' | 'contact' | 'away' | 'cruise'
  steer?: Planar
  target?: Planar
}
export interface Demonstration {
  obs: Observation
  steer: Planar
  tick?: number
}
export interface RecordSet {
  options: DataOptions
  // Interventions are re-labelled from actual observations encountered in play.
  corrections: Correction[]
  manual: Demonstration[]
}

export interface StudyJob {
  kit: Kit
  set: RecordSet
  config: TrainOptions
  baseline: Policy
  examSeed: number
  customModules?: CustomModules
}

export const defaultData = (): DataOptions => ({
  venue: 'pier', runs: 32, spread: true, style: 'swift', calibrated: false, useLog: false, useHuman: false, seed: 205607,
})
export const defaultTraining = (): TrainOptions => ({ width: 16, epochs: 20, rate: 0.012 })

export const checks = {
  pier: { name: '標準桟橋', detail: '設計値と異なる駆動特性で走る。' },
  hill: { name: '横風', detail: '風車の丘。突風と上昇時の流れを加える。' },
  yard: { name: '濡れた床', detail: '造船所。制動が利きにくく、観測も乱れる。' },
  delay: { name: '通信遅延', detail: '桟橋で観測をさらに150 ms遅らせる。' },
  storm: { name: '複合限界', detail: '未学習の強風12 m/s、摩擦係数相当0.54、遅延100 ms増。' },
} as const
export type Check = keyof typeof checks
export const checkIds = Object.keys(checks) as Check[]
export const REPEATS = 12
export const LIMIT = 4

// A square-wave bench test of the virtual field motor. Fit a[k+1] = p*a[k] + q*u[k].
// Last third is held out for a free-running response check.
export function identify(machine: Spec) {
  const w = weather('pier', 7409), r = random(131)
  w.wind = 0
  const rig = spawn(machine, { x: 0, z: 0, y: 0 })
  const measured = [0], commands: number[] = []
  let aa = 0, au = 0, uu = 0, ay = 0, uy = 0
  for (let i = 0; i < 180; i++) {
    const u = [0.68, -0.58, 0, 0.92, -0.42, 0.28, -0.78, 0.58, 0][Math.floor(i / 20)]
    commands.push(u)
    rig.steer = { x: u, z: 0 }
    integrate(rig, w, i)
    const a = measured[i], y = rig.ax + (r() - 0.5) * 0.22
    measured.push(y)
    if (i >= 120) continue
    aa += a * a; au += a * u; uu += u * u; ay += a * y; uy += u * y
  }
  const det = aa * uu - au * au
  const p = clamp((uu * ay - au * uy) / det, 0.01, 0.999)
  const q = (aa * uy - au * ay) / det
  const gain = q / ((1 - p) * machine.accel), lag = -DT / Math.log(p)
  function replay(g: number, tau: number) {
    const pred = [0], a = Math.exp(-DT / tau)
    for (const u of commands) pred.push(a * pred.at(-1)! + (1 - a) * u * machine.accel * g)
    const rmse = Math.sqrt(mean(pred.slice(121).map((y, i) => (measured[i + 121] - y) ** 2)))
    return { pred, rmse }
  }
  return { measured, gain, lag, before: replay(1, machine.lag), after: replay(gain, lag) }
}

function layout(seed: number) {
  const r = random(seed), angle = r() * Math.PI * 2, target = angle + Math.PI + (r() - 0.5) * 1.4
  const start = 3 + r() * 3.5, end = 2.8 + r() * 3.8
  return {
    from: { x: start * Math.cos(angle), z: start * Math.sin(angle), y: 0 },
    goal: { x: end * Math.cos(target), z: end * Math.sin(target), y: r() < 0.35 ? 1.85 : 0 },
    vx: (r() - 0.5) * 6, vz: (r() - 0.5) * 6,
  }
}

interface Episode {
  machine: Spec
  behavior?: BehaviorProfile
  w: Weather
  seed: number
  net: Policy
  teaching?: DataOptions['style']
  onSample?: (o: Observation, rig: Rig) => void
  trace?: boolean
  loss?: number
}

function simulate({ machine, behavior = DEFAULT_BEHAVIOR, w, seed, net, teaching, onSample, trace, loss=0 }: Episode): Trace {
  // Do not reuse the weather generator's first draw for the starting direction.
  const start = layout(seed ^ 0x18c73f), s = spawn(machine, start.from, 0, behavior), goal = start.goal
  s.vx = start.vx; s.vz = start.vz
  const r = random(seed ^ 0xb5ab)
  const delivery = random(seed ^ 0x42d86)
  const points: TracePoint[] = []
  let exits = 0, inside = false, closest = Infinity, success = false, time = 0, peak = 0
  const sample = () => {
    points.push({ x: s.x, y: s.y, z: s.z, t: time, speed: Math.hypot(s.vx, s.vz),
      error: Math.hypot(goal.x - s.x, goal.z - s.z, goal.y - s.y), energy: s.used, heat: s.heat,
      ax: s.steer.x, az: s.steer.z })
  }
  if (trace) sample()
  for (let i = 0; i < LIMIT * HZ; i++) {
    if (i % STRIDE === 0) {
      const o = observe(s, goal, w, i, r)
      // On an absent packet, keep the last planar command. The sensor still captures on schedule.
      if (!loss || delivery()>=loss) s.steer = teaching ? teacher(o, teaching) : command(net, o, behavior)
      s.height = goal.y
      onSample?.(o, s)
    }
    integrate(s, w, i)
    confine(s)
    time = (i + 1) * DT
    const d = captureDistance(s, goal)
    if (inside && d > 1) exits++
    inside = d <= 1
    closest = Math.min(closest, Math.hypot(goal.x - s.x, goal.z - s.z, goal.y - s.y))
    peak = Math.max(peak, Math.hypot(s.vx, s.vz))
    success = lock(s, inside)
    if (trace && ((i + 1) % STRIDE === 0 || success)) sample()
    if (success) break
  }
  return { points, goal, success, time, energy: s.used, closest, exits, peak, arrivalSpeed:Math.hypot(s.vx,s.vz) }
}

function trainingWeather(o: DataOptions, seed: number, fit?: { gain: number; response: number }) {
  const r = random(seed ^ 0x8923)
  const venue = o.spread ? venueIds[Math.floor(r() * 3)] : o.venue
  const w = weather(venue, seed, false)
  if (fit) {
    w.gain = fit.gain
    w.response = fit.response
  }
  if (o.spread) {
    w.grip = clamp(w.grip + (r() - 0.5) * 0.24, 0.62, 1.08)
    w.gain *= 0.85 + 0.28 * r()
    w.response *= 0.82 + 0.45 * r()
    w.wind *= 0.7 + 0.46 * r()
    w.delay += Math.floor(r() * 2)
    w.noise *= 0.76 + r() * 0.75
  }
  return w
}

export function collect(machine: Spec, set: RecordSet) {
  const o = set.options, fit = o.calibrated ? identify(machine) : undefined
  const lesson: Lesson = { train: [], valid: [] }
  const demos: Trace[] = []
  const counts = { pier: 0, yard: 0, hill: 0 }
  for (let i = 0; i < o.runs; i++) {
    const seed = (o.seed + 1597 * i) & 0x1fffffff
    const w = trainingWeather(o, seed, fit ? { gain: fit.gain, response: fit.lag / machine.lag } : undefined)
    counts[w.venue]++
    const rows = i % 4 === 3 ? lesson.valid : lesson.train
    const demo = simulate({ machine, w, seed, net: null, teaching: o.style, trace: true,
      onSample: (obs, rig) => label(obs, rig.steer, rows) })
    demos.push(demo)
  }
  if (o.useLog) for (const obs of set.corrections) label(obs, obs.target ?? teacher(obs, o.style), lesson.train)
  if (o.useHuman) for (const sample of set.manual) label(sample.obs, sample.steer, lesson.train)
  return { lesson, demos, counts }
}

export function trial(
  machine: Spec,
  net: Policy,
  condition: Check,
  examSeed: number,
  run: number,
  trace = true,
  behavior: BehaviorProfile = DEFAULT_BEHAVIOR,
) {
  // Bit 30 separates exam layouts from all teaching layouts, even on retest.
  const seed = ((examSeed + 3571 * run) & 0x3fffffff) | 0x40000000
  const w = weather(condition === 'delay' ? 'pier' : condition === 'storm' ? 'yard' : condition, seed)
  if (condition === 'delay') w.delay += 3
  if (condition === 'storm') { w.grip = 0.54; w.wind = 12; w.delay += 1; w.noise = 2.3 }
  return simulate({ machine, behavior, w, seed, net, trace })
}

export const grips=[1,0.88,0.76,0.64,0.52] as const
export const delays=[0,1,2,3,4,5,6] as const
export interface Challenge {
  wind: number
  loss: number
  grip: number
  delay: number
}
export function challenge(
  machine:Spec,
  net:Policy,
  condition:Challenge,
  examSeed:number,
  run:number,
  trace=false,
  behavior: BehaviorProfile = DEFAULT_BEHAVIOR,
) {
  const seed=((examSeed+3571*run)&0x3fffffff) | 0x80000000
  const w=weather('pier',seed)
  w.wind=condition.wind
  w.grip=condition.grip
  w.delay=condition.delay
  return simulate({machine,behavior,w,seed,net,trace,loss:condition.loss})
}

export function summarize(runs: Trace[]) {
  const times = runs.map(t => t.time), average = mean(times)
  return {
    success: runs.filter(t => t.success).length, n: runs.length,
    time: average, sd: Math.sqrt(mean(times.map(t => (t - average) ** 2))),
    energy: mean(runs.map(t => t.energy)), exits: runs.reduce((sum, t) => sum + t.exits, 0),
    worst: times.indexOf(Math.max(...times)),
  }
}
export type Score = ReturnType<typeof summarize>

export function examine(machine: Spec, net: Policy, examSeed: number, behavior: BehaviorProfile = DEFAULT_BEHAVIOR) {
  const all: Trace[] = [], by = {} as Record<Check, Score>
  for (const id of checkIds) {
    const runs = Array.from({ length: REPEATS }, (_, i) => trial(machine, net, id, examSeed, i, false, behavior))
    by[id] = summarize(runs)
    all.push(...runs)
  }
  return { by, total: summarize(all) }
}

export type Exam = ReturnType<typeof examine>
export const generations = 12
export const lanes = 12
export const pairs = 5
export interface Practice {
  cycle: number; reward: number; time: number; energy: number; success: number; speed: number
}

export const objectives = {
  time: { title:'先着', cost:'所要時間（秒）', penalty:(t:Trace)=>t.time },
  power: { title:'省電力', cost:'消費電力量（Wh）× 3 ＋ 時間（秒）× 0.2', penalty:(t:Trace)=>3*t.energy+0.2*t.time },
  steady: { title:'静止', cost:'獲得時の速さ（m/s）＋ 時間（秒）× 0.35', penalty:(t:Trace)=>t.arrivalSpeed+0.35*t.time },
}

// Elitist (1 + lambda) evolution strategy with mirrored Gaussian mutations.
// These twelve tracks are part of TRAINING. They never enter the independent exam.
export function* practice(
  machine:Spec,
  o:DataOptions,
  parent:Network,
  goal:Goal,
  behavior: BehaviorProfile = DEFAULT_BEHAVIOR,
): Generator<Practice,Network> {
  const r=random(o.seed ^ 0x3f46), model=o.calibrated ? identify(machine) : undefined
  const fit=model?{gain:model.gain,response:model.lag/machine.lag}:undefined
  const tracks=Array.from({length:lanes},(_,i)=>{
    const seed=((o.seed+i*2711) & 0x1fffffff) | 0x20000000
    return { seed, w:trainingWeather(o,seed,fit) }
  })
  function score(net:Network) {
    const runs=tracks.map(({seed,w})=>simulate({seed,w,machine,behavior,net}))
    const {success,time,energy}=summarize(runs)
    const speed=mean(runs.map(t=>t.arrivalSpeed))
    const reward=mean(runs.map(t=>(t.success?8:0)-objectives[goal].penalty(t)-t.exits*0.6))
    return {reward,time,energy,success,speed}
  }
  let net=parent, best=score(parent)
  yield {cycle:0,...best}
  for (let cycle=1;cycle<=generations;cycle++) {
    const scale=(0.045-0.027*cycle/generations)*Math.sqrt(16/net.width)
    const origin=net
    for (let n=0;n<pairs;n++) {
      const noise=origin.weights.map(()=>scale*Math.sqrt(-2*Math.log(1-r()))*Math.cos(2*Math.PI*r()))
      for (const side of [-1,1]) {
        const candidate={width:origin.width,weights:origin.weights.map((v,i)=>v+noise[i]*side)}
        const outcome=score(candidate)
        if (outcome.reward>best.reward) { best=outcome;net=candidate }
      }
    }
    yield {cycle,...best}
  }
  return net
}

export interface StudyResult {
  network: Network
  curve: Curve[]
  base: Exam
  candidate: Exam
  sampleCount: number
  validCount: number
  refinement?: Practice[]
}

export function* study(job: StudyJob): Generator<Curve | Practice, StudyResult> {
  const reg = createRegistry(job.customModules)
  const { spec: machine, behavior } = evaluateKit(job.kit, reg)
  const { lesson } = collect(machine, job.set)
  const it = train(lesson, job.config, job.set.options.seed ^ 0x45332)
  const curve: Curve[] = []
  let next = it.next()
  while (!next.done) {
    const entry = next.value
    curve.push(entry)
    yield entry
    next = it.next()
  }
  let network = next.value
  const refinement:Practice[]=[]
  if (job.config.search) {
    const search=practice(machine,job.set.options,network,job.config.search,behavior)
    let generation=search.next()
    while (!generation.done) {
      refinement.push(generation.value)
      yield generation.value
      generation=search.next()
    }
    network=generation.value
  }
  network.weights = network.weights.map(value => round(value, 9))
  return {
    ...(refinement.length?{refinement}:{}),
    network, curve, base: examine(machine, job.baseline, job.examSeed, behavior),
    candidate: examine(machine, network, job.examSeed, behavior),
    sampleCount: lesson.train.length / 2, validCount: lesson.valid.length / 2,
  }
}
