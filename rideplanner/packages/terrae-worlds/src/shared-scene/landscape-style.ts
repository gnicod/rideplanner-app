import type { LivingRegion } from '../shared/open-world/living-worlds'
import { REGIONAL_GROUND } from './regional-ground'

type Wall = 'dryStone' | 'slate' | 'adobe' | 'ashlar'
type Rail = 'chestnut' | 'cedarRail' | 'bambooRail'
export type Span = 'rubble' | 'lattice' | 'iron' | 'lashed' | 'dressed'
function kit(wall: Wall, rail: Rail, span: Span, bark: string, trim: string) {
  return { wall, rail, span, bark, trim }
}

// Timber, masonry, crossing style and the two local paint colours.
export const LANDSCAPES = {
  catalunya: kit('dryStone', 'chestnut', 'dressed', '794332', 'efbc6a'),
  jura: kit('slate', 'cedarRail', 'lattice', '65432c', 'be7b35'),
  alps: kit('ashlar', 'cedarRail', 'iron', '624336', 'bd342a'),
  ardennes: kit('slate', 'chestnut', 'rubble', '594334', 'b59864'),
  dales: kit('dryStone', 'chestnut', 'rubble', '64533a', 'c8ac73'),
  outback: kit('adobe', 'chestnut', 'iron', 'b7895f', 'bb512d'),
  canaries: kit('dryStone', 'chestnut', 'rubble', '87442c', 'ea7b31'),
  provence: kit('ashlar', 'chestnut', 'dressed', '6d4632', 'bba47b'),
  japan: kit('ashlar', 'bambooRail', 'lashed', '603c40', 'cc3323'),
  dolomites: kit('slate', 'cedarRail', 'iron', '693d2e', 'de422a'),
  atlantic: kit('dryStone', 'chestnut', 'dressed', '664e35', '237a9c'),
  pyrenees: kit('slate', 'cedarRail', 'rubble', '6d4023', 'e2c47f'),
  cappadocia: kit('ashlar', 'chestnut', 'dressed', '774833', '9f462b'),
  norway: kit('slate', 'cedarRail', 'iron', '563d31', 'a73326'),
  iceland: kit('dryStone', 'chestnut', 'iron', '806450', 'e7ac39'),
  tuscany: kit('dryStone', 'chestnut', 'dressed', '694430', 'ab502f'),
  rockies: kit('slate', 'cedarRail', 'lattice', '744023', 'db962e'),
  utah: kit('ashlar', 'chestnut', 'iron', '79422c', 'ad4530'),
  asturias: kit('dryStone', 'chestnut', 'rubble', '583429', '9b8464'),
  china: kit('ashlar', 'bambooRail', 'dressed', '6c3120', 'c83d21'),
  mexico: kit('adobe', 'chestnut', 'dressed', '883b26', '108887'),
  peru: kit('ashlar', 'chestnut', 'lashed', '673d2a', 'bb3729'),
  bali: kit('dryStone', 'bambooRail', 'lashed', '804828', 'fab233'),
  patagonia: kit('slate', 'chestnut', 'iron', '764733', 'b23627'),
  newzealand: kit('dryStone', 'cedarRail', 'lattice', '573d2b', 'e9c477'),
  lapland: kit('slate', 'cedarRail', 'lattice', '744434', 'a53e33'),
  jordan: kit('adobe', 'chestnut', 'dressed', '824427', 'd8924a'),
  egypt: kit('adobe', 'chestnut', 'dressed', '7b532c', '2c8a9e'),
  sweden: kit('dryStone', 'cedarRail', 'lattice', '9e3828', 'e8cb87'),
  scotland: kit('dryStone', 'chestnut', 'rubble', '614335', 'ad7941'),
  vietnam: kit('slate', 'bambooRail', 'lashed', '75512c', 'd48730'),
  nepal: kit('slate', 'chestnut', 'lashed', '65524b', 'cf8831'),
  greece: kit('ashlar', 'chestnut', 'dressed', '76563a', '3075a5'),
  cape: kit('ashlar', 'chestnut', 'iron', '70402e', 'b15134'),
  ardennaise: kit('slate', 'chestnut', 'rubble', '59423a', 'ac5637'),
  flandrienne: kit('ashlar', 'cedarRail', 'iron', '593c2b', 'c39936'),
  rio: kit('ashlar', 'cedarRail', 'iron', '674129', '14999c'),
} as const satisfies Record<LivingRegion, ReturnType<typeof kit>>

export function landscapeStyle(id: string) {
  if (!Object.hasOwn(LANDSCAPES, id)) return
  const region = id as LivingRegion
  return { ...LANDSCAPES[region], colours: REGIONAL_GROUND[region].colours }
}
export type LandscapeStyle = NonNullable<ReturnType<typeof landscapeStyle>>
