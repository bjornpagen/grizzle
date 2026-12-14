/**
 * indexesOf (packages/grizzle/src/adapter/public/compile.ts, deploy/snapshot/served.ts snapshotIndexes): over the JSON
 * value of a snapshot.json generate writes, it names each index the installation holds under the relation whose table
 * holds it and the index's name, with exactly the reasons the snapshot's manifest records for it
 * and its key columns in the order its statement lists them, each mapped through the relation's fields.
 *
 * The box, exhausted: a relation R declared at the root or at a level over it, with or without a candidate key over two
 * of its fields, with no containment out of it, a containment of a field in another relation's key, or one out of R's
 * rows a selection picks, which the law model carries in a law column, beside a key over that side, and with or
 * without a stored derived relation over R in a level above, R in a unit of its id, whose table is uniquely indexed on
 * the key it proves. The oracle is the manifest
 * itself, read apart from the derived facts: each index object, a created or a derived relation's unique index by its
 * CREATE INDEX's key list, a primary key's and a unique key's by its constraint as its table's CREATE TABLE declares it
 * or its own ALTER TABLE adds it (its identity read by physical/obligations/graph.ts parseIdent, the manifest's one
 * reader of an identity), with the reasons it records, under the relation the snapshot's theory records for that table
 * (an ordinary one at its level's schema, a stored derived one by its table's identifier); each key column a field where the theory records one at that column, the fixture's derived
 * relation's table columns being its fields' own names, and otherwise a law column with the laws its manifest object
 * records; each with a B-tree's direction, or unordered for a range key's GiST, an index whose kind is unordered.
 * The same snapshot.json recording another format, the format before this grizzle's under the same shape, is refused
 * by its format before any member of it is read (ArtifactFormat).
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { assertThat, setOf } from "@bjornpagen/testing/matcher"
import { type Case as CaseOf, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { readSnapshot } from "#adapter/boundary/snapshot.ts"
import { type SnapshotIndexKey, indexesOf } from "#adapter/public/compile.ts"
import { artifactFormat, recordShapes } from "#compiler/core/format-version.ts"
import { formatKey } from "#compiler/core/format.ts"
import {
	derivedOf,
	finishSnapshot,
	reportOf,
	targetState,
	writeSnapshot
} from "#compiler/deploy/snapshot/build.ts"
import { lawChecks } from "#compiler/deploy/snapshot/violation.ts"
import { firstCodebook } from "#compiler/ir/codes.ts"
import { completeInstallOptions } from "#compiler/physical/complete.ts"
import { own, rostersOf } from "#compiler/schema/own.ts"
import { schemaDescOf } from "#compiler/schema/schema.ts"
import { refused, succeeded } from "#test/support/assert.ts"
import { fixtureInstallation } from "#test/support/compile.ts"
import { testKey } from "#test/support/kernel/key.ts"
import { snapshotJson } from "#test/support/snapshot-json.ts"
import {
	caseGen,
	type Compared,
	type Feature,
	lawColumnLaws,
	manifestIndexes,
	type Projected,
	relationAt,
	schemaOf
} from "#test/unit/deploy/indexes-of.fixtures.ts"

/** IndexesOf names each index's reasons and key columns, in order and mapped through its relation's fields, as the snapshot's manifest records them. */
export const indexesOfNamesEachIndexsReasonsAndKeyColumnsInOrderAndMappedThroughItsRelationsFieldsAsTheSnapshotsManifestRecordsThem =
	property.exhaust(finite(caseGen), {
		needs: {},
		situations: [
			"a level",
			"a key of two columns",
			"a referencing index",
			"a law column",
			"a derived key"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, k: CaseOf<Feature>) => (c) =>
			Effect.sync(() => {
				const owned = succeeded(own(defined(schemaDescOf(schemaOf(c)), "the case's description")))
				const installation = succeeded(
					fixtureInstallation(
						owned,
						completeInstallOptions(
							owned,
							testKey,
							[],
							[],
							firstCodebook(rostersOf(owned)),
							"pinned"
						)
					)
				)
				const content = succeeded(
					targetState({
						installation,
						checks: lawChecks(installation)
					})
				)
				const snapshot = succeeded(finishSnapshot(content))
				const files = succeeded(
					writeSnapshot({
						snapshot,
						derived: derivedOf(installation),
						report: reportOf(installation)
					})
				)
				const read = succeeded(readSnapshot(files)).snapshot
				const laws = lawColumnLaws(content)
				const expected = Arr.map(manifestIndexes(content), (index): Compared => {
					const r = relationAt(read, index.schema, index.table)
					return {
						relation: r.name,
						name: index.name,
						columns: Arr.map(index.keys, (key): Projected => {
							const field = r.fields.get(key.column)
							return field === undefined
								? {
										kind: "law",
										laws: defined(
											laws.get(`${index.schema}.${index.table}.${key.column}`),
											`the law column ${key.column}`
										),
										direction: key.direction
									}
								: { kind: "field", field, direction: key.direction }
						}),
						reasons: index.reasons
					}
				})
				const indexes = succeeded(indexesOf(snapshotJson(files.snapshot)))
				const actual = Arr.flatMap([...indexes], ([relationName, named]) =>
					Arr.map([...named], ([name, index]): Compared => {
						const projected = (
							key: SnapshotIndexKey,
							direction: Projected["direction"]
						): Projected => {
							switch (key.kind) {
								case "field":
									return { kind: "field", field: key.field, direction }
								case "law":
									return { kind: "law", laws: key.laws, direction }
								case "suffix":
									return { kind: key.kind, direction }
								case "computed":
									return assert.fail(
										`the computed key ${key.text}, which no drawn schema's read asks`
									)
							}
						}
						return {
							relation: relationName,
							name,
							columns:
								index.kind === "ordered"
									? Arr.map(index.keys, (key) => projected(key, key.direction))
									: Arr.map(index.keys, (key) => projected(key, "unordered")),
							reasons: index.reasons
						}
					})
				)
				assertThat(actual, setOf(expected), "each index's columns and reasons")
				refused(
					indexesOf({
						...snapshotJson(files.snapshot),
						[formatKey]: `${artifactFormat - 1}:${recordShapes.snapshot}`
					}),
					"ArtifactFormat",
					"the snapshot.json recording the format before this grizzle's"
				)
				if (c.placement === "level") {
					k.note("a level")
				}
				if (c.keyed) {
					k.note("a key of two columns")
				}
				if (c.containment === "whole") {
					k.note("a referencing index")
				}
				if (Arr.some(actual, (i) => Arr.some(i.columns, (col) => col.kind === "law"))) {
					k.note("a law column")
				}
				if (c.derived) {
					k.note("a derived key")
				}
			}),
		oracle: {
			kind: "second-implementation",
			name: "the manifest's index objects, their reasons and their statements' key columns, each under the relation the theory records for its table and mapped through its fields"
		},
		box: "R at the root or a level, with or without a two-column candidate key, no containment, a whole one or a selected one out of it, and with or without a stored derived relation over it",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/deploy/snapshot/served.ts",
				original: "\tResult.map(decodedSnapshot(json), ({ derived }) => {\n",
				replacement:
					"\tResult.map(Result.map(servedDerived(trusted<ServedJson>(json).derived), (derived) => ({ derived })), ({ derived }) => {\n",
				why: "The indexes are read off the snapshot's derived facts with no format gate: a snapshot.json of another format is read as this grizzle's."
			},
			{
				file: "packages/engine/src/deploy/snapshot/build.ts",
				original:
					"\t\t\t\t\t\tkeys: mapNonEmpty(keys, (k) => ({ ...keyOf(k.column), direction: k.dir })),\n\t\t\t\t\t\treasons: recorded\n",
				replacement:
					"\t\t\t\t\t\tkeys: mapNonEmpty(keys, (k) => ({ ...keyOf(k.column), direction: k.dir })),\n\t\t\t\t\t\treasons: recorded.slice(0, 1)\n",
				why: "The derived facts record each ordered index with its first reason alone."
			},
			{
				file: "packages/engine/src/deploy/snapshot/build.ts",
				original:
					"\t\t\t\t\t\tkeys: mapNonEmpty(keys, (k) => ({ ...keyOf(k.column), direction: k.dir })),\n",
				replacement:
					"\t\t\t\t\t\tkeys: mapNonEmpty(keys, (k) => ({ ...keyOf(k.column), direction: k.dir })).toReversed(),\n",
				why: "An ordered index's keys are recorded in reverse order."
			}
		]
	})
