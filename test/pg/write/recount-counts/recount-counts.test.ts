/**
 * A write's counts net every change of a family's owner by one identity, its whole fact: a recount's change of the
 * owner's count is its whole fact replaced, so a put of the owner whole and a member's insert, in one stratum or two,
 * count the owner once, on PostgreSQL 19.
 *
 * The box: Recounted holds Owner(id, v, n), mutable in its unit, and Member(id, name), counted into Owner's n. A case
 * puts the owner at 1 with a drawn v and inserts one or two members of it, after the put in a later stratum or beside
 * it, over a state holding the owner at v 0 and no member, or none; or inserts the owner beside its members.
 *
 * The oracle, brute force: the owner's facts before and after, the difference of the two states. Its counts are one
 * put where a put changed a stored owner (net.ts: a fact replaced by put is its old fact removed and its new one
 * added), one added where no owner stood before, whether a put or an insert made it and whatever its members' recount
 * rewrote after, and the members' its insert's count added.
 *
 * Features: each program over a stored owner and a new one, and with the owner's value kept.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Option } from "effect"
import { Db } from "#adapter/public/db.ts"
import {
	type Drawn,
	drawnGen,
	type Feature,
	Recounted,
	recountInstall,
	recountTemplate
} from "#test/pg/write/recount-counts/recount-counts.fixtures.ts"
import { openedIn } from "#test/support/pg/reads/support.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"
import { withLayer } from "#test/support/with-layer.ts"

/** A write's counts net every change of a family's owner by its whole fact, so a put of the owner and a member's insert count the owner once. */
export const aWritesCountsNetEveryChangeOfAFamilysOwnerByItsWholeFactSoAPutOfTheOwnerAndAMembersInsertCountTheOwnerOnce =
	property.exhaust(finite(drawnGen), {
		box: "an owner stored at v 0 or new, put at v 0 or 1, beside one or two members inserted after it or with it, or inserted new with them",
		needs: { fixture: Substrate.fresh(recountTemplate) },
		situations: [
			"sequenced, the owner stored",
			"sequenced, the owner new",
			"together, the owner stored",
			"together, the owner new",
			"sequenced, the owner's value kept",
			"together, the owner's value kept",
			"inserted, the owner new"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check:
			({ fixture }, c: Case<Feature>) =>
			(k: Drawn) =>
				Effect.flatMap(fixture, (taken) =>
					Effect.provideService(
						Effect.gen(function* () {
							if (k.shape === "inserted") {
								c.note("inserted, the owner new")
							} else {
								c.note(`${k.shape}, the owner ${k.stored ? "stored" : "new"}`)
								if (k.stored && k.v === 0n) {
									c.note(`${k.shape}, the owner's value kept`)
								}
							}
							const o = yield* openedIn(
								Recounted,
								{ Owner: k.stored ? [{ id: 1n, v: 0n }] : [] },
								recountInstall,
								taken
							)
							return yield* Effect.gen(function* () {
								const db = yield* Db.open(o.served.login.roles.app, {})
								const owner = [{ id: 1n, v: k.v }]
								const members = Array.from({ length: k.members }, (_, name) => ({
									id: 1n,
									name: BigInt(name)
								}))
								const outcome = yield* k.shape === "inserted"
									? db.workload.inserted.once({
											params: {},
											facts: { insert: { Owner: owner, Member: members } }
										})
									: (k.shape === "sequenced" ? db.workload.sequenced : db.workload.together).once({
											params: {},
											facts: { put: { Owner: owner }, insert: { Member: members } }
										})
								if (outcome._tag !== "accepted") {
									return assert.fail(`the write changes the owner: ${Formatter.format(outcome)}`)
								}
								const of = (name: string) =>
									Option.getOrUndefined(Arr.findFirst(outcome.counts, (x) => x.relation === name))
								assert.deepEqual(
									of("Owner"),
									k.stored
										? { relation: "Owner", added: 0n, deleted: 0n, put: 1n }
										: { relation: "Owner", added: 1n, deleted: 0n, put: 0n },
									`the owner's counts, its fact before and after: ${Formatter.format(outcome.counts)}`
								)
								assert.deepEqual(
									of("Member"),
									{ relation: "Member", added: BigInt(k.members), deleted: 0n, put: 0n },
									"the members' counts"
								)
							}).pipe(Effect.scoped, withLayer(o.served.layer))
						}).pipe(Effect.scoped),
						Substrate,
						taken.substrate
					)
				),
		oracle: {
			kind: "specification",
			name: "the owner's and the members' facts before and after, their difference counted"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/runtime/write/net.ts",
				original:
					'\t\tswitch (weight > 0 && created.get(value.key) !== undefined ? "insert" : value.tag) {\n',
				replacement: "\t\tswitch (value.tag) {\n",
				why: "A key the write made present counts under its last change's tag, so an owner a put made with no owner before counts put, never added."
			},
			{
				file: "packages/engine/src/runtime/write/outcome.ts",
				original: "\t\tconst facts = wholeFacts(own, fields)\n",
				replacement: "\t\tconst facts = own.map((c) => c.fact)\n",
				why: "A recount's rows are netted as their owner's key, counts and ends alone, beside the put's whole facts, so the two never cancel and the owner counts under put twice."
			}
		]
	})
