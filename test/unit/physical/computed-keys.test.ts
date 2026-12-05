/**
 * A read of a table by an equality of a computed key, a function of its columns alone (sql/requests.ts ComputedKey),
 * reads an index of the key's expression (physical/indexes/coverage.ts coveredOf): a key of a fixed-width type its
 * expression states (a cast to bigint) by a B-tree of the expression, whose entry holds it; a key no bound sizes, a
 * text's, bound alone by a hash index on the expression, the hash index's entry the value's 4-byte hash code, and beside
 * an equality of a field by a B-tree over the field, the computed key a filter beside it. Over PersonEmail, keyed by its
 * person, its email a text no pattern bounds, read by its email's ASCII case fold as metis's sign-in reads it
 * (`lower(email) = lower($1)`, the missed-index ICE that stopped metis's generate, lane EXPR-INDEX), alone and beside
 * its org, by its email's byte length, and by whether it starts with "a" (starts_with, a builtin function's boolean, as
 * closed/null-rewrites' rewritten prefix tests read).
 *
 * Oracle: the rule, stated over the read's keys: one created index serving the request, a hash index of the fold alone,
 * a B-tree of the org beside it, a B-tree of the length or the prefix test, the request resolving to it: the hash index storing
 * and returning nothing, the org's B-tree storing the org and returning it, the expression's B-tree storing no column
 * and returning what it stores, as a B-tree does.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
import { assert, defined } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import type { IndexMethod } from "#compiler/core/identity.ts"
import { printExpr } from "#compiler/sql/print.ts"
import { succeeded } from "#test/support/assert.ts"
import {
	type ComputedRead,
	computedLookup,
	computedReads,
	computedText,
	installPeople
} from "#test/unit/physical/computed-keys.fixtures.ts"

/** What serves each read: its index's method, whether the index holds the computed key's expression, and what it stores. */
const served = (
	read: ComputedRead
): {
	readonly method: IndexMethod
	readonly expression: boolean
	readonly stores: number
	readonly returns: boolean
} => {
	switch (read) {
		case "the fold alone":
			return { method: "hash", expression: true, stores: 0, returns: false }
		case "the fold beside the org":
			return { method: "btree", expression: false, stores: 1, returns: true }
		case "the length alone":
		case "the prefix test alone":
			return { method: "btree", expression: true, stores: 0, returns: true }
	}
}

/** A read by a computed key reads an index of its expression, a hash index where no bound sizes it; beside a field's equality, a B-tree of the field. */
export const aReadByAComputedKeyReadsAnIndexOfItsExpression = property.exhaust(
	finite((source) => element(computedReads)(source)),
	{
		needs: {},
		box: "a read of PersonEmail by its email's ASCII case fold, alone and beside its org, by its email's byte length and by its prefix test",
		situations: computedReads satisfies ReadonlyArray<Reached<ComputedRead>>,
		check: (_, c: Case<ComputedRead>) => (read) =>
			Effect.sync(() => {
				const request = computedLookup(read)
				const installation = succeeded(installPeople([request]))
				const created = Arr.filter(
					installation.indexes,
					(x) =>
						x.relation === "PersonEmail" &&
						x.index.kind === "created" &&
						x.requests.includes(request)
				)
				const keyTexts = Arr.flatMap(installation.statements, (st) =>
					st.kind === "createIndex"
						? [
								Arr.map(st.keys, (k) =>
									k.key.kind === "expr" ? printExpr(k.key.expr) : k.key.column
								)
							]
						: []
				)
				const host = defined(created[0], `the created index serving the read by ${read}`)
				const ref = installation.resolve(request, undefined)
				const expected = served(read)
				assert.deepEqual(
					{
						indexes: created.length,
						keys: host.keys.length,
						method: ref.method,
						name: ref.name.name,
						expression: Arr.some(keyTexts, (ks) => Arr.contains(ks, computedText(read))),
						stores: ref.stores.length,
						returns: ref.returns
					},
					{
						indexes: 1,
						keys: 1,
						method: expected.method,
						name: host.index.name,
						expression: expected.expression,
						stores: expected.stores,
						returns: expected.returns
					},
					`the read by ${read} reads one created index\n${Arr.join(
						Arr.map(keyTexts, (ks) => Arr.join(ks, ", ")),
						"; "
					)}`
				)
				c.note(read)
			}),
		oracle: {
			kind: "specification",
			name: "one index serving the read: a hash index of the fold alone, a B-tree of the org beside it, a B-tree of the length, the request resolved to it"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/indexes/coverage.ts",
				original: '(relation.stored || (keys.length === 1 && keys[0].column.kind === "computed"))',
				replacement: "relation.stored",
				why: "A read by a computed key alone, whose value no bound sizes, finds no hash index of its expression: no B-tree entry holds it, and the installation is refused (metis's sign-in, `lower(email) = lower($1)`)."
			},
			{
				file: "packages/engine/src/sql/requests.ts",
				original:
					'\t\t\treturn e.fn.kind === "builtin" ? fixedOf(fixedResults[e.fn.name], typing) : undefined\n',
				replacement: "\t\t\treturn undefined\n",
				why: "A builtin function's fixed-width result is read as a value no bound sizes: the prefix test's read is served by a hash index of a boolean, every row of one value in one bucket chain, where a B-tree of the expression holds it in a byte."
			},
			{
				file: "packages/engine/src/physical/indexes/coverage.ts",
				original: "\t\treturn computedDatum(k.column.expr, relation.types)\n",
				replacement: "\t\treturn undefined\n",
				why: "A computed key of a fixed-width type is read as one no bound sizes: the byte length's read is served by a hash index, where a B-tree of the expression holds it, orders it and serves a range."
			}
		]
	}
)
