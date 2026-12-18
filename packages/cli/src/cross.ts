/**
 * `grizzle migrate cross <config> <root> --from <v1 migrations directory> [--rename <v1 layer>=<Next layer>]...`: drafts
 * the crossing of a v1 installation into the Next installation `root` (Grizzle.Migrate.Crossing) as its next
 * folder, `migrations/<root>/<n>_crossing/`, which `grizzle migrate` then applies in one transaction and records like
 * any folder. The Next installation must be installed already (its first folder applied), in the database v1's
 * installation stands in, which the process's PostgreSQL environment names.
 *
 * The source it sends is read, never written: the v1 snapshot's format (which declared source it is: T1, C4 or H14), its
 * layers' schemas, its relations' tables (derived.tables) and its enumerations' rosters, from `<dir>/snapshot.json`; and
 * each of those tables' columns as the database's catalogue holds them (name, and type: a base type, or a domain over
 * one). A relation the v1 snapshot names that the catalogue does not hold is refused (GZ0926): the catalogue is not this
 * v1 installation's.
 */

import { adminConnection, type Connection } from "@bjornpagen/grizzle-run"
import {
	type CrossSource,
	jsonString,
	requestLine,
	type V1Relation,
	type V1Snapshot,
	readV1Snapshot,
	type V1Stored
} from "@bjornpagen/grizzle-text/protocol"
import { Array as Arr, Console, Effect, FileSystem, Path, Result, String as Str } from "effect"
import type { ChildProcessSpawner } from "effect/process"
import { type Engine, exchange } from "#cli/engine.ts"
import { type CliError, CrossSourceUnfit, cliError, DatabaseFault } from "#cli/errors.ts"
import { installationsOf, internal, refusedLines } from "#cli/installations.ts"
import { commit, nextFolder, verifyFolder } from "#cli/migrate.ts"
import type { Project } from "#cli/project.ts"

type Services = FileSystem.FileSystem | Path.Path | ChildProcessSpawner.ChildProcessSpawner

const unfit = (at: string, detail: string): CliError =>
	cliError(new CrossSourceUnfit({ at, detail }))

/** Each v1 layer has one destination. A repeated declaration cannot let argument order choose where its rows go. */
export const layerRenames = (
	declared: CrossSource["renames"]
): Result.Result<CrossSource["renames"], CliError> => {
	const byLayer = new Map<string, CrossSource["renames"][number]>()
	for (const rename of declared) {
		const prior = byLayer.get(rename.from)
		if (prior !== undefined && prior.to !== rename.to) {
			return Result.fail(
				unfit(
					"grizzle --rename",
					`choose one destination for v1 layer ${jsonString(rename.from)}, given both ${jsonString(prior.to)} and ${jsonString(rename.to)}`
				)
			)
		}
		byLayer.set(rename.from, rename)
	}
	return Result.succeed([...byLayer.values()])
}

/** A text as a string literal: its quotes doubled (standard_conforming_strings, PostgreSQL 19's only setting). */
const literal = (s: string): string => `'${Str.replaceAll("'", "''")(s)}'`

/**
 * Each column of the tables of `schemas`, in attribute order: schema, table, column, its generation (pg_attribute's
 * attgenerated: 's' for a generated column, empty otherwise), the domain's schema and name (empty
 * for a column of a base type), and the base type its chain of domains ends at. Direct numeric
 * attributes carry their precision and scale in atttypmod. For domains the modifier belongs to the
 * domain over the base. PostgreSQL formats that modifier, with Next's space after the comma.
 */
const columnsSql = (schemas: ReadonlyArray<string>): string => `
SELECT n.nspname, c.relname, a.attname, a.attgenerated::text,
       CASE WHEN t.typtype = 'd' THEN tn.nspname ELSE '' END,
       CASE WHEN t.typtype = 'd' THEN t.typname ELSE '' END,
       b.spelling
  FROM pg_catalog.pg_class c
  JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
  JOIN pg_catalog.pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
  JOIN pg_catalog.pg_type t ON t.oid = a.atttypid
  JOIN pg_catalog.pg_namespace tn ON tn.oid = t.typnamespace
  CROSS JOIN LATERAL (
    WITH RECURSIVE chain(oid, typtype, typbasetype, typname, typtypmod, modifier) AS (
      SELECT t.oid, t.typtype, t.typbasetype, t.typname, t.typtypmod, a.atttypmod
      UNION ALL
      SELECT bt.oid, bt.typtype, bt.typbasetype, bt.typname, bt.typtypmod,
             CASE WHEN chain.typtypmod >= 0 THEN chain.typtypmod ELSE chain.modifier END
        FROM chain JOIN pg_catalog.pg_type bt ON bt.oid = chain.typbasetype
       WHERE chain.typtype = 'd'
    )
    SELECT CASE WHEN oid = 'pg_catalog.numeric'::pg_catalog.regtype AND modifier >= 0
                THEN pg_catalog.replace(pg_catalog.format_type(oid, modifier), ',', ', ')
                ELSE typname::text END AS spelling
      FROM chain WHERE typtype <> 'd'
  ) b
 WHERE c.relkind IN ('r', 'p') AND n.nspname::text = ANY (ARRAY[${Arr.join(Arr.map(schemas, literal), ", ")}]::text[])
 ORDER BY n.nspname, c.relname, a.attnum`

/** The v1 relations with the catalogue's columns; a relation whose table the catalogue lacks is refused. */
const relationsOf = (
	db: Connection,
	at: string,
	v1: V1Snapshot
): Effect.Effect<ReadonlyArray<V1Relation>, CliError> =>
	Effect.gen(function* () {
		const schemas = Arr.dedupe(Arr.map(v1.tables, (t) => t.schema))
		const outcome = yield* Effect.promise(() => db.utility(columnsSql(schemas)))
		if (outcome.tag === "Failed") {
			return yield* cliError(
				new DatabaseFault({ detail: `reading v1's catalogue: ${outcome.failure.message}` })
			)
		}
		const answer = outcome.answer
		type Columns = Array<V1Relation["columns"][number]>
		const bySchema = new Map<string, Map<string, Columns>>()
		for (const [
			schema = "",
			table = "",
			column = "",
			generated = "",
			dSchema = "",
			dName = "",
			base = ""
		] of answer.rows) {
			const byTable = bySchema.get(schema) ?? new Map<string, Columns>()
			const stored: V1Stored =
				dName === ""
					? { kind: "base", base }
					: { kind: "domain", schema: dSchema, name: dName, base }
			const held = byTable.get(table) ?? []
			held.push({ column, generation: generated === "s" ? "generated" : "plain", stored })
			byTable.set(table, held)
			bySchema.set(schema, byTable)
		}
		const relations: Array<V1Relation> = []
		for (const t of v1.tables) {
			const columns = bySchema.get(t.schema)?.get(t.table)
			if (columns === undefined) {
				return yield* unfit(
					at,
					`the database holds no table ${t.schema}.${t.table} for v1's ${t.relation}: it is not this v1 installation's catalogue`
				)
			}
			relations.push({ ...t, columns })
		}
		return relations
	})

/** `grizzle migrate cross`: the crossing of the v1 installation at `from` into `root`, drafted as its next folder. */
export const migrateCross = (
	project: Project,
	engine: Engine,
	root: string,
	from: string,
	declared: CrossSource["renames"],
	logins: CrossSource["logins"],
	emptyNext: CrossSource["emptyNext"],
	derivedPairs: CrossSource["derivedPairs"]
): Effect.Effect<void, CliError, Services> =>
	Effect.gen(function* () {
		const renames = yield* Effect.fromResult(layerRenames(declared))
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		const installations = yield* installationsOf(project)
		const installation = Arr.findFirst(installations, (i) => i.root === root)
		if (installation._tag === "None") {
			return yield* unfit(project.configFile, `the project declares no installation ${root}`)
		}
		const head = Arr.last(installation.value.folders)
		if (head._tag === "None") {
			return yield* unfit(
				`migrations/${root}`,
				`the Next installation ${root} is not installed yet: grizzle migrate new and grizzle migrate install it fresh first`
			)
		}
		const snapshot = head.value.text
		const v1At = path.resolve(project.root, from, "snapshot.json")
		const v1Text = yield* fs
			.readFileString(v1At)
			.pipe(Effect.mapError(() => unfit(v1At, "no v1 snapshot.json")))
		const read = readV1Snapshot(v1Text)
		if (read.kind === "malformed") {
			return yield* unfit(v1At, read.detail)
		}
		const v1 = read.value
		const relations = yield* Effect.scoped(
			Effect.gen(function* () {
				const db = yield* Effect.mapError(adminConnection, (u) =>
					cliError(new DatabaseFault({ detail: `connecting: ${u.detail}` }))
				)
				return yield* relationsOf(db, v1At, v1)
			})
		)
		const source: CrossSource = {
			derivedPairs,
			emptyNext,
			format: v1.format,
			layers: v1.layers,
			logins,
			relations,
			renames,
			rosters: v1.rosters
		}
		const folder = nextFolder(installation.value, "crossing")
		const target = `migrations/${root}/${folder}`
		const answer = yield* exchange(engine, requestLine({ kind: "cross", root, snapshot, source }))
		switch (answer.kind) {
			case "migrations": {
				const [m, ...more] = answer.migrations
				if (m.root !== root || more.length > 0 || m.change.kind !== "folder") {
					return yield* internal(
						"the engine answered a crossing with another change than one folder of its installation"
					)
				}
				yield* verifyFolder(project, root, folder, installation.value.folders.length, m.change)
				yield* commit(project, root, folder, m.change)
				yield* Console.log(target)
				return
			}
			case "refused":
				return yield* refusedLines(project, installations, () => undefined, answer.refusals)
			case "ice":
				return yield* internal(`internal compiler error: ${answer.message}`)
			case "unreadable":
				return yield* internal(
					`the engine could not read the request (${answer.code} at ${answer.path}): ${answer.message}`
				)
			case "generated":
			case "plans":
				return yield* internal(`the engine answered a cross request with ${answer.kind}`)
		}
	})
