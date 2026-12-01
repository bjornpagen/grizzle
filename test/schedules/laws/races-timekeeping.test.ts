/** Generated races on the timekeeping family's laws. */

import { raceSuite } from "#test/schedules/laws/races.ts"
import { timekeepingHistory } from "#test/support/history/families.ts"

export const timekeepingRaces = raceSuite(import.meta, timekeepingHistory, [])
