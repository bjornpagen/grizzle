/** What the property of upkeep-keyed.test.ts reads: its schema and template, its space, and each case's run. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import { compileInstallation } from "#compiler/program/install.ts"
import { int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { derived, relation, schema, unit } from "#compiler/public/schema.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { type Installed, migratedTemplate, noPlaceholders } from "#test/support/install-migrate.ts"
import {
	committedJudged,
	type JudgePlan,
	judgeRun,
	type JudgeStatement,
	judgeStatementsOf,
	raisedRule,
	scannedWork
} from "#test/support/judge.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { noDeclarations } from "#test/support/migrate/kit.ts"
import type { RawSession } from "#test/support/substrate/session.ts"

/** A package's documents, each by its path, an item's root kind 1, a fragment's 2, a template's 3. */
const Document = relation("Document", { package: int4, path: int4, rootKind: int4 }, [
	"package",
	"path"
])
/** Each document an include of an item places in its assembly, the assembly named by the item's path. */
const Instance = relation("Instance", { package: int4, assembly: int4, document: int4 }, [
	"package",
	"assembly",
	"document"
])
/** The template document an item's response processing locates. */
const LocatedTemplate = relation("LocatedTemplate", { package: int4, path: int4, template: int4 }, [
	"package",
	"path"
])
/** Each reference a document holds to a catalog, by its place. */
const Idref = relation("Idref", { package: int4, path: int4, start: int4 }, [
	"package",
	"path",
	"start"
])
/** Each reference a control can reach, by its place. */
const Placed = relation("Placed", { package: int4, path: int4, start: int4 }, [
	"package",
	"path",
	"start"
])

/** The five relations, closed, each in its package's unit, as pantry's are: a publish inserts one package's rows. */
const Base = schema(
	"UpkeepKeyed",
	[Document, Instance, LocatedTemplate, Idref, Placed],
	[unit("Package", { package: int4 })]
)

/**
 * Every document of each item's assembly, by the item (`item`) and the document (`path`): the item's own, each document
 * an include places in it, and the template it locates, ledger's itemDocuments (qti-pie packages/ledger/src/servable.ts),
 * which every rule of Servable's reads first.
 */
const itemDocuments = query(Base)
	.rule((r) => {
		const { package: pkg, path } = v(Document, "item")
		return r
			.match(Document, { package: pkg, path, rootKind: 1 })
			.find({ item: path, package: pkg, path })
	})
	.rule((r) => {
		const { package: pkg, path: item } = v(Document, "item")
		const { document } = v(Instance, "placed")
		return r
			.match(Document, { package: pkg, path: item, rootKind: 1 })
			.match(Instance, { assembly: item, document, package: pkg })
			.find({ item, package: pkg, path: document })
	})
	.rule((r) => {
		const { package: pkg, path: item } = v(Document, "item")
		const { template } = v(LocatedTemplate, "located")
		return r
			.match(Document, { package: pkg, path: item, rootKind: 1 })
			.match(LocatedTemplate, { package: pkg, path: item, template })
			.find({ item, package: pkg, path: template })
	})

/** Each reference of an item's documents no control reaches: ledger's UnplacedCatalogReference. */
const Unplaced = derived(
	"Unplaced",
	query(Base).rule((r) => {
		const { item, package: pkg, path } = v(itemDocuments, "document")
		const { start } = v(Idref, "ref")
		return r
			.match(itemDocuments, { item, package: pkg, path })
			.match(Idref, { package: pkg, path, start })
			.where(r.not(Placed, { package: pkg, path, start }))
			.find({ item, package: pkg, path, start })
	})
)

/** Unplaced's level over the base. */
const Placement = schema.extend([Base], "UpkeepKeyed_1", [Unplaced], [])

/** Each item none of whose references is unplaced: ledger's Servable, over Unplaced's negation. */
const Servable = derived(
	"Servable",
	query(Placement).rule((r) => {
		const { package: pkg, path: item } = v(Document, "item")
		return r
			.match(Document, { package: pkg, path: item, rootKind: 1 })
			.where(r.not(Unplaced, { package: pkg, item }))
			.find({ package: pkg, item })
	})
)

const UpkeepKeyed = schema.extend([Placement], "UpkeepKeyed_2", [Servable], [])

/** UpkeepKeyed installed through its first migration, with no login. */
export const upkeepKeyedTemplate = migratedTemplate({
	declaredIn: import.meta,
	name: "upkeep keyed",
	content: { schema: "UpkeepKeyed", logins: [] },
	versions: [{ schema: UpkeepKeyed, declarations: noDeclarations }],
	options: {
		label: "upkeep_keyed",
		extensions: [],
		compile: compileInstallation,
		ambient: ordinarySession,
		review: noPlaceholders
	}
})

/**
 * A case: the items of the package published, `items`, each with one fragment it includes and one template it locates,
 * and the references each of the three documents holds, `refs`, the odd ones placed; and the packages of the same shape
 * beside it before the first measure, `few`, and before the second, `many`.
 */
export interface KeyedCase {
	readonly items: 1 | 3
	readonly refs: 1 | 4
	readonly few: 16 | 64
	readonly many: 256 | 1024
}

export const keyedGen: Gen<KeyedCase> = (s) => ({
	items: s.draw(element([1, 3] as const)),
	refs: s.draw(element([1, 4] as const)),
	few: s.draw(element([16, 64] as const)),
	many: s.draw(element([256, 1024] as const))
})

export type KeyedFeature = "Unplaced's upkeep ran" | "Servable's upkeep ran"

/**
 * The statements that publish packages `from` to `to`, each of `items` items numbered from 1, item i's document at path
 * 10·i, its fragment at 10·i + 1 and its template at 10·i + 2, each document holding `refs` references at 1 up, the
 * odd ones placed.
 */
const packagesSql = (
	installed: Installed,
	from: number,
	to: number,
	items: number,
	refs: number
) => {
	const names = namesOf(installed)
	const each = `FROM generate_series(${from}, ${to}) AS p(p), generate_series(1, ${items}) AS i(i)`
	const docs = `${each}, generate_series(0, 2) AS d(d)`
	return [
		`INSERT INTO ${names.table(Document)} (package, path, root_kind) SELECT p, 10 * i + d, d + 1 ${docs}`,
		`INSERT INTO ${names.table(Instance)} (package, assembly, document) SELECT p, 10 * i, 10 * i + 1 ${each}`,
		`INSERT INTO ${names.table(LocatedTemplate)} (package, path, template) SELECT p, 10 * i, 10 * i + 2 ${each}`,
		`INSERT INTO ${names.table(Idref)} (package, path, start) SELECT p, 10 * i + d, s ${docs}, generate_series(1, ${refs}) AS s(s)`,
		`INSERT INTO ${names.table(Placed)} (package, path, start) SELECT p, 10 * i + d, s ${docs}, generate_series(1, ${refs}, 2) AS s(s)`
	]
}

/**
 * The judge's work at COMMIT of the publish of one package, numbered past every package stored, measured on `session` in
 * a transaction rolled back, before the judge reads its deltas (test/support/judge.ts judgeRun): each statement the
 * judge runs over them, each stored relation's upkeep's DELETE and INSERT and each rule's probe, with its work.
 */
const publishWork = (installed: Installed, session: RawSession, d: KeyedCase, at: number) =>
	Effect.gen(function* () {
		yield* session.begin
		const work = yield* Effect.onError(
			Effect.gen(function* () {
				for (const sql of packagesSql(installed, at, at, d.items, d.refs)) {
					yield* session.query(sql, [])
				}
				return yield* judgeRun(
					(sql, params) => session.values(sql, params),
					installed.installation,
					judgeStatementsOf(installed.installation)
				)
			}),
			() => Effect.ignore(session.rollback)
		)
		yield* session.rollback
		return work
	})

/** A statement of the judge, named for a report: an upkeep's write by its relation, a rule's test by its rule. */
const named = (statement: JudgeStatement): string => {
	switch (statement.kind) {
		case "upkeep":
			return `the ${statement.statement.kind} of ${statement.relation}'s upkeep`
		case "rule":
			return `a test of rule ${Formatter.format(raisedRule(statement.statement))}`
	}
}

/** Each statement measured, named (`named`), with its work (test/support/judge.ts scannedWork). */
const measured = (plans: ReadonlyArray<JudgePlan<JudgeStatement>>) =>
	Arr.map(plans, (p) => ({ statement: named(p.statement), rows: scannedWork(p.plan) }))

/**
 * One case on a fresh clone, in one session: `few` packages published, committed, and the judge's work at the next
 * package's publish measured (`publishWork`); then packages up to `many` published beside them, committed, and the same
 * publish measured again. Each statement reads the same rows both times: every upkeep reads the rows the publish wrote
 * and the rows of its own package its keys reach, never another package's.
 */
export const runKeyed = (
	installed: Installed,
	session: RawSession,
	d: KeyedCase,
	c: Case<KeyedFeature>
) =>
	Effect.gen(function* () {
		yield* committedJudged(session, packagesSql(installed, 1, d.few, d.items, d.refs))
		const few = yield* publishWork(installed, session, d, d.many + 1)
		yield* committedJudged(session, packagesSql(installed, d.few + 1, d.many, d.items, d.refs))
		const many = yield* publishWork(installed, session, d, d.many + 1)
		assert.deepEqual(
			measured(many),
			measured(few),
			`${Formatter.format(d)}: each statement the judge runs at a package's publish reads the same rows beside ${d.few} packages and beside ${d.many}`
		)
		for (const [relation, feature] of [
			["Unplaced", "Unplaced's upkeep ran"],
			["Servable", "Servable's upkeep ran"]
		] as const) {
			if (
				Arr.some(few, (p) => p.statement.kind === "upkeep" && p.statement.relation === relation)
			) {
				c.note(feature)
			}
		}
	})
