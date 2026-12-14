import { clamp } from '../engine/math'
import { inputs, type Curve, type Network } from '../engine/policy'
import { type Trace, type TracePoint } from '../engine/study'

export const orange = '#d54928', blue = '#00747b', ink = '#324e5a'
type Line = { name: string; values: number[]; color: string; dash?: boolean }
const path = (xy: string[]) => 'M' + xy.join(' L')
const coord = (x:number) => x.toFixed(2)

export function plot(series: Line[], xLabel: string, yLabel: string, maxX: number, progress?: number) {
  const yAll = series.flatMap(s => s.values)
  const magnitude = Math.max(0.0001,...yAll.map(Math.abs))
  const tick = 10 ** Math.floor(Math.log10(magnitude))
  const top = Math.ceil(magnitude / tick * 2) * tick / 2
  const bottom = Math.min(...yAll) < 0 ? -top : 0
  const left = 53, right = 526, width = right - left, height = 136
  const x = (v:number) => left + width * v
  const y = (v:number) => height + 19 - (v - bottom) / (top - bottom) * height
  const lines = series.map(({values,color,dash}) => {
    const d = path(values.map((v,i) => coord(x(i / Math.max(1,values.length-1)))+','+coord(y(v))))
    return `<path d="${d}" fill="none" stroke="${color}" stroke-linecap="round" stroke-linejoin="round" stroke-width="3" ${dash?'stroke-dasharray="8 5"':''}/>
      <circle cx="${values.length===1?left:right}" cy="${y(values.at(-1)!)}" r="3.3" fill="${color}"/>`
  }).join('')
  return `<figure class="plot">
    <figcaption>${series.map(s => `<span style="--key:${s.color}">${s.name}</span>`).join('')}<b>${yLabel}</b></figcaption>
    <svg viewBox="0 0 548 193" role="img" aria-label="${yLabel}　${xLabel}">
      ${[0,0.25,0.5,0.75,1].map(p => {
        const value = bottom + p * (top-bottom)
        const valueText = String(Number(value.toFixed(Math.max(0,2 - Math.floor(Math.log10(top))))))
        return `<path d="M${left} ${y(value)}H${right}" stroke="#aabeb7" stroke-dasharray="${value?'3 5':'none'}"/>
          <text x="${left-9}" y="${y(value)+5}" text-anchor="end">${valueText}</text>
          <text x="${x(p)}" y="179" text-anchor="middle">${Number((p*maxX).toFixed(2))}</text>`
      }).join('')}
      ${lines}
      ${progress === undefined ? '' : `<path d="M${x(progress)} 9V157" stroke="#273e48" stroke-width="1.5" stroke-dasharray="4 4"/>`}
    </svg>
    <small>${xLabel}</small>
  </figure>`
}

export function lossPlot(curve: Curve[]) {
  return plot([
    { name:'学習用', color:blue, values:curve.map(c => c.train) },
    { name:'検証用', color:orange, values:curve.map(c => c.valid),dash:true },
  ],'学習の周回数','操作の平均二乗誤差',curve.at(-1)?.epoch ?? 0)
}

export const metrics = {
  error: ['灯標まで','m'], speed: ['移動速度','m/s'], energy: ['消費電力量','Wh'],
  heat: ['温度','°C'], y:['高度','m'], ax:['横の駆動指令','−1 〜 1'],
} as const
export type Metric = keyof typeof metrics

function sample(trace: Trace, t: number): TracePoint {
  return trace.points.find(pt => pt.t >= t) ?? trace.points.at(-1)!
}

export function comparePlot(a: Trace, b: Trace, key: Metric) {
  const steps = Math.ceil(20*Math.max(a.time,b.time)), [label,unit] = metrics[key]
  const values = (trace: Trace) => Array.from({length:steps+1},(_,i) => sample(trace,i/20)[key])
  return plot([
    { name:'A 比較元', values:values(a), color:ink, dash:true },
    { name:'B 候補', values:values(b), color:orange },
  ],'時間（秒）　到着後は最終値を保持',label+'（'+unit+'）',steps/20)
}

export function pathScope(a: Trace, b: Trace | null) {
  const color = b ? ink : blue
  const traces = b ? [a,b] : [a]
  const toX = (v:number) => 237 + v*17, toZ = (v:number) => 143 + v*17
  const {goal} = a
  // Rotate the coordinate system so each trip runs left to right. The ratio stays 1:1.
  const start = a.points[0], midX = (start.x + goal.x)/2, midZ = (start.z + goal.z)/2
  const theta = Math.atan2(goal.z - start.z,goal.x - start.x)
  const fx = (p:{x:number;z:number}) => (p.x-midX)*Math.cos(theta) + (p.z-midZ)*Math.sin(theta)
  const fz = (p:{x:number;z:number}) => (p.z-midZ)*Math.cos(theta) - (p.x-midX)*Math.sin(theta)
  const all = traces.flatMap(t => t.points).concat([{...a.points[0],...goal}])
  const zoom = Math.min(1.62, 12 / Math.max(...all.map(p => Math.abs(fx(p)))), 6.25 / Math.max(...all.map(p => Math.abs(fz(p)))))
  const xy = (p:{x:number;z:number}) => [toX(fx(p)*zoom),toZ(fz(p)*zoom)]
  const [gx,gz] = xy(goal), [sx,sz] = xy(start)
  const grid = 17*zoom
  function dot(i:number,p:TracePoint) {
    const [x,z] = xy(p)
    return `<g data-dot="${i}" transform="translate(${x},${z})">
      <circle r="${i ? 7 : 10}" fill="${i ? '#ff714a' : (b?'#b7e9ed':'#7cf8e0')}" stroke="#153a47" stroke-width="2"/>
    </g>`
  }
  const svg = `<svg class="scope" viewBox="0 0 474 286" role="img" aria-label="上から見た灯標までの走行軌跡">
    <defs><pattern id="scope-grid" width="${grid}" height="${grid}" patternUnits="userSpaceOnUse">
      <path d="M${grid},0H0V${grid}" stroke="#75b3b3" opacity=".34" fill="none"/></pattern></defs>
    <rect width="474" height="286" fill="url(#scope-grid)"/>
    <g transform="translate(${gx},${gz})"><circle r="${1.24*grid}" stroke="#f5c875" fill="#f6cc571e" stroke-width="1.8"/>
      <path d="m0-9 6 9-6 9-6-9Z" fill="#ffd776"/>
      <text y="-${1.24*grid+12}" text-anchor="middle" fill="#ffd88a">${goal.y > 0 ? '上空 '+ goal.y +' m' : '灯標'}</text></g>
    <circle cx="${sx}" cy="${sz}" r="5" fill="none" stroke="#fcfbda"/>
    <text x="${sx}" y="${sz+30}" fill="#cde6da" text-anchor="middle">始点</text>
    ${traces.map((trace,i) => `<path d="${path(trace.points.map(p => xy(p).map(coord).join(',')))}" fill="none" stroke="${i?'#ff8257':b?'#afdee3':'#6af3d2'}"
      stroke-linejoin="round" stroke-width="${i?3.2:3.4}" ${!i&&b?'stroke-dasharray="6 4"':''}/>`).join('')}
    ${traces.map((tr,i) => dot(i,tr.points.at(-1)!)).join('')}
    <path d="M20 249v5h${grid*2}v-5" stroke="#bfdbd1" fill="none"/><text x="20" y="274" fill="#bfdbd1">2 m</text>
    <text x="455" y="27" text-anchor="end" fill="#d4ede5">${b?'比較走行':'手本走行'}　/　俯瞰</text>
    <text data-clock="true" x="454" y="267" text-anchor="end" fill="#fff6df"></text>
  </svg>`
  const duration = Math.max(a.time,b?.time ?? 0)
  return {
    html: `<div class="scope-wrap" style="--trace:${color}">${svg}</div>`, duration,
    progress(el: HTMLElement, time: number) {
      for (const [i,tr] of traces.entries()) {
        const [x,z] = xy(sample(tr,time))
        el.querySelector('[data-dot="'+i+'"]')?.setAttribute('transform',`translate(${x},${z})`)
      }
      const timer = el.querySelector('[data-clock]')
      if (timer) timer.textContent = clamp(time,0,duration).toFixed(2)+' s'
    },
  }
}

export function networkMap(width: number, network?: Network) {
  const dimensions = [inputs.length,width,1]
  const pos = (layer: number, node: number) => [42 + layer * 175, 12 + (node+0.5)*184/dimensions[layer]]
  const groups = dimensions.map((n,l) => {
    let lines = '', dots = ''
    for (let i=0;i<n;i++) {
      const [x,y] = pos(l,i)
      if (l < 2) for (let j=0;j<dimensions[l+1];j++) {
        const [a,b] = pos(l+1,j)
        const value = network?.weights[l ? width*(inputs.length+1)+i : j*(inputs.length+1)+i] ?? 0
        const stroke = network ? (value>0?'#54ebcc':'#ff906f') : '#7bcabc'
        const opacity = network ? Math.min(.87,Math.abs(value)*.65) : .15
        lines += `<path d="M${x},${y}L${a},${b}" stroke="${stroke}" opacity="${opacity}" fill="none"/>`
      }
      dots += `<circle cx="${x}" cy="${y}" r="${l===2 ? 8 : l===1 ? Math.min(4.8,76/n) : 5}" fill="${l===1 ? '#e8faf1' : '#ffbf63'}"/>`
    }
    return { lines,dots }
  })
  return `<svg class="network" viewBox="0 0 434 239" aria-label="全結合ニューラルネットワーク">
    ${groups.map(g=>g.lines).join('')}${groups.map(g=>g.dots).join('')}
    ${['入力 '+inputs.length,'隠れ層 '+width,'指令 1'].map((title,i) => `<text x="${pos(i,0)[0]}" y="222" text-anchor="middle" fill="#fff8dd">${title}</text>`).join('')}
  </svg>`
}
