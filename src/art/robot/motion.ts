import { Group, Vector3 } from 'three'
import type { Point } from './workshop'

export type Animate = (time: number, speed: number, lift: number, turn: number, action: number) => void

const down = new Vector3(0, -1, 0)

// The foot is placed first. The knee is the intersection of the two link
// lengths in the requested bend plane, even as the body rolls independently.
export function leg(upper: Group, lower: Group, thigh: number, shin: number, bend: Point) {
  const pole = new Vector3(...bend), direction = new Vector3(), knee = new Vector3(), delta = new Vector3()
  function fit(link: Group, a: Vector3, b: Vector3, length: number) {
    link.position.copy(a)
    delta.subVectors(b, a)
    link.scale.y = delta.length() / length
    link.quaternion.setFromUnitVectors(down, delta.normalize())
  }
  return (hip: Vector3, ankle: Vector3) => {
    direction.subVectors(ankle, hip)
    const length = Math.max(0.001, direction.length())
    direction.divideScalar(length)
    const along = 0.5 * (length + (thigh * thigh - shin * shin) / length)
    const reach = Math.sqrt(Math.max(0, thigh * thigh - along * along))
    knee.copy(pole).addScaledVector(direction, -pole.dot(direction)).normalize()
      .multiplyScalar(reach).addScaledVector(direction, along).add(hip)
    fit(upper, hip, knee, thigh)
    fit(lower, knee, ankle, shin)
  }
}

// Speed changes the cadence without resetting the stride on acceleration.
export function cadence(base: number, range: number) {
  let last = -1, phase = 0
  return (time: number, speed: number) => {
    const rate = base + range * speed
    phase = last < 0 || time < last ? time * rate : phase + (time - last) * rate
    last = time
    return phase
  }
}
