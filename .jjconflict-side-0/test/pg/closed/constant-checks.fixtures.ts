/** What the property of constant-checks.test.ts reads: its roster, its closed relations and law, its histories and its case. */

import { assert } from "@bjornpagen/testing/assert"
import { boolean, type Gen, int } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Result } from "effect"
import { MigrateError } from "#adapter/migrate/errors.ts"
import { sqlstates } from "#compiler/core/sqlstate.ts"
import { Logic } from "#compiler/public/compute.ts"
import { closedId, natural } from "#compiler/public/fields.ts"
import { closed, contained, on, schema, select } from "#compiler/public/schema.ts"
import { migrated } from "#test/support/installed.ts"
import { statementLawId } from "#test/support/kernel/naming.ts"
import { noDeclarations } from "#test/support/migrate/kit.ts"
import { fieldText } from "#test/support/server-fields.ts"
import { upTo } from "#test/support/up-to.ts"

/** The roster every closed relation is keyed by. */
const keys = ["a", "b", "c"] as const

type KeyHandle = (typeof keys)[number]

const Key = closed.ordered("Key", keys)

/** A row of Cap or Draw: a key and its number. */
interface Row {
	readonly key: KeyHandle
	readonly n: number
}

/** One version's closed rows: Cap's, the most items each key it holds draws, and Draw's, the items each key draws. */
interface Rows {
	readonly caps: ReadonlyArray<Row>
	readonly draws: ReadonlyArray<Row>
}

/** A history: each version's rows, the first's first, every one but the last within the law. */
interface History {
	readonly versions: Arr.NonEmptyReadonlyArray<Rows>
}

/** The cap Cap holds for `key`, if it holds one. */
const capOf = (rows: Rows, key: KeyHandle): Option.Option<number> =>
	Option.map(
		Arr.findFirst(rows.caps, (c) => c.key === key),
		(c) => c.n
	)

/** The draws that break the law: each of a key Cap holds, past its cap. */
const pastCap = (rows: Rows): ReadonlyArray<Row> =>
	Arr.filter(rows.draws, (d) =>
		Option.match(capOf(rows, d.key), { onNone: () => false, onSome: (cap) => d.n > cap })
	)

/** Some of the keys, each with a number from 0 to 3. */
const rowsGen: Gen<ReadonlyArray<Row>> = (source) =>
	Arr.flatMap(keys, (key) => (source.draw(boolean) ? [{ key, n: source.draw(int(0, 3)) }] : []))

/** `rows` within the law: each draw of a key Cap holds cut to its cap. */
const withinCaps = (rows: Rows): Rows => ({
	...rows,
	draws: Arr.map(rows.draws, (d) =>
		Option.match(capOf(rows, d.key), {
			onNone: () => d,
			onSome: (cap) => ({ ...d, n: Math.min(d.n, cap) })
		})
	)
})

/** One to three versions, each any rows, every one but the last cut within the law. */
export const historyGen: Gen<History> = (source) => {
	const count = source.draw(int(1, 3))
	const drawn = upTo(count, (): Rows => ({
		caps: source.draw(rowsGen),
		draws: source.draw(rowsGen)
	}))
	const versions = Arr.map(drawn, (rows, at) => (at === count - 1 ? rows : withinCaps(rows)))
	return { versions: Arr.isReadonlyArrayNonEmpty(versions) ? versions : [{ caps: [], draws: [] }] }
}

/**
 * The schema of a version under the declared name `name`: Key, and Cap, Draw and Refused, closed relations keyed by it,
 * Refused of no row; and the law that no draw of a key Cap holds passes its cap, a containment of the draws past it,
 * read through Cap's `at` under its `has`, in Refused, so it reads closed relations alone and the migration that states
 * their rows discharges it once (deploy/snapshot/violation.ts MigrationCheck), its query calling Cap's constants.
 */
const versionOf = (name: string, rows: Rows) => {
	const Cap = closed.relation(
		"Cap",
		{ key: closedId(Key), cap: natural },
		["key"],
		Arr.map(rows.caps, (r) => ({ key: r.key, cap: BigInt(r.n) }))
	)
	const Draw = closed.relation(
		"Draw",
		{ key: closedId(Key), items: natural },
		["key"],
		Arr.map(rows.draws, (r) => ({ key: r.key, items: BigInt(r.n) }))
	)
	const Refused = closed.relation("Refused", { key: closedId(Key) }, ["key"], [])
	const past = select(Draw, (d) =>
		Logic.whenHolds(Cap.has(d.key), () => Logic.gt(d.items, Cap.at("cap", d.key)), false)
	)
	const law = contained(on(past, "key"), on(Refused, "key"))
	return { schema: schema(name, [Key, Cap, Draw, Refused], [law]), law }
}

export type Feature =
	| "installed fresh"
	| "refused fresh"
	| "migrated with Cap's rows changed"
	| "refused once Cap's rows changed"
	| "a draw of a key Cap lacks"
	| "a draw at its cap"

/** The server's report of a refused migration. */
const serverOf = (e: unknown) => {
	if (!(e instanceof MigrateError)) {
		return assert.fail(`the history fails only by a migration's refusal: ${String(e)}`)
	}
	const server = e.server
	if (server.by !== "server") {
		return assert.fail(`the server reports the refusal: ${e.message}`)
	}
	return server.error
}

/** Two rows alike: one key, one number. */
const sameRow = (a: Row, b: Row): boolean => a.key === b.key && a.n === b.n

/** Whether the version at `at` changes Cap's rows from the version before it, so Cap's constants are new ones. */
const capsChange = (h: History, at: number): boolean => {
	const before = h.versions[at - 1]
	const now = h.versions[at]
	return (
		before !== undefined &&
		now !== undefined &&
		!Arr.makeEquivalence(sameRow)(before.caps, now.caps)
	)
}

/**
 * A history migrated version by version through grizzle's generated folders from a fresh database, each applied by the
 * real runner: every version within the law applies, the first a fresh installation, and the last, where its rows
 * break the law, is refused with 23000 naming the law, every version before it applied.
 */
export const constantChecksCase = (h: History, c: Case<Feature>) =>
	Effect.gen(function* () {
		const [first, ...later] = h.versions
		const applied: Array<number> = []
		let declared = ""
		const attempt = yield* Effect.result(
			migrated({
				label: "constant_checks",
				schemaName: { kind: "unique" },
				first: (name) => {
					declared = name
					return { schema: versionOf(name, first).schema, logins: [] }
				},
				later: Arr.map(later, (rows) => (name: string) => ({
					schema: versionOf(name, rows).schema,
					logins: []
				})),
				apply: { kind: "noPlaceholders" },
				declared: () => noDeclarations,
				observe: Option.some((v: number) =>
					Effect.sync(() => {
						applied.push(v)
					})
				)
			})
		)
		for (const rows of h.versions) {
			for (const d of rows.draws) {
				Option.match(capOf(rows, d.key), {
					onNone: () => c.note("a draw of a key Cap lacks"),
					onSome: (cap) => {
						if (d.n === cap) {
							c.note("a draw at its cap")
						}
					}
				})
			}
		}
		const last = Arr.lastNonEmpty(h.versions)
		const refusedAt = pastCap(last).length > 0 ? h.versions.length - 1 : undefined
		const appliedCount = refusedAt ?? h.versions.length
		if (appliedCount > 0) {
			c.note("installed fresh")
		}
		for (let at = 1; at < appliedCount; at += 1) {
			if (capsChange(h, at)) {
				c.note("migrated with Cap's rows changed")
			}
		}
		assert.deepEqual(
			applied,
			upTo(appliedCount, (at) => at),
			"every version within the law applies, in order"
		)
		if (refusedAt === undefined) {
			assert.ok(Result.isSuccess(attempt), "a history within the law migrates")
			return
		}
		if (refusedAt === 0) {
			c.note("refused fresh")
		} else if (capsChange(h, refusedAt)) {
			c.note("refused once Cap's rows changed")
		}
		const failure = Result.match(attempt, {
			onSuccess: () => assert.fail("a version whose rows break the law is refused"),
			onFailure: serverOf
		})
		const refused = versionOf(declared, last)
		assert.deepEqual(
			{ sqlstate: failure.sqlstate, constraint: fieldText(failure.constraint) },
			{
				sqlstate: sqlstates.integrityConstraintViolation,
				constraint: statementLawId(refused.schema, refused.law)
			},
			"the migration's violation query names the law"
		)
	})
