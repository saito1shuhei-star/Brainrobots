import { clamp, lerp, type Position } from '../engine/math'
import { HZ } from '../engine/dynamics'
import type { Frame } from '../engine/match'

// One orthographic projection for the renderer, the touch map and the 2D edition.
export const pitch = Math.atan2(22.86, 20)
export const depth = Math.sin(pitch)
export const height = Math.cos(pitch)
const vertical = (p: Position) => p.z * depth - p.y * height

export function framing() {
  let centerX = 0, centerY = 0, scale = 0, last = -1, width = 0, heightPx = 0
  return (f: Frame, w: number, h: number, follow: boolean) => {
    const base = Math.min(w / 22.8, h / 18.4)
    const focal = [...f.units, f.goal]
    const left = Math.min(...focal.map(p => p.x)), right = Math.max(...focal.map(p => p.x))
    const top = Math.min(...focal.map(vertical)) - 2.2
    const bottom = Math.max(...focal.map(p => p.z * depth)) + 1
    const portrait = w < h
    const target = follow ? Math.max(base, Math.min(
      w / (right - left + 4.5), h / (bottom - top + 2.7), base * (portrait ? 2.55 : 1.85),
    )) : base
    const elapsed = (f.tick - last) / HZ
    // A seek or resize must settle immediately even when the film is paused.
    const jump = !scale || w !== width || h !== heightPx || elapsed <= 0 || elapsed > 0.2
    const k = jump ? 1 : 1 - Math.exp(-elapsed * 7)
    centerX = lerp(centerX, follow ? (left + right) / 2 : 0, k)
    centerY = lerp(centerY, follow ? (top + bottom) / 2 : -0.74 * height, k)
    const zoom = jump ? 1 : 1 - Math.exp(-elapsed * (target < scale ? 10 : 2.9))
    scale = lerp(scale, target, zoom)
    // Bound camera lag so a new beacon cannot disappear beyond the edge.
    if (follow) {
      scale = Math.min(scale, w / (right - left + 2.8), h / (bottom - top + 0.6))
      const dx = w / (2 * scale) - 1.4, dy = h / (2 * scale) - 0.3
      centerX = clamp(centerX, right - dx, left + dx)
      centerY = clamp(centerY, bottom - dy, top + dy)
    }
    width = w; heightPx = h; last = f.tick
    return { scale, centerX, centerY }
  }
}

export function onCourt(x: number, z: number) {
  const length = Math.max(1, Math.hypot(x, z) / 9.3)
  return { x: x / length, z: z / length }
}
