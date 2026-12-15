/**
 * A key over a sum column on stock PostgreSQL 19, end to end: metis analytics' keys over QTI's ObjectiveRef (a key of
 * an objective reference and a day), a sum keyed as itself, its tag and its arm's fields, never through a digest;
 * described by the TypeScript API, drafted, generated and migrated by the command line with the engine the Idris gate
 * built, then written by the cluster's superuser straight into the table, each cell made of its domain's own parts:
 *
 * - a second row of one reference (one arm, its fields equal) and one day is refused 23505, the key's unique index;
 * - two references of one arm whose fields differ, two arms of equal field text, and a fieldless arm on two days are
 *   each stored;
 * - a cell holding a stray arm beside its own (a reference written again with another arm's array filled) is refused
 *   23514, the sum's arms CHECK, so no reference is stored twice under two values.
 *
 * Oracle: the specification, KeySize's sumDatum (a cell is a key column of its widest arm's bytes) and Logical.SumCell
 * (a cell's `=` is its tag's and its arms' arrays', so two cells are equal exactly where their arm and fields are).
 */

import * as g from "@bjornpagen/grizzle-schema"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { encodeInput } from "@bjornpagen/grizzle-schema/wire"
import { assert, defined } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { regex } from "arkregex"
import { Array as Arr, Effect, FileSystem, Record as Rec, String as Str } from "effect"
import * as Pg from "pg"
import { dropRoles, grizzleDescribed } from "#test/pg/cli/cli.fixtures.ts"
import { repoRoot } from "#test/support/files.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind measured
 * @evidence the empty template of test/pg/cli/apply.test.ts, built under the same budget.
 * @scope one template build of an empty database on one member
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "sum-key",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const RefKind = g.enumeration("RefKind", ["course", "unit", "none"])
const ObjectiveRef = g.sum(
	"ObjectiveRef",
	RefKind,
	{
		course: { id: g.str.bytes(64) },
		unit: { course: g.str.bytes(64), n: g.int4 },
		none: {}
	},
	{ course: g.noCheck, unit: g.noCheck, none: g.noCheck }
)
const Score = g.relation("Score", { ref: ObjectiveRef, day: g.date, points: g.int4 }, (s) => [
	s.ref,
	s.day
])
const Scores = g.schema("Scores", [Score], [])
/** Its one reader: the login a migration's contract names, reading Score whole. */
const user = g.principal(
	"user",
	Scores,
	[],
	[Score],
	[],
	[],
	[],
	[g.policy(Score, g.allTuples)],
	[],
	[]
)
const app = g.loginRole("app", Scores, [user], 4, 500)

/** Scores' compile input as the TypeScript writer writes it. */
const scoresInput = (): string => {
	const described = descOf(repoRoot, [
		{ module: "Scores.schema.ts", export: "RefKind", value: RefKind },
		{ module: "Scores.schema.ts", export: "ObjectiveRef", value: ObjectiveRef },
		{ module: "Scores.schema.ts", export: "Score", value: Score },
		{ module: "Scores.schema.ts", export: "Scores", value: Scores },
		{ module: "Scores.schema.ts", export: "user", value: user },
		{ module: "Scores.schema.ts", export: "app", value: app }
	])
	assert.ok(described.kind === "described", "Scores is described")
	const [input] = described.inputs
	const written = encodeInput(defined(input, "one installation"))
	return written.kind === "text" ? written.text : assert.fail(written.refusal.message)
}

/** A client of the database as the cluster's superuser, every cell its text, ended with the scope. */
const client = (member: PgMember, database: string) =>
	Effect.acquireRelease(
		Effect.promise(() => {
			const c = new Pg.Client({
				host: member.socket,
				port: member.port,
				user: bootstrapSuperuser(),
				database,
				types: { getTypeParser: () => (text: string) => text }
			})
			return c.connect().then(() => c)
		}),
		(c) => Effect.promise(() => c.end())
	)

/** A statement's rows, each its cells joined by `|`. */
const query = (c: Pg.Client, sql: string) =>
	Effect.map(
		Effect.promise(() => c.query({ text: sql, rowMode: "array" })),
		(r) => Arr.map(r.rows, (row: ReadonlyArray<unknown>) => Arr.join(Arr.map(row, String), "|"))
	)

/** A statement's SQLSTATE: the code it fails with, or "ok". */
const stateOf = (c: Pg.Client, sql: string) =>
	Effect.promise(() =>
		c.query(sql).then(
			() => "ok",
			(e: unknown) =>
				typeof e === "object" && e !== null && "code" in e ? String(e.code) : "unknown"
		)
	)

/** The installation drafted, generated and migrated in a fresh directory of the scope, each run asserted. */
const installed = (checkoutRoot: string, member: PgMember, database: string) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-sum-key-" })
		yield* fs.writeFileString(`${dir}/Scores.desc`, scoresInput())
		yield* fs.writeFileString(
			`${dir}/grizzle.config.ts`,
			`export default { modules: ["Scores.schema.ts"], planAdvice: "off", installer: "bootstrapSuperuser", retirements: [] }\n`
		)
		yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
		yield* Effect.forEach(
			[
				["migrate", "new", "grizzle.config.ts", "init"],
				["generate", "grizzle.config.ts"],
				["migrate", "grizzle.config.ts", "--lock-wait", "2"]
			],
			(argv) =>
				Effect.map(
					grizzleDescribed(checkoutRoot, dir, [`${dir}/Scores.desc`], argv, member, database),
					(ran) =>
						assert.equal(
							ran.status,
							0,
							`grizzle ${Arr.join(argv, " ")}: ${Arr.join(ran.lines, "; ")}`
						)
				)
		)
	})

/**
 * How a cell of each arm is made in SQL, read off the installed domain: the cell's composite, its tag's domain and its
 * arms' composites by attribute (`c__0` the tag, then one array per arm with fields), and the tag's codes by handle
 * (the domain's CHECK lists the live codes in declared order, the codebook of a fresh installation).
 */
interface CellParts {
	readonly cell: string
	readonly tag: string
	readonly arms: ReadonlyArray<readonly [string, string]>
	readonly codes: Readonly<Record<string, string>>
}

const cellParts = (c: Pg.Client) =>
	Effect.gen(function* () {
		const [cell] = yield* query(
			c,
			`SELECT format_type(a.atttypid, a.atttypmod) FROM pg_catalog.pg_attribute a JOIN pg_catalog.pg_class r ON r.oid = a.attrelid JOIN pg_catalog.pg_namespace n ON n.oid = r.relnamespace WHERE n.nspname = 'Scores' AND r.relname = 'Score' AND a.attname = 'ref'`
		)
		const cellType = defined(cell, "Score.ref's type")
		const parts = yield* query(
			c,
			`SELECT a.attname, format_type(a.atttypid, a.atttypmod) FROM pg_catalog.pg_attribute a WHERE a.attrelid = (SELECT t.typrelid FROM pg_catalog.pg_type t WHERE t.oid = (SELECT d.typbasetype FROM pg_catalog.pg_type d WHERE d.oid = '${cellType}'::regtype)) AND a.attnum > 0 AND NOT a.attisdropped ORDER BY a.attnum`
		)
		const split = Arr.map(parts, (p) => {
			const columns = Str.split(p, "|")
			return [Arr.getUnsafe(columns, 0), Arr.getUnsafe(columns, 1)] as const
		})
		const [tagPart, ...armParts] = split
		const tag = defined(tagPart, "the cell's tag")[1]
		const [check] = yield* query(
			c,
			`SELECT string_agg(pg_catalog.pg_get_constraintdef(k.oid), ' ') FROM pg_catalog.pg_constraint k WHERE k.contypid = '${tag}'::regtype`
		)
		const codes = Arr.map(
			Arr.fromIterable(Str.matchAll(CODE)(defined(check, "the tag's CHECK"))),
			(m) => m[0]
		)
		const handles = ["course", "unit", "none"] as const
		return {
			cell: cellType,
			tag,
			arms: armParts,
			codes: Rec.fromEntries(
				Arr.map(handles, (h, i) => [h, defined(codes[i], `the code of ${h}`)] as const)
			)
		} satisfies CellParts
	})

/** An integer of a CHECK's text: each code the tag's domain admits. */
const CODE = regex("-?\\d+", "gu")

/**
 * A cell of arm `handle` with its fields' SQL `fields` (none for a fieldless arm), its arms in the cell's order, and
 * `strays` the elements written into the unit arm's array beside it (a cell no arm's CHECK admits where any is given).
 */
const cellOf = (
	p: CellParts,
	handle: "course" | "unit" | "none",
	fields: ReadonlyArray<string>,
	strays: ReadonlyArray<ReadonlyArray<string>>
) => {
	const armIndex = handle === "course" ? 0 : handle === "unit" ? 1 : -1
	const arrays = Arr.map(p.arms, ([, type], i) => {
		const arm = Str.endsWith("[]")(type) ? Str.slice(0, -2)(type) : type
		const elements = [...(i === armIndex ? [fields] : []), ...(i === 1 ? strays : [])]
		return `ARRAY[${Arr.join(
			Arr.map(elements, (f) => `ROW(${Arr.join(f, ", ")})::${arm}`),
			", "
		)}]::${type}`
	})
	return `ROW(${p.codes[handle]}::int2::${p.tag}, ${Arr.join(arrays, ", ")})::${p.cell}`
}

/** A row's reference (its arm, its fields and the unit elements stray beside them) and its day. */
type Write = readonly [
	"course" | "unit" | "none",
	ReadonlyArray<string>,
	ReadonlyArray<ReadonlyArray<string>>,
	string
]

/**
 * What each case writes, row by row, and each row's SQLSTATE: stored ("ok"), refused by the key (23505), or refused by
 * the sum's CHECK as no one arm (23514).
 */
const cases = {
	"one reference on one day twice": {
		rows: [
			["course", ["'c1'"], [], "2026-12-15"],
			["course", ["'c1'"], [], "2026-12-15"]
		],
		states: ["ok", "23505"]
	},
	"one reference on two days": {
		rows: [
			["course", ["'c1'"], [], "2026-12-15"],
			["course", ["'c1'"], [], "2026-12-16"]
		],
		states: ["ok", "ok"]
	},
	"two references of one arm": {
		rows: [
			["unit", ["'c1'", "1"], [], "2026-12-15"],
			["unit", ["'c1'", "2"], [], "2026-12-15"],
			["unit", ["'c1'", "1"], [], "2026-12-15"]
		],
		states: ["ok", "ok", "23505"]
	},
	"two arms of equal field text": {
		rows: [
			["course", ["'c1'"], [], "2026-12-15"],
			["unit", ["'c1'", "1"], [], "2026-12-15"]
		],
		states: ["ok", "ok"]
	},
	"the fieldless arm": {
		rows: [
			["none", [], [], "2026-12-15"],
			["none", [], [], "2026-12-16"],
			["none", [], [], "2026-12-15"]
		],
		states: ["ok", "ok", "23505"]
	},
	"a reference again with a stray arm beside it": {
		rows: [
			["course", ["'c1'"], [], "2026-12-15"],
			["course", ["'c1'"], [["'c1'", "9"]], "2026-12-15"],
			["none", [], [["'c2'", "1"]], "2026-12-15"]
		],
		states: ["ok", "23514", "23514"]
	}
} as const satisfies Record<
	string,
	{ readonly rows: ReadonlyArray<Write>; readonly states: ReadonlyArray<"ok" | "23505" | "23514"> }
>
const caseNames = [
	"one reference on one day twice",
	"one reference on two days",
	"two references of one arm",
	"two arms of equal field text",
	"the fieldless arm",
	"a reference again with a stray arm beside it"
] as const satisfies ReadonlyArray<keyof typeof cases>

/** A key over a sum column, described, migrated and written on a fresh database of stock PostgreSQL 19. */
export const aKeyOverASumColumnIsItsCell = property.exhaust(
	finite((source) => source.draw(element(caseNames))),
	{
		needs: { db: Database.fresh(empty), checkout: Checkout.dir },
		situations: [],
		check:
			({ db, checkout }) =>
			(which) =>
				Effect.scoped(
					Effect.gen(function* () {
						const checkoutRoot = yield* checkout
						const clone = yield* db
						yield* dropRoles(clone.member, clone.name, "Scores")
						yield* Effect.gen(function* () {
							yield* installed(checkoutRoot, clone.member, clone.name)
							const admin = yield* client(clone.member, clone.name)
							const parts = yield* cellParts(admin)
							const states = yield* Effect.forEach(
								cases[which].rows,
								([handle, fields, strays, day]) =>
									stateOf(
										admin,
										`INSERT INTO "Scores"."Score" (ref, day, points) VALUES (${cellOf(parts, handle, fields, strays)}, '${day}', 1)`
									)
							)
							const stored: ReadonlyArray<string> = states
							assert.deepEqual(
								stored,
								Arr.fromIterable<string>(cases[which].states),
								"each row stored, refused by the key, or refused as no one arm"
							)
						}).pipe(Effect.ensuring(dropRoles(clone.member, clone.name, "Scores")))
					})
				),
		oracle: {
			kind: "specification",
			name: "KeySize's sumDatum and Logical.SumCell's cell: a key over a sum is unique by its arm and fields"
		},
		box: "one reference twice and on two days, two references of one arm, two arms of equal text, the fieldless arm, a reference again with a stray arm beside it",
		kept: [],
		kills: [
			{
				file: "compiler/ddl/src/Grizzle/Ddl/Objects.idr",
				original:
					"(TyNamed c.composite) [MkNamedCheck (domainCheckIdent sumName armsName) (PredCheck pred)]",
				replacement: "(TyNamed c.composite) []",
				why: "A sum's domain without its arms CHECK stores a cell holding a stray arm beside its own, a value unequal to the clean cell, so the reference is written twice past the key."
			}
		]
	}
)
