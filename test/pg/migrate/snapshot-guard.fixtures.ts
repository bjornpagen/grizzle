/**
 * What snapshot-guard.test.ts reads: one installation's history of three folders (the second breaking), an unrelated
 * history of the same key, and the guard's verdict for an image of each at each ledger state.
 */

import { defined } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect, Result } from "effect"
import { applyOnSession } from "#adapter/migrate/apply.ts"
import { committedInput } from "#adapter/migrate/input.ts"
import { roleNameOf, served } from "#adapter/served/served.ts"
import { internalsSchema } from "#compiler/core/identity.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { int4 } from "#compiler/public/fields.ts"
import { login, relation, role, schema, wholeEntriesOf } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { generatedHistory, noPlaceholders } from "#test/support/install-migrate.ts"
import { parsedKey } from "#test/support/kernel/key.ts"
import { parsedName } from "#test/support/kernel/naming.ts"
import { noDeclarations } from "#test/support/migrate/kit.ts"
import { noLockWait } from "#test/support/migrate/lock-wait.ts"
import { openMigrator, parsedTarget } from "#test/support/pg/migrate/support.ts"
import { roleSession, Substrate } from "#test/support/substrate/substrate.ts"

/** The installation's versions under `name`: R with n; R without n, its field dropped (a breaking folder); R and S. */
const versionAt = (step: 0 | 1 | 2) => (name: string) => {
	const R =
		step === 0 ? relation("R", { id: int4, n: int4 }, ["id"]) : relation("R", { id: int4 }, ["id"])
	const S = relation("S", { id: int4 }, ["id"])
	const base = schema(name, step === 2 ? [R, S] : [R], [])
	return {
		schema: base,
		logins: [
			login(
				base,
				"server",
				[role(base, "reader", wholeEntriesOf(base), { writes: {}, contexts: [], scope: {} })],
				{ connections: 10, sla: { millis: 600_000 }, workload: [] }
			)
		],
		declarations:
			step === 1
				? {
						writes: [],
						renames: [],
						drops: [{ kind: "field" as const, relation: parsedName("R"), field: parsedName("n") }]
					}
				: noDeclarations
	}
}

/** An unrelated history of the same key: one version, R of a text field. */
const unrelatedAt = (name: string) => {
	const R = relation("R", { id: int4, label: str.bytes(16) }, ["id"])
	const base = schema(name, [R], [])
	return {
		schema: base,
		logins: [
			login(
				base,
				"server",
				[role(base, "reader", wholeEntriesOf(base), { writes: {}, contexts: [], scope: {} })],
				{ connections: 10, sla: { millis: 600_000 }, workload: [] }
			)
		],
		declarations: noDeclarations
	}
}

/** The guard's verdict on one image: admitted, or refused with its SQLSTATE. */
export type Verdict = "admitted" | "55Z01" | "55Z02" | "55Z03" | `other ${string}`

/** What a case observed, by the image and the ledger's state it was judged at. */
export interface GuardRun {
	/** F3's image with F1 and F2 applied; then once F3 applied. */
	readonly aheadBefore: Verdict
	readonly aheadAfter: Verdict
	/** F1's image after the breaking F2. */
	readonly pastBreaking: Verdict
	/** An unrelated history's image of the same key. */
	readonly unrelated: Verdict
}

/**
 * Runs one case: the history drafted as `grizzle generate` drafts it, F1 and F2 applied by the real runner; then the
 * guard (`"__grizzle_<key>".__require_snapshot(fingerprint, chain)`, V1-AUTH's) called on a session of the login for
 * each image, its chain the targets of the folders its image was drafted with, in order, ending with its own; F3
 * applied; the F3 image again.
 */
export const runGuard = Effect.gen(function* () {
	const substrate = yield* Substrate
	const name = yield* substrate.schema({ create: false, label: "guard" })
	const history = yield* generatedHistory(
		[versionAt(0), versionAt(1), versionAt(2)],
		name,
		noPlaceholders
	)
	const unrelatedHistory = yield* generatedHistory([unrelatedAt], name, noPlaceholders)
	const unrelated = Arr.headNonEmpty(unrelatedHistory)
	const folders = Arr.map(history, (d) => d.folder)
	const fingerprints = Arr.map(history, (d) => d.snapshot.fingerprint)
	const applyThrough = (step: number) =>
		Effect.fromResult(
			committedInput(
				parsedTarget({
					snapshot: defined(history[step], "the draft").snapshot,
					folders: Arr.take(folders, step + 1)
				})
			)
		).pipe(
			Effect.flatMap((target) =>
				openMigrator(substrate, substrate.owner).pipe(
					Effect.flatMap((m) => applyOnSession(m, [target], noLockWait)),
					Effect.scoped
				)
			)
		)
	yield* applyThrough(1)
	const key = parsedKey(name)
	const first = Arr.headNonEmpty(history)
	const file = Result.getOrThrow(
		served(
			defined(first.served.get("server"), "the served file of the login"),
			"server",
			"transaction"
		)
	)
	const loginRole = roleNameOf(file, file.file.key, { kind: "stems" })
	const credentials = yield* substrate.login(loginRole)
	const session = yield* substrate.session({ ...roleSession(credentials), label: "image" })
	const guard = `${quoteIdent(internalsSchema(key))}.__require_snapshot($1::pg_catalog.text, $2::pg_catalog.text[])`
	const verdictOf = (fingerprint: string, chain: ReadonlyArray<string>): Effect.Effect<Verdict> =>
		Effect.match(session.values(`SELECT ${guard} IS NULL`, [fingerprint, chain]), {
			onSuccess: (): Verdict => "admitted",
			onFailure: (e): Verdict => {
				const code = e.reason._tag === "ServerError" ? e.reason.fields.code : e.reason._tag
				return code === "55Z01" || code === "55Z02" || code === "55Z03" ? code : `other ${code}`
			}
		})
	const chainOf = (step: number) => Arr.take(fingerprints, step + 1)
	const f3 = defined(fingerprints[2], "F3")
	const f1 = defined(fingerprints[0], "F1")
	const aheadBefore = yield* verdictOf(f3, chainOf(2))
	const pastBreaking = yield* verdictOf(f1, chainOf(0))
	const unrelatedVerdict = yield* verdictOf(unrelated.snapshot.fingerprint, [
		unrelated.snapshot.fingerprint
	])
	yield* applyThrough(2)
	const aheadAfter = yield* verdictOf(f3, chainOf(2))
	return { aheadBefore, aheadAfter, pastBreaking, unrelated: unrelatedVerdict } satisfies GuardRun
}).pipe(Effect.scoped)
