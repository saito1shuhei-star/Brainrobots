import * as THREE from 'three'
import { random, TAU, type SetBuilder } from './build'

// Paint the broken, vertical reflections from the quay lights into the
// enamel, then use the same positions for the expanding rings in the rain.
const pools = [
  [-6.57, -4.59, 1.77, 0.8, 1], [-3.92, -6.38, 1.06, 1.03, 0], [0.63, -5.44, 1.79, 0.38, 0],
  [4.17, -6.38, 1.27, 1.39, 1], [7.82, -2.68, 1.32, 1.22, 1], [5.56, 1.2, 1.46, 0.41, 0],
  [7.25, 3.88, 1.09, 0.81, 0], [2.6, 5.65, 1.73, 0.54, 0], [-4.73, 4.1, 2.31, 0.76, 0],
  [-2.93, 6.8, 1.41, 0.33, 0], [-7.58, 1.88, 1.5, 0.38, 0], [-5.42, -0.73, 1.34, 0.52, 0],
]

export function wetPaint(c: CanvasRenderingContext2D) {
  const rng = random(8214)
  for (const [x, z, w, d, amber] of pools) {
    c.save()
    c.translate(x, z)
    c.scale(w, d)
    c.beginPath()
    for (let i = 0; i < 70; i++) {
      const a = TAU * i / 70
      const r = 0.86 + 0.119 * Math.sin(5 * a + x) + 0.079 * Math.cos(8 * a + z) + 0.1 * rng()
      c.lineTo(r * Math.cos(a), r * Math.sin(a))
    }
    c.closePath()
    const sky = c.createLinearGradient(0, -1, 0, 0.92)
    sky.addColorStop(0, '#365c74')
    sky.addColorStop(0.62, '#a9cbd3')
    sky.addColorStop(1, '#deeeef')
    c.globalAlpha = 0.51
    c.fillStyle = sky
    c.fill()
    c.clip()
    for (let i = 0; i < 39; i++) {
      const y = rng() * 2 - 1
      c.fillStyle = i % 4 ? '#d9eef1' : '#284554'
      c.globalAlpha = rng() * 0.33
      c.fillRect(rng() * 2 - 1.12, y, rng() * 0.5, 0.011 + 0.043 * rng())
    }
    if (amber) {
      const shine = c.createLinearGradient(-0.41, 0, 0.41, 0)
      shine.addColorStop(0, '#ffb85300')
      shine.addColorStop(0.5, '#ffce6ec9')
      shine.addColorStop(1, '#ffcf7000')
      c.globalAlpha = 0.42
      c.fillStyle = shine
      c.fillRect(-0.51, -1, 1.02, 2)
      for (let i = 0; i < 29; i++) {
        c.fillStyle = i % 3 ? '#ffda83' : '#fff2af'
        c.globalAlpha = rng() * 0.78
        c.fillRect((rng() - 0.5) * 0.34 - 0.087, rng() * 2 - 1, rng() * 0.31, 0.042)
      }
    }
    c.restore()
  }
}

// Small rain strokes and rings use a single streaming line buffer.
export function drizzle(set: SetBuilder) {
  const rng = random(9413)
  const drops = Array.from({ length: 860 }, () => ({
    x: (rng() - 0.5) * 51, z: rng() * 39 - 27, start: rng() * 14, speed: 6.8 + 2.9 * rng(), size: 0.17 + rng() * 0.31,
  }))
  const ripples = Array.from({ length: 48 }, (_, i) => {
    const [x, z, w, d] = pools[i % pools.length]
    return { x: x + (rng() - 0.5) * w, z: z + (rng() - 0.5) * d, phase: rng(), speed: 0.68 + rng() * 0.43 }
  })
  const sides = 12
  const n = (drops.length + ripples.length * sides) * 2
  const pos = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage)
  const colors = new THREE.BufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage)
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', pos)
  g.setAttribute('color', colors)
  const lines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({
    transparent: true, vertexColors: true, depthWrite: false,
  }))
  lines.name = 'Drizzle and ripples'
  lines.frustumCulled = false
  set.root.add(lines)
  for (let i = 0; i < n; i++) colors.setXYZW(i, 0.82, 0.95, 1, i % 2 ? 0.057 : 0.44)
  const sines = Array.from({ length: sides + 1 }, (_, i) => Math.sin(TAU * i / sides))
  const cosines = Array.from({ length: sides + 1 }, (_, i) => Math.cos(TAU * i / sides))
  set.motion.push(t => {
    let i = 0
    for (const drop of drops) {
      const y = 13.96 - (drop.start + t * drop.speed) % 14
      const x = drop.x - 0.285 * y
      pos.setXYZ(i++, x, y, drop.z)
      pos.setXYZ(i++, x - 0.285 * drop.size, y + drop.size, drop.z - 0.08 * drop.size)
    }
    for (const { x, z, phase, speed } of ripples) {
      const f = (t * speed + phase) % 1
      const r = f * 0.31
      const alpha = 0.55 * (1 - f) * (1 - f)
      for (let j = 0; j < sides; j++) {
        colors.setW(i, alpha)
        pos.setXYZ(i++, x + sines[j] * r, 0.008, z + cosines[j] * r)
        colors.setW(i, alpha)
        pos.setXYZ(i++, x + sines[j + 1] * r, 0.008, z + cosines[j + 1] * r)
      }
    }
    pos.needsUpdate = colors.needsUpdate = true
  })
}
