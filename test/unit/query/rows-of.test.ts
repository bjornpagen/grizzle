/**
 * rowsOf(S, relations) is, for each relation under its key, the query of every fact of it: the rule a caller writes,
 * `query(S).rule((r) => { const row = v(R, "row"); return r.match(R, row).find(row) })`, its Description that rule's,
 * so its SQL, served statements and records are too.
 *
 * - **Property:** over every relation of the query builder's example schemas, rowsOf's query of it, read alone and
 *   among all of its schema's relations, has the Description of the hand-written whole-row rule. Oracle: that rule,
 *   a second implementation.
 *
 * Features: a relation read alone and among its schema's others; a relation of each example schema.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { query, rowsOf, v } from "#compiler/public/query.ts"
import {
	Booking,
	descOf,
	Document,
	DocumentCurrent,
	DocumentEmbedding,
	Preference,
	Schedule,
	SearchSchema,
	Settings
} from "#test/support/unit/query/fixtures.ts"

type RowsFeature =
	| "read alone"
	| "read among its schema's others"
	| "Settings"
	| "Schedule"
	| "SearchSchema"

/** Each example relation, by its schema, with the record of that schema's relations rowsOf reads together. */
const relations = [
	{ schema: "Settings", relation: "Preference" },
	{ schema: "Schedule", relation: "Booking" },
	{ schema: "SearchSchema", relation: "Document" },
	{ schema: "SearchSchema", relation: "DocumentCurrent" },
	{ schema: "SearchSchema", relation: "DocumentEmbedding" }
] as const

/** The Descriptions of rowsOf's query of the relation, alone and among its schema's others, and of the hand-written rule. */
const descriptions = (
	cell: (typeof relations)[number]
): { readonly alone: unknown; readonly among: unknown; readonly written: unknown } => {
	switch (cell.relation) {
		case "Preference":
			return {
				alone: descOf(rowsOf(Settings, { Preference }).Preference),
				among: descOf(rowsOf(Settings, { Preference, Again: Preference }).Preference),
				written: descOf(
					query(Settings).rule((r) => {
						const row = v(Preference, "row")
						return r.match(Preference, row).find(row)
					})
				)
			}
		case "Booking":
			return {
				alone: descOf(rowsOf(Schedule, { Booking }).Booking),
				among: descOf(rowsOf(Schedule, { Booking, Again: Booking }).Booking),
				written: descOf(
					query(Schedule).rule((r) => {
						const row = v(Booking, "row")
						return r.match(Booking, row).find(row)
					})
				)
			}
		case "Document":
			return {
				alone: descOf(rowsOf(SearchSchema, { Document }).Document),
				among: descOf(
					rowsOf(SearchSchema, { Document, DocumentCurrent, DocumentEmbedding }).Document
				),
				written: descOf(
					query(SearchSchema).rule((r) => {
						const row = v(Document, "row")
						return r.match(Document, row).find(row)
					})
				)
			}
		case "DocumentCurrent":
			return {
				alone: descOf(rowsOf(SearchSchema, { DocumentCurrent }).DocumentCurrent),
				among: descOf(
					rowsOf(SearchSchema, { Document, DocumentCurrent, DocumentEmbedding }).DocumentCurrent
				),
				written: descOf(
					query(SearchSchema).rule((r) => {
						const row = v(DocumentCurrent, "row")
						return r.match(DocumentCurrent, row).find(row)
					})
				)
			}
		case "DocumentEmbedding":
			return {
				alone: descOf(rowsOf(SearchSchema, { DocumentEmbedding }).DocumentEmbedding),
				among: descOf(
					rowsOf(SearchSchema, { Document, DocumentCurrent, DocumentEmbedding }).DocumentEmbedding
				),
				written: descOf(
					query(SearchSchema).rule((r) => {
						const row = v(DocumentEmbedding, "row")
						return r.match(DocumentEmbedding, row).find(row)
					})
				)
			}
	}
}

/** rowsOf's query of a relation is the hand-written rule of every fact of it, read alone or among others. */
export const rowsOfsQueryOfARelationIsTheHandWrittenRuleOfEveryFactOfItReadAloneOrAmongOthers =
	property.exhaust(
		finite((source) => source.draw(element(relations))),
		{
			needs: {},
			situations: [
				"read alone",
				"read among its schema's others",
				"Settings",
				"Schedule",
				"SearchSchema"
			] satisfies ReadonlyArray<Reached<RowsFeature>>,
			check: (_, c: Case<RowsFeature>) => (cell) =>
				Effect.sync(() => {
					const { alone, among, written } = descriptions(cell)
					assert.deepEqual(alone, written)
					c.note("read alone")
					assert.deepEqual(among, written)
					c.note("read among its schema's others")
					c.note(cell.schema)
				}),
			oracle: { kind: "second-implementation", name: "the hand-written whole-row rule" },
			box: "every relation of the query builder's example schemas",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/query/build/query.ts",
					original: "\t\t\t\t\treturn match(relation, row).find(row)\n",
					replacement:
						"\t\t\t\t\treturn match(relation, row).find(Object.fromEntries(Object.entries(row).slice(1)))\n",
					why: "rowsOf's query drops its relation's first field, so its records are no fact of the relation and its Description is no whole-row rule's."
				}
			]
		}
	)
