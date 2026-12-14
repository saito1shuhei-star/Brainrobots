import * as T from 'three'
import { bodies } from '../engine/catalog'
import { DARK_TICKS, type Frame, type Ticket } from '../engine/match'
import { LOCK_RADIUS, LOCK_TICKS } from '../engine/dynamics'
import { saturate } from '../engine/math'
import { contactPatch, disposeTree } from './terrace'
import { createRobot } from './robots'
import { createStadium } from './stadium'

function ring(size: number, thickness: number, color: number, opacity = 1) {
  const geo = new T.RingGeometry(size - thickness, size, 64)
  const mat = new T.MeshBasicMaterial({ color, side: T.DoubleSide, transparent: true, opacity, depthWrite: false })
  const circle = new T.Mesh(geo, mat)
  circle.rotation.x = -Math.PI / 2
  return circle
}

function beacon() {
  const root = new T.Group(), upper = new T.Group(), float = new T.Group()
  const foot = ring(LOCK_RADIUS + 0.11, 0.2, 0x5e390f)
  const rim = ring(LOCK_RADIUS + 0.06, 0.124, 0xffcf34)
  const pool = ring(LOCK_RADIUS, LOCK_RADIUS, 0xffb30f, 0.4)
  const air = ring(LOCK_RADIUS, 0.098, 0xfff59b)
  const post = new T.Mesh(new T.CylinderGeometry(0.042,0.044,1,8),
    new T.MeshBasicMaterial({ color: 0xfff9ab }))
  const inner = new T.Mesh(new T.OctahedronGeometry(0.454), new T.MeshBasicMaterial({ color: 0xffbd13 }))
  const glow = new T.Mesh(new T.OctahedronGeometry(0.59), new T.MeshBasicMaterial({ color: 0x673b16, side: T.BackSide }))
  const ivory = new T.Mesh(new T.OctahedronGeometry(0.531), new T.MeshBasicMaterial({ color: 0xfffee6, side: T.BackSide }))
  const facet = new T.Mesh(new T.OctahedronGeometry(0.266), new T.MeshBasicMaterial({ color: 0xffffd3 }))
  facet.position.set(0.1,0.18,0.14)
  const halo = ring(0.727, 0.059, 0xfffa9d)
  halo.rotation.x = 0.17
  float.add(inner, glow, ivory, facet, halo)
  float.scale.y = 1.21
  upper.add(float, air)
  const beam = new T.Mesh(new T.CylinderGeometry(1,LOCK_RADIUS,2.4,32,1,true),
    new T.MeshBasicMaterial({ color: 0xffdf65, transparent: true, opacity: 0.16, depthWrite: false }))
  beam.position.y = 1.24
  root.add(foot,rim,pool,post,upper,beam)
  rim.position.y = 0.01
  const pulse = ring(1.24,0.05,0xffffff)
  root.add(pulse)
  return {
    root, update(frame: Frame, t: number) {
      const { x, y, z } = frame.goal
      root.position.set(x,0.062,z)
      const lift = y + 1.34
      post.position.y = lift / 2
      post.scale.y = lift
      upper.position.y = y + 0.14
      air.visible = y > 0.1
      float.position.y = 1.31 + 0.09 * Math.sin(5.4 * t)
      float.rotation.y = 1.8 * t
      const f = (t * 1.3) % 1
      pulse.scale.setScalar(1 + f * 0.51)
      pulse.material.opacity = (1 - f) * 0.94
      root.scale.setScalar(frame.dark ? 0.69 + 0.31 * (1 - frame.dark / DARK_TICKS) : 1)
      beam.visible = frame.dark === 0
    },
  }
}

const colors = [0x0088b6,0xd74c2f]

// A brief burst of painted pennants, positioned in the world so it follows the replay camera.
function celebration() {
  const flash=ring(1.4,0.11,0xfff6c8)
  const flags=new T.InstancedMesh(new T.PlaneGeometry(0.16,0.32),
    new T.MeshBasicMaterial({side:T.DoubleSide,transparent:true,depthWrite:false}),18)
  const pose=new T.Object3D(), color=new T.Color(), root=new T.Group()
  root.add(flash,flags)
  flags.frustumCulled=false
  return {
    root,
    update(f:Frame) {
      root.visible=!!f.captured
      if (!f.captured) return
      const {goal,side}=f.captured, elapsed=1-f.dark/DARK_TICKS
      root.position.set(goal.x,goal.y+0.12,goal.z)
      flash.scale.setScalar(0.85+elapsed*1.3)
      flash.material.opacity=1-elapsed
      flags.material.opacity=1-saturate((elapsed-0.6)*2.5)
      for (let j=0;j<flags.count;j++) {
        const a=j*2.39996, d=0.8+elapsed*(0.95+0.41*(j%4))
        pose.position.set(Math.cos(a)*d,0.43+elapsed*(5+(j%3)*1.7-6*elapsed),Math.sin(a)*d)
        pose.rotation.set(7*elapsed+a,11*elapsed-a,a+elapsed*3)
        pose.updateMatrix()
        flags.setMatrixAt(j,pose.matrix)
        flags.setColorAt(j,color.setHex(j%3===0?0xffbb33:j%3===1?0xfff6cf:colors[side]))
      }
      flags.instanceMatrix.needsUpdate=true
      if (flags.instanceColor) flags.instanceColor.needsUpdate=true
    },
  }
}

// Overhead sporting hoist. The harness carries a marker above the rear mounting point.
function harness(body:Ticket['kit']['body']) {
  const y={hako:1.42,mugi:1.21,tagane:1.05,tsubame:1.18}[body]
  const depth={hako:0.44,mugi:0.34,tagane:0.35,tsubame:0.43}[body]
  const root=new T.Group()
  const line=new T.Mesh(new T.CylinderGeometry(0.014,0.019,18,5),
    new T.MeshBasicMaterial({color:0x2b4654,transparent:true,opacity:0.5,depthWrite:false}))
  line.position.y=9
  const hook=new T.Mesh(new T.CylinderGeometry(0.048,0.095,0.24,9),new T.MeshLambertMaterial({color:0xe8a533}))
  hook.position.y=0.15
  root.add(line,hook)
  return {root,update(s:Frame['units'][number]){
    root.visible=s.y>0.035
    if (!root.visible) return
    root.position.set(s.x-Math.sin(s.heading)*depth,s.y+y,s.z-Math.cos(s.heading)*depth)
    root.rotation.z=-0.018*Math.sin(s.heading)*s.speed
    root.rotation.x=0.018*Math.cos(s.heading)*s.speed
    line.material.opacity=Math.min(0.52,s.y)
  }}
}

export function raceArt(ticket: Ticket) {
  const arena = createStadium(ticket.venue)
  const root = new T.Group()
  const effects = new T.Group()
  const robots: ReturnType<typeof createRobot>[] = []
  const lamp = beacon(), next = ring(0.92, 0.075, 0xffffff, 0.86)
  const chime=celebration()
  const teams = [ticket.kit, ticket.opponent].map((kit,i) => {
    const robot = createRobot(kit.body, kit.paint, i === 0 ? Number(bodies[kit.body].serial.slice(3)) : 13 + ticket.rival)
    robots.push(robot)
    const patch = contactPatch()
    const track = ring(1.02,0.112,colors[i])
    const outline = ring(1.069,0.195,0xfffce9)
    const progress = ring(1.2,0.15,colors[i])
    const hoist=harness(kit.body)
    const wake = new T.Group()
    for (let j=-2;j<=2;j++) {
      const streak=new T.Mesh(new T.ConeGeometry(0.052,1.8-0.29*Math.abs(j),5),
        new T.MeshBasicMaterial({color:j%2===0?colors[i]:0xfff2c6,transparent:true,opacity:0.7,depthWrite:false}))
      streak.position.set(j*0.245,Math.abs(j%2)*0.22,-1.31-0.27*Math.cos(j*3.3))
      streak.rotation.x=-Math.PI/2
      wake.add(streak)
    }
    effects.add(patch,track,outline,progress,wake,hoist.root)
    root.add(robot.root)
    let last = 0, lastT = 0
    return (f: Frame, time: number) => {
      const s = f.units[i]
      const delta = time - lastT
      const change = delta > 0 && delta < 0.2 ? (s.heading - last) / delta : 0
      const move = saturate(s.speed / 7)
      robot.root.position.set(s.x,s.y,s.z)
      robot.root.rotation.y = s.heading
      robot.update(time,move,saturate(s.y * 1.7), Math.tanh(-change * 0.16), Math.max(s.boost / 0.43, s.touch * 3.9))
      last = s.heading; lastT = time
      patch.position.set(s.x,0.029,s.z)
      patch.material.opacity = 0.86 - s.y * 0.18
      track.position.set(s.x,0.061,s.z)
      track.material.color.setHex(s.brake?0xf8ac25:colors[i])
      outline.position.set(s.x,0.048,s.z)
      progress.position.set(s.x,0.077,s.z)
      progress.geometry.setDrawRange(0, 6 * Math.floor(64 * s.lock / LOCK_TICKS))
      wake.visible = s.boost > 0
      wake.position.set(s.x,s.y+0.38,s.z)
      wake.rotation.y = s.heading
      wake.scale.z=0.8+0.6*saturate(s.boost/0.43)
      hoist.update(s)
    }
  })
  effects.add(lamp.root,next,chime.root)
  root.add(arena.root,effects)
  return {
    root,
    update(f: Frame, t: number) {
      lamp.update(f,t)
      chime.update(f)
      next.position.set(f.next.x,0.054,f.next.z)
      for (let i = 0; i < 2; i++) teams[i](f,t)
      arena.update(t)
    },
    dispose() {
      for (const robot of robots) robot.dispose()
      arena.dispose()
      disposeTree(effects)
      root.removeFromParent()
      root.clear()
    },
  }
}
