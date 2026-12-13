/**
 * ChangeSet#deleteWhere (write/changeset/value.ts) is the delete of the query each of its selections is: over the
 * ChangeSet agreement's Work (test/support/agreement/changeset-schema.ts), and over a role that writes a world entry, a
 * ChangeSet begun empty, after a stratum, or with a parameter bound, given one deleteWhere of a record of relations,
 * each key's selection at least one of the fields its delete's rows state, each equal to a parameter or a literal, is
 * one Description (its identity, source locations aside) with the same ChangeSet given one delete of each key's query,
 * in any order, `match(R, x).where(eq(x.f, value), …).find(x)` over the rows as a delete names them, and compiles to
 * its plan, statement by statement in both realizations, or is refused for the same reason. The oracle is the
 * specification: deleteWhere builds the query its selection states (ir/desc.ts selectionQuery). A case
 * may plant one fault a JavaScript caller can make, each refused as MalformedDescription: a selection of no field, a
 * field its rows do not state, a variable or a scalar term in place of a parameter, a key of a closed relation or of
 * none, a selection that is no record.
 *
 * Features: one key, four keys or more, several fields, a literal, a parameter shared by two keys,
 * a parameter of the bound name, a unit's delete, a tree's root, a world entry's key, a stratum before, another order, a
 * plan compiled, a compile refused, and each fault.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { catchCompileError } from "#compiler/core/canonical.ts"
import { descIdentity } from "#compiler/ir/desc.ts"
import { Work } from "#test/support/agreement/changeset-schema.ts"
import { Wherer } from "#test/support/agreement/delete-where.ts"
import { succeeded } from "#test/support/assert.ts"
import { descOf } from "#test/support/unit/write/changeset/fixtures.ts"
import {
	baseOf,
	caseGen,
	type DeleteWhereFeature,
	faults,
	planOf,
	selectionQueryOf,
	recordOf,
	relationOf
} from "#test/unit/write/changeset/delete-where.fixtures.ts"

/**
 * ChangeSet#deleteWhere is the delete of each selection's query in any order: one plan, or one refusal, and a
 * JavaScript caller's fault refused.
 *
 * Budget: 200 runs and 400 steered cases, what its suite stated before it became a property
 * (test/unit/write/changeset/delete-where.test.ts:510 at 8cad5bce, its runs and its coverage's cases).
 */
export const changeSetDeleteWhereIsTheDeleteOfEachSelectionsQueryInAnyOrderOnePlanOrOneRefusalAndAJavaScriptCallersFaultRefused =
	property.explore(caseGen, {
		needs: {},
		budget: { floor: 50, steered: 400 },
		situations: [
			"one key",
			"four keys or more",
			"several fields",
			"a literal",
			"a parameter two keys share",
			"a parameter of the bound name",
			"a unit's delete",
			"a tree's root",
			"a world entry's key",
			"a stratum before",
			"deleted in another order",
			"a plan compiled",
			"a compile refused",
			...Arr.map(faults, (f): DeleteWhereFeature => `planted: ${f}`)
		] satisfies ReadonlyArray<Reached<DeleteWhereFeature>>,
		check: (_, c: Case<DeleteWhereFeature>) => (sketch) =>
			Effect.sync(() => {
				const base = baseOf(sketch.base)
				if (sketch.fault !== undefined) {
					c.note(`planted: ${sketch.fault}`)
					const built = catchCompileError(() => base.deleteWhere(recordOf(sketch)))
					const plan = built.ok ? planOf(sketch.base, built.value) : undefined
					assert.equal(
						built.ok
							? plan?.kind === "refused"
								? plan.reason
								: "compiled"
							: built.error.reason._tag,
						"MalformedDescription",
						sketch.fault
					)
					return
				}
				const where = base.deleteWhere(recordOf(sketch))
				const each = Arr.reduce(sketch.order, base, (cs, at) => {
					const key = defined(sketch.keys[at], "a key of the record")
					return cs.delete(
						relationOf(key.name),
						selectionQueryOf(sketch.base === "over the role" ? Wherer : Work, key)
					)
				})
				assert.equal(
					succeeded(descIdentity(descOf(where))),
					succeeded(descIdentity(descOf(each))),
					"one Description"
				)
				const plan = planOf(sketch.base, where)
				assert.deepEqual(plan, planOf(sketch.base, each), "one plan")
				c.note(plan.kind === "plan" ? "a plan compiled" : "a compile refused")
				if (sketch.keys.length === 1) {
					c.note("one key")
				}
				if (sketch.keys.length >= 4) {
					c.note("four keys or more")
				}
				const params = Arr.flatMap(sketch.keys, (k) =>
					Arr.flatMap(k.fields, (s) => (s.equaled.kind === "param" ? [s.equaled.name] : []))
				)
				if (params.length > new Set(params).size) {
					c.note("a parameter two keys share")
				}
				for (const k of sketch.keys) {
					if (k.fields.length > 1) {
						c.note("several fields")
					}
					for (const s of k.fields) {
						if (s.equaled.kind === "literal") {
							c.note("a literal")
						}
						if (
							s.equaled.kind === "param" &&
							s.equaled.name === "p" &&
							sketch.base === "a bound parameter"
						) {
							c.note("a parameter of the bound name")
						}
					}
					if (k.name === "Order" || k.name === "Cart" || k.name === "Pool" || k.name === "Bin") {
						c.note("a unit's delete")
					}
					if (k.name === "Node") {
						c.note("a tree's root")
					}
					if (k.name === "Manual") {
						c.note("a world entry's key")
					}
				}
				if (sketch.base === "after a stratum") {
					c.note("a stratum before")
				}
				if (Arr.some(sketch.order, (at, i) => at !== i)) {
					c.note("deleted in another order")
				}
			}),
		oracle: {
			kind: "specification",
			name: "deleteWhere builds the query its selection states, so it is the deletes of its keys' queries"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/ir/desc.ts",
				original: "\t\t\t\t\twhere: stated.flatMap((field): ReadonlyArray<ExprDesc> => {\n",
				replacement:
					"\t\t\t\t\twhere: stated.slice(0, 1).flatMap((field): ReadonlyArray<ExprDesc> => {\n",
				why: "deleteWhere's query keeps the equality of the first stated field alone (ir/desc.ts selectionQuery), so a selection of a later field deletes every row: neither one Description nor one plan with the delete of its query."
			},
			{
				file: "packages/engine/src/write/changeset/value.ts",
				original: "\t\tif (!isNonEmpty(entries)) {\n",
				replacement: "\t\tif (false) {\n",
				why: "deleteWhere takes a selection of no field, a delete of every fact of its relation, so the planted empty selection builds and compiles where it is refused."
			}
		]
	})
