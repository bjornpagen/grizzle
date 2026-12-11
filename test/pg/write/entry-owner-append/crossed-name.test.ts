/**
 * An owner inserted through a query entry one of whose fields is named as another field of its target than the one it
 * binds is stored as the entry states it beside its family's appends in one stratum: every member's copy of the owner's
 * field and every column its family draws are read at the field the entry's field binds, never at the target's field
 * of the entry's field's name. The entry's facts are stated in its own words (insert/input.ts entryInput), and every
 * reading of what an owner's sources hold is in its target's, resolved once where the two meet: an owner copy's
 * (write/frontend/compile.ts rowsOf `heldColumns`, copySource) and the host's fresh fill (runtime/write/bind.ts
 * freshOwners), which writes back only the counts and ends the slot carries beside the entry's fields, in the target's
 * words (binding.ts OwnerSlot `family`). Before, the fill wrote back every field of a fact whose name was a column it
 * draws, so Tallied's `many`, binding Holder's `by`, was taken for Holder's generated `many`, and `by` was stored as
 * the count (a defect). Labelled's `tag`, binding Owner's `note`, is read as Owner's `note`, the copy reading the owner
 * its entry's fill writes; the case holds it.
 *
 * The box: the mutable Owner(o, tag, note) owning a counted family of Member, each copying its owner's `tag`, inserted
 * through Labelled, whose `tag` binds `note` and `label` binds `tag`; and the immutable Holder(h, by) owning a counted
 * family of Item, its generated `many` its count, inserted through Tallied, whose `many` binds `by`
 * (crossed-name.fixtures.ts); each beside two of its family's members, in one stratum.
 *
 * Oracle: specification, docs/access.md ("Writing through a role": a query entry's columns come straight from one
 * table; "An entry over a family's owner writes the owner as a write of the table does"): the stored owner holds each
 * field the entry states at the field it binds, its count its members', and each member the owner's `tag`.
 */
import { assert, unorderedEqual } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Option, Record as Rec, Result } from "effect"
import { Db } from "#adapter/public/db.ts"
import {
	type Crossed,
	crossedAt,
	crossedGen,
	crossedTemplate,
	labelledOwner,
	memberIds,
	talliedHolder
} from "#test/pg/write/entry-owner-append/crossed-name.fixtures.ts"
import { writeAnswerOf } from "#test/support/calls.ts"
import { bounded } from "#test/support/deadline.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { servedFixture } from "#test/support/served-db.ts"
import { ownerSession, Substrate } from "#test/support/substrate/substrate.ts"
import { withLayer } from "#test/support/with-layer.ts"

type Feature = `the entry's field named as ${Crossed}`

/** An owner inserted through an entry field named as another field of its target is stored as the entry states it. */
export const anOwnerInsertedThroughAnEntryFieldNamedAsAnotherFieldOfItsTargetIsStoredAsTheEntryStatesIt =
	property.exhaust(finite(crossedGen), {
		needs: { crossed: Substrate.fresh(crossedTemplate) },
		situations: [
			"the entry's field named as a copied field",
			"the entry's field named as a drawn field"
		] satisfies ReadonlyArray<Feature>,
		check:
			({ crossed }, k: Case<Feature>) =>
			(c) =>
				crossed.pipe(
					Effect.flatMap((taken) =>
						Effect.provideService(
							Effect.gen(function* () {
								const m = taken.value
								const at = crossedAt(m.declared)
								const s = yield* Substrate
								const reader = yield* s.session({ ...ownerSession(), label: "crossed owner" })
								const names = namesOf(m)
								const served = yield* servedFixture(m, at.login)
								const members = Arr.map(memberIds, (id) => ({ id, o: 1 }))
								const items = Arr.map(memberIds, (id) => ({ id, h: 1 }))
								const applied = yield* Effect.gen(function* () {
									if (c === "a copied field") {
										const db = yield* Db.open(served.login.roles.copier, {})
										return yield* db.workload.copied
											.once({
												params: {},
												facts: { insert: { Labelled: [labelledOwner], Member: members } }
											})
											.pipe(
												Effect.tap((outcome) =>
													Effect.sync(() => {
														if (outcome._tag !== "accepted") {
															return
														}
														/** Keyed by the stored relations: the entry's Labelled counts as Owner, its target. */
														const written = ["Member", "Owner"] satisfies ReadonlyArray<
															keyof typeof outcome.counts
														>
														unorderedEqual(
															Rec.keys(outcome.counts),
															written,
															"the counts, under each stored relation written"
														)
														assert.deepEqual(
															outcome.counts.Member,
															{ added: BigInt(memberIds.length), deleted: 0n, put: 0n },
															"every member added"
														)
													})
												),
												writeAnswerOf,
												Effect.result
											)
									}
									const db = yield* Db.open(served.login.roles.drawer, {})
									return yield* db.workload.drawn
										.once({
											params: {},
											facts: { insert: { Tallied: [talliedHolder], Item: items } }
										})
										.pipe(
											Effect.tap((outcome) =>
												Effect.sync(() => {
													if (outcome._tag !== "accepted") {
														return
													}
													/** Keyed by the stored relations: the entry's Tallied counts as Holder, its target. */
													const written = ["Holder", "Item"] satisfies ReadonlyArray<
														keyof typeof outcome.counts
													>
													unorderedEqual(
														Rec.keys(outcome.counts),
														written,
														"the counts, under each stored relation written"
													)
													assert.deepEqual(
														outcome.counts.Item,
														{ added: BigInt(memberIds.length), deleted: 0n, put: 0n },
														"every member added"
													)
												})
											),
											writeAnswerOf,
											Effect.result
										)
								}).pipe(withLayer(served.layer))
								k.note(`the entry's field named as ${c}`)
								if (Result.isFailure(applied)) {
									return assert.fail(
										`${Formatter.format(c)}: the call failed with ${applied.failure._tag}: ${applied.failure.message}`
									)
								}
								const outcome = applied.success
								if (outcome._tag !== "accepted") {
									return assert.fail(
										`${Formatter.format(c)}: its outcome, ${Formatter.format(outcome)}`
									)
								}
								const owner = c === "a copied field" ? at.Owner.name : at.Holder.name
								assert.deepEqual(
									Rec.get(outcome.counts, owner),
									Option.some({ added: 1n, deleted: 0n, put: 0n }),
									`${Formatter.format(c)}: the owner the write inserted, whatever its members' recount rewrote after, counts added against the state before the write`
								)
								/** The rows of `table` at `columns`, by their first, each value as its text. */
								const rows = (table: string, columns: ReadonlyArray<string>) =>
									Effect.map(
										reader.values(`SELECT ${Arr.join(columns, ", ")} FROM ${table} ORDER BY 1`, []),
										(read) => Arr.map(read, (r) => Arr.map(r, String))
									)
								if (c === "a copied field") {
									const owners = yield* rows(
										names.table(at.Owner),
										Arr.map(["o", "tag", "note", "members"] as const, (f) =>
											names.column(at.Owner, f)
										)
									)
									assert.deepEqual(
										owners,
										[
											Arr.map([1, labelledOwner.label, labelledOwner.tag, memberIds.length], String)
										],
										`${Formatter.format(c)}: the stored owner holds each field the entry states at the field it binds, its count its members'`
									)
									const copies = yield* rows(
										names.table(at.Member),
										Arr.map(["id", "o", "tag"] as const, (f) => names.column(at.Member, f))
									)
									assert.deepEqual(
										copies,
										Arr.map(memberIds, (id) => Arr.map([id, 1, labelledOwner.label], String)),
										`${Formatter.format(c)}: every member copies its owner's tag`
									)
									return
								}
								const holders = yield* rows(
									names.table(at.Holder),
									Arr.map(["h", "by", "items", "many"] as const, (f) => names.column(at.Holder, f))
								)
								assert.deepEqual(
									holders,
									[Arr.map([1, talliedHolder.many, memberIds.length, memberIds.length], String)],
									`${Formatter.format(c)}: the stored owner holds the stated by, its count and many its members'`
								)
							}),
							Substrate,
							taken.substrate
						)
					),
					Effect.scoped,
					bounded
				),
		oracle: {
			kind: "specification",
			name: "a query entry's columns come straight from one table, and an entry over a family's owner writes the owner as a write of the table does (docs/access.md \"Writing through a role\")"
		},
		box: "the mutable Owner copied by its counted family's Members, inserted through Labelled naming `note` `tag` and `tag` `label`; the immutable Holder whose generated `many` is its count, inserted through Tallied naming `by` `many`; each beside two members, in one stratum",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/runtime/write/net.ts",
				original:
					'\t\tswitch (weight > 0 && created.get(value.key) !== undefined ? "insert" : value.tag) {\n',
				replacement: "\t\tswitch (value.tag) {\n",
				why: "A key the write made present counts under its last change's tag, so Owner, inserted through Labelled and rewritten by its members' recount, counts under the recount's put, never added."
			},
			{
				file: "packages/engine/src/write/program/decide.ts",
				original:
					"\t\t\t\t\t? [{ slot: input.slot.slot, stated: g.facts.stated, family: input.slot.input.family }]\n",
				replacement:
					"\t\t\t\t\t? [{ slot: input.slot.slot, stated: g.facts.stated, family: input.slot.heading }]\n",
				why: "The fill writes back every field the slot carries, the entry's own among them by their names: Tallied's `many`, binding Holder's `by`, is taken for Holder's generated `many`, and `by` is stored as the count."
			},
			{
				file: "packages/engine/src/runtime/write/bind.ts",
				original:
					"\t\t\t\t\tconst drawnColumns = carried.map(\n\t\t\t\t\t\t([name, at]) => [name, at, Array.from<unknown>({ length: current.count })] as const\n\t\t\t\t\t)\n",
				replacement:
					"\t\t\t\t\tconst drawnColumns = [...current.columns.keys()].flatMap((name) => { const at = drawnAt.get(fieldColumnKey({ name })); return at === undefined ? [] : [[name, at, Array.from<unknown>({ length: current.count })] as const] })\n",
				why: "The fill writes back each field of a fact by its name, as it did before: Tallied's `many`, binding Holder's `by`, meets Holder's generated `many`, and `by` is stored as the count."
			}
		]
	})
