/**
 * A canonical relation's form is its definition's alone, none of what an analysis claims of its nodes: its digest,
 * which names its stored table, reads no node's logical keys, cardinality or evidence context (ir/dag-digest.ts
 * rowsNode), so an analysis that proves more of a definition, with no change of the schema, renames and fills no table
 * again. What decides the rows stays in it: a stated order's completion (check/complete.ts completeStated), which rests
 * on the keys and decides the rows a take keeps, so T's key of `b` changes the form of a take of three of T's facts at
 * `b` five by `at`, completed by `at` and `doc` without it and by nothing with it, and of no definition that states no
 * order.
 *
 * Property: Top's form, its definition's root as checked digested afresh, is the digest the schema names its table
 * from; restated with every node claiming nothing, or one row at most under the immediate context, its digest is the
 * same; and T's key of `b` changes Top's digest exactly where Top takes three of the facts at `b` five.
 *
 * Box, exhausted: Top over T's facts, or those at `b` five, as they stand or a take of three by `at`; T keyed by `b`
 * or not; the claims none or stronger (form-claims.fixtures.ts).
 *
 * Oracle: specification, a form is its definition's rows, which no claim of an analysis enters, and a key enters only
 * through the order it completes.
 *
 * Features: each definition, keyed or not, and each restatement of claims.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type Claims,
	type Definition,
	type FormCase,
	formCaseGen,
	formsOf,
	namedOf
} from "#test/unit/analysis/derived/form-claims.fixtures.ts"

type Feature = `Top ${Definition}` | `T keyed ${boolean}` | `claims ${Claims}`

/** A form's digest reads none of its nodes' claims, and a key only through a take's completed order. */
export const aCanonicalFormIsItsDefinitionsAloneWhateverAnAnalysisClaimsOfItsNodes =
	property.exhaust(finite(formCaseGen), {
		needs: {},
		situations: [
			"Top facts",
			"Top five",
			"Top take",
			"Top takeFive",
			"T keyed false",
			"T keyed true",
			"claims none",
			"claims stronger"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, c: Case<Feature>) => (at: FormCase) =>
			Effect.sync(() => {
				const forms = formsOf(at)
				const which = `Top ${at.definition}, T keyed ${at.keyed}`
				assert.equal(
					forms.checked,
					forms.named,
					`${which}: its definition's root as checked digests to the form its table is named from`
				)
				assert.equal(
					forms.restated,
					forms.named,
					`${which}: restated with every node claiming ${at.claims === "none" ? "nothing" : "one row at most under the immediate context"}, its form is the same, an analysis's claims no part of it`
				)
				assert.equal(
					namedOf(at.definition, true) !== namedOf(at.definition, false),
					at.definition === "takeFive",
					`${which}: T's key of b changes Top's form exactly where it completes Top's take of the facts at b five by nothing, where without it by at and doc`
				)
				c.note(`Top ${at.definition}`)
				c.note(`T keyed ${at.keyed}`)
				c.note(`claims ${at.claims}`)
			}),
		oracle: {
			kind: "specification",
			name: "a form is its definition's rows, which no claim of an analysis enters, and a key enters only through the order it completes"
		},
		box: "Top over T's facts or those at b five, as they stand or a take of three by at, T keyed by b or not, its form's nodes restated claiming nothing or one row at most under the immediate context",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/ir/dag-digest.ts",
				original:
					"\tconst { logicalKeys: _claimed, card: _card, context: _context, ...meta } = ownMeta(node.meta)\n",
				replacement: "\tconst { logicalKeys: _claimed, ...meta } = ownMeta(node.meta)\n",
				why: "A form reads its nodes' claimed cardinality and evidence context, as before: Top restated claiming one row at most under the immediate context digests to another form, so an analysis that proves more renames and fills its table again; the property fails."
			},
			{
				file: "packages/engine/src/ir/dag-digest.ts",
				original: "\treturn { ...digestedFields(node), meta }\n",
				replacement: "\treturn { ...digestedFields(node), orders: [], meta }\n",
				why: "A form drops a take's completed order, which decides the rows it keeps: Top's take of the facts at b five digests alike whether T's key of b completes its order by nothing or its absence by at and doc, so a key that changes which rows the take keeps leaves its table unfilled; the property fails."
			}
		]
	})
