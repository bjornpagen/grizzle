/**
 * A ChangeSet's members each read a sub-query correlated to their own rows at those rows alone, however the statement
 * shares it among them, on PostgreSQL 19: a call of several members leaves the state, and each member's outcome, that
 * its members applied one by one leave. This is metis's analytics text writer reduced (lane CS-CORR): two members, each
 * deleting a learner's stored name where the call lists the learner and the learner is no student, the student test the
 * same sub-query at each member's own learner, which the statement computed once, a CTE of the students the call lists
 * (an eight-member call, a carrier), and which each member then read with no correlation to its own learner: each
 * deleted every listed learner's name where ANY listed learner was a student, not this one, a privacy law failing open.
 *
 * Schema: Student(learner), and eight member relations Fact0..Fact7(learner, value), each keyed by its learner, mutable,
 * under the unit of its learner. The box, explored: one, two, three or eight members, each deleting from its own
 * relation the facts of the learners the call lists (its relation parameter `learners`, every member's) whose learner
 * is no student, or is one; the students, each relation's stored learners and the learners listed, each a subset of
 * five learners.
 *
 * Property, per case: the case's ChangeSet, its members together, applied once on its seed, leaves each member relation
 * as its members applied one by one on the same seed leave it, and its outcome is accepted exactly where one member's
 * is (no call is refused); and each relation holds the model's facts (correlated-shares.fixtures.ts modelOf): its stored
 * learners but the listed ones whose own learner passes the member's test. Oracle: differential, the members one by one,
 * and specification, the model. Kill: a shared sub-query's read stating no correlation to its reader's row.
 *
 * Features: the member count, each test and both together, and whether a member deletes.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import { changeSetOver as ChangeSet } from "#compiler/write/changeset/value.ts"
import {
	aloneOf,
	caseSituations,
	correlatedSharesTemplate,
	declaredSchema,
	everyOf,
	everyParams,
	Facts,
	modelOf,
	paramsOf,
	seedFactsOf,
	seedOf,
	type SharedCase,
	sharedGen,
	type Situation,
	situations,
	togetherOf
} from "#test/pg/write/correlated-shares/correlated-shares.fixtures.ts"
import { bounded } from "#test/support/deadline.ts"
import { applicationOf, member, openServedDb } from "#test/support/served-db.ts"
import { tableState } from "#test/support/substrate/state.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"
import { fullWorld } from "#test/support/worlds.ts"

/** A stored fact's learner, as tableState reads it. */
const learnerOf = (row: unknown): number => {
	const learner = (row as { readonly learner?: unknown }).learner
	return typeof learner === "bigint"
		? Number(learner)
		: assert.fail(`a stored learner, not ${Formatter.format(row)}`)
}

/** A ChangeSet's members applied together leave the state, and the outcome, its members applied one by one leave. */
export const aChangeSetsMembersEachReadASharedCorrelatedSubQueryAtTheirOwnRowsAsTheyWouldOneByOne =
	property.explore(sharedGen, {
		needs: { fixture: Substrate.fresh(correlatedSharesTemplate) },
		situations: situations satisfies ReadonlyArray<Reached<Situation>>,
		check:
			({ fixture }, k: Case<Situation>) =>
			(c: SharedCase) =>
				Effect.flatMap(fixture, ({ substrate, value: done }) =>
					Effect.provideService(
						Effect.gen(function* () {
							for (const s of caseSituations(c)) {
								k.note(s)
							}
							const value = declaredSchema(done.installed.schema)
							const world = fullWorld(value, {}, [])
							const db = yield* openServedDb(done.installed, world.server.roles.app, {})
							const relations = Arr.map(c.members, (m) => Arr.getUnsafe(Facts, m.at))
							const cleared = Arr.reduce(c.members, ChangeSet.empty(value), (cs, m) =>
								cs.delete(Arr.getUnsafe(Facts, m.at), everyOf(value, m))
							)
							const loaded = yield* db.load({
								seed: seedOf(value, c),
								cleared,
								together: togetherOf(value, c),
								...Object.fromEntries(
									Arr.map(c.members, (m) => [`alone${String(m.at)}`, aloneOf(value, m)])
								)
							})
							const apply = (name: string, params: unknown) =>
								applicationOf(db.ctx, member(loaded, name))({ params, facts: {} })
							const seed = () =>
								applicationOf(db.ctx, member(loaded, "seed"))({ params: {}, facts: seedFactsOf(c) })
							const stored = Effect.forEach(relations, (r) =>
								Effect.map(tableState(done.installed, r), (rows) =>
									Arr.sort(Arr.map(rows, learnerOf), (a, b) => a - b)
								)
							)
							const seeded = yield* seed()
							assert.ok(
								seeded._tag === "accepted" || seeded._tag === "unchanged",
								`the seed: ${Formatter.format(seeded)}`
							)
							const together = yield* apply("together", paramsOf(c))
							const afterTogether = yield* stored
							const reset = yield* apply("cleared", everyParams)
							assert.ok(reset._tag !== "refused", `the reset: ${Formatter.format(reset)}`)
							const reseeded = yield* seed()
							assert.ok(reseeded._tag !== "refused", `the reseed: ${Formatter.format(reseeded)}`)
							const alone = yield* Effect.forEach(c.members, (m) =>
								apply(`alone${String(m.at)}`, paramsOf(c))
							)
							const afterAlone = yield* stored
							const anyDeleted = Arr.some(alone, (o) => o._tag === "accepted")
							k.note(anyDeleted ? "a member deletes" : "a member deletes nothing")
							assert.deepEqual(
								afterTogether,
								afterAlone,
								"the members together leave each relation as they leave it one by one"
							)
							assert.equal(
								together._tag,
								anyDeleted ? "accepted" : "unchanged",
								`the call's outcome is accepted exactly where a member's alone is (${Arr.join(
									Arr.map(alone, (o) => o._tag),
									", "
								)})`
							)
							assert.deepEqual(
								afterTogether,
								Arr.map(c.members, (m) => [...modelOf(c, m)]),
								"each relation holds its stored learners but the listed ones whose own learner passes the member's test"
							)
						}).pipe(Effect.scoped),
						Substrate,
						substrate
					)
				).pipe(bounded),
		oracle: {
			kind: "differential",
			name: "the members applied one by one on the same seed, and the model (correlated-shares.fixtures.ts modelOf)"
		},
		box: "one, two, three or eight members, each deleting its relation's facts of the listed learners that are no student or are one; the students, each relation's stored learners and the listed learners each a subset of five",
		show: Formatter.format,
		kept: [
			{
				token: ReplayToken(
					"test/pg/write/correlated-shares/correlated-shares.test.ts#aChangeSetsMembersEachReadASharedCorrelatedSubQueryAtTheirOwnRowsAsTheyWouldOneByOne:0:1.0.0.1.0.0.5.5"
				),
				reason:
					"metis's analytics text writer (lane CS-CORR): two members each deleting the listed learners' facts that are no student, learner 1 the one student; the members' one student test, carried, read at no learner, so the call deleted nothing where its members alone delete learners 2 to 5's",
				since: "2026-12-14"
			}
		],
		kills: [
			{
				file: "packages/engine/src/lower/shapes/share/keys.ts",
				original: "\tif (evaluated(root)) {\n\t\treturn []\n\t}\n\tinto(root, restriction)\n",
				replacement: "\tinto(root, restriction)\n",
				why: "A restriction walk from a node the statement evaluates once places the reader's values under it: the existence test holds its correlation there and states none, and each member reads the carried or shared student test at no learner of its own."
			}
		]
	})
