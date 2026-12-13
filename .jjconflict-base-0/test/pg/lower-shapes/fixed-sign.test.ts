/**
 * A derived table's output its query fixes at a value by `=` is read as that value in its reader's conditions only
 * where its column's `=` is identity, two values it holds equal one value (ir/scalar.ts equalityIsIdentity): every
 * column's but a float's, whose -0 = 0, the one definition the binder fixes a column by and a plan states the columns
 * its index search's equalities bind at no value by (sql/bind.ts bindsAtValue, sql/plan.ts IndexSearch `loose`), which
 * Law 2 reads (test/support/advice.ts). At main ede1bd47 the binder read every such output so (sql/bind.ts
 * fixedThrough): a probe's readings at its value, an import bound at the probe's y whose x its query fixes by `x = y`,
 * filtered by the reading's sign bit, read the probe's, `floatBits(r1.y) < 0`, and the read held a probe of -0 beside a
 * reading of 0 and no probe of 0 beside a reading of -0, while it delivered the reading's x. Read by its own sign, x is
 * a column its scan binds and reads in its filter, which Law 2 admits of a column an `=` binds at no value, whose rows
 * of either sign its index condition reaches.
 *
 * On PostgreSQL 19, fixed-sign.fixtures.ts's signs: a probe at -0, 0 or 1 and two readings, each at -0, 0 or 1; the
 * read of each probe with each reading at its value whose sign bit is set, as a served Db of the full world runs it.
 *
 * Oracle: the read runs at PostgreSQL and holds exactly the probe beside each reading at its value of -0, computed from
 * the stored rows; and the plan laws over the read's flight (test/support/advice.ts servedRun). Specification: one
 * statement.
 *
 * Features: a reading's -0 at a probe's 0, a reading's 0 at a probe's -0, a reading of its probe's own sign, and none
 * at its probe's value.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	fixedSignTemplate,
	runSigned,
	type SignFeature,
	signGen
} from "#test/pg/lower-shapes/fixed-sign.fixtures.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/**
 * A reading the probe's value fixes is read by its own sign, -0 and 0 apart, and the read holds exactly the readings at
 * the probe's value whose sign bit is set.
 */
export const aFloatOutputFixedAtAValueIsReadAsItselfInItsReadersConditions = property.exhaust(
	finite(signGen),
	{
		box: "a probe at -0, 0 or 1 beside two readings, each at -0, 0 or 1",
		needs: { stored: Substrate.rolledBack(fixedSignTemplate) },
		situations: [
			"a reading's -0 at a probe's 0",
			"a reading's 0 at a probe's -0",
			"a reading of its probe's own sign",
			"no reading at its probe's value"
		] satisfies ReadonlyArray<Reached<SignFeature>>,
		check:
			({ stored }, c) =>
			(drawn) =>
				Effect.gen(function* () {
					const clone = yield* stored
					yield* runSigned(clone, drawn, c)
				}),
		oracle: {
			kind: "universal",
			name: "the read runs at PostgreSQL and holds exactly the probe beside each reading at its value whose sign bit is set"
		},
		kept: [],
		kills: [
			{
				file: "test/support/advice.ts",
				original:
					"\t\t\t\t\t...(stored && !read.loose.includes(column) && filters(scan, shown, column)\n",
				replacement: "\t\t\t\t\t...(stored && filters(scan, shown, column)\n",
				why: "Every stored column a scan binds held out of its filter, a float's an `=` binds at no value among them: the read of the readings at a probe's value, x bound in its index condition and read by its sign bit in its filter, fails Law 2."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\tcolumns.filter((c) => !bindsAtValue(columnTypes(table, c)))\n",
				replacement: "\tcolumns.filter((c) => bindsAtValue(columnTypes(table, c)))\n",
				why: "A plan states the columns an `=` binds at a value as those it binds at none, a float's not among them: the readings' x, bound at the probe's y, is held to Law 2's filter check, and the read, which reads x's sign bit in its filter, fails Law 2."
			}
		]
	}
)
