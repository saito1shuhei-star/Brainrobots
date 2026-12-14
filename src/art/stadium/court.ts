import * as THREE from 'three'
import { canvas, random, radial, TAU, texture, type SetBuilder, type Venue } from './build'
import { wetPaint } from './rain'

const edge = 11.32
const white = '#fffae2'
const dark = '#335959'
type Pen = CanvasRenderingContext2D

function arc(c: Pen, r: number, width: number, color: string, from = 0, to = TAU) {
  c.strokeStyle = color
  c.lineWidth = width
  c.beginPath()
  c.arc(0, 0, r, from, to)
  c.stroke()
}

// A thin brushed enamel over panels. The seams, wear and faded markings all
// live in the same map so that the entire playing surface is exactly y = 0.
function foundation(c: Pen, venue: Venue) {
  const rand = random(105)
  const dock = venue === 'yard', hill = venue === 'hill'
  const wash = c.createLinearGradient(-7, -11, 8, 10)
  const base = dock ? ['#7c9aa0', '#a0b5b1', '#6f9396']
    : hill ? ['#ddd591', '#e9dfaa', '#c5c586'] : ['#aad6c0', '#c6e1c6', '#88bba7']
  base.forEach((color, i) => wash.addColorStop(i * 0.5, color))
  c.fillStyle = wash
  c.fillRect(-12, -12, 24, 24)
  const w = hill ? 2.8 : 3.6, h = dock ? 2.25 : hill ? 2.8 : 1.44
  c.save()
  c.rotate(hill ? -Math.PI / 4 : 0)
  for (let j = -9; j <= 8; j++) {
    for (let i = -5; i <= 5; i++) {
      const x = (i + (j % 2 ? 0.15 : 0.65)) * w, y = (j - 0.5) * h
      const tone = rand()
      c.fillStyle = tone > 0.6 ? white : dark
      c.globalAlpha = Math.abs(tone - 0.6) * 0.11
      c.fillRect(x, y, w, h)
      c.globalAlpha = dock ? 0.27 : hill ? 0.09 : 0.18
      c.fillStyle = dark
      c.fillRect(x, y, w, 0.021)
      c.fillRect(x, y, 0.017, h)
      c.fillStyle = white
      c.fillRect(x, y + 0.021, w, 0.019)
      if (hill) continue
      for (const px of [x + 0.094, x + w - 0.094]) {
        for (const py of [y + 0.09, y + h - 0.09]) {
          c.fillStyle = dark
          c.fillRect(px, py, 0.034, 0.036)
          c.fillStyle = white
          c.fillRect(px, py + 0.034, 0.034, 0.02)
        }
      }
    }
  }
  c.restore()
  for (let i = 0; i < 1750; i++) {
    c.fillStyle = rand() > 0.5 ? white : dark
    c.globalAlpha = rand() * 0.043
    c.fillRect(rand() * 24 - 12, rand() * 24 - 12, 0.18 + 2.2 * rand(), 0.018 + 0.05 * rand())
  }
  c.globalAlpha = 1
  const shade = c.createRadialGradient(0, 0, 5.5, 0, 0, edge)
  shade.addColorStop(0, '#374b4300')
  shade.addColorStop(0.8, '#29564512')
  shade.addColorStop(1, '#102f364f')
  c.fillStyle = shade
  c.fillRect(-12, -12, 24, 24)
}

// Emblem of the summer cup — a sail in the negative space of a flying gull.
function seal(c: Pen, color: string) {
  c.fillStyle = color
  c.beginPath()
  c.moveTo(-1.6, -0.64)
  c.bezierCurveTo(-1.01, -0.99, -0.23, -0.59, 0, -0.36)
  c.bezierCurveTo(0.65, -0.94, 1.3, -0.93, 1.65, -0.76)
  c.bezierCurveTo(0.86, -0.78, 0.42, -0.29, 0, 0.24)
  c.bezierCurveTo(-0.54, -0.46, -1.04, -0.66, -1.6, -0.64)
  c.fill()
  for (let i = 0; i < 2; i++) {
    c.save()
    c.translate(0, 0.49 + i * 0.4)
    c.scale(i ? 0.72 : 1, 1)
    c.beginPath()
    c.moveTo(-1.37, 0.11)
    c.bezierCurveTo(-0.28, -0.61, 0.3, 0.35, 1.37, -0.2)
    c.bezierCurveTo(0.35, 0.68, -0.32, -0.19, -1.37, 0.11)
    c.fill()
    c.restore()
  }
}

function markings(c: Pen, venue: Venue) {
  const yard = venue === 'yard'
  const accent = yard ? '#edba58' : venue === 'hill' ? '#4f8871' : '#d9ad50'
  const inner = yard ? '#355361' : venue === 'hill' ? '#537869' : '#38726d'
  c.save()
  // A broad weatherproof collar, with a bright line centred at ten metres.
  arc(c, 10.63, 1.45, inner)
  arc(c, 10.64, 0.62, '#16374b40')
  arc(c, 10.24, 0.066, accent)
  arc(c, 11.17, 0.27, '#2b4a4e')
  arc(c, 11.06, 0.036, white)
  arc(c, 10, 0.34, '#204b50')
  arc(c, 10, 0.205, white)
  arc(c, 9.65, 0.043, '#ffffeecf')
  for (let i = 0; i < 160; i++) {
    c.rotate(TAU / 160)
    const big = i % 5 === 4
    const w = big ? 0.068 : 0.036
    c.fillStyle = big ? white : '#fffbe5a1'
    c.fillRect(-w / 2, -10.58, w, big ? 0.244 : 0.112)
    if (i % 10 === 9) {
      c.fillStyle = accent
      c.fillRect(-0.62, -10.942, 1.24, 0.13)
      for (const x of [-0.85, 0.85]) {
        c.fillStyle = '#172e35'
        c.fillRect(x - 0.058, -10.93, 0.12, 0.12)
        c.fillStyle = '#a6b59f'
        c.fillRect(x - 0.04, -10.93, 0.08, 0.077)
      }
    }
  }
  c.globalAlpha = 0.75
  for (let i = 0; i < 4; i++) {
    c.rotate(Math.PI / 2)
    arc(c, 8.88, 0.038, white, 0.38, Math.PI / 2 - 0.38)
    arc(c, 2.4, 0.052, white, 0.064, Math.PI / 2 - 0.064)
    c.fillStyle = white
    c.fillRect(-0.037, 2.18, 0.074, 0.47)
  }
  for (const side of [-1, 1]) {
    c.save()
    c.scale(side, 1)
    const team = side < 0 ? '#cd6347' : '#3f78a2'
    c.globalAlpha = 1
    arc(c, 9.36, 0.32, team, -0.24, 0.24)
    arc(c, 9.36, 0.042, white, -0.24, 0.24)
    c.globalAlpha = 0.78
    c.fillStyle = white
    for (const z of [-1, 1]) {
      c.fillRect(6.95, z * 1.18, 0.48, 0.055)
      c.fillRect(7.39, z * 1.18, 0.055, -z * 0.47)
    }
    c.fillStyle = team
    c.beginPath()
    c.moveTo(8, 0)
    c.lineTo(8.54, -0.34)
    c.lineTo(8.54, 0.34)
    c.fill()
    c.fillStyle = white
    c.fillRect(-0.022, 2.93, 0.044, 3.4)
    c.fillRect(-0.2, 6.27, 0.4, 0.062)
    c.fillRect(-0.022, -6.33, 0.044, 3.4)
    c.restore()
  }
  c.globalAlpha = 0.4
  seal(c, inner)
  arc(c, 2.18, 0.033, inner)
  c.globalAlpha = 0.6
  c.fillStyle = inner
  c.textAlign = 'center'
  c.font = '900 0.66px "Yu Gothic", "Noto Sans JP", sans-serif'
  c.fillText('風 待 ち 杯', 0, -7.47)
  c.font = 'bold 0.28px Arial, sans-serif'
  c.fillText('N A G I U R A    •    2 0 5 6', 0, -6.98)
  c.font = 'bold 0.35px Arial, sans-serif'
  c.fillText(venue === 'hill' ? 'K A Z A G U R U M A' : yard ? 'N A G I U R A    D O C K' : 'S H I O M I    P I E R', 0, 7.82)
  c.restore()
}

function wear(c: Pen, venue: Venue) {
  const rand = random(8812)
  // Flecks of primer along the rim and hairline scrapes from many summers.
  for (let i = 0; i < 16000; i++) {
    const a = TAU * rand(), r = i < 6200 ? 9.66 + rand() * 1.66 : Math.sqrt(rand()) * 11
    const x = Math.cos(a) * r, y = Math.sin(a) * r
    c.globalAlpha = rand() * (r > 9.6 ? 0.35 : 0.14)
    c.fillStyle = rand() > 0.5 ? white : '#544b39'
    c.fillRect(x, y, 0.01 + rand() ** 4 * 0.12, rand() * 0.031 + 0.007)
  }
  for (let i = 0; i < 52; i++) {
    c.save()
    c.translate((rand() - 0.5) * 17, (rand() - 0.5) * 16)
    c.rotate(rand() * TAU)
    c.globalAlpha = rand() * 0.17
    arc(c, 2, 0.023, dark, 0, rand() * 0.44)
    arc(c, 2.045, 0.012, white, 0, rand() * 0.52)
    c.restore()
  }
  if (venue === 'yard') wetPaint(c)
  c.globalAlpha = 1
}

export function court(set: SetBuilder) {
  const c = canvas(1536)
  c.translate(768, 768)
  c.scale(768 / edge, 768 / edge)
  foundation(c, set.venue)
  markings(c, set.venue)
  wear(c, set.venue)
  const surface = new THREE.Mesh(new THREE.CircleGeometry(edge, 160).rotateX(-Math.PI / 2),
    new THREE.MeshLambertMaterial({ map: texture(c) }))
  surface.name = 'Ten-metre court'
  surface.receiveShadow = true
  set.root.add(surface)

  const b = set.near
  const metal = set.venue === 'yard' ? 0x596974 : 0x4f7973
  b.column([0, -1.25, 0], 11.2, 1.22, metal, 160)
  b.column([0, -0.31, 0], 11.38, 0.17, 0xe9d7a0, 160)
  b.column([0, -0.143, 0], 11.39, 0.12, 0x485a56, 160, edge)
  for (let i = 0; i < 32; i++) {
    const a = i * TAU / 32
    b.box(radial(11.19, 0.037, a), 1.78, 0.105, 0.31, i % 4 ? 0x809487 : 0xe3b962, a)
    for (const d of [-0.057, 0.057]) {
      b.box(radial(11.18, 0.1, a + d), 0.12, 0.028, 0.18, 0x40544f, a)
    }
  }
}
