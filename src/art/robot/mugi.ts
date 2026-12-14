import { Vector3, type Group } from 'three'
import { bearing, bolt, eyes, serial } from './details'
import { cadence, leg, type Animate } from './motion'
import { flat, front, halfPi, side, sides, type Rig, type Shell } from './workshop'

function wheat(s: Shell, color: number) {
  s.mark(color,[[-0.005,-0.073],[0.005,-0.073],[0.005,0.046],[-0.005,0.046]])
  s.mark(color,[[0,0.027],[-0.017,0.054],[0,0.085],[0.017,0.054]])
  s.pair(() => {
    for (const y of [-0.043,-0.005]) s.mark(color,[[0,y],[0.038,y+0.013],[0.044,y+0.042],[0.014,y+0.031]])
  })
}

function sheepdog(rig: Rig, body: Group) {
  const c = rig.colors
  const head = rig.part(body, 'ムギ / 牧羊犬の頭', [0,0.426,0.637], s => {
    s.hull(c.ivory, [0,0,0], [
      [-0.306,0.221,0.193],[-0.269,0.331,0.267],[-0.17,0.415,0.315],
      [-0.062,0.444,0.341],[0.092,0.431,0.334],[0.209,0.37,0.302,-0.02],
      [0.289,0.265,0.236,-0.041],[0.327,0.142,0.13,-0.054],[0.335,0.068,0.067,-0.067],
    ], { steps: 32, round: 0.79 })
    const mask = { rot: front, steps: 32, round: 0.79, warp: (p: Vector3) => {
      p.y -= p.x * p.x * 0.92
      p.z -= p.x * p.x * 0.32
    }}
    s.hull(c.paint, [0,-0.018,0], [
      [0.233,0.35,0.156],[0.334,0.413,0.203],[0.369,0.409,0.195],[0.39,0.381,0.176],
    ], { ...mask, ink: 0.78 })
    s.hull(c.glass, [0,-0.024,0], [
      [0.368,0.385,0.171],[0.397,0.374,0.163],[0.413,0.33,0.149],
      [0.426,0.27,0.113],[0.432,0.151,0.073],[0.434,0.077,0.034],
    ], { ...mask, gloss: 0.15, ink: 0.56 })
    s.pair(() => {
      s.oval(c.reflection, [0.265,0.083,0.356], [0.058,0.015,0.009], { ...flat, gloss: -0.64, rot: [0,0.59,0.23], steps: 10 })
      bearing(s,0.409,0.041,-0.052,0.114,c.paint)
      s.oval(c.paint, [0.273,0.18,0.235], [0.085,0.029,0.031], { rot: [-0.3,0.48,0.17], ink: 0, steps: 12 })
    })
    s.hull(c.blue, [0,-0.241,0.32], [
      [-0.056,0.068,0.061],[-0.04,0.134,0.115],[0.02,0.167,0.145],[0.053,0.137,0.126],
    ], { steps: 20, round: 0.83, ink: 0.56 })
    s.hull(c.ivory, [0,-0.156,0.332], [
      [-0.085,0.167,0.109],[-0.052,0.211,0.158],[0.023,0.205,0.177],
      [0.087,0.144,0.143],[0.107,0.079,0.097],
    ], { steps: 24, round: 0.75 })
    s.hull(c.ink, [0,-0.111,0.49], [
      [-0.063,0.027,0.039],[-0.026,0.079,0.063],[0.026,0.102,0.068],[0.056,0.08,0.054],
      [0.066,0.054,0.037],
    ], { steps: 20, round: 0.74, gloss: 0.56, ink: 0.7 })
    s.at([0,0.221,0.276], [-0.514,0,0], () => wheat(s,c.trim))
  })
  const gaze = eyes(rig,head,[0,0.009,0.407],0.171,0.139,0.36,0xffefa2)
  const ears = sides.map(sign => {
    const ear = rig.part(head, '集音耳', [sign * 0.3,0.188,-0.064], s => {
      s.drum(c.blue, [0,0,0], 0.101, 0.15, { rot: front, steps: 16 })
      s.hull(c.paint, [0,0,0], [
        [-0.039,0.087,0.055],[0.038,0.156,0.087],[0.151,0.155,0.084,-0.01],
        [0.256,0.116,0.067,-0.024,0.01],[0.353,0.068,0.051,-0.045,0.026],[0.383,0.031,0.024,-0.061,0.036],
      ], { steps: 16, round: 0.89 })
      s.hull(c.trim, [0,0,0], [
        [0.06,0.073,0.029,0.06],[0.104,0.106,0.039,0.057],[0.211,0.078,0.036,0.043],
        [0.3,0.032,0.022,0.02,0.022],[0.324,0.018,0.012,0.013,0.028],
      ], { steps: 16, ink: 0.36, gloss: 0.08 })
      s.oval(c.stitch, [0.012,0.176,0.084], [0.045,0.067,0.017], { ink: 0, rot: [-0.134,0,-0.107], steps: 12 })
      if (sign < 0) s.box(c.gold, [0.109,0.094,0.071], [0.073,0.108,0.022], 0.01, { ink: 0.4, rot: [0,0.51,0.16] })
    })
    ear.scale.x = sign
    return { ear, sign }
  })
  const bell = rig.part(head,'真鍮のカウベル',[0,-0.262,0.164],s => {
    s.rod(c.leather, [0,0,0],[0,-0.075,0],0.033,{ ink: 0.5 })
    s.hull(c.gold, [0,-0.089,0], [
      [-0.108,0.099,0.079],[-0.082,0.107,0.084],[-0.05,0.084,0.068],
      [0.031,0.067,0.055],[0.053,0.035,0.03],
    ], { round: 0.66, steps: 16, gloss: 0.75, ink: 0.73 })
    s.oval(c.blue, [0,-0.19,0], [0.043,0.046,0.042], { steps: 10, ink: 0.5 })
  })
  return { head, gaze, ears, bell }
}

function saddle(rig: Rig) {
  const c = rig.colors
  return rig.part(rig.root, 'ムギ / 鞍と牧草ロール', [0,0.803,-0.074], s => {
    s.hull(c.blue, [0,0,0], [
      [-0.285,0.195,0.41],[-0.242,0.291,0.526],[-0.107,0.36,0.61],
      [0.042,0.359,0.644],[0.137,0.293,0.561],
    ], { round: 0.78, steps: 24 })
    s.hull(c.ivory, [0,0,0], [
      [-0.137,0.297,0.554],[-0.093,0.368,0.644],[0.041,0.391,0.686],
      [0.177,0.369,0.628],[0.254,0.294,0.526],[0.295,0.138,0.438],
    ], { round: 0.79, steps: 28 })
    s.hull(c.paint, [0,0,-0.134], [
      [0.094,0.367,0.47],[0.16,0.384,0.494],[0.263,0.334,0.439],
      [0.328,0.226,0.328],[0.347,0.136,0.291],
    ], { round: 0.75, steps: 24 })
    s.at([0,0.224,0.424], [0.64,0,0], () => {
      s.drum(c.blue,[0,0.102,0],0.266,0.394,{ steps: 20 })
      s.hull(c.ivory, [0,0,0], [
        [-0.086,0.336,0.318],[-0.042,0.401,0.332],[0.075,0.421,0.315],
        [0.157,0.363,0.305],[0.194,0.294,0.28],
      ], { steps: 24 })
      s.drum(c.leather,[0,0.163,0],0.347,0.103,{ steps: 24, gloss: 0.11, ink: 0.6 })
    })
    s.pair(sign => {
      s.oval(c.paint, [0.298,-0.005,0.423], [0.165,0.201,0.216], { steps: 16 })
      s.oval(c.ivory, [0.276,0,-0.416], [0.186,0.233,0.252], { steps: 16 })
      bearing(s,0.436,-0.009,0.421,0.112,c.ivory)
      bearing(s,0.44,-0.013,-0.419,0.121,c.paint)
      s.box(c.leather, [0.365,0.018,-0.016], [0.105,0.358,0.385], 0.051)
      s.box(c.ivory, [0.41,0.03,-0.022], [0.055,0.233,0.348], 0.025, { ink: 0.45 })
      s.at([0.44,0.033,-0.024], [0,halfPi,0], () => {
        s.at([0,0,0], [0,0,0], () => serial(s,c.blue,rig.number,0.138), sign < 0)
        bolt(s,[0.14,0,0],0.012,c.brass)
        bolt(s,[-0.14,0,0],0.012,c.brass)
      })
    })
    s.at([0,0.336,-0.26], side, () => {
      s.drum(0xdca965,[0,0,0],0.137,0.71,{ steps: 20, ink: 0.72, gloss: 0.04 })
      for (const sign of sides) {
        s.drum(c.leather,[0,sign * 0.232,0],0.146,0.061,{ steps: 20, ink: 0.36 })
        s.drum(0xac6d3d,[0,sign * 0.356,0],0.093,0.013,{ steps: 16, ink: 0 })
        s.drum(c.stitch,[0,sign * 0.364,0],0.064,0.015,{ steps: 16, ink: 0 })
      }
    })
  })
}

function paw(rig: Rig, sign: number, fore: number) {
  const c = rig.colors
  const upper = rig.part(rig.root,'脚 / 上腕',[0,0,0],s => {
    s.hull(c.steel, [0,0,0], [[-0.341,0.076,0.082],[-0.293,0.102,0.107],
      [-0.086,0.132,0.144],[0,0.109,0.119]],{ steps: 12 })
    s.drum(c.blue, [0,-0.332,0],0.103,0.216,{ rot: side, steps: 12 })
    s.drum(c.brass,[sign * 0.106,-0.332,0],0.062,0.036,{ rot: side, ink: 0.48, steps: 10 })
  })
  const lower = rig.part(rig.root,'脚 / すね',[0,0,0],s => {
    s.drum(c.tyre, [0,-0.151,0],0.077,0.321,{ steps: 12 })
    s.hull(c.paint, [0,0,0], [[-0.297,0.074,0.08],[-0.274,0.103,0.118],
      [-0.14,0.114,0.126],[-0.087,0.092,0.108]],{ steps: 12 })
    s.drum(c.ivory, [0,-0.122,0],0.119,0.048,{ steps: 12, ink: 0.3 })
  })
  const foot = rig.part(rig.root,'防滑パッド',[0,0,0],s => {
    s.hull(c.tyre, [0,0,0], [[-0.144,0.107,0.134,0.04],[-0.131,0.143,0.174,0.042],
      [-0.083,0.148,0.179,0.042],[-0.052,0.126,0.155,0.039]],{ round: 0.63, steps: 16 })
    s.hull(c.ivory, [0,0,0], [[-0.084,0.134,0.158,0.04],[-0.031,0.141,0.153,0.032],
      [0.029,0.111,0.118,0.01],[0.054,0.086,0.101]],{ round: 0.76, steps: 16 })
    s.pair(() => s.oval(c.shade, [0.061,-0.055,0.142], [0.067,0.052,0.068], { steps: 10, ink: 0.5 }))
  })
  const solve = leg(upper,lower,0.341,0.337,[sign * 0.116,0,-fore])
  const hip = new Vector3()
  return (body: Group, phase: number, speed: number, lift: number, turn: number) => {
    const cycle = phase + (fore > 0 ? 0.19 : 0) + (fore * sign > 0 ? 0 : Math.PI)
    const up = Math.max(0,-Math.sin(cycle)) * speed
    foot.position.set(sign * (0.326 + lift * 0.094), 0.144 + 0.166 * up + 0.209 * lift,
      fore * (0.474 - lift * 0.143) - 0.064 + Math.cos(cycle) * speed * 0.259 * (1 - 0.18 * turn * sign))
    foot.rotation.set(0.347 * up + 0.419 * lift,sign * 0.09 + turn * 0.21,0)
    hip.set(0.297 * sign,-0.045,fore * 0.418).applyMatrix4(body.matrix)
    solve(hip,foot.position)
  }
}

export function mugi(rig: Rig): Animate {
  const c = rig.colors, body = saddle(rig)
  const { head, gaze, ears, bell } = sheepdog(rig,body)
  const tail = rig.part(body,'巻き尾',[0,0.06,-0.569],s => {
    s.drum(c.blue,[0,0,-0.072],0.117,0.167,{ rot: front, steps: 16 })
    s.hull(c.paint, [0,0,0], [
      [0.017,0.057,0.069,-0.115],[0.091,0.079,0.094,-0.186],[0.201,0.112,0.124,-0.241],
      [0.316,0.122,0.142,-0.242],[0.402,0.114,0.138,-0.204],[0.458,0.096,0.113,-0.148],
    ], { steps: 20 })
    s.hull(c.ivory, [0,0,0], [
      [0.387,0.109,0.125,-0.223],[0.427,0.119,0.148,-0.187],[0.511,0.106,0.143,-0.107],
      [0.57,0.078,0.116,-0.014],[0.591,0.031,0.052,0.052],
    ], { steps: 20, ink: 0.65 })
  })
  const feet = sides.flatMap(sign => sides.map(fore => paw(rig,sign,fore)))
  const stride = cadence(8.72,6.19)
  return (time,speed,lift,turn,action) => {
    const phase = stride(time,speed), trot = speed * (1 - 0.69 * lift)
    const step = Math.sin(phase) * trot, bounce = Math.cos(2 * phase) * trot
    const idle = Math.sin(2.69 * time), sniff = Math.pow(Math.max(0, Math.sin(time * 1.42 - 1.19)), 4) * (1 - speed)
    body.position.y = 0.803 + idle * 0.012 - 0.036 * bounce + 0.079 * lift - action * 0.063
    body.rotation.set(0.039 * step + 0.063 * action + 0.06 * sniff, 0.049 * step, -0.187 * turn - 0.033 * step)
    body.updateMatrix()
    for (const plant of feet) plant(body,phase,trot,lift,turn)
    head.position.y = 0.426 - 0.08 * sniff - 0.062 * speed + 0.029 * step
    head.rotation.set(-0.075 + 0.29 * sniff + 0.037 * bounce, 0.368 * turn + 0.127 * Math.sin(time * 1.242),
      0.112 * Math.sin(time * 1.764 - 0.37) * (1 - speed) + 0.068 * step)
    gaze(time,turn,action)
    for (const { ear, sign } of ears) {
      const twitch = Math.pow(Math.max(0,Math.sin(time * 2.52 + sign)), 16)
      ear.rotation.set(-0.131 - 0.674 * speed + 0.171 * bounce + 0.214 * twitch,
        sign * 0.168, -sign * ((sign < 0 ? 0.443 : 0.829) + 0.096 * idle - 0.221 * twitch + 0.11 * step))
    }
    tail.rotation.z = (0.486 - speed * 0.194) * Math.sin(time * 5.91 + 0.5 * idle) + 0.33 * turn
    tail.rotation.x = -0.34 * speed + 0.112 * idle
    bell.rotation.x = -0.156 - 0.241 * step - head.rotation.x
    bell.rotation.z = 0.16 * idle - 0.467 * turn
  }
}
