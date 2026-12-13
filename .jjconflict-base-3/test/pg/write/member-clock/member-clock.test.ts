/**
 * An insert into a counted family's member that holds a clock of its own stamps the clock as its family statement
 * writes the rows, on PostgreSQL 19: the member's write stamps every instant its rows leave out, as every writer's
 * stamps are read (write/frontend/instants.ts stampsOf, write/frontend/compile.ts stampedWriteOf), so its additions
 * statement joins each row to its clock's one stamp at the row's child (write/family/additions.ts stampedSources),
 * and a fresh group's members, which the host draws, take the same stamp (write/frontend/compile.ts freshFillOf). At
 * grizzle 2d9edab2 the member's slot carried only the fields the call computes, so the statement read a stamped column
 * its rows never carry, and every such insert died an internal invariant as it compiled, "the column at of r2" (found
 * by lane R2-WRITE-FRONT).
 *
 * The box, exhausted: Top(u, n) counting C(u, at, x) keyed (u, at), `at` C's own clock of child u
 * (member-clock.fixtures.ts); Top mutable in the unit U, its owners inserted first and its stored groups taking members
 * call after call, or immutable, each call inserting its owners beside their members, every group fresh; and a call
 * inserting two members of one group, which the clock stamps alike. 4 cases.
 *
 * Property, per case: each call is accepted, every member stored with its group, its payload and a stamp, each group's
 * members ordered by their stamps as their calls came, and each owner's count its members'; or, two members of one
 * group in a call, the call is refused at C's primary key and no member is stored. Oracle: the rule, the calls'
 * members counted and ordered call by call. Kills: the member's edit stamps only the call's computed fields, as at
 * 2d9edab2; the host draws a fresh group only where a call's value stamps its key.
 *
 * Features: each owner, the conflict.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Order } from "effect"
import { memberCalls } from "#adapter/db/handles.ts"
import { namedLaws } from "#compiler/runtime/law-entry.ts"
import {
	type ClockCase,
	type ClockFeature,
	callsOf,
	clockCaseGen,
	clockSchemaOf,
	featuresOf,
	ownersBefore
} from "#test/pg/write/member-clock/member-clock.fixtures.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { writeAnswerOf, writeOnce } from "#test/support/calls.ts"
import { bounded } from "#test/support/deadline.ts"
import { installFullWorld } from "#test/support/installed.ts"
import { lawNamesOf, namesOf } from "#test/support/kernel/naming.ts"
import { oneFlight } from "#test/support/one-flight.ts"
import { member, openServedDb } from "#test/support/served-db.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"
import { fullWorld } from "#test/support/worlds.ts"

/** What the rule leaves stored after a case's calls: each owner's count, and each group's members' payloads in the
 * order of their stamps, which is their calls'. */
const expectedOf = (c: ClockCase) => {
	const calls = c.conflict ? [] : callsOf(c)
	const owners = Arr.sort(
		[...ownersBefore(c), ...Arr.flatMap(calls, (k) => k.owners)],
		Order.Number
	)
	const members = Arr.flatMap(calls, (k) => k.members)
	const of = (u: number) => Arr.filter(members, (m) => m.u === u)
	return {
		Top: Arr.map(owners, (u) => [String(u), String(of(u).length)]),
		C: Arr.flatMap(owners, (u) => Arr.map(of(u), (m) => [String(u), String(m.x)]))
	}
}

/** A counted family's member with its own clock is stamped by its family statement, call after call. */
export const aCountedFamilysMemberWithAClockOfItsOwnIsStampedByItsFamilyStatement =
	property.exhaust(finite(clockCaseGen), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: [
			"owner mutable",
			"owner immutable",
			"conflict",
			"accepted"
		] satisfies ReadonlyArray<Reached<ClockFeature>>,
		check:
			({ substrate }, k: Case<ClockFeature>) =>
			(c) =>
				Effect.provideServiceEffect(
					Effect.gen(function* () {
						k.noteAll(featuresOf(c))
						const declared = clockSchemaOf(c, "MemberClock").schema
						const done = yield* installFullWorld(declared, {}, [], {
							ambient: ordinarySession,
							label: "memberclock"
						})
						const built = clockSchemaOf(c, done.schema)
						const world = fullWorld(built.schema, {}, [])
						const db = yield* openServedDb(done, world.server.roles.app, {})
						const flight = yield* oneFlight(db.ctx, done.as(world.server))
						const loaded = yield* db.load(built.members)
						const call = (name: "owners" | "members", facts: unknown) =>
							writeAnswerOf(
								writeOnce(memberCalls(flight.context, member(loaded, name)))({ params: {}, facts })
							)
						const before = ownersBefore(c)
						if (before.length > 0) {
							const answer = yield* call("owners", {
								insert: { Top: Arr.map(before, (u) => ({ u })) }
							})
							assert.equal(answer._tag, "accepted", `the owners: ${Formatter.format(answer)}`)
						}
						for (const [nth, k] of callsOf(c).entries()) {
							const answer = yield* call("members", {
								insert: {
									...(c.owner === "immutable" ? { Top: Arr.map(k.owners, (u) => ({ u })) } : {}),
									C: Arr.map(k.members, (m) => ({ u: m.u, x: m.x }))
								}
							})
							assert.equal(
								answer._tag,
								c.conflict ? "refused" : "accepted",
								`call ${String(nth)}: ${Formatter.format(answer)}`
							)
							if (answer._tag === "refused") {
								assert.deepEqual(
									Arr.map(namedLaws(answer.refused), (l) => l.id),
									[lawNamesOf(built.schema).primaryKeyLaw(built.C)],
									`two members of one group, stamped alike, are refused at C's primary key, ${Formatter.format(answer)}`
								)
							}
						}
						const names = namesOf(done)
						const s = yield* Substrate
						const text = (rows: ReadonlyArray<ReadonlyArray<unknown>>) =>
							Arr.map(rows, (row) => Arr.map(row, (cell) => String(cell)))
						const topRows = yield* s.admin.queryValues(
							`SELECT ${names.column(built.Top, "u")}::text, ${names.column(built.Top, "n")}::text FROM ${names.table(built.Top)} ORDER BY ${names.column(built.Top, "u")}`,
							[]
						)
						const memberRows = yield* s.admin.queryValues(
							`SELECT ${names.column(built.C, "u")}::text, ${names.column(built.C, "x")}::text, (${names.column(built.C, "at")} IS NOT NULL)::text FROM ${names.table(built.C)} ORDER BY ${names.column(built.C, "u")}, ${names.column(built.C, "at")}`,
							[]
						)
						const top = text(topRows)
						const members = text(memberRows)
						const expected = expectedOf(c)
						assert.deepEqual(top, expected.Top, "each owner counts its members")
						assert.deepEqual(
							members,
							Arr.map(expected.C, (row) => [...row, "true"]),
							"every member stored with its group, its payload and a stamp, its group's members in their calls' order"
						)
					}),
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				).pipe(bounded),
		oracle: {
			kind: "specification",
			name: "the rule: each call stamps each group's member with its clock's next instant there, which its owner counts; two members of one group in a call are refused at the member's key"
		},
		box: "Top(u, n) counting C(u, at, x) keyed (u, at), at C's own clock, Top mutable in a unit or immutable, with and without two members of one group in a call",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/frontend/compile.ts",
				original: "\t\t\t\t\t\t\t\twrite: { op, slot: slot.slot, stamps }\n",
				replacement: "\t\t\t\t\t\t\t\twrite: { op, slot: slot.slot, stamps: computed }\n",
				why: "A member's edit stamps only the fields the call computes, never its own clock, as at 2d9edab2: its family statement reads the clock's column of rows that never carry it, and every insert into the member dies an internal invariant as it compiles."
			},
			{
				file: "packages/engine/src/write/frontend/compile.ts",
				original: "\t\t\t\tkeyedBeside(relation, first) &&\n",
				replacement: '\t\t\t\tfirst.stamp.kind === "call" &&\n',
				why: "The host draws a fresh group only from members whose key fields a call's value stamps, never a head's: a member whose own clock its rows leave out is refused as stating its clock in some inserts and stamping it in others, a lawful write refused."
			}
		]
	})
