/**
 * A variant no stored field holds, made in a query's head by the rules of a union, one rule per arm, is a result like
 * a stored variant field's: installed, its composite and its domain, served, and decoded as its tagged union. qti-pie's
 * states: an attempt pending or processed with its completion status; an item's save submitted at its instant, posted
 * or left at its default; and pantry's XML declaration, none, of no encoding or of a named one, an arm of a refined
 * text no stored field holds.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Layer } from "effect"
import { Db } from "#adapter/public/db.ts"
import {
	type HeadsDrawn,
	Heads,
	headsGen,
	headsInstall,
	headsTemplate
} from "#test/pg/fields/variant-heads.fixtures.ts"
import { listedRows, writeAnswerOf } from "#test/support/calls.ts"
import { openedIn } from "#test/support/pg/reads/support.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** What a case notes it reached. */
type HeadFeature =
	| "an attempt pending"
	| "an attempt processed"
	| "a save submitted"
	| "a save posted"
	| "a save at its default"
	| "a document of no declaration"
	| "an encoding undeclared"
	| "an encoding named"

/** Each attempt's processing and each item's save read back as the arm its rows state, with that arm's fields. */
export const aVariantMadeInAUnionsHeadIsServedAndDecoded = property.explore(headsGen, {
	needs: { fixture: Substrate.fresh(headsTemplate) },
	situations: [
		"an attempt pending",
		"an attempt processed",
		"a save submitted",
		"a save posted",
		"a save at its default",
		"a document of no declaration",
		"an encoding undeclared",
		"an encoding named"
	] satisfies ReadonlyArray<Reached<HeadFeature>>,
	check:
		({ fixture }, c: Case<HeadFeature>) =>
		(d: HeadsDrawn) =>
			Effect.flatMap(fixture, (taken) =>
				Effect.gen(function* () {
					const o = yield* openedIn(Heads, {}, headsInstall, taken)
					yield* Effect.gen(function* () {
						const db = yield* Db.open(o.served.login.roles.app, {})
						const ids = (n: number) => Array.from({ length: n }, (_, i) => i)
						const outcome = yield* writeAnswerOf(
							db.workload.write.once({
								params: {},
								facts: {
									insert: {
										Attempt: Arr.map(ids(d.attempts.length), (attempt) => ({ attempt })),
										Processed: Arr.flatMap(d.attempts, (a, attempt) =>
											a.tag === "processed"
												? [{ attempt, completionStatus: a.completionStatus }]
												: []
										),
										Item: Arr.map(ids(d.saves.length), (item) => ({ item })),
										Submitted: Arr.flatMap(d.saves, (s, item) =>
											s.tag === "submitted" ? [{ item, values: s.values }] : []
										),
										Posted: Arr.flatMap(d.saves, (s, item) =>
											s.tag === "posted" ? [{ item }] : []
										),
										Document: Arr.map(ids(d.declarations.length), (document) => ({ document })),
										Declared: Arr.flatMap(d.declarations, (x, document) =>
											x.tag === "undeclared" ? [{ document }] : []
										),
										Encoded: Arr.flatMap(d.declarations, (x, document) =>
											x.tag === "named" ? [{ document }] : []
										)
									}
								}
							})
						)
						assert.equal(outcome._tag, "accepted", "every attempt and save is written")
						const processing = yield* listedRows(
							db.workload.processing.once({ params: {}, facts: {} })
						)
						assert.deepEqual(
							Arr.map(processing, (row) => [row.attempt, row.state]),
							Arr.map(d.attempts, (a, attempt) => [attempt, a]),
							"each attempt reads back as its arm: pending, or processed with its status"
						)
						const saves = yield* listedRows(db.workload.saves.once({ params: {}, facts: {} }))
						assert.deepEqual(
							Arr.map(saves, (row) => [
								row.item,
								row.save.tag === "submitted"
									? { tag: row.save.tag, values: row.save.values }
									: { tag: row.save.tag }
							]),
							Arr.map(d.saves, (s, item) => [item, s]),
							"each save reads back as its arm, a submission with its values"
						)
						for (const row of saves) {
							if (row.save.tag === "submitted") {
								assert.ok(
									typeof row.save.at === "bigint",
									"a submission's instant decodes as an Instant"
								)
							}
						}
						const declarations = yield* listedRows(
							db.workload.declarations.once({ params: {}, facts: {} })
						)
						assert.deepEqual(
							Arr.map(declarations, (row) => [row.document, row.declaration]),
							Arr.map(d.declarations, (x, document) => [document, x]),
							"each declaration reads back as its arm, a named one with its encoding's name"
						)
						for (const x of d.declarations) {
							c.note(
								x.tag === "none"
									? "a document of no declaration"
									: x.tag === "named"
										? "an encoding named"
										: "an encoding undeclared"
							)
						}
						for (const a of d.attempts) {
							c.note(a.tag === "pending" ? "an attempt pending" : "an attempt processed")
						}
						for (const s of d.saves) {
							c.note(
								s.tag === "submitted"
									? "a save submitted"
									: s.tag === "posted"
										? "a save posted"
										: "a save at its default"
							)
						}
					}).pipe(
						(body) =>
							o.served.layer.pipe(
								Layer.build,
								Effect.flatMap((context) => Effect.provideContext(body, context))
							),
						Effect.scoped
					)
				}).pipe(Effect.scoped, Effect.provideService(Substrate, taken.substrate))
			),
	oracle: { kind: "second-implementation", name: "the states written" },
	kept: [],
	kills: [
		{
			file: "packages/engine/src/schema/own.ts",
			original: "\t\t\tfor (const v of schema.variants ?? []) {\n",
			replacement: "\t\t\tfor (const v of schema.variants?.slice(0, 0) ?? []) {\n",
			why: "Ownership owns no variant a level lists, as when it owned only those a stored field holds: the queries' made values name a variant no level of the schema owns, refused where they are compiled, so no read is served."
		},
		{
			file: "packages/engine/src/analysis/schema.ts",
			original: "\t\t\t\tthis.#listedVariant(d, loc)\n",
			replacement:
				"\t\t\t\tfor (const arm of d.arms) {\n\t\t\t\t\tfor (const f of arm.fields) {\n\t\t\t\t\t\tcarried(f.desc)\n\t\t\t\t\t}\n\t\t\t\t}\n",
			why: "A query's variant is walked as a descriptor it carries, its arms' fields among them: the save's submitted arm holds an instant, refused as a value a caller states, though the query makes it of an instant its rule read."
		},
		{
			file: "packages/engine/src/physical/install/plan.ts",
			original: "\t\t...variantTypes,\n\t\t...persistentTerms.flatMap(",
			replacement: "\t\t...persistentTerms.flatMap(",
			why: "The installation plans no text domain for a listed variant's arm that no stored field or served program types a value by: Remark's written arm holds a refined text its domain's CHECK casts to a text domain the installation lacks, refused as an uninstalled domain, so no case opens."
		}
	]
})
