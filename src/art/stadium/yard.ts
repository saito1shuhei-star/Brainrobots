import { Batch, offset, random, TAU, type Point, type SetBuilder } from './build'
import { sign, spectator } from './festival'
import { buoyRing, crate, moor } from './harbor'
import { drizzle } from './rain'
import type { Sea } from './sea'
import { cable, street } from './town'

const iron = 0x384e5a
const steel = 0x667d85
const yellow = 0xe2a13a
const rust = 0xa2553b
const ivory = 0xefe5bb
const amber = 0xffcd6c

function container(b: Batch, p: Point, color: number, angle = 0) {
  const at = (x: number, y: number, z: number) => offset(p, x, y, z, angle)
  b.box(at(0, 0.84, 0), 3.93, 1.68, 1.74, color, angle)
  for (let i = 0; i < 13; i++) {
    const x = i * 0.31 - 1.86
    b.box(at(x, 0.85, 0), 0.083, 1.55, 1.83, color, angle)
    b.box(at(x, 1.68, 0), 0.081, 0.045, 1.65, color, angle)
  }
  for (const s of [-1, 1]) {
    b.box(at(0, 0.84 + s * 0.8, 0), 4, 0.094, 1.89, iron, angle)
    for (const u of [-1, 1]) b.box(at(1.986 * s, 0.84, 0.44 * u), 0.061, 1.58, 0.063, 0xa5b2ab, angle)
  }
  b.box(at(-1.28, 1.26, 0.917), 0.81, 0.37, 0.014, ivory, angle)
}

function apron(set: SetBuilder, water: Sea) {
  const b = set.near
  const rng = random(103)
  // The dry land to either side of the slip. The deck obscures the inner
  // edges of both slabs, which remain lower than the competition surface.
  for (const [x, z, w, d] of [[10.28, -14.16, 31.56, 7.44],
    [19.08, -2.72, 15.33, 15.41], [-22.54, -9.74, 12.29, 20.1]]) {
    b.box([x, -0.89, z], w, 1.45, d, 0x4c606a)
    b.box([x, -0.2, z], w + 0.08, 0.23, d + 0.08, 0x7a8989)
    water.shade(x, z, w * 0.66, d * 0.64)
    for (let i = 0; i < 50; i++) {
      const u = x + (w - 3) * (rng() - 0.5), v = z + (d - 0.9) * (rng() - 0.5)
      b.oval([u, -0.079 + i * 0.0004, v], 0.23 + 1.24 * rng(), 0.05 + 0.28 * rng(),
        i % 3 ? 0x8fa6aa : 0x5c7077, 7)
    }
  }
  for (const [x, z, length] of [[7.8, -10.49, 26.4], [-22.55, 0.33, 12.21], [19.08, 4.94, 15.33]]) {
    b.box([x, -0.17, z], length, 0.32, 0.2, iron)
    for (let i = 0; i < length - 0.3; i += 0.89) {
      b.box([x - length * 0.5 + i + 0.32, -0.178, z + 0.018], 0.44, 0.34, 0.226, yellow)
    }
  }
  for (const [x, z0, end] of [[-16.4, -19.7, 0.24], [-5.49, -17.76, -10.54], [11.48, -10.32, 4.84]]) {
    b.box([x, -0.185, (z0 + end) / 2], 0.26, 0.32, end - z0, iron)
    for (let z = z0 + 0.3; z < end; z += 0.89) b.box([x, -0.17, z], 0.278, 0.34, 0.45, yellow)
    for (let z = z0 + 1.1; z < end; z += 3.85) {
      const side = x > -10 ? -1 : 1
      b.box([x - side * 0.08, -0.73, z], 0.5, 1.16, 0.32, iron)
      b.column([x - side * 0.23, -0.1, z], 0.16, 0.33, iron, 8)
      b.column([x - side * 0.23, 0.21, z], 0.2, 0.074, yellow, 8)
      buoyRing(b, [x + side * 0.22, -0.58, z], 0.36, Math.PI / 2, true)
    }
  }
  for (const x of [12.19, 13.89, -17.18, -18.88]) b.box([x, -0.056, -5.14], 0.107, 0.061, 9.97, iron)
}

function gantry(set: SetBuilder) {
  const b = set.near
  const ochre = 0xbf7931
  for (const x of [-17.55, -4.41]) {
    b.box([x, 0.18, -13.71], 1.05, 0.52, 5.3, iron)
    for (const s of [-1, 1]) {
      const z = -13.71 + s * 2.31
      b.box([x, 0.49, z], 1.12, 0.49, 0.95, yellow)
      b.rod([x, 0.55, z], [x, 5.42, -13.71 + s * 0.74], 0.43, yellow, 6, 0.35)
      b.rod([x + 0.3, 0.79, z], [x + 0.3, 4.87, -13.71 - s * 0.79], 0.091, ochre, 5)
    }
    b.box([x, 2.67, -13.71], 0.56, 0.2, 3.22, ochre)
    b.box([x, 5.53, -13.71], 1.26, 0.46, 2.73, yellow)
    b.box([x + 0.49, 3.06, -13.65], 0.063, 5.12, 0.062, iron)
    b.box([x + 0.49, 3.06, -13.1], 0.063, 5.12, 0.062, iron)
    for (let j = 0; j < 15; j++) b.box([x + 0.49, 0.72 + 0.32 * j, -13.37], 0.066, 0.05, 0.6, iron)
  }
  for (const z of [-14.45, -12.94]) {
    b.box([-11, 5.81, z], 16.61, 0.43, 0.39, yellow)
    b.box([-11, 6.95, z], 16.67, 0.22, 0.39, ochre)
    for (let i = 0; i < 16; i++) {
      b.rod([-19.18 + i * 1.024, i % 2 ? 6.9 : 5.87, z],
        [-19.18 + (i + 1) * 1.024, i % 2 ? 5.87 : 6.9, z], 0.097, yellow, 5)
    }
  }
  for (let i = 0; i < 8; i++) b.box([-18.64 + i * 2.18, 6.98, -13.71], 0.15, 0.16, 1.67, yellow)
  b.box([-15.45, 4.56, -12.83], 1.67, 0.66, 1.46, ochre)
  b.box([-15.45, 5.16, -12.83], 1.57, 0.75, 1.36, 0x375a6b)
  b.box([-15.45, 5.55, -12.83], 1.91, 0.19, 1.58, yellow)
  for (const x of [-16.17, -15.45, -14.73]) b.box([x, 5.17, -12.13], 0.08, 0.84, 0.08, yellow)
  for (const x of [-18.91, -3.12]) {
    b.column([x, 7.02, -12.93], 0.138, 0.12, iron, 7)
    set.lights.column([x, 7.13, -12.93], 0.109, 0.17, 0xff8142, 7)
  }
  b.box([-7.38, 5.56, -13.72], 2.05, 0.53, 1.94, iron)
  const hook = new Batch()
  for (const side of [-1, 1]) hook.rod([side * 0.44, 0, 0], [side * 0.15, -2.47, 0], 0.035, iron, 5)
  hook.box([0, -2.56, 0], 0.57, 0.42, 0.4, yellow)
  hook.box([0, -2.56, 0.215], 0.14, 0.43, 0.03, iron)
  hook.rod([0, -2.76, 0], [0, -3.04, 0], 0.048, iron)
  const p = (i: number): Point => [0.132 * (1 - Math.cos(i * 0.663)), -3.04 - 0.132 * Math.sin(i * 0.663), 0]
  for (let i = 0; i < 6; i++) hook.rod(p(i), p(i + 1), 0.044, iron, 5)
  const hoist = set.mesh(hook, 'Suspended block')
  hoist.position.set(-7.38, 5.41, -13.72)
  set.motion.push(t => { hoist.rotation.z = 0.052 * Math.sin(1.48 * t) })
}

function warehouse(set: SetBuilder) {
  const b = set.near
  const roof = 0x476573, siding = 0x739292
  const left = 7.36, right = 17.92
  b.box([12.64, 2.16, -14.97], right - left, 4.52, 5.76, siding)
  b.box([12.64, 0.5, -14.97], right - left + 0.09, 1.14, 5.84, 0x7d6556)
  for (const side of [-1, 1]) {
    const edge = 12.64 + 5.73 * side
    for (const z of [-12.09, -17.85]) {
      b.tri([edge - side * 0.45, 4.38, z], [12.64, 5.9, z], [12.64, 4.38, z], siding)
    }
    b.quad([edge, 4.32, -11.66], [edge, 4.32, -18.32], [12.64, 5.96, -18.32], [12.64, 5.96, -11.66], roof)
    for (let j = 0; j <= 20; j++) {
      const z = -11.71 - j * 0.33
      b.rod([edge, 4.33, z], [12.64, 5.97, z], 0.043, j % 7 === 0 ? rust : 0x587686, 4)
    }
    b.rod([edge, 4.31, -11.66], [12.64, 5.98, -11.66], 0.126, iron, 5)
    b.box([edge, 4.3, -14.94], 0.19, 0.22, 6.86, iron)
    b.box([edge - side * 0.42, 2.11, -12], 0.21, 4.32, 0.2, iron)
  }
  b.box([12.64, 5.95, -14.99], 0.26, 0.25, 6.68, iron)
  b.box([12.64, 1.54, -12.01], 4.74, 3.27, 0.18, iron)
  for (let j = 0; j < 16; j++) {
    b.box([12.64, j * 0.18 + 0.07, -11.91], 4.18, 0.146, 0.061, 0x506568)
  }
  for (const x of [8.78, 16.5]) {
    b.box([x, 2.39, -12.04], 2.3, 1.95, 0.132, iron)
    for (let j = 0; j < 3; j++) {
      for (let i = 0; i < 3; i++) {
        const lit = (i + j * 7 + Math.floor(x)) % 5 < 3
        const glass = lit ? set.lights : b
        glass.box([x + (i - 1) * 0.699, 1.79 + j * 0.59, -11.953], 0.608, 0.5, 0.074, lit ? 0xebb972 : 0x67878c)
      }
    }
  }
  for (let j = 0; j < 16; j++) b.box([left, 2.28, -12.23 - j * 0.35], 0.129, 4.22, 0.099, 0x577481)
  b.box([12.64, 4.06, -11.96], 5.45, 1.4, 0.31, iron)
  sign(set, [12.64, 4.06, -11.63], 0, '凪 浦 造 船', 5.3, 1.28, '#35565c')
  for (const x of [10.24, 15.05]) {
    b.rod([x, 3.25, -11.81], [x, 3.25, -11.39], 0.044, iron)
    b.column([x, 3.13, -11.39], 0.26, 0.15, iron, 9, 0.11)
    set.lights.column([x, 3.01, -11.39], 0.186, 0.137, 0xffe493, 9)
  }
  for (const x of [15.23, 16.41, 17.53]) {
    b.column([x, -0.08, -10.64], 0.45, 1.23, x > 16 ? rust : steel, 10)
    for (const y of [0.16, 0.91]) b.column([x, y, -10.64], 0.471, 0.077, iron, 10)
  }
}

function depot(set: SetBuilder, water: Sea) {
  const b = set.far, yard = set.near
  water.shade(-21.5, -27.2, 22, 5.1)
  b.box([-22.5, -0.68, -34.7], 46, 1.45, 20, 0x657781)
  street(b, -38, 0.04, -31, 8, false)
  for (let j = 0; j < 4; j++) {
    const x = -28 + j * 6.13
    b.column([x, 0, -28], 2.6, 3.11, steel, 14)
    b.column([x, 3.08, -28], 2.71, 0.75, 0x9caaa7, 14, 0.82)
    b.column([x, 2.42, -28], 2.637, 0.35, rust, 14)
    b.column([x, 3.73, -28], 0.42, 0.43, iron, 9)
  }
  b.box([-1.84, 0.21, -26], 4.46, 0.41, 2.44, iron)
  b.column([-1.84, 0.36, -26], 0.84, 3.6, 0x587178, 8)
  b.rod([-1.84, 3.95, -26], [4.87, 7.38, -26], 0.29, rust, 5, 0.16)
  b.rod([-1.84, 3.95, -26], [-1.84, 6.55, -26], 0.095, steel, 5)
  cable(b, [-1.84, 6.55, -26], [4.87, 7.38, -26], 0.22, 0.04)
  b.rod([4.87, 7.38, -26], [4.87, 4.41, -26], 0.038, iron, 4)
  b.box([4.87, 4.35, -26], 0.23, 0.32, 0.23, rust)
  b.box([-1.84, 3.89, -26], 2.77, 1.32, 1.91, 0x526f79)
  b.box([-1.84, 4.15, -25.02], 2.43, 0.48, 0.05, 0x364e54)
  for (const [x, z, y, color, yaw] of [
    [-21.49, -12.8, 0, 0x347474, 0.01], [-21.45, -12.8, 1.75, rust, 0],
    [-21.45, -10.53, 0, 0x5e7287, 0.07], [-20.9, -6.81, 0, 0xad7143, -0.15],
    [16.64, -6.87, 0, rust, Math.PI / 2], [16.65, -6.81, 1.75, 0x476e76, Math.PI / 2],
    [17.4, -2.77, 0, 0x7e8782, 0.13], [-2.85, -15.94, 0, 0x447681, 0.01],
  ]) container(yard, [x, y - 0.08, z], color, yaw)
  for (const [x, z] of [[-2.7, -13.19], [-1.72, -13.15], [5.86, -12.44],
    [13.56, -4.7], [14.64, -4.23], [14.78, -3.34], [-17.63, -1.29]]) {
    crate(yard, [x, -0.08, z], 0.91, 0x906644, x * 0.12)
  }
}

function spectators(set: SetBuilder) {
  const b = set.near
  const colors = [0xc25d43, 0xe9b649, 0x518785, 0x3e6275]
  for (const [i, x] of [-2.28, -0.37, 0.32, 1.94, 3.36, 4.88, 6.73].entries()) {
    const z = -11.79 - (i % 3) * 0.54
    const shade = colors[i % 4]
    spectator(b, [x, -0.081, z], shade, false, 1.04, 1)
    if (i === 2) continue
    b.column([x + 0.18, 0.76, z], 0.021, 0.98, iron, 5)
    for (let j = 0; j < 8; j++) {
      const edge = (a: number): Point => [x + 0.18 + Math.sin(a) * 0.77, 1.33, z + Math.cos(a) * 0.77]
      b.tri(edge(j * TAU / 8), edge((j + 1) * TAU / 8), [x + 0.18, 1.71, z], j % 4 === 0 ? ivory : shade)
    }
  }
  for (const [x, z] of [[4.88, -14.31], [13.19, -8.7], [-17.5, -5.4]]) {
    b.column([x, -0.14, z], 0.118, 4.17, iron, 8, 0.074)
    b.box([x, 4.04, z], 1.24, 0.13, 0.23, iron)
    for (const s of [-1, 1]) {
      b.box([x + 0.37 * s, 3.85, z], 0.59, 0.46, 0.42, iron)
      set.lights.box([x + 0.37 * s, 3.85, z + 0.21], 0.48, 0.36, 0.061, amber)
    }
  }
}

export function yard(set: SetBuilder, water: Sea) {
  apron(set, water)
  gantry(set)
  warehouse(set)
  depot(set, water)
  spectators(set)
  drizzle(set)
  moor(set, water, -11.41, -12.78, 0.026, 0x8e4333, 1.55, true)
  moor(set, water, -13.97, -2.19, -1.42, 0x355e6d, 0.91, true)
  moor(set, water, 6.73, -21.98, -0.17, 0x367074, 1.14)
}
