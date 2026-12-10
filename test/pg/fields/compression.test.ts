/**
 * The TOAST compression of an installed column on PostgreSQL 19 (sql/ast.ts ColumnCompression): the schema states it,
 * never the server. Over a relation holding a field of each stored type, the plain ones (int2, int4, int8, float4,
 * float8, money, bool, uuid, date, a domain over int4) and the ones PostgreSQL may compress (numeric, inet, cidr, bytea,
 * a SHA-256 digest, a text, a domain over a text), installed through its first migration:
 *
 * - every column of the relations' tables is lz4 exactly where its type is one PostgreSQL may compress, its
 *   typstorage main or extended, and default ('\0') everywhere else, where PostgreSQL refuses a COMPRESSION clause;
 * - a document written by a session whose default_toast_compression is pglz, or lz4, a server's setting grizzle does
 *   not choose, is stored compressed by lz4 (pg_column_compression), the column's own method.
 *
 * Oracle: PostgreSQL's catalog, each column's attcompression beside its type's typstorage, and pg_column_compression of
 * the stored value.
 *
 * Features: a session of each default.
 */

import { isNonEmpty } from "@bjornpagen/grizzle-text/base/nonempty"
import { assert, defined, unorderedEqual } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, String as Str } from "effect"
import { quoteIdent, quoteString } from "#compiler/core/text.ts"
import type { SqlStatement } from "#compiler/sql/ast.ts"
import { printObjectName } from "#compiler/sql/print.ts"
import {
	compressedTemplate,
	Doc,
	judgedTemplate,
	Kinds,
	type SessionDefault,
	sessionDefaults,
	space
} from "#test/pg/fields/compression.fixtures.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** Each live column of the table $1: its name, whether it is lz4, and whether its type is one PostgreSQL may
 * compress. */
const columns = `SELECT a.attname::text, (a.attcompression = 'l')::text, (t.typstorage IN ('m', 'x'))::text
	FROM pg_catalog.pg_attribute a
	JOIN pg_catalog.pg_type t ON t.oid = a.atttypid
	WHERE a.attrelid = $1::pg_catalog.regclass AND a.attnum > 0 AND NOT a.attisdropped
	ORDER BY a.attnum`

/** A canonical XML document of some kilobytes, whose repeats any compression shrinks: past the TOAST threshold. */
const document = `<items>${Str.repeat(200)("<item kind='choice' id='a'>a canonical XML element</item>")}</items>`

/** Every column of the installation is lz4 exactly where its type is compressible, and a document a session of either
 * default writes is stored compressed by lz4. */
export const aColumnOfACompressibleTypeIsLz4AndStoresLz4WhateverTheSessionsDefault =
	property.exhaust(space, {
		needs: { stored: Substrate.rolledBack(compressedTemplate) },
		situations: sessionDefaults satisfies ReadonlyArray<Reached<SessionDefault>>,
		check:
			({ stored }, c: Case<SessionDefault>) =>
			(sessionDefault: SessionDefault) =>
				Effect.gen(function* () {
					const clone = yield* stored
					const names = namesOf(clone.value.installed)
					for (const [relation, fields] of [
						[Kinds, 17],
						[Doc, 2]
					] as const) {
						const table = names.table(relation)
						const rows = yield* clone.connection.queryValues(columns, [table])
						assert.equal(rows.length, fields, `${table} holds a column of each field`)
						for (const [column, lz4, compressible] of rows) {
							assert.equal(
								lz4,
								compressible,
								`the column ${String(column)} of ${table} is lz4 exactly where its type is one PostgreSQL may compress`
							)
						}
					}
					c.note(sessionDefault)
					yield* clone.connection.queryValues(
						`SELECT pg_catalog.set_config('default_toast_compression', ${quoteString(sessionDefault)}, true)`,
						[]
					)
					yield* clone.connection.queryValues(
						`INSERT INTO ${names.table(Doc)} VALUES (1, ${quoteString(document)})`,
						[]
					)
					const [method] = yield* clone.connection.queryValues(
						`SELECT pg_catalog.pg_column_compression(d.body) FROM ${names.table(Doc)} AS d(id, body)`,
						[]
					)
					assert.equal(
						defined(method, "the document's row")[0],
						"lz4",
						`a document written under default_toast_compression ${sessionDefault} is stored compressed by lz4, its column's method`
					)
				}),
		oracle: {
			kind: "postgresql",
			name: "each column's attcompression beside its type's typstorage, and pg_column_compression of the stored value"
		},
		box: "a session of each default_toast_compression PostgreSQL 19 builds with",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/print.ts",
				original: '\tlz4: ["COMPRESSION lz4"],\n',
				replacement: "\tlz4: [],\n",
				why: "No CREATE TABLE or ADD COLUMN states its column's compression: every column takes the writing session's default_toast_compression, so a document a pglz session writes is stored pglz."
			},
			{
				file: "packages/engine/src/ir/physical.ts",
				original: '\t\tcase "vector":\n\t\t\treturn "default"\n',
				replacement: '\t\tcase "vector":\n\t\tcase "text":\n\t\t\treturn "default"\n',
				why: "A text column states no compression, so the document store's body takes the session's default and a pglz session stores pglz."
			}
		]
	})

/** Each table an installation creates by a statement that declares no column's compression, schema-qualified and
 * quoted, with the kind of that statement: a stored derived relation's and the installation's secret's (CREATE TABLE ...
 * AS). */
const unstatedTablesOf = (
	statements: ReadonlyArray<SqlStatement>
): ReadonlyArray<{ readonly table: string; readonly kind: string }> =>
	Arr.flatMap(statements, (s): ReadonlyArray<{ readonly table: string; readonly kind: string }> =>
		s.kind === "createStoredTable"
			? [{ table: printObjectName(s.name), kind: s.kind }]
			: s.kind === "createSecret"
				? [{ table: printObjectName(s.table), kind: s.kind }]
				: []
	)

/** Every table of an installation with a stored derived relation that its statement creates with no column's
 * compression (a stored table's CREATE TABLE ... AS) is lz4 exactly where a
 * column's type is compressible, stated after it as a CREATE TABLE states its columns', and a document a session of
 * either default writes into the stored table is stored lz4. */
export const everyTableOfAJudgedInstallationIsLz4ExactlyWhereAColumnsTypeIsCompressible =
	property.exhaust(space, {
		needs: { stored: Substrate.rolledBack(judgedTemplate) },
		situations: sessionDefaults satisfies ReadonlyArray<Reached<SessionDefault>>,
		check:
			({ stored }, c: Case<SessionDefault>) =>
			(sessionDefault: SessionDefault) =>
				Effect.gen(function* () {
					const clone = yield* stored
					const tables = unstatedTablesOf(clone.value.installation.statements)
					const kinds = new Set<string>()
					for (const { table, kind } of tables) {
						const rows = yield* clone.connection.queryValues(columns, [table])
						assert.ok(rows.length > 0, `${table} holds its columns`)
						for (const [column, lz4, compressible] of rows) {
							assert.equal(
								lz4,
								compressible,
								`the column ${String(column)} of ${table}, made by ${kind}, is lz4 exactly where its type is one PostgreSQL may compress`
							)
							if (lz4 === "true") {
								kinds.add(kind)
							}
						}
					}
					unorderedEqual(
						[...kinds],
						Arr.dedupe(Arr.map(tables, (t) => t.kind)),
						"every kind of such table the installation makes holds a column of a compressible type, stated lz4"
					)
					c.note(sessionDefault)
					const storedTable = defined(
						Arr.findFirst(tables, (t) => t.kind === "createStoredTable").pipe(
							Option.getOrUndefined
						),
						"the stored table"
					).table
					yield* clone.connection.queryValues(
						`SELECT pg_catalog.set_config('default_toast_compression', ${quoteString(sessionDefault)}, true)`,
						[]
					)
					const shape = yield* clone.connection.queryValues(
						"SELECT a.attname::text, t.typcategory::text FROM pg_catalog.pg_attribute a JOIN pg_catalog.pg_type t ON t.oid = a.atttypid WHERE a.attrelid = $1::pg_catalog.regclass AND a.attnum > 0 AND NOT a.attisdropped ORDER BY a.attnum",
						[storedTable]
					)
					const values = Arr.map(shape, ([, category]) =>
						category === "S" ? quoteString(document) : "1"
					)
					yield* clone.connection.queryValues(
						`INSERT INTO ${storedTable} VALUES (${Arr.join(values, ", ")})`,
						[]
					)
					const texts = Arr.flatMap(shape, ([column, category]) =>
						category === "S" ? [String(column)] : []
					)
					assert.ok(isNonEmpty(texts), "the stored table holds a text")
					for (const column of texts) {
						const [method] = yield* clone.connection.queryValues(
							`SELECT pg_catalog.pg_column_compression(${quoteIdent(column)}) FROM ${storedTable}`,
							[]
						)
						assert.equal(
							defined(method, "the stored row")[0],
							"lz4",
							`a document a session at default_toast_compression ${sessionDefault} writes into the stored table's ${column} is stored lz4`
						)
					}
				}),
		oracle: {
			kind: "postgresql",
			name: "each column's attcompression beside its type's typstorage, and pg_column_compression of a stored row"
		},
		box: "an installation of one stored derived relation holding a text beside a rule over a query, written by a session of each default",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/build.ts",
				original:
					'\t\t\t\t\tactions: mapNonEmpty(columns, (column) => ({ kind: "setCompression", column }))\n',
				replacement:
					'\t\t\t\t\tactions: mapNonEmpty(columns, (column) => ({ kind: "setNotNull", column }))\n',
				why: "No table a statement creates without its columns' compression states it: a stored table's text takes the writing session's default_toast_compression."
			}
		]
	})
