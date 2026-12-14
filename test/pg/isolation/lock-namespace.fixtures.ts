/** What the property of lock-namespace.test.ts reads: its cases, two installations in one database, and a run. */

import { assert, defined } from "@bjornpagen/testing/assert"
import { boolean, type Gen, int } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect, Fiber, Formatter } from "effect"
import { lockFacts } from "#compiler/analysis/isolation/borrows.ts"
import {
	identifierOf,
	identity,
	type InstallationKey,
	internalsSchema
} from "#compiler/core/identity.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { int4 } from "#compiler/public/fields.ts"
import { login, relation, role, schema, unit, wholeEntriesOf } from "#compiler/public/schema.ts"
import { cast, lit, types } from "#compiler/sql/build.ts"
import { printExpr } from "#compiler/sql/print.ts"
import { lockId } from "#compiler/write/borrow/lock.ts"
import { ambientOwner, ordinarySession } from "#test/support/ambient.ts"
import {
	type GeneratedDraft,
	generatedDraft,
	installedSchemas,
	migrateFolders,
	noPlaceholders
} from "#test/support/install-migrate.ts"
import { parsedKey } from "#test/support/kernel/naming.ts"
import { fromEmpty, noDeclarations } from "#test/support/migrate/kit.ts"
import { textOfValue } from "#test/support/schedules/actors.ts"
import type { RawSession } from "#test/support/substrate/session.ts"
import { ownerSession, Substrate } from "#test/support/substrate/substrate.ts"

/** A relation under the bulk unit Key, so every installation of the schema numbers Key's lock class alike. */
const Mark = relation("Mark", { key: int4 }, ["key"])

/** The schema under `name`: Mark, under the bulk unit Key, which one role of one login reads. */
const versionAt = (name: string) => {
	const base = schema(name, [Mark], [unit("Key", { key: int4 }, "bulk")])
	return {
		schema: base,
		logins: [
			login(
				base,
				"server",
				[role(base, "reader", wholeEntriesOf(base), { writes: {}, contexts: [], scope: {} })],
				{ connections: 1000, sla: { millis: 600_000 }, workload: [] }
			)
		],
		declarations: noDeclarations
	}
}

/**
 * A case: the budget both installations' calls are made with, max_locks_per_transaction less the reserve each call
 * hands its escalating borrow function; the first installation's bulk call, its keys of Key past that budget, so it
 * holds Key's own lock exclusive alone; and the second installation's call, sent while the first holds its locks: its
 * keys of Key, at the first call's key values, within its budget or past it, each shared or exclusive.
 */
interface NamespaceCase {
	readonly budget: number
	readonly bulk: number
	readonly beside: number
	readonly exclusive: boolean
}

export const namespaceCases: Gen<NamespaceCase> = (s) => {
	const budget = s.draw(int(2, 16))
	return {
		budget,
		bulk: s.draw(int(budget, 4 * budget)),
		beside: s.draw(int(1, 4 * budget)),
		exclusive: s.draw(boolean)
	}
}

/** What a case reached. */
export type NamespaceFeature =
	| "two installations numbering Key's lock class alike"
	| "the second installation's call within its budget, Key shared before its keys"
	| "the second installation's call past its budget, Key exclusive alone"
	| "the second installation's keys taken exclusive"
	| "the two installations' keys at equal values"

/** One installation of the case: its internals schema, `__grizzle_<root>`, its draft and Key's key prefix under its lock
 * order. */
interface Root {
	readonly key: InstallationKey
	readonly root: string
	readonly version: GeneratedDraft
	readonly prefix: bigint
}

/** Key's lock kind. */
const keyKind = { kind: "unit", unit: "Key" } as const

/** An installation of `versionAt` under a root of its own, migrated into the case's database. */
const installedRoot = Effect.gen(function* () {
	const substrate = yield* Substrate
	const root = yield* substrate.schema({ create: false, label: "locknamespace" })
	const version = yield* generatedDraft(
		versionAt(root),
		{ key: parsedKey(root), previous: fromEmpty, step: 0 },
		noPlaceholders
	)
	const owner = yield* ambientOwner(ordinarySession, installedSchemas(version.plan.installation))
	yield* Effect.orDie(migrateFolders(owner, substrate.database, version.snapshot, [version.folder]))
	yield* substrate.superuser(
		`GRANT EXECUTE ON FUNCTION ${quoteIdent(internalsSchema(parsedKey(root)))}."borrow_escalating"(pg_catalog.int8[], pg_catalog.bool[], pg_catalog.int8, pg_catalog.int8[]) TO ${quoteIdent(substrate.owner.role)}`
	)
	const facts = defined(
		lockFacts(version.plan.installation.borrows.order, keyKind),
		"Key's facts under the installation's lock order"
	)
	return {
		key: parsedKey(root),
		root: internalsSchema(parsedKey(root)),
		version,
		prefix: facts.prefix
	} satisfies Root
})

/** The lock id of Key's key `key` in `r`, as its borrow statements spell it (write/borrow/lock.ts lockId). */
const keyIdSql = (r: Root, key: number): string =>
	`SELECT (${printExpr(lockId(lit.int(r.prefix, types.bigint), r.key, "Key", [{ image: cast(lit.int(key, types.integer), types.text) }]))})::pg_catalog.text`

/** The lock ids of Key's keys 0 to `n` - 1 in `r`, read from PostgreSQL. */
const keyIds = (session: RawSession, r: Root, n: number) =>
	Effect.forEach(
		Array.from({ length: n }, (_, key) => key),
		(key) =>
			Effect.map(session.values(keyIdSql(r, key), []), ([row]) =>
				BigInt(String(textOfValue(defined(defined(row, "a row")[0], "a value"))))
			)
	)

/** Key's own id in `r`: its key prefix's class field alone (write/borrow/lock.ts kindOfId). */
const ownId = (r: Root): bigint => BigInt.asIntN(64, r.prefix & -(2n ** 48n))

/** A call of `r`'s escalating borrow function over `ids`, ordered by id as a borrow statement hands them, under `reserve`. */
const borrowSql = (
	r: Root,
	ids: ReadonlyArray<bigint>,
	exclusive: boolean,
	reserve: number
): string => {
	const sorted = Arr.sort(ids, (a: bigint, b: bigint) => (a < b ? -1 : a > b ? 1 : 0))
	return `SELECT ${quoteIdent(r.root)}."borrow_escalating"(ARRAY[${Arr.join(
		Arr.map(sorted, String),
		", "
	)}]::pg_catalog.int8[], ARRAY[${Arr.join(
		Arr.map(sorted, () => String(exclusive)),
		", "
	)}]::pg_catalog.bool[], ${reserve}::pg_catalog.int8, ARRAY[${ownId(r)}]::pg_catalog.int8[])::pg_catalog.text`
}

/** The backends `pid` waits on. */
const blockersSql = "SELECT pg_catalog.pg_blocking_pids($1::pg_catalog.int4)::pg_catalog.text"

/**
 * Runs `c`: installs two roots of the schema in the case's database, each numbering Key alike, then a first session
 * calls the first installation's escalating borrow function over keys past its budget and holds what it took, and a
 * second session calls the second's over its keys at the same key values while the first holds them. The second call
 * returns without waiting on the first, and the first holds Key's lock as the two-key lock of its root's ledger head.
 */
export const runNamespace = (c: NamespaceCase, note: (f: NamespaceFeature) => void) =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const first = yield* installedRoot
		const second = yield* installedRoot
		const observer = yield* substrate.session({ ...ownerSession(), label: "observer" })
		assert.equal(
			first.prefix,
			second.prefix,
			"the two installations of one schema number Key's lock class alike"
		)
		note("two installations numbering Key's lock class alike")
		const [mRow] = yield* observer.values(
			"SELECT pg_catalog.current_setting('max_locks_per_transaction')",
			[]
		)
		const most = Number(textOfValue(defined(defined(mRow, "a row")[0], "a value")))
		const budget = Math.min(c.budget, most)
		const reserve = most - budget
		const firstIds = yield* keyIds(observer, first, c.bulk)
		const secondIds = yield* keyIds(observer, second, c.beside)
		const equalValues = Math.min(c.bulk, c.beside)
		if (equalValues > 0) {
			note("the two installations' keys at equal values")
		}
		assert.deepEqual(
			Arr.filter(secondIds, (id) => firstIds.includes(id)),
			[],
			`the second installation's key ids meet none of the first's at equal key values\n${Formatter.format(c)}`
		)
		note(
			c.beside + 1 <= budget
				? "the second installation's call within its budget, Key shared before its keys"
				: "the second installation's call past its budget, Key exclusive alone"
		)
		if (c.exclusive) {
			note("the second installation's keys taken exclusive")
		}
		const holder = yield* substrate.session({ ...ownerSession(), label: "bulk" })
		const beside = yield* substrate.session({ ...ownerSession(), label: "beside" })
		yield* holder.begin
		yield* holder.query(borrowSql(first, firstIds, true, reserve), [])
		const [held] = yield* observer.values(
			`SELECT count(*) FILTER (WHERE l.objsubid = 2 AND l.classid = ${printExpr({ kind: "regclass", relation: { schema: first.root, name: identifierOf(identity.ledgerHead()) } })}::pg_catalog.oid AND l.objid::pg_catalog.int8 = ($2::pg_catalog.int8 >> 48) AND l.mode = 'ExclusiveLock')::pg_catalog.int4, count(*)::pg_catalog.int4 FROM pg_catalog.pg_locks AS l WHERE l.pid = $1::pg_catalog.int4 AND l.locktype = 'advisory' AND l.granted`,
			[holder.pid, String(ownId(first))]
		)
		const [kindHeld, all] = defined(held, "the held locks' one row")
		assert.deepEqual(
			[Number(kindHeld), Number(all)],
			[1, 1],
			`the bulk call holds Key's lock, the two-key lock of its root's ledger head and Key's class, exclusive alone\n${Formatter.format(c)}`
		)
		yield* beside.begin
		const sent = yield* beside
			.query(borrowSql(second, secondIds, c.exclusive, reserve), [])
			.pipe(Effect.forkChild)
		yield* Fiber.join(sent).pipe(
			Effect.raceFirst(
				Effect.gen(function* () {
					for (;;) {
						const [row] = yield* observer.values(blockersSql, [beside.pid])
						const blockers = textOfValue(defined(defined(row, "a row")[0], "a value"))
						if (blockers !== "{}") {
							return yield* Effect.die(
								new Error(
									`the second installation's call waits on ${blockers} while the first's bulk call holds Key\n${Formatter.format(c)}`
								)
							)
						}
						yield* Effect.yieldNow
					}
				})
			)
		)
		yield* beside.rollback
		yield* holder.rollback
	})
