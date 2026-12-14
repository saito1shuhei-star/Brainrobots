import { offset, radial, random, TAU, type Point, type SetBuilder } from './build'
import { sign, spectator } from './festival'
import { buoyRing, crate, ferry, moor } from './harbor'
import { mound, type Sea } from './sea'
import { cable, house, street, tree } from './town'

const cream = 0xffefd0
const iron = 0x354c52
const rust = 0xc55237

function lighthouse(set: SetBuilder, water: Sea) {
  const b = set.far
  const x = 11.9, z = -13.4
  const p = (u: number, y: number, v: number): Point => [x + u, y, z + v]
  water.stain(x, z, 5.9, 4.7, '#85ead0', 0.59)
  water.shade(x, z, 4.5, 3.58)
  const rng = random(2107)
  for (let i = 0; i < 24; i++) {
    const t = i * TAU / 24
    const f = 0.9 + 0.23 * rng()
    const px = 3.73 * Math.cos(t) * f, pz = 2.43 * Math.sin(t) * f
    mound(b, p(px, water.y - 0.16, pz), 0.7 + rng(), 0.59 + rng() * 1.12, 0.72 + rng(),
      i % 3 ? 0x788b84 : 0x8d9890, 6, 0.83)
    if (i % 4 === 2) mound(b, p(px * 0.8, -0.27, pz * 0.8), 1, 1.29, 0.87, 0x779c47, 7)
  }
  b.column(p(0, -1.4, 0), 3.2, 1.53, 0xb4a78d, 15, 2.94)
  b.column(p(0, 0.12, 0), 2.96, 0.14, 0xe4d5ac, 15)
  b.column(p(0, 0.26, 0), 1.58, 0.32, iron, 14, 1.43)
  b.column(p(0, 0.57, 0), 1.39, 2.31, cream, 14, 1.14)
  b.column(p(0, 2.88, 0), 1.14, 1.04, rust, 14, 1.028)
  b.column(p(0, 3.92, 0), 1.028, 1.12, cream, 14, 0.91)
  b.column(p(0, 4.91, 0), 1, 0.28, iron, 15, 1.46)
  b.column(p(0, 5.18, 0), 1.47, 0.141, cream, 15)
  b.column(p(0, 5.3, 0), 0.84, 0.37, rust, 12)
  b.column(p(0, 5.65, 0), 0.75, 0.9, 0x40777a, 12)
  set.lights.column(p(0, 5.83, 0), 0.76, 0.48, 0xffdc80, 12)
  b.column(p(0, 6.55, 0), 1.026, 0.67, rust, 12, 0.11)
  b.column(p(0, 7.13, 0), 0.055, 0.52, iron, 6)
  b.box(p(0, 1.28, 1.29), 0.65, 1.57, 0.12, 0x38575b)
  b.box(p(0, 2.08, 1.29), 0.87, 0.12, 0.33, 0x9d4837)
  b.box(p(0, 4.43, 0.98), 0.31, 0.52, 0.06, 0x33535c)
  for (let i = 0; i < 12; i++) {
    const a = TAU * i / 12
    const at = (r: number, y: number, angle = a) => p(r * Math.sin(angle), y, r * Math.cos(angle))
    b.rod(at(1.37, 5.29), at(1.37, 5.97), 0.028, iron, 5)
    b.rod(at(1.37, 5.97), at(1.37, 5.97, a + TAU / 12), 0.034, iron, 5)
    b.rod(at(0.75, 5.62), at(0.75, 6.57), 0.047, iron, 5)
  }
  tree(b, p(2.13, 0.25, -0.9), 0.97)
  tree(b, p(-2.09, 0.25, -0.65), 0.76, true)
}

function walkway(set: SetBuilder, water: Sea, x: number, z: number, w: number, d: number) {
  const b = set.near
  const boards = [0xcc975f, 0xd7ab72, 0xe0b579, 0xc79966, 0xcfa678]
  const count = Math.ceil(d / 0.39)
  const width = d / count
  water.shade(x, z, 0.75 * w, 0.69 * d)
  b.box([x, -0.35, z], w + 0.08, 0.38, d, 0x76563e)
  for (let i = 0; i < count; i++) {
    b.box([x, -0.14, z - d / 2 + width * (i + 0.5)], w, 0.17, width - 0.016,
      boards[(i + Math.floor(i / 4)) % boards.length])
  }
  for (const side of [-1, 1]) {
    const u = x + (w / 2 - 0.13) * side
    b.box([u, -0.043, z], 0.16, 0.065, d, 0x995f3c)
    for (let i = 0; i <= Math.ceil(d / 2.4); i++) {
      const v = z + (d - 0.36) * (i / Math.ceil(d / 2.4) - 0.5)
      b.column([u, -1.53, v], 0.147, 1.83, 0x5a4330, 7)
      b.column([u, 0.23, v], 0.16, 0.13, cream, 7)
    }
  }
}

function ferryOffice(set: SetBuilder, water: Sea) {
  const b = set.near
  // A dogleg from the ticket office to the starting gate.
  walkway(set, water, 0, -12.08, 3.73, 2.62)
  walkway(set, water, -5.46, -15.2, 14.66, 3.61)
  walkway(set, water, -16.52, -14.8, 7.45, 9.19)
  house(b, [-16.35, -0.04, -15.4], 5.3, 3.27, 4.15, 0, 0xffd99a, 0x46737b, true)
  sign(set, [-16.35, 2.73, -13.12], 0, '凪 浦 汽 船', 3.44, 0.85, '#285961')
  for (let i = 0; i < 12; i++) {
    const x = -19.05 + i * 0.45
    const cloth = i % 2 ? 0xf8e9bd : 0x529f8c
    b.quad([x, 1.87, -12.15], [x + 0.45, 1.87, -12.15],
      [x + 0.45, 2.34, -13.33], [x, 2.34, -13.33], cloth)
    b.box([x + 0.225, 1.76, -12.15], 0.452, 0.22, 0.061, cloth)
  }
  for (const x of [-18.95, -13.76]) b.column([x, -0.08, -12.23], 0.054, 1.97, iron, 6)
  b.box([-16.35, 0.66, -12.9], 3.38, 0.08, 0.67, 0x785036)
  for (const x of [-11.7, -8.6, -5.5, -2.4, 1.44]) {
    b.column([x, -1.41, -16.8], 0.102, 2.29, 0x72523b, 7)
    b.column([x, 0.8, -16.8], 0.116, 0.115, cream, 7)
    if (x !== 1.44) cable(b, [x, 0.82, -16.8], [x === -2.4 ? 1.44 : x + 3.1, 0.82, -16.8], 0.16, 0.033)
  }
  for (const x of [-11.6, -9, -6.4, -3.8]) {
    b.column([x, -1.43, -13.55], 0.124, 1.86, 0x694a39, 7)
    b.column([x, 0.36, -13.55], 0.139, 0.15, cream, 7)
  }
  buoyRing(b, [-11.61, 0.04, -13.37], 0.34, 0)
  buoyRing(b, [-3.8, 0.04, -13.37], 0.34, 0)
  for (const [x, z, size] of [[-18, -11.24, 0.83], [-17, -11.1, 0.74], [-18.45, -11.97, 0.78],
    [-10.8, -15.01, 0.76], [-9.9, -15.1, 0.84], [0.96, -15.2, 0.82]]) {
    crate(b, [x, -0.052, z], size, 0xa37348, x * 0.08)
  }
  for (const [i, x] of [-14.62, -9.2, -8.55, -6.7, -5.85, -3.25, -2.5, -1.7, 0.08, 1.22].entries()) {
    const z = x < -13 ? -11.44 : -14.02 - 0.64 * (i % 2)
    spectator(b, [x, -0.05, z], [rust, 0x568790, 0xeead46, cream][i % 4], i % 3 !== 0,
      i % 3 ? 1.12 : 0.92, i % 2)
  }
}

function waterfront(set: SetBuilder, water: Sea) {
  const b = set.far
  water.shade(-25, -22, 16, 6.1)
  b.box([-26.7, -0.68, -31], 30, 1.45, 24, 0xb5ad95)
  b.box([-26.7, -0.35, -19], 30, 0.85, 0.43, 0x847d6d)
  b.box([-26.7, 0.125, -19], 30, 0.15, 0.55, 0xe8d8ae)
  for (let i = 0; i < 9; i++) {
    const x = -13.16 - 3.1 * i
    b.box([x, -0.57, -18.65], 0.4, 1.68, 0.32, iron)
    b.box([x, 0.3, -18.65], 0.45, 0.14, 0.4, 0xedb751)
  }
  street(b, -38, 0.04, -23.82, 6, true)
  b.box([-26.7, 0.94, -32.6], 29.8, 1.9, 12, 0x939174)
  street(b, -37.4, 1.89, -29.76, 6, false)
  for (let i = 0; i < 6; i++) tree(b, [-37 + 4.22 * i, 1.4, -32.71], 1.2 + (i % 3) * 0.55)
  for (let i = 0; i < 4; i++) {
    const x = -33.6 + i * 7
    b.column([x, 0, -20.03], 0.085, 5.6, 0x675948, 7, 0.06)
    b.box([x, 5.2, -20.03], 0.115, 0.109, 1.34, iron)
    if (i !== 0) {
      for (const z of [-19.56, -20.5]) cable(b, [x - 7, 5.26, z], [x, 5.26, z], 0.56)
    }
  }
  tree(b, [-12.94, 0.04, -21.44], 1.2, true)
}

export function pier(set: SetBuilder, water: Sea) {
  waterfront(set, water)
  ferryOffice(set, water)
  lighthouse(set, water)
  ferry(set, water)
  moor(set, water, -15.25, -5.78, 1.13, 0x296581, 1.08)
  moor(set, water, 15.65, -1.6, -0.89, 0xb45838, 0.9)
  moor(set, water, -22.39, -13.84, -1.47, 0x54795e, 0.9)
  for (let i = -4; i <= 4; i++) {
    const a = i * TAU / 16
    const p = radial(11.36, 0.075, a)
    set.near.column(p, 0.159, 0.21, iron, 8, 0.14)
    set.near.column(offset(p, 0, 0.196, 0), 0.18, 0.084, 0xe6b05e, 8)
    if (i % 2 === 0) buoyRing(set.near, radial(11.45, -0.44, a), 0.355, a, true)
  }
  for (const [x, z] of [[7.6, 11.09], [-11.7, 5.92], [17.5, -7.9], [5.3, -16.3]]) {
    set.far.column([x, water.y - 0.12, z], 0.3, 0.49, rust, 9, 0.152)
    set.far.column([x, water.y + 0.35, z], 0.163, 0.15, cream, 9)
    water.shade(x, z, 0.43, 0.39)
  }
}
