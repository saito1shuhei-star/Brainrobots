import { DEFAULT_BEHAVIOR, type BehaviorProfile } from './catalog'
import type { Observation } from './dynamics'
import { clamp, limit, random, unit, type Planar } from './math'

export const inputs = ['残距離の成分', '速度', '駆動加速度', '風加速度', '制動余裕', '目標距離', '接近速度', '駆動余力', '観測遅れ', '応答時定数'] as const
const N = inputs.length
export interface Network {
  width: number
  weights: number[]
}
export type Policy = Network | null
export type Row = { features: number[]; answer: number }
export type Curve = { epoch: number; train: number; valid: number }
export type Goal = 'time' | 'power' | 'steady'
export interface TrainOptions { width: number; epochs: number; rate: number; search?: Goal }
export interface Lesson { train: Row[]; valid: Row[] }
export const sizeOf = (width: number) => (N + 2) * width + 1

// A cautious factory controller. Learnt policies replace this whole planar command.
export function factory(o: Observation, behavior: BehaviorProfile = DEFAULT_BEHAVIOR): Planar {
  if (
    behavior.factoryGain === 1 &&
    behavior.factoryCap === 0.68 &&
    behavior.windComp === 0 &&
    behavior.brakeMargin === 1
  ) {
    return limit((2.25 * o.dx - o.vx) * 0.235, (2.25 * o.dz - o.vz) * 0.235, 0.68)
  }
  const gain = 0.235 * behavior.factoryGain
  const brake = 2.25 / behavior.brakeMargin
  const compX = behavior.windComp * (-o.wx / Math.max(1, o.accel))
  const compZ = behavior.windComp * (-o.wz / Math.max(1, o.accel))
  return limit((brake * o.dx - o.vx) * gain + compX, (brake * o.dz - o.vz) * gain + compZ, behavior.factoryCap)
}

// Demonstrator: compensate the measured delay, then brake according to stopping distance.
export function teacher(o: Observation, style: 'swift' | 'eco' = 'swift'): Planar {
  const ahead = o.delay + o.lag * 0.88
  const x = o.dx - o.vx * ahead - 0.46 * o.ax * ahead * ahead
  const z = o.dz - o.vz * ahead - 0.46 * o.az * ahead * ahead
  const d = Math.max(0.001, Math.hypot(x, z))
  const efficient = style === 'eco'
  const speed = Math.min(o.speed, Math.sqrt(1.75 * o.accel * d), 4.1 * d) * (efficient ? 0.73 : 1)
  const response = efficient ? 0.26 : 0.144
  const axis = (position: number, v: number, a: number, wind: number) =>
    ((position / d * speed - v - o.delay * a * 0.62) / response - wind + 0.34 * v) / o.accel
  return limit(axis(x, o.vx, o.ax, o.wx), axis(z, o.vz, o.az, o.wz), efficient ? 0.72 : 1)
}

export function features(o: Observation, axis: 'x' | 'z') {
  const d = Math.max(0.001, Math.hypot(o.dx, o.dz)), x = axis === 'x'
  const lead = o.delay + o.lag + Math.hypot(o.vx, o.vz) / (2 * o.accel)
  return [
    Math.tanh((x ? o.dx : o.dz) / 3), (x ? o.vx : o.vz) / o.speed,
    unit((x ? o.ax : o.az) / o.accel), unit((x ? o.wx : o.wz) / 2),
    Math.tanh(((x ? o.dx : o.dz) - lead * (x ? o.vx : o.vz)) / 1.5),
    Math.min(1, d / 6), unit((o.dx * o.vx + o.dz * o.vz) / (d * o.speed)),
    unit((o.accel - 12) / 9), (o.delay - 0.12) / 0.15, unit((o.lag - 0.1) / 0.07),
  ]
}

export function label(o: Observation, command: Planar, rows: Row[]) {
  for (const axis of ['x', 'z'] as const) rows.push({ features: features(o, axis), answer: command[axis] })
}

// One shared single-hidden-layer MLP is evaluated for each horizontal axis.
// The first five features and the output reverse sign under reflection.
function forward(net: Network, input: number[], hidden?: Float64Array, flip = 1) {
  const w = net.weights, out = net.width * (N + 1)
  let sum = w[out + net.width]
  for (let j = 0, i = 0; j < net.width; j++) {
    let h = 0
    for (let k = 0; k < N; k++) h += w[i++] * input[k] * (k < 5 ? flip : 1)
    h = Math.tanh(h + w[i++])
    if (hidden) hidden[j] = h
    sum += w[out + j] * h
  }
  return Math.tanh(sum)
}

export function predict(net: Network, input: number[]) {
  return (forward(net, input) - forward(net, input, undefined, -1)) * 0.5
}

export function command(net: Policy, o: Observation, behavior: BehaviorProfile = DEFAULT_BEHAVIOR): Planar {
  if (!net) return factory(o, behavior)
  return limit(predict(net, features(o, 'x')), predict(net, features(o, 'z')))
}

function mse(net: Network, rows: Row[]) {
  let err = 0
  for (const row of rows) err += (predict(net, row.features) - row.answer) ** 2
  return err / rows.length
}

// Adam on mini-batches. A full rollout belongs to only one partition.
// The independent closed-loop exam never contributes gradients or chooses a checkpoint.
export function* train(lesson: Lesson, config: TrainOptions, seed: number): Generator<Curve, Network> {
  const { width, epochs, rate } = config
  if (!lesson.valid.length || !lesson.train.length) throw new Error('実演と検証走行が必要です。')
  const rand = random(seed), size = sizeOf(width), out = width * (N + 1)
  const scale = Math.sqrt(6 / (N + width))
  const w = Array.from({ length: size }, () => (2 * rand() - 1) * scale)
  const net = { width, weights: w }
  const h = new Float64Array(width), grad = new Float64Array(size)
  const m = new Float64Array(size), v = new Float64Array(size)
  const order = lesson.train.map((_, i) => i)
  let step = 0
  for (let epoch = 0; epoch <= epochs; epoch++) {
    if (epoch > 0) {
      for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1))
        ;[order[i], order[j]] = [order[j], order[i]]
      }
      for (let start = 0; start < order.length; start += 48) {
        grad.fill(0)
        const end = Math.min(order.length, start + 48)
        for (let index = start; index < end; index++) {
          const row = lesson.train[order[index]], sign = rand() < 0.5 ? -1 : 1
          const y = forward(net, row.features, h, sign)
          const delta = 2 * (y - row.answer * sign) * (1 - y * y)
          grad[out + width] += delta
          for (let j = 0, i = 0; j < width; j++) {
            grad[out + j] += delta * h[j]
            const dh = delta * w[out + j] * (1 - h[j] * h[j])
            for (let k = 0; k < N; k++) grad[i++] += dh * row.features[k] * (k < 5 ? sign : 1)
            grad[i++] += dh
          }
        }
        step++
        const lr = rate * Math.sqrt(1 - 0.999 ** step) / (1 - 0.9 ** step) * (1 - 0.63 * (epoch - 1) / epochs)
        for (let i = 0; i < size; i++) {
          const g = clamp(grad[i] / (end - start), -2, 2)
          m[i] = 0.9 * m[i] + 0.1 * g
          v[i] = 0.999 * v[i] + 0.001 * g * g
          w[i] -= lr * m[i] / (Math.sqrt(v[i]) + 1e-8)
        }
      }
    }
    yield { epoch, train: mse(net, lesson.train), valid: mse(net, lesson.valid) }
  }
  return net
}
