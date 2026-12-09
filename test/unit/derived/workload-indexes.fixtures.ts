/** What the properties of workload-indexes.test.ts read: its spaces, models and helpers. */

import { nonEmpty } from "@bjornpagen/testing/assert"
import { aimed, type Aimed, array, boolean, constant, type Gen, int } from "@bjornpagen/testing/gen"
import { Array as Arr, Order, Record as Rec } from "effect"
import { identifierOf, identity } from "#compiler/core/identity.ts"
import { alterationStatement } from "#compiler/deploy/diff/plan.ts"
import type { GenerateResult } from "#compiler/deploy/render/generate.ts"
import { compareOps } from "#compiler/ir/desc.ts"
import { type Installation } from "#compiler/physical/install/compile.ts"
import { Logic } from "#compiler/public/compute.ts"
import { natural, numeric } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { derived, relation, schema, unit } from "#compiler/public/schema.ts"
import { logicValue } from "#compiler/query/build/logic.ts"
import { queryOver, varsOver } from "#compiler/query/build/query.ts"
import type { RuleValue } from "#compiler/query/build/rule.ts"
import { paramValue } from "#compiler/query/build/rule.ts"
import type { IndexKey, SqlStatement } from "#compiler/sql/ast.ts"
import { keyTermText } from "#compiler/sql/requests.ts"
import { succeeded } from "#test/support/assert.ts"
import { type FixtureSchema, testArtifacts, testCompile } from "#test/support/compile.ts"
import { servedInstallation, servedOver } from "#test/support/compiled-served.ts"
import { Cents } from "#test/support/fixtures/api/domains.ts"
import { Id } from "#test/support/ids.ts"
import { asDrafted, type CompileOver, stepsOf } from "#test/support/migrate/kit.ts"

/**
 * The books: each account's budget entries, keyed by the account first, so the account is the unit a stored relation
 * over them stands in (unit Book), sealed at founding: an account's entries are put by the transaction that founds the
 * account, so AccountBudget's upkeep, which re-derives an account's whole budget, runs at that founding write alone and
 * the installation stores it (analysis/derived/storage.ts).
 */
const Entry = relation("Entry", { account: Id, at: natural, budget: Cents }, ["account", "at"])
const Book = unit.sealed("Book", { account: Id }, "keyed")
const Books = schema("Books", [Entry], [Book])

/** Each account's entries, counted, and their budgets summed. */
const AccountBudget = derived(
	"AccountBudget",
	query(Books).rule((r) => {
		const { account, at, budget } = v(Entry, "entry")
		return r
			.match(Entry, { account, at, budget })
			.find({ account, tasks: r.count(), budget: r.sum(budget) })
	})
)

/** The books' Reports level, holding AccountBudget. */
export const Reports = schema.extend([Books], "Reports", [AccountBudget], [])

/** AccountBudget redefined: the entries with a budget above 10 only. */
const BusyBudget = derived(
	"AccountBudget",
	query(Books).rule((r) => {
		const { account, at, budget } = v(Entry, "entry")
		return r
			.match(Entry, { account, at, budget })
			.where(Logic.gt(budget, 10n))
			.find({ account, tasks: r.count(), budget: r.sum(budget) })
	})
)

/** Reports with AccountBudget redefined. */
export const Redefined = schema.extend([Books], "Reports", [BusyBudget], [])

/** The stored table's columns: its key, its count, a natural, and its computed numeric, each with a parameter type it compares to. */
const viewColumns = { account: Id, tasks: natural, budget: numeric(38, 0) } as const

type ViewColumn = keyof typeof viewColumns

const columnNames: Arr.NonEmptyReadonlyArray<ViewColumn> = nonEmpty(
	Rec.keys(viewColumns),
	"the stored table's columns"
)

/** The comparisons a B-tree serves: every one but `ne`. */
const servedOps = nonEmpty(
	Arr.filter(compareOps, (op) => op !== "ne"),
	"the comparisons a B-tree serves"
)

/** A program: the column it compares and the comparison, by its position among those a B-tree serves. */
interface Program {
	readonly column: ViewColumn
	readonly op: number
}

const programGen: Gen<Program> = (source) => ({
	column: Arr.getUnsafe(columnNames, source.draw(int(0, columnNames.length - 1))),
	op: source.draw(int(0, servedOps.length - 1))
})

/** The program over a definition of AccountBudget: the original, or the redefinition. */
const programOf = (p: Program, redefined: boolean) => {
	const over = redefined ? Redefined : Reports
	const view = redefined ? BusyBudget : AccountBudget
	const op = Arr.getUnsafe(servedOps, p.op)
	return queryOver(over).rule((r: RuleValue) => {
		const vars = varsOver(view, "accountBudget")
		return r
			.match(view, vars)
			.where(logicValue[op](vars[p.column], paramValue("bound", viewColumns[p.column])))
			.find(vars)
	})
}

export const programsOf = (
	programs: ReadonlyArray<Program>,
	redefined: boolean
): Readonly<Record<string, unknown>> =>
	Rec.fromEntries(Arr.map(programs, (p, i) => [`program${i}`, programOf(p, redefined)] as const))

/**
 * The installation `grizzle generate` drafts for `schemaValue` serving `programs` (test/support/compiled-served.ts
 * servedInstallation), whose indexes its programs' bound plans ask.
 */
export const servedOf = (
	schemaValue: Parameters<typeof servedInstallation>[0],
	programs: Readonly<Record<string, unknown>>
): Installation => succeeded(servedInstallation(schemaValue, programs)).installation

/** The columns a workload's programs take indexes of their own on: every one but the key. */
export const indexedColumns = (programs: ReadonlyArray<Program>): ReadonlyArray<ViewColumn> =>
	Arr.sort(
		Arr.dedupe(Arr.flatMap(programs, (p) => (p.column === "account" ? [] : [p.column]))),
		Order.String
	)

export const viewIndexes = (installation: Installation) =>
	Arr.filter(installation.indexes, (i) => i.relation === "AccountBudget")

/** As generate drafts `schemaValue` serving `programs`: its login and its served workload, whose reads ask their
 * indexes (test/support/compiled-served.ts servedOver). */
export const draftedWith = (
	schemaValue: Parameters<typeof servedOver>[0],
	programs: Readonly<Record<string, unknown>>
): CompileOver => ({
	...asDrafted,
	...servedOver(schemaValue, programs)
})

/** The statements a draft's plan states, in its order, each with its slot. */
export const planned = (
	g: GenerateResult
): ReadonlyArray<{ readonly slot: string; readonly statement: SqlStatement }> =>
	Arr.flatMap(
		stepsOf(g),
		(step): ReadonlyArray<{ readonly slot: string; readonly statement: SqlStatement }> =>
			step.draft.kind === "statement"
				? [{ slot: step.slot, statement: step.draft.statement }]
				: step.draft.kind === "alteration"
					? [
							{
								slot: step.slot,
								statement: alterationStatement(step.draft.table, step.draft.actions)
							}
						]
					: []
	)

/** AccountBudget's table under `over`'s definition of it, as the naming door names it: its canonical form's
 * (analysis/derived/canonical.ts, core/identity.ts view), which a redefinition names anew. */
const budgetView = (over: FixtureSchema): string =>
	identifierOf(
		identity.view(
			succeeded(testArtifacts(over, testCompile)).laws.checked.canonicalOf("AccountBudget").digest
		)
	)

/** AccountBudget's tables under both its definitions. */
const views: ReadonlySet<string> = new Set([budgetView(Reports), budgetView(Redefined)])

/** Whether a statement creates, indexes or drops a table of AccountBudget, under either definition. */
export const onView = (statement: SqlStatement): boolean => {
	const named = views
	return (
		(statement.kind === "createIndex" && named.has(statement.table.name)) ||
		(statement.kind === "createStoredTable" && named.has(statement.name.name)) ||
		(statement.kind === "drop" &&
			statement.object !== "ROLE" &&
			statement.object !== "SCHEMA" &&
			named.has(statement.name.name))
	)
}

/** The column identifier a drafted index's key holds, or none for an expression. */
export const keyIdent = (k: IndexKey): string =>
	k.key.kind === "column" ? k.key.column : "an expression"

/** The column an index key holds. */
export const keyColumn = (k: Installation["indexes"][number]["keys"][number]): string =>
	keyTermText(k.column)

interface IndexCase {
	readonly programs: ReadonlyArray<Program>
}

export type IndexFeature =
	| "an index of a column"
	| "the key's own index"
	| "two columns indexed"
	| "the empty workload"

/** Two drafts: each one's definition and workload. */
export interface DraftCase {
	readonly first: { readonly redefined: boolean; readonly programs: ReadonlyArray<Program> }
	readonly second: { readonly redefined: boolean; readonly programs: ReadonlyArray<Program> }
}

const draftGen: Gen<DraftCase["first"]> = (source) => ({
	redefined: source.draw(boolean),
	programs: source.draw(array(programGen, { min: 0, max: 2 }))
})

export type DraftFeature =
	| "an index built concurrently"
	| "an index after its recreated view"
	| "a standing index the later draft keeps"

/** A program comparing `column` by the first comparison a B-tree serves. */
const over = (column: ViewColumn): Program => ({ column, op: 0 })

/**
 * A workload that reaches `feature` on every draw: a program over tasks, which no index of the view leads; one over the
 * key, account; one over tasks and one over budget; or none.
 */
const indexAim = (feature: IndexFeature): Gen<IndexCase> => {
	switch (feature) {
		case "an index of a column":
			return constant<IndexCase>({ programs: [over("tasks")] })
		case "the key's own index":
			return constant<IndexCase>({ programs: [over("account")] })
		case "two columns indexed":
			return constant<IndexCase>({ programs: [over("tasks"), over("budget")] })
		case "the empty workload":
			return constant<IndexCase>({ programs: [] })
	}
}

/**
 * The view-index property's space: up to three drawn programs, and a steered case whose turn aims at a pending
 * situation drawn at it (indexAim), so the steered phase reaches every situation in at most as many cases as there are.
 */
export const indexSpace: Aimed<IndexCase, IndexFeature> = aimed(
	(source): IndexCase => ({ programs: source.draw(array(programGen, { min: 0, max: 3 })) }),
	{
		"an index of a column": indexAim("an index of a column"),
		"the key's own index": indexAim("the key's own index"),
		"two columns indexed": indexAim("two columns indexed"),
		"the empty workload": indexAim("the empty workload")
	}
)

/**
 * Two drafts that reach `feature` on every draw: a standing view's later draft adding a program over tasks; a later
 * draft redefining the view beside one; or both drafts reading tasks over the standing view.
 */
const draftAim = (feature: DraftFeature): Gen<DraftCase> => {
	switch (feature) {
		case "an index built concurrently":
			return constant<DraftCase>({
				first: { redefined: false, programs: [] },
				second: { redefined: false, programs: [over("tasks")] }
			})
		case "an index after its recreated view":
			return constant<DraftCase>({
				first: { redefined: false, programs: [] },
				second: { redefined: true, programs: [over("tasks")] }
			})
		case "a standing index the later draft keeps":
			return constant<DraftCase>({
				first: { redefined: false, programs: [over("tasks")] },
				second: { redefined: false, programs: [over("tasks")] }
			})
	}
}

/**
 * The drafts property's space: two drawn drafts, and a steered case whose turn aims at a pending situation drawn at it
 * (draftAim), so the steered phase reaches every situation in at most as many cases as there are.
 */
export const draftSpace: Aimed<DraftCase, DraftFeature> = aimed(
	(source): DraftCase => ({ first: source.draw(draftGen), second: source.draw(draftGen) }),
	{
		"an index built concurrently": draftAim("an index built concurrently"),
		"an index after its recreated view": draftAim("an index after its recreated view"),
		"a standing index the later draft keeps": draftAim("a standing index the later draft keeps")
	}
)
