import * as THREE from 'three'

export type Point = [number, number, number]
export type Venue = 'pier' | 'hill' | 'yard'
export const TAU = 2 * Math.PI

// Repeatable brush marks and scenery, including after changing venues.
export function random(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

export function radial(radius: number, y: number, a: number): Point {
  return [Math.sin(a) * radius, y, Math.cos(a) * radius]
}

export function offset(p: Point, x: number, y: number, z: number, angle = 0): Point {
  const c = Math.cos(angle), s = Math.sin(angle)
  return [p[0] + c * x + s * z, p[1] + y, p[2] + c * z - s * x]
}

// Geometry is assembled directly into a small number of indexed, vertex-
// coloured batches. A colour change, e.g. a painted roof, costs no draw call.
export class Batch {
  private readonly xyz: number[] = []
  private readonly rgb: number[] = []
  private readonly indices: number[] = []
  private readonly ink = new THREE.Color()

  get empty() { return this.xyz.length === 0 }

  private vertex(p: Point, light: number) {
    this.xyz.push(...p)
    this.rgb.push(this.ink.r * light, this.ink.g * light, this.ink.b * light)
  }

  tri(a: Point, b: Point, c: Point, color: number, shade = 1) {
    const i = this.xyz.length / 3
    this.ink.setHex(color)
    this.vertex(a, shade)
    this.vertex(b, shade)
    this.vertex(c, 1)
    this.indices.push(i, i + 1, i + 2)
  }

  quad(a: Point, b: Point, c: Point, d: Point, color: number, shade = 1) {
    const i = this.xyz.length / 3
    this.ink.setHex(color)
    this.vertex(a, shade)
    this.vertex(b, shade)
    this.vertex(c, 1)
    this.vertex(d, 1)
    this.indices.push(i, i + 1, i + 2, i, i + 2, i + 3)
  }

  box([x, y, z]: Point, w: number, h: number, d: number, color: number, angle = 0) {
    const a: Point = [x, y - h / 2, z]
    const u = w / 2, v = d / 2
    const bottom = [offset(a, -u, 0, -v, angle), offset(a, -u, 0, v, angle),
      offset(a, u, 0, v, angle), offset(a, u, 0, -v, angle)]
    const top = bottom.map(([px, py, pz]): Point => [px, py + h, pz])
    this.quad(top[0], top[1], top[2], top[3], color)
    this.quad(bottom[3], bottom[2], bottom[1], bottom[0], color, 0.8)
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4
      this.quad(bottom[i], bottom[j], top[j], top[i], color, 0.8)
    }
  }

  // A tapered pole, pipe, mast or beam in an arbitrary direction.
  rod(a: Point, b: Point, radius: number, color: number, sides = 6, end = radius) {
    const ax = b[0] - a[0], ay = b[1] - a[1], az = b[2] - a[2]
    const length = Math.hypot(ax, ay, az)
    if (length < 0.0001) return
    const h = Math.hypot(ax, az)
    const ux = h ? az / h : 1, uz = h ? -ax / h : 0
    const vx = ay * uz / length, vy = h / length, vz = -ay * ux / length
    const lo: Point[] = [], hi: Point[] = []
    for (let i = 0; i < sides; i++) {
      const t = TAU * i / sides
      const c = Math.cos(t), s = Math.sin(t)
      const x = ux * c + vx * s, y = vy * s, z = uz * c + vz * s
      lo.push([a[0] + x * radius, a[1] + y * radius, a[2] + z * radius])
      hi.push([b[0] + x * end, b[1] + y * end, b[2] + z * end])
    }
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides
      if (end) {
        this.quad(lo[i], lo[j], hi[j], hi[i], color, 0.83)
        if (i > 0 && j > 0) this.tri(hi[0], hi[i], hi[j], color)
      } else this.tri(lo[i], lo[j], b, color, 0.68)
      if (i > 0 && j > 0) this.tri(lo[0], lo[j], lo[i], color)
    }
  }

  column([x, y, z]: Point, r: number, h: number, color: number, sides = 12, top = r) {
    this.rod([x, y, z], [x, y + h, z], r, color, sides, top)
  }

  // Horizontal ellipse, useful for small pools of contact shade.
  oval([x, y, z]: Point, w: number, d: number, color: number, sides = 10) {
    let prev: Point = [x, y, z + d]
    for (let i = 1; i <= sides; i++) {
      const angle = TAU * i / sides
      const next: Point = [x + w * Math.sin(angle), y, z + d * Math.cos(angle)]
      this.tri([x, y, z], prev, next, color)
      prev = next
    }
  }

  geometry() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.xyz, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.rgb, 3))
    g.setIndex(this.indices)
    g.computeVertexNormals()
    return g
  }
}

export function canvas(width: number, height = width) {
  const sheet = document.createElement('canvas')
  sheet.width = width
  sheet.height = height
  return sheet.getContext('2d')!
}

export function texture(ctx: CanvasRenderingContext2D) {
  const map = new THREE.CanvasTexture(ctx.canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 4
  return map
}

export class SetBuilder {
  readonly root = new THREE.Group()
  readonly near = new Batch()
  readonly far = new Batch()
  readonly lights = new Batch()
  readonly motion: ((seconds: number) => void)[] = []
  readonly lit = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })
  readonly unlit = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })

  constructor(readonly venue: Venue) {
    this.root.name = 'Nagiura / ' + venue
  }

  mesh(batch: Batch, name: string, material: THREE.Material = this.lit, shadows = false) {
    const m = new THREE.Mesh(batch.geometry(), material)
    m.name = name
    m.castShadow = shadows
    m.receiveShadow = shadows
    this.root.add(m)
    return m
  }

  finish() {
    if (!this.near.empty) this.mesh(this.near, 'Apron', this.lit, true)
    if (!this.far.empty) this.mesh(this.far, 'Coast')
    if (!this.lights.empty) this.mesh(this.lights, 'Lamps', this.unlit)
    const { root, motion } = this
    const update = (seconds: number) => {
      for (const f of motion) f(seconds)
    }
    update(0)
    return {
      root, update,
      dispose() {
        const materials = new Set<THREE.Material>()
        const maps = new Set<THREE.Texture>()
        root.traverse(o => {
          if (o instanceof THREE.Mesh || o instanceof THREE.LineSegments || o instanceof THREE.Points) {
            o.geometry.dispose()
            for (const m of [o.material].flat()) materials.add(m)
          }
        })
        for (const m of materials) {
          for (const prop of Object.values(m)) if (prop instanceof THREE.Texture) maps.add(prop)
          m.dispose()
        }
        for (const map of maps) map.dispose()
        motion.length = 0
        root.clear()
      },
    }
  }
}
