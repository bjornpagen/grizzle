/**
 * Every equality of a stored table's columns with values its level drives reaches the binding column by column
 * (sql/bind.ts decomposed), whatever form it is written in, and one the binding cannot read is an internal compiler
 * error, never a sequential scan (Binder `#keyedWhole`): a keyed read whole beside an equality no binding reads asks no
 * index, so the missed-index law (physical/indexes/coverage.ts) never met it, and the advice held PostgreSQL to a
 * SEQ_SCAN at each driving row (lane TC1's finding: scoped-replace's `(R.s, R.a, R.c) = (…)` read R whole where no row
 * split stood).
 *
 * A computed key, a function of T's columns alone (`t.a * 2`), binds as a column does, the plan asking an index of its
 * expression; a side reading T beside a parameter is no key an index holds, so its comparison is a filter, never the
 * missed-index error (metis UserEmailStored's held `(strpos(email, $1) > 0) = true`, G-ICE-HELDBOOL). Nor is a computed
 * key of a type no hash class serves, a set's union of a code's bit with a constant set (the null suite's positions
 * aggregate, `Set.of(item@handle1.flag) ∪ Set.of(row.flag) == {}`): its equality is a filter, the read whole beside it
 * or keyed at the other equalities' keys, where the binder's request at it was a hash index PostgreSQL refuses (42704).
 * Of two computed keys whose values no bound sizes, a's text and b's (the null suite's positions filter, a text
 * subscript's membership beside a numeric's equality), the read binds the least by its text, in whichever order the
 * equalities state them, the other a filter: no B-tree entry is proved to hold either and a hash index holds one alone,
 * where the binder's request at both was a B-tree coverage refused (UnrepresentableKey, unboundedText). A computed key
 * of money, a cast of a to money or to the money domain T's m is declared by, which no hash class serves, binds as m
 * does: its 8 bytes are a width a bound sizes (requests.ts computedKeyType), which a B-tree entry holds (requests.ts
 * holdsEquality), where the binder read each as a filter. A row's membership whose item is e cast to its domain's base,
 * `(e::integer, b) IN (…)`, is the missed index `(a, b) IN (…)` is: the cast is a relabel PostgreSQL's index matching
 * strips, e as it reads it (sql/bind.ts relabeled), which the binding judges a column as it binds one (sql/bind.ts
 * keyOf), where it read e's cast as no key of T and the read whole beside it.
 *
 * Property: over T(a, b, f, v, d, e, m) keyed by a and S(k, w) keyed by k (bind.fixtures.ts `catalog`), each form of a
 * conjunct over T's a and b and two values (bind-equalities.fixtures.ts `equalityForms`), each read of T where it stands:
 * a level's item after S at S's k and w, a level's one item at literals, a DELETE's target using S at S's k and w.
 * Oracle: the specification of the binding: a form the normalization reads key by key binds T at its keys (columns and
 * computed keys), the plan asking an index of T at exactly them; a form it cannot is an internal compiler error naming
 * the missed index; a form that equates no key of T with a value reads T whole, asking no index of it, but for the
 * equality of T's columns with each other, a condition of T's row alone, which a level's read of T reads whole through
 * the partial B-tree of its first key the plan asks at that predicate (docs/limits.md "Keys and indexes"), and a
 * DELETE's target, read as its WHERE states it, whole.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Order, String as Str } from "effect"
import { bindStatement, keyedReads } from "#compiler/sql/bind.ts"
import { AdviceScope } from "#compiler/sql/naming.ts"
import { planRequests } from "#compiler/sql/plan.ts"
import { printStatement } from "#compiler/sql/print.ts"
import { keyTermText } from "#compiler/sql/requests.ts"
import { throwsDefect } from "#test/support/assert.ts"
import {
	type EqualityCase,
	equalityCases,
	equalityForms,
	equalityPlaces,
	caseOutcome,
	equalityStatement,
	missedPairs,
	missedPairStatement
} from "#test/unit/sql/bind-equalities.fixtures.ts"
import { catalog } from "#test/unit/sql/bind.fixtures.ts"

type EqualitySituation = `${EqualityCase["form"]} at ${EqualityCase["place"]}`

const situations = Arr.flatMap(equalityForms, (form) =>
	Arr.map(equalityPlaces, (place): EqualitySituation => `${form} at ${place}`)
)

/** Every equality of T's columns with driving values binds T column by column, or is an internal compiler error. */
export const everyEqualityOfAStoredTablesColumnsWithDrivingValuesBindsItsReadOrIsAnInternalCompilerError =
	property.exhaust(equalityCases, {
		needs: {},
		situations,
		check: (_, c: Case<EqualitySituation>) => (drawn) =>
			Effect.sync(() => {
				c.note(`${drawn.form} at ${drawn.place}`)
				const statement = equalityStatement(drawn)
				const outcome = caseOutcome(drawn)
				const bind = () => bindStatement(statement, new AdviceScope(), catalog, keyedReads)
				if (outcome.kind === "refused") {
					assert.throws(
						bind,
						(e) =>
							Str.includes("read whole beside")(String(e)) &&
							Str.includes("a missed index")(String(e)),
						`${drawn.form} at ${drawn.place}, which no binding reads, is an internal compiler error`
					)
					return
				}
				const bound = bind()
				const asked = Arr.map(
					Arr.filter(planRequests(bound.plan), (r) => r.relation === "T"),
					(r) => ({
						keys: Arr.sort(
							Arr.map(r.keys, (k) => keyTermText(k.column)),
							Order.String
						),
						predicate: r.predicate?.text
					})
				)
				assert.deepEqual(
					asked,
					outcome.kind === "keyed"
						? [{ keys: outcome.keys, predicate: undefined }]
						: outcome.kind === "predicate"
							? [{ keys: outcome.keys, predicate: outcome.predicate }]
							: [],
					`${drawn.form} at ${drawn.place}: T read ${outcome.kind === "keyed" ? `at ${Arr.join(outcome.keys, ", ")}` : outcome.kind === "predicate" ? `through ${Arr.join(outcome.keys, ", ")} where ${outcome.predicate}` : "whole"}\n${printStatement(bound.statement)}`
				)
			}),
		oracle: {
			kind: "second-implementation",
			name: "a reading of each conjunct apart from the binder's: its equalities key by key (bind-equalities.fixtures.ts outcomeOf)"
		},
		box: "twenty forms of a conjunct over T's a and b, one of e for a, each at S's columns after S, at literals, and in a DELETE's target using S",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/bind.ts",
				original: '\tif (e.kind === "isTrue") {\n\t\treturn [e.expr]\n\t}\n',
				replacement: "",
				why: "An IS TRUE of the equalities is read as one conjunct, no equality of T's columns among the level's: T is read whole, no index asked of it, where its index at a and b serves the read."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: '\t\te.kind === "not" ? [e.expr, "<>"] : [e, "="]\n',
				replacement: '\t\t[e, "="]\n',
				why: "A NOT of a row inequality is read as one conjunct, though it is the row's equalities: T is read whole, no index asked of it."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\t\t: (decomposed(e)?.flatMap(conjunctsIn) ?? [asCompared(asRead(e))])\n",
				replacement: "\t\t\t: [asCompared(asRead(e))]\n",
				why: "No conjunct is read column by column: a row equality, a NOT of a row inequality and an IS TRUE each bind nothing, T read whole beside them or the row equality the missed-index error, as scoped-replace's deletion read R whole at its `(R.s, R.a, R.c) = (…)`."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\t\t: (decomposed(e)?.flatMap(conjunctsIn) ?? [asCompared(asRead(e))])\n",
				replacement: "\t\t\t: (decomposed(e)?.flatMap(conjunctsIn) ?? [asRead(e)])\n",
				why: "A comparison reads its operands as written: a column's identity of arithmetic, `a + 0` or a float's canonical `a + 0::float8` (describe's steered case, `field_0 + '0'::double precision = c8`), is an expression no binding reads, and the keyed read is the missed-index error where an index of the column serves it."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original:
					'\tconst identity = e.op === "+" || e.op === "-" ? "0" : e.op === "*" ? "1" : undefined\n',
				replacement: '\tconst identity = e.op === "+" || e.op === "-" ? "0" : undefined\n',
				why: "A product with one is no identity the comparison reads: `1.00 * (b - 0)` is an expression no binding reads, the missed-index error."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\tif (this.#whole) {\n\t\t\treturn\n\t\t}\n\t\tconst missed",
				replacement: "\t\tif (true) {\n\t\t\treturn\n\t\t}\n\t\tconst missed",
				why: "A keyed read whole beside an equality no binding reads is planned as a sequential scan, silently: a row's membership reads T whole at each row of S, no index asked of it."
			},
			{
				file: "packages/engine/src/sql/requests.ts",
				original: '\t"row",\n\t"subscript"\n])',
				replacement: '\t"row",\n\t"subscript",\n\t"param"\n])',
				why: "A side reading T beside a parameter is read as a computed key: the held `(strpos(b::text, $1) > 0) = true` asks an index of an expression holding $1, which no index holds, where it is a filter."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original:
					'\tconst side = keys === "keys" && schema === undefined ? computedSideOf(e, alias) : undefined\n',
				replacement: "\tconst side = undefined\n",
				why: "A computed key binds nothing: `t.a * 2 = s.k` is an equality no binding reads, the missed-index error, where an index of the expression serves the read."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: '\tconst key = keyOf(e, alias, table, undefined, "keys")\n',
				replacement: '\tconst key = keyOf(e, alias, undefined, undefined, "keys")\n',
				why: "An index holds a column as it is written, not as PostgreSQL reads it: `(e::integer, b) IN (…)` is a row of a computed key no index holds, a filter, T read whole beside it at each row of S, where the B-tree of (e, b) the missed index names serves it."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\tconst key = keyOf(c.expr, alias, table, undefined, keys)\n",
				replacement: '\t\tconst key = keyOf(c.expr, alias, table, undefined, "columns")\n',
				why: "A computed key's membership in a list binds nothing: `t.a * 2 IN (s.k, s.w)` is a membership no binding reads, the missed-index error, where an index of the expression serves it."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: '\t\t\t\te.kind === "row" ||\n',
				replacement: "",
				why: "A row of T's columns is read as a computed key: a row's membership in a list of rows asks an index of the row's expression, where its items are columns an index holds apart, and the missed index it is goes unreported."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original:
					'\t\t(e.kind === "row" && e.items.every((item) => indexHeld(item, alias, table)))',
				replacement: "\t\tfalse",
				why: "A row of T's columns is no side an index holds: a row's membership in a list of rows reads T whole at each row of S, silently, where it is a missed index."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original:
					'\t\tif (\n\t\t\tcompared === undefined ||\n\t\t\t!holdsEquality({\n\t\t\t\tentry: computedKeyType(compared.side.expr, typing) !== undefined,\n\t\t\t\thashed:\n\t\t\t\t\tcompared.by === "equality" &&\n\t\t\t\t\t!unhashedValue(\n\t\t\t\t\t\tcompared.side.expr,\n\t\t\t\t\t\t(column) => table.types.get(column)?.base,\n\t\t\t\t\t\tcatalog.namedBase\n\t\t\t\t\t)\n\t\t\t})\n\t\t) {\n',
				replacement: "\t\tif (compared === undefined) {\n",
				why: "A set's union is read as a computed key: the read of T is keyed at the union of a's set with '01', which coverage plans as a hash index, no bound sizing a bit string, and PostgreSQL refuses the index (42704: no default operator class for access method hash), as the positions aggregate's install did."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\t\t\tentry: computedKeyType(compared.side.expr, typing) !== undefined,\n",
				replacement: "\t\t\t\tentry: false,\n",
				why: "A computed key binds only where a hash class serves its value: a's cast to the money domain, of 8 bytes a B-tree entry holds, is a filter and T read whole, where a B-tree of the expression serves the read, as it serves m's own equality."
			},
			{
				file: "packages/engine/src/sql/requests.ts",
				original: '\tdate: "date",\n\tmoney: "money"\n',
				replacement: '\tdate: "date"\n',
				why: "A cast to money is of no width a bound sizes, as a numeric's: a's cast to money is a filter and T read whole, where a B-tree of the expression serves the read, as it serves a's cast to the money domain over it."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original:
					"\t\t\t(key.computed === undefined || btreeColumn(table, key.column) !== undefined)) ||\n",
				replacement: "\t\t\ttrue) ||\n",
				why: "A set's union is read as a side an index holds: the read of T whole beside its equality, a filter, is the missed-index error, where no index of a bit string serves it."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original:
					'\t\tkept.has(key)\n\t\t\t? [[name, { kind: "scalar", column: key, holds: "many", fixesOrder: true }] as const]\n\t\t\t: []\n',
				replacement:
					'\t\t[[name, { kind: "scalar", column: key, holds: "many", fixesOrder: true }] as const]\n',
				why: "Every computed key an equality binds is bound: the read of T is keyed at a's text and b's, two values no bound sizes, which no B-tree entry is proved to hold, and coverage refuses the request (UnrepresentableKey, unboundedText), as the positions filter's install was."
			},
			{
				file: "packages/engine/src/sql/requests.ts",
				original: ".toSorted((a, b) => compareStrings(a.text, b.text))",
				replacement: "",
				why: "The computed key bound is the first the conjuncts state, not the least by its text: b's text and a's binds b's, one program asking another index than the same equalities in the other order do."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "this.#keyedWhole(table, pools.flat(), written,",
				replacement: "this.#keyedWhole(table, [], written,",
				why: "A level's item whole beside an equality no binding reads is planned as a sequential scan: the read of T after S and at literals is a SEQ_SCAN of T, no index asked of it."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "this.#keyedWhole(catalogTable, where, written,",
				replacement: "this.#keyedWhole(catalogTable, [], written,",
				why: "A DELETE's target whole beside an equality no binding reads is planned as a sequential scan, as scoped-replace's deletion read R whole at every replace."
			}
		]
	})

/**
 * A statement of two missed indexes is one internal compiler error that names both (Binder `#missed`, `settle`), where
 * the binding stopped at the first: a consumer met one missed index per run of generate (metis's census, seven sites in
 * one run once every one was reported).
 *
 * Property: over T read twice in one level after S, as t and as t2, each at a form the binder cannot read
 * (bind-equalities.fixtures.ts `missedForms`), the binding's one defect names T's read as t and its read as t2.
 * Oracle: the specification: each read is a missed index (the property above), and the binding reports each it met.
 */
export const aStatementsEveryMissedIndexIsNamedByItsOneInternalCompilerError = property.exhaust(
	missedPairs,
	{
		needs: {},
		situations: ["two reads of T, each a missed index"],
		check: (_, c: Case<"two reads of T, each a missed index">) => (pair) =>
			Effect.sync(() => {
				c.note("two reads of T, each a missed index")
				const what = throwsDefect(
					() => bindStatement(missedPairStatement(pair), new AdviceScope(), catalog, keyedReads),
					`${pair.first} at t beside ${pair.second} at t2 is one internal compiler error`
				)
				for (const alias of ["t", "t2"]) {
					assert.ok(
						Str.includes(`as ${alias} read whole beside`)(what),
						`${pair.first} at t beside ${pair.second} at t2: the defect names the read of T as ${alias}, where it is ${what}`
					)
				}
			}),
		oracle: {
			kind: "specification",
			name: "each read of T at a form the binder cannot read is a missed index, and the binding's one defect names every one"
		},
		box: "every pair of the forms the binder cannot read, at two reads of T after S",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\t\tthis.#missed.add(\n\t\t\t\t`a keyed read of",
				replacement: "\t\t\tdefect(\n\t\t\t\t`a keyed read of",
				why: "The binding stops at its first missed index, as before: the defect names T's read as t alone, and the read as t2 is met only once t is fixed, a run of generate later."
			}
		]
	}
)
