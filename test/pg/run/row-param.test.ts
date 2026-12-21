/**
 * A relation input is one parameter, an array of its row type (the row ABI, packages/run/src/kit.ts `rows`), on
 * PostgreSQL 19: a write function over three relation inputs of 40 columns each, 120 fields in all, takes three
 * parameters and stores every row it is sent, each cell as the encoder was given it. The cells include every character
 * an array or a record literal quotes (`"`, `\`, `,`, `(`, `)`, `{`, `}`, a space, the empty text and the text NULL),
 * a bool, an int8, bytes, and a nested composite holding a text array, so each row is a record literal inside an array
 * literal, quoted twice, and the nested one three times. The per-field form the row ABI replaced, one array a field, is
 * refused by PostgreSQL at its declaration past FUNC_MAX_ARGS (54023), so 120 fields can be written only as rows.
 *
 * Oracle: PostgreSQL 19's own reading of the literals: the rows it stored, read back as text, against the values encoded.
 *
 * Features: rows holding each quoted character; an empty input; a nested composite with an empty or a quoting array.
 */

import { kit } from "@bjornpagen/grizzle-run"
import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { array, element, finite, type Gen, int } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { type Case, property } from "@bjornpagen/testing/property"
import {
	Database,
	type PgMember,
	Template,
	type TemplateDatabase
} from "@bjornpagen/testing/resources"
import { regex } from "arkregex"
import { Array as Arr, Effect, String as Str } from "effect"
import * as Pg from "pg"

/**
 * The CPU a worker may spend building the template: three tables, three row types, one function.
 *
 * @limitKind provisional
 * @owner the runtime's PostgreSQL tests (test/pg/run)
 * @unit milliseconds of CPU
 * @scope one template build of row-param's DDL on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 10_000

const superuser = (member: PgMember, database: string) =>
	Effect.acquireRelease(
		Effect.promise(() => {
			const client = new Pg.Client({
				host: member.socket,
				port: member.port,
				user: bootstrapSuperuser(),
				database
			})
			return client.connect().then(() => client)
		}),
		(client) => Effect.promise(() => client.end())
	)

/** Relation inputs, and the columns of each: 3 × 40 = 120 fields, past FUNC_MAX_ARGS (100) as one parameter each. */
const inputs = 3
const width = 40

/** Column j of a row type: text, then int8, bool, bytea and the nested composite in turn. */
type Kind = "text" | "int8" | "bool" | "bytea" | "inner"
const kindOf = (j: number): Kind =>
	j === 0 ? "text" : ((["text", "int8", "bool", "bytea", "inner"] as const)[j % 5] ?? "text")

const typeOf: Readonly<Record<Kind, string>> = {
	text: "text",
	int8: "int8",
	bool: "bool",
	bytea: "bytea",
	inner: "rp_inner"
}

const columns: ReadonlyArray<string> = Arr.makeBy(width, (j) => `c${j}`)

const ddl = Arr.join(
	[
		"CREATE TYPE rp_inner AS (x text, y text[])",
		...Arr.flatMap(
			Array.from({ length: inputs }, (_, i) => i),
			(t) => [
				`CREATE TYPE rp_r${t} AS (${Arr.join(
					Arr.map(columns, (col, j) => `${col} ${typeOf[kindOf(j)]}`),
					", "
				)})`,
				`CREATE TABLE rp_t${t} (${Arr.join(
					Arr.map(columns, (col, j) => `${col} ${typeOf[kindOf(j)]} NOT NULL`),
					", "
				)}, PRIMARY KEY (c0))`
			]
		),
		`CREATE FUNCTION rp_write(${Arr.join(
			Arr.map(
				Array.from({ length: inputs }, (_, i) => i),
				(t) => `p${t} rp_r${t}[]`
			),
			", "
		)}) RETURNS int8 LANGUAGE sql AS $$ ${Arr.join(
			Arr.map(
				Array.from({ length: inputs }, (_, i) => i),
				(t) => `INSERT INTO rp_t${t} SELECT * FROM unnest(p${t});`
			),
			" "
		)} SELECT ${Arr.join(
			Arr.map(
				Array.from({ length: inputs }, (_, i) => i),
				(t) => `(SELECT count(*) FROM rp_t${t})`
			),
			" + "
		)} $$`
	],
	";\n"
)

const rowParam = Template.database({
	declaredIn: import.meta,
	name: "row-param",
	content:
		"three 40-column tables, their row types and one write function taking one array of rows each",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: (target: TemplateDatabase) =>
		Effect.scoped(
			superuser(target.member, target.name).pipe(
				Effect.flatMap((client) => Effect.promise(() => client.query(ddl)))
			)
		)
})

/** Texts holding every character an array or a record literal quotes, and the texts that read as NULL unquoted. */
const quoting = [
	"",
	'"',
	"\\",
	",",
	"(",
	")",
	"{",
	"}",
	" ",
	"NULL",
	'a "b" \\c',
	"é,(x)",
	"{a,b}"
] as const

/** One row's values, column by column, as the encoder takes them. */
type Cell =
	| { readonly kind: "text"; readonly value: string }
	| { readonly kind: "int8"; readonly value: bigint }
	| { readonly kind: "bool"; readonly value: boolean }
	| { readonly kind: "bytea"; readonly value: Uint8Array }
	| { readonly kind: "inner"; readonly x: string; readonly y: ReadonlyArray<string> }
type Row = ReadonlyArray<Cell>

const textGen: Gen<string> = (source) => source.draw(element(quoting))

/** A row whose key column c0 is its index (rows of one input are distinct), each other column drawn by its kind. */
const rowGen =
	(i: number): Gen<Row> =>
	(source) =>
		Arr.map(columns, (_, j): Cell => {
			switch (kindOf(j)) {
				case "text":
					return {
						kind: "text",
						value: j === 0 ? `${i}${source.draw(textGen)}` : source.draw(textGen)
					}
				case "int8":
					return {
						kind: "int8",
						value: BigInt(source.draw(int(-2, 2))) * 4_611_686_018_427_387_903n
					}
				case "bool":
					return { kind: "bool", value: source.draw(int(0, 1)) === 1 }
				case "bytea":
					return {
						kind: "bytea",
						value: Uint8Array.from(source.draw(array(int(0, 255), { min: 0, max: 4 })))
					}
				case "inner":
					return {
						kind: "inner",
						x: source.draw(textGen),
						y: source.draw(array(textGen, { min: 0, max: 3 }))
					}
			}
		})

const inputGen: Gen<ReadonlyArray<ReadonlyArray<Row>>> = (source) =>
	Arr.map(
		Array.from({ length: inputs }, (_, i) => i),
		() => {
			const n = source.draw(int(0, 4))
			return Array.from({ length: n }, (_, i) => source.draw(rowGen(i)))
		}
	)

/** One cell's text, by the kit's writers, as a generated encoder writes it. */
const cellText = (cell: Cell, c: kit.Check, path: ReadonlyArray<string>): string => {
	switch (cell.kind) {
		case "text":
			return c.text(cell.value, 1024, path)
		case "int8":
			return c.int8(cell.value, path)
		case "bool":
			return c.bool(cell.value, path)
		case "bytea":
			return c.byteaText(cell.value, 1024, "opaque", path)
		case "inner":
			return c.record([
				c.text(cell.x, 1024, path),
				c.array(cell.y, path, (v, cc, p) => cc.text(v, 1024, p))
			])
	}
}

/** The text PostgreSQL prints for a stored cell, stated from the value: the oracle's side. */
const printed = (cell: Cell): string => {
	switch (cell.kind) {
		case "text":
			return cell.value
		case "int8":
			return String(cell.value)
		case "bool":
			return cell.value ? "true" : "false"
		case "bytea":
			return `\\x${Arr.join(
				Arr.map(Array.from(cell.value), (b) => Str.padStart(2, "0")(b.toString(16))),
				""
			)}`
		case "inner":
			return JSON.stringify([cell.x, cell.y])
	}
}

/** A stored row read back as the oracle's texts: the nested composite as JSON of its two fields. */
const readBack = (t: number): string =>
	`SELECT ${Arr.join(
		Arr.map(columns, (col, j) =>
			kindOf(j) === "inner"
				? `json_build_array((${col}).x, to_json((${col}).y))::text AS ${col}`
				: kindOf(j) === "bytea"
					? `encode(${col}, 'hex') AS ${col}`
					: `${col}::text AS ${col}`
		),
		", "
	)} FROM rp_t${t} ORDER BY c0 COLLATE "C"`

type Feature =
	| "a quoted character"
	| "an empty input"
	| "a nested array that quotes"
	| "an empty nested array"

/** A write of 120 fields over three relation inputs takes three row-array parameters and stores every row sent. */
export const aWriteOfMoreThanAHundredFieldsTakesOneRowArrayARelationInput = property.explore(
	inputGen,
	{
		needs: { db: Database.fresh(rowParam) },
		situations: [
			"a quoted character",
			"an empty input",
			"a nested array that quotes",
			"an empty nested array"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check:
			({ db }, c: Case<Feature>) =>
			(rowsOf) =>
				Effect.scoped(
					Effect.gen(function* () {
						const clone = yield* db
						const client = yield* superuser(clone.member, clone.name)
						const encoded = kit.encode(Number.MAX_SAFE_INTEGER, (k) =>
							Arr.map(rowsOf, (rows, t) =>
								k.rows(rows, [`p${t}`], (row, kk, p) =>
									Arr.map(row, (cell, j) => cellText(cell, kk, Arr.append(p, `c${j}`)))
								)
							)
						)
						assert.equal(encoded.tag, "Encoded", "distinct rows of written cells encode")
						if (encoded.tag !== "Encoded") {
							return
						}
						assert.equal(encoded.value.length, inputs, "one parameter a relation input")
						const answered = yield* Effect.promise(() =>
							client.query<{ readonly n: string }>(
								`SELECT rp_write(${Arr.join(
									Arr.map(Arr.range(1, inputs), (k) => `$${k}::rp_r${k - 1}[]`),
									", "
								)})::text AS n`,
								[...encoded.value]
							)
						)
						const total = Arr.reduce(rowsOf, 0, (n, rows) => n + rows.length)
						assert.deepEqual(
							Arr.map(answered.rows, (r) => r.n),
							[String(total)]
						)
						yield* Effect.forEach(rowsOf, (rows, t) =>
							Effect.map(
								Effect.promise(() => client.query<Record<string, string>>(readBack(t))),
								(stored) => {
									const expected = Arr.map(
										[...rows].sort((a, b) => {
											const ka = a[0]?.kind === "text" ? a[0].value : ""
											const kb = b[0]?.kind === "text" ? b[0].value : ""
											return Buffer.compare(Buffer.from(ka), Buffer.from(kb))
										}),
										(row) =>
											Arr.map(row, (cell) =>
												cell.kind === "bytea" ? Str.slice(2)(printed(cell)) : printed(cell)
											)
									)
									const got = Arr.map(stored.rows, (r) =>
										Arr.map(columns, (col, j) =>
											kindOf(j) === "inner"
												? JSON.stringify(JSON.parse(r[col] ?? "null"))
												: (r[col] ?? "NULL?")
										)
									)
									assert.deepEqual(got, expected, `rp_t${t} stores every row as it was encoded`)
								}
							)
						)
						for (const rows of rowsOf) {
							if (rows.length === 0) {
								c.note("an empty input")
							}
							for (const row of rows) {
								for (const cell of row) {
									if (cell.kind === "text" && regex('["\\\\,(){} ]|^$|^NULL$').test(cell.value)) {
										c.note("a quoted character")
									}
									if (cell.kind === "inner") {
										c.note(
											cell.y.length === 0 ? "an empty nested array" : "a nested array that quotes"
										)
									}
								}
							}
						}
					})
				),
		oracle: {
			kind: "second-implementation",
			name: "PostgreSQL 19's array_in and record_in reading the literals, its stored rows printed back"
		},
		kept: [],
		kills: [
			{
				file: "packages/run/src/kit.ts",
				original: "literal(wire.recordLiteral, fields(row, c, Arr.append(path, String(i))), path)",
				replacement:
					"literal(wire.arrayLiteral, fields(row, c, Arr.append(path, String(i))), path)",
				why: "A row sent as an array literal is no record: PostgreSQL refuses it as a malformed record literal (22P02)."
			}
		]
	}
)

/** The per-field form the row ABI replaced: 120 array parameters, one a field, refused at the declaration (54023). */
export const aWriteTakingOneArrayAFieldIsRefusedPastAHundredFields = property.exhaust(
	finite((source) => source.draw(element([inputs * width] as const))),
	{
		needs: { db: Database.fresh(rowParam) },
		situations: [],
		check:
			({ db }) =>
			(fields) =>
				Effect.scoped(
					Effect.gen(function* () {
						const clone = yield* db
						const client = yield* superuser(clone.member, clone.name)
						const refused = yield* Effect.promise(() =>
							client
								.query(
									`CREATE FUNCTION rp_per_field(${Arr.join(
										Arr.map(
											Array.from({ length: fields }, (_, i) => i),
											(k) => `f${k} text[]`
										),
										", "
									)}) RETURNS int8 LANGUAGE sql AS $$ SELECT 0::int8 $$`
								)
								.then(
									() => "declared",
									(e: unknown) =>
										typeof e === "object" && e !== null && "code" in e ? String(e.code) : String(e)
								)
						)
						assert.equal(refused, "54023", "a function of 120 parameters is past FUNC_MAX_ARGS")
					})
				),
		oracle: { kind: "specification", name: "PostgreSQL 19's FUNC_MAX_ARGS, 100" },
		box: "one declaration of 120 array parameters",
		kept: [],
		kills: []
	}
)
