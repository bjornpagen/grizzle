/** What the property of revocation.test.ts reads: its shape, its box of races, and a race's run through the serial reference. */

import { defined } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect, String as Str } from "effect"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { int4 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import {
	contained,
	context,
	login,
	mutable,
	on,
	relation,
	role,
	schema,
	unit,
	wholeEntriesOf
} from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { workload } from "#compiler/public/workload.ts"
import type { ParamMap } from "#compiler/types/core/phantom.ts"
import {
	callStatements,
	type InstalledShape,
	type Shape,
	shapeTemplate,
	writeBegin
} from "#test/pg/isolation/support/race.ts"
import { replaceMigrated } from "#test/support/install-migrate.ts"
import { openActors, textOfValue } from "#test/support/schedules/actors.ts"
import {
	every,
	everyRelation,
	exploreEnv,
	relationsFootprint
} from "#test/support/schedules/interleave.ts"
import { type Explained, type RaceTxn, runSerialRace } from "#test/support/schedules/serial.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

const Name = str.regex("^[a-z]{1,8}$")
const CoachOf = relation("CoachOf", { coach: Name, child: Name }, ["coach", "child"])
const Tag = relation("Tag", { t: Name }, ["t"])
const Note = relation("Note", { child: Name, n: int4, tag: Name }, ["child", "n"])
const Session = context("Session", { sub: Name })

/** The coach the race's grant names, the session's subject. */
const kim = "kim"
/** The child kim is granted. */
const ada = "ada"
/** The tag the coach's note names. */
const tagged = "x"

/**
 * The revocation shape under the name `name`: CoachOf grants a coach a child, in the unit Coaching of its coach, and
 * is mutable there; a Note of a child sits in the unit Learner of its child and names a Tag, a relation in no unit that
 * every role only inserts into, by a containment PostgreSQL holds as a foreign key. The role `coach` holds every
 * relation whole, inserts Note, and is scoped to the children its session's coach is granted (Session ⋈ CoachOf), so
 * its member `note`, a Note of the child, number and tag its parameters name, the child read from no member, is held to
 * its claims by a precheck. The role `staff` deletes grants and inserts tags: its member `revoke` deletes the grant its
 * parameters name, `tag` inserts the Tag its parameter names, and `revokeAndTag` does both in one call. Two roles of
 * one login, each served beside the other.
 */
const revocationShape = (name: string): Shape => {
	const base = schema(
		name,
		[CoachOf, Tag, Note],
		[
			unit("Learner", { child: Name }),
			unit("Coaching", { coach: Name }),
			mutable(CoachOf),
			contained(on(Note, "tag"), on(Tag, "t"))
		]
	)
	const coached = query(base).rule((r) => {
		const { sub } = v(Session, "s")
		const { child } = v(CoachOf, "grant")
		return r.match(Session, { sub }).match(CoachOf, { coach: sub, child }).find({ child })
	})
	const coach = role(base, "coach", wholeEntriesOf(base), {
		insert: ["Note"],
		contexts: [Session],
		scope: [coached]
	})
	const staff = role(base, "staff", wholeEntriesOf(base), { write: ["CoachOf"], insert: ["Tag"] })
	const note = ChangeSet.empty(coach).insert(
		coach.relations.Note,
		query(coach).rule((r) =>
			r.find({ child: r.param("child", Name), n: r.param("n", int4), tag: r.param("tag", Name) })
		)
	)
	const revoke = ChangeSet.empty(staff).deleteWhere({
		CoachOf: { coach: param("coach", Name), child: param("child", Name) }
	})
	const tag = ChangeSet.empty(staff).insert(
		staff.relations.Tag,
		query(staff).rule((r) => r.find({ t: r.param("tag", Name) }))
	)
	const revokeAndTag = ChangeSet.empty(staff)
		.deleteWhere({ CoachOf: { coach: param("coach", Name), child: param("child", Name) } })
		.insert(
			staff.relations.Tag,
			query(staff).rule((r) => r.find({ t: r.param("tag", Name) }))
		)
	return {
		schema: base,
		roles: { coach, staff },
		login: login(base, "app", [coach, staff], {
			workload: [workload(coach, { note }), workload(staff, { revoke, tag, revokeAndTag })]
		})
	}
}

/** The revocation shape installed once per member as `grizzle generate` drafts and serves it (race.ts shapeTemplate). */
export const revocationTemplate = shapeTemplate(import.meta, "revocation", revocationShape)

/** What the staff's call does beside the coach's note: revoke kim's grant of ada, insert the note's tag, or both. */
const staffMembers = ["revoke", "tag", "revokeAndTag"] as const
type StaffMember = (typeof staffMembers)[number]

/**
 * A race of two calls, each in a session of its own, from kim's grant of ada stored, the note's tag stored or not: kim's
 * note of ada naming the tag, beside the staff's call.
 */
export interface RevocationRace {
	readonly staff: StaffMember
	readonly tagStored: boolean
}

/** The box, exhausted: the staff's member and whether the tag is stored before the calls. */
export const revocationRaces: Gen<RevocationRace> = (s) => ({
	staff: s.draw(element(staffMembers)),
	tagStored: s.draw(element([false, true] as const))
})

export type RevocationFeature =
	| "a note beside a revocation of its grant and an insert of its tag in one call"
	| "a call that waited for the other's borrow"
	| "a note refused outside its world"
	| "a note refused by its tag's containment"

/** What a race reaches by its calls alone: the revocation and the tag one call, from no tag stored. */
export const raceFeatures = (race: RevocationRace): ReadonlyArray<RevocationFeature> =>
	race.staff === "revokeAndTag" && !race.tagStored
		? ["a note beside a revocation of its grant and an insert of its tag in one call"]
		: []

/**
 * What a run the serial reference explained reached: a step that waited on the other call's lock; the note refused
 * outside its world (42Z01, the claims precheck's refusal) or by its tag's containment, an integrity violation of class
 * 23.
 */
const runFeatures = <A>(explained: Explained<A>): ReadonlyArray<RevocationFeature> => {
	const failed = Arr.flatMap([...explained.ends.values()], (end) =>
		end.kind === "failed" && end.failure._tag === "PgError" ? [end.failure.fields.code] : []
	)
	return [
		...(explained.run.waits.length > 0
			? (["a call that waited for the other's borrow"] as const)
			: []),
		...(Arr.contains(failed, "42Z01") ? (["a note refused outside its world"] as const) : []),
		...(Arr.some(failed, Str.startsWith("23"))
			? (["a note refused by its tag's containment"] as const)
			: [])
	]
}

/** The staff's call as its session sends it. */
const staffParams = (member: StaffMember): ParamMap =>
	member === "revoke"
		? { coach: kim, child: ada }
		: member === "tag"
			? { tag: tagged }
			: { coach: kim, child: ada, tag: tagged }

/**
 * The statement that sets the coach's claims for its transaction alone (set_config's `true`), as a Db's prologue sets
 * them: kim's Session.
 */
const coachClaims = `SELECT pg_catalog.set_config('grizzle.claims', '{"Session":{"sub":"${kim}"}}', true)`

/**
 * Runs `race` over `s` through the one concurrency driver and its serial reference (schedules/serial.ts runSerialRace),
 * each call a direct transaction of a session of its own, logged in as its role's world, begun READ COMMITTED as its
 * served write is (race.ts writeBegin), the coach's claims set for its transaction as its Db's prologue sets them, then
 * its statements as its served write's one flight sends them (race.ts callStatements), then committed; every
 * interleaving of the two from kim's grant of ada stored, and the tag where the race stores it, judged by the calls run
 * alone in an order that respects real time, which must show each call's every answer and leave every relation's rows
 * as the run did. `note` sees what each explained run reached.
 */
export const runRevocation = (
	s: InstalledShape,
	race: RevocationRace,
	note: (f: RevocationFeature) => void
) =>
	Effect.scoped(
		Effect.gen(function* () {
			const substrate = yield* Substrate
			const worldOf = (r: string) => s.installed.world(defined(s.shape.roles[r], r))
			const actors = yield* openActors(substrate, {
				coach: { kind: "raw", as: worldOf("coach") },
				staff: { kind: "raw", as: worldOf("staff") }
			})
			const env = yield* exploreEnv(substrate)
			const noteStatements = yield* callStatements(s, {
				session: "coach",
				role: "coach",
				member: "note",
				input: { kind: "params", params: { child: ada, n: 1, tag: tagged } }
			})
			const staffStatements = yield* callStatements(s, {
				session: "staff",
				role: "staff",
				member: race.staff,
				input: { kind: "params", params: staffParams(race.staff) }
			})
			const coachTxn: RaceTxn<never> = {
				kind: "direct",
				session: "coach",
				begin: writeBegin(s),
				statements: [
					{ sql: coachClaims, footprint: relationsFootprint([]) },
					...Arr.map(noteStatements, (sql) => ({ sql, footprint: everyRelation }))
				],
				end: "commit"
			}
			const staffTxn: RaceTxn<never> = {
				kind: "direct",
				session: "staff",
				begin: writeBegin(s),
				statements: Arr.map(staffStatements, (sql) => ({ sql, footprint: everyRelation })),
				end: "commit"
			}
			const t = s.names
			const state = `SELECT 'CoachOf'::text, ${t.column(CoachOf, "coach")}::text || ',' || ${t.column(CoachOf, "child")}::text FROM ${t.table(CoachOf)} UNION ALL SELECT 'Tag'::text, ${t.column(Tag, "t")}::text FROM ${t.table(Tag)} UNION ALL SELECT 'Note'::text, ${t.column(Note, "child")}::text || ',' || ${t.column(Note, "n")}::text || ',' || ${t.column(Note, "tag")}::text FROM ${t.table(Note)}`
			yield* runSerialRace(
				env,
				{ direct: actors, grizzle: {} },
				{
					name: `revocation: kim's note of ada tagged ${tagged} beside the staff's ${race.staff}, the tag ${race.tagStored ? "stored" : "absent"}`,
					txns: [coachTxn, staffTxn],
					reset: Effect.provideService(
						replaceMigrated(s.installed, {
							CoachOf: [{ coach: kim, child: ada }],
							Tag: race.tagStored ? [{ t: tagged }] : [],
							Note: []
						}),
						Substrate,
						substrate
					),
					state: Effect.map(env.observer.queryValues(state, []), (rows) =>
						Arr.map(rows, (row) => Arr.map(row, textOfValue))
					)
				},
				every,
				(explained) => {
					for (const f of runFeatures(explained)) {
						note(f)
					}
				}
			)
		})
	)
