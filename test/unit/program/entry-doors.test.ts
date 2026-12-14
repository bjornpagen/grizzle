/**
 * The public entry points that read a builder's value admit only what a builder made, and refuse every other value a
 * JavaScript caller can pass as a typed refusal, never a raw TypeError and never an answer: schemaNameOf takes a schema
 * schema(...) or schema.extend built (program/names.ts), constraintNamesOf's lookup a check
 * law of its schema (program/laws.ts), rowText a query the builder made (program/text.ts). records(...) reads its
 * owner, owner key and options once, and the value it builds holds what it read, so a caller's later change to them
 * changes nothing the records hold (program/records.ts).
 *
 * The space: each door with a value drawn live and wild (lsw), a live value its builder's, a wild one anything
 * JavaScript can pass; and, exhausted, each forgery the doors must not admit: a record naming a check's relation and
 * name with no kind, and a records' owner key or owner changed after the build. Oracle: the doors' documented
 * rules, restated here.
 */
import { assert, defined } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Drawn, drawnFeature, lsw, passed, WILD_KINDS } from "@bjornpagen/testing/lsw"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Record as Rec, Result } from "effect"
import { toResult } from "#adapter/engine.ts"
import { isCompileError } from "#compiler/core/errors.ts"
import { isRecord } from "#compiler/core/record.ts"
import { constraintNamesOf, lawsOf } from "#compiler/program/laws.ts"
import { schemaNameOf } from "#compiler/program/names.ts"
import { rowTextOver } from "#compiler/program/text.ts"
import { Logic } from "#compiler/public/compute.ts"
import { int4, natural } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { check, records, relation, schema } from "#compiler/public/schema.ts"
import { testKey } from "#test/support/kernel/key.ts"

const Item = relation("Item", { id: int4, n: int4 }, ["id"])
const Positive = check("Positive", Item, (r) => Logic.gt(r.n, 0))
const Doors = schema("EntryDoors", [Item], [Positive])
const items = query(Doors).rule((r) => {
	const { id, n } = v(Item, "item")
	return r.match(Item, { id, n }).find({ id, n })
})

/** The one check law the schema states, as lawsOf lists it. */
const positive = (() => {
	const [law] = Arr.flatMap(lawsOf(Doors), (l) => (l.law.kind === "check" ? [l.law] : []))
	return defined(law, "the check the schema states")
})()

/** The doors, each by the value its builder made. */
const doors = ["schemaNameOf", "constraintNameOf", "rowText"] as const
type Door = (typeof doors)[number]

/** What a door answers a value with: a name or a text reader, or a CompileError of a reason, or a raw throw. */
type Answer =
	| { readonly kind: "answered" }
	| { readonly kind: "refused"; readonly tag: string }
	| { readonly kind: "thrown" }

const answerOf = (run: () => unknown): Answer => {
	const outcome = Result.try(run)
	if (Result.isFailure(outcome)) {
		return isCompileError(outcome.failure)
			? { kind: "refused", tag: outcome.failure.reason._tag }
			: { kind: "thrown" }
	}
	return { kind: "answered" }
}

/** Each door's call on a value a JavaScript caller passes. */
const opened: { readonly [D in Door]: (value: unknown) => Answer } = {
	schemaNameOf: (value) =>
		answerOf((): unknown => Reflect.apply(schemaNameOf, undefined, [value, testKey])),
	constraintNameOf: (value) =>
		answerOf((): unknown => Reflect.apply(constraintNamesOf(Doors), undefined, [value])),
	rowText: (value) => {
		const outcome = Result.try((): unknown =>
			Reflect.apply(rowTextOver, undefined, [value, toResult])
		)
		if (Result.isFailure(outcome)) {
			return isCompileError(outcome.failure)
				? { kind: "refused", tag: outcome.failure.reason._tag }
				: { kind: "thrown" }
		}
		const read = outcome.success
		return isRecord(read) && read["ok"] === false && isCompileError(read["error"])
			? { kind: "refused", tag: read["error"].reason._tag }
			: { kind: "answered" }
	}
}

/** Each door's live value: the schema, the schema's check, the query. */
const liveOf: { readonly [D in Door]: Gen<unknown> } = {
	schemaNameOf: () => Doors,
	constraintNameOf: () => positive,
	rowText: () => items
}

type DoorFeature = `${Door} live` | `${Door} wild`

/** A door's case: the door and a value drawn live or wild for it. */
const doorCases: Gen<{
	readonly door: Door
	readonly drawn: Drawn<unknown, never>
}> = (source) => {
	const door = source.draw(element(doors))
	return {
		door,
		drawn: source.draw(lsw<unknown>({ live: liveOf[door], stale: Option.none(), wild: WILD_KINDS }))
	}
}

/** Each door admits its builder's value and refuses every other value as a MalformedDescription, never a TypeError. */
export const eachEntryDoorAdmitsItsBuildersValueAndRefusesEveryOtherValueAsAMalformedDescription =
	property.explore(doorCases, {
		needs: {},
		situations: Arr.flatMap(doors, (door): ReadonlyArray<DoorFeature> => [
			`${door} live`,
			`${door} wild`
		]) satisfies ReadonlyArray<Reached<DoorFeature>>,
		check: (_, k: Case<DoorFeature>) => (c) =>
			Effect.sync(() => {
				const feature = drawnFeature(c.drawn)
				k.note(c.drawn.kind === "live" ? `${c.door} live` : `${c.door} wild`)
				const answer = opened[c.door](passed(c.drawn))
				if (c.drawn.kind === "live") {
					assert.deepEqual(answer, { kind: "answered" }, `${c.door} answers its builder's value`)
					return
				}
				assert.deepEqual(
					answer,
					{ kind: "refused", tag: "MalformedDescription" },
					`${c.door} refuses ${feature} as a MalformedDescription`
				)
			}),
		oracle: {
			kind: "specification",
			name: "schemaNameOf, constraintNamesOf's lookup and rowText take their builders' values and refuse every other one as MalformedDescription"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/text.ts",
				original:
					"\tconst state = queryState(query)\n\tif (state === undefined) {\n\t\treturn Result.err(undecodable())\n\t}\n\tconst form = query.rows.form",
				replacement:
					"\tconst form = query.rows.form\n\tconst state = queryState(query)\n\tif (state === undefined) {\n\t\treturn Result.err(undecodable())\n\t}",
				why: "rowText reads a value's rows before its query state, as it did: a wild value is a raw TypeError, never MalformedDescription."
			}
		]
	})

/** A forgery a door must not admit: a check's relation and name with no kind, or a records' input changed after it. */
const forgeries = [
	"a check's relation and name, no kind",
	"an owner key pushed to",
	"an owner field added"
] as const
type Forgery = (typeof forgeries)[number]

/** No door admits a forged check, and records hold the owner and owner key they read, whatever the caller does later. */
export const noDoorAdmitsAForgedCheckAndRecordsHoldTheOwnerAndKeyTheyRead = property.exhaust(
	finite((source): Forgery => source.draw(element(forgeries))),
	{
		box: "each forgery: a check's relation and name with no kind, a records' owner key pushed to after its build, and its owner given a field after it",
		needs: {},
		situations: forgeries satisfies ReadonlyArray<Reached<Forgery>>,
		check: (_, k: Case<Forgery>) => (forgery) =>
			Effect.sync(() => {
				k.note(forgery)
				switch (forgery) {
					case "a check's relation and name, no kind": {
						const forged = { relation: positive.relation, name: positive.name }
						assert.deepEqual(
							opened.constraintNameOf(forged),
							{ kind: "refused", tag: "MalformedDescription" },
							"a record naming a check's relation and name is no check"
						)
						return
					}
					case "an owner key pushed to":
					case "an owner field added": {
						const ownerKey: Array<"at"> = ["at"]
						const owner: Record<string, unknown> = { at: natural }
						const found: unknown = Reflect.apply(records, undefined, [
							"Found",
							items,
							owner,
							ownerKey
						])
						if (!isRecord(found) || !isRecord(found["owner"])) {
							return assert.fail("records build a records value")
						}
						if (forgery === "an owner key pushed to") {
							ownerKey.push("at")
						} else {
							owner["late"] = natural
						}
						assert.deepEqual(
							found["ownerKey"],
							["at"],
							`records hold the owner key they read: ${forgery}`
						)
						assert.ok(
							!Rec.has(found["owner"], "late"),
							`records hold the owner they read: ${forgery}`
						)
						return
					}
				}
			}),
		oracle: {
			kind: "specification",
			name: "a check is a law of kind check; records read their inputs once and hold what they read"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/records.ts",
				original: "\t\townerKey: admitted.key,",
				replacement: "\t\townerKey: ownerKey,",
				why: "records hold the caller's own owner key list, as they did: the caller's later push shows through."
			}
		]
	}
)
