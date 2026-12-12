import type { Codebook } from "#compiler/ir/codes.ts"
import { fenceQuery } from "#compiler/plan/migration.ts"
import type { FlightWrite, WriteAdvice } from "#compiler/runtime/write/flight.ts"
import { noAdvice } from "#compiler/sql/advice.ts"
import { flightOf, type ServableWrite } from "#compiler/write/program/served.ts"

/**
 * A write's advice where no installation resolves its indexes: none under either transport (sql/advice.ts noAdvice),
 * which an offline test's flight carries, since no server plans it.
 */
export const offlineAdvice: WriteAdvice = Object.freeze({ bound: noAdvice, staged: noAdvice })

/** A write compiled in process as an offline test binds it (write/program/served.ts flightOf), under `codes`, with no
 * advice (offlineAdvice), its stages made under the fence of a ledger no server holds, which no offline test runs. */
export const offlineFlight = (servable: ServableWrite, codes: Codebook): FlightWrite =>
	flightOf(servable, codes, offlineAdvice, offlineFence)

/** The fence over a ledger no server holds, which an offline write's stage texts take and no offline test runs. */
export const offlineFence = fenceQuery("offline")
