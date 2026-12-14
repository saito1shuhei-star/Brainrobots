import { Vector3, type Group } from 'three'
import { bolt, eyes, serial } from './details'
import { cadence, type Animate } from './motion'
import { flat, front, halfPi, side, sides, type Rig } from './workshop'

function boat(rig: Rig) {
  const c = rig.colors
  return rig.part(rig.root,'ツバメ / 飛行艇の船殻',[0,0.641,0],s => {
    const shape = { round: 0.89, steps: 40, warp: (p: Vector3) => {
      p.x *= 1 + Math.min(0.13, p.z * 0.55)
      p.y += Math.pow(Math.max(0, Math.abs(p.z) - 0.36),2) * (p.z > 0 ? 0.275 : 0.508)
    }}
    s.hull(c.trim,[0,0,0],[
      [-0.387,0.053,0.202,0.187],[-0.357,0.116,0.381,0.142],[-0.269,0.233,0.556,0.101],
      [-0.153,0.327,0.732,0.068],[-0.051,0.39,0.837,0.048],[0.006,0.406,0.861,0.046],
    ],shape)
    s.hull(c.ink,[0,0,0],[
      [-0.022,0.388,0.844,0.048],[-0.002,0.418,0.893,0.049],
      [0.035,0.422,0.894,0.048],[0.052,0.399,0.879,0.046],
    ],{ ...shape, ink: 0.56, gloss: 0.16 })
    s.hull(c.ivory,[0,0,0],[
      [0.023,0.4,0.878,0.05],[0.064,0.421,0.887,0.046],[0.133,0.411,0.851,0.037],
      [0.197,0.379,0.741,0.04],[0.247,0.345,0.596,0.072],[0.261,0.277,0.401,0.103],
    ],shape)
    s.hull(c.paint,[0,0,0],[
      [0.156,0.394,0.74,0.082],[0.204,0.406,0.694,0.111],[0.256,0.388,0.601,0.147],
      [0.277,0.324,0.523,0.161],
    ],{ ...shape, ink: 0.72 })
    s.at([0,0.111,0.928],[-0.299,0,0],() => {
      s.drum(c.blue,[0,0,0],0.088,0.043,{ rot: front, steps: 20, ink: 0.62 })
      s.drum(c.brass,[0,0,0.027],0.068,0.028,{ rot: front, steps: 20, ink: 0.46 })
      s.oval(c.paper,[0,0,0.042],[0.049,0.049,0.023],{ steps: 16, gloss: 0.71, ink: 0 })
    })
    s.pair(() => {
      s.at([0.233,0.15,0.819],[0,0.76,0],() => {
        for (let i = 0; i < 3; ++i) s.box(c.trim,[0.046 * i,0,0],[0.023,0.057,0.054],
          0.011,{ ...flat, rot: [0,0,-0.24] })
      })
      s.box(c.steel,[0.392,0.117,0.035],[0.13,0.164,0.411],0.057)
      s.rod(c.blue,[0.196,-0.179,0.315],[0.497,-0.457,0.406],0.049,{ steps: 10, ink: 0.72 })
      s.rod(c.steel,[0.181,-0.121,-0.336],[0.497,-0.479,-0.249],0.043,{ steps: 10, ink: 0.63 })
      s.rod(c.pewter,[0.252,-0.124,-0.276],[0.505,-0.472,0.394],0.015,{ steps: 8, ink: 0.31 })
      s.rod(c.brass,[0.409,-0.378,0.38],[0.478,-0.442,0.406],0.056,{ ink: 0.45 })
    })
    s.hull(c.ivory,[0,0,0],[
      [-1.045,0.048,0.043,-0.262],[-1.009,0.09,0.069,-0.251],[-0.873,0.119,0.109,-0.218],
      [-0.642,0.175,0.139,-0.161],[-0.412,0.221,0.171,-0.101],
    ],{ rot: front, steps: 20, ink: 0.72 })
    s.at([0,0.218,-0.844],[0,0,0],() => {
      s.pair(() => {
        s.hull(c.paint,[0,0,0],[
          [0.014,0.049,0.195],[0.228,0.045,0.181,-0.038,-0.031],
          [0.371,0.037,0.122,-0.098,-0.086],[0.408,0.024,0.068,-0.117,-0.107],
        ],{ rot: side, steps: 16 })
        s.hull(c.paint,[0.295,0.018,-0.076],[
          [-0.047,0.039,0.127],[0.051,0.049,0.173],[0.156,0.047,0.144,-0.026,0.026],
          [0.308,0.041,0.098,-0.083,0.073],[0.362,0.032,0.069,-0.113,0.09],[0.378,0.014,0.043,-0.125,0.095],
        ],{ steps: 16, round: 0.82 })
        s.hull(c.ivory,[0.295,0.018,-0.076],[
          [0.22,0.048,0.129,-0.049,0.046],[0.276,0.046,0.112,-0.071,0.063],
        ],{ steps: 16, round: 0.82, ink: 0 })
      })
      s.oval(c.gold,[0,0.041,-0.195],[0.053,0.054,0.053],{ steps: 14, ink: 0.56 })
    })
  })
}

function canopy(rig: Rig, hull: Group) {
  const c = rig.colors
  const roof = rig.part(hull,'展望窓',[0,0.221,0.166],s => {
    s.hull(c.blue,[0,0,0],[
      [-0.016,0.381,0.542,0.022],[0.017,0.419,0.586,0.027],[0.07,0.409,0.579,0.022],
    ],{ round: 0.77, steps: 36, ink: 0.59 })
    s.hull(c.glass,[0,0,0],[
      [0.032,0.385,0.565,0.028],[0.074,0.405,0.578,0.026],[0.179,0.401,0.573,0.016],
      [0.283,0.364,0.529,-0.004],[0.361,0.305,0.45,-0.027],[0.392,0.234,0.368,-0.034],
    ],{ steps: 40, round: 0.8, gloss: 0.23, ink: 0.75 })
    s.hull(c.ivory,[0,0,0],[
      [0.281,0.343,0.491,-0.009],[0.299,0.376,0.531,-0.009],[0.328,0.37,0.521,-0.019],
      [0.397,0.318,0.451,-0.049],[0.453,0.228,0.349,-0.077],[0.481,0.133,0.222,-0.092],
      [0.49,0.063,0.122,-0.098],
    ],{ round: 0.849, steps: 36, gloss: 0.57 })
    s.pair(sign => {
      s.pipe(c.pewter,[[0.334,0.031,0.437],[0.337,0.133,0.424],[0.309,0.239,0.392],[0.269,0.31,0.387]],
        0.021,{ ink: 0.39, steps: 9 })
      s.pipe(c.steel,[[0.371,0.037,-0.28],[0.367,0.132,-0.285],[0.343,0.231,-0.274],[0.311,0.326,-0.269]],
        0.039,{ ink: 0.44, steps: 9 })
      s.oval(c.reflection,[0.229,0.239,0.49],[0.058,0.014,0.012],
        { rot: [-0.28,0.59,0.137], steps: 10, ink: 0, gloss: -0.56 })
      s.at([0.39,0.178,0.041],[0,halfPi,0.091],() => {
        s.box(c.paint,[0,0,0],[0.327,0.217,0.049],0.023,{ ink: 0.5 })
        s.at([0,0,0.026],[0,0,0],() => serial(s,c.paper,rig.number,0.155),sign < 0)
      })
    })
    s.at([0,0.182,-0.54],[0,Math.PI,0],() => {
      s.box(c.steel,[0,0,0],[0.231,0.207,0.047],0.022,{ ink: 0.56 })
      for (let i = -1; i <= 1; i++) s.box(c.blue,[0,i * 0.05,0.027],[0.152,0.024,0.018],0.008,flat)
    })
    s.drum(c.paint,[0,0.481,-0.146],0.099,0.071,{ steps: 20, ink: 0.6 })
    s.drum(c.gold,[0,0.537,-0.146],0.065,0.068,{ steps: 16, ink: 0.52 })
    s.oval(c.gold,[0,0.57,-0.146],[0.064,0.036,0.064],{ ink: 0.56, steps: 16, gloss: 0.81 })
  })
  return eyes(rig,roof,[0,0.165,0.578],0.145,0.15,0.303,0xffec9d)
}

function float(rig: Rig, sign: number) {
  const c = rig.colors
  const pontoon = rig.part(rig.root,'フロート',[sign * 0.504,0.115,0.063],s => {
    const form = { rot: front, steps: 20, round: 0.81 }
    s.hull(c.blue,[0,0,0],[
      [-0.684,0.034,0.03,-0.051],[-0.604,0.074,0.055,-0.033],
      [-0.246,0.114,0.088,0.027],[0.334,0.131,0.084,0.031],[0.446,0.126,0.077,0.022],
    ],form)
    s.hull(c.ivory,[0,0,0],[
      [-0.669,0.033,0.022,-0.062],[-0.582,0.078,0.051,-0.054],[-0.248,0.118,0.074,-0.031],
      [0.336,0.136,0.084,-0.033],[0.446,0.128,0.078,-0.039],
    ],{ ...form, ink: 0.59 })
    s.hull(c.paint,[0,0,0],[
      [0.425,0.136,0.119,-0.01],[0.559,0.118,0.106,-0.036],
      [0.663,0.085,0.076,-0.069],[0.711,0.037,0.039,-0.079],
    ],form)
    s.box(c.steel,[0,0.086,0.326],[0.141,0.092,0.152],0.037,{ ink: 0.61 })
    s.box(c.steel,[0,0.085,-0.305],[0.107,0.067,0.117],0.029,{ ink: 0.56 })
  })
  return { pontoon, sign }
}

function fan(rig: Rig, hull: Group, sign: number) {
  const c = rig.colors
  const wing = rig.part(hull,'水上翼と送風機',[sign * 0.314,0.114,-0.049],s => {
    s.hull(c.ivory,[0,0,0],[
      [0.021,0.076,0.32,0.044],[0.223,0.084,0.353,0.018,-0.033],
      [0.544,0.069,0.318,-0.039,-0.085],[0.656,0.059,0.276,-0.082,-0.111],
    ],{ rot: side, steps: 20, round: 0.82 })
    s.hull(c.paint,[0,0,0],[
      [0.643,0.066,0.296,-0.074,-0.107],[0.762,0.059,0.249,-0.116,-0.136],
      [0.831,0.042,0.169,-0.152,-0.165],[0.856,0.018,0.082,-0.17,-0.179],
    ],{ rot: side, steps: 20, round: 0.82, ink: 0.62 })
    s.oval(sign > 0 ? 0xdf5140 : 0x4eb596,[0.797,0.166,0.047],[0.043,0.036,0.044],{ steps: 12, ink: 0.57 })
    s.at([0.403,0.119,0.156],[0,0,0],() => {
      s.hull(c.paint,[0,0,0],[
        [-0.516,0.046,0.045],[-0.463,0.091,0.094],[-0.289,0.152,0.156],
        [-0.063,0.215,0.219],[0.157,0.239,0.241],[0.218,0.219,0.221],
      ],{ rot: front, steps: 28 })
      s.drum(c.ivory,[0,0,0.189],0.239,0.077,{ rot: front, steps: 28, ink: 0.68 })
      s.drum(c.ink,[0,0,0.224],0.208,0.042,{ rot: front, steps: 28, gloss: 0.08, ink: 0.5 })
      s.drum(c.steel,[0,0,0.245],0.121,0.019,{ rot: front, steps: 24, ink: 0.36 })
      s.at([0,0,-0.478],[0,Math.PI,0],() => {
        s.drum(c.blue,[0,0,0],0.091,0.074,{ rot: front, steps: 16 })
        s.drum(c.brass,[0,0,0.038],0.068,0.026,{ rot: front, steps: 16, ink: 0.46 })
      })
    })
  })
  wing.scale.x = sign
  const rotor = rig.part(wing,'三枚羽根',[0.403,0.119,0.434],s => {
    for (let i = 0; i < 3; i++) s.at([0,0,0],[0,0,i * 2 * Math.PI / 3],() => {
      s.hull(c.pewter,[0,0,0],[
        [0.027,0.018,0.017],[0.089,0.04,0.015,0,0.01],[0.143,0.042,0.013,0,0.026],
        [0.186,0.021,0.01,0,0.044],
      ],{ steps: 12, ink: 0.51, gloss: 0.44 })
      s.hull(c.gold,[0,0,0],[
        [0.144,0.044,0.015,0,0.026],[0.179,0.032,0.014,0,0.04],[0.189,0.016,0.011,0,0.045],
      ],{ steps: 12, ink: 0.39 })
    })
    s.drum(c.trim,[0,0,0.01],0.084,0.067,{ rot: front, steps: 20, ink: 0.66 })
    s.oval(c.gold,[0,0,0.045],[0.064,0.064,0.062],{ steps: 16, gloss: 0.72, ink: 0.46 })
    bolt(s,[0,0,0.105],0.021,c.steel)
  })
  return { wing, rotor, sign }
}

export function tsubame(rig: Rig): Animate {
  const hull = boat(rig), gaze = canopy(rig,hull)
  const wings = sides.map(sign => fan(rig,hull,sign)), floats = sides.map(sign => float(rig,sign))
  const spin = cadence(1.78,21.5)
  return (time,speed,lift,turn,action) => {
    const flight = Math.max(lift, speed * 0.62)
    const idle = Math.sin(2.34 * time), bounce = Math.sin(time * 5.41) * flight
    const phase = spin(time,Math.min(1,flight + 0.28 * action + 0.43 * speed))
    const bank = -0.324 * turn * (0.35 + 0.65 * flight) + 0.021 * Math.sin(time * 1.72)
    const pitch = 0.017 * idle + 0.076 * speed - 0.119 * lift + 0.054 * action
    const rise = 0.213 * flight + 0.039 * bounce + 0.034 * action + 0.081 * Math.abs(turn)
    hull.position.y = 0.641 + rise + 0.012 * idle
    hull.rotation.set(pitch,0.048 * turn + 0.022 * Math.sin(time * 1.34),bank)
    for (const { wing, rotor, sign } of wings) {
      wing.rotation.z = sign * (0.045 + 0.037 * idle + 0.053 * bounce + 0.138 * action - 0.071 * turn * sign)
      wing.rotation.x = -0.089 * lift
      rotor.rotation.z = phase + sign * 0.404
    }
    for (const { pontoon, sign } of floats) {
      pontoon.position.x = 0.504 * sign + 0.411 * Math.sin(bank)
      pontoon.position.y = 0.115 + rise + flight * (0.052 + 0.49 * sign * Math.sin(bank))
      pontoon.rotation.set(pitch * flight,-0.016 * sign,bank * flight)
    }
    gaze(time,turn,action)
  }
}
