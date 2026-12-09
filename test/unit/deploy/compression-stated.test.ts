/**
 * An installation drafted before grizzle stated each column's TOAST compression (sql/ast.ts ColumnCompression), every
 * column at default as its snapshot's crossing records it (core/crossing.ts compressionsStated), is carried to lz4 by
 * the next migration generate drafts for the same schema: one SET COMPRESSION lz4 for each column the target states lz4,
 * a table's own column, a domain's over a text, a fold's accumulator and a guarded copy of a key text that laws add,
 * and the key column of a clock's head, which a head's table holds and fills itself, among them, and no other statement, so no table or column is dropped, added,
 * converted or re-expressed and no row is rewritten or filled again. A table a statement creates with no column's
 * compression, a stored derived relation's (CREATE TABLE ... AS), takes its
 * compression from the ALTER TABLE its object states after it, which the crossed record lacks.
 *
 * Oracle: the target snapshot's own statements, each column it states lz4.
 *
 * Features: a table's column, a law's column, a head's column, and a column of no compressible type,
 * which nothing sets.
 */

import { mapNonEmpty } from "@bjornpagen/grizzle-text/base/nonempty"
import { assert, unorderedEqual } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import { draftedStatements } from "#compiler/deploy/diff/plan.ts"
import type { RecordedStatement } from "#compiler/deploy/snapshot/recorded.ts"
import type { DeploySnapshot } from "#compiler/deploy/snapshot/types.ts"
import { Logic, Text } from "#compiler/public/compute.ts"
import {
	accumulated,
	bytea,
	domain,
	drawn,
	instant,
	int4,
	natural,
	Numeric,
	numeric
} from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import {
	check,
	counted,
	derived,
	fin,
	fold,
	Monoid,
	on,
	relation,
	schema,
	unit
} from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { addedColumn, type ColumnDef, compressionAlone } from "#compiler/sql/ast.ts"
import { succeeded } from "#test/support/assert.ts"
import {
	asDrafted,
	compile,
	draftedAt,
	fromEmpty,
	fromSnapshot,
	generate,
	noDeclarations,
	stepsOf
} from "#test/support/migrate/kit.ts"

/** A text of no byte bound: a document. */
const Document = str.regex("^.*$", "su")

/** A title, a domain over a text. */
const titleKey = Symbol("Title")
const gradeKey = Symbol("Grade")

const Title = domain(titleKey, "Title", Document, (t) => Logic.ge(Text.charLength(t), 1))

/** A grade, a domain over int4, which PostgreSQL stores plain. */
const Grade = domain(gradeKey, "Grade", int4, (g) => Logic.and([Logic.ge(g, 0), Logic.le(g, 12)]))

const Owner = relation(
	"Owner",
	{
		id: int4,
		title: Title,
		grade: Grade,
		blob: bytea,
		n: drawn(natural),
		peak: accumulated(numeric(12, 1), Numeric.of("0"))
	},
	["id"]
)
const Member = relation("Member", { member: int4, g: int4, x: numeric(12, 1) }, ["member"])
const family = counted(on(Member, "g"), fin(Owner, "n"))

/** A user's handle, a key text, which a clock's head keys by. */
const Handle = str.bytes(64)

/** A shelf of books keyed by its handle, and its books, a family of each shelf's: laws over the books add columns of
 * the shelf's handle, a text. */
const Shelf = relation("Shelf", { shelf: Handle, n: drawn(natural) }, ["shelf"])
const Book = relation("Book", { book: int4, shelf: Handle }, ["book"])
const shelved = counted(on(Book, "shelf"), fin(Shelf, "n"))

/** A visit of a user at an instant: a clock of child user, whose head keys by the user, in the user's unit. */
const Visit = relation("Visit", { user: Handle, at: instant }, ["user", "at"])

/** A document's notes, each of a kind, keyed by the document and its place. */
const Note = relation("Note", { doc: int4, at: int4, kind: int4, body: Document }, ["doc", "at"])

const StoredBase = schema(
	"Stored",
	[Owner, Member, Visit, Shelf, Book, Note],
	[
		family,
		shelved,
		fold(family, Monoid.sum, on(Member, "g", "x"), on(Owner, "id", "peak")),
		unit("User", { user: Handle }, "keyed"),
		unit("NoteDocument", { doc: int4 }, "keyed")
	]
)

/** The notes of kind 1, which a rule over a query judges. */
const firstKind = derived(
	"FirstKind",
	query(StoredBase).rule((r) => {
		const { doc, at, body } = v(Note, "n")
		return r.match(Note, { doc, at, kind: 1, body }).find({ doc, at, body })
	})
)

/** The notes of kind 2, stored at the document's unit: a stored derived relation's table, holding a text. */
const kept = derived(
	"Kept",
	query(StoredBase).rule((r) => {
		const { doc, at, body } = v(Note, "n")
		return r.match(Note, { doc, at, kind: 2, body }).find({ doc, at, body })
	})
)

const Stored = schema.extend(
	[StoredBase],
	"Stored_1",
	[firstKind, kept],
	[check("FirstKindPlaced", firstKind, (f) => Logic.ge(f.at, 0))]
)

/** A column as an installation drafted before grizzle stated compression holds it: at default. */
const atDefault = (column: ColumnDef): ColumnDef => ({ ...column, compression: "default" })

/** A recorded statement with every column it creates at default (atDefault): what the crossing records. */
const unstated = (s: RecordedStatement): RecordedStatement => {
	if (s.kind === "createTable") {
		return { ...s, columns: mapNonEmpty(s.columns, atDefault) }
	}
	return s.kind === "alterTable"
		? {
				...s,
				actions: mapNonEmpty(s.actions, (a) =>
					a.kind === "addColumn" ? { ...a, column: atDefault(a.column) } : a
				)
			}
		: s
}

/** A snapshot as an installation drafted before grizzle stated compression records it: every recorded column at
 * default (unstated), and no statement of compression alone after a table its statement creates with no column's. */
const crossedOf = (snapshot: DeploySnapshot): DeploySnapshot => ({
	...snapshot,
	manifest: {
		...snapshot.manifest,
		objects: Arr.map(snapshot.manifest.objects, (o) => ({
			...o,
			ddl: Arr.map(
				Arr.filter(o.ddl, (s) => !compressionAlone(s)),
				unstated
			)
		}))
	}
})

/** Each column a statement creates: its table and its definition. */
const createdColumns = (
	s: RecordedStatement
): ReadonlyArray<{ readonly table: string; readonly column: ColumnDef }> => {
	if (s.kind === "createTable") {
		return Arr.map(s.columns, (column) => ({ table: s.table.name, column }))
	}
	return s.kind === "alterTable"
		? Arr.flatMap(s.actions, (a) => {
				const column = addedColumn(a)
				return column === undefined ? [] : [{ table: s.table.name, column }]
			})
		: []
}

const features = [
	"a table's column",
	"a law's column",
	"a head's column",
	"a stored table's column",
	"a column of no compressible type"
] as const
type Feature = (typeof features)[number]

/** The first migration and the one after it of the same schema from the crossed snapshot. */
const drafts = () => {
	const installation = compile(Stored, asDrafted)
	const first = succeeded(
		generate({
			installation,
			ordinal: draftedAt(1),
			previous: fromEmpty,
			declared: noDeclarations,
			name: "first"
		})
	)
	const next = succeeded(
		generate({
			installation,
			ordinal: draftedAt(2),
			previous: fromSnapshot(crossedOf(first.snapshot)),
			declared: noDeclarations,
			name: "compressed"
		})
	)
	return { first, next }
}

/** The next migration of a crossed installation sets lz4 on each column the target states lz4, and does nothing else. */
export const aCrossedInstallationsNextMigrationSetsLz4OnEachCompressibleColumnAndDoesNothingElse =
	property.exhaust(
		finite((source): Feature => source.draw(element(features))),
		{
			needs: {},
			situations: features satisfies ReadonlyArray<Reached<Feature>>,
			check: (_, c: Case<Feature>) => (feature: Feature) =>
				Effect.sync(() => {
					const { first, next } = drafts()
					const target = Arr.flatMap(next.snapshot.manifest.objects, (o) =>
						Arr.flatMap(o.ddl, (s) => createdColumns(s))
					)
					const statedAfter = Arr.flatMap(next.snapshot.manifest.objects, (o) =>
						Arr.flatMap(o.ddl, (s) =>
							s.kind === "alterTable" && compressionAlone(s)
								? Arr.map(s.actions, (a) =>
										a.kind === "setCompression" ? `${s.table.name}.${a.column}` : ""
									)
								: []
						)
					)
					const expected = [
						...Arr.flatMap(target, ({ table, column }) =>
							column.compression === "lz4" ? [`${table}.${column.name}`] : []
						),
						...statedAfter
					]
					const ofKind = (kinds: ReadonlyArray<string>) =>
						Arr.flatMap(next.snapshot.manifest.objects, (o) =>
							Arr.contains(kinds, o.kind) ? Arr.flatMap(o.ddl, (s) => createdColumns(s)) : []
						)
					const lawColumns = ofKind(["lawColumn"])
					const heads = ofKind(["head"])
					c.note(feature)
					switch (feature) {
						case "a table's column":
							assert.ok(
								Arr.some(expected, Str.endsWith(".title")),
								"the target states lz4 on a domain's column over a text"
							)
							break
						case "a law's column":
							assert.ok(
								Arr.some(
									lawColumns,
									({ column }) => column.generated.kind === "plain" && column.compression === "lz4"
								) &&
									Arr.some(
										lawColumns,
										({ column }) =>
											column.generated.kind !== "plain" && column.compression === "lz4"
									),
								"laws add a drawn column and a generated one the target states lz4: the fold's numeric accumulators and the shelf's guarded copy of its handle"
							)
							break
						case "a head's column":
							assert.ok(
								Arr.filter(
									heads,
									({ column }) => column.name === "user" && column.compression === "lz4"
								).length >= 1,
								"the clock's head keys by the user's handle, a text the target states lz4"
							)
							break
						case "a stored table's column":
							assert.ok(
								Arr.some(statedAfter, Str.endsWith(".body")),
								"the target states lz4 after the stored relation's table, which its CREATE TABLE ... AS makes with no column's, on its text"
							)
							break
						case "a column of no compressible type":
							assert.ok(
								Arr.some(
									target,
									({ column }) => column.name === "grade" && column.compression === "default"
								),
								"a domain over int4 states no compression"
							)
							break
					}
					assert.ok(stepsOf(first).length > 0, "the first migration installs the schema")
					const statements = Arr.flatMap(stepsOf(next), (s) => draftedStatements(s.draft))
					const set = Arr.flatMap(statements, (s) =>
						s.kind === "alterTable"
							? Arr.map(s.actions, (a) =>
									a.kind === "setCompression"
										? `${s.table.name}.${a.column}`
										: `${s.table.name}: ${a.kind}`
								)
							: [s.kind]
					)
					unorderedEqual(
						set,
						expected,
						"the migration sets lz4 on exactly the columns the target states lz4, and runs nothing else"
					)
				}),
			oracle: {
				kind: "specification",
				name: "the target snapshot's own statements, each column it states lz4"
			},
			box: "one schema of a table's columns of each compression, a domain's over a text and over int4, a fold's accumulator, a family's guarded copy of a key text, a clock's head, and a stored derived relation's text",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/deploy/diff/diff.ts",
					original: '\t\t\tthis.compressed(before, v.object, "structure.views")\n',
					replacement: "",
					why: "A stored derived relation's table, made by CREATE TABLE ... AS, keeps its text column at default: its values take the server's default_toast_compression."
				},
				{
					file: "packages/engine/src/deploy/diff/diff.ts",
					original: "\t\tconst moves = compressionMoves(before, o)\n",
					replacement: "\t\tconst moves = undefined\n",
					why: "A head whose columns' compression alone moved reads as redefined: the migration drops its table, creates it again and fills it anew, where a SET COMPRESSION keeps its rows."
				},
				{
					file: "packages/engine/src/deploy/diff/diff.ts",
					original:
						'\tdefault: { default: () => [], lz4: (column) => [{ kind: "setCompression", column }] },\n',
					replacement: "\tdefault: { default: () => [], lz4: () => [] },\n",
					why: "A crossed installation's columns stay at default: the migration sets no compression, so every compressible column keeps taking the server's default_toast_compression."
				},
				{
					file: "packages/engine/src/deploy/diff/diff.ts",
					original: "\tconst alone = compressionMoves(before, now)\n",
					replacement: "\tconst alone = undefined\n",
					why: "A generated law column whose compression alone moved reads as re-expressed: the migration's SET EXPRESSION computes it again on every row and rebuilds what is built over it, where a SET COMPRESSION rewrites none."
				}
			]
		}
	)
