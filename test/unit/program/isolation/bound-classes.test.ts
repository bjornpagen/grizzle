/**
 * A read's group binds each column by the class of its core's equalities (program/isolation/extract.ts bindingsOf),
 * through derived tables whose query has a WITH of its own (Statement.columnBindings), so no order of the conditions
 * and no spelling of them as a row equality can matter.
 *
 * The box: one SELECT over W as `t`, VALUES of two rows as `o`, whose column x carries no binding, and a derived table
 * `d` whose one column v carries the parameter $2, by a core of it, by a core over a query CTE of its own WITH, by a
 * core of VALUES whose WHERE equates the column it delivers with $2, or by a UNION of $2 and an arm whose LATERAL read
 * of R, `OFFSET 0`, equates the column it delivers with a column of a source to its left that carries $2 (den's
 * chainRequestChainRun: a UNION arm's lateral read of ChainRequestedWith joined to the relation parameter
 * `requested`); its WHERE states `t.c_a = o.x`, `o.x = $1` and `t.c_id = d.v` in each of their six orders,
 * `t.c_a = o.x` and `t.c_id = d.v` written apart or as one row equality `(t.c_a, t.c_id) = (o.x, d.v)`: 48 cases.
 *
 * Oracle: the specification. Every member of a class holds one value: t.c_a's class holds o.x and $1, so t's field `a`
 * is bound to :a, the value the call holds once, whatever the order, never to o.x, one per row; t.c_id's holds d.v,
 * whose query carries $2 through its own WITH as through none, through its WHERE's class of its column, or, in each
 * arm of its UNION, through a lateral read's equality with the source to its left it is joined to
 * (extract.ts enclosingBinding, namedAfter), so `id` is bound to :b; and the read is of one group for the call.
 *
 * Features: each carrier, each first equality, each row form.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case as PropertyCase, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { bindingText } from "#compiler/analysis/isolation/facts.ts"
import { memberFacts } from "#compiler/program/isolation/extract.ts"
import {
	type Case,
	boundCaseGen,
	statementOf
} from "#test/unit/program/isolation/bound-classes.fixtures.ts"
import { NAMES, slotFill } from "#test/unit/program/isolation/extract.fixtures.ts"

type Feature =
	| Case["carrier"]
	| `first ${Case["order"][0]}`
	| "two equalities as a row equality"
	| "two equalities apart"

/** A read binds each column by its class of equalities, whatever their order, their row form and its derived table's WITH. */
export const aReadBindsEachColumnByItsClassOfEqualitiesWhateverTheirOrderTheirRowFormAndADerivedTablesOwnWith =
	property.exhaust(finite(boundCaseGen), {
		box: "a SELECT over W, two VALUES rows and a derived table carrying $2 by a plain query, one of its own WITH, its WHERE or a UNION with an arm's lateral read joined to a source carrying it, its WHERE t.c_a = o.x, o.x = $1 and t.c_id = d.v in every order, the two over t apart or one row equality",
		needs: {},
		situations: [
			"a plain query",
			"a query of its own WITH",
			"a query fixing its column by its WHERE",
			"a UNION whose arm reads LATERAL at a source left of it",
			"first t.c_a = o.x",
			"first o.x = $1",
			"first t.c_id = d.v",
			"two equalities as a row equality",
			"two equalities apart"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, k: PropertyCase<Feature>) => (c: Case) =>
			Effect.sync(() => {
				k.note(c.carrier)
				k.note(`first ${c.order[0]}`)
				k.note(c.row ? "two equalities as a row equality" : "two equalities apart")
				const facts = memberFacts("member", [statementOf(c)], NAMES, (_s, n) => slotFill(n))
				const reads = Arr.filter(
					Arr.getUnsafe(facts.statements, 0).reads,
					(r) => r.relation === "W"
				)
				assert.equal(reads.length, 1, "one read of W")
				const read = Arr.getUnsafe(reads, 0)
				assert.deepEqual(
					Arr.map(read.group?.bound ?? [], (b) => `${b.field}=${bindingText(b.by)}`),
					["a=:a", "id=:b"],
					`${c.carrier}, ${Arr.join(c.order, " AND ")}${c.row ? ", the two over t as a row" : ""}: t's a is bound to :a through o.x, its id to :b through d's query`
				)
			}),
		oracle: {
			kind: "specification",
			name: "each column bound by its class of equalities, a value the call holds once before one per row, through a derived table's own WITH as through none"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original:
					"\t\t\t\t\tcarriedBinding(e, named, this.slotOf) ?? enclosingBinding(e, named, scope)\n",
				replacement: "\t\t\t\t\tcarriedBinding(e, named, this.slotOf)\n",
				why: "A query's column carries nothing a source outside its core binds: d's second arm's lateral read of R at u.c_id = q.y delivers a stored row's column, so the UNION's v carries no binding and t's id is bound to d.v, one per row, not to :b (den's chainRequestChainRun: ChainRequestedWith's arbitration at `root` from a UNION whose second arm reads it LATERAL at the relation parameter's root, refused as binding no key of DenRoot)."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original:
					"\t\tconst [alias, n] = namedIn(source, ctes, statement, new Map([...scope, ...named]))\n",
				replacement: "\t\tconst [alias, n] = namedIn(source, ctes, statement, scope)\n",
				why: "A LATERAL source sees none of the sources before it: the arm's lateral read of R cannot name q, the derived table carrying $2 to its left, so it carries nothing and t's id is bound to d.v, one per row."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original:
					"\t\t\t\t\t\tname === undefined ? undefined : (once(name) ?? carried(name) ?? learned(name))\n",
				replacement: "\t\t\t\t\t\tundefined\n",
				why: "A query's target fixed only where it is a parameter or a fixed column itself, never through its conditions' equalities: d's target w.x, which its WHERE equates with $2, carries nothing but itself, one per row, so t's id is bound to it (a relation parameter's query at `child = :child` binds nothing it is joined on to :child)."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original:
					"\t\tconst targets = this.#targetBindings(q.body, queryCtes(q.with, ctes), scope)\n",
				replacement:
					"\t\tconst targets = q.with === undefined ? this.#targetBindings(q.body, ctes, scope) : undefined\n",
				why: "A query with a WITH of its own carries no binding in any column, a bare placeholder included: d.v carries nothing where d reads its own WITH's CTE, so t's id is bound to d.v, one per row (qti-pie's ledger at hub trunk ae1c5a38: 14 key faults under unit Learner, each a read joined on a derived table whose query has its own WITH)."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original: '\t\texpr.kind === "column" && expr.table !== undefined\n',
				replacement: '\t\texpr.kind === "column" && expr.table === alias\n',
				why: "A read's equalities join no class through another source's column: each column is bound by the value its own equality states, so t.c_a = o.x binds a to o.x, one per row, never to :a, which o.x = $1 states, the first equality's binding winning as the read binding them one by one did."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original:
					'\treturn left.kind === "row" && right.kind === "row" && left.items.length === right.items.length\n',
				replacement:
					'\treturn left.kind === "row" && right.kind === "row" && left.items.length < 0\n',
				why: "A row equality states no equality of its items: `(t.c_a, t.c_id) = (o.x, d.v)` binds neither column (places.test's clearNotes: the DELETE of a Note at `(child, item, w) = (r1.c1, r1.c2, r1.c3)` bound no unit key of Item)."
			}
		]
	})
