/**
 * A range of a computed key a B-tree entry holds is a range of an index of the key's expression (sql/bind.ts
 * withComputedKeys, rangedKeyOf): an endpoint of a range column, `lower(s)` or `upper(s)`, is of the range's subtype
 * (sql/requests.ts rangeSubtype), which a B-tree entry holds, so an Allen relation's key arm, an endpoint fixed beside
 * another ranged (allen/table.ts), reads one B-tree of the two endpoints, where each endpoint was read as a value no
 * bound sizes and its range a filter of the read whole. `lower` of a text is its case fold, a text no bound sizes, so a
 * range of it stays a filter: no hash index orders a value. A range's side names the key a binding of it binds
 * (sql/bind.ts keyOf), so a field's cast PostgreSQL makes no conversion of ranges the field, as its equality binds
 * it, where the range read the cast as a computed key of its own. An OR's arm ranges a computed key a B-tree entry
 * holds as a conjunct does (sql/bind.ts armsOf, withComputedKeys), so an Allen relation's cover by key arms reads each
 * arm through a B-tree of the endpoints, where the arms' keys were none of the table's and the OR a filter of the read
 * whole. An arm's equality of a key no bound sizes is a lookup as a conjunct's is, so a case fold's equality or the
 * key's reads each arm by its own index, a hash index on the fold and the key's B-tree, where the arm's key was none of
 * the table's and the OR a filter of the read whole: no range ranges such a key (sql/bind.ts rangedKeyOf), whatever key
 * the table holds, so another arm's range of it is a filter of its arm, and the read's one such key is its conjuncts'
 * where they hold one (sql/requests.ts boundComputedKeys), its arms read only where its conjuncts' access is whole.
 *
 * Property: over R(k, s, n, d) keyed by k, s an int4range, n a text and d of a domain over integer, each read binds the
 * requests the specification states (computed-ranges.fixtures.ts `specified`): a range's lower bound ranged and
 * between two values, one B-tree range of `lower(s)`; fixed beside its upper bound ranged, one B-tree range of
 * `lower(s)` then `upper(s)`, fixed by one; a range's width ranged, one B-tree range of `upper(s) - lower(s)`; a text's
 * case fold ranged, no request; d's cast to integer, its domain's base, between two values, one B-tree range of d; the
 * lower bound fixed beside the upper ranged, or the lower bound ranged, each arm's B-tree range; a text's case fold
 * fixed, or ranged, no request; a text's case fold fixed, or the key fixed, the case fold's lookup and the key's; and
 * its upper case fixed beside an OR of its case fold fixed or the lower bound ranged, the upper case's lookup alone.
 *
 * Oracle: the specification of the binding's access rules (sql/bind.ts #classified).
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
	type ComputedRange,
	computedRanges,
	requestsOf,
	specified,
	statementOf
} from "#test/unit/sql/computed-ranges.fixtures.ts"

/** Every read of R binds the requests the specification states: a range of a computed key a B-tree entry holds a B-tree's range of it. */
export const aRangeOfAComputedKeyIsARangeOfItsIndex = property.exhaust(
	finite((source) => source.draw(element(computedRanges))),
	{
		needs: {},
		situations: computedRanges satisfies ReadonlyArray<Reached<ComputedRange>>,
		check: (_, c: Case<ComputedRange>) => (read) =>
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
		box: "each of the ten reads of R",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/bind.ts",
				original: '\tconst bound = keyOf(e, alias, table, undefined, "keys")\n',
				replacement: '\tconst bound = keyOf(e, alias, table, undefined, "columns")\n',
				why: "A computed key is no ranged key again: a range's lower bound ranged is a filter of the read whole, every row of R read, where a B-tree of the bound reaches the rows the range holds."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: '\tconst bound = keyOf(e, alias, table, undefined, "keys")\n',
				replacement: '\tconst bound = keyOf(e, alias, undefined, undefined, "keys")\n',
				why: "A range judges its key apart from a binding: d's cast to its base between two values asks a B-tree of the cast, an index more, where the cast's equality binds d and PostgreSQL reads the range through d's own B-tree."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original:
					"\tbindingOf(c, alias, table)?.computed ?? rangeSideOf(c, alias, table)?.key.computed\n",
				replacement: "\tbindingOf(c, alias, table)?.computed\n",
				why: "A range of a computed key adds no column of it to the table: the read ranges none, the range of the lower bound a filter of the read whole."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original:
					"\t\treturn bound.computed === undefined ||\n\t\t\tcomputedKeyType(bound.computed.expr, keyTyping(table)) !== undefined\n",
				replacement: "\t\treturn true\n",
				why: "A hash index is taken to order a computed key: the text's case fold, a value no bound sizes, ranged through a B-tree whose entry is proved to hold no value of it, which the index engine refuses (unboundedText); and a case fold's equality, or its range, ranges the fold the first arm's lookup holds."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\tendpoint: (column) => rangeSubtype(columnTypes(table, column)?.base),\n",
				replacement: "\tendpoint: () => undefined,\n",
				why: "A range's endpoint is read as a value no bound sizes: its range is a filter of the read whole, and its equality beside another endpoint's range a hash index's, where coverage holds both in one B-tree entry."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original:
					"\tconst armed = conjuncts.flatMap((c) => armsOf(c).flat()).flatMap(candidatesOf)\n",
				replacement: "\tconst armed = conjuncts.flatMap(() => []).flatMap(candidatesOf)\n",
				why: "An arm's computed key is none of the table's: the lower bound fixed beside the upper ranged, or the lower bound ranged, is a filter of the read whole, every row of R read, where a B-tree of the endpoints reaches each arm's rows, as an Allen relation's key arm reads a range (allen/table.ts)."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original:
					"\tconst armed = conjuncts.flatMap((c) => armsOf(c).flat()).flatMap(candidatesOf)\n",
				replacement:
					"\tconst armed = conjuncts.flatMap((c) => armsOf(c).flat()).flatMap(candidatesOf).filter(([, key]) => computedKeyType(key.expr, typing) !== undefined)\n",
				why: "An arm's key no bound sizes is none of the table's: a text's case fold fixed, or the key fixed, is a filter of the read whole, every row of R read, where a hash index on the fold and the key's B-tree serve its arms, a seek of each."
			},
			{
				file: "packages/engine/src/sql/requests.ts",
				original: "\tconst [least] = [keys.conjuncts, keys.arms].flatMap((of) =>\n",
				replacement: "\tconst [least] = [[...keys.conjuncts, ...keys.arms]].flatMap((of) =>\n",
				why: "An arm's key no bound sizes displaces its conjuncts': a text's upper case fixed beside an OR of its case fold fixed or a range's lower bound ranged holds the case fold, the least by its text, the upper case's equality a filter, and reads its arms, the fold's lookup and a B-tree range of the lower bound, where the upper case's lookup alone reads the rows the AND admits."
			},
			{
				file: "packages/engine/src/sql/requests.ts",
				original: "\t\t\t\t\t? typing.endpoint(range.column)\n",
				replacement: "\t\t\t\t\t? undefined\n",
				why: "`lower` and `upper` of a range are read as values no bound sizes, as they are of a text: an Allen relation's key arm ranges its endpoints through no index, every row of R read."
			}
		]
	}
)
