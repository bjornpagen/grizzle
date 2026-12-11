/**
 * A rule's read of a source at the values of the rows before it (lower/conservative/context.ts #lateralOf), LATERAL,
 * is read again for each row, n rows n evaluations, where one evaluation delivers every row it reads (ir/delivered.ts
 * deliversEveryRowRead) or the rows before it hold each value it reads once (lower/conservative/match-region
 * regionParts `rowsBefore`); and once a value of what it reads of them, under a Memoize keyed by those values, where it
 * may read a row it does not deliver and the rows may repeat a value: rows repeating one read its rows tested away,
 * folded or taken past once. Before, a read was read once a value exactly where its evaluation condensed (a take or a
 * fold beneath it), at any rows: a filter's read at rows repeating its value read the rows it tests away again for each
 * row, and a take's at rows holding each value once was cached at values no row repeats.
 *
 * A rule's judge reads the stored relations of a write's rows through steps (ir/rel.ts Step), each passing its input's
 * rows on, so a step of a stored relation's seek delivers every row it reads and is read again for each row before it,
 * though they repeat its value.
 *
 * The boxes are exhausted. A read of B, keyed (g, n), bound at a column of A, keyed k, that seeks B at g and delivers
 * (n, x), its key there; tests x > 0; joins C at g; takes its first row; delivers x alone, of no key; binds no n; binds
 * n and x to one variable; binds n to x + 1; or delivers the greater of n and x; beside A at g, whose rows may repeat a g; A at k; A and
 * D, keyed g, joined at A's g, at k; A and C, keyed (g, m), joined at A's g, at k; A at k with E, keyed e, joined at
 * the read's x after it; or F, keyed (f, k), at a parameter f, at g, a region its chain reads (lower/shapes/region
 * heldChain). And the judge of each write that may break a rule holding J, T keyed k joined at its u to U
 * keyed u, in V at (k, w): an addition to T, which reads U at the u of the (k, u) it adds; to U, which reads T at the u
 * of the (u, w) it adds; and a removal from V, which reads T at the k of the (k, w) it removes, then U.
 *
 * Oracle: the specification, read off the box's keys: the optimized delivery's plan (sql/plan.ts JoinMethod) joins the
 * read through a Memoize exactly where it may read a row it does not deliver, every read but the seek, and its rows
 * before may repeat the value it is bound at, A's at g and A's beside C's; but F's at g, whose chain reads the read at
 * the key set of F's rows (heldChain `atRowsBefore`), each g once, under no Memoize; every other join a nested loop or
 * a hash. A
 * judge's routine's advice joins each step LATERAL by a plain nested loop, never a Memoize.
 *
 * Features: a read that delivers every row it reads at rows that repeat its value; a read that may read a row it does
 * not deliver at rows that repeat its value, and at rows that hold it once; rows held to one row a value through a key
 * a row before them fixes; rows before a relation joined at the read's row; a chain's step that may read a row it does
 * not deliver at rows that repeat its key; an addition's judge; a removal's judge.
 */
import { assert, containsText, lacksText } from "@bjornpagen/testing/assert"
import type { Reached as ReachedOf } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	chained,
	deliversEvery,
	repeats,
	type Shape
} from "#test/support/fixtures/per-row-reads.ts"
import {
	joinMethodsOf,
	judgeOf,
	materializedOf,
	shapeGen,
	writtenGen
} from "#test/unit/lower/per-row-reads.fixtures.ts"

type Reached =
	| "a read that delivers every row it reads at rows that repeat its value"
	| "a read that may read a row it does not deliver at rows that repeat its value"
	| "a read that may read a row it does not deliver at rows that hold its value once"
	| "rows held to one row a value through a key a row before them fixes"
	| "rows before a relation joined at the read's row"
	| "a chain's step that may read a row it does not deliver at rows that repeat its key"

/** A read is joined through a Memoize exactly where it may read a row it does not deliver at rows that may repeat its
 * value. */
export const aReadIsCachedExactlyWhereItMayReadARowItDoesNotDeliverAtRowsThatRepeatItsValue =
	property.exhaust(finite(shapeGen), {
		needs: {},
		situations: [
			"a read that delivers every row it reads at rows that repeat its value",
			"a read that may read a row it does not deliver at rows that repeat its value",
			"a read that may read a row it does not deliver at rows that hold its value once",
			"rows held to one row a value through a key a row before them fixes",
			"rows before a relation joined at the read's row",
			"a chain's step that may read a row it does not deliver at rows that repeat its key"
		] satisfies ReadonlyArray<ReachedOf<Reached>>,
		check: (_, c: Case<Reached>) => (shape: Shape) =>
			Effect.sync(() => {
				const methods = joinMethodsOf(shape)
				const cached = !deliversEvery(shape.read) && repeats(shape.beside) && !chained(shape.beside)
				if (deliversEvery(shape.read) && repeats(shape.beside)) {
					c.note("a read that delivers every row it reads at rows that repeat its value")
				}
				if (!deliversEvery(shape.read)) {
					c.note(
						repeats(shape.beside)
							? "a read that may read a row it does not deliver at rows that repeat its value"
							: "a read that may read a row it does not deliver at rows that hold its value once"
					)
				}
				if (shape.beside === "A and D at k") {
					c.note("rows held to one row a value through a key a row before them fixes")
				}
				if (shape.beside === "A at k, E after") {
					c.note("rows before a relation joined at the read's row")
				}
				if (chained(shape.beside) && !deliversEvery(shape.read)) {
					c.note(
						"a chain's step that may read a row it does not deliver at rows that repeat its key"
					)
				}
				assert.ok(
					Arr.some(methods, (m) => m === "nestedLoop" || m === "memoize"),
					`the ${shape.read} read beside ${shape.beside} is joined by a nested loop`
				)
				assert.equal(
					Arr.filter(methods, (m) => m === "memoize").length,
					cached ? 1 : 0,
					`the ${shape.read} read beside ${shape.beside} is joined through ${cached ? "a Memoize, as it may read a row it does not deliver at rows that may repeat its value" : "no Memoize, a chain's step at such rows read at its key set"}: ${Arr.join(methods, ", ")}`
				)
				if (chained(shape.beside)) {
					const keyed = !deliversEvery(shape.read) && repeats(shape.beside)
					const twin: Shape = {
						read: shape.read,
						beside: shape.beside === "F at f, at g" ? "A at g" : "A at k"
					}
					assert.equal(
						materializedOf(shape) - materializedOf(twin),
						keyed ? 2 : 0,
						`the ${shape.read} read beside ${shape.beside} materializes ${keyed ? "its key set, the rows before it and the DISTINCT of its key," : "no key set, its rows before it holding each value once or it delivering every row it reads,"} beyond the CTEs of the read beside ${twin.beside}`
					)
				}
			}),
		oracle: {
			kind: "specification",
			name: "a read cached once a value where it may read a row it does not deliver at rows repeating its value, but a chain's step, read at its key set, read off the box's keys"
		},
		box: "a read of B at a column of A that seeks it at its key, tests, joins, takes, drops a key column, binds none, binds one variable twice or a computation, or delivers the greater of two, beside A at g, at k, beside D or C at k, before E, or beside F at a parameter at g",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/shapes/region/index.ts",
				original:
					"\t\t!heldOnce(s) && !deliversEveryRowRead(s.occurrence.source) && repeats(s, before)\n",
				replacement: "\t\t!heldOnce(s) && !deliversEveryRowRead(s.occurrence.source)\n",
				why: "A chain's step is read at its key set at rows holding each key once: the filter's read beside F at f, at k, each k once, reads F's rows into a CTE and their DISTINCT for nothing."
			},
			{
				file: "packages/engine/src/lower/shapes/region/index.ts",
				original: "\t\t\t? atKeySet(s, before, keys, read)\n",
				replacement: "\t\t\t? read\n",
				why: "No chain's step is read at its key set: the filter's read beside F at f, at g, a step of F's chain at rows repeating a g, is joined through a Memoize."
			},
			{
				file: "packages/engine/src/ir/delivered.ts",
				original: '\t\t\treturn n.relationKind !== "world"\n',
				replacement: "\t\t\treturn false\n",
				why: "A stored relation's seek is judged to read rows it does not deliver: the seek of B at g, at A's rows repeating g, is joined through a Memoize."
			},
			{
				file: "packages/engine/src/ir/delivered.ts",
				original: "\t\t\tconst input = deliveredInput(n)\n",
				replacement: '\t\t\tconst input = "input" in n ? n.input : deliveredInput(n)\n',
				why: "A filter and a take are judged to deliver every row their input does: the read testing x > 0 and the read taking its first row, at A's rows repeating g, read the rows they test away and take past again for each row, under no Memoize."
			},
			{
				file: "packages/engine/src/ir/delivered.ts",
				original:
					'\t\t\t\t\t\t\tconst v = comparedValue(o.expr)\n\t\t\t\t\t\t\treturn v.kind === "column" ? [v.column.name] : []\n',
				replacement: "\t\t\t\t\t\t\treturn n.input.heading.map((h) => h.name)\n",
				why: "A projection is judged to hold a key of its input whatever it copies: the read delivering x alone, of no key, at A's rows repeating g, folds its rows again for each row, under no Memoize."
			},
			{
				file: "packages/engine/src/ir/delivered.ts",
				original: "\t\t\t\t) && deliversEveryRowRead(n.input)\n",
				replacement: "\t\t\t\t) || deliversEveryRowRead(n.input)\n",
				why: "A projection is judged to deliver every row its input does whatever it copies: the read delivering the greater of n and x, of no key, at A's rows repeating g, folds B's rows again for each row, under no Memoize."
			},
			{
				file: "packages/engine/src/ir/delivered.ts",
				original: "\tif (o === undefined || others.length > 0) {\n",
				replacement: "\tif (o === undefined) {\n",
				why: "A region of two occurrences is judged by its first: the read joining C at g, at A's rows repeating g, joins them again for each row, under no Memoize."
			},
			{
				file: "packages/engine/src/ir/delivered.ts",
				original: "\t\tnew Set(classes).size === classes.length &&\n",
				replacement: "",
				why: "A region binding two columns to one variable is judged to test none: the read binding n and x to one variable, at A's rows repeating g, reads the rows it tests away again for each row, under no Memoize."
			},
			{
				file: "packages/engine/src/ir/delivered.ts",
				original: "\t\tscopeExprs(n).every((x) =>\n",
				replacement: "\t\tn.correlated.map((c) => c.expr).every((x) =>\n",
				why: "A region's constant reading its own variable is judged to fix its column, not to test it: the read binding n to x + 1, at A's rows repeating g, reads the rows it tests away again for each row, under no Memoize."
			},
			{
				file: "packages/engine/src/ir/delivered.ts",
				original:
					"\t\t\t\t...o.bindings.filter((b) => fixed.has(classOf(b.var))).map((b) => b.column)\n\t\t\t])\n\t\t) &&\n\t\tdeliversEveryRowRead(o.source)\n",
				replacement:
					"\t\t\t\t...o.source.heading.map((h) => h.name)\n\t\t\t])\n\t\t) &&\n\t\tdeliversEveryRowRead(o.source)\n",
				why: "A region is judged to hold its source's key at columns it binds no variable to: the read binding no n, at A's rows repeating g, folds its rows again for each row, under no Memoize."
			},
			{
				file: "packages/engine/src/lower/conservative/match-region/index.ts",
				original: '\t\t\t? "distinct"\n\t\t\t: "repeating"\n',
				replacement: '\t\t\t? "repeating"\n\t\t\t: "repeating"\n',
				why: "Rows before a read are judged to repeat its value though they hold it once: the read testing x > 0 at A's rows, at k, is joined through a Memoize keyed by values no row repeats."
			},
			{
				file: "packages/engine/src/lower/conservative/match-region/index.ts",
				original:
					"\t\t\t\t...p.constants.filter((k) => regionValues(k.expr) !== undefined).map((k) => k.column),\n",
				replacement: "\t\t\t\t...p.source.heading.map((h) => h.name),\n",
				why: "Every relation before a read is judged held at its key: the read testing x > 0 beside A and C, of C's key (g, m), at k, reads the rows it tests away again for each of C's rows, under no Memoize."
			},
			{
				file: "packages/engine/src/ir/delivered.ts",
				original: "\t\t\tfor (const b of p.bindings) {\n\t\t\t\tat.add(classOf(b.var))\n\t\t\t}\n",
				replacement: "",
				why: "A relation held at its key fixes no other's: D, keyed g, joined at the g of A's row at k, is judged to repeat it, and the read testing x > 0 beside them is joined through a Memoize keyed by values no row repeats."
			},
			{
				file: "packages/engine/src/lower/conservative/match-region/index.ts",
				original:
					'\t\t\t\t\t\t\t...(rows.kind === "placement" ? p.bindings.map((b) => classOf(b.var)) : [])\n',
				replacement: "",
				why: "A relation joined at the read's own row is judged to come before it: E, keyed e, joined at the read's x, is judged to repeat A's k, and the read testing x > 0 is joined through a Memoize keyed by values no row repeats."
			},
			{
				file: "packages/engine/src/lower/conservative/context.ts",
				original: "\t\t\t!deliversEveryRowRead(node) &&\n",
				replacement: "",
				why: "A read that delivers every row it reads is read once a value: the seek of B at g, at A's rows repeating g, is joined through a Memoize, a bet on its cache that wins by an index's height a repeated value."
			},
			{
				file: "packages/engine/src/lower/conservative/context.ts",
				original: '\t\treturn before === "repeating" &&\n',
				replacement: '\t\treturn before !== "none" &&\n',
				why: "A read at rows holding each value once is read once a value: the read testing x > 0 at A's rows, at k, is joined through a Memoize keyed by values no row repeats."
			}
		]
	})

type JudgeReached = "an addition's judge" | "a removal's judge"

/** A judge's step of a stored relation is read again for each row before it, under no Memoize and at no key set. */
export const aJudgesStepOfAStoredRelationIsReadAgainForEachRowBeforeItUnderNoMemoize =
	property.exhaust(finite(writtenGen), {
		needs: {},
		situations: ["an addition's judge", "a removal's judge"] satisfies ReadonlyArray<
			ReachedOf<JudgeReached>
		>,
		check: (_, c: Case<JudgeReached>) => (written) =>
			Effect.sync(() => {
				c.note(written === "V" ? "a removal's judge" : "an addition's judge")
				const judge = judgeOf(written)
				containsText(
					judge.text,
					"CROSS JOIN LATERAL",
					`the judge of a write of ${written} reads a step LATERAL`
				)
				containsText(
					judge.advice,
					"NESTED_LOOP_PLAIN",
					`the judge of a write of ${written} joins its step by a plain nested loop`
				)
				lacksText(
					judge.advice,
					"NESTED_LOOP_MEMOIZE",
					`the judge of a write of ${written} joins a step of a stored relation's seek through a Memoize`
				)
				lacksText(
					judge.text,
					"AS MATERIALIZED",
					`the judge of a write of ${written} reads a step of a stored relation's seek at a key set`
				)
			}),
		oracle: {
			kind: "specification",
			name: "a step of a stored relation's seek read again for each row before it, read off its judge's advice"
		},
		box: "the judge of an addition to T or to U or a removal from V, each of which may break J's containment in V, J T joined to U at u",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/ir/delivered.ts",
				original:
					'\t\tcase "Step":\n\t\tcase "Window":\n\t\t\treturn deliversEveryRowRead(n.input)\n',
				replacement: '\t\tcase "Step":\n\t\tcase "Window":\n\t\t\treturn false\n',
				why: "A step is judged to read rows it does not deliver: the judge of an addition to T reads U at the u of each (k, u) it adds, rows that may repeat it, at a key set, its rows before it materialized for a seek that delivers every row it reads."
			}
		]
	})
