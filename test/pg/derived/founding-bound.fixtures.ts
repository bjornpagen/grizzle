/** What founding-bound.test.ts reads: its schema and template, its space, and each case's run. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import { compileInstallation } from "#compiler/program/install.ts"
import { closedId, int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { closed, derived, relation, schema, sealed, unit } from "#compiler/public/schema.ts"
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

const i = int4

/** The kinds of a package's nodes, as pantry's NodeKind rosters a document's elements. */
const Kind = closed.unordered("FoundingKind", ["text", "paragraph", "declaration"])

/**
 * The kinds the machine reads a declaration of, a closed relation keyed by its kind, as ledger's DeclarationNodeKind
 * lists the declaration elements of pantry's node kinds.
 */
const DeclarationKind = closed.relation(
	"FoundingDeclarationKind",
	{ kind: closedId(Kind) },
	["kind"],
	[{ kind: "declaration" }]
)

/**
 * A package's document tree as pantry's node relation holds it: each node by its document and place, its kind and its
 * parent's place, in the unit of its package, sealed as a publication seals a package (every row of it written by the
 * one write that founds it).
 */
const Node = relation("Node", { package: i, path: i, start: i, kind: closedId(Kind), parent: i }, [
	"package",
	"path",
	"start"
])

const Content = schema(
	"FoundingBound",
	[Kind, DeclarationKind, Node],
	[sealed(unit("Package", { package: i }))]
)

/**
 * Each node of a declaration kind, ledger's DeclarationElement: Node joined to the closed DeclarationKind at the node's
 * kind, stored, its upkeep run by every founding write of a package. Its occurrence of Node is narrowed by the closed
 * join as by a WHERE (analysis/theory/unit.ts knownConditions), so the upkeep's region is the founded package's
 * declarations alone, never every node the founding write wrote.
 */
const DeclarationElement = derived(
	"DeclarationElement",
	query(Content).rule((r) => {
		const { package: pkg, path, start, kind, parent } = v(Node, "node")
		return r
			.match(Node, { package: pkg, path, start, kind, parent })
			.match(DeclarationKind, { kind })
			.find({ package: pkg, path, start, parent })
	})
)

const FoundingBound = schema.extend([Content], "FoundingBound_1", [DeclarationElement], [])

/** FoundingBound installed through its first migration, with no login. */
export const foundingBoundTemplate = migratedTemplate({
	declaredIn: import.meta,
	name: "founding bound",
	content: { schema: "FoundingBound", logins: [] },
	versions: [{ schema: FoundingBound, declarations: noDeclarations }],
	options: {
		label: "founding_bound",
		extensions: [],
		compile: compileInstallation,
		ambient: ordinarySession,
		review: noPlaceholders
	}
})

/**
 * A case: each package's declarations, `declarations`, and its other nodes, `others`, paragraphs and texts beside them,
 * the shape of a publish whose node rows are mostly no declaration; and the packages stored before each measure of the
 * founding of one more, `bases`, ascending.
 */
export interface FoundingCase {
	readonly declarations: 1 | 3
	readonly others: 16 | 64
	readonly bases: readonly [1, 8, 32]
}

export const foundingGen: Gen<FoundingCase> = (s) => ({
	declarations: s.draw(element([1, 3] as const)),
	others: s.draw(element([16, 64] as const)),
	bases: [1, 8, 32] as const
})

export type FoundingFeature = "the declarations' upkeep ran" | "beside more nodes than declarations"

/**
 * The statement that writes packages `from` to `to`, each one document of `declarations` declarations under a root
 * paragraph at 0, at 1 and up, then `others` nodes alternating paragraph and text, after them: every package the shape of
 * the one the case founds.
 */
const packagesSql = (installed: Installed, d: FoundingCase, from: number, to: number) => {
	const names = namesOf(installed)
	const paragraph = names.code(Kind, "paragraph")
	const declaration = names.code(Kind, "declaration")
	const text = names.code(Kind, "text")
	const nodes = d.declarations + d.others
	return `INSERT INTO ${names.table(Node)} (package, path, start, kind, parent) SELECT p, 1, k, CASE WHEN k = 0 THEN ${paragraph} WHEN k <= ${d.declarations} THEN ${declaration} WHEN k % 2 = 0 THEN ${paragraph} ELSE ${text} END, CASE WHEN k = 0 THEN -1 ELSE 0 END FROM generate_series(${from}, ${to}) AS g(p), generate_series(0, ${nodes}) AS h(k)`
}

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
 * The judge's work at the COMMIT of the founding of package `founded`, measured on `session` in a transaction rolled
 * back, before the judge reads its deltas (test/support/judge.ts judgeRun): each statement it runs over them, each with
 * its work.
 */
const foundingWork = (
	installed: Installed,
	session: RawSession,
	d: FoundingCase,
	founded: number
) =>
	Effect.gen(function* () {
		yield* session.begin
		const plans = yield* Effect.onError(
			Effect.gen(function* () {
				yield* session.query(packagesSql(installed, d, founded, founded), [])
				return yield* judgeRun(
					(sql, params) => session.values(sql, params),
					installed.installation,
					judgeStatementsOf(installed.installation)
				)
			}),
			() => Effect.ignore(session.rollback)
		)
		yield* session.rollback
		return plans
	})

/**
 * One case on a fresh clone, in one session: the packages of each base stored and committed, the judge run at their
 * COMMIT, and at each base the judge's work at the founding of one more package measured (`foundingWork`). Each
 * statement does the same work at every base, its reads the founded package's alone, keyed by its key; and each
 * statement of DeclarationElement's upkeep reads at most four rows for each of the founded package's declarations,
 * however many other nodes the founding writes, its region the declarations alone: read from every node the founding
 * wrote, as the ledger's was, its region and every probe of it would grow with the package's other nodes.
 */
export const runFounding = (
	installed: Installed,
	session: RawSession,
	d: FoundingCase,
	c: Case<FoundingFeature>
) =>
	Effect.gen(function* () {
		const founded = 1_000_000
		const [first, ...rest] = d.bases
		yield* committedJudged(session, [packagesSql(installed, d, 1, first)])
		const atFirst = yield* foundingWork(installed, session, d, founded)
		const work = measured(atFirst)
		const bound = 4 * d.declarations
		const upkeep = Arr.filter(
			atFirst,
			(p) => p.statement.kind === "upkeep" && p.statement.relation === DeclarationElement.name
		)
		assert.ok(
			Arr.isReadonlyArrayNonEmpty(upkeep),
			`${Formatter.format(d)}: DeclarationElement's upkeep ran`
		)
		for (const p of upkeep) {
			const rows = scannedWork(p.plan)
			assert.ok(
				rows <= bound,
				`${Formatter.format(d)}: ${named(p.statement)} reads ${String(rows)} rows founding a package of ${String(d.declarations)} declarations beside ${String(d.others)} other nodes, past its bound ${String(bound)}, four for each declaration`
			)
		}
		let stored: number = first
		for (const base of rest) {
			yield* committedJudged(session, [packagesSql(installed, d, stored + 1, base)])
			stored = base
			const atBase = yield* foundingWork(installed, session, d, founded)
			assert.deepEqual(
				measured(atBase),
				work,
				`${Formatter.format(d)}: each statement the judge runs at a package's founding does the same work beside ${String(base)} packages as beside ${String(first)}`
			)
		}
		c.note("the declarations' upkeep ran")
		if (d.others > d.declarations) {
			c.note("beside more nodes than declarations")
		}
	})
