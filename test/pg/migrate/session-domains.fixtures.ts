/** What session-domains.test.ts reads: its versions, its box, and each case's write, migration and checks. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { identifierOf, identity } from "#compiler/core/identity.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import type { Declarations } from "#compiler/deploy/diff/plan.ts"
import { workload } from "#compiler/program/workload/value.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { Logic } from "#compiler/public/compute.ts"
import { domain, int4, int8 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import {
	contained,
	login,
	mutable,
	on,
	relation,
	role,
	schema,
	select,
	unit
} from "#compiler/public/schema.ts"
import {
	generatedHistory,
	noPlaceholders,
	type Review,
	type Version,
	folderOf
} from "#test/support/install-migrate.ts"
import { migrated, noObservation } from "#test/support/installed.ts"
import { parsedName } from "#test/support/kernel/naming.ts"
import { noDeclarations } from "#test/support/migrate/kit.ts"
import { apply, noFurther, openMigrator, refusal } from "#test/support/pg/migrate/support.ts"
import { ownerSession, Substrate } from "#test/support/substrate/substrate.ts"

/**
 * How the second version changes Words, the domain the notes' count `n` is typed by: its least value raised, its
 * base widened from integer to bigint, or the field dropped with it.
 */
type Change = "tightened" | "retyped" | "dropped"

/** A case: the change, while another client's session, the owner's direct one, holds a temporary table of its own typed
 * by Words, as no grizzle session does. */
interface DomainCase {
	readonly change: Change
}

export const domainCases: Gen<DomainCase> = (s) => ({
	change: s.draw(element<Change>(["tightened", "retyped", "dropped"]))
})

export type SessionDomainFeature =
	`a migration that ${Change} a domain another client's temporary table holds, refused naming it`

/** The writer of the notes and its put of them from a relation parameter. */
const writerOf = (base: ReturnType<typeof firstBase>) => {
	const Note = base.relations.Note
	const writer = role(
		base,
		"writer",
		{ Note },
		{ writes: { Note: "write" }, contexts: [], scope: {} }
	)
	const put = ChangeSet.empty(writer).put(
		Note,
		query(writer).rule((q) => {
			const rows = q.relation("rows", { k: Note.fields.k, n: Note.fields.n })
			const { k, n } = v(Note, "note")
			return q.match(rows, { k, n }).find({ k, n })
		})
	)
	return { writer, put }
}

/** The marks, keyed by `k`, mutable inside the notes' unit: what a note of a negative key is held to. */
const Mark = relation("Mark", { k: int4 }, ["k"])

const wordsKey = Symbol("Words")
/**
 * The first version's base: the notes, keyed by `k`, mutable inside the unit of their key, `n` of Words, at least 0; the
 * marks; and Marked, each note of a negative key at a mark of its key, a containment of a selected side, which the rule
 * judge holds whole at every COMMIT (laws/model/plan.ts containmentDischarge), so the installation's log of the judge
 * types the notes' deltas by a row type whose attributes are the notes' heading, `n` among them (physical/ddl/deltas.ts,
 * ir/physical.ts sessionTypeRef), and a write of the notes logs its rows through it.
 */
const firstBase = (name: string) => {
	const Words = domain(wordsKey, "Words", int4, (x) => Logic.ge(x, 0))
	const Note = relation("Note", { k: int4, n: Words }, ["k"])
	return schema(
		name,
		[Note, Mark],
		[
			unit("Notes", { k: int4 }, "keyed"),
			mutable(Note),
			mutable(Mark),
			contained(
				on(
					select(Note, (x) => Logic.lt(x.k, 0)),
					"k"
				),
				on(Mark, "k")
			)
		]
	)
}

/** The first version: the login `desk` of the writer, serving its put. */
const firstOf = (name: string) => {
	const base = firstBase(name)
	const { writer, put } = writerOf(base)
	const desk = login(base, "desk", [writer], {
		connections: 1000,
		sla: { millis: 600_000 },
		workload: [workload(writer, { put })]
	})
	const version: Version = { schema: base, logins: [desk] }
	return { version, desk, put }
}

const wordsKey2 = Symbol("Words")
const wordsKey3 = Symbol("Words")
/**
 * The second version, Words changed as `change` says, the marks kept and Marked gone with the judge's objects, the login
 * of a writer of the notes with no workload.
 */
const secondOf =
	(change: Change) =>
	(name: string): Version => {
		switch (change) {
			case "tightened": {
				const Words = domain(wordsKey2, "Words", int4, (x) => Logic.ge(x, 1))
				const Note = relation("Note", { k: int4, n: Words }, ["k"])
				const base = schema(
					name,
					[Note, Mark],
					[unit("Notes", { k: int4 }, "keyed"), mutable(Note), mutable(Mark)]
				)
				return {
					schema: base,
					logins: [
						login(
							base,
							"desk",
							[
								role(
									base,
									"writer",
									{ Note },
									{ writes: { Note: "write" }, contexts: [], scope: {} }
								)
							],
							{ connections: 1000, sla: { millis: 600_000 }, workload: [] }
						)
					]
				}
			}
			case "retyped": {
				const Words = domain(wordsKey3, "Words", int8, (x) => Logic.ge(x, 0n))
				const Note = relation("Note", { k: int4, n: Words }, ["k"])
				const base = schema(
					name,
					[Note, Mark],
					[unit("Notes", { k: int4 }, "keyed"), mutable(Note), mutable(Mark)]
				)
				return {
					schema: base,
					logins: [
						login(
							base,
							"desk",
							[
								role(
									base,
									"writer",
									{ Note },
									{ writes: { Note: "write" }, contexts: [], scope: {} }
								)
							],
							{ connections: 1000, sla: { millis: 600_000 }, workload: [] }
						)
					]
				}
			}
			case "dropped": {
				const Note = relation("Note", { k: int4 }, ["k"])
				const base = schema(
					name,
					[Note, Mark],
					[unit("Notes", { k: int4 }, "keyed"), mutable(Note), mutable(Mark)]
				)
				return {
					schema: base,
					logins: [
						login(
							base,
							"desk",
							[
								role(
									base,
									"writer",
									{ Note },
									{ writes: { Note: "write" }, contexts: [], scope: {} }
								)
							],
							{ connections: 1000, sla: { millis: 600_000 }, workload: [] }
						)
					]
				}
			}
		}
	}

/** What the second version declares: the dropped field `n`, where it drops it. */
const declaredOf =
	(change: Change) =>
	(version: number): Declarations =>
		version === 1 && change === "dropped"
			? {
					writes: [],
					renames: [],
					drops: [{ kind: "field", relation: parsedName("Note"), field: parsedName("n") }]
				}
			: noDeclarations

/** The reviewer's value of the one placeholder a version drafts: the retyped count's conversion, from its own value. */
const reviewOf = (change: Change): Review =>
	change === "retyped"
		? {
				kind: "values",
				value: () => `${quoteIdent(identifierOf(identity.column(parsedName("n"))))}::bigint`
			}
		: noPlaceholders

/**
 * A case: installs the first version through its migration; another client's session, the owner's direct one, stands a
 * temporary table of its own typed by Words; then migrates to the second version by the real runner, which changes
 * Words as the case says. The oracle: the migration is refused at its drop of Words, 2BP01, the client's temporary
 * object depending on it, and the refusal names that object as its cause, never drift (adapter/migrate/errors.ts
 * StatementFailed diagnosis `sessionHeld`). No grizzle session holds an object of its own: the rule judge's deltas live in the
 * installation's log, whose row types hold each field by its session type, never a domain (ir/physical.ts
 * sessionTypeRef), and which the migration replaces with the judge's other objects.
 */
export const sessionDomainCase = ({ change }: DomainCase, c: Case<SessionDomainFeature>) =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const built: Array<ReturnType<typeof firstOf>> = []
		const first = (name: string): Version => {
			const drawn = firstOf(name)
			built.push(drawn)
			return drawn.version
		}
		const m = yield* migrated({
			label: "session_domains",
			schemaName: { kind: "unique" },
			first,
			later: [],
			apply: noPlaceholders,
			declared: () => noDeclarations,
			observe: noObservation
		})
		const at = built[0]
		assert.ok(at !== undefined, "the first version was built")
		const versions = [at.version, secondOf(change)(m.declared)] as const
		const steps = yield* Effect.orDie(
			generatedHistory(
				Arr.map(versions, (version, i) => () => ({
					schema: version.schema,
					logins: version.logins,
					declarations: declaredOf(change)(i)
				})),
				m.declared,
				reviewOf(change)
			)
		)
		const migrator = yield* openMigrator(substrate, m.ambientOwner.credentials)
		const [, second] = steps
		assert.ok(second !== undefined, "the second version was drafted")
		const migration = apply(
			migrator,
			{ snapshot: second.snapshot, folders: Arr.map(steps, folderOf) },
			noFurther
		)
		const table = m.installation.names.relation("Note")
		const owner = yield* substrate.session({ ...ownerSession(), label: "a client of its own" })
		yield* owner.query(
			`CREATE TEMPORARY TABLE pg_temp.held AS SELECT ${quoteIdent(m.installation.names.column("Note", "n"))} FROM ${quoteIdent(table.schema)}.${quoteIdent(table.name)} WITH NO DATA`,
			[]
		)
		const refused = yield* refusal(migration)
		assert.ok(
			refused.reason._tag === "StatementFailed" && refused.reason.diagnosis === "sessionHeld",
			`the migration is refused at a statement for another session's temporary object, as no drift: ${refused.message}`
		)
		c.note(
			`a migration that ${change} a domain another client's temporary table holds, refused naming it`
		)
	})
