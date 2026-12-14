import { Vector3, type Group } from 'three'
import { bearing, bolt, eyes, letter, serial } from './details'
import { cadence, leg, type Animate } from './motion'
import { flat, front, halfPi, side, sides, type Rig } from './workshop'

function postman(rig: Rig, body: Group) {
  const c = rig.colors
  const head = rig.part(body, 'ハコ / 制帽と防風ガラス', [0,0.705,0.05], s => {
    s.hull(c.ivory, [0,0,0], [
      [-0.286,0.315,0.27],[-0.265,0.423,0.35],[-0.214,0.494,0.39],
      [-0.135,0.537,0.415],[-0.03,0.552,0.427],[0.105,0.544,0.422],[0.152,0.49,0.37],
    ], { steps: 36, round: 0.82 })
    const glass = { rot: front, steps: 40, round: 0.7, warp: (p: Vector3) => {
      p.y -= 0.748 * p.x * p.x
      p.z -= 0.13 * p.x * p.x
    }}
    s.hull(c.ink, [0,-0.052,0], [
      [0.339,0.414,0.153],[0.43,0.465,0.195],[0.465,0.451,0.181],[0.476,0.401,0.154],
    ], { ...glass, ink: 0.7, gloss: 0.1 })
    s.hull(c.steel, [0,-0.052,0], [
      [0.452,0.445,0.184],[0.479,0.436,0.174],[0.484,0.411,0.154],
    ], { ...glass, ink: 0, gloss: 0.65 })
    s.hull(c.glass, [0,-0.052,0], [
      [0.467,0.415,0.165],[0.485,0.414,0.158],[0.501,0.375,0.136],
      [0.512,0.292,0.108],[0.518,0.185,0.069],[0.521,0.079,0.03],
    ], { ...glass, ink: 0.48, gloss: 0.14 })
    s.pair(() => {
      s.oval(c.reflection, [0.324,0.047,0.424], [0.054,0.012,0.011],
        { ...flat, rot: [0,0.55,-0.06], steps: 10, gloss: -0.6 })
      s.oval(c.light, [0.307,-0.114,0.441], [0.041,0.013,0.008],
        { ...flat, rot: [0,0.52,0.04], steps: 10, gloss: -0.6 })
      s.drum(c.ink, [0.531,-0.024,-0.046], 0.169, 0.103, { rot: side, steps: 20 })
      s.drum(c.paint, [0.577,-0.024,-0.046], 0.148, 0.086, { rot: side, steps: 20, ink: 0.7 })
      s.drum(c.ivory, [0.618,-0.024,-0.046], 0.106, 0.038, { rot: side, steps: 20, ink: 0.5 })
      s.at([0.638,-0.024,-0.046], [0,halfPi,0], () => {
        for (let i = -1; i <= 1; ++i) s.box(c.blue, [i * 0.034,0,0], [0.016,0.102 - Math.abs(i) * 0.027,0.012], 0.006,
          { ...flat, steps: 2, rot: [0,0,-0.19] })
      })
    })
    // The rolled peak projects over the recessed window. Its underside is rubber.
    s.hull(c.ink, [0,0,0], [[0.099,0.523,0.41],[0.115,0.554,0.463,0.025],[0.145,0.551,0.456,0.024]],
      { steps: 32, round: 0.85, ink: 0.6, gloss: 0 })
    s.hull(c.paint, [0,0,0], [
      [0.116,0.537,0.449,0.016],[0.123,0.575,0.517,0.068],[0.143,0.576,0.528,0.075],
      [0.167,0.55,0.484,0.046],[0.197,0.526,0.429,0.009],
    ], { steps: 40, round: 0.81, warp: p => { p.y -= 0.16 * p.z * p.z } })
    s.hull(c.ivory, [0,0,0], [
      [0.145,0.517,0.425],[0.188,0.53,0.428],[0.254,0.493,0.397,-0.012],
      [0.314,0.405,0.331,-0.028],[0.361,0.281,0.226,-0.042],[0.382,0.13,0.115,-0.052],
      [0.387,0.044,0.04,-0.052],
    ], { steps: 36, round: 0.91, gloss: 0.57 })
    s.at([0,0.246,0.397], [-0.39,0,0], () => {
      s.drum(c.trim, [0,0,0], 0.099, 0.032, { rot: front, ink: 0.45, steps: 24 })
      s.drum(c.gold, [0,0,0.017], 0.082, 0.02, { rot: front, ink: 0, steps: 24 })
      s.at([0,0,0.029], [0,0,0], () => letter(s, c.trim, 0.114, false))
    })
    s.at([0,-0.019,-0.427], [0,Math.PI,0], () => {
      s.box(c.shade, [0,0,0], [0.362,0.186,0.044], 0.02, { ink: 0.45 })
      for (let i = -2; i <= 2; i++) s.box(c.blue, [i * 0.055,0,0.023], [0.032,0.109,0.01], 0.004, { ...flat, steps: 2 })
    })
  })
  const aerial = rig.part(head, '受信子', [-0.555,0.056,-0.096], s => {
    s.drum(c.blue, [0,0.077,0], 0.041, 0.15, { ink: 0.7 })
    s.drum(c.brass, [0,0.145,0], 0.037, 0.04, { ink: 0.4 })
    s.rod(c.ink, [0,0.13,0], [0,0.375,0], 0.015, { ink: 0.38 })
    s.oval(c.gold, [0,0.384,0], [0.052,0.065,0.052], { ink: 0.68, gloss: 0.66 })
  })
  const gaze = eyes(rig, head, [0,-0.05,0.506], 0.151, 0.16, 0.265)
  return { head, aerial, gaze }
}

function parcel(rig: Rig, body: Group) {
  const c = rig.colors
  return rig.part(body, '帆布の集配鞄', [0,0.243,-0.418], s => {
    s.at([0,0,0], [0,Math.PI,0], () => {
      s.box(c.blue, [0,-0.126,0.045], [0.795,0.612,0.222], 0.09)
      s.hull(0xb56d3d, [0,-0.17,0.194], [
        [-0.313,0.266,0.111],[-0.291,0.351,0.164],[-0.239,0.388,0.195],
        [-0.074,0.402,0.186],[0.079,0.383,0.167],[0.219,0.352,0.151],[0.264,0.298,0.111],
      ], { round: 0.46, steps: 28, gloss: 0.06 })
      s.at([-0.064,0.107,0.121], [0.15,0,0.159], () => {
        s.box(c.paper, [0,0,0], [0.522,0.258,0.045], 0.01, { ink: 0.54 })
        s.box(c.paint, [0.188,0.068,0.023], [0.079,0.075,0.008], 0.003, flat)
        for (let i = 0; i < 3; i++) s.box(c.steel, [0.1,0.048 + i * 0.016,0.029], [0.17,0.006,0.003], 0.001, { ...flat, steps: 2 })
      })
      s.hull(0xe0a656, [0,-0.058,0.259], [
        [-0.133,0.264,0.105,0.012],[-0.112,0.346,0.138,0.009],[-0.054,0.374,0.16],
        [0.097,0.37,0.161],[0.149,0.332,0.125],[0.156,0.283,0.097],
      ], { round: 0.44, steps: 24, gloss: 0.08 })
      s.pair(() => {
        s.box(c.leather, [0.238,-0.18,0.387], [0.078,0.322,0.052], 0.017, { ink: 0.46, gloss: 0.11, rot: [0.15,0,0] })
        s.box(c.brass, [0.238,-0.207,0.416], [0.111,0.098,0.036], 0.015, { ink: 0.4 })
        s.box(c.leather, [0.238,-0.207,0.434], [0.072,0.055,0.015], 0.006, flat)
        bolt(s, [0.238,-0.21,0.443], 0.013, c.gold)
      })
      s.at([0,-0.042,0.422], [0,0,0], () => letter(s, c.trim, 0.15))
      s.box(c.ink, [0,-0.463,0.207], [0.78,0.068,0.36], 0.032)
      s.pair(() => {
        s.box(c.paint, [0.272,-0.45,0.381], [0.159,0.061,0.028], 0.013, { ink: 0.4 })
        s.box(c.light, [0.272,-0.443,0.398], [0.102,0.024,0.008], 0.003, flat)
      })
    })
  })
}

function trunk(rig: Rig) {
  const c = rig.colors
  return rig.part(rig.root, 'ハコ / 集配胴', [0,1.03,0], s => {
    s.hull(c.blue, [0,0,0], [
      [-0.442,0.293,0.222],[-0.409,0.395,0.299],[-0.331,0.474,0.359],
      [-0.245,0.509,0.383],[-0.17,0.46,0.331],
    ], { steps: 24, round: 0.66 })
    s.hull(c.ink, [0,0,0], [
      [-0.278,0.47,0.376],[-0.252,0.529,0.415],[-0.19,0.525,0.424],[-0.17,0.454,0.375],
    ], { steps: 28, round: 0.67, ink: 0.65 })
    s.hull(c.paint, [0,0,0], [
      [-0.223,0.486,0.396],[-0.201,0.537,0.435],[-0.137,0.558,0.461],
      [0.047,0.553,0.464],[0.188,0.515,0.433],[0.263,0.46,0.385],[0.283,0.42,0.352],
    ], { steps: 36, round: 0.64 })
    s.hull(c.ivory, [0,0,0], [
      [0.206,0.486,0.419],[0.239,0.495,0.427],[0.31,0.463,0.39],
      [0.375,0.364,0.319],[0.389,0.312,0.262],
    ], { steps: 28, round: 0.75, ink: 0.72 })
    s.drum(c.ink, [0,0.39,0.034], 0.311, 0.1, { steps: 24, ink: 0.6 })
    s.drum(c.steel, [0,0.427,0.034], 0.268, 0.077, { steps: 24 })
    // Recessed letter flap and enamel identification panel share one casting.
    s.box(c.trim, [0,0.045,0.435], [0.649,0.345,0.09], 0.043, { ink: 0.55 })
    s.box(c.ivory, [0,0.047,0.463], [0.604,0.299,0.067], 0.031, { ink: 0.55 })
    s.at([0.076,0.026,0.498], [0,0,0], () => serial(s, c.blue, rig.number, 0.165))
    s.at([-0.166,0.027,0.498], [0,0,0], () => letter(s, c.paint, 0.097))
    s.box(c.ink, [0,0.17,0.493], [0.457,0.045,0.024], 0.011, { ...flat })
    s.box(c.brass, [0,0.189,0.501], [0.462,0.018,0.05], 0.008, { ink: 0.38, rot: [0.16,0,0] })
    s.pair(() => {
      bolt(s, [0.263,-0.05,0.497], 0.013)
      s.box(c.brass, [0.39,-0.208,0.331], [0.1,0.136,0.059], 0.017, { rot: [0,0.59,0], ink: 0.5 })
      s.pipe(c.ink, [[0.437,0.19,-0.14],[0.547,0.043,-0.319],[0.546,-0.154,-0.469],
        [0.451,-0.286,-0.498],[0.347,-0.304,-0.41]], 0.046)
      s.rod(c.brass, [0.475,-0.259,-0.506], [0.421,-0.296,-0.472], 0.058, { ink: 0.47 })
    })
    s.box(c.ink, [0,-0.173,0.456], [0.266,0.041,0.025], 0.011, { ...flat })
    for (let i = -2; i <= 2; ++i) s.box(c.pewter, [i * 0.051,-0.174,0.47], [0.024,0.024,0.009], 0.004, { ...flat, steps: 2 })
  })
}

function arm(rig: Rig, body: Group, sign: number) {
  const c = rig.colors
  const shoulder = rig.part(body, '肩 / 球面軸受', [sign * 0.634,0.229,-0.025], s => {
    s.drum(c.ink, [-0.068,0,0], 0.139, 0.238, { rot: side, steps: 16 })
    s.rod(c.steel, [0,0,0],[0.049,-0.328,0],0.102,{ steps: 12 })
    s.drum(c.ink, [0.035,-0.231,0], 0.13, 0.13, { rot: [0,0,0.146] })
    s.hull(c.ivory, [0,0,0], [
      [-0.155,0.166,0.183],[-0.116,0.193,0.215],[-0.003,0.204,0.226],
      [0.081,0.188,0.207],[0.14,0.136,0.168],[0.161,0.068,0.093],
    ], { steps: 20, round: 0.82, rot: [0,0,0.19] })
    bearing(s,0.185,-0.016,0,0.109,c.paint)
    s.at([0.064,-0.024,0.224], [0,0.135,0.14], () => {
      for (let i = 0; i < 2; i++) s.box(c.paint, [0,i * 0.035,0], [0.115 - i * 0.022,0.019,0.012], 0.005, flat)
    })
  })
  shoulder.scale.x = sign
  const fist = rig.part(shoulder, '防振カフと作業手袋', [0.055,-0.307,0], s => {
    s.drum(c.blue, [0,0,0], 0.132, 0.26, { rot: side, steps: 16 })
    bearing(s,0.124,0,0,0.087,c.pewter)
    s.hull(c.paint, [0,0,0], [
      [-0.294,0.159,0.17],[-0.269,0.184,0.201],[-0.207,0.19,0.206],
      [-0.11,0.168,0.178],[-0.064,0.137,0.154],[-0.052,0.109,0.134],
    ], { round: 0.82, steps: 20 })
    s.hull(c.ivory, [0,0,0], [[-0.271,0.19,0.207],[-0.224,0.195,0.211]], { round: 0.82, steps: 20, ink: 0 })
    s.drum(c.ink, [0,-0.302,0], 0.15, 0.076, { steps: 16 })
    s.box(c.blue, [0,-0.405,0], [0.297,0.203,0.346], 0.091)
    s.box(c.ivory, [0.118,-0.415,0.006], [0.089,0.176,0.285], 0.043, { ink: 0.57 })
    s.drum(c.brass, [0.162,-0.415,0.068],0.023,0.016,{ rot: side, ink: 0.24, steps: 8 })
    for (let i = -1; i <= 1; i++) s.box(c.rubber, [-0.015,-0.492,0.12 * i], [0.281,0.141,0.113], 0.039, { ink: 0.65 })
    s.box(c.rubber, [-0.115,-0.408,0.132], [0.135,0.188,0.144], 0.058, { rot: [-0.35,0,0.11], ink: 0.75 })
  })
  return { shoulder, fist, sign }
}

function boot(rig: Rig, sign: number) {
  const c = rig.colors
  const upper = rig.part(rig.root, '腿リンク', [0,0,0], s => {
    s.rod(c.ink, [0,0,0], [0,-0.254,0],0.121,{ steps: 12 })
    s.drum(c.steel, [0,-0.101,0],0.142,0.12,{ steps: 16 })
  })
  const lower = rig.part(rig.root, '膝とすね', [0,0,0], s => {
    s.drum(c.blue, [0,0,0],0.137,0.29,{ rot: side, steps: 16 })
    s.box(c.steel, [0,0,0.105], [0.221,0.145,0.096], 0.047, { ink: 0.65 })
    for (const y of [-0.02,0.02]) s.box(c.ink, [0,y,0.153], [0.127,0.012,0.009], 0.004, { ...flat, steps: 2 })
    s.drum(c.pewter, [sign * 0.142,0,0],0.086,0.04,{ rot: side, steps: 12 })
    s.drum(c.ink, [0,-0.133,0],0.118,0.26,{ steps: 12 })
    s.drum(c.brass, [0,-0.135,0],0.127,0.047,{ ink: 0.4 })
  })
  const foot = rig.part(rig.root, '安全靴', [0,0,0], s => {
    s.hull(c.tyre, [0,0,0], [
      [-0.257,0.207,0.302,0.059],[-0.235,0.255,0.353,0.074],
      [-0.175,0.263,0.358,0.074],[-0.147,0.249,0.336,0.074],
    ], { steps: 24, round: 0.55, gloss: 0.1 })
    s.hull(c.paint, [0,0,0], [
      [-0.177,0.233,0.326,0.076],[-0.151,0.252,0.353,0.075],[-0.079,0.248,0.337,0.068],
      [-0.014,0.229,0.294,0.044],[0.041,0.184,0.195,-0.024],[0.047,0.151,0.147,-0.032],
    ], { steps: 24, round: 0.61, gloss: 0.52 })
    s.hull(c.trim, [0,0,-0.025], [[0.001,0.224,0.218],[0.056,0.221,0.211]],{ steps: 20, round: 0.76, ink: 0.66 })
    s.hull(c.ivory, [0,0,-0.025], [
      [0.047,0.218,0.21],[0.064,0.222,0.205],[0.109,0.202,0.186],
      [0.144,0.182,0.165],[0.151,0.151,0.145],
    ], { steps: 20, round: 0.76 })
    s.drum(c.ink, [0,0.136,-0.019],0.158,0.052,{ steps: 16, ink: 0.55 })
    bearing(s,0.209,0.02,-0.056,0.087,c.steel)
    s.box(c.ivory, [0,-0.117,0.42], [0.203,0.049,0.021], 0.01, { ...flat, rot: [-0.23,0,0] })
    for (let i = -1; i <= 1; i++) s.box(c.ink, [0.112 * i,-0.219,0.421], [0.036,0.05,0.02], 0.009, { ...flat, steps: 2 })
  })
  foot.scale.x = sign
  const solve = leg(upper,lower,0.252,0.253,[sign * 0.17,0,1])
  const hip = new Vector3()
  return (body: Group, phase: number, speed: number, lift: number, turn: number) => {
    const forward = Math.cos(phase) * speed * sign, pickup = Math.max(0, -Math.sin(phase) * sign) * speed
    foot.position.set(sign * (0.324 + lift * 0.045),0.257 + 0.166 * pickup + 0.211 * lift,
      0.224 * forward - 0.033 * sign - 0.172 * lift)
    foot.rotation.set(0.246 * pickup + 0.4 * lift, sign * 0.123 + 0.11 * turn, -0.102 * sign * lift)
    hip.set(0.258 * sign,-0.315,-0.052).applyMatrix4(body.matrix)
    solve(hip,foot.position)
  }
}

export function hako(rig: Rig): Animate {
  const body = trunk(rig), bag = parcel(rig,body)
  const { head, aerial, gaze } = postman(rig,body)
  const arms = sides.map(sign => arm(rig,body,sign)), boots = sides.map(sign => boot(rig,sign))
  const stride = cadence(7.45,5.85)
  return (time,speed,lift,turn,action) => {
    const phase = stride(time,speed), walk = speed * (1 - 0.76 * lift)
    const breath = Math.sin(time * 2.42), swing = Math.cos(phase) * walk
    const sway = Math.sin(phase) * walk, bounce = Math.cos(phase * 2) * walk
    body.position.set(sway * 0.04,1.03 + 0.014 * breath - 0.029 * bounce - 0.045 * action + 0.083 * lift,0)
    body.rotation.set(0.028 + 0.13 * speed + 0.137 * action, -0.076 * swing + 0.094 * turn,
      -turn * 0.142 - sway * 0.037 + 0.014 * Math.sin(time * 1.19))
    body.updateMatrix()
    for (const plant of boots) plant(body,phase,walk,lift,turn)
    for (const { shoulder, fist, sign } of arms) {
      shoulder.rotation.x = 0.127 + sign * (0.53 * swing + 0.055) + 0.043 * Math.sin(2.42 * time - 0.6) - 0.22 * action
      shoulder.rotation.z = 0.137 + 0.029 * breath + 0.216 * lift + 0.071 * action
      fist.rotation.x = -0.427 - 0.16 * speed - 0.46 * action - 0.099 * sign * sway
      fist.rotation.z = -0.128 + 0.045 * sign * turn
    }
    head.rotation.set(-0.079 - 0.124 * speed + 0.035 * Math.sin(2.42 * time - 1.1),
      turn * 0.31 + 0.104 * Math.sin(time * 1.13) + swing * 0.063,
      -0.035 * Math.sin(1.58 * time) + sway * 0.041)
    aerial.rotation.set(-0.307 - 0.154 * speed + bounce * 0.094,0,0.224 + 0.046 * breath + turn * 0.178)
    bag.rotation.x = 0.093 + bounce * 0.07 + action * 0.15
    gaze(time,turn,action)
  }
}
