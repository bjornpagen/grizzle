/**
 * The facts of a statement are its values', never their spellings' (program/isolation/extract.ts Value): every reader of
 * what an expression binds reads it through its casts and collations (uncast, valueOf), so a statement whose every
 * equality side and every projected value is spelled again under casts and a collation states the same facts. Before,
 * a read's own conditions read a placeholder only where it stood bare (bindingsOf `bindingOf`), while a query's
 * targets read one through its casts (carriedBinding): 4dd7351c spelled an insert's withholding probe at the
 * placeholder its input CTE holds, `t.identifier = ($1::param)::text`, in place of that CTE's column, which carries the
 * same placeholder; the probe then bound nothing, no longer agreed with the proposal, and qti-pie Timeback's createWrite
 * (DocumentKey at its second key) and metis analytics' carryUser were refused (BorrowRefused, reverted at 3ec90086).
 *
 * The box: every member the extractor's own search draws (extract.fixtures.ts caseGen, steered as extract.test.ts steers it), each statement respelled with
 * every equality side and every core's target `((e)::integer)::text COLLATE pg_c_utf8`, the spelling 4dd7351c gave its
 * probe and more.
 *
 * Oracle: metamorphic: a cast and a collation keep the value they spell (uncast), so the respelled member's facts are
 * the drawn member's, byte for byte.
 */

import { assert } from "@bjornpagen/testing/assert"
import { steeredAt } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { canonicalTextOf } from "#compiler/core/canonical.ts"
import { memberFacts } from "#compiler/program/isolation/extract.ts"
import type { Expr, SqlStatement } from "#compiler/sql/ast.ts"
import { asColumn, cast, types } from "#compiler/sql/build.ts"
import { identityHooks, Transform } from "#compiler/sql/transform.ts"
import {
	buildStatement,
	caseGen,
	cteStoredGen,
	NAMES,
	proposedTwiceGen,
	slotFill,
	twoCtesGen,
	unionArmsGen,
	universalGen
} from "#test/unit/program/isolation/extract.fixtures.ts"

/** `e` spelled again: cast twice and collated, as 4dd7351c's probe spelled its placeholder and more. */
const respelled = (e: Expr): Expr => asColumn(cast(cast(e, types.integer), types.text), types.text)

/** `statement` with every side of every equality and every core's targets respelled. */
const respell = (statement: SqlStatement): SqlStatement =>
	new Transform({
		...identityHooks,
		expr: (e) =>
			e.kind === "binary" && e.op === "="
				? { ...e, left: respelled(e.left), right: respelled(e.right) }
				: e.kind === "rowCompare" && e.op === "="
					? {
							...e,
							pairs: Arr.map(e.pairs, ([l, r]) => [respelled(l), respelled(r)] as const)
						}
					: e,
		core: (c) => ({
			...c,
			targets: Arr.map(c.targets, (t) => ({ ...t, expr: respelled(t.expr) }))
		})
	}).statement(statement)

/** A member's facts, as one canonical text. */
const factsOf = (statements: Arr.NonEmptyReadonlyArray<SqlStatement>): string =>
	canonicalTextOf(memberFacts("member", statements, NAMES, (_, n) => slotFill(n)))

/** A statement respelled under casts and a collation states the drawn statement's facts. */
export const aStatementRespelledUnderCastsAndACollationStatesTheFactsOfItsValues = property.explore(
	steeredAt(caseGen, {
		"a group bound by the row a query CTE's read finds": cteStoredGen,
		"a clause of a UNION's arms": unionArmsGen,
		"a universal's read joined": universalGen,
		"two query CTEs one statement reads": twoCtesGen,
		"one query CTE read by sites feeding different writes": proposedTwiceGen
	}),
	{
		needs: {},
		situations: [],
		check: () => (c) =>
			Effect.sync(() => {
				const built = Arr.map(c.statements, buildStatement)
				assert.equal(
					factsOf(Arr.map(built, respell)),
					factsOf(built),
					"the respelled member states the drawn member's facts"
				)
			}),
		box: "every member extract.fixtures.ts caseGen draws, each equality side and target spelled ((e)::integer)::text COLLATE pg_c_utf8",
		oracle: {
			kind: "specification",
			name: "metamorphic: a cast and a collation keep the value they spell, so the facts are the drawn statements'"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original: "const equality = (l: Expr, r: Expr): Equality => [uncast(l), uncast(r)]\n",
				replacement: "const equality = (l: Expr, r: Expr): Equality => [l as Value, r as Value]\n",
				why: "A conjunct's equalities hold their sides as spelled, as before: `t.k = ($1)::text` binds nothing where `t.k = $1` binds the parameter, so 4dd7351c's probe at its input's placeholder no longer agrees with its proposal; the property fails."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original: "\t\tconst v = uncast(t.expr)\n\t\tconst base = v.kind",
				replacement: "\t\tconst v = t.expr\n\t\tconst base = v.kind",
				why: "A derived table that renames a table's columns under casts is read as a query of its own, not as the table renamed, so the conditions of the core that reads it no longer key it; the property fails."
			}
		]
	}
)
