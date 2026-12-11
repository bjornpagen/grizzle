/**
 * The structural identities of the SQL AST (packages/engine/src/sql/build.ts exprText, sql/identity.ts amongIdentity),
 * over generated statements of every kind: an expression's text and a membership's identity are their structure's,
 * whichever order their builders wrote each object's fields in. Each expression of a statement, written again with every
 * object's fields in reverse order, is one text with itself, and a membership whose rows are a generated query's, its
 * core's targets its keys over its core's FROM and WHERE, one identity with itself so written.
 *
 * Oracle: specification, exprText's promise that two expressions of one structure are one text, and a membership's
 * identity its structure's (sql/identity.ts distinctAmong). Features: every statement kind.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import type { Among, SqlStatement } from "#compiler/sql/ast.ts"
import { amongInside as amongOf, col, exprText } from "#compiler/sql/build.ts"
import { amongIdentity } from "#compiler/sql/identity.ts"
import { writtenCorrelated } from "#compiler/sql/written.ts"
import { statementGen } from "#test/support/kernel/sqlgen.ts"
import { sqlCatalog } from "#test/unit/sql/audit/catalog.ts"
import { expressions, reversed } from "#test/unit/sql/identity.fixtures.ts"

/**
 * An expression's text and a membership's identity are their structure's, whichever order each object's fields were
 * written in, over every generated statement.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const anExpressionsTextAndAMembershipsIdentityAreTheirStructuresWhicheverOrderEachObjectsFieldsWereWrittenIn =
	property.explore(statementGen(sqlCatalog), {
		needs: {},
		situations: [
			"statement select",
			"statement insert",
			"statement update",
			"statement delete",
			"statement merge"
		] satisfies ReadonlyArray<Reached<`statement ${SqlStatement["kind"]}`>>,
		check: (_, c: Case<`statement ${SqlStatement["kind"]}`>) => (s) =>
			Effect.sync(() => {
				for (const e of expressions(s)) {
					assert.equal(
						exprText(reversed(e)),
						exprText(e),
						"an expression written in another order of its fields is one text with itself"
					)
				}
				if (
					s.kind === "select" &&
					s.body.kind === "core" &&
					Arr.isReadonlyArrayNonEmpty(s.body.targets)
				) {
					const targets = s.body.targets
					const body = s.body
					const among: Among = amongOf(writtenCorrelated, () => ({
						columns: Arr.map(targets, (t) => ({
							expr: col("m", "k"),
							key: t.expr,
							schema: undefined
						})),
						from: body.from,
						where: body.where
					}))
					assert.equal(
						amongIdentity(reversed(among)),
						amongIdentity(among),
						"a membership written in another order of its fields is one identity with itself"
					)
				}
				c.note(`statement ${s.kind}`)
			}),
		oracle: {
			kind: "specification",
			name: "exprText's promise, two expressions of one structure one text, and a membership's identity its structure's"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/build.ts",
				original:
					"\t\treturn Object.fromEntries(Object.entries(v).toSorted(([a], [b]) => compareStrings(a, b)))\n",
				replacement: "\t\treturn v\n",
				why: "A structural text written in its builders' order of each object's fields: an expression built with its fields in another order is another text, a dedupe of two equal conjuncts lost, and the property fails."
			},
			{
				file: "packages/engine/src/sql/identity.ts",
				original:
					"\t\treturn structuralText([a.columns.map((c) => [exprText(c.expr), c.schema ?? null]), rows])\n",
				replacement: `\t\treturn JSON.stringify([a.columns.map((c) => [exprText(c.expr), c.schema ?? null]), rows], (_, v: unknown) => (typeof v === "bigint" ? \`\${v}n\` : v))\n`,
				why: "A membership's rows written in their builders' order of each object's fields, as amongIdentity wrote them before: a membership built with its fields in another order is another identity, and the property fails."
			}
		]
	})
