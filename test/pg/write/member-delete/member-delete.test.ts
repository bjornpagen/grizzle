import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Effect, Formatter } from "effect"
import { changeSetOver as ChangeSet } from "#compiler/write/changeset/value.ts"
import {
	declaredSchema,
	deleted,
	expected,
	type Feature,
	featureOf,
	features,
	Item,
	memberDeleteTemplate,
	Own,
	Plain,
	type Sketch,
	seeded,
	sketchGen
} from "#test/pg/write/member-delete/member-delete.fixtures.ts"
import { bounded } from "#test/support/deadline.ts"
import { applicationOf, member, openServedDb } from "#test/support/served-db.ts"
import { tableState } from "#test/support/substrate/state.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"
import { fullWorld } from "#test/support/worlds.ts"

/**
 * A deletion is exact fact identity (types/changeset/changeset.ts, docs/reads-and-writes.md "A relation's rows are a
 * set"), of a family's member, of its owner and of a relation in no family alike: a fact at a stored row's key that
 * differs from it elsewhere deletes nothing, so a client's delete from a stale read never removes the row put since,
 * nor recounts its family; the stored fact itself is deleted, its owner recounted, or its unit removed whole.
 *
 * Its box is every target and either fact, at each member key: 18 cases, exhausted.
 */
export const aDeletionOfAMemberItsOwnerOrAPlainRelationIsExactFactIdentityAStaleFactDeletingNothing =
	property.exhaust(finite(sketchGen), {
		needs: { fixture: Substrate.fresh(memberDeleteTemplate) },
		situations: features satisfies ReadonlyArray<Reached<Feature>>,
		check:
			({ fixture }, c: Case<Feature>) =>
			(s: Sketch) =>
				Effect.flatMap(fixture, ({ substrate, value: done }) =>
					Effect.provideService(
						Effect.gen(function* () {
							c.note(featureOf(s))
							const value = declaredSchema(done.installed.schema)
							const world = fullWorld(value, {}, [])
							const db = yield* openServedDb(done.installed, world.server.roles.app, {})
							const loaded = yield* db.load({
								seed: ChangeSet.empty(value).insert(Own, []).insert(Item, []).insert(Plain, []),
								owner: ChangeSet.empty(value).delete(Own, []),
								member: ChangeSet.empty(value).delete(Item, []),
								plain: ChangeSet.empty(value).delete(Plain, [])
							})
							const apply = (name: string, facts: unknown) =>
								applicationOf(db.ctx, member(loaded, name))({ params: {}, facts })
							const seed = yield* apply("seed", { insert: seeded })
							assert.equal(seed._tag, "accepted", `the seed: ${Formatter.format(seed)}`)
							const out = yield* apply(s.target, { delete: deleted(s) })
							const want = expected(s)
							const state = {
								Own: yield* tableState(done.installed, Own),
								Item: yield* tableState(done.installed, Item),
								Plain: yield* tableState(done.installed, Plain)
							}
							assert.equal(out._tag, want.outcome, `the outcome: ${Formatter.format(out)}`)
							assert.deepEqual(state, want.state, "the state after the delete")
						}).pipe(Effect.scoped),
						Substrate,
						substrate
					)
				).pipe(bounded),
		oracle: {
			kind: "specification",
			name: "exact fact identity: a stale fact deletes nothing; a stored one is deleted, its owner recounted or its unit removed (member-delete.fixtures.ts expected)"
		},
		box: "a member, its owner or a plain relation; the stored fact or a stale one at its key; each member key",
		show: Formatter.format,
		kept: [
			{
				token: ReplayToken(
					"test/pg/write/member-delete/member-delete.test.ts#aDeletionOfAMemberItsOwnerOrAPlainRelationIsExactFactIdentityAStaleFactDeletingNothing:-:0.1.0"
				),
				reason:
					"neon-cutover w-family-removals#own-1: a member's delete with a stale payload at a stored key removed the stored row and recounted its owner, where a plain relation's deleted nothing",
				since: "2026-12-10"
			}
		],
		kills: [
			{
				file: "packages/engine/src/write/family/removals.ts",
				original: "\t\t...(deletes === undefined ? [] : [deleted(deletes)]),\n",
				replacement: "\t\t...(deletes === undefined ? [] : [shapedArm(w, relation, deletes)]),\n",
				why: "A member's deleted facts reach their stored rows at their keys alone: a stale fact removes the stored row and recounts its owner."
			},
			{
				file: "packages/engine/src/write/delete/exact.ts",
				original:
					'\t\t...rest.filter((f) => isCarried(f) || (f.writing.kind === "instant" && pk.includes(f)))\n',
				replacement: '\t\t...rest.filter((f) => f.writing.kind === "instant" && pk.includes(f))\n',
				why: "A deletion matches its fact at its key alone, a member's and a plain relation's alike: a stale fact deletes the stored row."
			}
		]
	})
