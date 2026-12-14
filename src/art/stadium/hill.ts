import * as THREE from 'three'
import { Batch, canvas, offset, random, TAU, texture, type Point, type SetBuilder } from './build'
import { spectator } from './festival'
import { mound, type Sea } from './sea'
import { house, tree } from './town'

const oak = 0x85593c
const warm = 0xfef0c6
const blue = 0x336875
const clay = 0xba5e3d

// Broad, level crown above a steep drop to the inland sea.
function elevation(x: number, z: number) {
  const r = Math.hypot(x * 0.93, z)
  const slope = Math.max(0, r - 16.2 + 0.84 * Math.sin(x * 0.45) * Math.cos(z * 0.76))
  return -0.082 - 0.22 * slope ** 2
}

function meadow(set: SetBuilder) {
  const rng = random(212)
  const c = canvas(1024)
  c.translate(512, 512)
  c.scale(1024 / 52, 1024 / 52)
  const light = c.createLinearGradient(-6, -19, 11, 19)
  light.addColorStop(0, '#b9c458')
  light.addColorStop(0.54, '#8eb242')
  light.addColorStop(1, '#7c993f')
  c.fillStyle = light
  c.fillRect(-26, -26, 52, 52)
  for (let i = 0; i < 2300; i++) {
    const x = rng() * 48 - 24, z = rng() * 48 - 24
    c.beginPath()
    c.ellipse(x, z, 0.3 + 1.9 * rng(), 0.15 + 0.67 * rng(), -0.29 + rng() * 0.43, 0, TAU)
    c.fillStyle = i % 2 ? '#437644' : '#eddf72'
    c.globalAlpha = rng() * 0.24
    c.fill()
  }
  c.lineJoin = c.lineCap = 'round'
  for (let i = 0; i < 14; i++) {
    c.strokeStyle = i % 3 ? '#e4ca83' : '#f5dd9c'
    c.globalAlpha = 0.18
    c.lineWidth = 1.5 + 1.1 * rng()
    c.beginPath()
    c.moveTo(0, -10)
    c.bezierCurveTo(-0.32, -14, 2 + rng() * 0.75, -16.75, 7.55, -15.16)
    c.bezierCurveTo(11, -13.8, 10.9, -10.41, 15.18, -8.93)
    c.bezierCurveTo(17.22, -7.76, 15.21, -4.7, 21, -3.51)
    c.moveTo(1.41, -14.42)
    c.bezierCurveTo(-1.6, -14.02, -2.4, -12.63, -7.8, -12.45)
    c.bezierCurveTo(-11.8, -12.45, -12.24, -8.52, -19, -5.35)
    c.stroke()
  }
  for (let i = 0; i < 24000; i++) {
    const x = rng() * 44 - 22, y = rng() * 43 - 22
    c.fillStyle = i % 2 ? '#637e35' : '#fde699'
    c.globalAlpha = 0.14 + 0.34 * rng()
    c.fillRect(x, y, 0.05 + 0.17 * rng(), 0.02 + 0.053 * rng())
  }
  // Broad contact shade around the recessed deck.
  c.globalAlpha = 1
  const shade = c.createRadialGradient(0, 0, 11, 0, 0, 12.55)
  shade.addColorStop(0, '#274c39d9')
  shade.addColorStop(0.45, '#40552d55')
  shade.addColorStop(1, '#3a5e3300')
  c.fillStyle = shade
  c.fillRect(-13, -13, 26, 26)
  const g = new THREE.PlaneGeometry(52, 52, 54, 54).rotateX(-Math.PI / 2)
  const p = g.getAttribute('position')
  for (let i = 0; i < p.count; i++) p.setY(i, Math.max(-9, elevation(p.getX(i), p.getZ(i))))
  g.computeVertexNormals()
  const ground = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: texture(c) }))
  ground.name = 'Sunlit meadow'
  ground.receiveShadow = true
  set.root.add(ground)
}

function windmill(set: SetBuilder) {
  const b = set.near
  const x = -7.05, z = -14.1
  const p = (r: number, y: number, a: number): Point => [x + r * Math.sin(a), y, z + r * Math.cos(a)]
  b.column([x, -0.49, z], 2.22, 1.12, 0x9b8a6e, 16, 2.01)
  b.column([x, 0.61, z], 2.01, 3.88, 0xf9e4b5, 16, 1.32)
  b.column([x, 2.38, z], 1.75, 0.24, 0xe4c591, 16, 1.67)
  b.column([x, 4.38, z], 1.45, 0.28, oak, 16, 1.47)
  b.column([x, 4.62, z], 1.74, 1.49, blue, 16, 0.18)
  b.column([x, 6.08, z], 0.073, 0.69, oak, 7)
  b.tri([x, 6.78, z], [x, 6.35, z], [x + 1.23, 6.53, z], clay)
  for (let i = 0; i < 8; i++) {
    const a = TAU * i / 8
    if (i === 0) {
      b.box(p(1.95, 0.77, a), 0.86, 1.72, 0.26, oak)
      b.box(p(2.12, 1.62, a), 1.06, 0.127, 0.47, blue)
      b.box(p(2.1, 0.71, a), 0.07, 1.51, 0.057, 0xb2804b)
    } else {
      b.box(p(1.85, 1.52, a), 0.38, 0.72, 0.12, blue, a)
      b.box(p(1.87, 1.16, a), 0.5, 0.1, 0.26, oak, a)
    }
    b.box(p(1.56, 3.2, a), 0.31, 0.54, 0.12, blue, a)
    b.rod(p(1.72, 4.65, a), p(0.16, 6.11, a), 0.047, 0x557674, 5)
  }

  const rotor = new Batch()
  for (let n = 0; n < 4; n++) {
    const a = n * TAU / 4
    const corner = (r: number, side: number, d: number): Point =>
      [r * Math.cos(a) - side * Math.sin(a), r * Math.sin(a) + side * Math.cos(a), d]
    rotor.rod(corner(0, 0, 0), corner(3.37, 0, 0), 0.095, oak, 7, 0.063)
    // Cloth sails stretched over the wooden ribs of a four-arm smock mill.
    for (let i = 0; i < 7; i++) {
      const r = 0.84 + i * 0.345, w = 0.36 + i * 0.049
      rotor.quad(corner(r, 0, 0), corner(r + 0.345, 0, 0),
        corner(r + 0.345, w + 0.049, -0.14), corner(r, w, -0.14), i === 5 ? clay : warm)
      rotor.rod(corner(r, -0.054, 0.05), corner(r, w + 0.08, -0.09), 0.029, 0xad8257, 4)
    }
    rotor.rod(corner(0.84, 0.36, -0.14), corner(3.26, 0.704, -0.14), 0.038, oak, 4)
    rotor.rod(corner(3.26, 0, 0.03), corner(3.26, 0.704, -0.14), 0.04, oak, 4)
  }
  rotor.rod([0, 0, -1.49], [0, 0, 0.29], 0.33, 0x714332, 12, 0.24)
  rotor.rod([0, 0, 0.283], [0, 0, 0.38], 0.15, 0xe8a743, 9)
  const sails = set.mesh(rotor, 'Sailcloth rotor', set.lit, true)
  sails.position.set(x, 4.2, z + 2.31)
  sails.rotation.order = 'YXZ'
  sails.rotation.x = -0.12
  set.motion.push(t => { sails.rotation.z = -t * 0.86 - 0.39 })
}

// Smaller white turbines on the far headland give a scale to the old mill.
function turbines(set: SetBuilder, water: Sea) {
  const b = set.far
  for (const [x, z, height, scale] of [[17, -29, -2.65, 1.14], [24, -30, -3.7, 0.97], [-25, -27, -3.1, 1]]) {
    mound(b, [x, water.y - 0.35, z], 6, height - water.y + 0.66, 4.9, 0x719850, 11)
    b.column([x, height - 1, z], 0.28 * scale, 5.62 * scale, 0xf6efcd, 8, 0.13 * scale)
    const blades = new Batch()
    for (let i = 0; i < 3; i++) {
      const a = i * TAU / 3
      blades.tri([0, 0, 0], [Math.sin(a) * 2.71, Math.cos(a) * 2.71, 0],
        [Math.sin(a + 0.36) * 0.72, Math.cos(a + 0.36) * 0.72, 0], 0xfffbe1)
    }
    blades.rod([0, 0, -0.63], [0, 0, 0.2], 0.21, warm, 8, 0.15)
    const turbine = set.mesh(blades, 'Headland turbine')
    turbine.position.set(x, height - 1 + 5.62 * scale, z + 0.39)
    turbine.scale.setScalar(scale)
    set.motion.push(t => { turbine.rotation.z = x - 1.21 * t / scale })
  }
}

function flowers(set: SetBuilder) {
  const rng = random(183)
  const b = set.far, grass = new Batch()
  const stems = [0x588b39, 0x789e3c, 0xb6c751, 0xe3db72]
  for (let i = 0; i < 2400; i++) {
    const t = rng() * TAU, r = 11.57 + rng() * 6.1
    const x = Math.sin(t) * r, z = Math.cos(t) * r
    // Keep the central path and the foot of the windmill free of stalks.
    if (z < -10.8 && x > -1.7 && x < 2.9 || z < -12 && x < -5.4 && x > -9) continue
    const y = elevation(x, z) - 0.017
    if (y < -0.6) continue
    const h = 0.104 + rng() ** 2 * 0.253
    const leaf = stems[Math.floor(rng() * stems.length)]
    grass.tri([x - 0.05, y, z], [x + 0.05, y, z], [x + h * 0.58, y + h, z - 0.083], leaf, 0.48)
    if (i % 5 === 0) {
      const petal = i % 9 === 0 ? 0xee8d49 : i % 3 ? 0xfff9da : 0xf5ce3d
      b.tri([x, y + h * 0.86, z], [x + 0.17, y + h * 0.72, z], [x + 0.1, y + h, z - 0.11], petal)
    }
  }
  const patch = set.mesh(grass, 'Wind in grass')
  const p = patch.geometry.getAttribute('position') as THREE.BufferAttribute
  const base = p.array.slice()
  p.setUsage(THREE.DynamicDrawUsage)
  set.motion.push(t => {
    for (let i = 2; i < p.count; i += 3) {
      const x = base[i * 3], z = base[i * 3 + 2]
      p.setX(i, x + 0.083 * Math.sin(6.7 * t - x * 1.8 + z * 0.65))
    }
    p.needsUpdate = true
  })
}

function teaGarden(set: SetBuilder) {
  const b = set.near
  house(b, [11.89, -0.42, -10.62], 4.79, 3.23, 3.85, -0.43, 0xffedc7, clay, true)
  for (const [x, z, size] of [[-15.8, -8.4, 1.52], [-13.39, -9.5, 1.06], [-16.19, -2.31, 1.27],
    [15.62, -5.3, 1.35], [13.92, -6.89, 0.87], [7.48, -14.73, 1.21], [-10.95, -12.38, 1.15]]) {
    tree(b, [x, elevation(x, z) - 0.21, z], size, x > 6)
  }
  for (const [x, z] of [[4.29, -13.69], [7.12, -12.18]]) {
    b.column([x, -0.16, z], 0.059, 2.39, oak, 6)
    b.column([x, 0.53, z], 0.73, 0.09, 0xc58e54, 10)
    for (let i = 0; i < 12; i++) {
      const rim = (a: number): Point => [x + 1.29 * Math.cos(a), 1.9, z + 1.29 * Math.sin(a)]
      const a = rim(i * TAU / 12), u = rim((i + 1) * TAU / 12)
      const col = i % 2 ? warm : 0xdd8441
      b.tri(a, u, [x, 2.47, z], col)
      b.quad(offset(a, 0, -0.133, 0), offset(u, 0, -0.133, 0), u, a, col)
    }
    for (const s of [-1, 1]) {
      b.box([x + s * 0.89, 0.36, z], 0.33, 0.106, 1.04, 0xaf673d)
      for (const v of [-1, 1]) b.column([x + s * 0.89, -0.21, z + v * 0.39], 0.071, 0.52, oak, 5)
    }
  }
  for (const [i, x] of [-11.15, -10.36, -4.58, -3.84, -1.63, 0.28, 0.93, 2.11, 3.48, 8.86, 9.5].entries()) {
    const z = -Math.sqrt(12.24 ** 2 - x ** 2) - 0.41 * (i % 3)
    spectator(b, [x, elevation(x, z), z], [clay, blue, 0xf3af3e, warm][i % 4], i % 3 !== 2, 0.89 + i % 2 * 0.26, i % 2)
  }
  // Post-and-rail fence tracing the crest.
  for (let i = 0; i < 24; i++) {
    const at = (n: number, h: number): Point => {
      const a = TAU * n / 48
      const x = 16.6 * Math.cos(a), z = -15.86 * Math.sin(a)
      return [x, elevation(x, z) + h, z]
    }
    b.rod(at(i, -0.29), at(i, 0.78), 0.085, oak, 5)
    for (const h of [0.21, 0.58]) b.rod(at(i, h), at(i + 1, h), 0.068, 0xdab379, 5)
  }
}

export function hill(set: SetBuilder, water: Sea) {
  meadow(set)
  flowers(set)
  teaGarden(set)
  windmill(set)
  turbines(set, water)
  const b = set.far
  for (let i = 0; i < 3; i++) {
    const x = 13.3 + i * 3.55
    mound(b, [x, water.y - 0.32, -25.7], 3.6, 2.4, 3.3, 0x91a269)
    house(b, [x, -6.71, -25.43], 2.84, 2.17 + i % 2, 2.35, -0.2, 0xe9ddad, i === 1 ? clay : blue)
  }
  for (let i = 0; i < 18; i++) {
    const x = -19 + i * 2.34
    const z = -18.5 + 0.023 * x * x
    mound(b, [x, -7.9, z], 3.61, 5.91, 2.89, i % 2 ? 0x799946 : 0x5e8c53)
  }
}
