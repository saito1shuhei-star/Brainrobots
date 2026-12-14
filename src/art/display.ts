import * as T from 'three'
import { bodies, type Kit } from '../engine/catalog'
import type { Position } from '../engine/math'
import { depth, framing, height as rise, onCourt } from './framing'
import { type Frame, type Ticket } from '../engine/match'
import { createRobot } from './robots'
import { raceArt } from './field'
import { disposeTree, terrace } from './terrace'

export type Place = 'harbor' | 'bench'
export interface Display {
  mount(host: HTMLElement, simple: boolean): void
  show(kit: Kit, place: Place, slot: HTMLElement): void
  enter(ticket: Ticket, slot: HTMLElement): void
  paint(t: number, angle: number, action: number, move: number, lift: number): void
  play(f: Frame, t: number, follow: boolean): void
  project(p: Position): { x: number; y: number }
  pick(x: number, y: number): { x: number; z: number }
  clear(): void
  dispose(): void
}

export function makeDisplay(canvas: HTMLCanvasElement): Display {
  const renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' })
  renderer.setClearColor(0x000000, 0)
  renderer.shadowMap.type = T.PCFShadowMap
  const scene = new T.Scene(), camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 175)
  const sky = new T.HemisphereLight(0xd4edff,0xffe5c0,1.82)
  const sun = new T.DirectionalLight(0xfff3dc,2.1)
  sun.castShadow = true
  sun.shadow.mapSize.set(1024,1024)
  sun.shadow.bias = -0.00034
  sun.shadow.normalBias = 0.012
  const rim = new T.DirectionalLight(0xfff5d2,0.73)
  rim.position.set(2.3,3,-4)
  scene.add(sky,sun,rim,sun.target)
  let width = 1, height = 1, scale = 1, flat = false, dirty = true
  let host: HTMLElement, slot: HTMLElement, box: DOMRect, area: DOMRect
  let stage: ReturnType<typeof raceArt> | undefined
  let model: ReturnType<typeof createRobot> | undefined
  let floor: T.Group | undefined
  let place: Place = 'harbor', body: Kit['body'] = 'hako'
  const aim = new T.Vector3(), point = new T.Vector3()
  const observer = new ResizeObserver(() => { dirty = true })
  let frameCamera = framing()
  const cameraAt = (span: number, x: number, y: number) => {
    camera.left = -x / span
    camera.right = (width - x) / span
    camera.top = y / span
    camera.bottom = (y - height) / span
    camera.updateProjectionMatrix()
  }
  function setupSlot(el: HTMLElement) {
    slot = el; dirty = true
    observer.disconnect()
    observer.observe(slot); observer.observe(host)
  }
  function measure() {
    if (!dirty) return
    area = host.getBoundingClientRect()
    box = slot.getBoundingClientRect()
    width = Math.max(1,area.width)
    height = Math.max(1,area.height)
    const ratio = Math.min(devicePixelRatio, flat ? 1 : 2, Math.sqrt((flat ? 880000 : 2600000) / (width * height)))
    renderer.setDrawingBufferSize(width, height, ratio)
    scale = Math.min(box.width / 2.4, box.height / 2.32)
    dirty = false
  }
  function light(match: boolean, rain = false) {
    const side = match ? 15 : 2.75
    sun.position.set(-side * 1.12,side * 1.68,side * 0.93)
    sun.intensity = rain ? 1.33 : 2.1
    sky.intensity = rain ? 2 : 1.82
    rim.intensity = rain ? 0.41 : 0.73
    Object.assign(sun.shadow.camera,{ top: side, right: side, bottom: -side, left: -side, far: side * 5 })
    sun.shadow.camera.updateProjectionMatrix()
    renderer.shadowMap.enabled = !flat && !rain
    scene.fog = match ? new T.Fog(rain ? 0xb6cbd0 : 0xc3e4eb, rain ? 34 : 46, rain ? 66 : 102) : null
    scene.background = match ? new T.Color(rain ? 0xb6cbd0 : 0x9eddeb) : null
  }
  function clear() {
    observer.disconnect()
    if (stage) stage.dispose()
    if (model) model.dispose()
    if (floor) disposeTree(floor)
    stage = model = floor = undefined
    renderer.renderLists.dispose()
    canvas.remove()
  }
  return {
    mount(target, simple) {
      host = target; flat = simple
      host.prepend(canvas)
      dirty = true
    },
    show(kit, where, el) {
      setupSlot(el); place = where; body = kit.body
      if (model) model.dispose()
      if (floor) disposeTree(floor)
      model = createRobot(kit.body,kit.paint,Number(bodies[kit.body].serial.slice(3)))
      floor = terrace(place === 'harbor')
      scene.add(model.root,floor)
      light(false)
    },
    enter(ticket, el) {
      setupSlot(el)
      light(true, ticket.venue === 'yard')
      stage = raceArt(ticket)
      scene.add(stage.root)
      frameCamera = framing()
    },
    paint(t, angle, action, move, lift) {
      if (!model) return
      measure()
      const home = place === 'harbor'
      const factor = { hako: 1, mugi: 1.06, tagane: 1.02, tsubame: 0.98 }[body]
      const span = Math.min(scale * factor * (home ? 1 : 0.93 - lift * 0.095),box.width / (body === 'hako' ? 1.94 : 2.75))
      const foot = box.bottom - area.top - (home ? 0.04 : 0.13) * span
      const cx = box.left - area.left + box.width / 2
      camera.position.set(0,home ? 5.64 : 6.7,24)
      camera.lookAt(0,0,0)
      cameraAt(span,cx,foot)
      model.root.rotation.y = angle
      model.root.position.y = lift * 0.28
      model.update(t,move,lift,0,action)
      renderer.render(scene,camera)
    },
    play(f, t, follow) {
      if (!stage) return
      measure()
      stage.update(f,t)
      const { scale: zoom, centerX, centerY } = frameCamera(f,box.width,box.height,follow)
      aim.set(centerX,0,(centerY/depth))
      camera.position.set(centerX,31*depth,aim.z + 31*rise)
      camera.lookAt(aim)
      cameraAt(zoom,box.left - area.left + box.width / 2,box.top - area.top + box.height / 2)
      renderer.render(scene,camera)
    },
    project(p) {
      point.set(p.x,p.y,p.z).project(camera)
      return { x: (1 + point.x) * width / 2, y: (1 - point.y) * height / 2 }
    },
    pick(x,y) {
      point.set(2 * (x - area.left) / width - 1,1 - 2 * (y - area.top) / height,0).unproject(camera)
      const direction = camera.getWorldDirection(new T.Vector3())
      point.addScaledVector(direction,-point.y / direction.y)
      return onCourt(point.x,point.z)
    },
    clear,
    dispose() {
      clear()
      sun.shadow.dispose()
      renderer.dispose()
    },
  }
}
