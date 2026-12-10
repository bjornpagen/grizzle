/**
 * A migration that converts a column the installation's live publication lists (its column list, the key of a table
 * published by its key) applies, the publication kept, and its decoder's slot reads every change across it.
 *
 * A case installs a version whose login serves a read of Note, keyed by a text, so the installation's live source
 * publishes Note by its key's column (physical/ddl/live.ts publishedTables); makes the live source's slot, as its
 * leader makes it (core/identity.ts liveSlotOf), with pgoutput; writes a note; then drafts and migrates the version
 * whose key's language is wider, which converts the key's column to its new domain in place, PostgreSQL refusing the
 * conversion under the publication's membership (0A000); and writes a note only the new language holds.
 *
 * Oracle: the specification, read off PostgreSQL: the migration applies, its drift check admitting the catalog; the
 * slot stands; the publication still lists Note by its key; and pgoutput, peeking the slot through the publication,
 * decodes both inserts into Note (an Insert message naming Note's relation), the one before the migration and the one
 * after, so no change is lost across it.
 *
 * Box, exhausted: the one conversion.
 */

import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { admittedIdentifier, identifierOf, identity, liveSlotOf } from "#compiler/core/identity.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { login, relation, role, schema } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { workload } from "#compiler/public/workload.ts"
import type { Version } from "#test/support/install-migrate.ts"
import { noDeclarations } from "#test/support/migrate/kit.ts"
import { applyNext, draftNext, installFirst } from "#test/support/pg/closed/codes.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** The version under `name` whose Note is keyed by a text of at most `letters` letters, read by its login's workload,
 * so the live source publishes Note by its key. */
const versionOf = (name: string, letters: 4 | 12): Version => {
	const Note = relation(
		"Note",
		{ id: letters === 4 ? str.regex("^[a-z]{1,4}$") : str.regex("^[a-z]{1,12}$") },
		["id"]
	)
	const base = schema(name, [Note], [])
	const reader = role(base, "reader", { Note }, { writes: {}, contexts: [], scope: {} })
	return {
		schema: base,
		logins: [
			login(base, "desk", [reader], {
				connections: 1000,
				sla: { millis: 600_000 },
				workload: [workload(base, { note: Note })]
			})
		]
	}
}

/** The conversion this property runs: Note's key widened from four letters to twelve. */
const conversions = ["a key's language widened"] as const

/** A migration converting a column its live publication lists applies, and the slot decodes every change across it. */
export const aMigrationConvertingAColumnItsLivePublicationListsAppliesAndItsSlotDecodesEveryChangeAcrossIt =
	property.exhaust(
		finite((source) => source.draw(element(conversions))),
		{
			needs: { substrate: Substrate.fresh(baseSubstrate) },
			situations: conversions,
			check:
				({ substrate }, c: Case<(typeof conversions)[number]>) =>
				(conversion) =>
					Effect.gen(function* () {
						c.note(conversion)
						const s = yield* Substrate
						const { m } = yield* installFirst("published_conversion", (name) => ({
							version: versionOf(name, 4)
						}))
						const source = identifierOf(identity.liveSource(admittedIdentifier<"schema">(m.schema)))
						const slot = liveSlotOf(source, m.database)
						yield* s.admin.query(
							"SELECT pg_catalog.pg_create_logical_replication_slot($1::name, 'pgoutput', false)::text",
							[slot]
						)
						const note = `${quoteIdent(m.schema)}."note"`
						yield* s.admin.query(`INSERT INTO ${note} ("id") VALUES ('ab')`, [])
						const widened = yield* draftNext(
							m,
							m.snapshot,
							versionOf(m.declared, 12),
							m.folders.length + 1,
							noDeclarations
						)
						const applied = yield* Effect.result(applyNext(m, [widened]))
						assert.ok(
							applied._tag === "Success",
							`the conversion applies, its drift check admitting the catalog: ${applied._tag === "Failure" ? applied.failure.message : ""}`
						)
						yield* s.admin.query(`INSERT INTO ${note} ("id") VALUES ('abcdefghij')`, [])
						const published = yield* s.admin.queryValues(
							"SELECT p.attnames::text FROM pg_catalog.pg_publication_tables AS p WHERE p.pubname = $1::text AND p.schemaname = $2::text AND p.tablename = 'note'",
							[source, m.schema]
						)
						assert.deepEqual(published, [["{id}"]], "the publication still lists Note by its key")
						const inserts = yield* s.admin.queryValues(
							"SELECT pg_catalog.count(*)::text FROM pg_catalog.pg_logical_slot_peek_binary_changes($1::name, NULL, NULL, 'proto_version', '4', 'publication_names', $2::text) AS d WHERE pg_catalog.get_byte(d.data, 0) = 73 AND pg_catalog.substring(d.data, 2, 4) = pg_catalog.int4send($3::regclass::oid::int4)",
							[slot, quoteIdent(source), note]
						)
						assert.deepEqual(
							inserts,
							[["2"]],
							"pgoutput decodes both inserts through the publication, before the migration and after"
						)
						yield* s.admin.query("SELECT pg_catalog.pg_drop_replication_slot($1::name)", [slot])
					}).pipe(
						Effect.scoped,
						Effect.provideServiceEffect(
							Substrate,
							Effect.map(substrate, (taken) => taken.substrate)
						)
					),
			oracle: {
				kind: "specification",
				name: "PostgreSQL: the migration applies, the slot stands, the publication lists Note by its key, and pgoutput decodes both inserts"
			},
			box: "Note's key widened from four letters to twelve, under a live publication of Note by its key",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/deploy/diff/diff.ts",
					original: "\t\t\t\tthis.rejoinPublished(v.create)\n",
					replacement: "",
					why: "The key's column is converted under the publication's membership, which PostgreSQL refuses (0A000): the migration cannot apply."
				},
				{
					file: "packages/engine/src/deploy/diff/diff.ts",
					original:
						'\t\t\t\tthis.sql(rejoin, [\n\t\t\t\t\t{\n\t\t\t\t\t\tkind: "alterPublication",\n\t\t\t\t\t\tname: publication.name,\n\t\t\t\t\t\taction: { kind: "addTable", table: published }\n\t\t\t\t\t}\n\t\t\t\t])\n',
					replacement: "",
					why: "Note leaves the publication for the conversion and never rejoins it: the drift check refuses the catalog, and the change after the migration is never decoded."
				}
			]
		}
	)
