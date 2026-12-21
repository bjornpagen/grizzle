/**
 * The checks project's root layer, as v1's (qti-pie checks at grizzle C4: Checks, then CheckPulls over it): one read,
 * a pull and its stored count by the pull's key, its principal and the principal's login, the login contract an
 * installation serves.
 */

import * as g from "@bjornpagen/grizzle/schema"
import { Checks, Pull } from "./Checks.schema.ts"

export const CheckPulls = g.layer("CheckPulls", [Checks], [], [])

/** A pull's stored count of tests, by its key. */
export const pullTestsOf = g
	.query("pullTestsOf", CheckPulls)
	.params({ store: g.str.matchingWithin(g.regexDotAll("^.*$"), 256), source: g.natural })
	.rule((r, p) => {
		const { u } = r.vars({ u: Pull })
		return r
			.atom(Pull, { store: p.store, source: p.source, tests: u.tests })
			.project({ tests: u.tests })
	})

export const check_reader = g.principal(
	"check_reader",
	CheckPulls,
	[],
	[pullTestsOf],
	[],
	[],
	[],
	[g.policy(Pull, g.allTuples)],
	[],
	[]
)

export const check_reader_app = g.loginRole(
	"check_reader_app",
	CheckPulls,
	[check_reader],
	4,
	10_000
)
