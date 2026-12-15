/**
 * A write of more than 100 fields, on stock PostgreSQL 19, through the public command line and the generated module:
 * the e2e fixture's Web (test/fixtures/rows-binding/Web.desc) with three relations of 40 text attributes each and a
 * program `addWide` inserting one relation input into each, 120 fields in all, past PostgreSQL's FUNC_MAX_ARGS (100).
 * Drafted, generated and applied, then called under the site login as visitor: the call is accepted, every row it sent
 * is stored as sent (texts holding each character an array or a record literal quotes), and the installed write
 * function takes one parameter a relation input, three, never one a field, each input its own row type (a composite
 * type t__<digest of its heading> in the internals schema). Then each input's row type follows the migrations: a
 * migration dropping addWide keeps its function and its three row types while the generation that serves it does (its
 * bindings run beside the new generation's), every other row type (tagItems' input, the reads' parameters) as it was;
 * one adding it again installs the same names (a row type is named by its heading); one narrowing addWide's first
 * input to WideD, of 39 attributes, installs its heading under a new name in the transaction that creates addWide's
 * new function (one xmin), keeps WideA's while the generation before serves, keeps WideB's and WideC's, and the
 * narrowed call is accepted.
 * Retirement is no step here: a draft of the committed contract again makes no generation, and a declared retirement
 * of a compatible draft is refused (GZ1018), so the retired generation's drops are not reached from the command line.
 *
 * It runs the engine the Idris gate built in the checkout (compiler/compile/build/exec/grizzle-compile), a build output no
 * checkout copy a mutant runs in holds, so it states no kill: its red is the per-field engine before the row ABI (kept
 * case, observed on engine 210968a6), which refuses addWide at the draft, GZ0090, a write of more than 100 parameters.
 *
 * Oracle: the specification: the rows sent, read back by the superuser, and the catalog's row types and functions.
 */

import { compileInputShape } from "@bjornpagen/grizzle-schema/shape"
import { canonical } from "@bjornpagen/grizzle-schema/wire"
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Database, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, Option, Record as Rec, String as Str } from "effect"
import {
	asSuperuser,
	dropRoles,
	grizzleDescribed,
	node,
	printedJson,
	rows
} from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the wide-write test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "wide-write",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "Web"
const module = "test/fixtures/e2e-v1/web.schema.ts"

/** The wide relations, each its own attributes (so each input is its own row type): WideD is WideA narrowed by one. */
type Wide = "WideA" | "WideB" | "WideC" | "WideD"

/**
 * The installation's shapes, one a migration: `wide`, addWide over three relations of 40 attributes; `without`, the
 * relations without addWide; `narrowed`, addWide again with its first input WideD's, of 39 attributes, in WideA's place
 * (WideA stays, unwritten: changing an installed table under its own key is no migration this engine drafts, GZ0090).
 */
type Shape = "wide" | "without" | "narrowed"

/** addWide's relation inputs in `shape`: 120 fields, or 119 when narrowed. */
const inputsOf = (shape: Shape): ReadonlyArray<Wide> =>
	shape === "narrowed" ? ["WideD", "WideB", "WideC"] : ["WideA", "WideB", "WideC"]

/** The installation's wide relations in `shape`. */
const relationsOf = (shape: Shape): ReadonlyArray<Wide> =>
	shape === "narrowed" ? ["WideA", "WideB", "WideC", "WideD"] : ["WideA", "WideB", "WideC"]

/** A relation's attributes: its letter and 0..39, WideD's 0..38. */
const attributesOf = (w: Wide): ReadonlyArray<string> => {
	const letter = Str.toLowerCase(Str.slice(4)(w))
	const count = w === "WideD" ? 39 : 40
	return Arr.map(Arr.range(0, count - 1), (j) => `${letter}${j}`)
}

/** Texts holding every character an array or a record literal quotes, and the texts that read as NULL unquoted. */
const quoting = ["", '"', "\\", ",", "(", ")", "{", "}", " ", "NULL", 'a "b" \\c'] as const

const textType: Plain = { kind: "text", bytes: { kind: "atMost", bytes: 64 }, patterns: [] }

/**
 * The rows a call writes to `w` in `shape`: row i's key (its first attribute) is `<tag><i>` and a quoting text, attribute j
 * the text `i + j` picks.
 */
const rowsOf = (
	w: Wide,
	count: number,
	tag: Tag
): ReadonlyArray<Readonly<Record<string, string>>> =>
	Arr.map(Arr.range(0, count - 1), (i) =>
		Rec.fromEntries(
			Arr.map(attributesOf(w), (a, j): readonly [string, string] => [
				a,
				j === 0
					? `${tag}${i}${quoting[i % quoting.length]}`
					: (quoting[(i + j) % quoting.length] ?? "")
			])
		)
	)

/** A plain JSON value, written by JSON.stringify. */
type Plain = string | number | boolean | ReadonlyArray<Plain> | { readonly [key: string]: Plain }

/** `text` with `fragment` spliced in after `anchor`, which it holds exactly once. */
const spliced = (text: string, anchor: string, fragment: string): string => {
	const parts = Str.split(anchor)(text)
	return parts.length === 2
		? Arr.join(parts, `${anchor}${fragment}`)
		: assert.fail(`Web.desc holds ${anchor} ${parts.length - 1} times, not once`)
}

const relationOf = (w: Wide): Plain => ({
	name: w,
	definition: {
		kind: "base",
		key: [`${Str.toLowerCase(Str.slice(4)(w))}0`],
		writeMode: { kind: "insertOnly", clock: { kind: "own" } },
		attributes: Arr.map(attributesOf(w), (a) => ({
			name: a,
			type: textType,
			writing: { kind: "caller" }
		}))
	}
})

const addWideOf = (shape: Shape): Plain => ({
	name: "addWide",
	mode: "call",
	expected: [],
	gates: [],
	outcome: [],
	reads: [],
	scans: [],
	params: Arr.map(inputsOf(shape), (w) => ({
		name: w,
		type: {
			kind: "relation",
			heading: Arr.map(attributesOf(w), (a) => ({ name: a, type: textType }))
		}
	})),
	strata: [
		{
			lets: [],
			changes: Arr.map(inputsOf(shape), (w) => ({
				op: "insert",
				target: { kind: "relation", name: w },
				branches: [{ guards: [], tuples: { kind: "param", name: w } }]
			}))
		}
	]
})

/** Each plain value's JSON, a comma after each (spliced in before a list's own first element). */
const leading = (values: ReadonlyArray<Plain>): string =>
	Arr.join(
		Arr.map(values, (v) => `${JSON.stringify(v)},`),
		""
	)

/**
 * Web.desc's text in `shape`: the three wide relations and their exports, and (but `without`) addWide and the
 * relations' policies, visitor's to call (a policy no program touches grants nothing, GZ0718); each list's new
 * elements first, written canonically (every set in its one order); its format version and every other node as the
 * fixture holds them.
 */
const wideDesc = (web: string, shape: Shape): string => {
	const program: ReadonlyArray<readonly [string, string]> =
		shape === "without"
			? []
			: [
					['"updatePrograms":[', leading([addWideOf(shape)])],
					[
						'"policies":[',
						leading(
							Arr.map(inputsOf(shape), (w) => ({
								principal: "visitor",
								relation: w,
								rows: { kind: "all" }
							}))
						)
					],
					['"updates":[', leading(["addWide"])]
				]
	const spliceAll = Arr.reduce(
		[
			['"relations":[', leading(Arr.map(relationsOf(shape), relationOf))],
			...program,
			[
				'"exports":[',
				leading([
					...Arr.map(relationsOf(shape), (w): Plain => ({
						export: w,
						kind: "relation",
						module,
						name: w
					})),
					...(shape === "without"
						? []
						: [{ export: "addWide", kind: "updateProgram", module, name: "addWide" }])
				])
			]
		],
		web,
		(text, [anchor, fragment]) => spliced(text, anchor, fragment)
	)
	const parsed: unknown = JSON.parse(spliceAll)
	const written = canonical(compileInputShape, parsed, "$")
	return written.kind === "text"
		? written.text
		: assert.fail(`the wide description: ${written.refusal.path} ${written.refusal.message}`)
}

/** The client: one call of addWide in `shape`, `count` rows keyed by `tag` in each input, its outcome as JSON. */
const clientProgram = (shape: Shape, count: number, tag: Tag) =>
	Arr.join(
		[
			`import { Effect } from "effect"`,
			`import * as G from "@bjornpagen/grizzle/run"`,
			`import * as T from "./test/fixtures/e2e-v1/web.schema.g.js"`,
			`const call = (op) => Effect.runPromise(Effect.result(op).pipe(G.Deadline.within("20 seconds"), Effect.provide(G.NodeDb.layer({ login: T.site, deploymentId: "wide-write", reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } }))))`,
			`const v = G.principal(T.site.roles.visitor, {})`,
			`const r = await call(G.write(T.addWide, { ${Arr.join(
				Arr.map(inputsOf(shape), (w) => `${w}: ${JSON.stringify(rowsOf(w, count, tag))}`),
				", "
			)} }, v))`,
			`console.log(JSON.stringify(r._tag === "Success" ? "written" : [r.failure._tag, JSON.stringify(r.failure, (k, v) => (typeof v === "bigint" ? String(v) : v)).slice(0, 600)]))`
		],
		"\n"
	)

const counts = [1, 3, 12] as const

/** A call's key prefix: the first call's rows, and the rows written after the narrowing. */
type Tag = "w" | "n"

/** One installed row type: its name, its first column (which input's it is), its width and its creating transaction. */
interface RowType {
	readonly name: string
	readonly first: string
	readonly width: string
	readonly xmin: string
}

const sequence = (
	checkoutRoot: string,
	member: Parameters<typeof node>[3],
	database: string,
	count: (typeof counts)[number]
) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-wide-write-" })
			const web = yield* fs.readFileString(`${checkoutRoot}/test/fixtures/rows-binding/Web.desc`)
			yield* fs.writeFileString(
				`${dir}/grizzle.config.ts`,
				`export default { modules: ["Web.schema.ts"], planAdvice: "off", installer: "bootstrapSuperuser", retirements: [] }\n`
			)
			yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
			const q = (sql: string) => rows(member, database, sql)
			/** `shape` drafted as the migration `name`, generated and applied. */
			const applied = (shape: Shape, name: string) =>
				Effect.andThen(
					fs.writeFileString(`${dir}/Web.desc`, wideDesc(web, shape)),
					Effect.forEach(
						[
							["migrate", "new", "grizzle.config.ts", name],
							["generate", "grizzle.config.ts"],
							["migrate", "grizzle.config.ts", "--lock-wait", "2"]
						],
						(argv) =>
							Effect.map(
								grizzleDescribed(checkoutRoot, dir, [`${dir}/Web.desc`], argv, member, database),
								(ran) =>
									assert.equal(
										ran.status,
										0,
										`${shape}: grizzle ${Arr.join(argv, " ")}: ${Arr.join(ran.lines, "; ")}`
									)
							),
						{ discard: true }
					)
				)
			/** One call of addWide in `shape`, accepted, every row stored as sent. */
			const called = (shape: Shape, tag: Tag) =>
				Effect.gen(function* () {
					const answered = yield* node(
						dir,
						clientProgram(shape, count, tag),
						[],
						member,
						database,
						asSuperuser
					)
					assert.equal(answered.status, 0, `the client: ${Arr.join(answered.lines, "; ")}`)
					assert.deepEqual(printedJson(answered), "written", `${shape}: addWide is accepted`)
					yield* Effect.forEach(inputsOf(shape), (w) =>
						Effect.map(
							q(
								`SELECT ${Arr.join(
									Arr.map(attributesOf(w), (a) => `"${a}"`),
									", "
								)} FROM "${root}"."${w}" WHERE "${Str.toLowerCase(Str.slice(4)(w))}0" LIKE '${tag}%' ORDER BY "${Str.toLowerCase(Str.slice(4)(w))}0" COLLATE "C"`
							),
							(stored) =>
								assert.deepEqual(
									stored,
									Arr.map(rowsOf(w, count, tag), (r) =>
										Arr.join(
											Arr.map(attributesOf(w), (a) => r[a] ?? ""),
											"|"
										)
									).sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b))),
									`${shape}: ${w} stores every row as sent`
								)
						)
					)
				})
			/** The installation's row types (composite types named t__ in its internals schema). */
			const rowTypes = Effect.map(
				q(
					`SELECT t.typname, (SELECT a.attname FROM pg_catalog.pg_attribute AS a WHERE a.attrelid = t.typrelid AND a.attnum = 1), (SELECT count(*) FROM pg_catalog.pg_attribute AS a WHERE a.attrelid = t.typrelid AND a.attnum > 0 AND NOT a.attisdropped), t.xmin FROM pg_catalog.pg_type AS t JOIN pg_catalog.pg_namespace AS n ON n.oid = t.typnamespace WHERE n.nspname LIKE '%${root}%' AND t.typtype = 'c' AND t.typname LIKE 't\\_\\_%' ORDER BY 2, 3`
				),
				Arr.map((line): RowType => {
					const [name = "", first = "", width = "", xmin = ""] = Str.split("|")(line)
					return { name, first, width, xmin }
				})
			)
			/** The installation's write functions: each one's arity and creating transaction. */
			const writeFunctions = q(
				`SELECT p.pronargs, p.xmin FROM pg_catalog.pg_proc AS p JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace WHERE n.nspname LIKE '%${root}%' AND p.proname LIKE 'w\\_\\_%' ORDER BY 1`
			)
			/** The one row type leading with `first` of `width` columns. */
			const typeOf = (types: ReadonlyArray<RowType>, first: string, width: number): RowType =>
				Option.getOrElse(
					Arr.findFirst(types, (t) => t.first === first && t.width === String(width)),
					() => assert.fail(`no row type ${first}:${width}: ${JSON.stringify(types)}`)
				)
			const firsts = (types: ReadonlyArray<RowType>) =>
				Arr.map(types, (t) => `${t.first}:${t.width}`)
			const takesThree = (fns: ReadonlyArray<string>) => Arr.filter(fns, Str.startsWith("3|"))

			// 1: addWide installed and called: one row type an input, three parameters
			yield* applied("wide", "init")
			yield* called("wide", "w")
			const wide = yield* rowTypes
			assert.deepEqual(
				firsts(wide),
				["a0:40", "b0:40", "c0:40", "item:2", "tag:1"],
				"one row type an input: addWide's three, tagItems' and the reads' relation parameters'"
			)
			const wideFns = takesThree(yield* writeFunctions)
			assert.equal(wideFns.length, 1, "addWide's function takes one parameter a relation input")

			// 2: addWide dropped from the description: the committed generation's bindings still serve beside the new
			// one (Migrate.Draft's RunsBeside), so its function stands and every row type it takes stands as it was
			yield* applied("without", "without")
			assert.deepEqual(
				takesThree(yield* writeFunctions),
				wideFns,
				"addWide's function stands while its generation serves"
			)
			assert.deepEqual(
				yield* rowTypes,
				wide,
				"a row type stands while a function installed takes it"
			)

			// 3: addWide again: its row types are the same names (a row type is named by its heading)
			yield* applied("wide", "again")
			const again = yield* rowTypes
			assert.deepEqual(
				Arr.map(again, (t) => t.name),
				Arr.map(wide, (t) => t.name),
				"a row type's name is its heading's, whatever installed it"
			)

			// 4: addWide narrowed, WideD's input in WideA's place: its row type is a new name, created in its new function's
			// transaction; WideA's stands beside it while the generation before serves
			yield* applied("narrowed", "narrowed")
			const narrowed = yield* rowTypes
			assert.deepEqual(
				firsts(narrowed),
				["a0:40", "b0:40", "c0:40", "d0:39", "item:2", "tag:1"],
				"WideD's row type beside the serving generation's WideA's"
			)
			const a = typeOf(narrowed, "d0", 39)
			const oldA = typeOf(again, "a0", 40)
			assert.notEqual(a.name, oldA.name, "the narrowed heading is a new row type")
			assert.deepEqual(
				Arr.map([typeOf(narrowed, "b0", 40), typeOf(narrowed, "c0", 40)], (t) => t.name),
				Arr.map([typeOf(again, "b0", 40), typeOf(again, "c0", 40)], (t) => t.name),
				"WideB's and WideC's row types keep their names"
			)
			const narrowedFns = takesThree(yield* writeFunctions)
			assert.ok(
				Arr.contains(narrowedFns, `3|${a.xmin}`),
				`the new row type and addWide's new function are created in one transaction: ${a.xmin} against ${Arr.join(narrowedFns, "; ")}`
			)
			yield* called("narrowed", "n")
		})
	)

/** addWide drafted, generated, applied and called through packages/run on stock PostgreSQL 19. */
export const aWriteOfMoreThanAHundredFieldsIsAcceptedThroughTheGeneratedModule = property.exhaust(
	finite((source) => source.draw(element(counts))),
	{
		needs: { db: Database.fresh(empty), checkout: Checkout.dir },
		situations: [],
		check:
			({ db, checkout }) =>
			(count) =>
				Effect.scoped(
					Effect.gen(function* () {
						const checkoutRoot = yield* checkout
						const clone = yield* db
						yield* dropRoles(clone.member, clone.name, root)
						yield* sequence(checkoutRoot, clone.member, clone.name, count).pipe(
							Effect.ensuring(dropRoles(clone.member, clone.name, root))
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "the rows sent, read back by the superuser, and the catalog's row types and write functions across four migrations"
		},
		box: "three relation inputs of 40 text attributes, 120 fields, one, three or twelve rows each of texts a literal quotes; addWide installed, dropped, installed again, and narrowed to WideD in WideA's place",
		kept: [],
		kills: []
	}
)
