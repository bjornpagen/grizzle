/**
 * What after-commit.test.ts reads: a reader of the QTI-shaped installation polling across its V1 migrate, and what each
 * of its calls answered.
 */

import { assert } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect, Fiber, Layer, Redacted, Ref } from "effect"
import { Db } from "#adapter/public/db.ts"
import { roleNameOf } from "#adapter/served/served.ts"
import { quoteIdent, quoteString } from "#compiler/core/text.ts"
import { adoptedReader, type Population } from "#test/pg/migrate/v1-adoption.fixtures.ts"
import { asRan, cutoverRepinned, tagOf } from "#test/pg/migrate/v1-failures.fixtures.ts"
import { bounded } from "#test/support/deadline.ts"
import { decodersIn, servedSourcedLayer } from "#test/support/live-layer.ts"
import { clusterConnection, loginPassword } from "#test/support/pg.ts"
import { servedAt } from "#test/support/pg/cli/support.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"
import { servedConfigOf } from "#test/support/worlds.ts"

/** What one call of the reader answered: served, refused stale with its reason, or failed otherwise. */
export type Answer =
	| { readonly kind: "served" }
	| { readonly kind: "stale"; readonly reason: string }
	| { readonly kind: "credentialRefused"; readonly reason: string }
	| { readonly kind: "other"; readonly tag: string; readonly message: string }

/** What a case reached. */
export type AfterFeature =
	| "a call refused before the closing COMMIT"
	| "the first call after it served"

/** The calls the poller made, in order, and how many had answered when migrate returned. */
export interface AfterRun {
	readonly answers: ReadonlyArray<Answer>
	readonly atReturn: number
}

/**
 * Runs one case over `population`: the QTI-shaped installation at PS-1280's pin, adopted by V1's generate
 * (v1-failures.fixtures.ts cutoverRepinned), whose next folder after the crossing is transactional; the V1 reader
 * (adoptedReader, its login `<key>__reader_app`, the name the crossing gives the pin's `timeback_reader_app`, whose
 * password is set on the pin's role before the crossing, as a deploy's secret is) polling a read of an item by its key,
 * one call after another on a kept pool, from before migrate starts; then migrate, which applies; the poller runs on
 * until it has answered one call begun after migrate returned.
 */
export const runAfterCommit = (population: Population) =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const { crossed, prefix, runOn, after } = yield* cutoverRepinned(population)
		const file = yield* servedAt(`${after}/migrations/${crossed}`, adoptedReader(crossed))
		const role = roleNameOf(file, file.file.key, { kind: "stems" })
		const password = loginPassword(substrate.cluster, role)
		yield* substrate.admin.query(
			`ALTER ROLE ${quoteIdent(`${prefix}__lists__timeback_reader_app`)} PASSWORD ${quoteString(password)}`,
			[]
		)
		const scope = yield* Effect.scope
		const decoderOf = yield* decodersIn(substrate, scope)
		const connection = clusterConnection(
			substrate.cluster,
			substrate.database,
			Redacted.make(password)
		)
		const context = yield* Layer.build(
			servedSourcedLayer(decoderOf, {
				...servedConfigOf(connection, file),
				pool: { kind: "kept", instances: 1 }
			})
		)
		const answers = yield* Ref.make<ReadonlyArray<Answer>>([])
		const call = Db.open(file.roles.reader, {}).pipe(
			Effect.flatMap((db) => db.workload.item.once({ params: { id: "it_0" }, facts: {} })),
			Effect.scoped,
			bounded,
			Effect.provideContext(context),
			Effect.match({
				onSuccess: (): Answer => ({ kind: "served" }),
				onFailure: (e): Answer =>
					e._tag === "stale"
						? { kind: "stale", reason: e.reason._tag }
						: e._tag === "credentialRefused"
							? { kind: "credentialRefused", reason: e.reason._tag }
							: { kind: "other", tag: e._tag, message: e.message }
			})
		)
		const returned = yield* Ref.make<number | "running">("running")
		/** Calls one after another until one begun after migrate returned has answered. */
		const poller = yield* Effect.gen(function* () {
			for (;;) {
				const at = yield* Ref.get(returned)
				const begun = (yield* Ref.get(answers)).length
				const answer = yield* call
				yield* Ref.update(answers, Arr.append(answer))
				if (at !== "running" && begun >= at) {
					return
				}
			}
		}).pipe(Effect.forkChild)
		const ran = yield* asRan(runOn)
		yield* Ref.set(returned, (yield* Ref.get(answers)).length)
		assert.equal(
			tagOf(ran),
			"applied",
			`migrate applies the crossing and the folder after it: ${ran.kind === "refused" ? ran.message : ran.kind}`
		)
		yield* Fiber.join(poller)
		const atReturn = yield* Ref.get(returned)
		return {
			answers: yield* Ref.get(answers),
			atReturn: atReturn === "running" ? 0 : atReturn
		} satisfies AfterRun
	}).pipe(Effect.scoped)
