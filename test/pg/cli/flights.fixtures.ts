/**
 * What flights.test.ts reads: a schema whose login writes its one relation through flights (physical/ddl/flights.ts), at
 * three versions, and the run of its rolling deploy through the command line: generate and migrate a first generation,
 * a program-only change to a second, which drafts no folder, a call of the first generation's flight after it, a table
 * change refused while the first is active, the first retired, and the table change migrated.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect, FileSystem, String as Str } from "effect"
import { flightsDirectory, flightFiles } from "#cli/files.ts"
import { generationSchema } from "#compiler/physical/ddl/flights.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { natural } from "#compiler/public/fields.ts"
import { param, query } from "#compiler/public/query.ts"
import { key, login, on, relation, role, schema } from "#compiler/public/schema.ts"
import { workload } from "#compiler/public/workload.ts"
import { defineConfig } from "#index.ts"
import { chunked, jsonOf } from "#test/support/chunked.ts"
import { migrationFolders } from "#test/support/migrate/kit.ts"
import {
	type CliRun,
	cliOver,
	configName,
	connectionOf,
	ownerOn,
	workspace
} from "#test/support/pg/cli/support.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/**
 * A version of the schema: `first`, Note(user, tag, n) keyed by (user, tag), its login's writer adding a note; `second`,
 * the same tables and program, which writes its parameter tag to n too, a change of its flight's body alone; `keyed`, Note keyed by n besides, a change of the table both generations write.
 */
type NotesVersion = "first" | "second" | "keyed"

/** How often a deploy migrates at the program-only change: once, or twice, the second an install that holds it. */
export type Migrations = "once" | "twice"

/** Each case's migrations at the program-only change (Migrations). */
const migrationsRoster: Arr.NonEmptyReadonlyArray<Migrations> = ["once", "twice"]

/** The box of a case: how often it migrates at the program-only change. */
export const migrationsGen: Gen<Migrations> = element(migrationsRoster)

/** The schema at `version` under `name`, its login `app` writing Note through its writer. */
const notesSchema = (name: string, version: NotesVersion) => {
	const Note = relation("Note", { user: natural, tag: natural, n: natural }, ["user", "tag"])
	const base = schema(name, [Note], version === "keyed" ? [key(on(Note, "n"))] : [])
	const writer = role(
		base,
		"writer",
		{ Note },
		{ writes: { Note: "insert" }, contexts: [], scope: {} }
	)
	const add =
		version === "second"
			? ChangeSet.empty(writer).insert(
					writer.relations.Note,
					query(writer).rule((r) =>
						r.find({
							user: param("user", natural),
							tag: param("tag", natural),
							n: param("tag", natural)
						})
					)
				)
			: ChangeSet.empty(writer).insert(
					writer.relations.Note,
					query(writer).rule((r) =>
						r.find({
							user: param("user", natural),
							tag: param("tag", natural),
							n: param("n", natural)
						})
					)
				)
	return {
		schema: base,
		login: login(base, "app", [writer], {
			connections: 1000,
			sla: { millis: 600_000 },
			workload: [workload(writer, { add })]
		})
	}
}

/** What a rolling deploy's run showed, at each step the test judges (runDeploy). */
interface DeployRun {
	/** Each command line's run, in order, by what it was: its argument, its exit code and what it printed. */
	readonly commands: ReadonlyArray<{ readonly step: string; readonly ran: CliRun }>
	/** The first and second generations, by id, as flights/manifest.json named them. */
	readonly first: string
	readonly second: string
	/** The migration folders on disk after the first version's generate, and after the second's. */
	readonly foldersFirst: number
	readonly foldersSecond: number
	/** Each function of the first generation's schema: its owner, whether a definer, and the roles holding EXECUTE. */
	readonly installed: ReadonlyArray<{
		readonly fn: string
		readonly owner: string
		readonly definer: boolean
		readonly executors: ReadonlyArray<string>
	}>
	/** The installation's writer, as the catalog names its role. */
	readonly writer: string
	/** The first generation's flight called after the second migrated: its SQLSTATE, none where it succeeded. */
	readonly rolling: string | undefined
	/** The same call after the first was retired. */
	readonly retired: string | undefined
	/** Whether each generation's schema stands after the retire: the first's, the second's. */
	readonly standing: readonly [boolean, boolean]
}

/** The generation flights/manifest.json of the schema `name` in `ws` names. */
const generationIn = (ws: string, name: string) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const text = yield* fs.readFileString(
			`${ws}/migrations/${name}/${flightsDirectory}/${flightFiles.manifest}`
		)
		const manifest = jsonOf(chunked(text))
		const generation =
			typeof manifest === "object" && manifest !== null && "generation" in manifest
				? manifest.generation
				: undefined
		return typeof generation === "string"
			? generation
			: assert.fail(`flights/manifest.json names its generation: ${text}`)
	})

/** The migration folders on disk of the schema `name` in `ws`. */
const foldersIn = (ws: string, name: string) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const entries = yield* fs.readDirectory(`${ws}/migrations/${name}`)
		return migrationFolders(entries).length
	})

/**
 * The SQLSTATE of a call of the one flight of `schema` the role `role` may execute, none where it succeeded: its
 * input's every attribute a natural, each drawn from `base` by its position, so two calls of distinct bases write
 * distinct notes. The migration identity calls it, holding every theory role's privileges, as a login's session on its
 * role does.
 */
const callFlight = (
	schema: string,
	fn: string,
	inputType: string,
	attributes: number,
	base: number
) =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const values = Array.from({ length: attributes }, (_, i) => String(base * 10 + i + 1))
		const sql = `SELECT ${schema}.${fn}(ROW(${Arr.join(values, ", ")})::${schema}.${inputType})`
		const result = yield* Effect.result(substrate.admin.query(sql, []))
		return result._tag === "Success"
			? undefined
			: result.failure.reason._tag === "ServerError"
				? result.failure.reason.fields.code
				: assert.fail(
						`the call of ${schema}.${fn} reached the server: ${result.failure.reason.message}`
					)
	})

/**
 * Runs a rolling deploy through the command line over one workspace and one database (see the header): the first
 * version generated and migrated; the second generated, migrated `migrations` times, then the first generation's flight
 * called; the keyed version generated and migrated, refused while the first is active; the first retired, its flight
 * called again; the keyed version migrated, then drift.
 */
export const runDeploy = (migrations: Migrations) =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const name = yield* substrate.schema({ create: false, label: "flights" })
		const ws = yield* workspace("flights")
		const commands: Array<DeployRun["commands"][number]> = []
		const configAt = (version: NotesVersion) => {
			const s = notesSchema(name, version)
			return defineConfig({
				installations: () => Promise.resolve({ schemas: [s.schema], logins: [s.login] }),
				migrations: "migrations",
				rolePrefixBytes: 0,
				planAdvice: "pinned",
				connection: Effect.succeed(
					connectionOf(substrate.cluster, ownerOn(substrate.cluster, substrate.database))
				)
			})
		}
		const run = (version: NotesVersion, argv: ReadonlyArray<string>) =>
			Effect.tap(cliOver(ws, configAt(version), [...argv, configName]), (ran) =>
				Effect.sync(() => commands.push({ step: `${Arr.join(argv, " ")} at ${version}`, ran }))
			)
		yield* run("first", ["generate"])
		const foldersFirst = yield* foldersIn(ws, name)
		yield* run("first", ["migrate"])
		const first = yield* generationIn(ws, name)
		const firstSchema = generationSchema(first)
		const installedRows = yield* substrate.admin.queryValues(
			`SELECT p.proname::text, pg_get_userbyid(p.proowner)::text, p.prosecdef::text,
				(SELECT string_agg(pg_get_userbyid(a.grantee)::text, ',' ORDER BY 1)
					FROM aclexplode(p.proacl) a WHERE a.privilege_type = 'EXECUTE')
			FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = $1 ORDER BY 1`,
			[firstSchema]
		)
		const installed = Arr.map(installedRows, ([fn, owner, definer, executors]) => ({
			fn: String(fn),
			owner: String(owner),
			definer: definer === "true",
			executors: typeof executors === "string" ? Str.split(executors, ",") : []
		}))
		const writer = defined(installed[0], "the first generation installs a function").owner
		const [callRow] = yield* substrate.admin.queryValues(
			`SELECT p.proname::text, t.typname::text, t.typrelid::regclass::text,
				(SELECT count(*) FROM pg_attribute a WHERE a.attrelid = t.typrelid AND a.attnum > 0)::text
			FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace JOIN pg_type t ON t.oid = p.proargtypes[0]
			WHERE n.nspname = $1 ORDER BY 1 LIMIT 1`,
			[firstSchema]
		)
		const [fn, inputType, , attributes] = defined(
			callRow,
			"the first generation's flight of an input"
		)
		const call = (base: number) =>
			callFlight(firstSchema, String(fn), String(inputType), Number(attributes), base)
		yield* run("second", ["generate"])
		const foldersSecond = yield* foldersIn(ws, name)
		const second = yield* generationIn(ws, name)
		yield* run("second", ["migrate"])
		if (migrations === "twice") {
			yield* run("second", ["migrate"])
		}
		const rolling = yield* call(1)
		yield* run("keyed", ["generate"])
		yield* run("keyed", ["migrate"])
		yield* run("keyed", ["retire", "--keep", second])
		const retired = yield* call(2)
		const standingRows = yield* substrate.admin.queryValues(
			"SELECT (SELECT count(*) FROM pg_namespace WHERE nspname = $1)::text, (SELECT count(*) FROM pg_namespace WHERE nspname = $2)::text",
			[firstSchema, generationSchema(second)]
		)
		const [held] = standingRows
		const standing: readonly [boolean, boolean] = [held?.[0] === "1", held?.[1] === "1"]
		yield* run("keyed", ["migrate"])
		yield* run("keyed", ["drift"])
		return {
			commands,
			first,
			second,
			foldersFirst,
			foldersSecond,
			installed,
			writer,
			rolling,
			retired,
			standing
		} satisfies DeployRun
	}).pipe(Effect.scoped)
