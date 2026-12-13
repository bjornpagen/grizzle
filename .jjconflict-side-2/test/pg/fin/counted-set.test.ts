import { assert, deepEquals, unorderedEqual } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { steeredAt } from "@bjornpagen/testing/gen"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Record as Rec } from "effect"
import type { WrittenOutcome } from "#adapter/db/handles.ts"
import type { LawId } from "#compiler/core/ids.ts"
import { namedLaws } from "#compiler/runtime/law-entry.ts"
import { changeSetOver as ChangeSet } from "#compiler/write/changeset/value.ts"
import {
	aims,
	Attr,
	attrRowOf,
	type Broken,
	caseGen,
	countedSetTemplate,
	declaredSchema,
	family,
	Owner,
	ownerFact,
	ownerRowsOf,
	type Situation,
	situations,
	situationsOf,
	type State,
	verdictOf
} from "#test/pg/fin/counted-set.fixtures.ts"
import { type ApplyAnswer, applyAnswerOf } from "#test/support/apply-answer.ts"
import { bounded } from "#test/support/deadline.ts"
import { lawNamesOf, namesOf } from "#test/support/kernel/naming.ts"
import { applicationOf, member, openServedDb } from "#test/support/served-db.ts"
import { tableState } from "#test/support/substrate/state.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"
import { fullWorld } from "#test/support/worlds.ts"

/**
 * Its search budget: its floor as the toolchain's cutover set it; its steered phase one case per situation, derived,
 * every situation aimed at by the writes that reach it (counted-set.fixtures.ts aims), where its measured cap was 16.
 */
const countedSetBudget = { floor: 1, steered: Rec.size(aims) } as const

/**
 * A counted set keyed by three fields and a name stores each owner's count and folds of exactly the model's members after every insert, delete, move and refill.

 */
export const aCountedSetKeyedByThreeFieldsAndANameStoresEachOwnersCountAndFoldsOfExactlyTheModelsMembersAfterEveryInsertDeleteMoveAndRefill =
	property.explore(steeredAt(caseGen, aims), {
		needs: { counted: Substrate.fresh(countedSetTemplate) },
		situations: situations satisfies ReadonlyArray<Reached<Situation>>,
		check:
			({ counted }, c: Case<Situation>) =>
			(writes) =>
				Effect.flatMap(counted, ({ substrate: s, value: done }) =>
					Effect.provideService(
						Effect.gen(function* () {
							const value = declaredSchema(done.installed.schema)
							const world = fullWorld(value, {}, [])
							const names = namesOf(done.installed)
							const lawNames = lawNamesOf(value)
							const lawOf: { readonly [B in Broken]: LawId } = {
								"the owner's key": lawNames.primaryKeyLaw({ name: Owner.name }),
								"the member's key": lawNames.primaryKeyLaw({ name: Attr.name }),
								"the family": lawNames.lawOf(family)
							}
							const db = yield* openServedDb(done.installed, world.server.roles.app, {})
							const loaded = yield* db.load({
								insert: ChangeSet.empty(value).insert(Owner, []).insert(Attr, []),
								delete: ChangeSet.empty(value).delete(Attr, []),
								move: ChangeSet.empty(value).delete(Attr, []).insert(Attr, []),
								restep: ChangeSet.empty(value).put(Attr, []),
								relabel: ChangeSet.empty(value).put(Owner, [])
							})

							let state: State = { owners: [], attrs: [] }
							for (const [i, w] of writes.entries()) {
								const label = `write ${String(i)} ${Formatter.format(w)}`
								const verdict = verdictOf(state, w)
								const facts = (() => {
									switch (w.kind) {
										case "insert":
											return {
												insert: {
													Owner: Arr.map(w.owners, ownerFact),
													Attr: Arr.map(w.attrs, attrRowOf)
												}
											}
										case "delete":
											return { delete: { Attr: Arr.map(w.attrs, attrRowOf) } }
										case "move":
											return {
												delete: { Attr: [attrRowOf(w.from)] },
												insert: { Attr: [attrRowOf(w.to)] }
											}
										case "restep":
											return { put: { Attr: Arr.map(w.attrs, attrRowOf) } }
										case "relabel":
											return { put: { Owner: Arr.map(w.owners, ownerFact) } }
									}
								})()
								const outcome: ApplyAnswer<WrittenOutcome> = yield* applicationOf(
									db.ctx,
									member(loaded, w.kind)
								)({ params: {}, facts }).pipe(applyAnswerOf)
								if (verdict.kind === "refused") {
									if (outcome._tag !== "InvariantRejected") {
										return assert.fail(
											`${label}: it breaks ${Formatter.format([...verdict.broken])}, so it is invariant-rejected, not ${outcome._tag}`
										)
									}
									const allowed = new Set(Arr.map([...verdict.broken], (b) => lawOf[b]))
									const named = Arr.map(namedLaws(outcome.refused), names.reported)
									switch (outcome.refused.kind) {
										case "every":
											for (const law of named) {
												assert.ok(
													allowed.has(law),
													`${label}: it names ${law}, which it does not break`
												)
											}
											break
										case "some":
											assert.ok(
												Arr.some(named, (law) => allowed.has(law)),
												`${label}: of ${Formatter.format(named)} it names none it breaks`
											)
											break
										case "first":
										case "above":
										case "missing":
											return assert.fail(
												`${label}: a key's or a family's refusal is decided, not ${outcome.refused.kind}`
											)
									}
									const keyNamed = Arr.filter(verdict.keyed, (x) => named.includes(lawOf[x.broken]))
									const witness = outcome.witness
									if (Arr.isReadonlyArrayNonEmpty(keyNamed)) {
										if (witness.kind !== "key") {
											return assert.fail(
												`${label}: a key its stated rows break reports no witness: ${Formatter.format(outcome)}, the rows ${Formatter.format(keyNamed)}`
											)
										}
										assert.ok(
											Arr.some(keyNamed, (x) => {
												const keyed = x.broken === "the owner's key" ? Owner : Attr
												const row: Readonly<Record<string, unknown>> = { ...x.row }
												return (
													witness.relation === keyed.name &&
													deepEquals<unknown>(
														witness.values,
														Rec.fromEntries(
															Arr.map(keyed.primaryKey, (f: string) => [f, row[f]] as const)
														)
													)
												)
											}),
											`${label}: the witness ${Formatter.format(witness)} is the key of a stated row that breaks it`
										)
									} else if (witness.kind === "key") {
										/** Whether the witness is the key of a member the write states of no owner, which breaks the family's
										 * holding reference, deferred, whose second flight names the member by its key. */
										const orphanNamed =
											verdict.broken.has("the family") &&
											witness.relation === Attr.name &&
											Arr.some(verdict.orphans, (x) =>
												deepEquals<unknown>(
													witness.values,
													Rec.fromEntries(Arr.map(Attr.primaryKey, (f) => [f, x[f]] as const))
												)
											)
										assert.ok(
											orphanNamed,
											`${label}: a family's refusal names a member of no owner it states, not ${Formatter.format(witness)}`
										)
									} else {
										assert.equal(
											witness.kind,
											"unreported",
											`${label}: a family's refusal names no row but a member of no owner it states`
										)
									}
								} else {
									assert.equal(outcome._tag, verdict.changed ? "accepted" : "unchanged", label)
								}
								c.noteAll(situationsOf(state, w, verdict))
								state = verdict.kind === "written" ? verdict.next : state
								const owners = yield* tableState(done.installed, Owner)
								unorderedEqual<Readonly<Record<string, unknown>>>(
									owners,
									ownerRowsOf(state),
									`the owners after ${label}`
								)
								const attrs = yield* tableState(done.installed, Attr)
								unorderedEqual<Readonly<Record<string, unknown>>>(
									attrs,
									Arr.map(state.attrs, attrRowOf),
									`the members after ${label}`
								)
							}
						}).pipe(Effect.scoped),
						Substrate,
						s
					)
				).pipe(bounded),
		oracle: {
			kind: "specification",
			name: "the reference fold of each owner's members (test/support/families/fold.ts foldStoredOf) over the README's set of members"
		},
		budget: countedSetBudget,
		kept: [
			{
				token: ReplayToken(
					"test/pg/fin/counted-set.test.ts#aCountedSetKeyedByThreeFieldsAndANameStoresEachOwnersCountAndFoldsOfExactlyTheModelsMembersAfterEveryInsertDeleteMoveAndRefill:-:0.0.0.0.0.0.0.0.0.1.1.1.0.1.0.0.0.2.0.0.0.2.1.0.1.0.0.0"
				),
				reason:
					"a counted member stated again at its stored key with other steps, refused on Attr's primary key with no witness before 283f02952 gated a family's inserts by the probe, the red this property met at its birth (913a3d3a9)",
				since: "2026-11-11"
			}
		],
		kills: [
			{
				file: "packages/engine/src/write/family/statements.ts",
				original:
					"\treturn { ctes: [...(probe?.ctes ?? []), guarded.cte], guards: () => [guarded.guard()] }",
				replacement: "\treturn { ctes: [...(probe?.ctes ?? []), guarded.cte], guards: () => [] }",
				why: "A family's insert reads its candidates through no probe gate, as before 283f02952: a counted member stated again at its stored key is refused by PostgreSQL's 23505 on Attr's primary key with no witness (unreported), where the probe names the stated row's key, the red this property met at its birth (913a3d3a9)."
			}
		]
	})
