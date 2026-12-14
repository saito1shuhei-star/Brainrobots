import { Vector3, type Group } from 'three'
import { bearing, bolt, eyes, serial } from './details'
import { cadence, leg, type Animate } from './motion'
import { flat, front, halfPi, side, sides, type Rig } from './workshop'

function deck(rig: Rig) {
  const c = rig.colors
  return rig.part(rig.root,'タガネ / 水密甲板',[0,0.592,-0.063],s => {
    s.hull(c.blue,[0,0,0],[
      [-0.278,0.294,0.272],[-0.25,0.434,0.39],[-0.166,0.536,0.481],
      [-0.057,0.558,0.536],[0.012,0.505,0.519],
    ],{ steps: 28, round: 0.74 })
    s.hull(c.ivory,[0,0,0],[
      [-0.149,0.512,0.485],[-0.094,0.581,0.555],[-0.005,0.619,0.598],
      [0.084,0.597,0.573],[0.118,0.537,0.528],
    ],{ steps: 32, round: 0.76 })
    s.hull(c.ink,[0,0,0],[
      [0.029,0.618,0.595],[0.048,0.652,0.619],[0.084,0.651,0.618],[0.1,0.611,0.581],
    ],{ steps: 36, round: 0.76, ink: 0.68 })
    s.hull(c.paint,[0,0,0],[
      [0.072,0.624,0.599],[0.109,0.686,0.642],[0.152,0.683,0.64],
      [0.232,0.621,0.59,-0.02],[0.318,0.491,0.472,-0.047],
      [0.366,0.311,0.327,-0.077],[0.385,0.17,0.209,-0.085],
    ],{ steps: 40, round: 0.82, gloss: 0.58 })
    s.hull(c.light,[0,0,0],[[0.121,0.689,0.645],[0.143,0.688,0.644]],
      { steps: 40, round: 0.82, ink: 0, gloss: 0.31 })
    s.at([0,0.353,-0.108],[0,0,0],() => {
      s.drum(c.trim,[0,0,0],0.299,0.071,{ steps: 32, ink: 0.57 })
      s.drum(c.ivory,[0,0.042,0],0.269,0.044,{ steps: 32, ink: 0.4 })
      s.at([0,0.066,0.03],[-halfPi,0,0],() => serial(s,c.blue,rig.number,0.2))
      s.pair(() => {
        for (const z of [-0.099,0.099]) s.drum(c.brass,[0.202,0.066,z],0.018,0.017,{ ...flat, steps: 6 })
      })
      s.pipe(c.steel,[[-0.108,0.036,-0.139],[-0.103,0.107,-0.139],[-0.079,0.117,-0.139],
        [0.079,0.117,-0.139],[0.103,0.107,-0.139],[0.108,0.036,-0.139]],0.016,{ ink: 0.42 })
    })
    s.at([0,-0.036,0.587],[-0.126,0,0],() => {
      s.box(c.trim,[0,0,0],[0.45,0.222,0.092],0.042,{ ink: 0.72 })
      s.box(c.ivory,[0,0,0.037],[0.411,0.18,0.044],0.021,{ ink: 0.45 })
      s.at([0,0,0.061],[0,0,0],() => serial(s,c.blue,rig.number,0.125))
      s.pair(() => bolt(s,[0.166,0,0.059],0.015,c.brass))
    })
    s.pair(() => {
      s.at([0.535,0.236,-0.109],[0,0,-1.024],() => {
        s.box(c.trim,[0,0,0],[0.192,0.071,0.371],0.032,{ ink: 0.5 })
        for (let i = -2; i <= 2; i++) s.box(c.ink,[0,0.032,i * 0.058],
          [0.137,0.016,0.032],0.007,{ ...flat, steps: 2, rot: [0,0.18,0] })
      })
      s.drum(c.steel,[0.46,-0.105,0],0.118,0.243,{ rot: side, steps: 12 })
      s.pipe(c.brass,[[0.421,-0.091,-0.281],[0.514,-0.173,-0.27],[0.556,-0.207,-0.091],
        [0.552,-0.184,0.151],[0.447,-0.089,0.27]],0.027)
    })
    s.at([0,-0.018,-0.584],[0,Math.PI,0],() => {
      s.box(c.blue,[0,0,0],[0.543,0.203,0.087],0.041)
      for (let i = -3; i <= 3; ++i) s.box(c.steel,[i * 0.066,-0.003,0.048],[0.034,0.131,0.027],
        0.012,{ ink: 0.4, steps: 2, rot: [0.117,0,0] })
      s.pair(() => {
        s.drum(c.ink,[0.391,0.006,-0.028],0.084,0.112,{ rot: front, steps: 16 })
        s.drum(c.copper,[0.391,0.006,0.031],0.066,0.029,{ rot: front, steps: 16, ink: 0.4 })
        s.oval(c.gold,[0.391,0.006,0.047],[0.049,0.049,0.022],{ ink: 0, steps: 12, gloss: 0.88 })
      })
    })
  })
}

function periscope(rig: Rig, body: Group) {
  const c = rig.colors
  const optic = rig.part(body,'見張り台',[0,0.226,0.339],s => {
    s.rod(c.ink,[-0.228,0.151,0.103],[0.228,0.151,0.103],0.062,{ steps: 12 })
    s.pair(sign => {
      s.at([0.235,0.219,0.099],[0,0,0],() => {
        s.drum(c.blue,[0,-0.181,-0.046],0.102,0.209,{ steps: 16, rot: [0.324,0,0] })
        s.drum(c.brass,[0,-0.169,-0.039],0.115,0.069,{ steps: 16, rot: [0.324,0,0] })
        s.hull(c.ivory,[0,0,0],[
          [-0.188,0.069,0.071],[-0.173,0.132,0.134],[-0.112,0.183,0.186],
          [-0.03,0.21,0.214],[0.094,0.211,0.215],[0.142,0.187,0.191],
        ],{ rot: front, steps: 28, gloss: 0.47 })
        s.drum(c.paint,[0,0,0.107],0.216,0.072,{ rot: front, steps: 28, ink: 0.69 })
        s.drum(c.blue,[0,0,0.144],0.189,0.05,{ rot: front, steps: 28, ink: 0.45 })
        s.hull(c.glass,[0,0,0],[
          [0.16,0.167,0.168],[0.176,0.161,0.163],[0.195,0.128,0.13],[0.209,0.075,0.075],[0.215,0.023,0.023],
        ],{ rot: front, steps: 28, ink: 0.47, gloss: 0.17 })
        s.oval(c.reflection,[-0.074 * sign,0.091,0.201],[0.046,0.015,0.008],
          { rot: [-0.24,-0.13 * sign,0.474 * sign], ink: 0, gloss: -0.53, steps: 12 })
        bearing(s,0.194,0,-0.013,0.071,c.steel)
      })
    })
    s.at([-0.342,0.369,-0.027],[0,0,0.369],() => {
      s.drum(c.ink,[0,0.057,0],0.037,0.146,{ steps: 10, ink: 0.46 })
      s.drum(c.gold,[0,0.124,0],0.054,0.073,{ steps: 16, ink: 0.57 })
      s.oval(c.light,[0,0.159,0],[0.05,0.037,0.05],{ steps: 12, ink: 0.4 })
    })
  })
  return { optic, gaze: eyes(rig,optic,[0,0.217,0.316],0.216,0.154,-0.076) }
}

function gripper(rig: Rig, body: Group, sign: number) {
  const c = rig.colors
  const arm = rig.part(body,'選別用つかみ手',[sign * 0.367,-0.076,0.346],s => {
    s.rod(c.blue,[0,0,0],[0.176,0.049,0.259],0.093,{ steps: 12 })
    s.rod(c.steel,[0.025,0.01,0.035],[0.103,0.029,0.152],0.121,{ steps: 12 })
    s.drum(c.brass,[0.16,0.05,0.235],0.116,0.058,{ rot: [halfPi,0,-0.584], steps: 16 })
    s.hull(c.paint,[0.177,0.045,0.226],[
      [-0.052,0.102,0.111],[0.026,0.165,0.181],[0.119,0.191,0.204,0.004,0.011],
      [0.231,0.166,0.169,0.017,0.048],[0.318,0.119,0.118,0.031,0.044],
      [0.395,0.08,0.082,0.036,-0.004],[0.443,0.039,0.046,0.031,-0.049],
    ],{ rot: front, round: 0.83, steps: 20, gloss: 0.51 })
    s.hull(c.ivory,[0.177,0.045,0.226],[
      [0.308,0.125,0.127,0.03,0.048],[0.341,0.112,0.112,0.034,0.031],
    ],{ rot: front, round: 0.83, steps: 20, ink: 0.32 })
    bearing(s,0.363,0.054,0.324,0.073,c.ivory)
    s.oval(c.tyre,[0.085,0.017,0.62],[0.035,0.065,0.052],{ steps: 12, ink: 0.38 })
  })
  arm.scale.x = sign
  const finger = rig.part(arm,'可動パッド',[0.112,0.051,0.333],s => {
    s.hull(c.ivory,[0,0,0],[
      [-0.061,0.084,0.091],[0.016,0.087,0.111,0,-0.074],[0.113,0.076,0.104,0.006,-0.109],
      [0.205,0.066,0.079,0.017,-0.107],[0.249,0.043,0.049,0.022,-0.092],
    ],{ rot: front, round: 0.83, steps: 16 })
    s.oval(c.tyre,[-0.043,-0.023,0.218],[0.03,0.059,0.047],{ steps: 12, ink: 0.4 })
  })
  return { arm, finger, sign }
}

function walkingLeg(rig: Rig, sign: number, row: number) {
  const c = rig.colors
  const upper = rig.part(rig.root,'歩脚 / 基節',[0,0,0],s => {
    s.drum(c.ink,[0,-0.184,0],0.086,0.393,{ steps: 12 })
    s.hull(c.ivory,[0,0,0],[
      [-0.338,0.079,0.087],[-0.309,0.108,0.112],[-0.149,0.112,0.121],[-0.094,0.085,0.09],
    ],{ steps: 12 })
    s.oval(c.blue,[0,-0.409,0],[0.122,0.123,0.121],{ steps: 14 })
  })
  const lower = rig.part(rig.root,'歩脚 / 接地節',[0,0,0],s => {
    s.hull(c.paint,[0,0,0],[
      [-0.473,0.051,0.049],[-0.429,0.074,0.065],[-0.291,0.093,0.085],
      [-0.152,0.131,0.105],[-0.083,0.122,0.099],[-0.05,0.081,0.088],
    ],{ steps: 16, round: 0.86 })
    s.hull(c.trim,[0,0,0],[[-0.416,0.078,0.072],[-0.375,0.087,0.08]],{ steps: 16, ink: 0.3 })
    s.drum(c.brass,[0,-0.462,0],0.064,0.073,{ steps: 12, ink: 0.45 })
    s.oval(c.tyre,[0,-0.526,0],[0.07,0.07,0.07],{ steps: 12, ink: 0.73, gloss: 0.05 })
  })
  const hip = new Vector3(), toe = new Vector3()
  const solve = leg(upper,lower,0.409,0.526,[0,1,0])
  const phaseShift = sign * (row === 0 ? -1 : 1) > 0 ? 0 : Math.PI
  return (body: Group, phase: number, speed: number, lift: number, turn: number) => {
    const stride = Math.cos(phase + phaseShift) * speed, step = Math.max(0,-Math.sin(phase + phaseShift)) * speed
    hip.set(sign * (row ? 0.375 : 0.474),-0.115,row * 0.307).applyMatrix4(body.matrix)
    toe.set(sign * ((row ? 0.805 : 1.057) - 0.178 * lift) + 0.102 * stride * turn,
      0.07 + 0.137 * step + lift * 0.179, row * (0.621 - lift * 0.138) - 0.076 + 0.188 * stride * (1 - 0.28 * sign * turn))
    solve(hip,toe)
  }
}

export function tagane(rig: Rig): Animate {
  const body = deck(rig), { optic, gaze } = periscope(rig,body)
  const arms = sides.map(sign => gripper(rig,body,sign))
  const feet = sides.flatMap(sign => [-1,0,1].map(row => walkingLeg(rig,sign,row)))
  const stride = cadence(9.3,6.7)
  return (time,speed,lift,turn,action) => {
    const phase = stride(time,speed), pace = speed * (1 - 0.8 * lift)
    const rock = Math.sin(phase) * pace, idle = Math.sin(time * 2.13)
    body.position.set(rock * 0.044,0.592 + idle * 0.014 - 0.021 * Math.cos(phase * 2) * pace + 0.083 * lift - 0.054 * action,-0.063)
    body.rotation.set(0.034 * speed + 0.087 * action,0.031 * rock + 0.185 * turn,-0.031 * rock - 0.094 * turn)
    body.updateMatrix()
    for (const plant of feet) plant(body,phase,pace,lift,turn)
    optic.rotation.set(-0.091 + 0.058 * Math.sin(time * 1.86), 0.244 * turn + 0.107 * Math.sin(time * 1.33),0.051 * idle)
    optic.position.y = 0.226 + 0.027 * Math.sin(2.13 * time - 0.78) - 0.053 * action
    gaze(time,turn,action)
    for (const { arm, finger, sign } of arms) {
      arm.rotation.set(-0.078 * sign - 0.117 * Math.sin(time * 2.13 + sign) + 0.094 * sign * rock - 0.38 * action,
        -0.16 + 0.105 * sign * turn + 0.058 * idle,sign * 0.086 - 0.15 * action)
      finger.rotation.y = -0.179 - 0.122 * Math.sin(time * 3.12 + sign) - 0.418 * action
    }
  }
}
