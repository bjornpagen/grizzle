/**
 * Print same-row (sql/same-row.ts): an existence test of a bound level's own row reads no relation for it. A level reading
 * `t` as `o` whose EXISTS reads `t` again as `a`, every column of `a` it reads equated to `o`'s same one (directly, or
 * by the value `o`'s level fixes) by an equality that is identity, through derived tables and UNION arms read for
 * existence alone, reads `o`'s row: its leaf is printed of no FROM item, `a` read as `o`, and a test reduced to such a
 * core is its WHERE (a UNION's arm so reduced its WHERE, ORed with a test of each arm that is not), read as a WHERE reads it (`IS TRUE`, NULL as false) wherever a NULL and a false differ: under a
 * NOT or an OR, or negated (Neon n2 q1-q3, research/SEMI-JOIN). Every other test stands as it was built.
 *
 * Box: one level, its test of each shape: folded directly, negated, as an OR's arm, through a derived table, as a
 * UNION ALL arm beside an arm of another table (that arm's gate, a test of the call's own rows, decided first by a CASE
 * around its own test), as a LATERAL derived table beside another table's row read by the
 * targets alone (a test of its own, collapsed to its WHERE) or by the WHERE too (standing), as a UNION ALL arm beside an
 * arm calling a VOLATILE function (folded, never collapsed), nested (a test of `a`'s own row inside `a`'s), reading a column no
 * equality ties where the equalities hold a unique key of `t`, a target reading a placeholder (its leaf folded, the
 * test kept a sub-link so the placeholder stays in the text), `a` sought at `o`'s id and kind as the binding binds it
 * (its correlation its seek's, no conjunct of its WHERE), `a` beside a gate reading no column of the level (folded, the
 * gate deciding first, CASE WHEN gate THEN test ELSE false), `a` at `o`'s id and at a second item `b`'s (folded, `o.id =
 * b.id` kept), `a` keyed at `o`'s row beneath a count (folded, by its key, though no existence test reads it), `a` keyed
 * at `o`'s row through a derived table's output its enclosing level equates to `o`'s id (folded, by the classes of the
 * level's equalities), `a` beside a call's list of patterns (its leaf folded to
 * the list alone, `o`'s own column matched against it, qti-pie's per-key `~` rule); and kept for one reason
 * each: a column of `a` no equality ties to `o`, an equality that is not identity (a float's), `a` fixed at another
 * value than `o`'s level fixes, `a` tied to `o` by no column, `a` at `b`'s id where only a NOT EXISTS beside it states
 * `b.id = o.id` (an equality of its own level's rows, not of the test's), `o` the source of a LEFT JOIN, `a` another table, a
 * wrapper that counts `a`'s rows, a LIMIT, a VOLATILE call, the level read by a write (a DELETE's USING, which
 * EvalPlanQual may re-read with a newer version of `o`'s row than `a`'s scan would see).
 *
 * Oracle: the statement built a second way, folded by hand where the shape folds, printed; the statement as built
 * where it does not.
 *
 * Features: each shape.
 */

import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, Formatter } from "effect"
import { printStatement } from "#compiler/sql/print.ts"
import { sameRowFolded } from "#compiler/sql/same-row.ts"
import {
	folds,
	foldedByHand,
	identical,
	keyed,
	type SameRowFeature,
	sameRowFeatures,
	type Shape,
	shapes,
	statementOf
} from "#test/unit/sql/same-row.fixtures.ts"

/** Exactly the tests of a level's own row are folded onto it, each as the law states. */
export const anExistenceTestOfALevelsOwnRowIsFoldedOntoItExactlyWhereTheLawHolds = property.exhaust(
	finite((source) => source.draw(element(shapes))),
	{
		needs: {},
		situations: sameRowFeatures,
		check: (_, k: Case<SameRowFeature>) => (shape: Shape) =>
			Effect.sync(() => {
				k.note(`the ${shape} shape`)
				const statement = statementOf(shape)
				assert.equal(
					printStatement(sameRowFolded(statement, identical, keyed)),
					printStatement(folds(shape) ? foldedByHand(shape) : statement),
					`${Formatter.format(shape)}: folded exactly where the law holds`
				)
			}),
		oracle: {
			kind: "second-implementation",
			name: "the shape's statement folded by hand where the law holds, as built where it does not"
		},
		box: "one level's test of each shape, folded or kept for one reason each",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/same-row.ts",
				original: "\t\t\t\t\tfolding.equal(a, other, { table: o.alias, column: driven.name })\n",
				replacement: "\t\t\t\t\tother.table === o.alias && other.column === driven.name\n",
				why: "A leaf equated to the walked row only through a derived table's output is not folded (throughDerived): qti-pie's owner arm reads its entry at a matched clause row's key, its relation again at each key."
			},
			{
				file: "packages/engine/src/sql/same-row.ts",
				original: '\tconst folded = foldedLeaf(core, folding, "exact")\n',
				replacement:
					'\tconst folded = core.among.length < 0 ? foldedLeaf(core, folding, "exact") : undefined\n',
				why: "A leaf keyed at the walked row is folded only under a test read for existence (keyedCounted, throughDerived): a keyed read beneath a count or a clause's rows reads its relation again at each key."
			},
			{
				file: "packages/engine/src/sql/same-row.ts",
				original:
					"\t\tconst where = renamed.exprs(without.from.length === 0 ? gated(kept) : kept)\n",
				replacement: "\t\tconst where = renamed.exprs(kept)\n",
				why: "A gated leaf folded to no stored read, its gate beside its other tests, each a one-time test of the driver's row, which PostgreSQL orders by cost: a test of the row run where the gate is false (qti-pie's filter families, MetadataFacet read at every walked key)."
			},
			{
				file: "packages/engine/src/sql/same-row.ts",
				original: "\tfor (const place of placesOf(core.from)) {\n",
				replacement: "\tfor (const place of core.from.length === 1 ? placesOf(core.from) : []) {\n",
				why: "A leaf reading its table beside a call's list is not folded: the per-key test reads its key's table again, once a key."
			},
			{
				file: "packages/engine/src/sql/same-row.ts",
				original: "\tif (!readsOnly(statement)) {\n\t\treturn statement\n",
				replacement: "\tif (false) {\n\t\treturn statement\n",
				why: "A write's level is folded: under EvalPlanQual a concurrent update swaps the row's new version into o while a's scan reads the snapshot's."
			},
			{
				file: "packages/engine/src/sql/same-row.ts",
				original:
					"\t\tconst same = new Set([...equated].filter((c) => folding.identical(table, c)))\n",
				replacement: "\t\tconst same = new Set(equated)\n",
				why: "A column whose equality is not identity folded: a float's -0 = 0 lets a's row differ from o's at a column the test reads."
			},
			{
				file: "packages/engine/src/sql/same-row.ts",
				original: "\t\t\t\tfolding.keyed(table, same)\n",
				replacement: "\t\t\t\tfalse\n",
				why: "A unique key the equalities hold ignored: a test reading another column of the driver's own row stays a read of its table per row."
			},
			{
				file: "packages/engine/src/sql/same-row.ts",
				original:
					'\t\t\t? [item.first, ...item.steps.flatMap((s) => (s.kind === "left" ? [] : [s.source]))]\n',
				replacement: "\t\t\t? [item.first, ...item.steps.map((s) => s.source)]\n",
				why: "A LEFT JOIN's source taken for a driver: its row may be absent, where the test's own read of the table finds one."
			},
			{
				file: "packages/engine/src/sql/same-row.ts",
				original: "\t\t\tmany ||= overRowsOf(x) !== undefined || returnsSet(x)\n",
				replacement: "\t\t\tmany ||= returnsSet(x)\n",
				why: "A wrapper that counts the leaf's rows folded through: the count's one row stands whatever the fold leaves."
			},
			{
				file: "packages/engine/src/sql/same-row.ts",
				original: '\tq.limit.kind === "all" &&\n',
				replacement: "",
				why: "A query under a LIMIT taken for one read for existence alone."
			},
			{
				file: "packages/engine/src/sql/same-row.ts",
				original:
					'\t\t(reach === "existence" && !rowPerRow(core)) ||\n\t\t[...core.where, ...core.targets.map((t) => t.expr)].some(holdsVolatile)\n',
				replacement: '\t\t(reach === "existence" && !rowPerRow(core))\n',
				why: "A leaf calling a VOLATILE function folded: its call made once per row of the driver where it was made once per row of the table."
			},
			{
				file: "packages/engine/src/sql/same-row.ts",
				original:
					"\t\t\t\t} else if (fixedValue(value) && o.fixed.get(column.column) === exprText(value)) {\n",
				replacement: "\t\t\t\t} else if (fixedValue(value)) {\n",
				why: "A column fixed at a value the driver's level does not fix taken for equated: a's row at another kind is read as o's."
			},
			{
				file: "packages/engine/src/sql/same-row.ts",
				original:
					"\t\t\tif (!rowPerRow(body) || body.among.length > 0 || !dropsNoPlaceholder(body)) {\n",
				replacement: "\t\t\tif (!rowPerRow(body) || body.among.length > 0) {\n",
				why: "A test collapsed to its WHERE past a target reading a placeholder: the placeholder gone from the statement's text, its block of placeholders broken."
			},
			{
				file: "packages/engine/src/sql/same-row.ts",
				original:
					'const truthOf = (e: Expr): Expr => (neverNull(e) ? e : { kind: "isTrue", expr: e })\n',
				replacement: "const truthOf = (e: Expr): Expr => e\n",
				why: "A collapsed NOT EXISTS read as NOT of its condition: a condition that is NULL keeps no row of the test, so NOT EXISTS was true, where NOT NULL rejects the driver's row."
			},
			{
				file: "packages/engine/src/sql/same-row.ts",
				original:
					"\tconst conditions = [...readConditions(only), ...without.freed, ...core.where]\n",
				replacement: "\tconst conditions = [...without.freed, ...core.where]\n",
				why: "A bound read's own conditions unread: a leaf the binding sought at the driver's row, its correlation in its seek, is no leaf of the driver's."
			},
			{
				file: "packages/engine/src/sql/same-row.ts",
				original:
					"\t\t\t\t\t\tlevel.pairs.filter(([a, b]) => !a.startsWith(own) && !b.startsWith(own))\n",
				replacement: "\t\t\t\t\t\tlevel.pairs\n",
				why: "A leaf's own equalities read as classes it may fold by: `a.id = b.id` taken for `o.id = b.id` through a.id's equality with o's, so the fold drops the condition b's row must meet."
			},
			{
				file: "packages/engine/src/sql/same-row.ts",
				original: "\t\t: collapsed(query, (arm) => ({\n",
				replacement: "\t\t: undefined && collapsed(query, (arm) => ({\n",
				why: "A folded test left a sub-link of a FROM-less core where its WHERE alone is the test."
			},
			{
				file: "packages/engine/src/sql/same-row.ts",
				original: "\t\tconst holds = collapsed(source.query, inside)\n",
				replacement: "\t\tconst holds = undefined\n",
				why: "A derived table an existence test reads by its targets alone kept a table: the LATERAL arm's sub-select of no FROM item runs at each row beside it."
			},
			{
				file: "packages/engine/src/sql/same-row.ts",
				original: "\t\tif (readAliases(rest).has(source.alias)) {\n",
				replacement: '\t\tif (rest.kind === "other") {\n',
				why: "A derived table the WHERE reads made a test of its own: the condition on its output reads an alias no source declares."
			},
			{
				file: "packages/engine/src/sql/same-row.ts",
				original: "\treturn isNonEmpty(gates)\n",
				replacement: "\treturn false && isNonEmpty(gates)\n",
				why: "No gate decided first: each arm whose clause kind the call sends no row of starts its sub-plan at every row to find its one-time filter false."
			},
			{
				file: "packages/engine/src/sql/same-row.ts",
				original: "\tconst where = callsVolatile(query)\n",
				replacement: "\tconst where = false\n",
				why: "A test of a VOLATILE call collapsed: its arms' OR runs the call as often as the order PostgreSQL picks, where the UNION ran it once an arm."
			},
			{
				file: "packages/engine/src/sql/same-row.ts",
				original: "\t\t\t\t\t\t\t? truthOf(and(where))\n",
				replacement: "\t\t\t\t\t\t\t? and(where)\n",
				why: "A set operation's arm collapsed to its bare WHERE under the OR: a NULL condition makes the OR NULL where the EXISTS was false, so a NOT keeps no row it kept."
			},
			{
				file: "packages/engine/src/sql/same-row.ts",
				original:
					"\t\t\tif (!rowPerRow(body) || body.among.length > 0 || !dropsNoPlaceholder(body)) {\n\t\t\t\treturn undefined\n\t\t\t}\n\t\t\tif (body.from.length === 0) {\n",
				replacement:
					"\t\t\tif (body.among.length > 0 || !dropsNoPlaceholder(body)) {\n\t\t\t\treturn undefined\n\t\t\t}\n\t\t\tif (body.from.length === 0) {\n",
				why: "A count over a folded row collapsed to the row's WHERE: the count's one row stands where the WHERE fails, so the test holds where it must not."
			}
		]
	}
)
