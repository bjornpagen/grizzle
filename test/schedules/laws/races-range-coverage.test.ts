/** Generated races on the range coverage family's laws. */

import { raceSuite } from "#test/schedules/laws/races.ts"
import { rangeCoverageHistory } from "#test/support/history/families.ts"

export const rangeCoverageRaces = raceSuite(import.meta, rangeCoverageHistory, [])
