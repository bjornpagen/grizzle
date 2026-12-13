/**
 * C5, plan once: each statement a call sends is one pg_stat_statements entry on every session (laws.ts planOnce): every
 * write's calls run on two sessions, the tapped one and one of its own, and no text the database ran holds two query
 * ids. A read of a write's stage names a temporary relation, another on each session, which PostgreSQL 19 jumbles by
 * its name (src/backend/nodes/queryjumblefuncs.c _jumbleRangeTblEntry_eref; parsenodes.h RangeTblEntry `relid`
 * query_jumble_ignore), so it is one entry on all of them. The bound is zero split texts.
 *
 * Oracle: pg_stat_statements, track all, every entry of the case's database by user, level and text.
 *
 * Space: drawn shapes (shapes.ts), every one with a write that carries a binding past its first stratum.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, Formatter } from "effect"
import { type BoundFeature, boundCase } from "#test/pg/plan-bounds/observed.ts"
import { shapeGen } from "#test/pg/plan-bounds/shapes.ts"
import { planOnce } from "#test/pg/plan-bounds/wire-laws.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** Each statement a call sends is one entry on every session. */
export const eachStatementACallSendsIsOneEntryOnEverySession = property.explore(shapeGen, {
	needs: { substrate: Substrate.fresh(baseSubstrate) },
	situations: ["a carried binding", "a two-strata write"] satisfies ReadonlyArray<
		Reached<BoundFeature>
	>,
	check:
		({ substrate }, c: Case<BoundFeature>) =>
		(s) =>
			boundCase(
				s,
				c.note,
				(_, o) => planOnce(o),
				"each statement is one entry on every session"
			).pipe(
				Effect.scoped,
				Effect.provideServiceEffect(
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				)
			),
	oracle: {
		kind: "postgresql",
		name: "pg_stat_statements, track all: every entry of the case's database by user, level and text"
	},
	budget: { floor: 2, steered: 8 },
	show: Formatter.format,
	kept: [],
	kills: [
		{
			file: "packages/engine/src/write/program/stages.ts",
			original: "\t\t\t\tstage: `grizzle_s_",
			replacement: `\t\t\t\tstage: \`grizzle_s_\${String(Math.random()).slice(2, 8)}_`,
			why: "A stage named by each compile apart, as a name of a session's own would be: a second Db's call reads stages of other names, so its statements are other texts, other prepared names and other entries, where one name of each (heading, rank) makes them one on every session."
		}
	]
})
