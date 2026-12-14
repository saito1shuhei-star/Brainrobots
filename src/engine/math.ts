export const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v))
export const saturate = (v: number) => clamp(v, 0, 1)
export const unit = (v: number) => clamp(v, -1, 1)
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
export const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / Math.max(1, xs.length)
export const round = (v: number, places = 3) => Number(v.toFixed(places))

// Seeded streams keep paired evaluations independent of animation and drawing rates.
export function random(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let a = Math.imul(state ^ (state >>> 15), 1 | state)
    a = (a + Math.imul(a ^ (a >>> 7), 61 | a)) ^ a
    return ((a ^ (a >>> 14)) >>> 0) / 4294967296
  }
}

export type Planar = { x: number; z: number }
export type Position = Planar & { y: number }
export function limit(x: number, z: number, length = 1): Planar {
  const rate = Math.min(1, length / (Math.hypot(x, z) || 1))
  return { x: x * rate, z: z * rate }
}
