import { cloneKit, createRegistry, cup, evaluateKit, stock, type CustomModules, type Kit, type Venue } from './catalog'
import {
  burst, captureDistance, confine, contact, DT, HZ, integrate, lock, MAX_HEIGHT, observe,
  spawn, STRIDE, weather, type Observation, type Rig,
} from './dynamics'
import { clamp, lerp, limit, random, type Planar, type Position } from './math'
import { command, factory, teacher, type Policy } from './policy'

export const FIRST_TO = 7
export const MATCH_SECONDS = 55
export const DARK_TICKS = 42
export const PLAY_TICKS = 6 * HZ
export const FRAME_INTERVAL = 5
export type Mode = 'cup' | 'free' | 'duo'
export interface Ticket {
  kit: Kit
  opponent: Kit
  rival: number
  venue: Venue
  mode: Mode
  seed: number
  policy: Policy
  opponentPolicy: Policy
  customModules?: CustomModules
}
export type Side = 0 | 1
export type Action = 'boost' | 'bump' | 'point' | 'rival' | 'jump' | 'ready'
export interface Controls extends Planar {
  lift: number
  boost: boolean
  hop: boolean
  brake: boolean
  waypoint: Planar | null
  manual: boolean
}
export const neutral = (): Controls => ({ x: 0, z: 0, lift: 0, boost: false, hop: false, brake: false, waypoint: null, manual: false })
export function opponent(index: number, kit: Kit) {
  const rival = cup[index]
  const loadout = stock(rival.body)
  loadout.paint = rival.paint !== kit.paint ? rival.paint : kit.paint === 'marine' ? 'vermilion' : 'marine'
  if (index === 3) {
    loadout.slots.head = 'fusion'
    loadout.slots.arms = 'brake-anchor'
  }
  if (index === 4) {
    loadout.slots.head = 'event'
    loadout.slots.torso = 'shroud-cell'
    loadout.slots.arms = 'gyro-fin'
    loadout.slots.core = 'wind-core'
  }
  if (index === 5) {
    loadout.slots.head = 'event'
    loadout.slots.arms = 'capacitor-rail'
    loadout.slots.core = 'overdrive-core'
  }
  return cloneKit(loadout)
}

export interface ReplayRig extends Position {
  heading: number; speed: number; heat: number; energy: number; boost: number; lock: number; touch: number; brake: boolean
}
export interface Frame {
  tick: number
  units: [ReplayRig, ReplayRig]
  goal: Position
  next: Position
  score: [number, number]
  dark: number
  captured?: { side:Side; goal:Position }
}
export interface Event {
  tick: number
  kind: 'point' | 'miss' | 'contact' | 'boost' | 'exit'
  side: Side | null
  place: Position
}
export interface Feedback {
  tick: number
  obs: Observation
  error: number
  cause: 'exit' | 'contact' | 'away' | 'cruise'
  steer: Planar
}

// Interpolate positions for the film, but never show a score or target change early.
export function replayAt(frames: Frame[], tick: number): Frame {
  let lo = 0, hi = frames.length
  while (hi - lo > 1) {
    const mid = (lo + hi) >>> 1
    if (frames[mid].tick <= tick) lo = mid
    else hi = mid
  }
  const before = frames[lo], after = frames[hi]
  if (!after || tick <= before.tick) return before
  const t = (tick - before.tick) / (after.tick - before.tick)
  const pose = (index: Side) => {
    const a = before.units[index], b = after.units[index]
    return { ...a, x:lerp(a.x,b.x,t), y:lerp(a.y,b.y,t), z:lerp(a.z,b.z,t),
      speed:lerp(a.speed,b.speed,t), heading:lerp(a.heading,b.heading,t) }
  }
  return { ...before, tick, units:[pose(0),pose(1)] }
}

function snapshot(s: Rig, c:Controls): ReplayRig {
  return {
    x: s.x, z: s.z, y: s.y, heading: s.heading, speed: Math.hypot(s.vx, s.vz), heat: s.heat, energy: s.used,
    boost: s.boost, lock: s.lock, touch: s.touch, brake:c.brake && s.charge>0.01,
  }
}

function nextLamp(r: () => number, prev: Position, round: number): Position {
  const height = round % 3 === 2 ? 2.15 : 0
  if (round === 0) return { x: 0, z: -4.9, y: 0 }
  for (let i = 0; i < 32; i++) {
    const direction = r() * 2 * Math.PI, length = 3 + r() * 4.6
    const x = Math.sin(direction) * length, z = Math.cos(direction) * length
    if (Math.hypot(prev.x - x, prev.z - z) > 6.8) return { x, z, y: height }
  }
  return { x: prev.x < 0 ? 6 : -6, y: height, z: prev.z < 0 ? 4 : -4 }
}

export class Match {
  readonly ticket: Ticket
  readonly units: [Rig, Rig]
  readonly field
  readonly events: Event[] = []
  readonly frames: Frame[] = []
  readonly feedback: Feedback[] = []
  readonly manual: { tick:number; obs: Observation; steer: Planar }[] = []
  readonly score: [number, number] = [0, 0]
  readonly controls: [Controls, Controls] = [neutral(), neutral()]
  readonly sounds: Action[] = []
  private readonly lamps
  private readonly senses
  private readonly tactics
  private readonly hops = [0, 0]
  private readonly altitude = [0, 0]
  private readonly aimTime = [0, 0]
  private readonly wasInside = [false, false]
  private round = 0
  private cpuBoost = false
  private reaction = 0
  private lastObs?: Observation
  private captured?: Frame['captured']
  goal: Position
  next: Position
  dark = 0
  light = 0
  tick = 0
  done = false

  constructor(ticket: Ticket) {
    this.ticket = ticket
    this.lamps = random(ticket.seed)
    this.senses = [random(ticket.seed + 71), random(ticket.seed + 138)]
    this.tactics = random(ticket.seed + 1257)
    this.field = weather(ticket.venue, ticket.seed)
    const reg = createRegistry(ticket.customModules)
    const home = evaluateKit(ticket.kit, reg)
    const away = evaluateKit(ticket.opponent, reg)
    this.units = [
      spawn(home.spec, { x: -5.3, z: 1.85, y: 0 }, 2.48, home.behavior),
      spawn(away.spec, { x: 5.3, z: 1.85, y: 0 }, -2.48, away.behavior),
    ]
    this.goal = nextLamp(this.lamps, { x: 0, z: 0, y: 0 }, 0)
    this.next = nextLamp(this.lamps, this.goal, 1)
    this.plan()
    this.frames.push(this.frame())
  }

  private plan() {
    const rival = cup[this.ticket.rival]
    this.cpuBoost = this.tactics() < rival.burst
    this.reaction = Math.round((1 - rival.pace) * 55 + 2 + this.tactics() * 5)
  }

  private event(kind: Event['kind'], side: Side | null, at: Position) {
    this.events.push({ tick: this.tick, kind, side, place: { x: at.x, y: at.y, z: at.z } })
  }

  frame(): Frame {
    return { tick: this.tick, units: [snapshot(this.units[0],this.controls[0]), snapshot(this.units[1],this.controls[1])],
      goal: this.goal, next: this.next, score: [...this.score], dark: this.dark, captured:this.dark?this.captured:undefined }
  }

  private cpu(obs: Observation, s: Rig) {
    const { pace } = cup[this.ticket.rival]
    if (this.waiting) return limit(-s.vx * 0.12, -s.vz * 0.12)
    const base = factory(obs), expert = teacher(obs), mix = clamp((pace - 0.61) * 2.36, 0, 1)
    return limit(lerp(base.x, expert.x, mix), lerp(base.z, expert.z, mix), pace)
  }

  private get waiting() {
    return (this.round ? DARK_TICKS - this.dark : 0) + this.light < this.reaction
  }

  private decide(side: Side) {
    const s = this.units[side], c = this.controls[side]
    const autoCpu = side === 1 && this.ticket.mode !== 'duo'
    const human = Math.hypot(c.x, c.z) > 0.08
    if (human || c.manual) c.waypoint = null
    const target = c.waypoint ? { ...c.waypoint, y: this.goal.y } : this.goal
    const obs = observe(s, target, this.field, this.tick, this.senses[side])
    const onCourse = side === 0 && !c.waypoint && !this.dark
    if (side === 0) this.lastObs = onCourse ? obs : undefined
    if (human || c.manual) {
      s.steer = limit(c.x, c.z)
      if (!side && human && !this.dark && !s.boost && !c.brake && !c.boost) {
        this.manual.push({ tick:this.tick, obs, steer: s.steer })
      }
    } else if (autoCpu) {
      s.steer = this.cpu(obs, s)
    } else {
      s.steer = command(side === 0 ? this.ticket.policy : this.ticket.opponentPolicy, obs, s.behavior)
    }
    if (c.waypoint) {
      this.aimTime[side] += STRIDE
      if (Math.hypot(obs.dx, obs.dz) < 0.6 || this.aimTime[side] >= HZ * 2) c.waypoint = null
    } else this.aimTime[side] = 0
    if (onCourse && this.tick % 12 === 0) {
      // Prioritize places where the driven path is diverging or where contact displaced the robot.
      const away = -(obs.dx * obs.vx + obs.dz * obs.vz) / Math.max(0.1, Math.hypot(obs.dx, obs.dz))
      this.feedback.push({ tick: this.tick, obs, steer:s.steer,
        cause:s.touch ? 'contact' : away > 0.2 ? 'away' : 'cruise', error: Math.max(0, away) + (s.touch ? 3 : 0) })
    }
  }

  private drive(side: Side) {
    const s = this.units[side], c = this.controls[side]
    const cpu = side === 1 && this.ticket.mode !== 'duo'
    if (this.tick % STRIDE === 0) this.decide(side)
    if (cpu && this.cpuBoost && !this.waiting &&
      Math.hypot(this.goal.x - s.x, this.goal.z - s.z) > 4.6) {
      c.boost = true
      this.cpuBoost = false
    }
    if (c.boost && burst(s)) {
      this.sounds.push('boost')
      this.event('boost', side, s)
    }
    c.boost = false
    if (c.hop && this.hops[side] === 0 && s.charge >= 0.10) {
      this.hops[side] = 39
      s.charge -= 0.10
      this.sounds.push('jump')
    }
    c.hop = false
    if (c.lift !== 0) {
      this.altitude[side] = 28
      s.height = clamp(s.height + c.lift * DT * 6, 0, MAX_HEIGHT)
    } else if (this.hops[side] > 0) {
      s.height = 2.58
      this.hops[side]--
    } else if (this.altitude[side] > 0) this.altitude[side]--
    else s.height = this.goal.y
    integrate(s, this.field, this.tick)
    // Holding the brake sacrifices charge to plant the feet or stabilize the fans.
    if (c.brake && s.charge > 0.015) {
      const damp = Math.exp(-DT * s.spec.brakeRate)
      s.vx *= damp
      s.vz *= damp
      s.charge -= DT * 0.39
      s.heat += DT * 1.5
      s.used += 350 * DT / 3600
    }
  }

  private changeLamp(side: Side | null) {
    this.captured=side===null?undefined:{side,goal:this.goal}
    if (side !== null) {
      this.score[side]++
      this.event('point', side, this.goal)
      this.sounds.push(side === 0 ? 'point' : 'rival')
    } else this.event('miss', null, this.goal)
    this.round++
    this.goal = this.next
    this.next = nextLamp(this.lamps, this.goal, this.round + 1)
    this.light = 0
    this.dark = DARK_TICKS
    this.lastObs = undefined
    for (const s of this.units) s.lock = 0
    this.wasInside.fill(false)
    this.plan()
  }

  private scoreLamp() {
    const a = captureDistance(this.units[0], this.goal), b = captureDistance(this.units[1], this.goal)
    // Split exact ties without depending on iteration order. The nearest chassis holds the ring.
    const holds = [a <= 1 && a < b, b <= 1 && b < a]
    for (const side of [0, 1] as const) {
      const d = side === 0 ? a : b
      if (this.wasInside[side] && d > 1) {
        this.event('exit', side, this.units[side])
        if (side === 0 && this.lastObs) this.feedback.push({ tick: this.tick, obs: this.lastObs,
          steer:this.units[0].steer, cause:'exit', error: 12 })
      }
      this.wasInside[side] = d <= 1
    }
    const first = lock(this.units[0], holds[0]), second = lock(this.units[1], holds[1])
    if (first || second) this.changeLamp(first ? 0 : 1)
    else if (this.light >= PLAY_TICKS) this.changeLamp(null)
  }

  step() {
    if (this.done) return
    this.drive(0)
    this.drive(1)
    if (contact(this.units[0], this.units[1])) {
      this.event('contact', null, this.units[0])
      this.sounds.push('bump')
    }
    for (const s of this.units) confine(s)
    this.tick++
    if (this.dark > 0) {
      if (--this.dark === 0) this.sounds.push('ready')
    } else {
      this.light++
      this.scoreLamp()
    }
    this.done = Math.max(...this.score) >= FIRST_TO || this.tick >= MATCH_SECONDS * HZ
    if (this.done || this.tick % FRAME_INTERVAL === 0 || this.dark === DARK_TICKS) this.frames.push(this.frame())
  }

  incidents() {
    return this.feedback.slice().sort((a, b) => b.error - a.error)
      .filter((entry, i, all) => i === all.findIndex(e => e.tick === entry.tick))
      .slice(0, 96)
  }

  corrections() { return this.incidents().map(entry => entry.obs) }

  get winner(): Side | null {
    return this.score[0] === this.score[1] ? null : this.score[0] > this.score[1] ? 0 : 1
  }
}
