import { asset } from '../assets'
import { type Kit } from '../engine/catalog'
import { LOCK_RADIUS, LOCK_TICKS } from '../engine/dynamics'
import type { Position } from '../engine/math'
import type { Ticket } from '../engine/match'
import type { Display, Place } from './display'
import { depth, height, framing, onCourt } from './framing'

// The fallback uses the same snapshots and framing with pre-rendered scenery and turntables.
export function flatDisplay(canvas: HTMLCanvasElement): Display {
  const ctx = canvas.getContext('2d')!
  let host: HTMLElement, slot: HTMLElement, body: Kit, place: Place, ticket: Ticket
  const images = new Map<string,HTMLImageElement>()
  function image(path: string) {
    let img = images.get(path)
    if (!img) {
      img = new Image()
      img.src = asset(path + '.webp')
      images.set(path,img)
    }
    return img
  }
  const sheet = (k: Kit) => image('flat/' + k.body + '-' + k.paint)
  const portrait = (k: Kit) => image('machines/' + k.body + '-' + k.paint)
  let w = 1, h = 1, midX = 0, midY = 0, scale = 1, frameCamera = framing()
  function size() {
    const ratio = Math.min(devicePixelRatio,1.75)
    w = host.clientWidth; h = host.clientHeight
    if (canvas.width !== Math.round(w*ratio) || canvas.height !== Math.round(h*ratio)) {
      canvas.width = Math.round(w*ratio); canvas.height = Math.round(h*ratio)
    }
    ctx.setTransform(ratio,0,0,ratio,0,0)
    ctx.clearRect(0,0,w,h)
    const a = host.getBoundingClientRect(), b = slot.getBoundingClientRect()
    midX = b.left - a.left + b.width/2
    midY = b.top - a.top + b.height/2
    return b
  }
  function ellipse(x: number, y: number, radius:number, color:string, outline = '', thick=2, progress=1) {
    ctx.beginPath(); ctx.ellipse(x,y,radius,radius*depth,0,-Math.PI/2,Math.PI*(2*progress-0.5))
    ctx.fillStyle = color; ctx.fill()
    if (outline) { ctx.lineWidth=thick; ctx.strokeStyle=outline; ctx.stroke() }
  }
  function robot(kit: Kit, angle: number, x: number, y: number, span: number, racing: boolean) {
    const img = sheet(kit)
    if (!img.naturalWidth) return
    const cell = img.naturalWidth / 4
    const i = ((Math.round(angle * 4 / Math.PI) % 8) + 8) % 8 + (racing ? 8 : 0)
    const d = 3.18*span
    ctx.drawImage(img,i%4*cell,Math.floor(i/4)*cell,cell,cell,x-d/2,y-d/2-span*(racing ? height*0.85 : 0.97),d,d)
  }
  const project = (p: Position) => ({ x:midX+p.x*scale, y:midY+(p.z*depth-p.y*height)*scale })
  return {
    mount(el) { host = el; el.prepend(canvas) },
    show(k,where,el) { body = k; place = where; slot = el; sheet(k); portrait(k) },
    enter(t,el) {
      ticket = t; slot = el; sheet(t.kit); sheet(t.opponent)
      frameCamera = framing(); image('flat/'+t.venue)
    },
    paint(t,angle,action,move,lift) {
      const b = size(), img = portrait(body)
      const hero = place === 'harbor'
      const span = Math.min(b.width/2.55,b.height/(hero ? 2.4 : 2.6+lift*0.2))
      const foot = midY+b.height/2-span*(hero ? 0.06 : 0.18)
      if (hero) {
        ctx.fillStyle = '#c89863'
        ctx.fillRect(0,foot-span*0.31,w,h)
        ctx.fillStyle = '#886043'
        for (let y=foot-span*0.31;y<h;y+=Math.max(14,span*0.124)) ctx.fillRect(0,y,w,1.5)
        ctx.fillStyle = '#28505a'
        ctx.fillRect(0,foot-span*0.36,w,span*0.055)
      }
      ctx.save()
      ctx.translate(midX,foot); ctx.scale(1,0.3)
      if (!hero) ellipse(0,0,span*1.54,'#d5d3b9','#fff9e0',5)
      ellipse(0,0,span*0.86,'#21263965')
      ctx.restore()
      const y = foot + span*(Math.sin(t*(3+move*10))*(0.01+move*0.034)-lift*0.36-action*0.1)
      if (Math.abs(angle+0.52)<0.19 && img.naturalWidth) {
        const s=span*2.62
        const center={hako:1.05,mugi:0.77,tagane:0.604,tsubame:0.77}[body.body]
        ctx.drawImage(img,midX-s/2,y-span*center-s/2,s,s)
      } else robot(body,angle,midX,y,span,false)
    },
    play(f,t,follow) {
      const rect = size(), shot = frameCamera(f,rect.width,rect.height,follow)
      scale = shot.scale; midX -= shot.centerX*scale; midY -= shot.centerY*scale
      ctx.fillStyle = ({ pier:'#378fa5',hill:'#6e9c60',yard:'#567582' })[ticket.venue]
      ctx.fillRect(0,0,w,h)
      const field = image('flat/'+ticket.venue)
      if (field.naturalWidth) ctx.drawImage(field,midX-32*scale,midY-32*scale,64*scale,64*scale)
      else ellipse(midX,midY,scale*10,'#acc9b5','#fcfff1')
      const a=project({ ...f.goal,y:0 }), b=project(f.goal), next=project({ ...f.next,y:0 })
      ellipse(next.x,next.y,scale*0.98,'transparent','#ffffff')
      ellipse(a.x,a.y,scale*LOCK_RADIUS,'#e29524aa','#8f5612',4)
      ellipse(a.x,a.y,scale*LOCK_RADIUS,'transparent','#fff29c')
      if(f.goal.y) ellipse(b.x,b.y,scale*LOCK_RADIUS,'#ffbb1930','#fff898')
      ctx.strokeStyle = '#fffbe8'
      ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y-scale);ctx.stroke()
      ctx.save();ctx.translate(b.x,b.y-(1+0.1*Math.sin(4*t))*scale);ctx.rotate(Math.PI/4)
      ctx.fillStyle='#ffba16';ctx.fillRect(-scale*0.39,-scale*0.39,0.78*scale,0.78*scale)
      ctx.strokeRect(-scale*0.39,-scale*0.39,0.78*scale,0.78*scale);ctx.restore()
      for (const [i,u] of f.units.entries()) {
        const floor=project({ ...u,y:0 }), color=i?'#dc472e':'#0879ae'
        ellipse(floor.x,floor.y,scale,'#283c4277','#fff9dd',5)
        ellipse(floor.x,floor.y,scale,'transparent',u.brake?'#e7951b':color,3)
        if (u.y>0.04) {
          const pos=project(u)
          ctx.strokeStyle='#364d596c';ctx.lineWidth=1
          ctx.beginPath();ctx.moveTo(pos.x,pos.y-scale*0.68);ctx.lineTo(pos.x,0);ctx.stroke()
        }
        if (u.boost>0) {
          const pos=project(u)
          ctx.save();ctx.translate(pos.x,pos.y-scale*0.35);ctx.scale(1,depth);ctx.rotate(-u.heading)
          ctx.strokeStyle=color;ctx.lineWidth=Math.max(2,0.09*scale)
          for (const j of [-1,0,1]) {
            ctx.beginPath()
            ctx.moveTo(j*0.32*scale,-0.32*scale);ctx.lineTo(j*0.32*scale,(-2+0.31*j)*scale);ctx.stroke()
          }
          ctx.restore()
        }
        if (u.lock) ellipse(floor.x,floor.y,scale*1.2,'transparent',color,4,u.lock/LOCK_TICKS)
      }
      const order = f.units[0].z < f.units[1].z ? [0,1] : [1,0]
      for (const i of order) {
        const u=f.units[i], pos=project(u)
        const bob = Math.sin(t*14)*Math.min(1,u.speed/5)*scale*0.06
        robot(i===0 ? ticket.kit : ticket.opponent,u.heading,pos.x,pos.y+bob,scale,true)
      }
    },
    project, pick(x,y) {
      const b = host.getBoundingClientRect()
      return onCourt((x-b.left-midX)/scale,(y-b.top-midY)/scale/depth)
    },
    clear() { canvas.remove() },
    dispose() { canvas.remove(); images.clear() },
  }
}
