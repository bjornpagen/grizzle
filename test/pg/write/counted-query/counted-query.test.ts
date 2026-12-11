/**
 * A counted family's member inserted by a query is written on PostgreSQL 19 with its owner's count drawn in the same
 * statement from the rows the query produces (grizzle-findings row 74, qti-pie Timeback's numbered change): a key's
 * next change numbered from its stored one inside the statement, its tag set `Tags` and each `Tag` keyed by that number,
 * the tags a relation parameter of the call. The owner is written by the numbering query or from an array of the
 * call's facts, closed, its family fixed when it is inserted, or mutable; its tags copy its count or not, a settled copy
 * the statement draws at the count it inserts the set with (ir/fill.ts GroupStart); every relation sits in the unit over
 * its key, which the call borrows at the key it names.
 *
 * Each case seeds each key's first change, number 0, then runs its calls in order, each accepted, and reads every
 * table back. Oracle: specification, a model of the numbered write (counted-query.fixtures.ts numbered): each call
 * stores the change one past its key's last, one tag set at that number whose count is the number of its tags, and
 * those tags; so every owner's count is its members' number, by construction of the one statement that inserts both
 * (write/frontend/compile.ts strataScanned).
 */
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { assertThat, multisetOf } from "@bjornpagen/testing/matcher"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import { memberCalls } from "#adapter/db/handles.ts"
import {
	featuresOf,
	type NumberedFeature,
	numbered,
	numberedFeatures,
	numberedGen
} from "#test/pg/write/counted-query/counted-query.fixtures.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { writeAnswerOf, writeOnce } from "#test/support/calls.ts"
import { bounded } from "#test/support/deadline.ts"
import { Change, CopyingTag, numberedOf, Tag, Tags } from "#test/support/families/numbered.ts"
import { installFullWorld } from "#test/support/installed.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { oneFlight } from "#test/support/one-flight.ts"
import { member, openServedDb } from "#test/support/served-db.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"
import { fullWorld } from "#test/support/worlds.ts"

/** A counted member inserted by a query is stored with its owner's count drawn from it, call after call. */
export const aCountedMemberInsertedByAQueryIsStoredWithItsOwnersCountDrawnFromItCallAfterCall =
	property.explore(numberedGen, {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: numberedFeatures satisfies ReadonlyArray<Reached<NumberedFeature>>,
		budget: { floor: 8, steered: 16 },
		check:
			({ substrate }, k: Case<NumberedFeature>) =>
			(c) =>
				Effect.provideServiceEffect(
					Effect.gen(function* () {
						k.noteAll(featuresOf(c))
						const declared = numberedOf(c.owner, "Numbered")
						const done = yield* installFullWorld(
							declared.schema,
							{ seed: declared.seed(), numbered: declared.changeSet() },
							[],
							{
								ambient: ordinarySession,
								label: "numbered"
							}
						)
						const built = numberedOf(c.owner, done.schema)
						const world = fullWorld(built.schema, {}, [])
						const db = yield* openServedDb(done, world.server.roles.app, {})
						const flight = yield* oneFlight(db.ctx, done.as(world.server))
						const loaded = yield* db.load({ seed: built.seed(), numbered: built.changeSet() })
						const call = (name: "seed" | "numbered", params: unknown, facts: unknown) =>
							writeAnswerOf(
								writeOnce(memberCalls(flight.context, member(loaded, name)))({ params, facts })
							)
						const seeded = yield* call(
							"seed",
							{},
							{
								insert: {
									Change: [
										{ k: "a", seq: 0n },
										{ k: "b", seq: 0n }
									]
								}
							}
						)
						assert.equal(seeded._tag, "accepted", `the seed: ${Formatter.format(seeded)}`)
						const calls = numbered(c.calls)
						for (const [nth, x] of calls.entries()) {
							const answer = yield* call(
								"numbered",
								{ k: x.k, tags: Arr.map(x.tags, (tag) => ({ tag })) },
								c.owner.source === "array"
									? { insert: { Tags: [{ k: x.k, seq: BigInt(x.seq) }] } }
									: {}
							)
							assert.equal(
								answer._tag,
								"accepted",
								`call ${String(nth)}, ${Formatter.format(x)}: ${Formatter.format(answer)}`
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
						const changes = yield* read(
							`SELECT ${names.column(Change, "k")}, ${names.column(Change, "seq")} FROM ${names.table(Change)}`
						)
						const owners = yield* read(
							`SELECT ${names.column(Tags, "k")}, ${names.column(Tags, "seq")}, ${names.column(Tags, "tags")} FROM ${names.table(Tags)}`
						)
						const members = yield* read(
							`SELECT ${names.column(Tag, "k")}, ${names.column(Tag, "seq")}, ${names.column(Tag, "tag")} FROM ${names.table(Tag)}`
						)
						if (c.owner.copies === "count") {
							const copies = yield* read(
								`SELECT ${names.column(CopyingTag, "k")}, ${names.column(CopyingTag, "seq")}, ${names.column(CopyingTag, "tag")}, ${names.column(CopyingTag, "of")} FROM ${names.table(CopyingTag)}`
							)
							assertThat(
								copies,
								multisetOf(
									Arr.flatMap(calls, (x) =>
										Arr.map(
											x.tags,
											(tag) => `${x.k} ${String(x.seq)} ${tag} ${String(x.tags.length)}`
										)
									)
								),
								"each tag copies its set's count, drawn at the count the statement inserts the set with"
							)
						}
						assertThat(
							changes,
							multisetOf(["a 0", "b 0", ...Arr.map(calls, (x) => `${x.k} ${String(x.seq)}`)]),
							"each call stores the change one past its key's last"
						)
						assertThat(
							owners,
							multisetOf(Arr.map(calls, (x) => `${x.k} ${String(x.seq)} ${String(x.tags.length)}`)),
							"each change's tag set counts its tags, drawn in the statement that inserts them"
						)
						assertThat(
							members,
							multisetOf(
								Arr.flatMap(calls, (x) =>
									Arr.map(x.tags, (tag) => `${x.k} ${String(x.seq)} ${tag}`)
								)
							),
							"each change's tags are stored at its number"
						)
					}).pipe(Effect.scoped),
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				).pipe(bounded),
		oracle: {
			kind: "specification",
			name: "the numbered write's model: each call one change past its key's last, its tag set counting its tags"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/ir/fill.ts",
				original: '\t\treturn { kind: "closed", settled }',
				replacement: '\t\treturn { kind: "closed", settled: [] }',
				why: "A closed tag set's tags copy its count from its row as a copy reads any owner column, before the family statement inserts it: the compile refuses, or a tag copies no count its set holds."
			},
			{
				file: "packages/engine/src/write/family/additions.ts",
				original: "\t\t\tfirstNonNull([col(l, column), col(a, columnAt(d.appended, key))])",
				replacement: "\t\t\tfirstNonNull([col(a, columnAt(d.appended, key))])",
				why: "The tag set the family statement inserts keeps count 0 where its tags were appended: the count law refuses the call at its commit, or the tag set counts no tags."
			},
			{
				file: "packages/engine/src/write/frontend/compile.ts",
				original:
					'\t\t\t\t\t(managed(relation.name) || (op === "insert" && foldsOwner(s, relation.name))) &&',
				replacement: "\t\t\t\t\tmanaged(relation.name) &&",
				why: "The tag set is inserted by a statement of its own at count 0: a closed one, never recounted, is refused at the commit."
			}
		]
	})
