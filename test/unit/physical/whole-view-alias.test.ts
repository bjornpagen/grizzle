/**
 * A whole view's table is planned under one alias in every compile that reads the view: the alias the body of each
 * whole view an installation creates names its table by (physical/ddl/roles.ts wholeView) is the alias the catalog of a
 * login over a level below the configured schema reads that table under (physical/access/catalog.ts lawCatalogOf,
 * sql/bind.ts BindView `whole`), whatever closed imports the installation and the level serve. Both are the table's
 * installed identifier in upper case (sql/naming.ts wholeViewAlias), a name of the table's alone. The installation's law
 * model holds every level's relations and admits every login's served imports as stored canonical relations, and a
 * level's model its own levels' relations and its own logins' imports alone (cli/generate.ts installationUnder,
 * planningOf, adapter/served/login.ts basisUnder), so an alias numbered by its relation's place among the stored
 * relations of the model a compile read, `v<n>`, named in a login's advice another relation than the one its view's body
 * plans under wherever a stored relation the installation's model holds and the level's does not stood before it, a
 * canonical relation of another level's import or a relation of a level above: metis's logins below its configured
 * level, over a generate at 8a3b5857 (assignment_live 1586 of its 1592 whole view atoms, student_app 2002 of 2549), each
 * such atom naming an alias no relation its statement reads is planned under, so PostgreSQL matched none of them and
 * planned those reads by its own costs (VIEW-ALIAS).
 *
 * So every target the advice of a statement the login emits carries names a relation of that statement: each target
 * its plan prints (sql/advice.ts levelAtoms, each scanned item's alias at its level's name) is an alias the statement's
 * bound tree defines, a FROM item's or a CTE's, where a read of a whole view the installation creates defines its body's
 * alias in place of its own, the alias PostgreSQL plans the view's table under once it flattens the view into the level
 * that reads it.
 *
 * The box is whole-view-alias.fixtures.ts: Root's content, First's Visit, Second's Seen and Top's Note, installed at Top,
 * a login over Root, First or Second holding every relation of its level whole, and a stored closed derivation over the
 * content imported by no login's served program, another level's login's, or the level's own login's, whose table the
 * login reads, where its level admits the import, through the whole view the installation creates of it; the login's
 * role reads the derivation as a served read.
 *
 * Oracle: the installation's own whole views, a second implementation: each view's body, which PostgreSQL flattens into
 * the level that reads it and plans its table there under the alias the body names it by; and, for the advice, the
 * login's read's own bound statement, each whole view it reads flattened by that body.
 *
 * Features: each whose import the derivation is.
 */

import { assert, assertVariant } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Order } from "effect"
import { isCanonicalName } from "#compiler/analysis/derived/canonical.ts"
import type { Installation } from "#compiler/physical/install/compile.ts"
import {
	type FromItem,
	nameKey,
	type ObjectName,
	type Select,
	type WithClause
} from "#compiler/sql/ast.ts"
import { type ReadPlan, scannedItems } from "#compiler/sql/plan.ts"
import { inertVisitor, visitSelect } from "#compiler/sql/transform.ts"
import {
	aliasCase,
	heldRelations,
	installedAndRead,
	type Served
} from "#test/unit/physical/whole-view-alias.fixtures.ts"

const situations = [
	"no login's",
	"another level's",
	"the level's own"
] as const satisfies ReadonlyArray<Reached<Served>>

const box =
	"a login over Root, First or Second of a four-level chain installed at Top, holding its level whole, beside a stored closed derivation over Root's content that no login's served program imports, another level's login's does, or the level's own login's does"

/** The kill both properties hold: the alias numbered by its relation's place in the law model the compile reads. */
const perModelAlias = {
	file: "packages/engine/src/physical/access/catalog.ts",
	original: "\t\t\t\talias: wholeViewAlias(source),\n",
	replacement:
		"\t\t\t\talias: wholeViewAlias({ ...source, name: 'v' + String(Object.keys(model.theory.relations).indexOf(relation) + 1) }),\n"
} as const

/**
 * Every whole view a login below the configured schema reads names its table by the alias its body in the installation
 * names it by, whatever closed imports the installation and the level serve.
 */
export const aWholeViewsTableIsPlannedUnderOneAliasInEveryCompileThatReadsTheView =
	property.exhaust(finite(aliasCase), {
		needs: {},
		situations,
		check: (_, c: Case<Served>) => (drawn) =>
			Effect.sync(() => {
				const { installation, catalog } = installedAndRead(drawn)
				const read = new Set<string>()
				for (const view of installation.statements) {
					if (view.kind !== "createView" || view.barrier) {
						continue
					}
					const viewed = catalog.view(nameKey(view.name))
					if (viewed?.kind !== "whole") {
						continue
					}
					const body = view.query.body
					const from = body.kind === "core" ? body.from : []
					assert.deepEqual(
						Arr.map(from, (item) => (item.kind === "table" ? item.alias : item.kind)),
						[viewed.alias],
						`${drawn.level}, the import ${drawn.served}: the login reads ${viewed.table.relation}'s whole view ${view.name.name} under the alias its body names the table by`
					)
					read.add(viewed.table.relation)
				}
				const relations = Arr.sort([...read], Order.String)
				assert.deepEqual<ReadonlyArray<string>>(
					Arr.filter(relations, (r) => !isCanonicalName(r)),
					heldRelations(drawn),
					`${drawn.level}: the login reads every relation of its level through a whole view the installation creates`
				)
				assert.equal(
					Arr.some(relations, isCanonicalName),
					drawn.served === "the level's own",
					`${drawn.level}, the import ${drawn.served}: the login reads the derivation's table through its whole view exactly where its level admits the import`
				)
				c.note(drawn.served)
			}),
		oracle: {
			kind: "second-implementation",
			name: "the installation's whole views, each body naming its table by the alias PostgreSQL plans the table under once it flattens the view"
		},
		box,
		kept: [],
		kills: [
			{
				...perModelAlias,
				why: "A whole view's alias numbered by its relation's place in the law model the compile reads: a login's advice names each whole view's table by a name its body never plans it under, so PostgreSQL matches no atom of it (metis's logins below its configured level, VIEW-ALIAS)."
			},
			{
				file: "packages/engine/src/analysis/schema.ts",
				original:
					'\t\tconst read = checkedReality(level, { kind: "within", installation: this, imports })',
				replacement:
					'\t\tconst read = checkedReality(level, { kind: "within", installation: this, imports: new Set() })',
				why: "A role over a lower level is read over its level's reading serving no closed import: a served import of the level's own admits no canonical relation for its role, so its login reads the derivation's table nowhere its level admits the import."
			}
		]
	})

/**
 * The alias the body of each whole view the installation creates names its table by, by the view's name (sql/ast.ts
 * nameKey): a view of no barrier whose body reads one table, which PostgreSQL flattens into the level that reads it.
 */
const wholeViewBodies = (installation: Installation): ReadonlyMap<string, string> => {
	const bodies = new Map<string, string>()
	for (const view of installation.statements) {
		if (view.kind !== "createView" || view.barrier) {
			continue
		}
		const body = view.query.body
		const from = body.kind === "core" ? body.from : []
		const [table] = from
		if (from.length === 1 && table?.kind === "table") {
			bodies.set(nameKey(view.name), table.alias)
		}
	}
	return bodies
}

/**
 * The relation aliases a query defines, each a FROM item's or a CTE's (sql/transform.ts visitSelect, its sub-queries
 * and CTE bodies among them), a probe and a context source their inner item's beside their own, a read of a whole view
 * `bodies` holds defining its body's alias in place of its own: the names a target of its advice may name.
 */
const definedAliases = (
	query: Select,
	bodies: ReadonlyMap<string, string>
): ReadonlySet<string> => {
	const defined = new Set<string>()
	const stored = (table: ObjectName, own: string) => {
		defined.add(bodies.get(nameKey(table)) ?? own)
	}
	visitSelect(query, {
		...inertVisitor,
		with: (w: WithClause) => {
			for (const cte of w.ctes) {
				defined.add(cte.name)
			}
		},
		fromItem: (item: FromItem) => {
			switch (item.kind) {
				case "table":
				case "read":
					stored(item.table, item.alias)
					return
				case "view":
					defined.add(item.alias)
					return
				case "probe":
					stored(item.table, item.inner)
					defined.add(item.alias)
					return
				case "context":
					defined.add(item.inner)
					defined.add(item.alias)
					return
				case "cte":
					if (item.alias.kind === "as") {
						defined.add(item.alias.alias)
					}
					return
				case "transition":
				case "enclosing":
				case "derived":
				case "function":
				case "arrays":
				case "values":
					defined.add(item.alias)
					return
				case "joins":
					return
			}
		}
	})
	return defined
}

/** Every target a plan's advice names (sql/advice.ts levelAtoms): each named level's name and each scanned item's alias. */
const targetsOf = <I>(plan: ReadPlan<I>): ReadonlyArray<string> =>
	Arr.flatMap(plan.levels, (level) => [
		...(level.name.kind === "named" ? [level.name.name] : []),
		...Arr.map(scannedItems(level), (item) => item.alias)
	])

/**
 * Every target the advice of the login's read of the derivation carries names a relation alias of its own statement, a
 * whole view's table by the alias its body in the installation names it by, whatever closed imports the installation
 * and the level serve.
 */
export const everyTargetOfALoginsAdviceNamesARelationOfItsOwnStatement = property.exhaust(
	finite(aliasCase),
	{
		needs: {},
		situations,
		check: (_, c: Case<Served>) => (drawn) =>
			Effect.sync(() => {
				const { installation, read } = installedAndRead(drawn)
				const bodies = wholeViewBodies(installation)
				const bound = read.bound
				assertVariant(bound, "kind", "select", `${drawn.level}: the login's read is a query`)
				const defined = definedAliases(bound, bodies)
				const targets = targetsOf(read.plan)
				assert.deepEqual<ReadonlyArray<string>>(
					Arr.filter(targets, (t) => !defined.has(t)),
					[],
					`${drawn.level}, the import ${drawn.served}: every target of the read's advice names a relation its statement defines, a whole view's table by its body's alias`
				)
				const flattened = new Set(bodies.values())
				assert.ok(
					Arr.some(targets, (t) => flattened.has(t)),
					`${drawn.level}, the import ${drawn.served}: the read's advice targets a whole view's table`
				)
				c.note(drawn.served)
			}),
		oracle: {
			kind: "second-implementation",
			name: "the read's own bound statement, each whole view it reads flattened by the body the installation creates it with"
		},
		box,
		kept: [],
		kills: [
			{
				...perModelAlias,
				why: "A whole view's alias numbered by its relation's place in the law model the compile reads: the login's read's advice names its whole views' tables by an alias no relation of its statement is planned under once PostgreSQL flattens the views (VIEW-ALIAS)."
			}
		]
	}
)
