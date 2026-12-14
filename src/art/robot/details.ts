import type { Group } from 'three'
import { flat, front, palette as c, side, type Point, type Rig, type Shell } from './workshop'

// A slanted, condensed set of painted depot numerals. Vector counters keep
// the lettering sharp at close range without a font or texture dependency.
type Loop = [number, number][]
const outer: Loop = [[1.6,0],[4.4,0],[6,1.6],[6,8.4],[4.4,10],[1.6,10],[0,8.4],[0,1.6]]
const counter = (lo: number, hi: number): Loop =>
  [[2.45,lo],[3.55,lo],[4,lo+0.45],[4,hi-0.45],[3.55,hi],[2.45,hi],[2,hi-0.45],[2,lo+0.45]]
const glyphs: Loop[][] = [
  [outer, counter(1.8, 8.2)],
  [[[2.2,0],[4.4,0],[4.4,10],[2.8,10],[0.1,8.2],[0.1,6],[2.2,7.3]]],
  [[[0,0],[6,0],[6,1.9],[2,1.9],[2,2.8],[6,6.1],[6,8.4],[4.4,10],[1.6,10],[0,8.4],[0,6.9],[2,6.9],[2,7.8],[2.4,8.2],[3.6,8.2],[4,7.8],[4,6.9],[0,3.6]]],
  [[[1.6,0],[4.4,0],[6,1.6],[6,4.2],[5.1,5.1],[6,6.1],[6,8.4],[4.4,10],[1.6,10],[0,8.4],[0,7.1],[2,7.1],[2,7.8],[2.4,8.2],[3.6,8.2],[4,7.8],[4,6.4],[3.5,5.9],[1.6,5.9],[1.6,4.2],[3.5,4.2],[4,3.7],[4,2.2],[3.6,1.8],[2.4,1.8],[2,2.2],[2,3],[0,3],[0,1.6]]],
  [[[3.45,0],[5.5,0],[5.5,2],[6.3,2],[6.3,3.9],[5.5,3.9],[5.5,10],[3.4,10],[-0.2,4],[-0.2,2],[3.45,2]],[[1.6,3.9],[3.45,3.9],[3.45,7.1]]],
  [[[1.6,0],[4.4,0],[6,1.6],[6,5],[4.6,6.4],[2.1,6.4],[2.1,8.1],[5.8,8.1],[5.8,10],[0.2,10],[0.2,4.6],[3.55,4.6],[4,4.15],[4,2.2],[3.6,1.8],[2.4,1.8],[2,2.2],[2,3],[0,3],[0,1.6]]],
  [[[1.6,0],[4.4,0],[6,1.6],[6,4.6],[4.6,6],[2,6],[2,7.75],[2.45,8.2],[5.35,8.2],[5.35,10],[1.6,10],[0,8.4],[0,1.6]],counter(1.8,4.3)],
  [[[0.8,0],[3.1,0],[6.3,8.1],[6.3,10],[0,10],[0,7],[2,7],[2,8.1],[4,8.1]]],
  [outer, counter(1.7,4.2),counter(5.8,8.3)],
  [[[0.65,0],[4.4,0],[6,1.6],[6,8.4],[4.4,10],[1.6,10],[0,8.4],[0,5.4],[1.4,4],[4,4],[4,2.25],[3.55,1.8],[0.65,1.8]],counter(5.7,8.2)],
]

export function serial(s: Shell, color: number, number: number, height: number) {
  const digits = String(Math.abs(Math.trunc(number)) % 1000).padStart(2, '0')
  const k = height * 0.1, w = Math.min(1, 2 / digits.length)
  for (let i = 0; i < digits.length; i++) {
    const center = 7.55 * (i - (digits.length - 1) / 2)
    const [outline, ...holes] = glyphs[+digits[i]].map(loop => loop.map(([x, y]): [number, number] =>
      [(x - 3 + center + (y - 5) * 0.11) * k * w, (y - 5) * k]))
    s.mark(color, outline, 0, holes)
  }
}

export function letter(s: Shell, color: number, width: number, wings = true) {
  const paint = (points: Loop) => s.mark(color, points.map(([x, y]) => [x * width, y * width]))
  paint([[-0.5,0.33],[0.5,0.33],[0,-0.025]])
  paint([[-0.5,0.21],[0,-0.145],[0.5,0.21],[0.5,-0.32],[-0.5,-0.32]])
  if (wings) s.pair(() => {
    paint([[0.61,0.23],[1.14,0.23],[1.02,0.08],[0.61,0.08]])
    paint([[0.61,0],[0.95,0],[0.84,-0.14],[0.61,-0.14]])
  })
}

export function bearing(s: Shell, x: number, y: number, z: number, radius: number, color: number) {
  s.at([x,y,z], side, () => {
    s.drum(c.ink, [0,0,0], radius, radius * 0.58, { steps: 16, ink: 0.55 })
    s.drum(color, [0,radius * 0.27,0], radius * 0.83, radius * 0.31, { steps: 16, ink: 0.4 })
    s.drum(c.blue, [0,radius * 0.46,0], radius * 0.45, radius * 0.12, { ...flat })
    s.drum(c.brass, [0,radius * 0.54,0], radius * 0.3, radius * 0.15, { steps: 6, ink: 0 })
  })
}

export function bolt(s: Shell, p: Point, radius = 0.017, color = c.pewter) {
  s.drum(c.ink, p, radius, 0.009, { ...flat, rot: front, steps: 8 })
  s.drum(color, [p[0], p[1], p[2] + 0.005], radius * 0.69, 0.008, { ink: 0, rot: front, steps: 6 })
}

export function eyes(rig: Rig, head: Group, at: Point, spacing: number, height: number, angle: number, color = c.eye) {
  const gaze = rig.part(head, 'まなざし', at, s => {
    s.pair(() => {
      s.at([spacing,0,0], [0,angle,0], () => {
        s.oval(color, [0,0,0], [height * 0.28,height * 0.5,height * 0.12], { ink: 0, gloss: -1, steps: 20 })
        s.oval(c.paper, [-height * 0.045,height * 0.23,height * 0.098],
          [height * 0.125,height * 0.155,height * 0.035], { ink: 0, gloss: -1, steps: 8 })
      })
    })
  })
  return (time: number, turn: number, action: number) => {
    const t = (time + rig.number * 0.37) % 6.8
    const blink = Math.min(Math.abs(t - 2.9), Math.abs(t - 6.05), Math.abs(t - 6.33))
    gaze.scale.y = (0.085 + 0.915 * Math.min(1, blink * 12)) * (1 - 0.24 * action)
    gaze.position.x = at[0] + height * (Math.sin(time * 1.7) * 0.025 + turn * 0.075)
  }
}
