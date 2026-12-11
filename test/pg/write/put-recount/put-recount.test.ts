/**
 * An owner's put beside a change of its counted family's members writes the owner's stored row once in its stratum,
 * its payload with its final count, so a check over the two meets the row only as the stratum leaves it, on PostgreSQL
 * 19; and a put whose stored row a concurrent transaction deletes while that write waits on it is refused
 * PutTargetConflict, changing nothing, and is accepted sent again.
 *
 * write/frontend/compile.ts familyWorkOf folds such a put's payload into the family additions that recounts its owner
 * (frontend/schedule.ts FoldedPut), the put's own statements writing only the facts no row holds (write/put/choose.ts
 * OwnerPayload `recount`), and the additions refuses a put's row its write no longer finds as the put's own UPDATE
 * would have met it (write/family/removals.ts mergedWrite `targetGuard`). Before, the put's own UPDATE wrote the
 * payload beside the stored count, a row the stratum never leaves, and a check over both refused it there (the swarm's
 * kept case SWARM-PUT-CHECK, test/pg/write/swarm/families.test.ts).
 *
 * The schema (put-recount.fixtures.ts declaredSchema): three owners, Fall, Rise and Both, each a counted family of
 * its items under a check over its count `n` and its `v`. The box, exhausted, one case each:
 * - `fall`: Fall's `n < 3 or v >= 0`, from (n 3, v 0) a put of v -1 and a delete of an item, to (2, -1);
 * - `rise`: Rise's `n >= 3 or v >= 0`, from (2, 0) a put of v -1 and an insert of a third item, to (3, -1);
 * - `both`: Both's `(n >= 3) = (v < 0)`, from (2, 0) to (3, -1) as `rise`, where a write of the count alone or of the
 *   payload alone breaks it;
 * - `copy`: Copy's `g`, the greater of its `v` and its ordered marks' count, which its counted items copy (a copy the
 *   database draws, schedule.ts CopySource `drawn`), from (v 0, two marks, no item) a put of v 5 beside an insert of
 *   its first item, which copies `g` 5 as the put leaves it: the additions statement writes the put's payload over the
 *   stored owner, whose `g` is 2 before it (write/family/additions.ts ownerLeft);
 * - `vanished`: a Rise owner holding no item, (0, 0), put at v 5 beside an insert of its first item, while a direct
 *   transaction of the role's world holds the owner's row FOR UPDATE; once the call waits behind it, the transaction
 *   deletes the row and commits.
 *
 * Properties, per case: `fall`, `rise` and `both` are accepted and leave the owner at its final row, its items as the
 * call states them; `copy` is accepted, the owner at (v 5, n 1, m 2, g 5) and its item copying g 5; `vanished` is refused TransientFailure PutTargetConflict, its call leaving no row of its own (no
 * owner, no item), and sent again is accepted, the owner inserted at v 5 holding its one item.
 *
 * Oracle: the specification, each case's rows as its call states them, the owner's count its items'.
 */

import { assert, unorderedEqual } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, Fiber, Formatter, Result } from "effect"
import { quoteIdent } from "#compiler/core/text.ts"
import type { AnyRelation } from "#compiler/types/schema/relation.ts"
import { changeSetOver as ChangeSet } from "#compiler/write/changeset/value.ts"
import {
	Both,
	BothItem,
	Copy,
	CopyItem,
	declaredSchema,
	Fall,
	FallItem,
	featureOf,
	itemsOf,
	owner,
	type PutFeature,
	putCaseGen,
	putRecountTemplate,
	Rise,
	RiseItem
} from "#test/pg/write/put-recount/put-recount.fixtures.ts"
import { bounded } from "#test/support/deadline.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { applicationOf, member, openServedDb } from "#test/support/served-db.ts"
import { blockedBefore } from "#test/support/substrate/barrier.ts"
import { tableState } from "#test/support/substrate/state.ts"
import { claimsOfNoFact, Substrate, worldSession } from "#test/support/substrate/substrate.ts"
import { fullWorld } from "#test/support/worlds.ts"

/** An owner's put beside a change of its counted family writes its row once, with its final count, and a put whose row a concurrent transaction deletes is refused PutTargetConflict. */
export const anOwnersPutBesideAChangeOfItsCountedFamilyWritesItsRowOnceWithItsFinalCountAndAPutWhoseRowAConcurrentTransactionDeletesIsRefusedPutTargetConflict =
	property.exhaust(finite(putCaseGen), {
		needs: { recount: Substrate.fresh(putRecountTemplate) },
		situations: [
			"a member's delete lowering the count a check reads beside the payload",
			"a member's insert raising the count a check reads beside the payload",
			"a check a write of the count or the payload alone breaks",
			"a member's copy of a generated field over the payload and another family's count",
			"a put whose stored row a concurrent transaction deletes"
		] satisfies ReadonlyArray<Reached<PutFeature>>,
		check:
			({ recount }, k: Case<PutFeature>) =>
			(c) =>
				Effect.flatMap(recount, ({ substrate: s, value: done }) =>
					Effect.provideService(
						Effect.gen(function* () {
							k.note(featureOf(c))
							const value = declaredSchema(done.installed.schema)
							const world = fullWorld(value, {}, [])
							const db = yield* openServedDb(done.installed, world.server.roles.app, {})
							const loaded = yield* db.load({
								seed: ChangeSet.empty(value)
									.insert(Fall, [])
									.insert(FallItem, [])
									.insert(Rise, [])
									.insert(RiseItem, [])
									.insert(Both, [])
									.insert(BothItem, [])
									.insert(Copy, [])
									.insert(CopyItem, []),
								fall: ChangeSet.empty(value).put(Fall, []).delete(FallItem, []),
								rise: ChangeSet.empty(value).put(Rise, []).insert(RiseItem, []),
								both: ChangeSet.empty(value).put(Both, []).insert(BothItem, []),
								copy: ChangeSet.empty(value).put(Copy, []).insert(CopyItem, [])
							})
							const apply = (name: string, facts: unknown) =>
								applicationOf(db.ctx, member(loaded, name))({ params: {}, facts })
							/** The rows of an owner relation and its items, read back. */
							const rowsOf = (
								relation: AnyRelation,
								items: AnyRelation,
								label: string,
								expected: {
									readonly owners: ReadonlyArray<Readonly<Record<string, unknown>>>
									readonly items: ReadonlyArray<Readonly<Record<string, unknown>>>
								}
							) =>
								Effect.gen(function* () {
									const owners = yield* tableState(done.installed, relation)
									unorderedEqual<Readonly<Record<string, unknown>>>(
										owners,
										expected.owners,
										`${relation.name} ${label}`
									)
									const held = yield* tableState(done.installed, items)
									unorderedEqual<Readonly<Record<string, unknown>>>(
										held,
										expected.items,
										`${items.name} ${label}`
									)
								})
							const seeded = (relation: string, items: string, count: number) => ({
								insert: {
									Fall: [],
									FallItem: [],
									Rise: [],
									RiseItem: [],
									Both: [],
									BothItem: [],
									Copy: [],
									CopyItem: [],
									[relation]: [{ owner, v: 0 }],
									[items]: itemsOf(count)
								}
							})
							/** A case whose call is accepted: the owner `relation` seeded at v 0 with `before` items, put at v -1
							 * beside `change`, leaving it at v -1 with `after` items. */
							const accepted = (
								relation: AnyRelation,
								items: AnyRelation,
								before: number,
								after: number,
								change: Readonly<Record<string, unknown>>
							) =>
								Effect.gen(function* () {
									const seed = yield* apply("seed", seeded(relation.name, items.name, before))
									assert.equal(seed._tag, "accepted", `the seed: ${Formatter.format(seed)}`)
									const outcome = yield* apply(c, {
										put: { [relation.name]: [{ owner, v: -1 }] },
										...change
									})
									assert.equal(
										outcome._tag,
										"accepted",
										`the put of v -1 beside the count's change from ${String(before)} to ${String(after)}: ${Formatter.format(outcome)}`
									)
									yield* rowsOf(relation, items, "after the call", {
										owners: [{ owner, v: -1, n: BigInt(after) }],
										items: itemsOf(after)
									})
								})
							switch (c) {
								case "fall":
									return yield* accepted(Fall, FallItem, 3, 2, {
										delete: { FallItem: [{ owner, k: 3 }] }
									})
								case "rise":
									return yield* accepted(Rise, RiseItem, 2, 3, {
										insert: { RiseItem: [{ owner, k: 3 }] }
									})
								case "both":
									return yield* accepted(Both, BothItem, 2, 3, {
										insert: { BothItem: [{ owner, k: 3 }] }
									})
								case "copy": {
									const seed = yield* apply("seed", {
										insert: {
											...seeded(Copy.name, CopyItem.name, 0).insert,
											Copy: [{ owner, v: 0n, m: [{ k: 1 }, { k: 2 }] }]
										}
									})
									assert.equal(seed._tag, "accepted", `the seed: ${Formatter.format(seed)}`)
									const outcome = yield* apply(c, {
										put: { Copy: [{ owner, v: 5n }] },
										insert: { CopyItem: [{ owner, k: 1 }] }
									})
									assert.equal(
										outcome._tag,
										"accepted",
										`the put of v 5 beside an insert of an item copying g: ${Formatter.format(outcome)}`
									)
									const owners = yield* tableState(done.installed, Copy)
									unorderedEqual<Readonly<Record<string, unknown>>>(
										owners,
										[{ owner, v: 5n, n: 1n, m: 2n, g: 5n }],
										"Copy after the call"
									)
									const items = yield* tableState(done.installed, CopyItem)
									return unorderedEqual<Readonly<Record<string, unknown>>>(
										items,
										[{ owner, k: 1, c: 5n }],
										"CopyItem after the call"
									)
								}
								case "vanished": {
									const seed = yield* apply("seed", seeded(Rise.name, RiseItem.name, 0))
									assert.equal(seed._tag, "accepted", `the seed: ${Formatter.format(seed)}`)
									const facts = {
										put: { Rise: [{ owner, v: 5 }] },
										insert: { RiseItem: [{ owner, k: 1 }] }
									}
									const names = namesOf(done.installed)
									const table = names.table(Rise)
									const key = quoteIdent(names.columnIdent(Rise, "owner"))
									const direct = yield* s.session(
										worldSession(done.installed.world(world.app), claimsOfNoFact)
									)
									yield* direct.begin
									yield* direct.query(
										`SELECT 1 FROM ${table} WHERE ${key} = ${String(owner)} FOR UPDATE`,
										[]
									)
									const call = yield* apply("rise", facts).pipe(Effect.result, Effect.forkChild)
									yield* blockedBefore(
										s.awaitBlockedBy(direct.pid, done.installed.as(world.server).role),
										call
									)
									yield* direct.query(`DELETE FROM ${table} WHERE ${key} = ${String(owner)}`, [])
									yield* direct.commit
									const first = yield* Fiber.join(call)
									assert.ok(
										Result.isFailure(first) &&
											first.failure._tag === "TransientFailure" &&
											first.failure.reason._tag === "PutTargetConflict",
										`a put whose row a concurrent transaction deleted while it waited is refused PutTargetConflict: ${Formatter.format(first)}`
									)
									yield* rowsOf(Rise, RiseItem, "after the refused call", { owners: [], items: [] })
									const again = yield* apply("rise", facts)
									assert.equal(
										again._tag,
										"accepted",
										`the put sent again, its row gone: ${Formatter.format(again)}`
									)
									return yield* rowsOf(Rise, RiseItem, "after the call sent again", {
										owners: [{ owner, v: 5, n: 1n }],
										items: itemsOf(1)
									})
								}
							}
						}).pipe(Effect.scoped),
						Substrate,
						s
					)
				).pipe(bounded),
		oracle: {
			kind: "specification",
			name: "each case's rows as its call states them, the owner's count its items'"
		},
		box: "an owner's put beside a delete lowering its count, beside an insert raising it under two checks, beside an insert of a member copying its generated field over the payload and its sequence's count, and beside an insert while a concurrent transaction deletes its stored row; one call each, the last sent again",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/family/removals.ts",
				original: "\t\t\t\t\t\t\t: and([col(u, p.alias), guarded.guard()])\n",
				replacement: "\t\t\t\t\t\t\t: col(u, p.alias)\n",
				why: "The additions that writes a folded put's payload leaves unrefused a put's target its UPDATE no longer finds: the vanished case's put, whose row a concurrent transaction deleted while the write waited on it, writes nothing of its payload, and the call is refused by the counted family's law, its item naming an owner whose row is gone, not PutTargetConflict."
			},
			{
				file: "packages/engine/src/write/family/additions.ts",
				original: "\t\t\t? cast(scannedValue(w, owner, asLeft, c), w.cx.baseTypeRef(type))\n",
				replacement: "\t\t\t? stored(c, type)\n",
				why: "A drawn copy of the owner's generated field reads the stored owner, the payload of the put the additions statement folds unwritten: `copy`'s item copies g 2, the greater of the stored v 0 and the two marks, where the owner the statement leaves holds g 5, and the containment of the copy in the owner (CopyItem(owner, c) in Copy(owner, g)) refuses the call at COMMIT."
			},
			{
				file: "packages/engine/src/write/family/additions.ts",
				original: "\t\tconst puts = payload(f)\n",
				replacement: "\t\tconst puts: ReadonlyArray<Shaped> = []\n",
				why: "A drawn copy reads each owner field the folded put's payload writes from the stored owner: `copy`'s item copies g over the stored v 0, not the put's v 5, and the containment of the copy in the owner (CopyItem(owner, c) in Copy(owner, g)) refuses the call at COMMIT."
			},
			{
				file: "packages/engine/src/write/insert/protocol.ts",
				original:
					'\t\t\t\t\tconst compared = spec.of === "put" && spec.half === "recount" ? [] : payload\n',
				replacement: "\t\t\t\t\tconst compared = payload\n",
				why: "A put's insert half classes the stored row whose payload its stratum's family additions write after it by the payload it holds before them, so a put of a new v over a stored row reads it as a concurrent change: `fall`, `rise` and `both` are refused PutTargetConflict, never accepted."
			}
		]
	})
