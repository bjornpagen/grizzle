/** What forced-row-security.test.ts reads: its versions, its box, and each case's rows, its tamper and its checks. */

import { assert, defined } from "@bjornpagen/testing/assert"
import { boolean, type Gen } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Effect, Option, String as Str } from "effect"
import { identifierOf, identity } from "#compiler/core/identity.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import {
	contained,
	context,
	login,
	mutable,
	on,
	relation,
	role,
	schema,
	unit
} from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { Id } from "#test/support/ids.ts"
import { noPlaceholders, type Version } from "#test/support/install-migrate.ts"
import { migrated } from "#test/support/installed.ts"
import { keyedSchema, parsedKey, parsedName } from "#test/support/kernel/naming.ts"
import { noDeclarations } from "#test/support/migrate/kit.ts"
import { migrationRefusedLaws } from "#test/support/pg/migrate/support.ts"
import type { RawSession } from "#test/support/substrate/session.ts"

/** A session's subject, which a note's author is. */
const Sub = str.regex("^u_[a-z]{1,8}$")

const Session = context.claims("Session", { sub: Sub })

/** A note, by its id, with its author and the mark it names. */
const Note = relation("Note", { id: Id, author: Sub, mark: int4 }, ["id"])

/**
 * The marks a note may name, mutable inside the unit Marking its key leads, so a containment into it is held by its own
 * row triggers.
 */
const Mark = relation("Mark", { mark: int4 }, ["mark"])

/** Mark's statements: its unit and its mutability. */
const marking = [unit("Marking", { mark: int4 }, "keyed"), mutable(Mark)] as const

/**
 * A version under `name`: Note and Mark, and the login `desk` with one role, `writer`, which inserts into Mine, the
 * notes the session's subject authored, so Note has row security and the writer's policy on it; the second version adds
 * the law that every note's mark is a mark, judged in Validate over every row.
 */
const versionOf = (name: string, law: boolean): Version => {
	const base = schema(
		name,
		[Note, Mark],
		law ? [...marking, contained(on(Note, "mark"), on(Mark, "mark"))] : marking
	)
	const mine = query(base).rule((r) => {
		const { id, author, mark } = v(Note, "note")
		return r
			.match(Note, { id, author, mark })
			.match(Session, { sub: author })
			.find({ id, author, mark })
	})
	const writer = role(
		base,
		"writer",
		{ Mine: mine, Mark },
		{ writes: { Mine: "insert" }, contexts: [Session], scope: {} }
	)
	return {
		schema: base,
		logins: [
			login(base, "desk", [writer], { connections: 1000, sla: { millis: 600_000 }, workload: [] })
		]
	}
}

/** A case: whether Note is forced to row security by hand, and whether its rows break the second version's law. */
interface Box {
	readonly forced: boolean
	readonly breaks: boolean
}

/** The box: Note forced or not, and its rows breaking the law or keeping it. */
export const box: Gen<Box> = (s) => ({ forced: s.draw(boolean), breaks: s.draw(boolean) })

export type ForcedFeature =
	| "a forced table's read stopped the migration over rows that break its law"
	| "a forced table's read stopped the migration over rows that keep its law"
	| "rows that break the law refused it, naming it"
	| "rows that keep the law applied it"

/**
 * What a case plants as the cluster's owner once the first version is installed: a note of `u_a` naming mark 1; mark 1
 * where the rows keep the law; and, where the case forces it, Note's FORCE ROW LEVEL SECURITY, which applies its
 * policies to its owner, the migration identity, a member of `writer` that holds `writer`'s privileges.
 */
const plant = (name: string, k: Box, owner: RawSession) =>
	Effect.gen(function* () {
		const level = quoteIdent(identifierOf(keyedSchema(parsedKey(name), name)))
		const tableOf = (relationName: string) =>
			`${level}.${quoteIdent(identifierOf(identity.table(parsedName(relationName))))}`
		yield* owner.query(
			`INSERT INTO ${tableOf("Note")} (id, author, mark) VALUES ('00000000-0000-4000-8000-000000000001', 'u_a', 1)`,
			[]
		)
		if (!k.breaks) {
			yield* owner.query(`INSERT INTO ${tableOf("Mark")} (mark) VALUES (1)`, [])
		}
		if (k.forced) {
			yield* owner.query(`ALTER TABLE ${tableOf("Note")} FORCE ROW LEVEL SECURITY`, [])
		}
	})

/**
 * A case: installs the first version through its migration, plants its rows and its tamper (`plant`), then migrates to
 * the second, run by the real runner as the migration identity, whose sessions run with row security off. The oracle,
 * PostgreSQL's: over a forced Note the Validate file's check over every row is refused, 42501, whether its rows break
 * the law or keep it, where row security on would have read only the rows the writer's policy leaves the identity;
 * over an unforced one the check reads every row, refusing the law where the rows break it, naming it, and the
 * migration applying where they keep it.
 */
export const forcedCase = (k: Box, c: Case<ForcedFeature>) =>
	Effect.gen(function* () {
		const named: Array<string> = []
		const planted: Array<true> = []
		const outcome = yield* Effect.result(
			migrated({
				label: "forced_rls",
				schemaName: { kind: "unique" },
				first: (name) => {
					named.push(name)
					return versionOf(name, false)
				},
				later: [(name) => versionOf(name, true)],
				apply: noPlaceholders,
				declared: () => noDeclarations,
				observe: Option.some((i: number, owner: RawSession) =>
					i === 0
						? Effect.map(plant(defined(named[0], "the declared name"), k, owner), () => {
								planted.push(true)
							})
						: Effect.void
				)
			})
		)
		assert.equal(planted.length, 1, "the first version installed, and the case planted its rows")
		if (outcome._tag === "Success") {
			assert.ok(
				!k.forced && !k.breaks,
				`the migration applied though ${k.forced ? "Note is forced to row security" : "the rows break the law"}`
			)
			c.note("rows that keep the law applied it")
			return
		}
		const failure = outcome.failure
		assert.ok(
			failure._tag === "MigrateError",
			`the migration failed outside migrate: ${failure.message}`
		)
		const reason = failure.reason
		assert.ok(
			reason._tag === "StatementFailed" && Str.endsWith("-validate.sql")(reason.file),
			`the migration stops at a statement of its Validate file: ${failure.message}`
		)
		if (k.forced) {
			assert.ok(
				reason.failure._tag === "ServerError" && reason.failure.sqlstate === "42501",
				`PostgreSQL refuses the forced table's read to the identity, whose row security is off: ${failure.message}`
			)
			c.note(
				k.breaks
					? "a forced table's read stopped the migration over rows that break its law"
					: "a forced table's read stopped the migration over rows that keep its law"
			)
			return
		}
		assert.ok(k.breaks, `the migration refused rows that keep the law: ${failure.message}`)
		assert.equal(
			migrationRefusedLaws(failure).length,
			1,
			`the refusal names the law the rows break: ${failure.message}`
		)
		c.note("rows that break the law refused it, naming it")
	})
