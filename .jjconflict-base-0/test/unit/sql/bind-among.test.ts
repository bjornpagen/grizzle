/**
 * A level's membership of several columns is an item of its level, read first (sql/bind.ts amongEntries), each column
 * equal to the item's output of its place; an equality of a LATERAL step's output with an enclosing level's item moves
 * into the step (Binder `derivedEntry`, `pushedInto`), whose own membership is an item there too. Each item's written
 * alias is the one its scope mints it (`amongAlias`), so a moved equality reads the item it was written of. Its alias
 * was its level's count of items, `__among1` at each level, so the moved equality read the step's own item, which
 * shadowed the enclosing one: at an enclosing item of three columns over the step's of two its read of `c3` escaped
 * the step's scope, and qti-pie's ledger fill of a stored relation was refused at print ("fillStored ... reads
 * r18624.c3 ... where r18624 lists no column c3", lane G-SERVING's byte identity); at every other pair it bound to the
 * step's item silently, the enclosing item read by nothing, its restriction lost, so the statement returned rows its
 * membership excludes.
 *
 * The box: SELECT s1.k, d.a, d.b, d.f FROM app.s AS s1, LATERAL (SELECT t1.a, t1.b, t1.f FROM app.t AS t1 WHERE (t1.a, t1.b[,
 * t1.f]) among (SELECT DISTINCT s2.k, s2.w[, s2.k] FROM app.s AS s2) OFFSET 0) AS d WHERE (d.a, d.b[, d.f]) among
 * (SELECT DISTINCT t9.a, t9.b[, t9.f] FROM app.t AS t9), over bind.fixtures.ts `catalog`, each level's membership of
 * two columns or three: 4 cases.
 *
 * Oracle: the specification of the membership: the bound statement reads every name in its scope (sql/scope.ts
 * scopeEscapes), and by the classes of its equalities (bind-among.fixtures.ts equatedIn) equates each output of the
 * step a membership reads with that membership's item's output of its place, the one DISTINCT item over T the
 * enclosing level's and the one over S the step's.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import type { FromSource, Select } from "#compiler/sql/ast.ts"
import { bindSelect } from "#compiler/sql/bind.ts"
import { AdviceScope } from "#compiler/sql/naming.ts"
import { scopeEscapes } from "#compiler/sql/scope.ts"
import {
	type AmongCase,
	allSources,
	equatedIn,
	sourcesOf,
	amongStatementOf,
	tColumns
} from "#test/unit/sql/bind-among.fixtures.ts"
import { catalog } from "#test/unit/sql/bind.fixtures.ts"

/** The table a source reads first, `<schema>.<name>`, none where it reads no stored table. */
const readOf = (source: FromSource): string | undefined =>
	source.kind === "table" || source.kind === "read" || source.kind === "probe"
		? `${source.table.schema}.${source.table.name}`
		: undefined

/** The aliases of the bound statement's DISTINCT items whose query reads `table` first: each membership's item. */
const itemsOver = (bound: Select, table: string): ReadonlyArray<string> =>
	Arr.flatMap(allSources(bound), (source): ReadonlyArray<string> => {
		if (source.kind !== "derived") {
			return []
		}
		const body = source.query.body
		if (body.kind !== "core" || body.distinct !== true) {
			return []
		}
		const [first] = body.from
		const reads =
			first === undefined ? undefined : readOf(first.kind === "joins" ? first.first : first)
		return reads === table ? [source.alias] : []
	})

/** The aliases of the bound statement's top level's LATERAL derived tables: the step's alone. */
const stepOf = (bound: Select): ReadonlyArray<string> =>
	bound.body.kind === "core"
		? Arr.flatMap(sourcesOf(bound.body.from), (source): ReadonlyArray<string> =>
				source.kind === "derived" && source.lateral !== false ? [source.alias] : []
			)
		: []

export const anEnclosingMembershipsItemIsTheOneItsMovedEqualitiesRead = property.exhaust(
	finite((g) => ({
		outer: g.draw(element([2, 3] as const)),
		inner: g.draw(element([2, 3] as const))
	})),
	{
		box: "SELECT s1.k, d.a, d.b, d.f FROM app.s s1, LATERAL (SELECT t1.a, t1.b, t1.f FROM app.t t1 WHERE (t1.a, t1.b[, t1.f]) among (SELECT DISTINCT s2.k, s2.w[, s2.k] FROM app.s s2) OFFSET 0) d WHERE (d.a, d.b[, d.f]) among (SELECT DISTINCT t9.a, t9.b[, t9.f] FROM app.t t9)",
		needs: {},
		situations: [],
		check: () => (c: AmongCase) =>
			Effect.sync(() => {
				const at = `an enclosing membership of ${c.outer} columns over the step's of ${c.inner}`
				const bound = bindSelect(amongStatementOf(c), new AdviceScope(), catalog).statement
				assert.deepEqual(
					scopeEscapes(bound),
					[],
					`${at}: every name the bound statement reads is in scope`
				)
				const [enclosing, ...otherEnclosing] = itemsOver(bound, "app.t")
				const [own, ...otherOwn] = itemsOver(bound, "app.s")
				const [step, ...otherSteps] = stepOf(bound)
				assert.deepEqual(
					[otherEnclosing.length, otherOwn.length, otherSteps.length],
					[0, 0, 0],
					`${at}: one item each membership, one step`
				)
				const same = equatedIn(bound)
				const outputs = tColumns(3)
				for (const [item, arity] of [
					[defined(enclosing, `${at}: the enclosing membership's item`), c.outer],
					[defined(own, `${at}: the step's membership's item`), c.inner]
				] as const) {
					for (const [i, output] of Arr.take(outputs, arity).entries()) {
						assert.ok(
							same(`${defined(step, `${at}: the step`)}.${output}`, `${item}.c${i + 1}`),
							`${at}: the step's ${output} equals ${item}'s c${i + 1}`
						)
					}
				}
			}),
		oracle: {
			kind: "specification",
			name: "each membership's columns equal its own item's outputs, every name read in scope"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\tconst alias = amongAlias(bound)\n",
				replacement: '\t\tconst alias = "__among" + String(items.length + 1)\n',
				why: "An item's written alias is its level's count of items again, `__among1` at each level: the enclosing level's equality moved into the step reads the step's own item there, at an enclosing item of three columns over two a read of c3 out of its scope, qti-pie's ledger fill refused at print, and at every other pair the enclosing item read by nothing; the property fails at every case."
			}
		]
	}
)
