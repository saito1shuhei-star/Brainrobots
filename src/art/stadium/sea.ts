import * as THREE from 'three'
import { canvas, random, TAU, texture, type Point, type SetBuilder } from './build'

// The shallows are painted in world coordinates. Reflections and contact
// shadows can be stamped underneath each pier without a second scene render.
export function sea(set: SetBuilder) {
  const wet = set.venue === 'yard'
  const y = set.venue === 'hill' ? -7.6 : -1.25
  const rng = random(6927)
  const ctx = canvas(1024)
  ctx.translate(512, 368)
  ctx.scale(8, 8)
  const deep = wet ? '#4d6975' : '#398ba6'
  const water = ctx.createLinearGradient(0, -55, 0, 22)
  water.addColorStop(0, wet ? '#73929c' : '#609fb1')
  water.addColorStop(0.53, deep)
  water.addColorStop(0.83, wet ? '#658e91' : '#39b8b1')
  water.addColorStop(1, wet ? '#3d6271' : '#2a90a2')
  ctx.fillStyle = water
  ctx.fillRect(-64, -46, 128, 128)

  function stain(x: number, z: number, w: number, d: number, color: string, alpha: number, rotation = 0) {
    ctx.save()
    ctx.translate(x, z)
    ctx.rotate(rotation)
    ctx.scale(w, d)
    ctx.beginPath()
    for (let i = 0; i < 60; i++) {
      const t = i / 60 * TAU
      const r = 1 + 0.035 * Math.sin(t * 8) + 0.055 * rng()
      ctx.lineTo(r * Math.cos(t), r * Math.sin(t))
    }
    ctx.closePath()
    ctx.globalAlpha = alpha
    ctx.fillStyle = color
    ctx.fill()
    ctx.restore()
  }

  for (let i = 0; i < 450; i++) {
    const x = 112 * rng() - 56, z = 82 * rng() - 51
    stain(x, z, rng() * 9 + 1, 0.15 + rng() * 3.6, rng() > 0.45 ? '#adf4da' : '#175573', rng() * 0.13, rng() * 0.4 - 0.2)
  }
  const shade = (x: number, z: number, w: number, d: number, angle = 0) => {
    stain(x, z, w * 1.1, d * 1.1, '#154456', 0.22, angle)
    stain(x + 0.14, z + 0.11, w, d, '#0b3643', 0.54, angle)
  }
  if (set.venue !== 'hill') {
    shade(0.38, -0.02, 11.65, 11.61)
    stain(-0.5, -0.2, 11.42, 11.43, '#113b4d', 0.54)
  }
  const map = texture(ctx)
  map.repeat.set(2, 2)
  map.offset.set(-0.5, -0.5)
  const surface = new THREE.Mesh(new THREE.PlaneGeometry(256, 256).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map }))
  surface.name = 'Inland sea'
  surface.position.set(0, y, 18)
  set.root.add(surface)

  function glimmer() {
    // Low, broken strokes like dry brush on paper. A smaller set shimmers
    // independently. All their vertices are reused by the animation.
    for (let i = 0; i < 8800; i++) {
      const x = (rng() - 0.5) * 98, z = (rng() - 0.65) * 72
      ctx.fillStyle = rng() > 0.28 ? '#e8fff2' : '#133e5b'
      ctx.globalAlpha = rng() * (wet ? 0.17 : 0.29)
      ctx.fillRect(x, z, 0.17 + rng() ** 3 * 2.15, 0.035 + rng() ** 4 * 0.18)
    }
    const count = 530
    const positions = new Float32Array(count * 12)
    const index: number[] = []
    const flecks: { x: number, z: number, size: number, phase: number }[] = []
    for (let i = 0; i < count; i++) {
      const x = (rng() - 0.5) * 68, z = -37 + rng() * 54
      const size = 0.08 + rng() ** 2 * 0.48
      flecks.push({ x, z, size, phase: rng() * TAU })
      const j = i * 4
      index.push(j, j + 1, j + 2, j, j + 2, j + 3)
    }
    const g = new THREE.BufferGeometry()
    const pos = new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage)
    g.setAttribute('position', pos)
    g.setIndex(index)
    const sparkles = new THREE.Mesh(g, new THREE.MeshBasicMaterial({
      color: 0xf2fff3, opacity: wet ? 0.36 : 0.8, transparent: true, depthWrite: false,
    }))
    sparkles.name = 'Wind on water'
    sparkles.frustumCulled = false
    set.root.add(sparkles)
    set.motion.push(t => {
      for (let i = 0; i < count; i++) {
        const { x, z, phase, size } = flecks[i]
        const a = t * (1.4 + size) + phase
        const u = x + 0.34 * Math.sin(a * 0.5)
        const r = size * (0.55 + 0.45 * Math.cos(a))
        const j = i * 4
        pos.setXYZ(j, u - r, y + 0.022, z)
        pos.setXYZ(j + 1, u, y + 0.022, z + r * 0.134)
        pos.setXYZ(j + 2, u + r, y + 0.022, z)
        pos.setXYZ(j + 3, u, y + 0.022, z - r * 0.16)
      }
      pos.needsUpdate = true
    })
  }
  return { y, shade, stain, glimmer }
}

export type Sea = ReturnType<typeof sea>

// Irregular faceted masses with a darker skirt, used for rock and foliage.
export function mound(b: SetBuilder['far'], p: Point, w: number, h: number, d: number,
  color: number, sides = 8, taper = 0.61) {
  const [x, y, z] = p
  const bottom: Point[] = [], rim: Point[] = []
  for (let i = 0; i < sides; i++) {
    const a = TAU * i / sides
    const s = Math.sin(a) * w, c = Math.cos(a) * d
    const f = 0.92 + 0.09 * Math.cos(5 * a + x)
    bottom.push([x + s * f, y, z + c * f])
    rim.push([x + s * taper * f, y + h * (0.63 + 0.09 * Math.sin(a * 3 + z)), z + c * taper * f])
  }
  const tip: Point = [x - w * 0.12, y + h, z + d * 0.07]
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides
    b.quad(bottom[i], bottom[j], rim[j], rim[i], color, 0.62)
    b.tri(rim[i], rim[j], tip, color)
  }
}

export function islands(set: SetBuilder, water: Sea) {
  const b = set.far, rng = random(537)
  const hill = set.venue === 'hill', grey = set.venue === 'yard'
  for (let i = 0; i < 14; i++) {
    const x = (i - 7) * 14, z = -58 - 7 * Math.sin(i * 1.2)
    const h = 6 + 12 * rng()
    mound(b, [x, water.y - 0.5, z], 20, h, 12, grey ? 0x81999d : 0x7ca8a3, 12, 0.52)
  }
  for (const [x, z, w, d, h] of [
    [-38, -29, 17, 10, 9], [-20, -41, 14, 8, 6], [6, -37, 9, 6, 4],
    [17, -42, 14, 8, 9], [38, -30, 13, 11, 7], [-46, 0, 12, 14, 8], [50, -5, 16, 12, 6],
  ]) {
    const y = water.y
    water.stain(x, z, w * 1.21, d * 1.2, grey ? '#8babaa' : '#64ded0', 0.39)
    mound(b, [x, y - 0.3, z], w, 1.35, d, grey ? 0x8d9893 : 0xd6c99d, 13, 0.83)
    mound(b, [x, y, z], w * 0.94, h, d * 0.92, grey ? 0x5d7d7f : 0x609682, 13)
    for (let j = 0; j < 6; j++) {
      const a = j * TAU / 6
      mound(b, [x + w * 0.53 * Math.cos(a), y + 0.12, z + d * 0.48 * Math.sin(a)],
        w * 0.36, h * (0.34 + 0.48 * rng()), d * 0.39, grey ? 0x668988 : hill ? 0x649581 : 0x709c76)
    }
  }
}
