import * as T from 'three'
import { createRobot } from '../src/art/robots'
import { createStadium } from '../src/art/stadium'
import { contactPatch, disposeTree } from '../src/art/terrace'
import { cup } from '../src/engine/catalog'
import { random } from '../src/engine/math'

const w=1100,h=794
const renderer=new T.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true})
renderer.setSize(w,h)
renderer.shadowMap.type=T.PCFShadowMap
renderer.shadowMap.enabled=true

// Format is camera yaw, floor mark, crane height, camera distance, aim, pose.
const plans=[
  [0.58,1,-4.8,1.42,4.1,0.45,0.83,0.32,1.3],
  [-0.78,-4.2,-5.1,1.05,5.7,-0.48,1.12,-0.42,3.8],
  [-0.28,-2.1,-6.25,1.11,4.5,-0.42,0.97,-0.91,1.95],
  [0.49,2.35,-6.55,1.24,4.25,0.56,0.86,0.61,5.13],
  [0.71,3.4,-5.25,1.28,5.2,0.53,1.58,0.32,4.2],
  [0.16,1.2,-4.55,1.5,6.5,0.02,1.14,-0.41,1.4],
]
export async function illustrate(i:number, skySource:string) {
  const entry=cup[i], scene=new T.Scene(), wet=entry.venue==='yard', late=i===4, evening=i===5
  const stage=createStadium(entry.venue)
  stage.update(plans[i][8])
  scene.add(stage.root)
  const [yaw,x,z,y,range,offset,aim,heading,time]=plans[i]
  const robot=createRobot(entry.body,entry.paint,13+i), patch=contactPatch()
  const lift=late?0.75:0
  robot.root.position.set(x,lift,z)
  robot.root.rotation.y=heading-yaw
  robot.update(time,i===2?0.88:0.04,lift,0,0.52)
  patch.position.set(x,0.01,z)
  scene.add(robot.root,patch)
  const neighbor=evening?createRobot('hako','vermilion',7):undefined
  const patch2=contactPatch()
  if(neighbor){
    neighbor.root.position.set(x-1.88,0,z-0.43)
    neighbor.root.rotation.y=0.31
    neighbor.update(2.7,0,0,0,1)
    patch2.position.set(x-1.88,0.01,z-0.43)
    scene.add(neighbor.root,patch2)
  }
  const cam=new T.PerspectiveCamera(33,w/h,0.1,175)
  const dx=Math.sin(yaw),dz=Math.cos(yaw)
  cam.position.set(x-dx*range,y,z+dz*range)
  cam.lookAt(x+dz*offset-(evening?0.92:0),aim,z-dx*offset)
  const sky=new T.HemisphereLight(late?0x849bda:0xc0ecff,evening?0xffc4a2:0xffdfb2,late?1.25:1.94)
  const sun=new T.DirectionalLight(wet?0xf1f7fe:evening||late?0xffc793:0xfff0d8,late?1.23:wet?1.28:2.18)
  sun.position.set(x-9,y+(evening?5:12),z+5)
  sun.target.position.set(x,0,z)
  sun.castShadow=true
  sun.shadow.mapSize.set(1536,1536)
  Object.assign(sun.shadow.camera,{left:-6,right:6,bottom:-6,top:6,near:0.1,far:40})
  sun.shadow.normalBias=0.012;sun.shadow.bias=-0.00032
  const rim=new T.DirectionalLight(evening?0xff9945:0xfff4d0,late?2:0.89)
  rim.position.set(1.5,2,-5)
  scene.fog=new T.FogExp2(wet?0xb3cbd9:late?0x7389b6:evening?0xf8c78f:0xb7e5ea,wet?.041:0.025)
  scene.add(sky,sun,sun.target,rim)
  renderer.render(scene,cam)

  const bg=new Image()
  bg.src=skySource
  await bg.decode()
  const canvas=document.createElement('canvas')
  canvas.width=w;canvas.height=h
  const c=canvas.getContext('2d')!
  c.drawImage(bg,0,0,bg.naturalWidth,bg.naturalHeight*0.42,0,0,w,h*0.65)
  if(wet||late||evening){
    c.globalCompositeOperation='source-atop'
    const air=c.createLinearGradient(0,0,0,h*0.6)
    air.addColorStop(0,late?'#1e326ccc':wet?'#557486ce':'#e5874596')
    air.addColorStop(1,late?'#e6968abc':wet?'#d3e5efcc':'#ffeec7b0')
    c.fillStyle=air;c.fillRect(0,0,w,h)
    c.globalCompositeOperation='source-over'
  }
  c.drawImage(renderer.domElement,0,0)
  const r=random(342+i), data=c.getImageData(0,0,w,h)
  for(let k=0;k<data.data.length;k+=4) {
    const d=data.data, grain=(r()-0.5)*12
    const u=(k/4%w)/w-0.5,v=(k/(4*w*h))-0.5
    const exposure=1.01-(u*u+v*v)*0.24
    d[k]=d[k]*exposure+grain+5
    d[k+1]=d[k+1]*exposure+grain+3
    d[k+2]=d[k+2]*exposure+grain+1
  }
  c.putImageData(data,0,0)
  stage.dispose();robot.dispose();neighbor?.dispose();disposeTree(patch);disposeTree(patch2);sun.shadow.dispose()
  return canvas.toDataURL('image/webp',0.87)
}
