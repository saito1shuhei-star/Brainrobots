import * as THREE from 'three'
import { Batch, canvas, offset, radial, texture, type Point, type SetBuilder } from './build'

const steel = 0x3e5756
const cream = 0xffedbe
const sun = 0xf1b451
const coral = 0xd86543
const mint = 0x579d90

export function spectator(b: Batch, foot: Point, shirt: number, hat: boolean, scale = 1, pose = 0) {
  const p = (x: number, y: number, z: number) => offset(foot, x * scale, y * scale, z * scale)
  const skin = 0xd99c70
  for (const side of [-1, 1]) {
    b.rod(p(side * 0.105, 0.03, 0), p(side * 0.09, 0.45, 0), 0.067 * scale, 0x404d5b, 5)
    b.rod(p(side * 0.16, 0.78, 0), p(side * 0.3, side === pose ? 1.12 : 0.58, 0.13), 0.053 * scale, skin, 5)
  }
  b.column(p(0, 0.39, 0), 0.224 * scale, 0.48 * scale, shirt, 7, 0.195 * scale)
  b.column(p(0, 0.85, 0.014), 0.13 * scale, 0.28 * scale, skin, 7, 0.177 * scale)
  b.column(p(0, 1.057, -0.015), 0.195 * scale, 0.165 * scale, 0x443325, 7, 0.1 * scale)
  if (hat) {
    b.column(p(0, 1.132, 0), 0.34 * scale, 0.052 * scale, 0xe5bd70, 9)
    b.column(p(0, 1.17, 0), 0.187 * scale, 0.123 * scale, 0xffdb89, 9, 0.144 * scale)
    b.column(p(0, 1.18, 0), 0.192 * scale, 0.046 * scale, shirt, 9)
  }
}

export function sign(set: SetBuilder, p: Point, yaw: number, text: string, w: number, h: number, color: string) {
  const c = canvas(512, 128)
  c.fillStyle = color
  c.fillRect(0, 0, 512, 128)
  c.fillStyle = '#fff0cd'
  c.strokeStyle = '#fff0cd'
  c.lineWidth = 4
  c.strokeRect(8, 8, 496, 112)
  c.font = '900 74px "Yu Gothic", "Noto Sans JP", sans-serif'
  c.textAlign = 'center'
  c.fillText(text, 256, 90, 454)
  const mat = new THREE.MeshLambertMaterial({ map: texture(c) })
  const face = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat)
  face.position.set(...p)
  face.rotation.order = 'YXZ'
  face.rotation.y = yaw
  face.rotation.x = -0.22
  face.name = text
  set.root.add(face)
}

function windsock(set: SetBuilder, base: Point) {
  const pole = set.near
  const top = offset(base, 0, 3.27, 0)
  pole.rod(base, top, 0.057, steel, 8, 0.034)
  pole.column(offset(top, 0, -0.02, 0), 0.086, 0.13, sun, 8)
  const sock = new Batch()
  for (const s of [-1, 1]) sock.rod([0, 0, 0], [0.45, s * 0.28, 0], 0.014, cream, 4)
  for (let i = 0; i < 6; i++) {
    const r = 0.31 - i * 0.026
    sock.rod([0.45 + i * 0.34, 0, 0], [0.79 + i * 0.34, 0, 0],
      r, i % 2 ? cream : 0xe56534, 9, r - 0.026)
  }
  const m = set.mesh(sock, 'Windsock')
  m.position.set(...top)
  const fast = set.venue === 'hill'
  const pos = m.geometry.getAttribute('position') as THREE.BufferAttribute
  const initial = pos.array.slice()
  pos.setUsage(THREE.DynamicDrawUsage)
  set.motion.push(time => {
    const t = time * (fast ? 7 : 3.6)
    m.rotation.z = (fast ? -0.06 : -0.28) + Math.sin(t * 0.47) * 0.073
    m.rotation.y = 0.22 + Math.cos(t * 0.23) * 0.2
    for (let i = 0; i < pos.count; i++) {
      const x = initial[3 * i]
      pos.setY(i, initial[3 * i + 1] + Math.sin(x * 4 - t) * x * 0.038)
      pos.setZ(i, initial[3 * i + 2] + Math.cos(x * 3 - t) * x * 0.048)
    }
    pos.needsUpdate = true
  })
}

// Small festival pennants around the rear arc. Only their free corners move.
export function festival(set: SetBuilder) {
  const b = set.near, pennants = new Batch()
  const colors = [coral, cream, mint, sun, 0xa8d0cd]
  const hill = set.venue === 'hill'
  const pipe = hill ? 0x896849 : set.venue === 'yard' ? 0xcc9442 : 0xeee1b5
  for (const sign of [-1, 1]) {
    const at = (a: number, y: number) => radial(11.19, y, Math.PI + sign * a)
    for (let i = 0; i <= 8; i++) {
      const a = 0.2 + i * 0.12
      const tall = i === 1 || i === 4 || i === 7
      b.column(at(a, 0.03), 0.084, tall ? 1.67 : 0.73, pipe, 7, 0.059)
      b.column(at(a, 0.06), 0.139, 0.15, steel, 7)
      if (tall) b.column(at(a, 1.69), 0.091, 0.083, sun, 7)
      if (i === 8) continue
      for (const y of [0.38, 0.71]) b.rod(at(a, y), at(a + 0.12, y), 0.027, pipe, 5)
    }
    for (let row = 0; row < 2; row++) {
      const start = 0.32 + row * 0.36
      const line = (n: number) => at(start + 0.36 * n, 1.62 - 0.22 * Math.sin(n * Math.PI))
      for (let j = 0; j < 8; j++) {
        const a = line(j / 8), d = line((j + 1) / 8)
        b.rod(a, d, 0.012, steel, 4)
        pennants.tri(line((j + 0.07) / 8), line((j + 0.93) / 8),
          offset(line((j + 0.5) / 8), 0.16, -0.47, 0.025), colors[(j + row * 3) % colors.length])
      }
    }
  }
  const cloth = set.mesh(pennants, 'Cup pennants')
  const p = cloth.geometry.getAttribute('position') as THREE.BufferAttribute
  const from = p.array.slice()
  p.setUsage(THREE.DynamicDrawUsage)
  set.motion.push(t => {
    const seconds = t * (hill ? 8 : 4)
    for (let i = 2; i < p.count; i += 3) {
      const wave = Math.sin(seconds - 2.1 * from[3 * i])
      p.setXYZ(i, from[3 * i] + 0.07 * wave + (hill ? 0.18 : 0),
        from[3 * i + 1] + 0.053 * wave + (hill ? 0.15 : 0),
        from[3 * i + 2] + 0.13 * Math.cos(seconds * 1.12 + i))
    }
    p.needsUpdate = true
  })
  windsock(set, radial(11.2, 0.036, Math.PI - 1.157))
}

export function gulls(set: SetBuilder) {
  const birds = new Batch()
  for (const [x, y, z, size] of [[0, 0, 0, 1.1], [2.6, 0.9, -2, 0.86], [4.4, 0.25, 0.9, 0.75]]) {
    for (const side of [1, -1]) {
      birds.quad([x, y, z + 0.1], [x, y, z - 0.1],
        [x + 0.42 * size * side, y + 0.21, z], [x + 0.42 * size * side, y + 0.21, z + 0.16], 0xfff9e8)
      birds.tri([x + 0.42 * size * side, y + 0.21, z], [x + 0.42 * size * side, y + 0.21, z + 0.16],
        [x + 0.8 * size * side, y + 0.04, z + 0.25], 0xe8ebe4)
    }
  }
  const flock = set.mesh(birds, 'Gulls', set.unlit)
  set.motion.push(t => {
    flock.position.set(14 * Math.cos(t * 0.13), 3.1 + Math.sin(t * 0.68), -19 + Math.sin(0.13 * t) * 5)
    flock.rotation.y = -t * 0.13
    flock.rotation.z = 0.15 * Math.sin(t * 1.2)
  })
}
