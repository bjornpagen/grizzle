/**
 * A key at a stored generated field is borrowed at the generated value the call writes (core/certificate.ts
 * GeneratedKey, write/borrow/plan.ts): a containment of a digest field in a unit's key, `h` = Crypto.sha256(p), takes
 * the unit's lock at the digest of the text the call writes, computed by the borrow statement as the write's row
 * computes it, so a call deleting the referenced row at that digest waits for the writer, and one at another digest
 * does not.
 *
 * docs/limits.md "Keys and indexes": a long text keys by its explicit digest, the settled digest rule's spill. R's h
 * is SHA-256 of its path p, contained in T's x, T under the unit Docs at x. Before, a binding at a generated field's
 * value keyed no unit (analysis/isolation/borrows.ts fieldAts): generate refused R's insert and put (BorrowRefused,
 * `law`), and before b3caba54 the put borrowed at the found row's old digest.
 *
 * Two served writers W and A: the owner holds Gate in SHARE mode, so W's write of R is made and uncommitted, Docs
 * borrowed at its digest, when its Gate insert waits; A runs `drop`, deleting T at the digest of W's new path or of
 * another; the owner's COMMIT lets W commit.
 *
 * Box: W's member, `heldAdd` (an INSERT of R) or `heldMove` (a put of a stored R's path, an UPDATE whose h PostgreSQL
 * computes again); A at W's digest or another. Exhausted: 4 cases.
 *
 * Properties, per case:
 * - W answers on its first call, accepted.
 * - A waits for W exactly where it deletes at the digest of W's new path.
 * - A answers, never failing.
 *
 * Oracle: specification, the lock plan's claim (docs/errors-and-concurrency.md "READ COMMITTED writes"): two borrows of
 * one unit at one key value take one lock, so a writer and a deleter of the row it references at one digest
 * serialize, and at two digests do not.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, Fiber, Formatter, Result } from "effect"
import { openServed } from "#adapter/db/served.ts"
import {
	digestOf,
	digestRig,
	digests,
	Gate,
	newPath,
	oldPath,
	otherPath,
	R,
	type RaceFeature,
	raceGen,
	T,
	wRef
} from "#test/schedules/write/digest-borrows.fixtures.ts"
import { writeAnswerOf } from "#test/support/calls.ts"
import { bounded } from "#test/support/deadline.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { openActors } from "#test/support/schedules/actors.ts"
import { untilAnswered } from "#test/support/schedules/grizzle.ts"
import { rigIn } from "#test/support/schedules/rig.ts"
import { waitedOrEnded } from "#test/support/substrate/barrier.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** A path's digest as the owner's SQL spells it, the digest R's h holds. */
const digestSql = (path: string): string =>
	`pg_catalog.sha256(pg_catalog.convert_to('${path}', 'UTF8'))`

/** A key at a stored generated field is borrowed at the generated value the call writes. */
export const aKeyAtAGeneratedFieldIsBorrowedAtTheGeneratedValueTheCallWrites = property.exhaust(
	finite(raceGen),
	{
		needs: { rigged: Substrate.fresh(digestRig) },
		situations: [
			"W inserts a reference",
			"W puts a reference's path",
			"A at W's digest",
			"A at another digest"
		] satisfies ReadonlyArray<Reached<RaceFeature>>,
		check:
			({ rigged }, k: Case<RaceFeature>) =>
			(c) =>
				Effect.flatMap(rigged, (taken) =>
					Effect.provideService(
						Effect.gen(function* () {
							const s = yield* Substrate
							const rig = yield* rigIn(taken, digests)
							const names = namesOf(rig.installed)
							const open = (context: Parameters<Parameters<typeof rig.servedWriter>[1]>[0]) =>
								openServed(rig.served.roles.writer, {}).pipe(Effect.provideContext(context))
							const writer = (who: string) =>
								rig.servedWriter(who, open, (db) =>
									writeAnswerOf(
										db.workload.drop.once({ params: { x: digestOf("no document") }, facts: {} })
									).pipe(bounded)
								)
							const w = yield* writer("w")
							const a = yield* writer("a")
							const { owner } = yield* openActors(s, {
								owner: { kind: "raw", as: rig.installed.ambientOwner.credentials }
							})
							yield* rig.replace([
								`INSERT INTO ${names.table(T)} (${names.column(T, "x")}) VALUES (${digestSql(newPath)}), (${digestSql(oldPath)}), (${digestSql(otherPath)})`,
								...(c.w === "move"
									? [
											`INSERT INTO ${names.table(R)} (${names.column(R, "b")}, ${names.column(R, "p")}) VALUES (${wRef}, '${oldPath}')`
										]
									: [])
							])
							yield* owner.perform({ _tag: "Begin" })
							yield* owner.perform({
								_tag: "Sql",
								sql: `LOCK TABLE ${names.table(Gate)} IN SHARE MODE`
							})
							const call = {
								params: { b: wRef, p: newPath },
								facts: { insert: { Gate: [{ n: 0 }] } }
							}
							const held =
								c.w === "add" ? w.db.workload.heldAdd.once(call) : w.db.workload.heldMove.once(call)
							const fiberW = yield* Effect.forkChild(held.pipe(writeAnswerOf, Effect.result), {
								startImmediately: true
							})
							const atGate = yield* waitedOrEnded(
								s.admin,
								fiberW,
								w.actor.backend,
								Effect.succeedSome(owner.pid)
							)
							if (atGate === "ended") {
								const endedW = yield* Fiber.join(fiberW)
								assert.fail(
									`W writes its reference and waits at Gate, where its call ended first: ${Formatter.format(endedW)}`
								)
							}
							const fiberA = yield* Effect.forkChild(
								a.db.workload.drop
									.once({ params: { x: digestOf(c.atW ? newPath : otherPath) }, facts: {} })
									.pipe(writeAnswerOf, untilAnswered, Effect.result),
								{ startImmediately: true }
							)
							const waited = yield* waitedOrEnded(s.admin, fiberA, a.actor.backend, w.actor.backend)
							yield* owner.perform({ _tag: "Commit" })
							const ranW = yield* Fiber.join(fiberW)
							const ranA = yield* Fiber.join(fiberA)
							assert.ok(Result.isSuccess(ranW), `W commits: ${Formatter.format(ranW)}`)
							assert.equal(
								ranW.success._tag,
								"accepted",
								`W answers: ${Formatter.format(ranW.success)}`
							)
							assert.equal(
								waited !== "ended",
								c.atW,
								"A waits for W exactly where it deletes at the digest of W's new path"
							)
							assert.ok(Result.isSuccess(ranA), `A answers, never fails: ${Formatter.format(ranA)}`)
							k.note(c.w === "add" ? "W inserts a reference" : "W puts a reference's path")
							k.note(c.atW ? "A at W's digest" : "A at another digest")
						}),
						Substrate,
						taken.substrate
					)
				).pipe(bounded),
		oracle: {
			kind: "specification",
			name: "two borrows of one unit at one key value take one lock: a writer and a deleter at one digest serialize, at two they do not"
		},
		box: "W's member, an insert or a put of R, and A's delete of T at the digest of W's new path or another's",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/borrow/plan.ts",
				original: "\t\t\t\t\treturn cast(generated(field), cx.baseTypeRef(field.type))\n",
				replacement: "\t\t\t\t\treturn value(source.inputs[0].value)\n",
				why: "A generated key's lock taken at its first input, the path's text, not at its digest: W holds Docs at a key no deleter names, so A deletes at W's digest without waiting for it."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: '\t\t\t\tconst remade = w.op === "update" ? madeRow(w) : undefined\n',
				replacement: "\t\t\t\tconst remade = undefined\n",
				why: "An update's group lock keyed only at the rows it finds: W's put holds Docs at its reference's old digest alone, so A deletes T at the new one without waiting, and W's containment refuses it at COMMIT."
			}
		]
	}
)
