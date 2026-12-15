import { DEFAULT_BEHAVIOR, venues, type BehaviorProfile, type Spec, type Venue } from './catalog'
import { clamp, lerp, limit, random, saturate, type Planar, type Position } from './math'

export const HZ = 60
export const DT = 1 / HZ
export const STRIDE = 3
export const PERIOD = STRIDE * DT
export const MAX_HEIGHT = 3
export const RADIUS = 10
export const LOCK_RADIUS = 1.24
export const LOCK_HEIGHT = 0.68
export const LOCK_TICKS = 21

export interface Weather {
  venue: Venue
  wind: number
  heading: number
  phase: number
  grip: number
  temp: number
  noise: number
  delay: number
  gain: number
  response: number
}

export function weather(venue: Venue, seed: number, field = true): Weather {
  const w = venues[venue], r = random(seed)
  return {
    venue, wind: w.wind, heading: r() * Math.PI * 2, phase: r() * Math.PI * 2,
    grip: w.grip, temp: w.temp, noise: w.noise, delay: w.lag,
    // The field rig differs from its design model. These are game parameters.
    gain: field ? 0.87 + r() * 0.06 : 1, response: field ? 1.22 + r() * 0.15 : 1,
  }
}

export interface Pose extends Position {
  vx: number; vz: number; vy: number; ax: number; az: number
}

export interface Rig extends Pose {
  spec: Spec
  behavior: BehaviorProfile
  heat: number
  used: number
  charge: number
  boost: number
  cooldown: number
  heading: number
  steer: Planar
  height: number
  history: Pose[]
  lock: number
  path: number
  watt: number
  touch: number
  lastPower: number
}

export function spawn(spec: Spec, p: Position, heading = 0, behavior: BehaviorProfile = DEFAULT_BEHAVIOR): Rig {
  return {
    spec, behavior, ...p, heading, vx: 0, vz: 0, vy: 0, ax: 0, az: 0, heat: 28, used: 0, charge: 1,
    boost: 0, cooldown: 0, steer: { x: 0, z: 0 }, height: p.y, history: [], lock: 0,
    path: 0, watt: spec.idle, touch: 0, lastPower: 1,
  }
}

export function gust(w: Weather, t: number) {
  const angle = w.heading + 0.4 * Math.sin(t * 0.78 + w.phase)
  const speed = w.wind * (0.84 + 0.24 * Math.cos(t * 1.7 + w.phase) + 0.16 * Math.sin(0.4 * t))
  return { x: speed * Math.sin(angle), z: speed * Math.cos(angle) }
}

export function windLoad(spec: Spec, w: Weather, y: number, t: number) {
  const flow = gust(w, t)
  const drag = (0.42 * spec.area * (1 + 0.22 * y) * Math.hypot(flow.x, flow.z)) / spec.mass
  return { x: flow.x * drag, z: flow.z * drag }
}

// The observation is delayed and noisy. Policy inputs never contain true future pose or rig gain.
export interface Observation {
  dx: number; dz: number; vx: number; vz: number; ax: number; az: number
  wx: number; wz: number; delay: number; accel: number; speed: number; lag: number
}
export function observe(s: Rig, target: Position, w: Weather, tick: number, r: () => number): Observation {
  const { x, y, z, vx, vz, vy, ax, az, spec } = s
  const delay = spec.delay + w.delay
  s.history.push({ x, y, z, vx, vz, vy, ax, az })
  if (s.history.length > delay + 1) s.history.shift()
  const p = s.history[0]
  const noise = () => (r() * 2 - 1) * spec.noise * w.noise
  const wind = windLoad(spec, w, p.y, tick * DT)
  return {
    dx: target.x - p.x + noise(), dz: target.z - p.z + noise(),
    vx: p.vx + 2 * noise(), vz: p.vz + 2 * noise(), ax: p.ax, az: p.az,
    wx: wind.x + noise(), wz: wind.z + noise(), delay: (s.history.length - 1) * PERIOD,
    accel: spec.accel * traction(w, p.y) * s.lastPower, speed: spec.speed, lag: spec.lag,
  }
}

function traction(w: Weather, height: number) {
  return lerp(w.grip, 0.78, saturate(height * 2))
}

export function canBoost(s: Rig) {
  return s.cooldown <= 0 && s.charge >= 0.27 && s.heat < 82 && s.used < s.spec.capacity
}

export function burst(s: Rig) {
  if (!canBoost(s)) return false
  s.charge -= 0.27
  s.boost = 0.43
  s.cooldown = 1.45
  s.heat += 7.8
  return true
}

export function propulsion(s: Rig) {
  const thermal = 1 - 0.52 * saturate((s.heat - 72) / 22)
  const reserve = 0.62 + 0.38 * saturate((1 - s.used / s.spec.capacity) * 5)
  return thermal * reserve
}

// Planar motor lag, limited traction, wind load and damped vertical assist.
// 'used' is integral bus energy in Wh. A protected reserve keeps a depleted robot mobile.
export function integrate(s: Rig, w: Weather, tick: number) {
  const { spec } = s
  const power = propulsion(s)
  const boost = s.boost > 0
  const reach = spec.accel * traction(w, s.y) * w.gain * power * (boost ? spec.boostPower : 1)
  const response = 1 - Math.exp(-DT / (spec.lag * w.response))
  s.ax += (reach * s.steer.x - s.ax) * response
  s.az += (reach * s.steer.z - s.az) * response
  const wind = windLoad(spec, w, s.y, tick * DT)
  const vel = limit(s.vx + (s.ax + wind.x - s.vx * spec.drag) * DT,
    s.vz + (s.az + wind.z - s.vz * spec.drag) * DT, spec.speed * (boost ? 1.38 : 1) * Math.sqrt(power))
  s.vx = vel.x
  s.vz = vel.z
  s.x += s.vx * DT
  s.z += s.vz * DT
  const dist = Math.hypot(s.vx, s.vz)
  s.path += dist * DT
  if (dist > 0.23) {
    const delta = Math.atan2(s.vx, s.vz) - s.heading
    s.heading += Math.atan2(Math.sin(delta), Math.cos(delta)) * 0.16
  }
  const desired = clamp((s.height - s.y) * 5.6, -spec.lift, spec.lift * Math.sqrt(power))
  s.vy = lerp(s.vy, desired, DT * 10)
  s.y = clamp(s.y + s.vy * DT, 0, MAX_HEIGHT)
  if (s.y === 0 || s.y === MAX_HEIGHT) s.vy = 0

  const exertion = Math.hypot(s.steer.x, s.steer.z)
  const liftCost = (s.y > 0.15 ? 0.17 : 0) + Math.max(0, s.vy) * 0.066
  const torque = exertion * power * (boost ? 1.6 : 1)
  s.watt = spec.idle + spec.watt * (0.67 * torque * torque + 0.24 * dist / spec.speed + liftCost)
  s.used += s.watt * DT / 3600
  s.heat = clamp(s.heat + DT * (s.watt * 0.004 - (s.heat - w.temp) * spec.cooling * 0.086), w.temp, 99)
  s.lastPower = power
  s.boost = Math.max(0, s.boost - DT)
  s.cooldown = Math.max(0, s.cooldown - DT)
  s.charge = saturate(s.charge + DT * (exertion < 0.43 ? 0.134 : 0.072) * spec.chargeRate)
  s.touch = Math.max(0, s.touch - DT)
}

export function confine(s: Rig) {
  const d = Math.hypot(s.x, s.z), edge = RADIUS - 0.62
  if (d <= edge) return false
  const nx = s.x / d, nz = s.z / d
  const outward = Math.max(0, nx * s.vx + nz * s.vz)
  s.x = nx * edge
  s.z = nz * edge
  s.vx -= nx * outward * 1.32
  s.vz -= nz * outward * 1.32
  return outward > 2
}

export function contact(a: Rig, b: Rig) {
  const dx = b.x - a.x, dz = b.z - a.z
  const distance = Math.hypot(dx, dz)
  const span = 1.70 * Math.sqrt(1 - saturate(Math.abs(b.y - a.y) / 1.76) ** 2)
  if (distance >= span) return false
  const nx = distance > 0 ? dx / distance : 1, nz = distance > 0 ? dz / distance : 0
  const massA = a.spec.mass * a.spec.stability, massB = b.spec.mass * b.spec.stability
  const share = massB / (massA + massB)
  const shift = span - distance
  a.x -= nx * shift * share
  a.z -= nz * shift * share
  b.x += nx * shift * (1 - share)
  b.z += nz * shift * (1 - share)
  const impulse = Math.max(0, (a.vx - b.vx) * nx + (a.vz - b.vz) * nz) * 1.46
  a.vx -= nx * impulse * share
  a.vz -= nz * impulse * share
  b.vx += nx * impulse * (1 - share)
  b.vz += nz * impulse * (1 - share)
  if (impulse < 2.3 || a.touch > 0) return false
  a.touch = b.touch = 0.23
  return true
}

export function captureDistance(s: Position, goal: Position) {
  return Math.max(Math.hypot(goal.x - s.x, goal.z - s.z) / LOCK_RADIUS, Math.abs(goal.y - s.y) / LOCK_HEIGHT)
}

export function lock(s: Rig, inside: boolean) {
  s.lock = inside ? Math.min(LOCK_TICKS, s.lock + 1) : 0
  return s.lock >= LOCK_TICKS
}
