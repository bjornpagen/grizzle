/**
 * A login reads every relation its role holds whole from the relation's table, never through a view: PostgreSQL 19
 * keeps a view's range-table entry in the plan of every statement that reads it and locks it at every run of the
 * statement's cached plan (rewriteHandler.c ApplyRetrieveRule, plancache.c AcquireExecutorLocks), so a read through a
 * whole view held a lock per relation that guarded nothing a table's own lock does not (SLA H-6, relations locked per
 * write; qti-pie's student calls held 14-26 such locks). Its role holds SELECT on exactly the table's heading columns
 * (physical/ddl/roles.ts wholeGrants), which its whole view shows; the whole view stays Direct SQL's read of it alone.
 *
 * So the login's read of the derivation names no view the installation creates whole, and each table it names is a
 * stored relation its catalog binds, the derivation's own exactly where its level admits the derivation's import; and
 * every target its advice carries (sql/advice.ts levelAtoms, each scanned item's alias at its level's name) names an
 * alias its bound tree defines, a FROM item's or a CTE's, whatever closed imports the installation and the level serve.
 *
 * The box is whole-reads.fixtures.ts: Root's content, First's Visit, Second's Seen and Top's Note, installed at Top,
 * a login over Root, First or Second holding every relation of its level whole, and a stored closed derivation over the
 * content imported by no login's served program, another level's login's, or the level's own login's, whose table the
 * login reads where its level admits the import; the login's role reads the derivation as a served read.
 *
 * Oracle: the installation's own statements, a second implementation: the views it creates without a barrier, each a
 * whole view, and the login's read's own bound statement, the aliases it defines and the tables it names.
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
} from "#test/unit/physical/whole-reads.fixtures.ts"

const situations = [
	"no login's",
	"another level's",
	"the level's own"
] as const satisfies ReadonlyArray<Reached<Served>>

const box =
	"a login over Root, First or Second of a four-level chain installed at Top, holding its level whole, beside a stored closed derivation over Root's content that no login's served program imports, another level's login's does, or the level's own login's does"

/** A whole entry's relation read through its whole view, as before (the first property's kill). */
const throughWholeView = {
	file: "packages/engine/src/physical/ddl/names.ts",
	original: '\t\t\tif (view?.kind === "query") {\n',
	replacement: "\t\t\tif (view !== undefined) {\n"
} as const

/** The names of the views the installation creates without a barrier, each a whole view, by name (sql/ast.ts nameKey). */
const wholeViewsOf = (installation: Installation): ReadonlySet<string> =>
	new Set(
		Arr.flatMap(installation.statements, (s) =>
			s.kind === "createView" && !s.barrier ? [nameKey(s.name)] : []
		)
	)

/**
 * Each relation a query names, a FROM item's, a read's, a probe's or a view's, its sub-queries' and CTE bodies' among
 * them: what PostgreSQL locks of it at each run of its plan.
 */
const namedRelations = (query: Select): ReadonlyArray<ObjectName> => {
	const named: Array<ObjectName> = []
	visitSelect(query, {
		...inertVisitor,
		fromItem: (item: FromItem) => {
			switch (item.kind) {
				case "table":
				case "read":
				case "probe":
					named.push(item.table)
					return
				case "view":
					named.push(item.view)
					return
				case "context":
				case "cte":
				case "transition":
				case "enclosing":
				case "derived":
				case "function":
				case "arrays":
				case "values":
				case "joins":
					return
			}
		}
	})
	return named
}

/**
 * The login's read names no whole view, and each table it names is a relation its catalog binds as a stored table,
 * the derivation's own exactly where its level admits the import.
 */
export const aLoginReadsEveryRelationItHoldsWholeFromItsTableNeverThroughAView = property.exhaust(
	finite(aliasCase),
	{
		needs: {},
		situations,
		check: (_, c: Case<Served>) => (drawn) =>
			Effect.sync(() => {
				const { installation, catalog, read } = installedAndRead(drawn)
				const bound = read.bound
				assertVariant(bound, "kind", "select", `${drawn.level}: the login's read is a query`)
				const whole = wholeViewsOf(installation)
				const named = namedRelations(bound)
				assert.ok(named.length > 0, `${drawn.level}: the login's read names a relation`)
				assert.deepEqual<ReadonlyArray<string>>(
					Arr.flatMap(named, (t) => (whole.has(nameKey(t)) ? [`${t.schema}.${t.name}`] : [])),
					[],
					`${drawn.level}, the import ${drawn.served}: the login's read names no whole view`
				)
				const relations = Arr.dedupe(
					Arr.sort(
						Arr.map(
							named,
							(t) => catalog.table(nameKey(t))?.relation ?? `${t.schema}.${t.name}, no table`
						),
						Order.String
					)
				)
				const held = new Set(heldRelations(drawn))
				assert.deepEqual<ReadonlyArray<string>>(
					Arr.filter(relations, (r) => !isCanonicalName(r) && !held.has(r)),
					[],
					`${drawn.level}, the import ${drawn.served}: every table the login's read names is a relation its role holds whole`
				)
				assert.equal(
					Arr.some(relations, isCanonicalName),
					drawn.served === "the level's own",
					`${drawn.level}, the import ${drawn.served}: the login reads the derivation's table exactly where its level admits the import`
				)
				c.note(drawn.served)
			}),
		oracle: {
			kind: "second-implementation",
			name: "the installation's whole views, its views of no barrier, and the tables the login's read names"
		},
		box,
		kept: [],
		kills: [
			{
				...throughWholeView,
				why: "A whole entry's relation read through its whole view: the login's read names the view, which PostgreSQL locks at every run of the read's cached plan beside the table (SLA H-6)."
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
	}
)

/**
 * The relation aliases a query defines, each a FROM item's or a CTE's (sql/transform.ts visitSelect, its sub-queries
 * and CTE bodies among them), a probe and a context source their inner item's beside their own: the names a target of
 * its advice may name.
 */
const definedAliases = (query: Select): ReadonlySet<string> => {
	const defined = new Set<string>()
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
				case "view":
					defined.add(item.alias)
					return
				case "probe":
					defined.add(item.inner)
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
 * Every target the advice of the login's read of the derivation carries names a relation alias of its own statement,
 * whatever closed imports the installation and the level serve.
 */
export const everyTargetOfALoginsAdviceNamesARelationOfItsOwnStatement = property.exhaust(
	finite(aliasCase),
	{
		needs: {},
		situations,
		check: (_, c: Case<Served>) => (drawn) =>
			Effect.sync(() => {
				const { read } = installedAndRead(drawn)
				const bound = read.bound
				assertVariant(bound, "kind", "select", `${drawn.level}: the login's read is a query`)
				const defined = definedAliases(bound)
				const targets = targetsOf(read.plan)
				assert.ok(targets.length > 0, `${drawn.level}: the read's advice names a target`)
				assert.deepEqual<ReadonlyArray<string>>(
					Arr.filter(targets, (t) => !defined.has(t)),
					[],
					`${drawn.level}, the import ${drawn.served}: every target of the read's advice names a relation its statement defines`
				)
				c.note(drawn.served)
			}),
		oracle: {
			kind: "second-implementation",
			name: "the read's own bound statement, the aliases it defines"
		},
		box,
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\t\titem: { alias, scan: bound.scan },\n",
				replacement: '\t\t\titem: { alias: this.#alias("apart"), scan: bound.scan },\n',
				why: "A stored read's plan item named apart from the alias its statement defines it by: the advice names a relation of no statement, which PostgreSQL matches nowhere and plans by cost."
			}
		]
	}
)
