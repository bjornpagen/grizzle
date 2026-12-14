/**
 * An installation prints none of the queries PL/pgSQL hands the planner of its routines: what the plan laws plan a
 * routine by (sql/bind.ts plannedOf) is printed where they ask for it (test/support/advice.ts routineScopes), of the
 * routine the installation creates, where every installation printed each routine's queries again beside its own print
 * and kept them (physical/install/compile.ts Installation `routines`), which nothing of the installation, its files or its
 * snapshot reads (metis's suite installation at grizzle 7235ddbb: its 7,300 routines' queries, ~5.5 s of its generate).
 *
 * The box: violation-reads' unit-local box, a key of Known, a check of its base, or a selection of it contained in
 * another derived relation, each installing its judge's routines.
 *
 * Oracle: the counted calls of the installation's compile (kernel/calls.ts callCounts of printPlannedQuery): none.
 */
import { assert, defined } from "@bjornpagen/testing/assert"
import { callCounting } from "@bjornpagen/testing/calls"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { firstCodebook } from "#compiler/ir/codes.ts"
import { completeInstallOptions } from "#compiler/physical/complete.ts"
import { own, rostersOf } from "#compiler/schema/own.ts"
import { schemaDescOf } from "#compiler/schema/schema.ts"
import { succeeded } from "#test/support/assert.ts"
import { fixtureInstallation } from "#test/support/compile.ts"
import { callCounts } from "#test/support/kernel/calls.ts"
import type { CountedFunction } from "#test/support/kernel/coverage.ts"
import { testKey } from "#test/support/kernel/key.ts"
import { unitCaseGen, unitSchemaOf } from "#test/unit/laws/violation-reads.fixtures.ts"

/** The one printer of a query PL/pgSQL hands the planner (sql/print.ts printPlannedQuery). */
const plannedSites = Object.freeze({
	printPlannedQuery: {
		file: "packages/engine/src/sql/print.ts",
		name: "printPlannedQuery"
	} satisfies CountedFunction
})

/**
 * An installation's compile prints no query PL/pgSQL hands the planner of any routine it installs.
 *
 * Budget: every case of the unit-local box, none printed.
 */
export const anInstallationPrintsNoneOfItsRoutinesPlannedQueries = property.exhaust(
	finite(unitCaseGen),
	{
		needs: { calls: callCounting },
		situations: [],
		check: () => (c) =>
			Effect.gen(function* () {
				const owned = succeeded(
					own(defined(schemaDescOf(unitSchemaOf(c)), "the case's description"))
				)
				const options = completeInstallOptions(
					owned,
					testKey,
					[],
					[],
					firstCodebook(rostersOf(owned)),
					"pinned"
				)
				const [installation, counted] = yield* callCounts(
					Effect.sync(() => fixtureInstallation(owned, options)),
					plannedSites
				)
				assert.ok(
					succeeded(installation).routines.length > 0,
					`the ${c.law} case installs routines`
				)
				assert.equal(
					counted.printPlannedQuery,
					0,
					`the ${c.law} case's installation prints none of its routines' planned queries`
				)
			}),
		oracle: {
			kind: "specification",
			name: "the counted planned-query prints of the installation's compile"
		},
		box: "violation-reads' unit-local box: a key of Known, a check of its base, or a selection of it contained in another derived relation",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\tfn: bound,\n\tplan: binder.plan()\n})",
				replacement: "\tfn: bound,\n\tplan: (plannedOf(bound, new Map()), binder.plan())\n})",
				why: "Each bound routine prints the queries PL/pgSQL hands the planner of it again beside its own print: metis's suite installation its 7,300 routines' queries, which nothing of the installation reads."
			}
		]
	}
)
