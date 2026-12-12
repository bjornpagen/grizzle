/**
 * A range's equality is bound as an equality (sql/bind.ts Binder #oneAccess, physical/access/catalog.ts columnOf): a
 * range's `=` joins its read's bindings and the B-tree lookup they ask, as any column's does, and only its Allen
 * relations ask GiST. The public oracle's floor case 7 met the GiST route: `r.not(Rel0x0, { field0, range40 })`, two
 * equalities, a vector's and a range's, asked a GiST index of the vector through btree_gist, which has no class of it,
 * and grizzle refused a read a B-tree of the two columns serves (UnrepresentableKey, "field field0 has no btree_gist
 * operator class").
 *
 * Property: over R(k, x, s, t) keyed by k, x a vector and s and t ranges, each read binds the requests the specification
 * states (range-equality.fixtures.ts `specified`): a range's equality beside a vector's and alone, one B-tree equality
 * lookup of the columns bound; beside another range's Allen relation, one GiST request, the equality ahead of the range;
 * and beside a computed key's equality too, that same GiST request, the computed key a filter beside it, since a GiST
 * index the plan creates keys columns alone. The served oracle's draws
 * (installed-types.test.ts, file.test.ts) met the computed route: a CASE over a column equated beside a range's Allen
 * relation asked GiST of the computed key, which the index engine holds no GiST key of, an internal error.
 *
 * An OR of t's Allen disjuncts is read arm by arm through t's GiST index where each disjunct's atoms are t's (sql/bind.ts
 * OneAccess `rechecks`): one descent reads an atom, and the disjunct's other atoms of t, of any range operator with t
 * either operand, test that descent's candidates, a NOT among them, which no index takes. A NOT of s's atom is a
 * filter of another column, so that OR is read whole. Mask 3358's entry is three such disjuncts, `A && B AND NOT B &< A`
 * among them, and a join at it read its inner table whole (physical/serving.test.ts).
 *
 * Property: each OR of t's Allen disjuncts with $3, its first `t && $3` beside `NOT $3 &< t` or `NOT $3 &< s`, its
 * second `t -|- $3`, binds the requests the specification states (range-equality.fixtures.ts `disjunctSpecified`):
 * beside t's NOT, one GiST request of t for each disjunct; beside s's, none.
 *
 * Oracle: the specification of the binding's access rules (sql/bind.ts #classified) and of its reading of an OR by its
 * arms (sql/bind.ts #armed).
 *
 * Features: each read.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, Formatter } from "effect"
import { bindSelect } from "#compiler/sql/bind.ts"
import { AdviceScope } from "#compiler/sql/naming.ts"
import {
	catalog,
	type DisjunctRead,
	disjunctReads,
	disjunctSpecified,
	disjunctStatementOf,
	requestsOf,
	type RangeRead,
	rangeReads,
	specified,
	statementOf
} from "#test/unit/sql/range-equality.fixtures.ts"

/** Every read of R binds the requests the specification states: a range's equality a B-tree's, its Allen relations GiST's. */
export const aRangesEqualityIsBoundAsAnEquality = property.exhaust(
	finite((source) => source.draw(element(rangeReads))),
	{
		needs: {},
		situations: rangeReads satisfies ReadonlyArray<Reached<RangeRead>>,
		check: (_, c: Case<RangeRead>) => (read) =>
			Effect.sync(() => {
				c.note(read)
				const bound = bindSelect(statementOf(read), new AdviceScope(), catalog)
				assert.deepEqual(
					requestsOf(bound.plan),
					specified(read),
					`${read}: the requests R is read through`
				)
			}),
		oracle: { kind: "specification", name: "the binding's access rules (sql/bind.ts #classified)" },
		show: Formatter.format,
		box: "each of the four reads of R",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/bind.ts",
				original:
					"\t\tconst unmatched = conjuncts.filter((c) => !bindings.some((b) => b.conjunct === c))\n",
				replacement: "\t\tconst unmatched = conjuncts\n",
				why: "A range's equality matched as an Allen relation again: the read of floor case 7 asks GiST of a vector through btree_gist, which has no class of it, and the range's equality alone a GiST index where a B-tree serves it."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original:
					'\t\t\t\teq: bindings.filter((b) => b.op === "=" && !table.computed.has(b.column)),\n',
				replacement: '\t\t\t\teq: bindings.filter((b) => b.op === "="),\n',
				why: "A computed key's equality joined a range's Allen relation's GiST request again: the read beside it asks a GiST key of the computed key, an expression, where a GiST index the plan creates keys columns alone: the served oracle's draws' internal error."
			}
		]
	}
)

/** An OR of a range's Allen disjuncts is read by each disjunct's GiST descent where its every atom is of the range. */
export const anAllenDisjunctIsReadByItsDescentWhereTheRangesAtomsRecheckIt = property.exhaust(
	finite((source) => source.draw(element(disjunctReads))),
	{
		needs: {},
		situations: disjunctReads satisfies ReadonlyArray<Reached<DisjunctRead>>,
		check: (_, c: Case<DisjunctRead>) => (read) =>
			Effect.sync(() => {
				c.note(read)
				const bound = bindSelect(disjunctStatementOf(read), new AdviceScope(), catalog)
				assert.deepEqual(
					requestsOf(bound.plan),
					disjunctSpecified(read),
					`${read}: the requests R is read through`
				)
			}),
		oracle: {
			kind: "specification",
			name: "the binding's reading of an OR by its arms (sql/bind.ts #armed)"
		},
		show: Formatter.format,
		box: "each of the two ORs of t's Allen disjuncts",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\t? [...accessConjuncts(access), ...access.rechecks]\n",
				replacement: "\t\t? accessConjuncts(access)\n",
				why: "A disjunct's descent answers its index condition alone: R read at (t && $3 AND NOT $3 &< t) OR t -|- $3 is read whole, the NOT a filter of its first arm's index scan, though it tests the candidates of that scan's one descent."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original:
					'\t\t\t\t\t\tmatchOf(c.kind === "not" ? c.expr : c, written, "allen", table, isRangeOperator)\n',
				replacement: '\t\t\t\t\t\tmatchOf(c, written, "allen", table, isRangeOperator)\n',
				why: "A NOT of the range's atom rechecks no descent: R read at (t && $3 AND NOT $3 &< t) OR t -|- $3 is read whole, though the NOT tests the candidates of t's descent."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original:
					'\t\t\t\t\t\tmatchOf(c.kind === "not" ? c.expr : c, written, "allen", table, isRangeOperator)\n',
				replacement:
					'\t\t\t\t\t\tmatchOf(c.kind === "not" ? c.expr : c, written, "allen", table, servedOperand.allen)\n',
				why: "A recheck is an atom an index serves: R read at (t && $3 AND NOT $3 &< t) OR t -|- $3 is read whole, since range_ops serves no `&<` with the range second, though the atom tests t's candidates whichever operand t is: mask 3358's `A && B AND NOT B &< A`."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\t\t\t\t\t\t?.column === allen.column\n",
				replacement: "\t\t\t\t\t\t\t?.column !== undefined\n",
				why: "A NOT of another range's atom rechecks t's descent: R read at (t && $3 AND NOT $3 &< s) OR t -|- $3 is read through t's GiST index arm by arm, the first arm's scan reading every row at t && $3 that the NOT of s then removes, rows no page bound holds."
			}
		]
	}
)
