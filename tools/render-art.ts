import * as T from 'three'
import { bodies, type Body, type Paint, type Venue } from '../src/engine/catalog'
import { pitch } from '../src/art/framing'
import { createRobot } from '../src/art/robots'
import { createStadium } from '../src/art/stadium'

const renderer = new T.WebGLRenderer({ antialias:true, alpha:true, preserveDrawingBuffer:true })
renderer.shadowMap.type=T.PCFShadowMap
const scene=new T.Scene()
const sun=new T.DirectionalLight(0xfff3dc,2.1)
const sky=new T.HemisphereLight(0xd4edff,0xffe5c0,1.82)
const rim=new T.DirectionalLight(0xfff5d2,0.73)
rim.position.set(2.3,3,-4)
sun.castShadow = true
scene.add(sun,rim,sky)

function light(side: number, rainy = false) {
  sun.position.set(-side*1.12,side*1.68,side*0.93)
  sun.intensity = rainy ? 1.33 : 2.1
  rim.intensity = rainy ? 0.41 : 0.73
  sky.intensity = rainy ? 2 : 1.82
  renderer.shadowMap.enabled = !rainy
  sun.shadow.mapSize.set(1024,1024)
  Object.assign(sun.shadow.camera,{ left:-side,right:side,top:side,bottom:-side,near:0.1,far:side*5 })
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.normalBias=0.012
  sun.shadow.bias=-0.00034
}

export function court(venue: Venue) {
  const arena = createStadium(venue), wet = venue==='yard'
  scene.add(arena.root)
  scene.background=new T.Color(wet ? 0xb6cbd0 : 0x9eddeb)
  scene.fog=new T.Fog(wet ? 0xb6cbd0 : 0xc3e4eb, wet ? 34 : 46, wet ? 66 : 102)
  arena.update(2.2)
  light(15,wet)
  const camera=new T.OrthographicCamera(-32,32,32,-32,0.1,175)
  camera.position.set(0,31*Math.sin(pitch),31*Math.cos(pitch))
  camera.lookAt(0,0,0)
  renderer.setSize(2048,2048)
  renderer.render(scene,camera)
  const image=renderer.domElement.toDataURL('image/webp',0.82)
  arena.root.removeFromParent()
  arena.dispose()
  scene.background=scene.fog=null
  return image
}

export function machine([body,paint]: [Body,Paint]) {
  const model=createRobot(body,paint,Number(bodies[body].serial.slice(3)))
  scene.add(model.root)
  light(2.75)
  const sheet=document.createElement('canvas')
  const cell=192, painter=sheet.getContext('2d')!
  sheet.width=sheet.height=cell*4
  renderer.setSize(cell,cell)
  for (let i=0;i<16;i++) {
    const racing=i>=8, elev=racing?pitch:0.23
    const camera=new T.OrthographicCamera(-1.59,1.59,1.59,-1.59,0.1,40)
    const pivot=racing?0.85:1
    camera.position.set(0,pivot+9*Math.sin(elev),9*Math.cos(elev))
    camera.lookAt(0,pivot,0)
    model.root.rotation.y=Math.PI/4*(i%8)
    model.update(0.4,racing?0.6:0,0,0,0)
    renderer.render(scene,camera)
    painter.drawImage(renderer.domElement,cell*(i%4),cell*Math.floor(i/4))
  }
  model.dispose()
  return sheet.toDataURL('image/webp',0.87)
}
