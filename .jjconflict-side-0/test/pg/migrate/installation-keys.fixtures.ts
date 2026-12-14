/** What the property of installation-keys.test.ts reads: its cases and the walk of each. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect, String as Str } from "effect"
import { applyLockKey } from "#adapter/migrate/apply-lock.ts"
import type { FolderTexts } from "#adapter/migrate/input.ts"
import { identifierOf, type InstallationKey, internalsSchema } from "#compiler/core/identity.ts"
import { catalogExpr } from "#compiler/sql/print.ts"
import { readCatalog } from "#test/support/catalog/read.ts"
import { firstCodes } from "#test/support/compile.ts"
import { atKey, keyedSchema, parsedKey } from "#test/support/kernel/naming.ts"
import { draftChain, fromEmpty, noDeclarations } from "#test/support/migrate/kit.ts"
import { observedLedger } from "#test/support/pg/migrate/ledger-reads.ts"
import {
	apply,
	kept,
	noFurther,
	openMigrator,
	refusal,
	reviewedSource
} from "#test/support/pg/migrate/support.ts"
import { ownerSession, Substrate } from "#test/support/substrate/substrate.ts"
import { books1, shopV1 } from "#test/support/unit/deploy/schemas.ts"

/** What a case exercises. */
export type KeyFeature =
	| "two installations of one level coexist"
	| "the same key over another history refused"
	| "two keys apply at once, one key once"

export const keyCaseGen: Gen<KeyFeature> = element([
	"two installations of one level coexist",
	"the same key over another history refused",
	"two keys apply at once, one key once"
] as const)

/** An installation drafted for the test: its key, its root schema, and its first folder's target. */
interface Drafted {
	readonly key: InstallationKey
	readonly schema: string
	readonly target: {
		readonly snapshot: ReturnType<typeof draftChain>[number]["snapshot"]
		readonly folders: ReadonlyArray<FolderTexts>
	}
}

/** The first version of `desc` drafted in the installation of key `key`, reviewed as the command line reads it. */
const draftedUnder = (key: InstallationKey, desc: typeof shopV1): Drafted => {
	const [g] = draftChain(
		[
			{
				desc,
				options: { schema: atKey(key), logins: [], extensions: [], codes: firstCodes },
				declared: noDeclarations
			}
		],
		fromEmpty
	)
	if (g === undefined) {
		return assert.fail("a first version drafts a folder")
	}
	return {
		key,
		schema: identifierOf(keyedSchema(key, desc.name)),
		target: { snapshot: g.snapshot, folders: [reviewedSource(g, kept)] }
	}
}

/** A fresh key of the substrate's allocation, labelled `label`. */
const freshKey = (label: string) =>
	Substrate.pipe(
		Effect.flatMap((s) => s.schema({ create: false, label })),
		Effect.map(parsedKey)
	)

/** The PostgreSQL schemas of `names` the database holds, as the cluster's superuser reads them, sorted. */
const standing = (names: ReadonlyArray<string>) =>
	Effect.flatMap(Substrate, (s) =>
		Effect.map(
			s.admin.queryValues(
				"SELECT nspname::text FROM pg_catalog.pg_namespace WHERE nspname = ANY($1::text[]) ORDER BY 1",
				[names]
			),
			(rows) => Arr.map(rows, (r) => String(r[0]))
		)
	)

/**
 * (a) Two installations of one library level, Shop v1, under two keys in one database: each installs whole, its level in
 * `<key>_shop` and its internals in `__grizzle_<key>`, four schemas apart; each one's ledger is its own, at its own
 * target, the other's never read; and each catalog reads as present under its key.
 */
const coexist = Effect.gen(function* () {
	const substrate = yield* Substrate
	const m = yield* openMigrator(substrate, substrate.owner)
	const aKey = yield* freshKey("qtilike")
	const bKey = yield* freshKey("metislike")
	const a = draftedUnder(aKey, shopV1)
	const b = draftedUnder(bKey, shopV1)
	assert.notEqual(a.schema, b.schema, "one library level renders two schemas under two keys")
	assert.equal(a.schema, `${a.key}_shop`, "the level's schema leads with its key")
	yield* apply(m, a.target, noFurther)
	yield* apply(m, b.target, noFurther)
	const held = yield* standing([a.schema, b.schema, internalsSchema(a.key), internalsSchema(b.key)])
	assert.equal(held.length, 4, `both installations stand apart: ${Arr.join(held, ", ")}`)
	for (const [own, other] of [
		[a, b],
		[b, a]
	] as const) {
		const ledger = yield* observedLedger(m, { key: own.key, schema: own.schema })
		assert.equal(
			ledger.latest,
			own.target.snapshot.fingerprint,
			`${own.key}'s ledger is at its own target`
		)
		assert.notEqual(
			ledger.latest,
			other.target.snapshot.fingerprint,
			`${own.key}'s ledger is not ${other.key}'s`
		)
		const catalog = yield* readCatalog(substrate.admin, own.key, [own.schema])
		assert.equal(catalog.kind, "present", `${own.key}'s catalog stands under its key`)
		yield* apply(m, own.target, noFurther)
	}
})

/**
 * (b) A configuration declaring the key of an installation the database holds over another history (Books, its first
 * folder named apart): refused before any statement runs as HistoryRefused `otherHistory`, naming the key, and the
 * catalog holds what it held.
 */
const sameKeyRefused = Effect.gen(function* () {
	const substrate = yield* Substrate
	const m = yield* openMigrator(substrate, substrate.owner)
	const key = yield* freshKey("taken")
	const held = draftedUnder(key, shopV1)
	yield* apply(m, held.target, noFurther)
	const other = draftedUnder(key, books1)
	const [first] = other.target.folders
	if (first === undefined) {
		return assert.fail("another history's first folder")
	}
	const renamed: FolderTexts = { ...first, name: `${Str.split("_")(first.name)[0]}_other_history` }
	const before = yield* readCatalog(substrate.admin, key, [held.schema, other.schema])
	const refused = yield* refusal(apply(m, { ...other.target, folders: [renamed] }, noFurther))
	const reason = refused.reason
	assert.ok(reason._tag === "HistoryRefused", `refused as another history: ${refused.message}`)
	assert.equal(reason.fault.kind, "otherHistory", refused.message)
	assert.equal(reason.key, key, "the refusal names the key")
	const after = yield* readCatalog(substrate.admin, key, [held.schema, other.schema])
	assert.deepEqual(after, before, "nothing ran")
})

/**
 * (c) The apply lock is the key's: while a session holds installation A's apply lock, as A's migrate does for its
 * whole apply, installation B's whole first apply completes, never ApplyBusy, and A's own apply is refused as busy.
 */
const locksApart = Effect.gen(function* () {
	const substrate = yield* Substrate
	const m = yield* openMigrator(substrate, substrate.owner)
	const holder = yield* substrate.session({ ...ownerSession(), label: "installation A's apply" })
	const aKey = yield* freshKey("locka")
	const bKey = yield* freshKey("lockb")
	const a = draftedUnder(aKey, shopV1)
	const b = draftedUnder(bKey, shopV1)
	const lock = catalogExpr(applyLockKey(a.key)).text
	yield* holder.values(`SELECT pg_catalog.pg_advisory_lock(${lock})`, [])
	yield* Effect.ensuring(
		Effect.gen(function* () {
			const report = yield* apply(m, b.target, noFurther)
			assert.equal(report.key, b.key, "B applies whole while A's apply lock is held")
			const busy = yield* refusal(apply(m, a.target, noFurther))
			assert.equal(busy.stage, "busy", `A's own apply waits for no one: ${busy.message}`)
		}),
		Effect.ignore(holder.values(`SELECT pg_catalog.pg_advisory_unlock(${lock})`, []))
	)
	yield* apply(m, a.target, noFurther)
})

/** One case, its feature noted. */
export const keyCase = (f: KeyFeature, note: (f: KeyFeature) => void) => {
	note(f)
	switch (f) {
		case "two installations of one level coexist":
			return coexist
		case "the same key over another history refused":
			return sameKeyRefused
		case "two keys apply at once, one key once":
			return locksApart
	}
}
