/**
 * A statement that reads one world view more than once reads each read past the first through an instance of its own,
 * which the installation creates beside the view: the binding gives the `k`-th read of a world view whose body holds
 * levels of its own in one statement the view's `k`-th instance, bound under that instance's view scope, so every level
 * PostgreSQL plans of it is named apart from the others' (planner.c choose_plan_name) and the advice targets each
 * (sql/bind.ts Binder `#world`, Law 3), and the installation creates, for each world view, as many instances as the
 * workload's statements read it at most (program/workload/compile.ts servedWorldViews, physical/ddl/roles.ts
 * InstalledRole `instances`), each behind the barrier its view stands behind, which the installed-catalog checker the
 * template's install runs judges (test/support/catalog/installed.ts), each named within PostgreSQL's 63 bytes by
 * construction, hashed (core/identity.ts roleViewInstance). Where every read went through the view, a statement reading
 * it twice planned two levels under one name, and the second read's relations went unadvised.
 *
 * Box: world-instances.fixtures.ts, a reader whose entries, Seen and one of PostgreSQL's longest name, are a union of
 * two rules over Note and Pin, and its login's five programs, reading Seen at a document twice, three times, and
 * attached to itself, writing a note at a second document of each place of Seen at the first, reading Seen twice, and
 * reading the long-named entry twice, over no place at the document, places of one source, and places both hold.
 *
 * Oracle: specification, Seen's places at the document restated (`seenAt`): each program's rows are their pairs,
 * triples, and each place with every place attached, and the second document's pairs once copy wrote it; and the
 * reader's installed instances, three, the most any one statement reads each entry past its first, each named within
 * 63 bytes.
 *
 * Features: no place at the document; places of one source; places both sources hold.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Option, Order, Result } from "effect"
import { memberCalls } from "#adapter/db/handles.ts"
import { maxIdentifierBytes } from "#compiler/core/identity.ts"
import { isRecord } from "#compiler/core/record.ts"
import {
	builtOf,
	copiedTo,
	doc,
	factsOf,
	type InstancesCase,
	instancesGen,
	instancesTemplate,
	seenAt
} from "#test/pg/physical/world-instances.fixtures.ts"
import { readOnce, writeOnce } from "#test/support/calls.ts"
import { loadMigrated } from "#test/support/install-migrate.ts"
import { member, withServedDb } from "#test/support/served-db.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

const utf8 = new TextEncoder()

/** A decoded row's integer field `field`, or a failure naming the row. */
const field = (row: unknown, name: string): number => {
	const value = isRecord(row) ? row[name] : undefined
	return typeof value === "number"
		? value
		: assert.fail(`a row's ${name}: ${Formatter.format(row)}`)
}

/** Each tuple of `places` of length `n`, in order. */
const tuplesOf = (places: ReadonlyArray<number>, n: number): ReadonlyArray<ReadonlyArray<number>> =>
	n === 0 ? [[]] : Arr.flatMap(tuplesOf(places, n - 1), (t) => Arr.map(places, (p) => [...t, p]))

/** Each tuple of `places` of length `n`, as text. */
const tuples = (places: ReadonlyArray<number>, n: number): ReadonlyArray<string> =>
	Arr.map(tuplesOf(places, n), (t) => Arr.join(Arr.map(t, String), ","))

/** A statement that reads a world view more than once reads each read past its first through an instance of its own. */
export const aStatementReadingAWorldViewMoreThanOnceReadsEachReadPastItsFirstThroughAnInstanceOfItsOwn =
	property.exhaust(finite(instancesGen), {
		needs: Substrate.oneOf({ instances: instancesTemplate }, Substrate.fresh),
		situations: [
			"no place at the document",
			"places of one source",
			"places both sources hold"
		] satisfies ReadonlyArray<Reached<InstancesCase["kind"]>>,
		check: (templates, k: Case<InstancesCase["kind"]>) => (c: InstancesCase) =>
			Effect.scoped(
				Effect.gen(function* () {
					const taken = yield* templates.instances
					yield* Effect.provideService(
						Effect.gen(function* () {
							const installed = taken.value.installed
							const at = Formatter.format(c)
							const reader = Option.getOrThrowWith(
								Option.flatMap(
									Arr.findFirst(installed.installation.worlds, (l) => l.name === "server"),
									(l) => Arr.findFirst(l.roles, (r) => r.name === "reader")
								),
								() => new Error("the installation names no reader")
							)
							assert.equal(
								Arr.dedupe(Arr.map(reader.instances, (i) => `${i.schema}.${i.name}`)).length,
								3,
								`${at}: the reader's installation holds two instances of Seen past the view and one of the long-named entry's, the most one statement reads each past its first, each its own (${Formatter.format(reader.instances)})`
							)
							assert.deepEqual(
								Arr.filter(
									reader.instances,
									(i) => utf8.encode(i.name).length > maxIdentifierBytes
								),
								[],
								`${at}: every instance is named within PostgreSQL's ${maxIdentifierBytes} bytes, the long-named entry's whose view takes all of them among them`
							)
							const built = builtOf(installed.declared)
							yield* loadMigrated(installed, factsOf(c))
							yield* withServedDb(
								installed,
								built.login.roles.reader,
								{},
								({ ctx: db, loadWithTables }) =>
									Effect.gen(function* () {
										const loaded = yield* loadWithTables(built.programs)
										/** The rows the read `name` answers at the document `of`. */
										const read = (
											name: "pairs" | "triples" | "attached" | "longPairs",
											of: number
										) =>
											Effect.flatMap(
												Effect.result(
													readOnce(memberCalls(db, member(loaded.members, name)))({
														params: { doc: of },
														facts: {}
													})
												),
												(answered) =>
													Result.isFailure(answered)
														? Effect.sync(() =>
																assert.fail(
																	`${at}: ${name} reads Seen: ${Formatter.format(answered.failure)}`
																)
															)
														: Effect.succeed(answered.success)
											)
										const places = seenAt(c)
										const pairs = yield* read("pairs", doc)
										assert.deepEqual(
											Arr.sort(
												Arr.map(pairs, (row) => `${field(row, "a")},${field(row, "b")}`),
												Order.String
											),
											Arr.sort(tuples(places, 2), Order.String),
											`${at}: pairs reads each two places of Seen at the document`
										)
										const triples = yield* read("triples", doc)
										assert.deepEqual(
											Arr.sort(
												Arr.map(
													triples,
													(row) => `${field(row, "a")},${field(row, "b")},${field(row, "c")}`
												),
												Order.String
											),
											Arr.sort(tuples(places, 3), Order.String),
											`${at}: triples reads each three places of Seen at the document`
										)
										const attached = yield* read("attached", doc)
										assert.deepEqual(
											Arr.sort(
												Arr.map(attached, (row) => {
													const held = isRecord(row) ? row["places"] : undefined
													const others = Arr.isArray(held)
														? Arr.sort(
																Arr.map(held, (p) => field(p, "other")),
																Order.Number
															)
														: assert.fail(`${at}: a row's places: ${Formatter.format(row)}`)
													return `${field(row, "k")}:${Arr.join(Arr.map(others, String), ",")}`
												}),
												Order.String
											),
											Arr.sort(
												Arr.map(places, (p) => `${p}:${Arr.join(Arr.map(places, String), ",")}`),
												Order.String
											),
											`${at}: attached reads each place of Seen at the document with every place of it attached`
										)
										const copied = yield* Effect.result(
											writeOnce(memberCalls(db, member(loaded.members, "copy")))({
												params: { doc, to: copiedTo },
												facts: {}
											})
										)
										if (Result.isFailure(copied)) {
											return assert.fail(
												`${at}: copy writes from Seen: ${Formatter.format(copied.failure)}`
											)
										}
										const longPairs = yield* read("longPairs", doc)
										assert.deepEqual(
											Arr.sort(
												Arr.map(longPairs, (row) => `${field(row, "a")},${field(row, "b")}`),
												Order.String
											),
											Arr.sort(tuples(places, 2), Order.String),
											`${at}: longPairs reads each two places of the long-named entry at the document through its instance`
										)
										const copiedPairs = yield* read("pairs", copiedTo)
										assert.deepEqual(
											Arr.sort(
												Arr.map(copiedPairs, (row) => `${field(row, "a")},${field(row, "b")}`),
												Order.String
											),
											Arr.sort(tuples(places, 2), Order.String),
											`${at}: copy wrote a note at document ${copiedTo} of each place of Seen at the document`
										)
									})
							)
							k.note(c.kind)
						}),
						Substrate,
						taken.substrate
					)
				})
			),
		oracle: {
			kind: "specification",
			name: "Seen's places at the document restated: each program's pairs, triples and attached places, and the reader's two installed instances"
		},
		box: "a reader whose query entry Seen is a union of two rules, read twice, three times and attached to itself in one statement, and written from twice, over no place at the document, places of one source and places both hold",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/core/identity.ts",
				original: "\t\t\thashed\n\t\t),\n\t/** A level's schema of the whole views",
				replacement:
					"\t\t\treadable(view.identifier + String.fromCharCode(95, 95) + String(k))\n\t\t),\n\t/** A level's schema of the whole views",
				why: "An instance named readable past its view's name, `<view>__<k>`: the long-named entry's view takes PostgreSQL's 63 bytes, its instance 66, which PostgreSQL cuts short and the structural audit refuses (REDS9's isolation-claims, segment_…_charlie__2)."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\tif (k === 1) {\n",
				replacement: "\t\tif (k >= 1) {\n",
				why: "One instance per view: each read of Seen in a statement goes through the view itself, its body's levels planned again under the names its first read's hold, which PostgreSQL names apart from every target of the advice, an internal compiler error at generate (Law 3)."
			},
			{
				file: "packages/engine/src/physical/ddl/roles.ts",
				original:
					"\t\t\tfor (let k = 2; instances.has(nameKey(world.binding.instance(k).name)); k += 1) {\n",
				replacement:
					"\t\t\tfor (let k = 2; k < 3 && instances.has(nameKey(world.binding.instance(k).name)); k += 1) {\n",
				why: "The installation creates one instance of Seen past the view where triples reads it through two: the reader's installation holds one, and triples' statement reads a view no installation created."
			}
		]
	})
