import { hako } from './robot/hako'
import { mugi } from './robot/mugi'
import { tagane } from './robot/tagane'
import { tsubame } from './robot/tsubame'
import { Rig } from './robot/workshop'

export type Body = 'hako' | 'mugi' | 'tagane' | 'tsubame'
export type Paint = 'vermilion' | 'marine' | 'honey' | 'sage'

export function createRobot(body: Body, paint: Paint, number: number) {
  const rig = new Rig(paint, number)
  rig.root.name = body
  const update = ({ hako, mugi, tagane, tsubame })[body](rig)
  update(0, 0, 0, 0, 0)
  return { root: rig.root, update, dispose: () => rig.dispose() }
}
