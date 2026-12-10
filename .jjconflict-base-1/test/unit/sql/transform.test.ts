/**
 * The SQL AST traversals (packages/engine/src/sql/transform.ts), over generated statements of every kind: a traversal that
 * changes nothing keeps the statement's identity, and a rewrite that changes a single leaf, wherever it sits, comes back
 * at that leaf's place and nowhere else, so no node keeps its old form after a child changed. For a query the visitor
 * is the second traversal the rewrite is checked against.
 *
 * Oracle: the identity law of a traversal that changes nothing, and the visitor's leaves in order (a second
 * traversal). Features: every statement kind.
 *
 * A rewrite of names reaches every name a statement prints (sql/transform.ts AstHooks): over each name-bearing form, a
 * rewrite of every object name, constraint name and named type leaves none of the old ones in the printed statement,
 * asks the constraint hook once per constraint name, and the statement binds the parameters a Bind of it supplies, a
 * constant's arguments none (statementParams).
 *
 * Oracle: specification, what AstHooks promises and PostgreSQL's Bind count. Bound: each form of the box's six,
 * exhausted. Features: each form.
 *
 * A visit meets a statement's sites in the order its nodes' constructors state their fields, whatever order each of its
 * objects holds its keys in (sql/transform.ts visitSelect, visitDml): every generated statement, written again with
 * every object's fields in reverse order (test/unit/sql/identity.fixtures.ts reversed), is met site for site alike.
 *
 * Oracle: specification, visitSelect's promise of the order it meets a node's children in. Features: every statement
 * kind.
 *
 * holdsPlaceholder ends its walk at the first placeholder it meets (sql/transform.ts FirstPlaceholder): an expression
 * whose first placeholder stands before a part of it no reading of which but its kind may be made holds a placeholder,
 * and the part is never read.
 *
 * Oracle: specification, holdsPlaceholder's promise. Bound: each place of a first placeholder of four, exhausted.
 * Features: each place.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import type { SqlStatement } from "#compiler/sql/ast.ts"
import { printStatement } from "#compiler/sql/print.ts"
import {
	holdsPlaceholder,
	identityHooks,
	statementParams,
	transformStatement
} from "#compiler/sql/transform.ts"
import { statementGen } from "#test/support/kernel/sqlgen.ts"
import { sqlCatalog } from "#test/unit/sql/audit/catalog.ts"
import { reversed } from "#test/unit/sql/identity.fixtures.ts"
import {
	everyNameRenamed,
	type FirstPlaceholderPlace,
	firstPlaceholderPlaces,
	firstPlaceholders,
	leaves,
	marker,
	type NamedForm,
	namedForms,
	namedStatements,
	sitesMet
} from "#test/unit/sql/transform.fixtures.ts"

/**
 * The SQL AST traversals keep an unchanged statement, and rebuild exactly the changed leaf of every generated
 * statement.
 *
 * Budget: 200 runs and 200 steered cases, what its suite stated before it became a property
 * (test/unit/sql/transform.test.ts:55 at 8cad5bce, its runs and its coverage's cases).
 */
export const theSQLASTTraversalsKeepAnUnchangedStatementAndRebuildExactlyTheChangedLeafOfEveryGeneratedStatement =
	property.explore(statementGen(sqlCatalog), {
		needs: {},
		budget: { floor: 50, steered: 200 },
		situations: [
			"statement select",
			"statement insert",
			"statement update",
			"statement delete",
			"statement merge"
		] satisfies ReadonlyArray<Reached<`statement ${SqlStatement["kind"]}`>>,
		check: (_, c: Case<`statement ${SqlStatement["kind"]}`>) => (s) =>
			Effect.sync(() => {
				assert.equal(transformStatement(s, identityHooks), s)
				const before = leaves(s)
				for (const leaf of new Set(before)) {
					const rewritten = transformStatement(s, {
						...identityHooks,
						expr: (rebuilt, original) => (original === leaf ? marker : rebuilt)
					})
					assert.deepEqual(
						Arr.map(leaves(rewritten), (e) => e === marker),
						Arr.map(before, (e) => e === leaf)
					)
				}
				c.note(`statement ${s.kind}`)
			}),
		oracle: {
			kind: "second-implementation",
			name: "the visitor's leaves in traversal order, and identity where nothing changes"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/transform.ts",
				original:
					"const kept = <L extends ReadonlyArray<unknown>>(list: L, out: L): L =>\n\tout.every((a, i) => a === list[i]) ? list : out",
				replacement: "const kept = <L extends ReadonlyArray<unknown>>(_list: L, out: L): L => out",
				why: "Every mapped list is rebuilt, changed or not; the identity law fails."
			},
			{
				file: "packages/engine/src/sql/transform.ts",
				original: '\t\t\tcase "setOp":\n\t\t\t\treturn this.setOp(b)\n',
				replacement: '\t\t\tcase "setOp":\n\t\t\t\treturn b\n',
				why: "A query body that is a set operation is left as it is: a rewrite of a leaf inside one of its arms never comes back, and the rebuilt statement keeps the old leaf."
			}
		]
	})

/**
 * A rewrite of every name reaches every name of each name-bearing statement form, asks the constraint hook once per
 * constraint name, and the statement binds the parameters a Bind of it supplies.
 */
export const aRewriteOfEveryNameReachesEveryNameOfEachNameBearingStatementFormAndTheStatementBindsWhatItsBindSupplies =
	property.exhaust(
		finite((s) => s.draw(element(namedStatements))),
		{
			needs: {},
			box: "each name-bearing statement form of six",
			situations: namedForms satisfies ReadonlyArray<Reached<NamedForm>>,
			check: (_, c: Case<NamedForm>) => (named) =>
				Effect.sync(() => {
					const { statement, constraints } = everyNameRenamed(named.statement)
					const printed = printStatement(statement)
					assert.equal(Str.includes("old_")(printed), false, `every name renamed: ${printed}`)
					assert.equal(
						new Set(constraints).size,
						constraints.length,
						"each constraint name asked once"
					)
					assert.equal(
						statementParams(named.statement),
						named.binds,
						"the parameters a Bind supplies"
					)
					c.note(named.form)
				}),
			oracle: {
				kind: "specification",
				name: "AstHooks reaches every name a statement holds, each constraint name once; a Bind supplies a query's placeholders, never a function's arguments"
			},
			kept: [],
			kills: [
				{
					file: "packages/engine/src/sql/transform.ts",
					original:
						'\t\t\tcase "constraint": {\n\t\t\t\tconst constraint = this.constraintName(table, c.constraint)',
					replacement: '\t\t\tcase "constraint": {\n\t\t\t\tconst constraint = c.constraint',
					why: "ON CONFLICT ON CONSTRAINT keeps the constraint's old name; the INSERT's case fails."
				},
				{
					file: "packages/engine/src/sql/transform.ts",
					original: "\t\t\t\tconst to = this.bareName(s.name.schema, s.to, space)",
					replacement: "\t\t\t\tconst to = s.to",
					why: "A RENAME's new name keeps the old spelling; both RENAME cases fail."
				},
				{
					file: "packages/engine/src/sql/transform.ts",
					original: "\t\tconst check = this.arrayCheck(c.check)",
					replacement: "\t\tconst check = c.check",
					why: "A relation input's domain check names the old domain; the input's case fails."
				},
				{
					file: "packages/engine/src/sql/transform.ts",
					original: '\t\t\tcase "check":\n\t\t\t\treturn this.inlineConstraint(c, table)',
					replacement:
						'\t\t\tcase "check":\n\t\t\t\tthis.constraintName(table, c.name)\n\t\t\t\treturn this.inlineConstraint(c, table)',
					why: "An added constraint's name asked of its hook twice, as before; the added CHECK's case fails."
				},
				{
					file: "packages/engine/src/sql/transform.ts",
					original:
						"\toverride createConstant(s: CreateConstant): CreateConstant {\n\t\treturn s\n\t}",
					replacement: "",
					why: "A constant's arguments counted as the parameters a Bind supplies; the constant's case fails."
				}
			]
		}
	)

/**
 * A visit meets a statement's sites in the order its nodes' constructors state their fields, whichever order each of
 * its objects holds its fields in, over every generated statement.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const aVisitMeetsAStatementsSitesInTheOrderItsConstructorsStateThemWhicheverOrderItsObjectsHoldTheirFieldsIn =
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
				assert.deepEqual(
					sitesMet(reversed(s)),
					sitesMet(s),
					"a statement written in another order of its fields is met in one order"
				)
				c.note(`statement ${s.kind}`)
			}),
		oracle: {
			kind: "specification",
			name: "visitSelect's promise, a node's children met in the order its constructors state its fields"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/transform.ts",
				original: "\t\tthis.targets(c.targets)\n\t\tthis.fromItems(c.from)\n",
				replacement:
					'\t\tfor (const key in c) {\n\t\t\tif (key === "targets") {\n\t\t\t\tthis.targets(c.targets)\n\t\t\t}\n\t\t\tif (key === "from") {\n\t\t\t\tthis.fromItems(c.from)\n\t\t\t}\n\t\t}\n',
				why: "A core's targets and FROM met in the order of its keys, as inKeyOrder met them: a core built with its fields in another order is met in another order, and the property fails."
			},
			{
				file: "packages/engine/src/sql/transform.ts",
				original: "\t\t\t\tthis.expr(e.left)\n\t\t\t\tthis.expr(e.right)\n",
				replacement:
					'\t\t\t\tfor (const key in e) {\n\t\t\t\t\tif (key === "left") {\n\t\t\t\t\t\tthis.expr(e.left)\n\t\t\t\t\t}\n\t\t\t\t\tif (key === "right") {\n\t\t\t\t\t\tthis.expr(e.right)\n\t\t\t\t\t}\n\t\t\t\t}\n',
				why: "A binary operator's operands met in the order of its keys: an operator built with its fields in another order is met right operand first, and the property fails."
			}
		]
	})

/**
 * holdsPlaceholder ends its walk at the first placeholder it meets: an expression holding one before a part that
 * cannot be read holds a placeholder, and the part is never read.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const holdsPlaceholderEndsItsWalkAtTheFirstPlaceholderItMeetsAndNeverReadsWhatFollowsIt =
	property.exhaust(
		finite((s) => s.draw(element(firstPlaceholders))),
		{
			needs: {},
			box: "each place of a first placeholder of four",
			situations: firstPlaceholderPlaces satisfies ReadonlyArray<Reached<FirstPlaceholderPlace>>,
			check: (_, c: Case<FirstPlaceholderPlace>) => (first) =>
				Effect.sync(() => {
					assert.equal(holdsPlaceholder(first.expr), true, "the expression holds a placeholder")
					c.note(first.place)
				}),
			oracle: {
				kind: "specification",
				name: "holdsPlaceholder's promise, its walk ends at the first placeholder it meets"
			},
			kept: [],
			kills: [
				{
					file: "packages/engine/src/sql/transform.ts",
					original: "\t\treturn this.#found.holds ? e : super.exprChildren(e)",
					replacement: "\t\treturn super.exprChildren(e)",
					why: "The walk enters each expression after the first placeholder and reads its unreadable part; the operand's and the WHERE's cases fail."
				},
				{
					file: "packages/engine/src/sql/transform.ts",
					original: "\t\treturn this.#found.holds ? s : super.selectChildren(s)",
					replacement: "\t\treturn super.selectChildren(s)",
					why: "The walk enters a query after the first placeholder and reads its unreadable body; the derived table's case fails."
				},
				{
					file: "packages/engine/src/sql/transform.ts",
					original: "\t\treturn this.#found.holds ? c : super.coreChildren(c)",
					replacement: "\t\treturn super.coreChildren(c)",
					why: "The walk enters a set operation's arm after the first placeholder and reads its unreadable core; the set operation's case fails."
				}
			]
		}
	)
