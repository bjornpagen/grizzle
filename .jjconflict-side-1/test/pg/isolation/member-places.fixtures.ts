/** What the property of member-places.test.ts reads: its schema, its box of races, and a race's run through the serial reference. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect, Formatter } from "effect"
import { openServed } from "#adapter/db/served.ts"
import type { CallError, WriteOutcome } from "#compiler/live/index.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { Logic } from "#compiler/public/compute.ts"
import { accumulated, drawn, int4, int8, natural, place } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import {
	check,
	contained,
	context,
	counted,
	fin,
	fold,
	login,
	Monoid,
	on,
	relation,
	role,
	schema,
	unit
} from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { workload } from "#compiler/public/workload.ts"
import { type WriteAnswer, writeAnswerOf } from "#test/support/calls.ts"
import { bounded } from "#test/support/deadline.ts"
import type { Generated } from "#test/support/install-migrate.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { openActors, textOfValue } from "#test/support/schedules/actors.ts"
import { every, everyRelation } from "#test/support/schedules/interleave.ts"
import { rigIn, rigTemplate } from "#test/support/schedules/rig.ts"
import { type Explained, runSerialRace } from "#test/support/schedules/serial.ts"
import type { SubstrateCase } from "#test/support/substrate/substrate.ts"
import { tokenOf } from "#test/support/worlds.ts"

const Subject = str.regex("^u_[a-z]{1,8}$")

/** A blueprint, the unit its versions sit under. */
const Blueprint = relation("Blueprint", { blueprint: int4 }, ["blueprint"])

/**
 * A blueprint's version, numbered by a place of group blueprint: its frameworks and weights counted, its points the
 * sum of its weights', which must be 100 (metis's Version).
 */
const Version = relation(
	"Version",
	{
		blueprint: int4,
		version: place,
		policy: int4,
		reason: int4,
		by: Subject,
		frameworks: drawn(natural),
		weights: drawn(natural),
		points: accumulated(int8, 0n)
	},
	["blueprint", "version"]
)

/** A framework of a version: its version a reference to its owner's place, stamped with it (metis's VersionFramework). */
const VersionFramework = relation(
	"VersionFramework",
	{ blueprint: int4, version: place, framework: int4, by: Subject },
	["blueprint", "version", "framework"]
)

/** A standard's weight in a version: its version a reference to its owner's place (metis's Weight). */
const Weight = relation(
	"Weight",
	{ blueprint: int4, version: place, standard: int4, points: int8, reason: int4, by: Subject },
	["blueprint", "version", "standard"]
)

const Session = context.claims("Session", { sub: Subject })

/** The subject of the race's first call, and another's. */
const ann = "u_ann"
const bob = "u_bob"

/**
 * The schema under the name `name`, metis's blueprint versions: Blueprint the unit Version, VersionFramework and Weight
 * sit under; Version owning its frameworks and its weights, counted, its points the sum of its weights', 100; each
 * member's version a place reference to its owner's place, carried by its containment into Version. The role `editor`
 * inserts its session subject's versions and their members through the query entries MyVersion, MyVersionFramework and
 * MyWeight, each fixing `by` to the subject; its login `server` serves `stateVersion`, one version with its frameworks
 * and weights in one stratum, as metis's editor states one.
 */
const memberPlaces = (name: string) => {
	const frameworks = counted(
		on(VersionFramework, "blueprint", "version"),
		fin(Version, "frameworks")
	)
	const weights = counted(on(Weight, "blueprint", "version"), fin(Version, "weights"))
	const base = schema(
		name,
		[Blueprint, Version, VersionFramework, Weight],
		[
			unit("Blueprint", { blueprint: int4 }, "keyed"),
			contained(on(Version, "blueprint"), on(Blueprint, "blueprint")),
			frameworks,
			weights,
			fold(
				weights,
				Monoid.sum,
				on(Weight, "blueprint", "version", "points"),
				on(Version, "blueprint", "version", "points")
			),
			check("Hundred", Version, (x) => Logic.eq(x.points, 100n)),
			contained(
				on(VersionFramework, "blueprint", "version", "by"),
				on(Version, "blueprint", "version", "by")
			),
			contained(on(Weight, "blueprint", "version", "by"), on(Version, "blueprint", "version", "by"))
		]
	)
	const myVersion = query(base).rule((r) => {
		const { blueprint, version, policy, reason, by } = v(Version, "v")
		return r
			.match(Session, { sub: by })
			.match(Version, { blueprint, version, policy, reason, by })
			.find({ blueprint, version, policy, reason })
	})
	const myFramework = query(base).rule((r) => {
		const { blueprint, version, framework, by } = v(VersionFramework, "f")
		return r
			.match(Session, { sub: by })
			.match(VersionFramework, { blueprint, version, framework, by })
			.find({ blueprint, version, framework })
	})
	const myWeight = query(base).rule((r) => {
		const { blueprint, version, standard, points, reason, by } = v(Weight, "w")
		return r
			.match(Session, { sub: by })
			.match(Weight, { blueprint, version, standard, points, reason, by })
			.find({ blueprint, version, standard, points, reason })
	})
	const editor = role(
		base,
		"editor",
		{ MyVersion: myVersion, MyVersionFramework: myFramework, MyWeight: myWeight },
		{
			writes: { MyVersion: "insert", MyVersionFramework: "insert", MyWeight: "insert" },
			contexts: [Session],
			scope: {}
		}
	)
	const mine = editor.relations
	return {
		schema: base,
		editor,
		server: login(base, "server", [editor], {
			connections: 1000,
			sla: { millis: 600_000 },
			workload: [
				workload(editor, {
					stateVersion: ChangeSet.empty(editor)
						.insert(mine.MyVersion, [])
						.insert(mine.MyVersionFramework, [])
						.insert(mine.MyWeight, [])
				})
			]
		})
	}
}

/** The schema's installation made once per member (support/schedules/rig.ts rigTemplate), which each case's seat holds. */
export const memberPlacesRig = rigTemplate(import.meta, "memberplaces", memberPlaces)

/** The call racing ann's stateVersion at blueprint 1: bob's or ann's again in a session of its own, at `blueprint`. */
interface MemberRace {
	readonly as: "bob" | "ann again"
	readonly blueprint: number
}

/** The box, exhausted: the rival's subject and blueprint. */
export const memberRaces: Gen<MemberRace> = (source) =>
	source.draw(
		element([
			{ as: "bob", blueprint: 1 },
			{ as: "ann again", blueprint: 1 },
			{ as: "bob", blueprint: 2 }
		] as const)
	)

export type MemberFeature =
	| "two versions of one blueprint numbered one after the other, each with its own members"
	| "versions of two blueprints each numbered 0"

/** A call's answer: its outcome, or the refusal it ended with. */
type Answer = WriteAnswer<WriteOutcome<unknown, string>>

/**
 * Runs `race` over a case's clone of the rig through the one concurrency driver and its serial reference
 * (schedules/serial.ts runSerialRace): ann's stateVersion at blueprint 1 and its rival's, each a served Db's, called
 * again after each transient refusal; every interleaving of the two, judged by the calls run alone in an order that
 * respects real time, which must show each call's answer and leave every version, framework and weight the run did, so
 * each version is one past its blueprint's greatest in commit order and its members stand at it. Each call states one
 * version, two frameworks and two weights of 60 and 40 points. `note` sees what each explained run reached.
 */
export const runMemberRace = (
	taken: SubstrateCase<Generated>,
	race: MemberRace,
	note: (f: MemberFeature) => void
) =>
	Effect.scoped(
		Effect.gen(function* () {
			const rig = yield* rigIn(taken, memberPlaces)
			const names = namesOf(rig.installed)
			yield* rig.owner([
				`INSERT INTO ${names.table(Blueprint)} (${names.column(Blueprint, "blueprint")}) VALUES (1), (2)`
			])
			const editor = rig.served.roles.editor
			const writerAs = (session: string, sub: string) =>
				rig.servedWriter(
					session,
					(context) =>
						openServed(editor, { token: tokenOf({ sub }) }).pipe(Effect.provideContext(context)),
					(db) =>
						writeAnswerOf(
							db.workload.stateVersion.once({
								params: {},
								facts: { insert: { MyVersion: [], MyVersionFramework: [], MyWeight: [] } }
							})
						).pipe(bounded)
				)
			const callOf = (
				writer: Effect.Success<ReturnType<typeof writerAs>>,
				blueprint: number
			): Effect.Effect<Answer, CallError> =>
				writeAnswerOf(
					writer.db.workload.stateVersion.once({
						params: {},
						facts: {
							insert: {
								MyVersion: [{ blueprint, policy: 1, reason: 7 }],
								MyVersionFramework: [
									{ blueprint, framework: 10 },
									{ blueprint, framework: 11 }
								],
								MyWeight: [
									{ blueprint, standard: 20, points: 60n, reason: 7 },
									{ blueprint, standard: 21, points: 40n, reason: 7 }
								]
							}
						}
					})
				).pipe(bounded)
			const annWriter = yield* writerAs("ann", ann)
			const rivalWriter = yield* writerAs("rival", race.as === "bob" ? bob : ann)
			const direct = yield* openActors(taken.substrate, {})
			/** The rows of a relation as text, its name first, then the columns `columns`. */
			const rows = (relation: string, table: string, columns: ReadonlyArray<string>) =>
				`SELECT '${relation}' || ':' || ${Arr.join(
					Arr.map(columns, (c) => `${c}::text`),
					" || ',' || "
				)} FROM ${table}`
			const state = Arr.join(
				[
					rows(
						"Version",
						names.table(Version),
						Arr.map(
							["blueprint", "version", "by", "frameworks", "weights", "points"] as const,
							(f) => names.column(Version, f)
						)
					),
					rows(
						"VersionFramework",
						names.table(VersionFramework),
						Arr.map(["blueprint", "version", "framework", "by"] as const, (f) =>
							names.column(VersionFramework, f)
						)
					),
					rows(
						"Weight",
						names.table(Weight),
						Arr.map(["blueprint", "version", "standard", "points", "by"] as const, (f) =>
							names.column(Weight, f)
						)
					)
				],
				" UNION ALL "
			)
			yield* runSerialRace(
				rig.env,
				{ direct, grizzle: { ann: annWriter.actor, rival: rivalWriter.actor } },
				{
					name: `ann's stateVersion at blueprint 1 beside ${race.as}'s at blueprint ${race.blueprint}`,
					txns: [
						{
							kind: "grizzle",
							session: "ann",
							label: "ann's version",
							call: callOf(annWriter, 1),
							footprint: everyRelation
						},
						{
							kind: "grizzle",
							session: "rival",
							label: `${race.as}'s version`,
							call: callOf(rivalWriter, race.blueprint),
							footprint: everyRelation
						}
					],
					reset: rig.replace([
						`INSERT INTO ${names.table(Blueprint)} (${names.column(Blueprint, "blueprint")}) VALUES (1), (2)`
					]),
					state: Effect.map(rig.env.observer.queryValues(state, []), (found) =>
						Arr.map(found, (row) => Arr.map(row, textOfValue))
					)
				},
				every,
				(explained) => {
					for (const f of runFeatures(race, explained)) {
						note(f)
					}
				}
			)
		})
	)

/** What one explained run of `race` reached, asserting both calls were accepted. */
const runFeatures = (
	race: MemberRace,
	explained: Explained<Answer>
): ReadonlyArray<MemberFeature> => {
	for (const session of ["ann", "rival"]) {
		const end = explained.ends.get(session)
		if (end?.kind !== "answered" || end.retried.answered._tag !== "accepted") {
			return assert.fail(`${session}'s stateVersion was accepted: ${Formatter.format(end)}`)
		}
	}
	return [
		race.blueprint === 1
			? "two versions of one blueprint numbered one after the other, each with its own members"
			: "versions of two blueprints each numbered 0"
	]
}
