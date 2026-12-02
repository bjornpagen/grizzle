/**
 * A read of a table by an equality of a computed key, a function of its columns alone (sql/requests.ts ComputedKey),
 * reads an index of the key's expression (physical/indexes/coverage.ts coveredOf): bound alone, by a hash index on the
 * expression, since no bound sizes the value and no B-tree entry is proved to hold it, the hash index's entry the
 * value's 4-byte hash code; beside an equality of a field, by a B-tree over the field, the computed key a filter beside
 * it. Over PersonEmail, keyed by its person, its email a text no pattern bounds, read by its email's ASCII case fold as
 * metis's sign-in reads it (`lower(email) = lower($1)`, the missed-index ICE that stopped metis's generate, lane
 * EXPR-INDEX), alone and beside its org.
 *
 * Oracle: the rule, stated over the read's keys: one created index serving the request, a hash index of the one
 * expression key `lower(email COLLATE "C")` for the fold alone, a B-tree of the org alone beside it, the request
 * resolving to it: the hash index storing and returning nothing, the B-tree storing the org and returning it.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
import { assert, defined } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { printExpr } from "#compiler/sql/print.ts"
import { succeeded } from "#test/support/assert.ts"
import {
	foldedLookup,
	foldedText,
	installPeople
} from "#test/unit/physical/computed-keys.fixtures.ts"

type ComputedFeature =
	| "the fold alone, through a hash index of it"
	| "the fold beside the org, a filter beside a B-tree of the org"

const places = ["alone", "beside the org"] as const

/** A read by a computed key alone reads a hash index of its expression; beside a field's equality, a B-tree of the field. */
export const aReadByAComputedKeyReadsAnIndexOfItsExpression = property.exhaust(
	finite((source) => element(places)(source)),
	{
		needs: {},
		box: "a read of PersonEmail by its email's ASCII case fold, alone and beside its org",
		situations: [
			"the fold alone, through a hash index of it",
			"the fold beside the org, a filter beside a B-tree of the org"
		] satisfies ReadonlyArray<Reached<ComputedFeature>>,
		check: (_, c: Case<ComputedFeature>) => (beside) =>
			Effect.sync(() => {
				const request = foldedLookup(beside)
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
				const alone = beside === "alone"
				assert.deepEqual(
					{
						indexes: Arr.map(created, (x) => ({ method: x.method, keys: x.keys.length })),
						expression: Arr.some(keyTexts, (ks) => Arr.contains(ks, foldedText))
					},
					{
						indexes: [{ method: alone ? "hash" : "btree", keys: 1 }],
						expression: alone
					},
					`the read by the fold ${beside} reads one created index ${alone ? "of the fold" : "of the org"}\n${Arr.join(
						Arr.map(keyTexts, (ks) => Arr.join(ks, ", ")),
						"; "
					)}`
				)
				const ref = installation.resolve(request)
				const host = defined(created[0], "the created index")
				assert.deepEqual(
					{
						name: ref.name.name,
						method: ref.method,
						stores: ref.stores.length,
						returns: ref.returns
					},
					alone
						? { name: host.index.name, method: "hash", stores: 0, returns: false }
						: { name: host.index.name, method: "btree", stores: 1, returns: true },
					`the read by the fold ${beside} resolves to its index`
				)
				c.note(
					alone
						? "the fold alone, through a hash index of it"
						: "the fold beside the org, a filter beside a B-tree of the org"
				)
			}),
		oracle: {
			kind: "specification",
			name: "one index serving the read: a hash index of the fold's expression alone, a B-tree of the org beside it, the request resolved to it"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/indexes/coverage.ts",
				original: '(relation.stored || (keys.length === 1 && keys[0].column.kind === "computed"))',
				replacement: "relation.stored",
				why: "A read by a computed key alone, whose value no bound sizes, finds no hash index of its expression: no B-tree entry holds it, and the installation is refused (metis's sign-in, `lower(email) = lower($1)`)."
			}
		]
	}
)
