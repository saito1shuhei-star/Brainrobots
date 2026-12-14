import * as THREE from 'three'
import type { Paint } from '../robots'

export type Point = [number, number, number]
export type Station = [y: number, rx: number, rz: number, z?: number, x?: number]
type Finish = {
  rot?: Point
  gloss?: number
  ink?: number
  steps?: number
  round?: number
  warp?: (point: THREE.Vector3) => void
}
export const halfPi = Math.PI / 2
export const front: Point = [halfPi, 0, 0]
export const side: Point = [0, 0, -halfPi]
export const sides = [-1, 1] as const
export const flat = { ink: 0, gloss: 0 }
export const palette = {
  ivory: 0xffefd1, paper: 0xfff9df, shade: 0xccbda3, tan: 0xa1876a,
  ink: 0x202432, tyre: 0x383643, rubber: 0x414050, blue: 0x334757,
  steel: 0x607681, pewter: 0x91a29e, nickel: 0xc7d2c7, brass: 0xe7a04d,
  copper: 0xa65b3a, gold: 0xffc34d, leather: 0x915037, stitch: 0xf0bd7b,
  glass: 0x152538, reflection: 0x43586b, eye: 0xffe594,
}

const finishes = {
  vermilion: { paint: 0xe94a32, trim: 0xac3028, light: 0xff7c4a },
  marine: { paint: 0x167c9f, trim: 0x255476, light: 0x49b7c8 },
  honey: { paint: 0xf2a52c, trim: 0xc0612b, light: 0xffd762 },
  sage: { paint: 0x649977, trim: 0x365f58, light: 0xa1ca8e },
}

// Retain Three's light, shadow and fog uniforms. Only the response to each
// direct light changes. The second channel controls the pen width per panel.
function enamel() {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true })
  material.onBeforeCompile = shader => {
    shader.vertexShader = 'attribute vec2 finish; varying float vGlaze;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlaze = finish.x;')
    const lighting = THREE.ShaderChunk.lights_lambert_pars_fragment
      .replace('vec3 irradiance = dotNL * directLight.color;', `
        float lit = dot(geometryNormal, directLight.direction);
        float band = 0.19 * dotNL + 0.39 * smoothstep(-0.055, 0.055, lit)
                   + 0.27 * smoothstep(0.43, 0.53, lit) + 0.15 * smoothstep(0.79, 0.86, lit);
        vec3 irradiance = band * directLight.color;
        float sheen = dot(geometryNormal, normalize(geometryViewDir + directLight.direction));
        reflectedLight.directSpecular += directLight.color * max(vGlaze, 0.0) *
          (0.024 * smoothstep(0.935, 0.951, sheen) + 0.19 * smoothstep(0.989, 0.994, sheen));
      `)
    shader.fragmentShader = 'varying float vGlaze;\n' + shader.fragmentShader
      .replace('#include <lights_lambert_pars_fragment>', lighting)
      .replace('#include <opaque_fragment>', `
        float edge = 1.0 - saturate(dot(geometryViewDir, normal));
        outgoingLight += reflectedLight.directSpecular
          + max(vGlaze, 0.0) * vec3(0.055, 0.074, 0.092) * smoothstep(0.64, 0.92, edge);
        outgoingLight = mix(outgoingLight, diffuseColor.rgb, max(-vGlaze, 0.0));
        #include <opaque_fragment>
      `)
  }
  return material
}

function outline() {
  const material = new THREE.MeshBasicMaterial({ color: 0x282530, side: THREE.BackSide })
  material.onBeforeCompile = shader => {
    shader.vertexShader = 'attribute vec2 finish;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', 'vec3 transformed = position + normal * finish.y;')
  }
  return material
}

const origin: Point = [0, 0, 0]
const up = new THREE.Vector3(0, 1, 0)
const signedPow = (v: number, p: number) => Math.abs(v) < 1e-8 ? 0 : Math.sign(v) * Math.pow(Math.abs(v), p)

// One indexed mesh per rigid assembly. Coordinates are baked in the local
// frame of its hinge, including the mirrored housings and all printed details.
export class Shell {
  private readonly positions: number[] = []
  private readonly colors: number[] = []
  private readonly normals: number[] = []
  private readonly finish: number[] = []
  private readonly faces: number[] = []
  private readonly strokes: number[] = []
  private frame = new THREE.Matrix4()
  private flipped = false
  private readonly tint = new THREE.Color()
  private width = 0
  private glaze = 0

  at(position: Point, rotation: Point, draw: () => void, mirror = false) {
    const before = this.frame
    this.frame = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rotation))
    if (mirror) this.frame.scale(new THREE.Vector3(-1, 1, 1))
    this.frame.setPosition(...position).premultiply(before)
    if (mirror) this.flipped = !this.flipped
    draw()
    this.frame = before
    if (mirror) this.flipped = !this.flipped
  }

  pair(draw: (sign: number) => void) {
    for (const sign of sides) this.at(origin, origin, () => draw(sign), sign < 0)
  }

  private surface(color: number, options: Finish) {
    this.tint.setHex(color)
    this.width = 0.0065 * (options.ink ?? 1)
    this.glaze = options.gloss ?? 0.34
  }

  private vertex(point: THREE.Vector3, normal: THREE.Vector3) {
    point.applyMatrix4(this.frame)
    normal.transformDirection(this.frame)
    this.positions.push(point.x, point.y, point.z)
    this.normals.push(normal.x, normal.y, normal.z)
    this.colors.push(this.tint.r, this.tint.g, this.tint.b)
    this.finish.push(this.glaze, this.width)
  }

  private triangle(a: number, b: number, c: number) {
    const j = this.flipped ? c : b, k = this.flipped ? b : c
    this.faces.push(a, j, k)
    if (this.width) this.strokes.push(a, j, k)
  }

  // A sequence of cross-sections. Equal weighting of neighbouring tangents
  // keeps highlights continuous over a narrow rolled edge and a broad panel.
  private loft(color: number, at: Point, rings: THREE.Vector3[][], options: Finish) {
    this.surface(color, options)
    const n = rings[0].length, m = rings.length, start = this.positions.length / 3
    const u = new THREE.Vector3(), v = new THREE.Vector3(), next = new THREE.Vector3()
    this.at(at, options.rot ?? origin, () => {
      if (options.warp) for (const ring of rings) ring.forEach(options.warp)
      for (let j = 0; j < m; ++j) {
        const row = rings[j]
        for (let i = 0; i < n; ++i) {
          const p = row[i], k = (i + 1) % n
          u.subVectors(p, row[(i + n - 1) % n]).normalize()
          u.add(next.subVectors(row[k], p).normalize())
          v.subVectors(p, rings[Math.max(0, j - 1)][i]).normalize()
          v.add(next.subVectors(rings[Math.min(m - 1, j + 1)][i], p).normalize())
          if (j === 0 || j === m - 1) {
            next.subVectors(p, row[(i + Math.floor(n / 2)) % n]).normalize()
            v.addScaledVector(next, j === 0 ? 1 : -1)
          }
          this.vertex(p.clone(), u.cross(v))
          if (j > 0) {
            const a = start + (j - 1) * n
            this.triangle(a + i, a + k, a + n + i)
            this.triangle(a + k, a + n + k, a + n + i)
          }
        }
      }
      const end = start + (m - 1) * n
      for (let i = 1; i + 1 < n; ++i) {
        this.triangle(start, start + i + 1, start + i)
        this.triangle(end, end + i, end + i + 1)
      }
    })
  }

  hull(color: number, at: Point, sections: Station[], options: Finish = {}) {
    const n = options.steps ?? 20, e = options.round ?? 1
    const rings = sections.map(([y, rx, rz, z = 0, x = 0]) => {
      const ring: THREE.Vector3[] = []
      for (let i = 0; i < n; ++i) {
        const a = i * Math.PI * 2 / n
        ring.push(new THREE.Vector3(x + rx * signedPow(Math.cos(a), e), y, z - rz * signedPow(Math.sin(a), e)))
      }
      return ring
    })
    this.loft(color, at, rings, options)
  }

  oval(color: number, at: Point, radii: Point, options: Finish = {}) {
    const [x, y, z] = radii, count = Math.ceil((options.steps ?? 16) / 2)
    const sections: Station[] = []
    for (let j = 0; j <= count; j++) {
      const t = (j / count - 0.5) * Math.PI, c = Math.max(0.025, Math.cos(t))
      sections.push([Math.sin(t) * y, c * x, c * z])
    }
    this.hull(color, at, sections, { steps: 16, ...options })
  }

  box(color: number, at: Point, size: Point, radius: number, options: Finish = {}) {
    const [x, y, z] = size.map(d => d / 2)
    const r = Math.min(radius, x * 0.98, y * 0.98, z * 0.98)
    const n = options.steps ?? 3
    const rings = [-halfPi, -0.68, 0, 0, 0.68, halfPi].map((angle, j) => {
      const ring: THREE.Vector3[] = []
      const h = (j < 3 ? -1 : 1) * (y - r) + Math.sin(angle) * r
      for (let q = 0; q < 4; q++) {
        const cx = (q === 0 || q === 3 ? 1 : -1) * (x - r), cz = (q < 2 ? -1 : 1) * (z - r)
        const d = Math.max(0.025, Math.cos(angle)) * r
        for (let i = 0; i < n; ++i) {
          const a = (q + i / (n - 1)) * halfPi
          ring.push(new THREE.Vector3(cx + d * Math.cos(a), h, cz - d * Math.sin(a)))
        }
      }
      return ring
    })
    this.loft(color, at, rings, options)
  }

  drum(color: number, at: Point, r: number, height: number, options: Finish = {}) {
    const h = height / 2, b = Math.min(h * 0.45, r * 0.15)
    this.hull(color, at, [[-h, r - b, r - b], [b - h, r, r], [h - b, r, r], [h, r - b, r - b]],
      { steps: 12, ...options })
  }

  rod(color: number, a: Point, b: Point, radius: number, options: Finish = {}) {
    const axis = new THREE.Vector3(...b).sub(new THREE.Vector3(...a))
    const length = axis.length(), q = new THREE.Quaternion().setFromUnitVectors(up, axis.normalize())
    const rot = new THREE.Euler().setFromQuaternion(q)
    this.drum(color, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], radius, length,
      { steps: 8, ...options, rot: [rot.x, rot.y, rot.z] })
  }

  pipe(color: number, points: Point[], radius: number, options: Finish = {}) {
    const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)))
    const length = options.steps ?? points.length * 3
    const frame = curve.computeFrenetFrames(length, false)
    const rings = curve.getSpacedPoints(length).map((p, i) => {
      const ring: THREE.Vector3[] = []
      for (let j = 0; j < 8; j++) {
        const a = j * Math.PI / 4
        ring.push(p.clone().addScaledVector(frame.normals[i], radius * Math.cos(a))
          .addScaledVector(frame.binormals[i], radius * Math.sin(a)))
      }
      return ring
    })
    this.loft(color, origin, rings, { ink: 0.55, ...options })
  }

  // Directly printed shapes, in the local XY plane, facing +Z.
  mark(color: number, points: [number, number][], gloss = 0, holes: [number, number][][] = []) {
    this.surface(color, { ink: 0, gloss })
    const start = this.positions.length / 3
    const [polygon, ...counters] = [points, ...holes].map(loop => loop.map(([x, y]) => {
      this.vertex(new THREE.Vector3(x, y, 0), new THREE.Vector3(0, 0, 1))
      return new THREE.Vector2(x, y)
    }))
    for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(polygon, counters)) this.triangle(start + a, start + b, start + c)
  }

  bake(group: THREE.Group, material: THREE.Material, ink: THREE.Material, owned: THREE.BufferGeometry[]) {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3))
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3))
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3))
    geometry.setAttribute('finish', new THREE.Float32BufferAttribute(this.finish, 2))
    geometry.setIndex(this.faces)
    owned.push(geometry)
    const mesh = new THREE.Mesh(geometry, material)
    mesh.castShadow = mesh.receiveShadow = true
    group.add(mesh)
    if (this.strokes.length === 0) return
    const lines = new THREE.BufferGeometry()
    for (const key of ['position', 'normal', 'finish']) lines.setAttribute(key, geometry.getAttribute(key))
    lines.setIndex(this.strokes)
    owned.push(lines)
    group.add(new THREE.Mesh(lines, ink))
  }
}

export function pivot(parent: THREE.Group, name: string, point: Point) {
  const group = new THREE.Group()
  group.name = name
  group.position.set(...point)
  parent.add(group)
  return group
}

export class Rig {
  readonly root = new THREE.Group()
  readonly colors: typeof palette & typeof finishes[Paint]
  private readonly paint = enamel()
  private readonly ink = outline()
  private readonly owned: THREE.BufferGeometry[] = []

  constructor(paint: Paint, readonly number: number) {
    this.colors = { ...palette, ...finishes[paint] }
  }

  part(parent: THREE.Group, name: string, at: Point, draw: (shell: Shell) => void) {
    const group = pivot(parent, name, at)
    const shell = new Shell()
    draw(shell)
    shell.bake(group, this.paint, this.ink, this.owned)
    return group
  }

  dispose() {
    this.root.removeFromParent()
    this.root.clear()
    for (const geometry of this.owned) geometry.dispose()
    this.owned.length = 0
    this.paint.dispose()
    this.ink.dispose()
  }
}
