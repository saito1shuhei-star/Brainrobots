import { SetBuilder, type Venue } from './stadium/build'
import { court } from './stadium/court'
import { festival, gulls } from './stadium/festival'
import { hill } from './stadium/hill'
import { pier } from './stadium/pier'
import { islands, sea } from './stadium/sea'
import { yard } from './stadium/yard'

export type { Venue }

export function createStadium(venue: Venue) {
  const set = new SetBuilder(venue)
  const water = sea(set)
  islands(set, water)
  court(set)
  festival(set)
  if (venue === 'pier') pier(set, water)
  if (venue === 'hill') hill(set, water)
  if (venue === 'yard') yard(set, water)
  if (venue !== 'yard') gulls(set)
  water.glimmer()
  return set.finish()
}
