import * as T from 'three'
import { random } from '../engine/math'

function surface(size: number) {
  const c = document.createElement('canvas')
  c.width = c.height = size
  return c.getContext('2d')!
}
function colorMap(ctx: CanvasRenderingContext2D) {
  const map = new T.CanvasTexture(ctx.canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  return map
}

// Broad, sun-bleached planks of a boatyard pier. The uneven grain is drawn once.
function planks() {
  const ctx = surface(1024), r = random(56)
  ctx.fillStyle = '#684d3e'
  ctx.fillRect(0, 0, 1024, 1024)
  for (let i = 0; i < 12; i++) {
    const y = i * (1024 / 12)
    ctx.fillStyle = ['#d7a36d','#deb681','#d9af7c','#deb17a','#d2a374'][Math.floor(r() * 5)]
    ctx.fillRect(0, y, 1024, 82)
    ctx.fillStyle = '#ffe1a5'
    ctx.fillRect(0, y, 1024, 3)
    ctx.fillStyle = '#98704b'
    ctx.fillRect(0, y + 78, 1024, 4)
    for (let j = 0; j < 67; j++) {
      const x = r() * 1250 - 200, yy = y + 4 + r() * 71, length = r() ** 2 * 380
      ctx.beginPath()
      ctx.moveTo(x, yy)
      ctx.quadraticCurveTo(x + length * 0.64, yy + r() * 7 - 3, x + length, yy)
      ctx.lineTo(x + length * 0.42, yy + 0.32 + 3.5 * r())
      ctx.fillStyle = r() < 0.46 ? '#fff0ad3a' : '#71412428'
      ctx.fill()
    }
    const seam = Math.floor(r() * 4) * 256 + 120
    ctx.fillStyle = '#7f5e43'
    ctx.fillRect(seam, y, 4, 82)
    for (const x of [seam - 20, seam + 23]) for (const v of [y + 17, y + 64]) {
      ctx.beginPath(); ctx.arc(x, v, 4, 0, Math.PI * 2); ctx.fill()
      ctx.fillStyle = '#564a41'
    }
  }
  const map = colorMap(ctx)
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.repeat.set(5, 5)
  return map
}

export function contactPatch() {
  const ctx = surface(128)
  const falloff = ctx.createRadialGradient(64, 64, 0, 64, 64, 63)
  falloff.addColorStop(0, '#222433db')
  falloff.addColorStop(0.52, '#28273388')
  falloff.addColorStop(0.88, '#2727351a')
  falloff.addColorStop(1, '#1e222800')
  ctx.fillStyle = falloff
  ctx.fillRect(0, 0, 128, 128)
  const mat = new T.MeshBasicMaterial({ map: colorMap(ctx), transparent: true, depthWrite: false })
  const patch = new T.Mesh(new T.PlaneGeometry(2.18, 1.48), mat)
  patch.rotation.x = -Math.PI / 2
  patch.position.y = 0.013
  return patch
}

function dais() {
  const ctx = surface(1024)
  ctx.fillStyle = '#d7d3ba'
  ctx.fillRect(0, 0, 1024, 1024)
  ctx.translate(512, 512)
  ctx.strokeStyle = '#fcf6da'
  for (const rad of [352, 461, 498]) {
    ctx.beginPath(); ctx.arc(0, 0, rad, 0, Math.PI * 2)
    ctx.lineWidth = rad === 461 ? 8 : 3
    ctx.stroke()
  }
  for (let i = 0; i < 90; i++) {
    ctx.rotate(Math.PI / 45)
    ctx.fillStyle = i % 5 ? '#698581' : '#ce562a'
    ctx.fillRect(-2, -450, 4, i % 5 ? 15 : 33)
  }
  return colorMap(ctx)
}

export function terrace(home: boolean) {
  const g = new T.Group()
  const ink = new T.MeshLambertMaterial({ color: 0x254652 })
  const edge = new T.MeshLambertMaterial({ color: 0xafd3d0 })
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, mat: T.Material) => {
    const obj = new T.Mesh(new T.BoxGeometry(w,h,d),mat)
    obj.position.set(x,y,z)
    obj.castShadow = true
    g.add(obj)
  }
  if (home) {
    const deck = new T.Mesh(new T.PlaneGeometry(24, 24), new T.MeshBasicMaterial({ map: planks() }))
    deck.rotation.x = -Math.PI / 2
    deck.position.z = 10.66
    g.add(deck)
    box(24,0.072,0.125,0,0.03,-1.32,ink)
    box(24,0.04,0.116,0,0.079,-1.32,edge)
    const ropeMat = new T.MeshLambertMaterial({ color: 0x74553b })
    for (let i = -5; i <= 5; i++) {
      const x = i * 2.65 + 1.57
      const pole = new T.Mesh(new T.CylinderGeometry(0.095,0.11,0.55,12),ink)
      pole.position.set(x,0.275,-1.23); pole.castShadow = true; g.add(pole)
      const collar = new T.Mesh(new T.CylinderGeometry(0.103,0.105,0.044,12),edge)
      collar.position.set(x,0.157,-1.23); g.add(collar)
      const cap = new T.Mesh(new T.CylinderGeometry(0.12,0.12,0.06,12),edge)
      cap.position.set(x,0.55,-1.23); g.add(cap)
      const line = new T.QuadraticBezierCurve3(new T.Vector3(x,0.41,-1.23),
        new T.Vector3(x + 1.325,-0.055,-1.23),new T.Vector3(x + 2.65,0.41,-1.23))
      g.add(new T.Mesh(new T.TubeGeometry(line,16,0.018,5,false),ropeMat))
    }
  } else {
    const top = new T.Mesh(new T.CircleGeometry(1.56,96), new T.MeshBasicMaterial({ map: dais() }))
    top.rotation.x = -Math.PI/2
    g.add(top)
    for (const [h, y, rad, material] of [[0.09,-0.05,1.565,ink],[0.045,-0.112,1.54,edge],[0.075,-0.17,1.50,ink]] as const) {
      const obj = new T.Mesh(new T.CylinderGeometry(rad,rad,h,96,1,true),material)
      obj.position.y = y
      g.add(obj)
    }
  }
  const receiver = new T.Mesh(home ? new T.PlaneGeometry(8,5) : new T.CircleGeometry(1.56,96),
    new T.ShadowMaterial({ opacity: home ? 0.33 : 0.22, depthWrite: false }))
  receiver.receiveShadow = true
  receiver.rotation.x = -Math.PI / 2
  receiver.position.set(0, 0.004, home ? 1.18 : 0)
  g.add(receiver, contactPatch())
  return g
}

export function disposeTree(g: T.Object3D) {
  const materials = new Set<T.Material>()
  g.traverse(obj => {
    if (obj instanceof T.InstancedMesh) obj.dispose()
    if (!(obj instanceof T.Mesh || obj instanceof T.Line || obj instanceof T.Points || obj instanceof T.Sprite)) return
    if (!(obj instanceof T.Sprite)) obj.geometry.dispose()
    for (const m of [obj.material].flat()) materials.add(m)
  })
  for (const m of materials) {
    for (const value of Object.values(m)) if (value instanceof T.Texture) value.dispose()
    m.dispose()
  }
  g.removeFromParent()
  g.clear()
}
