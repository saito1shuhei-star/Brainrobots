import { offset, random, type Batch, type Point } from './build'
import { mound } from './sea'

export function tree(b: Batch, p: Point, scale: number, bright = false) {
  const at = (x: number, y: number, z: number) => offset(p, x * scale, y * scale, z * scale)
  b.rod(p, at(0.11, 1.75, 0.05), 0.18 * scale, 0x725944, 6, 0.11 * scale)
  b.rod(at(0.08, 0.67, 0), at(-0.61, 1.51, 0.1), 0.082 * scale, 0x654d3e, 5, 0.05 * scale)
  mound(b, at(0, 1.12, 0), 1.21 * scale, 1.39 * scale, 1.12 * scale, bright ? 0x709745 : 0x407453, 8, 0.94)
  mound(b, at(-0.5, 1.41, 0.16), 0.94 * scale, 1.17 * scale, 0.91 * scale, bright ? 0xa5bf56 : 0x6f9d4f, 7, 0.79)
  mound(b, at(0.26, 1.7, -0.08), 0.95 * scale, 1.38 * scale, 0.86 * scale, bright ? 0x9eb955 : 0x609151, 8, 0.86)
}

export function house(b: Batch, p: Point, w: number, h: number, d: number, angle: number,
  plaster: number, tile: number, detail = false) {
  const at = (x: number, y: number, z: number) => offset(p, x, y, z, angle)
  const timber = 0x644d41
  const v = d / 2, u = w / 2
  b.box(at(0, h / 2, 0), w, h, d, plaster, angle)
  const peak = h + d * 0.22
  for (const s of [1, -1]) {
    b.tri(at(s * u, h, -v), at(s * u, h, v), at(s * u, peak, 0), plaster)
    b.quad(at(-u - 0.24, h - 0.12, s * (v + 0.28)), at(u + 0.24, h - 0.12, s * (v + 0.28)),
      at(u + 0.24, peak + 0.07, 0), at(-u - 0.24, peak + 0.07, 0), tile, 0.76)
    b.box(at(0, h - 0.17, s * (v + 0.25)), w + 0.46, 0.135, 0.1, timber, angle)
  }
  b.box(at(0, peak + 0.08, 0), w + 0.55, 0.18, 0.18, tile, angle)
  const floors = h > 3.1 ? 2 : 1
  for (let n = 0; n < floors; n++) {
    const base = n * h / floors
    for (const s of [-1, 1]) {
      b.box(at(u * 0.47 * s, base + 0.48 * h / floors, v + 0.015), w * 0.29, h / floors * 0.49,
        0.07, 0x43595d, angle)
      if (detail) {
        b.box(at(u * 0.47 * s, base + 0.55 * h / floors, v + 0.054), w * 0.23, h / floors * 0.25,
          0.018, 0x8ab7b7, angle)
        b.box(at(u * 0.47 * s, base + 0.48 * h / floors, v + 0.071), 0.06, h / floors * 0.48, 0.048, timber, angle)
        b.box(at(u * 0.47 * s, base + 0.21 * h / floors, v + 0.075), w * 0.33, 0.067, 0.22, timber, angle)
        b.box(at(u * s, base + h * 0.5 / floors, 0), 0.05, h * 0.51 / floors, d * 0.37, 0x43595d, angle)
      }
    }
  }
  if (detail) {
    for (const side of [-1, 1]) {
      b.box(at(side * (u - 0.05), h * 0.48, v + 0.04), 0.11, h * 0.96, 0.15, timber, angle)
      for (let x = -u; x < u; x += 0.4) {
        b.rod(at(x, h - 0.102, (v + 0.26) * side), at(x, peak + 0.08, 0), 0.031, tile, 4)
      }
    }
    b.box(at(-u * 0.57, peak - 0.14, -v * 0.4), 0.36, 1.14, 0.38, 0x92694f, angle)
    b.box(at(-u * 0.57, peak + 0.41, -v * 0.4), 0.49, 0.14, 0.5, tile, angle)
    b.box(at(0, 0.15, 0), w + 0.12, 0.3, d + 0.12, 0x90897b, angle)
  }
}

export function street(b: Batch, x: number, y: number, z: number, count: number, detail: boolean) {
  const rng = random(x * 64 + z)
  const walls = [0xe4c492, 0xf6e4bf, 0xecc79a, 0xb8c8b1, 0xecdcb5]
  const roofs = [0x526c75, 0xa85737, 0x536578, 0x577774, 0x596979]
  for (let i = 0; i < count; i++) {
    const cx = x + i * 4.7
    const h = 2.35 + (rng() > 0.55 ? 1.74 : 0) + rng() * 0.52
    house(b, [cx, y, z + rng() * 0.84], 3.1 + rng() * 1.28, h, 3.36, (rng() - 0.5) * 0.26,
      walls[Math.floor(rng() * walls.length)], roofs[Math.floor(rng() * roofs.length)], detail)
    if (rng() > 0.31) tree(b, [cx + 2.15, y, z + 1.92], 0.57 + rng() * 0.63, rng() < 0.4)
  }
}

export function cable(b: Batch, a: Point, end: Point, sag: number, thickness = 0.021) {
  let prev = a
  for (let i = 1; i <= 8; i++) {
    const t = i / 8
    const next: Point = [a[0] + (end[0] - a[0]) * t,
      a[1] + (end[1] - a[1]) * t - 4 * t * (1 - t) * sag,
      a[2] + (end[2] - a[2]) * t]
    b.rod(prev, next, thickness, 0x34494b, 4)
    prev = next
  }
}
