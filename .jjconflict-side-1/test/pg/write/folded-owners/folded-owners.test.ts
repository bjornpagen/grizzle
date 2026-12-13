import { assert } from "@bjornpagen/testing/assert"
/**
 * A counted family's members inserted by a query beside an owner its stratum puts from an array, inserts nesting a
 * sequence, or nests under another insert are written on PostgreSQL 19 with the owner's count drawn in the statement
 * that appends them (write/frontend/compile.ts strataScanned `folded`). The shapes (test/support/families/folded.ts):
 * `put`, a mutable tag set put from an array beside its tags, at a key no set holds or at one an earlier call stored;
 * `nesting`, a tag set inserted nesting its notes beside its tags; `nested`, a document nesting its nodes beside each
 * node's attributes. Each case runs its calls in order, each accepted or changing nothing, and reads every owner back.
 *
 * Oracle: specification, a model of each shape's calls: a tag set counts every tag any call stated of it and its notes,
 * a node every attribute stated of it, each count drawn in the statement that inserts the members, so a set or node
 * stored by an earlier call is recounted, and one the call writes is inserted with its count.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { array, type Gen, int } from "@bjornpagen/testing/gen"
import { assertThat, multisetOf } from "@bjornpagen/testing/matcher"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import { memberCalls } from "#adapter/db/handles.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { writeAnswerOf, writeOnce } from "#test/support/calls.ts"
import { bounded } from "#test/support/deadline.ts"
import {
	Doc,
	type FoldedShape,
	foldedOf,
	foldedShapeGen,
	Node,
	TagSet
} from "#test/support/families/folded.ts"
import { installFullWorld } from "#test/support/installed.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { oneFlight } from "#test/support/one-flight.ts"
import { member, openServedDb } from "#test/support/served-db.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"
import { fullWorld } from "#test/support/worlds.ts"

/** One call: each owner it writes, by its key's number (a set's `seq`, a document's id), with its members' names (a
 * set's tags, or a node's attributes by node) and, for a nesting set, its notes' count. */
interface FoldedCall {
	readonly owners: ReadonlyArray<{
		readonly at: number
		readonly members: ReadonlyArray<ReadonlyArray<number>>
	}>
}

interface FoldedCase {
	readonly shape: FoldedShape
	readonly calls: ReadonlyArray<FoldedCall>
}

type FoldedFeature =
	| `shape ${FoldedShape}`
	| "an owner written by two calls"
	| "an owner with no member"

const foldedFeatures: Arr.NonEmptyReadonlyArray<FoldedFeature> = [
	"shape put",
	"shape nesting",
	"shape nested",
	"an owner written by two calls",
	"an owner with no member"
]

/** A case: a shape and one to three calls, each writing one or two owners of three keys, each with zero to two
 * members in each of one or two groups (a set's one group of tags, a document's nodes). */
const foldedGen: Gen<FoldedCase> = (source) => {
	const shape = source.draw(foldedShapeGen)
	return {
		shape,
		calls: source.draw(
			array(
				(s) => ({
					owners: Arr.dedupeWith(
						s.draw(
							array(
								(o) => ({
									at: o.draw(int(0, 2)),
									members: o.draw(
										array(array(int(0, 2), { min: 0, max: 2 }), {
											min: 1,
											max: shape === "nested" ? 2 : 1
										})
									)
								}),
								{ min: 1, max: 2 }
							)
						),
						(a, b) => a.at === b.at
					)
				}),
				{ min: 1, max: 3 }
			)
		)
	}
}

/** The calls whose owners a call may write: a set put again is one owner, a nesting set or a document is inserted once
 * by its first call alone, a later call's insert of it an exact repeat only where it states it alike, so each later
 * call writes the keys no earlier call wrote. */
const effective = (c: FoldedCase): ReadonlyArray<FoldedCall> =>
	c.shape === "put"
		? c.calls
		: Arr.map(c.calls, (call, i) => ({
				owners: Arr.filter(
					call.owners,
					(o) =>
						!Arr.some(c.calls.slice(0, i), (earlier) =>
							Arr.some(earlier.owners, (e) => e.at === o.at)
						)
				)
			}))

const featuresOf = (c: FoldedCase): ReadonlyArray<FoldedFeature> => {
	const calls = effective(c)
	const written = Arr.flatMap(calls, (call) => Arr.map(call.owners, (o) => o.at))
	return [
		`shape ${c.shape}`,
		...(Arr.dedupe(written).length < written.length
			? (["an owner written by two calls"] as const)
			: []),
		...(Arr.some(calls, (call) =>
			Arr.some(call.owners, (o) => Arr.every(o.members, (m) => m.length === 0))
		)
			? (["an owner with no member"] as const)
			: [])
	]
}

const keyOf = (at: number): string => `k${String(at)}`

/** An owner put, nesting a sequence or nested beside a query's appends is stored with its count drawn from them. */
export const anOwnerPutNestingASequenceOrNestedBesideAQuerysAppendsIsStoredWithItsCountDrawnFromThem =
	property.explore(foldedGen, {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: foldedFeatures satisfies ReadonlyArray<Reached<FoldedFeature>>,
		budget: { floor: 8, steered: 16 },
		check:
			({ substrate }, k: Case<FoldedFeature>) =>
			(c) =>
				Effect.provideServiceEffect(
					Effect.gen(function* () {
						k.noteAll(featuresOf(c))
						const declared = foldedOf(c.shape, "Folded")
						const done = yield* installFullWorld(
							declared.schema,
							{ folded: declared.changeSet() },
							[],
							{ ambient: ordinarySession, label: "folded" }
						)
						const built = foldedOf(c.shape, done.schema)
						const world = fullWorld(built.schema, {}, [])
						const db = yield* openServedDb(done, world.server.roles.app, {})
						const flight = yield* oneFlight(db.ctx, done.as(world.server))
						const loaded = yield* db.load({ folded: built.changeSet() })
						const calls = effective(c)
						for (const [nth, call] of calls.entries()) {
							const params =
								c.shape === "nested"
									? {
											attrs: Arr.flatMap(call.owners, (o) =>
												Arr.flatMap(o.members, (names, at) =>
													Arr.map(names, (name) => ({
														doc: keyOf(o.at),
														at: BigInt(at),
														name: BigInt(name)
													}))
												)
											)
										}
									: {
											tags: Arr.flatMap(call.owners, (o) =>
												Arr.map(Arr.flatten(o.members), (tag) => ({
													k: "a",
													seq: BigInt(o.at),
													tag: keyOf(tag)
												}))
											)
										}
							const facts =
								c.shape === "put"
									? {
											put: { TagSet: Arr.map(call.owners, (o) => ({ k: "a", seq: BigInt(o.at) })) }
										}
									: c.shape === "nesting"
										? {
												insert: {
													TagSet: Arr.map(call.owners, (o) => ({
														k: "a",
														seq: BigInt(o.at),
														notes: Array.from({ length: o.at }, (_, n) => ({ text: keyOf(n) }))
													}))
												}
											}
										: {
												insert: {
													Doc: Arr.map(call.owners, (o) => ({
														id: keyOf(o.at),
														nodes: Arr.map(o.members, () => ({}))
													}))
												}
											}
							const answer = yield* writeAnswerOf(
								writeOnce(memberCalls(flight.context, member(loaded, "folded")))({ params, facts })
							)
							assert.ok(
								answer._tag === "accepted" || answer._tag === "unchanged",
								`call ${String(nth)}, ${Formatter.format(call)}: ${Formatter.format(answer)}`
							)
						}
						const names = namesOf(done)
						const s = yield* Substrate
						const read = (sql: string) =>
							Effect.map(s.admin.queryValues(sql, []), (rows) =>
								Arr.map(rows, (row) =>
									Arr.join(
										Arr.map(row, (cell) => String(cell)),
										" "
									)
								)
							)
						/** Each owner's members across every call that stated them, a set (rule 0). */
						const membersAt = (at: number, group: number): ReadonlyArray<number> =>
							Arr.dedupe(
								Arr.flatMap(calls, (call) =>
									Arr.flatMap(call.owners, (o) => (o.at === at ? (o.members[group] ?? []) : []))
								)
							)
						const owners = Arr.dedupe(
							Arr.flatMap(calls, (call) => Arr.map(call.owners, (o) => o.at))
						)
						if (c.shape === "nested") {
							const nodes = yield* read(
								`SELECT ${names.column(Node, "doc")}, ${names.column(Node, "at")}, ${names.column(Node, "attrs")} FROM ${names.table(Node)}`
							)
							assertThat(
								nodes,
								multisetOf(
									Arr.flatMap(calls, (call) =>
										Arr.flatMap(call.owners, (o) =>
											Arr.map(
												o.members,
												(names, at) =>
													`${keyOf(o.at)} ${String(at)} ${String(Arr.dedupe(names).length)}`
											)
										)
									)
								),
								"each node counts its attributes, drawn in the statement that appends them"
							)
							const docs = yield* read(
								`SELECT ${names.column(Doc, "id")}, ${names.column(Doc, "nodes")} FROM ${names.table(Doc)}`
							)
							assert.equal(docs.length, owners.length, "each document stored once")
							return
						}
						const sets = yield* read(
							`SELECT ${names.column(TagSet, "seq")}, ${names.column(TagSet, "tags")}, ${names.column(TagSet, "notes")} FROM ${names.table(TagSet)}`
						)
						assertThat(
							sets,
							multisetOf(
								Arr.map(
									owners,
									(at) =>
										`${String(at)} ${String(membersAt(at, 0).length)} ${String(c.shape === "nesting" ? at : 0)}`
								)
							),
							"each tag set counts every tag stated of it and its notes, drawn in the statement that appends them"
						)
					}).pipe(Effect.scoped),
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				).pipe(bounded),
		oracle: {
			kind: "specification",
			name: "each shape's model: an owner counts every member any call stated of it, drawn where they are appended"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/family/additions.ts",
				original: "\t\t\tfirstNonNull([col(l, column), col(a, columnAt(d.appended, key))])",
				replacement: "\t\t\tfirstNonNull([col(a, columnAt(d.appended, key))])",
				why: "A node the family statement inserts from its nested rows keeps the walk's count 0 where its attributes were appended."
			}
		]
	})
