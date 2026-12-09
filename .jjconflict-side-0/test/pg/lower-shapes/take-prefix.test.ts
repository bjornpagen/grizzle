/**
 * A take whose order leads with the columns of one read of its level (lower/shapes/take takeShape, sql/bind.ts
 * takenThrough and orderedOf): the order-prefix proof. The first k rows in the whole order are among the rows of that
 * read's first tie groups in the leading keys' order, so the read is bound by an index on the longest leading prefix of
 * the ORDER BY its columns cover, and PostgreSQL sorts each tie group alone (an Incremental Sort) and stops once k rows
 * are out. A take over a DISTINCT, the projection of a head that holds no key of a read, folds the DISTINCT into its own
 * level where every ORDER BY key and every target is a column of the DISTINCT's output, so SELECT DISTINCT … ORDER BY …
 * LIMIT k is the same first k distinct rows and its keys reach the read they order.
 *
 * On PostgreSQL 19, the take of the first k pairs of a self cross product, ordered first by the first item's lead and
 * tie and then by the second item's weight, its head holding no key of the second item, at two table sizes a factor of
 * four apart (SERVTOPK: serving's generated workload ~rxfzexf.0, whose self cross product of 20,000 rows hashed and
 * sorted every one of its 4·10^8 pairs behind the DISTINCT's fence, 48 s of PostgreSQL's CPU, where read in order it
 * reads 20,001).
 *
 * Oracle: a bound, the read's scans of Item read at most (t + 1) × (n + 1) rows, each scan's rows times its loops, n the
 * table's rows and t its leading tie group's: linear in n at a tie group's size, where the product is n².
 *
 * Features: k = 1 (a take of one row, its DISTINCT dropped) and k = 3 (its DISTINCT kept); both sizes; every pg_class
 * state.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	type PrefixFeature,
	prefixGen,
	runTakePrefix,
	takePrefixTemplate
} from "#test/pg/lower-shapes/take-prefix.fixtures.ts"
import { pgClassStates } from "#test/support/advice.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/**
 * A take ordered first by one read's columns reads that read's leading tie group times what each row joins, never the
 * whole product: its scans read at most (t + 1) × (n + 1) rows.
 */
export const aTakeOrderedByOneReadsPrefixReadsItsLeadingTieGroupTimesItsJoin = property.exhaust(
	finite(prefixGen),
	{
		box: "each form and pg_class state, its documents, nodes, attributes, other and further rows within their ranges",
		needs: { stored: Substrate.rolledBack(takePrefixTemplate) },
		situations: [
			"k = 1",
			"k = 3",
			"400 rows",
			"1600 rows",
			...Arr.map(pgClassStates, (s) => `with every table ${s}` as const)
		] satisfies ReadonlyArray<Reached<PrefixFeature>>,
		check:
			({ stored }, c) =>
			(drawn) =>
				Effect.gen(function* () {
					const { connection, value } = yield* stored
					yield* runTakePrefix(value.installed, connection, drawn, c)
				}),
		oracle: {
			kind: "universal",
			name: "bound: the read's scans of Item read at most (t + 1) × (n + 1) rows, n the table's rows and t its leading tie group's, at 400 and 1,600 rows"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/bind.ts",
				original:
					"\t\t\t\tif (ref?.table !== written || btreeColumn(table, ref.column) === undefined) {\n\t\t\t\t\tbreak\n",
				replacement:
					"\t\t\t\tif (ref?.table !== written || btreeColumn(table, ref.column) === undefined) {\n\t\t\t\t\treturn undefined\n",
				why: "An ordered read asks its index only for an ORDER BY its read's columns cover whole: the first read is read whole, the product formed and sorted, n + n² rows past (t + 1) × (n + 1)."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: '\t\t? "distinct"\n\t\t: undefined\n',
				replacement: "\t\t? undefined\n\t\t: undefined\n",
				why: "A take of k over a DISTINCT keeps its fence: the DISTINCT of the whole product is formed behind it before the take orders it, n + n² rows past (t + 1) × (n + 1) at k = 3."
			}
		]
	}
)
