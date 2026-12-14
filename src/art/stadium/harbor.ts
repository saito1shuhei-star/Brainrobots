import { Batch, offset, TAU, type Point, type SetBuilder } from './build'
import type { Sea } from './sea'

const rail = 0xf8efcc
const steel = 0x395461
const rubber = 0x2f3e41
const glass = 0x456c78

export function buoyRing(b: Batch, p: Point, radius: number, angle: number, tyre = false) {
  const at = (i: number) => offset(p, radius * Math.sin(i * TAU / 12), radius * Math.cos(i * TAU / 12), 0, angle)
  for (let i = 0; i < 12; i++) {
    b.rod(at(i), at(i + 1), radius * 0.29, tyre ? rubber : i % 3 ? 0xe66736 : rail, 5)
  }
}

export function crate(b: Batch, p: Point, size: number, paint: number, yaw = 0) {
  const at = (x: number, y: number, z: number) => offset(p, x * size, y * size, z * size, yaw)
  const beam = 0xc49962
  b.box(at(0, 0.38, 0), size, size * 0.76, size * 0.86, paint, yaw)
  for (const s of [-1, 1]) {
    b.box(at(0, 0.38 + 0.29 * s, 0), size * 1.05, 0.096 * size, size * 0.92, beam, yaw)
    b.box(at(0.4 * s, 0.39, 0), 0.088 * size, 0.81 * size, size * 0.916, beam, yaw)
  }
  b.rod(at(-0.41, 0.1, 0.451), at(0.41, 0.66, 0.451), size * 0.051, beam, 4)
}

// Local bow points along +X. The hull's flare and the low cabin give the
// working boats a recognisable silhouette even at the portrait camera angle.
function boat(kind: 'tug' | 'ferry' | 'fishing', paint: number) {
  const b = new Batch()
  const tug = kind === 'tug', ferry = kind === 'ferry'
  const cream = tug ? 0xf0b34c : 0xffefd0
  const edge = [[-2.7, 0.75], [-1.8, 1.02], [0.85, 1.02], [1.98, 0.78], [2.95, 0],
    [1.98, -0.78], [0.85, -1.02], [-1.8, -1.02], [-2.7, -0.75]]
  const station = (i: number, y: number, scale: number): Point => {
    const [x, z] = edge[i % edge.length]
    return [x * scale, y + (x > 1.5 ? (x - 1.5) * 0.16 : 0), z * scale]
  }
  for (let i = 0; i < edge.length; i++) {
    const a = station(i, 0.72, 1), c = station(i + 1, 0.72, 1)
    b.quad(station(i, -0.2, 0.84), station(i + 1, -0.2, 0.84),
      station(i + 1, 0.51, 0.97), station(i, 0.51, 0.97), paint, 0.72)
    b.quad(station(i, 0.51, 0.97), station(i + 1, 0.51, 0.97), c, a, cream)
    b.tri([0, 0.68, 0], a, c, tug ? 0x757671 : 0xc6b594)
    b.rod(a, c, 0.055, steel, 5)
    if (ferry || i > 1 && i < 6) {
      const ra = station(i, 1.05, 0.97), rb = station(i + 1, 1.05, 0.97)
      b.rod(a, ra, 0.021, rail, 4)
      b.rod(ra, rb, 0.026, rail, 4)
    }
  }
  const cabin = ferry ? 4.24 : 1.84, center = ferry ? -0.34 : 0.21
  b.box([center, 1.04, 0], cabin, 0.74, 1.61, cream)
  b.box([center, 1.58, 0], cabin - 0.14, 0.52, 1.51, glass)
  b.box([center, 1.9, 0], cabin + 0.24, 0.174, 1.87, cream)
  b.box([center, 1.99, 0], cabin + 0.1, 0.094, 1.78, paint)
  for (const s of [-1, 1]) {
    for (let i = 0; i <= (ferry ? 7 : 3); i++) {
      const x = center + (i / (ferry ? 7 : 3) - 0.5) * (cabin - 0.12)
      b.box([x, 1.58, s * 0.75], 0.077, 0.52, 0.08, cream)
    }
    b.box([center + cabin / 2 - 0.04, 1.56, 0.23 * s], 0.068, 0.57, 0.065, cream)
    b.box([center, 1.18, 0.81 * s], cabin, 0.115, 0.033, paint)
    if (!ferry) buoyRing(b, [-0.26, 1.19, s * 0.855], 0.214, 0)
    if (tug) for (const x of [-1.85, 0, 1.4]) buoyRing(b, [x, 0.55, s * 1.04], 0.28, 0, true)
  }
  if (!ferry) {
    for (const z of [-0.72, 0.72]) {
      b.rod([-2.15, 0.76, z], [-2.15, 1.81, z], 0.04, steel, 5)
    }
    b.box([-1.49, 1.81, 0], 1.65, 0.115, 1.84, tug ? steel : 0x65a99e)
  }
  if (tug || ferry) {
    const x = ferry ? -1.53 : -1.34
    b.column([x, 1.83, 0], 0.32, 0.85, paint, 9, 0.26)
    b.column([x, 2.49, 0], 0.285, 0.22, rubber, 9)
    b.column([x, 2.37, 0], 0.292, 0.11, rail, 9)
  }
  b.column([0.59, 2, 0], 0.05, 1.14, steel, 6, 0.032)
  b.rod([0.59, 2.7, -0.42], [0.59, 2.7, 0.42], 0.04, cream, 5)
  b.column([0.59, 3.09, 0], 0.072, 0.09, 0xda5235, 6)
  b.tri([0.59, 3.11, 0], [0.59, 2.84, 0], [1.19, 3.02, 0], 0xe46235)
  return b
}

export function moor(set: SetBuilder, water: Sea, x: number, z: number, angle: number,
  paint: number, scale: number, tug = false) {
  const vessel = set.mesh(boat(tug ? 'tug' : 'fishing', paint), tug ? 'Harbour tug' : 'Fishing boat')
  vessel.scale.setScalar(scale)
  vessel.position.set(x, water.y, z)
  vessel.rotation.order = 'YXZ'
  vessel.rotation.y = angle
  water.shade(x, z, 3.15 * scale, 1.22 * scale, -angle)
  set.motion.push(t => {
    vessel.position.y = water.y + Math.sin(t * 1.74 + x) * 0.061
    vessel.rotation.z = Math.sin(t * 1.29 + z) * 0.022
    vessel.rotation.x = Math.sin(t * 1.59 + x) * 0.043
  })
}

export function ferry(set: SetBuilder, water: Sea) {
  const vessel = set.mesh(boat('ferry', 0x347591), 'Island ferry')
  const foam = new Batch()
  foam.oval([0, 0, 0], 3.04, 1.22, 0x236779)
  for (const s of [-1, 1]) {
    foam.tri([2.76, 0.02, 0.3 * s], [-2.8, 0.02, 1.22 * s], [-8, 0.02, 2.44 * s], 0xb9e6dd)
    foam.tri([-1.9, 0.02, 0], [-3, 0.02, 0.75 * s], [-8.2, 0.02, 0.5 * s], 0x82c7c9)
    foam.tri([-2.6, 0.03, 0.23 * s], [-3.6, 0.03, 0.78 * s], [-6.2, 0.03, 0.77 * s], 0xe2faf0)
  }
  const wake = set.mesh(foam, 'Ferry wake', set.unlit)
  set.motion.push(t => {
    const a = t * 0.094 - 0.37
    const x = 5.4 + Math.sin(a) * 14.3, z = -24 + Math.cos(a) * 3.1
    vessel.position.set(x, water.y + Math.sin(1.7 * t) * 0.058, z)
    vessel.rotation.y = Math.atan2(3.1 * Math.sin(a), 14.3 * Math.cos(a))
    wake.position.set(x, water.y + 0.043, z)
    wake.rotation.y = vessel.rotation.y
    wake.scale.x = 0.91 + Math.abs(Math.cos(a)) * 0.11
    wake.scale.z = 0.98 + 0.064 * Math.sin(3.3 * t)
  })
}
