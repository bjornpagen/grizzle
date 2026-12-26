/**
 * A semijoin or an antijoin as a projected attribute's value (test/fixtures/semijoin-value), on stock PostgreSQL 19:
 * - the schema that states one bare (`marked: r.semijoin(Mark, { k: p.k })`) compiles, and so does one over an unkeyed
 *   column with no other reader (`marked: r.semijoin(Mark, { tag: p.t })`), its mark's seek counted by the index
 *   planner so the B-tree index on Mark(tag) is created and retained without duplication; a test given as a value in
 *   any other place, and one binding an unbounded text with no digest, are each refused in words that name exactly
 *   that case;
 * - over generated items and marks, each read that states a test as its attribute's value answers the rows of the
 *   read that states the same as one rule an answer (the test a selection's conjunct, the answer a literal): true or
 *   false, never absent, as the read role under each statement's own advice, pg_plan_advice warning of none of it;
 * - over generated items and marks with unkeyed tags, reads whose only reference to Mark is a projected semijoin or
 *   antijoin answer every row accurately from their own planned secondary index on Mark(tag);
 * - the read of every item costs one probe of Mark's index (key index or mark-owned secondary index) for each item and
 *   never a scan of Mark: EXPLAIN (ANALYZE, BUFFERS) over 2,000 and over 200,000 marks shows Mark read by one index
 *   scan looped once an item, its shared pages within, for each item, the index's height, the leaf's right neighbour
 *   and the heap page of the tuple found.
 *
 * Oracle: the engine's stated refusals; a second implementation, each read's rows computed from the generated items
 * and marks; and the bound, read off PostgreSQL 19's EXPLAIN (ANALYZE, BUFFERS) and the index's metapage.
 *
 * Features: a semijoin and an antijoin as a projected attribute (Grizzle.Check.Program's head marks), mark-owned
 * secondary index planning (Grizzle.Plan.Catalogue's markOccurrence), and their refusals (Grizzle.Refusal's
 * SemijoinValueOutsideHead, AntijoinValueOutsideHead, UndigestedText).
 */

import {
	isArray,
	isObject,
	type Json,
	type JsonObject,
	readJson,
	safeInteger
} from "@bjornpagen/grizzle-text/json"
import { assert, defined } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { aimed, array, boolean, element, finite, type Gen, int } from "@bjornpagen/testing/gen"
import { assertThat, multisetOf } from "@bjornpagen/testing/matcher"
import { type Case, property } from "@bjornpagen/testing/property"
import { Database, Template, type TemplateDatabase } from "@bjornpagen/testing/resources"
import { regex } from "arkregex"
import { Array as Arr, Effect, FileSystem, Order, Record as Rec, String as Str } from "effect"
import type * as Pg from "pg"
import { primaryKeyName } from "#scripts/codemod/physical-names.ts"
import {
	asSuperuser,
	begin,
	client,
	copied,
	generatedReads,
	grizzle,
	query,
	readRole
} from "#test/pg/cli/cli.fixtures.ts"
import { repoRoot } from "#test/support/files.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the semijoin-value test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const emptyBudgetMillis = 30_000

/**
 * The CPU one template build of root Marks's installation may take.
 *
 * @limitKind provisional
 * @owner the semijoin-value test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of Marks's installation on one member: two runs of the command line and its migration
 * @guards a build that hangs holds a worker without bound
 */
const installedBudgetMillis = 60_000

const root = "Marks"
const fixture = "test/fixtures/semijoin-value"
const generatedModule = "marks.schema.g.js"
const generatedTypes = "marks.schema.g.d.ts"

/** Mark's key index, the one a test binding its key probes. */
const markKeyIndex = primaryKeyName("Mark")

const CREATE_ROLE = regex('^CREATE ROLE "([^"]+)"')
const SQL_FILE = regex("^\\d+\\.sql$")

/** The fixture's project in `dir`, `schema` its one module: its configuration, the checkout's packages. */
const projectAt = Effect.fn("projectAt")(function* (
	checkoutRoot: string,
	dir: string,
	schema: string
) {
	const fs = yield* FileSystem.FileSystem
	yield* copied(`${checkoutRoot}/${fixture}/grizzle.config.ts`, `${dir}/grizzle.config.ts`)
	yield* copied(`${checkoutRoot}/${fixture}/${schema}`, `${dir}/marks.schema.ts`)
	yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
})

const empty = Template.database({
	declaredIn: import.meta,
	name: "semijoin-value-empty",
	content: "an empty database",
	from: Template.cluster,
	budget: emptyBudgetMillis,
	build: () => Effect.void
})

/**
 * A migration's text, each `CREATE ROLE` made to stand over a role the cluster already holds: a role is the cluster's
 * and outlives a template's rebuild.
 */
const installable = (sql: string): string =>
	Arr.join(
		Arr.map(Str.split(sql, "\n"), (line) => {
			const role = CREATE_ROLE.exec(line)?.[1]
			return role === undefined
				? line
				: `DO $role$ BEGIN IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = '${role}') THEN ${line} END IF; END $role$;`
		}),
		"\n"
	)

/** The reads of marks.schema.ts: each stating a test as its attribute's value, and the same as one rule an answer. */
const reads = ["shown", "shownByRules", "bare", "bareByRules", "listed", "listedByRules"] as const
type ReadName = (typeof reads)[number]

/** The reads of unkeyed-marks.schema.ts: every reference to Mark is a projected mark over its unkeyed `tag`. */
const unkeyedReads = ["tagged", "untagged", "listedByTag", "unmarkedByTag"] as const
type UnkeyedReadName = (typeof unkeyedReads)[number]

/** Drafts, generates, and installs `schema` into `target`, saving each read's statement and advice in `fixture.read`. */
const buildInstalled = <N extends string>(
	schema: string,
	names: ReadonlyArray<N>,
	target: TemplateDatabase
) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-semijoin-value-" })
		yield* projectAt(repoRoot, dir, schema)
		for (const argv of [
			["migrate", "new", "grizzle.config.ts", "init"],
			["generate", "grizzle.config.ts"]
		]) {
			const ran = yield* grizzle(repoRoot, dir, argv, target.member, target.name, asSuperuser)
			assert.equal(ran.status, 0, `grizzle ${Arr.join(argv, " ")}: ${Arr.join(ran.lines, "; ")}`)
		}
		const folder = `${dir}/migrations/${root}/1_init`
		const files = Arr.sort(
			Arr.filter(yield* fs.readDirectory(folder), (name) => SQL_FILE.test(name)),
			Order.String
		)
		const admin = yield* client(target.member, target.name)
		for (const file of files) {
			const sql = yield* fs.readFileString(`${folder}/${file}`)
			yield* Effect.promise(() => admin.query(installable(sql)))
		}
		const readOf = yield* generatedReads(dir, generatedModule, names, target.member, target.name)
		yield* query(admin, "CREATE SCHEMA fixture")
		yield* query(
			admin,
			"CREATE TABLE fixture.read (name text PRIMARY KEY, statement text NOT NULL, advice text NOT NULL)"
		)
		for (const name of names) {
			const { statement } = readOf(name)
			yield* Effect.promise(() =>
				admin.query("INSERT INTO fixture.read (name, statement, advice) VALUES ($1, $2, $3)", [
					name,
					statement.text,
					statement.advice
				])
			)
		}
	}).pipe(Effect.scoped, Effect.orDie)

/**
 * Root Marks installed from the migration the command line drafts of marks.schema.ts, and, in fixture.read, each
 * read's statement and advice as `grizzle generate` wrote them for that installation: a case reads both off its clone.
 */
const installed = Template.database({
	declaredIn: import.meta,
	name: "semijoin-value",
	content:
		"root Marks of test/fixtures/semijoin-value/marks.schema.ts installed, each generated read's statement in fixture.read",
	from: Template.cluster,
	budget: installedBudgetMillis,
	build: (target: TemplateDatabase) => buildInstalled("marks.schema.ts", reads, target)
})

/**
 * Root Marks installed from unkeyed-marks.schema.ts, where Mark's only readers are projected marks over its unkeyed
 * `tag` column, so the planner must create and retain one secondary B-tree index on Mark(tag) for them alone.
 */
const installedUnkeyed = Template.database({
	declaredIn: import.meta,
	name: "semijoin-value-unkeyed",
	content:
		"root Marks of test/fixtures/semijoin-value/unkeyed-marks.schema.ts installed, each generated read's statement in fixture.read",
	from: Template.cluster,
	budget: installedBudgetMillis,
	build: (target: TemplateDatabase) =>
		buildInstalled("unkeyed-marks.schema.ts", unkeyedReads, target)
})

/** A read's statement and its plan advice. */
interface Statement {
	readonly text: string
	readonly advice: string
}

/** The installation's reads by name, as its template holds them (fixture.read). */
const statementsOf = <N extends string = ReadName>(session: Pg.Client) =>
	Effect.map(
		Effect.promise(() =>
			session.query({ text: "SELECT name, statement, advice FROM fixture.read", rowMode: "array" })
		),
		(result) => {
			const held: Readonly<Record<string, Statement>> = Rec.fromEntries(
				Arr.map(
					result.rows,
					(row: ReadonlyArray<unknown>) =>
						[String(row[0]), { text: String(row[1]), advice: String(row[2]) }] as const
				)
			)
			return (name: N): Statement => defined(held[name], `the read ${name}`)
		}
	)

/** A tuple as text, each attribute `name=value`, by name: two reads' rows compare whatever their columns' order. */
const tupleText = (attributes: Readonly<Record<string, string>>): string =>
	Arr.join(
		Arr.sort(
			Arr.map(Rec.toEntries(attributes), ([name, value]) => `${name}=${value}`),
			Order.String
		),
		" "
	)

/** A boolean as PostgreSQL writes it. */
const boolText = (value: boolean): string => (value ? "t" : "f")

/**
 * A transaction begun as the read role `role` under `read`'s own advice, pg_plan_advice warning of every piece of it a
 * plan does not take, as the runtime runs a call: what `body` answers in it, committed. The advice is the
 * transaction's alone, so the next call's statements are planned under none of it.
 */
const advised = <A, E, R>(
	session: Pg.Client,
	role: string,
	read: Statement,
	body: Effect.Effect<A, E, R>
): Effect.Effect<A, E, R> =>
	Effect.gen(function* () {
		yield* begin(session, role)
		yield* query(session, "SET LOCAL pg_plan_advice.feedback_warnings = on")
		yield* Effect.promise(() =>
			session.query("SELECT pg_catalog.set_config('pg_plan_advice.advice', $1, true)", [
				read.advice
			])
		)
		const answer = yield* body
		yield* query(session, "COMMIT")
		return answer
	})

/** `read`'s rows for `values` in the transaction open: each a tuple's text. */
const rowsOf = (session: Pg.Client, read: Statement, values: ReadonlyArray<string>) =>
	Effect.map(
		Effect.promise(() => session.query({ text: read.text, values: [...values], rowMode: "array" })),
		(result) => {
			const names = Arr.map(result.fields, (field) => field.name)
			return Arr.map(result.rows, (row: ReadonlyArray<unknown>) =>
				tupleText(Rec.fromEntries(Arr.zip(names, Arr.map(row, String))))
			)
		}
	)

/** `read`'s rows for `values`, answered in a transaction of its own as the read role `role` under its advice. */
const answered = (
	session: Pg.Client,
	role: string,
	read: Statement,
	values: ReadonlyArray<string>
) => advised(session, role, read, rowsOf(session, read, values))

/** What `body` answers, `session` sent no notice meanwhile: pg_plan_advice warned of no advice a statement states. */
const warnedOfNone = <A, E, R>(
	session: Pg.Client,
	body: Effect.Effect<A, E, R>
): Effect.Effect<A, E, R> =>
	Effect.gen(function* () {
		const notices: Array<string> = []
		session.on("notice", (notice) => {
			notices.push(`${notice.message ?? ""}: ${notice.detail ?? ""}`)
		})
		const answer = yield* body
		assert.deepEqual(notices, [], "no advice a statement states is warned of")
		return answer
	})

/**
 * What the engine answers a schema: it compiles, `read` a statement probing Mark by an index, with `secondaryIndexes`
 * secondary B-tree indexes created on Mark; or it refuses, in `messages`.
 */
type Verdict =
	| { readonly kind: "compiles"; readonly read: string; readonly secondaryIndexes: number }
	| { readonly kind: "refused"; readonly messages: ReadonlyArray<string> }

/** A module of the fixture, and what the engine answers it. */
interface Judged {
	readonly schema: string
	readonly verdict: Verdict
}

/** GZ0090's message of a form the engine does not plan. */
const notImplemented = (form: string): string => `GZ0090 this engine does not implement ${form} yet`

/** Where a test is a value: every place but a projected attribute's own, under any term but the five named. */
const outsideHead =
	"as a value outside a program's projected attribute, or inside one under a term other than a conditional, a cast, a negation, a conjunction or a disjunction"

const judged: Arr.NonEmptyReadonlyArray<Judged> = [
	{ schema: "gap.schema.ts", verdict: { kind: "compiles", read: "shown", secondaryIndexes: 0 } },
	{
		schema: "compared.schema.ts",
		verdict: {
			kind: "refused",
			messages: [
				notImplemented(`a semijoin ${outsideHead}`),
				notImplemented(`an antijoin ${outsideHead}`)
			]
		}
	},
	{
		schema: "unkeyed.schema.ts",
		verdict: { kind: "compiles", read: "tagged", secondaryIndexes: 1 }
	},
	{
		schema: "sought.schema.ts",
		verdict: { kind: "compiles", read: "tagged", secondaryIndexes: 1 }
	},
	{
		schema: "undigested.schema.ts",
		verdict: {
			kind: "refused",
			messages: [
				"GZ0305 a read binds the text `note` of `Marks.Mark` by equality, but it has no byte bound, `Marks.Mark` declares no digest of it and the read binds no key; declare a SHA-256 digest field beside it and read by it"
			]
		}
	}
]

const CREATE_MARK_INDEX = regex('CREATE INDEX(?: CONCURRENTLY)? "[^"]+" ON "Marks"\\."Mark"')

/**
 * The schema that states a semijoin as a projected attribute compiles, whether keyed, unkeyed with no other reader
 * (planning one secondary B-tree index on Mark(tag)), or beside another read on the same prefix (sharing that one
 * index); a test compared, and one binding an unbounded text with no digest, are refused by the message of that case.
 */
export const aProjectedTestCompilesAndEachRefusalNamesItsCase = property.exhaust(
	finite((source) => source.draw(element(judged))),
	{
		needs: { db: Database.fresh(empty), checkout: Checkout.dir },
		situations: [],
		check:
			({ db, checkout }) =>
			({ schema, verdict }) =>
				Effect.scoped(
					Effect.gen(function* () {
						const checkoutRoot = yield* checkout
						const clone = yield* db
						const fs = yield* FileSystem.FileSystem
						const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-semijoin-value-" })
						yield* projectAt(checkoutRoot, dir, schema)
						const generated = yield* grizzle(
							checkoutRoot,
							dir,
							["generate", "grizzle.config.ts"],
							clone.member,
							clone.name,
							asSuperuser
						)
						const printed = Arr.join(generated.lines, "; ")
						if (verdict.kind === "refused") {
							assert.ok(generated.status !== 0, `${schema} is refused: ${printed}`)
							for (const message of verdict.messages) {
								assert.ok(
									Arr.some(generated.lines, Str.endsWith(message)),
									`${schema} is refused by "${message}": ${printed}`
								)
							}
							return
						}
						assert.equal(generated.status, 0, `${schema} compiles: ${printed}`)
						const drafted = yield* grizzle(
							checkoutRoot,
							dir,
							["migrate", "new", "grizzle.config.ts", "init"],
							clone.member,
							clone.name,
							asSuperuser
						)
						assert.equal(
							drafted.status,
							0,
							`${schema} drafts migration: ${Arr.join(drafted.lines, "; ")}`
						)
						const folder = `${dir}/migrations/${root}/1_init`
						const sqlFiles = Arr.filter(yield* fs.readDirectory(folder), (name) =>
							SQL_FILE.test(name)
						)
						let markSecondaryIndexes = 0
						for (const file of sqlFiles) {
							const sql = yield* fs.readFileString(`${folder}/${file}`)
							for (const line of Str.split(sql, "\n")) {
								if (CREATE_MARK_INDEX.test(line)) {
									markSecondaryIndexes += 1
								}
							}
						}
						assert.equal(
							markSecondaryIndexes,
							verdict.secondaryIndexes,
							`${schema} emits ${String(verdict.secondaryIndexes)} secondary index(es) on Mark`
						)
						const readOf = yield* generatedReads(
							dir,
							generatedModule,
							[verdict.read],
							clone.member,
							clone.name
						)
						const { statement } = readOf(verdict.read)
						const declared = yield* fs.readFileString(`${dir}/${generatedTypes}`)
						assert.ok(
							Str.includes("\treadonly marked: boolean;\n")(declared),
							`${verdict.read}'s attribute is declared a boolean alone, never one that may be absent: ${declared}`
						)
						assert.ok(
							Str.includes('EXISTS (SELECT 1 FROM "Marks"."Mark"')(statement.text),
							`${verdict.read}'s attribute is an EXISTS over Mark: ${statement.text}`
						)
						assert.ok(
							Str.includes('@exists_1 "Marks"."Mark__')(statement.advice) &&
								!Str.includes("SEQ_SCAN(")(statement.advice),
							`${verdict.read}'s test is advised onto an index of Mark, and nothing is scanned: ${statement.advice}`
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "a test is a projected attribute's value, keyed or unkeyed (planning one secondary index without duplication); invalid forms are refused by name"
		},
		box: "the gap's schema, a test compared, an unkeyed mark with no other reader, that mark beside another reader, and an undigested text mark",
		kept: [],
		kills: []
	}
)

/** What a key holds, each a situation a search reaches. */
const holdings = [
	"an item a mark holds",
	"an item no mark holds",
	"a mark of no item",
	"a key of neither"
] as const
type Holding = (typeof holdings)[number]

/** One key's part of the stored relations: what it holds, and its item's pin where it holds one. */
interface Key {
	readonly holds: Holding
	readonly pinned: boolean
}

const hasItem = (key: Key): boolean =>
	key.holds === "an item a mark holds" || key.holds === "an item no mark holds"

const hasMark = (key: Key): boolean =>
	key.holds === "an item a mark holds" || key.holds === "a mark of no item"

/** The keys a case stores over: each read is asked at every one. */
const keyCount = 12

const keyGen: Gen<Key> = (source) => ({
	holds: source.draw(element(holdings)),
	pinned: source.draw(boolean)
})

/** The stored relations, by key: entry `k` is what key `k` holds. */
const storedGen: Gen<ReadonlyArray<Key>> = array(keyGen, { min: keyCount, max: keyCount })

/** Stored relations one of whose keys holds `holds`. */
const holding =
	(holds: Holding): Gen<ReadonlyArray<Key>> =>
	(source) => {
		const stored = source.draw(storedGen)
		const at = source.draw(int(0, keyCount - 1))
		return Arr.map(stored, (key, index) => (index === at ? { ...key, holds } : key))
	}

const aimedStored = aimed<ReadonlyArray<Key>, Holding>(storedGen, {
	"an item a mark holds": holding("an item a mark holds"),
	"an item no mark holds": holding("an item no mark holds"),
	"a mark of no item": holding("a mark of no item"),
	"a key of neither": holding("a key of neither")
})

/** `values` inserted as rows of `table`'s `columns`, where there is one. */
const inserted = (
	session: Pg.Client,
	table: string,
	columns: string,
	values: ReadonlyArray<string>
) =>
	Arr.isReadonlyArrayNonEmpty(values)
		? Effect.asVoid(
				query(session, `INSERT INTO ${table} (${columns}) VALUES ${Arr.join(values, ", ")}`)
			)
		: Effect.void

/**
 * A read whose attribute is a semijoin or an antijoin answers, at every key and over every item, the rows of the same
 * read stated as one rule an answer, and both the rows the stored items and marks decide.
 */
export const aProjectedTestAnswersAsOneRuleAnAnswer = property.explore(aimedStored, {
	needs: { db: Database.fresh(installed) },
	check:
		({ db }, c: Case<Holding>) =>
		(keys) =>
			Effect.scoped(
				Effect.gen(function* () {
					for (const key of keys) {
						c.note(key.holds)
					}
					const clone = yield* db
					const session = yield* client(clone.member, clone.name)
					const read = yield* statementsOf(session)
					yield* inserted(
						session,
						'"Marks"."Item"',
						'"k", "pinned"',
						Arr.flatMap(keys, (key, k) =>
							hasItem(key) ? [`(${String(k)}, ${String(key.pinned)})`] : []
						)
					)
					yield* inserted(
						session,
						'"Marks"."Mark"',
						'"k"',
						Arr.flatMap(keys, (key, k) => (hasMark(key) ? [`(${String(k)})`] : []))
					)
					const marked = (key: Key, k: number) =>
						tupleText({
							k: String(k),
							pinned: boolText(key.pinned),
							marked: boolText(hasMark(key))
						})
					const unmarked = (key: Key, k: number) =>
						tupleText({
							k: String(k),
							pinned: boolText(key.pinned),
							unmarked: boolText(!hasMark(key))
						})
					const role = yield* readRole(session, root)
					yield* warnedOfNone(
						session,
						Effect.gen(function* () {
							const every = Arr.flatMap(keys, (key, k) => (hasItem(key) ? [marked(key, k)] : []))
							for (const name of ["listed", "listedByRules"] as const) {
								assertThat(
									yield* answered(session, role, read(name), []),
									multisetOf(every),
									`${name} answers every item, marked or not`
								)
							}
							for (const [k, key] of keys.entries()) {
								for (const [names, row] of [
									[["shown", "shownByRules"], marked],
									[["bare", "bareByRules"], unmarked]
								] as const) {
									for (const name of names) {
										assertThat(
											yield* answered(session, role, read(name), [String(k)]),
											multisetOf(hasItem(key) ? [row(key, k)] : []),
											`${name} at key ${String(k)}, which holds ${key.holds}`
										)
									}
								}
							}
						})
					)
				})
			),
	oracle: {
		kind: "second-implementation",
		name: "each read's rows computed from the generated items and marks, the same for a test as a value and for one rule an answer"
	},
	kept: [],
	kills: []
})

/** How many marks and how many items a measured installation holds. */
interface Sized {
	readonly marks: number
	readonly items: number
}

/**
 * The measured installations: marks enough that their key index is a tree of two levels and of three, so a plan that
 * read Mark whole for each item would touch its every page that many times.
 */
const sized: Arr.NonEmptyReadonlyArray<Sized> = [
	{ marks: 2_000, items: 64 },
	{ marks: 200_000, items: 256 }
]

/** Every plan node of an EXPLAIN (FORMAT JSON) document, depth first. */
const nodesOf = (plan: Json): ReadonlyArray<JsonObject> => {
	if (!isObject(plan)) {
		return []
	}
	const children = plan.members.get("Plans")
	return [
		plan,
		...(children !== undefined && isArray(children) ? Arr.flatMap(children.items, nodesOf) : [])
	]
}

const numberAt = (node: JsonObject, key: string): number => {
	const value = node.members.get(key)
	return value === undefined ? 0 : (safeInteger(value) ?? 0)
}

const textAt = (node: JsonObject, key: string): string => {
	const value = node.members.get(key)
	return typeof value === "string" ? value : ""
}

/** The first cell a statement answers. */
const firstCell = (session: Pg.Client, sql: string) =>
	Effect.map(query(session, sql), (rows) => defined(rows[0], `the answer of ${sql}`))

/**
 * The read of every item, its attribute a semijoin, costs one probe of Mark's key index for each item: Mark is read
 * by one index scan on its key, looped once an item, whose shared pages are at most, for each item, the index's
 * height, the leaf's right neighbour (where the key sought is that leaf's first) and the heap page of the tuple found.
 */
export const aProjectedTestProbesItsIndexOnceAnItem = property.exhaust(
	finite((source) => source.draw(element(sized))),
	{
		needs: { db: Database.fresh(installed) },
		situations: [],
		check:
			({ db }) =>
			({ marks, items }) =>
				Effect.scoped(
					Effect.gen(function* () {
						const clone = yield* db
						const session = yield* client(clone.member, clone.name)
						const read = yield* statementsOf(session)
						const listed = read("listed")
						const stride = 2 * Math.floor(marks / items)
						for (const sql of [
							"CREATE EXTENSION IF NOT EXISTS pageinspect",
							`INSERT INTO "Marks"."Mark" ("k") SELECT 2 * g FROM pg_catalog.generate_series(1, ${String(marks)}) AS g`,
							`INSERT INTO "Marks"."Item" ("k", "pinned") SELECT ${String(stride)} * j + j % 2, false FROM pg_catalog.generate_series(1, ${String(items)}) AS j`,
							'VACUUM (ANALYZE) "Marks"."Mark"',
							'VACUUM (ANALYZE) "Marks"."Item"'
						]) {
							yield* query(session, sql)
						}
						const inspect = yield* firstCell(
							session,
							"SELECT quote_ident(extnamespace::regnamespace::text) FROM pg_extension WHERE extname = 'pageinspect'"
						)
						const level = Number(
							yield* firstCell(
								session,
								`SELECT (${inspect}.bt_metap('"${root}"."${markKeyIndex}"')).level::text`
							)
						)
						const role = yield* readRole(session, root)
						const { rows, explained } = yield* warnedOfNone(
							session,
							advised(
								session,
								role,
								listed,
								Effect.gen(function* () {
									const answer = yield* rowsOf(session, listed, [])
									const plan = yield* firstCell(
										session,
										`EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, TIMING OFF, FORMAT JSON) ${listed.text}`
									)
									return { rows: answer, explained: plan }
								})
							)
						)
						assert.equal(rows.length, items, "every item is answered once")
						assert.equal(
							Arr.filter(rows, Str.includes("marked=t")).length,
							Math.floor(items / 2),
							"every second item is marked"
						)
						const document = readJson(explained)
						const top =
							document.tag === "Read" && isArray(document.value)
								? document.value.items[0]
								: undefined
						const plan = top !== undefined && isObject(top) ? top.members.get("Plan") : undefined
						const overMark = Arr.filter(
							plan === undefined ? [] : nodesOf(plan),
							(node) => textAt(node, "Relation Name") === "Mark"
						)
						assert.deepEqual(
							Arr.map(overMark, (node) => [
								textAt(node, "Node Type"),
								textAt(node, "Index Name"),
								numberAt(node, "Actual Loops")
							]),
							[["Index Scan", markKeyIndex, items]],
							`Mark is read by one probe of its key index for each item: ${explained}`
						)
						const pages = Arr.reduce(
							overMark,
							0,
							(sum, node) =>
								sum + numberAt(node, "Shared Hit Blocks") + numberAt(node, "Shared Read Blocks")
						)
						const height = level + 1
						assert.ok(
							pages <= items * (height + 2),
							`${String(items)} probes of an index ${String(height)} pages high over ${String(marks)} marks touch at most ${String(items * (height + 2))} pages: ${String(pages)}`
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "the bound: Mark read by one index probe for each item, its pages within the index's height, a neighbour leaf and a heap page each"
		},
		box: "the read of every item with a semijoin its attribute's value, over 2,000 and over 200,000 marks",
		kept: [],
		kills: []
	}
)

/** What a tag holds in the unkeyed-mark schema, each a situation the search reaches. */
const tagHoldings = [
	"an item whose tag one mark holds",
	"an item whose tag several marks hold",
	"an item whose tag no mark holds",
	"a mark whose tag no item holds",
	"a tag of neither"
] as const
type TagHolding = (typeof tagHoldings)[number]

/** One tag's part of the unkeyed stored relations. */
interface TagSlot {
	readonly holds: TagHolding
	readonly pinned: boolean
}

const tagHasItem = (slot: TagSlot): boolean =>
	slot.holds === "an item whose tag one mark holds" ||
	slot.holds === "an item whose tag several marks hold" ||
	slot.holds === "an item whose tag no mark holds"

const tagMarkCount = (slot: TagSlot): number => {
	switch (slot.holds) {
		case "an item whose tag one mark holds":
		case "a mark whose tag no item holds":
			return 1
		case "an item whose tag several marks hold":
			return 2
		case "an item whose tag no mark holds":
		case "a tag of neither":
			return 0
	}
}

/** The tags a case stores over: every read is checked against the model across all tags. */
const tagCount = 8

const tagSlotGen: Gen<TagSlot> = (source) => ({
	holds: source.draw(element(tagHoldings)),
	pinned: source.draw(boolean)
})

const storedTagsGen: Gen<ReadonlyArray<TagSlot>> = array(tagSlotGen, {
	min: tagCount,
	max: tagCount
})

const holdingTag =
	(holds: TagHolding): Gen<ReadonlyArray<TagSlot>> =>
	(source) => {
		const stored = source.draw(storedTagsGen)
		const at = source.draw(int(0, tagCount - 1))
		return Arr.map(stored, (slot, index) => (index === at ? { ...slot, holds } : slot))
	}

const aimedTags = aimed<ReadonlyArray<TagSlot>, TagHolding>(storedTagsGen, {
	"an item whose tag one mark holds": holdingTag("an item whose tag one mark holds"),
	"an item whose tag several marks hold": holdingTag("an item whose tag several marks hold"),
	"an item whose tag no mark holds": holdingTag("an item whose tag no mark holds"),
	"a mark whose tag no item holds": holdingTag("a mark whose tag no item holds"),
	"a tag of neither": holdingTag("a tag of neither")
})

/**
 * Projected semijoins and antijoins over an unkeyed column of Mark, with no other reader of Mark anywhere in the
 * schema, plan one secondary B-tree index on Mark(tag) and answer every item and parameter probe accurately as the
 * read role under their advice, pg_plan_advice warning of none of it.
 */
export const anUnkeyedProjectedTestAnswersFromItsOwnIndex = property.explore(aimedTags, {
	needs: { db: Database.fresh(installedUnkeyed) },
	check:
		({ db }, c: Case<TagHolding>) =>
		(slots) =>
			Effect.scoped(
				Effect.gen(function* () {
					for (const slot of slots) {
						c.note(slot.holds)
					}
					const clone = yield* db
					const session = yield* client(clone.member, clone.name)
					const read = yield* statementsOf<UnkeyedReadName>(session)
					const secondary = yield* query(
						session,
						`SELECT indexname FROM pg_catalog.pg_indexes WHERE schemaname = '${root}' AND tablename = 'Mark' AND indexname <> '${markKeyIndex}'`
					)
					assert.equal(
						secondary.length,
						1,
						`Mark holds exactly one mark-owned secondary index: ${Arr.join(secondary, ", ")}`
					)
					yield* inserted(
						session,
						'"Marks"."Item"',
						'"k", "tag", "pinned"',
						Arr.flatMap(slots, (slot, tag) =>
							tagHasItem(slot) ? [`(${String(tag)}, ${String(tag)}, ${String(slot.pinned)})`] : []
						)
					)
					yield* inserted(
						session,
						'"Marks"."Mark"',
						'"k", "tag"',
						Arr.flatMap(slots, (slot, tag) => {
							const count = tagMarkCount(slot)
							return count === 0
								? []
								: count === 1
									? [`(${String(2 * tag)}, ${String(tag)})`]
									: [
											`(${String(2 * tag)}, ${String(tag)})`,
											`(${String(2 * tag + 1)}, ${String(tag)})`
										]
						})
					)
					const role = yield* readRole(session, root)
					yield* warnedOfNone(
						session,
						Effect.gen(function* () {
							const expectedMarked = Arr.flatMap(slots, (slot, tag) =>
								tagHasItem(slot)
									? [
											tupleText({
												k: String(tag),
												tag: String(tag),
												pinned: boolText(slot.pinned),
												marked: boolText(tagMarkCount(slot) > 0)
											})
										]
									: []
							)
							const expectedUnmarked = Arr.flatMap(slots, (slot, tag) =>
								tagHasItem(slot)
									? [
											tupleText({
												k: String(tag),
												tag: String(tag),
												pinned: boolText(slot.pinned),
												unmarked: boolText(tagMarkCount(slot) === 0)
											})
										]
									: []
							)
							assertThat(
								yield* answered(session, role, read("listedByTag"), []),
								multisetOf(expectedMarked),
								"listedByTag answers every item's unkeyed mark accurately"
							)
							assertThat(
								yield* answered(session, role, read("unmarkedByTag"), []),
								multisetOf(expectedUnmarked),
								"unmarkedByTag answers every item's unkeyed antijoin accurately"
							)
							for (const [k, itemSlot] of slots.entries()) {
								const probeTag = (k + 1) % slots.length
								const probeSlot = defined(slots[probeTag], `tag slot ${String(probeTag)}`)
								assertThat(
									yield* answered(session, role, read("tagged"), [String(k), String(probeTag)]),
									multisetOf(
										tagHasItem(itemSlot)
											? [
													tupleText({
														k: String(k),
														tag: String(k),
														pinned: boolText(itemSlot.pinned),
														marked: boolText(tagMarkCount(probeSlot) > 0)
													})
												]
											: []
									),
									`tagged at item ${String(k)}, tag ${String(probeTag)}`
								)
								assertThat(
									yield* answered(session, role, read("untagged"), [String(k), String(probeTag)]),
									multisetOf(
										tagHasItem(itemSlot)
											? [
													tupleText({
														k: String(k),
														tag: String(k),
														pinned: boolText(itemSlot.pinned),
														unmarked: boolText(tagMarkCount(probeSlot) === 0)
													})
												]
											: []
									),
									`untagged at item ${String(k)}, tag ${String(probeTag)}`
								)
							}
						})
					)
				})
			),
	oracle: {
		kind: "second-implementation",
		name: "each unkeyed mark read's rows computed from the generated items and marks over its mark-owned secondary index"
	},
	kept: [],
	kills: []
})

/**
 * The read of every item whose attribute is a projected semijoin over an unkeyed column of Mark (with no other reader
 * of Mark) probes its own planned B-tree index on Mark(tag) once an item, with 0 Seq Scans and shared pages within,
 * for each item, the index's height, a neighbour leaf and a heap page.
 */
export const anUnkeyedProjectedTestProbesItsOwnIndexOnceAnItem = property.exhaust(
	finite((source) => source.draw(element(sized))),
	{
		needs: { db: Database.fresh(installedUnkeyed) },
		situations: [],
		check:
			({ db }) =>
			({ marks, items }) =>
				Effect.scoped(
					Effect.gen(function* () {
						const clone = yield* db
						const session = yield* client(clone.member, clone.name)
						const read = yield* statementsOf<UnkeyedReadName>(session)
						const listed = read("listedByTag")
						const secondary = yield* query(
							session,
							`SELECT indexname FROM pg_catalog.pg_indexes WHERE schemaname = '${root}' AND tablename = 'Mark' AND indexname <> '${markKeyIndex}'`
						)
						assert.equal(
							secondary.length,
							1,
							`Mark holds exactly one mark-owned secondary index: ${Arr.join(secondary, ", ")}`
						)
						const tagIndex = defined(secondary[0], "the planned secondary index on Mark(tag)")
						const stride = 2 * Math.floor(marks / items)
						for (const sql of [
							"CREATE EXTENSION IF NOT EXISTS pageinspect",
							`INSERT INTO "Marks"."Mark" ("k", "tag") SELECT g, 2 * g FROM pg_catalog.generate_series(1, ${String(marks)}) AS g`,
							`INSERT INTO "Marks"."Item" ("k", "tag", "pinned") SELECT j, ${String(stride)} * j + j % 2, false FROM pg_catalog.generate_series(1, ${String(items)}) AS j`,
							'VACUUM (ANALYZE) "Marks"."Mark"',
							'VACUUM (ANALYZE) "Marks"."Item"'
						]) {
							yield* query(session, sql)
						}
						const inspect = yield* firstCell(
							session,
							"SELECT quote_ident(extnamespace::regnamespace::text) FROM pg_extension WHERE extname = 'pageinspect'"
						)
						const level = Number(
							yield* firstCell(
								session,
								`SELECT (${inspect}.bt_metap('"${root}"."${tagIndex}"')).level::text`
							)
						)
						const role = yield* readRole(session, root)
						const { rows, explained } = yield* warnedOfNone(
							session,
							advised(
								session,
								role,
								listed,
								Effect.gen(function* () {
									const answer = yield* rowsOf(session, listed, [])
									const plan = yield* firstCell(
										session,
										`EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, TIMING OFF, FORMAT JSON) ${listed.text}`
									)
									return { rows: answer, explained: plan }
								})
							)
						)
						assert.equal(rows.length, items, "every item is answered once")
						assert.equal(
							Arr.filter(rows, Str.includes("marked=t")).length,
							Math.floor(items / 2),
							"every second item is marked"
						)
						const document = readJson(explained)
						const top =
							document.tag === "Read" && isArray(document.value)
								? document.value.items[0]
								: undefined
						const plan = top !== undefined && isObject(top) ? top.members.get("Plan") : undefined
						const overMark = Arr.filter(
							plan === undefined ? [] : nodesOf(plan),
							(node) => textAt(node, "Relation Name") === "Mark"
						)
						assert.deepEqual(
							Arr.map(overMark, (node) => [
								textAt(node, "Node Type"),
								textAt(node, "Index Name"),
								numberAt(node, "Actual Loops")
							]),
							[["Index Scan", tagIndex, items]],
							`Mark is read by one probe of its mark-owned tag index for each item: ${explained}`
						)
						const pages = Arr.reduce(
							overMark,
							0,
							(sum, node) =>
								sum + numberAt(node, "Shared Hit Blocks") + numberAt(node, "Shared Read Blocks")
						)
						const height = level + 1
						assert.ok(
							pages <= items * (height + 2),
							`${String(items)} probes of mark-owned index ${tagIndex} (${String(height)} pages high) over ${String(marks)} marks touch at most ${String(items * (height + 2))} pages: ${String(pages)}`
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "the bound: unkeyed Mark read by one probe of its mark-owned secondary index for each item, 0 Seq Scans, pages within index height + 2 each"
		},
		box: "the read of every item with an unkeyed semijoin its attribute's value, over 2,000 and over 200,000 marks",
		kept: [],
		kills: []
	}
)
