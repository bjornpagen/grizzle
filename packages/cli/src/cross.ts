/**
 * `grizzle migrate cross <config> <root> --from <v1 migrations directory> [--rename <v1 layer>=<Next layer>]...`: drafts
 * the crossing of a v1 installation into the Next installation `root` (compiler/ddl Migrate.Crossing) as its next
 * folder, `migrations/<root>/<n>_crossing/`, which `grizzle migrate` then applies in one transaction and records like
 * any folder. The Next installation must be installed already (its first folder applied), in the database v1's
 * installation stands in, which the process's PostgreSQL environment names.
 *
 * The source it sends is read, never written: the v1 snapshot's format (which declared source it is: T1 or C4), its
 * layers' schemas, its relations' tables (derived.tables) and its enumerations' rosters, from `<dir>/snapshot.json`; and
 * each of those tables' columns as the database's catalogue holds them (name, and type: a base type, or a domain over
 * one). A relation the v1 snapshot names that the catalogue does not hold is refused (GZ0925): the catalogue is not this
 * v1 installation's.
 */

import {
	type CrossSource,
	requestLine,
	type V1Relation,
	type V1Roster,
	type V1Stored
} from "@bjornpagen/grizzle-engine/protocol"
import { adminConnection, type Connection, failureOf, utilityMessage } from "@bjornpagen/grizzle-run"
import {
	Array as Arr,
	Console,
	Effect,
	FileSystem,
	Path,
	Predicate,
	Record as Rec,
	Schema,
	String as Str
} from "effect"
import type { ChildProcessSpawner } from "effect/process"
import { type Engine, exchange } from "#cli/engine.ts"
import {
	type CliError,
	CrossSourceUnfit,
	cliError,
	DatabaseFault,
	FolderExists
} from "#cli/errors.ts"
import { fileFault, installationsOf, internal, refusedLines } from "#cli/installations.ts"
import { commit, nextFolder } from "#cli/migrate.ts"
import type { Project } from "#cli/project.ts"

type Services = FileSystem.FileSystem | Path.Path | ChildProcessSpawner.ChildProcessSpawner

type JsonRecord = Readonly<Record<string, unknown>>

const isRecord = (v: unknown): v is JsonRecord => Predicate.isObject(v) && !Arr.isArray(v)

const unfit = (at: string, detail: string): CliError =>
	cliError(new CrossSourceUnfit({ at, detail }))

/** What the v1 snapshot states that a crossing reads: its format, layers, relations' tables and rosters. */
interface V1Snapshot {
	readonly format: string
	/** By schema: its layer's name. */
	readonly layers: ReadonlyMap<string, string>
	/** Every layer's name, in the snapshot's order. */
	readonly layerNames: ReadonlyArray<string>
	/** Each relation's schema, table and name. */
	readonly tables: ReadonlyArray<{
		readonly schema: string
		readonly table: string
		readonly relation: string
	}>
	readonly rosters: ReadonlyArray<V1Roster>
}

/** The v1 snapshot's members a crossing reads, each held to its shape. */
const v1SnapshotOf = (at: string, text: string): Effect.Effect<V1Snapshot, CliError> =>
	Effect.gen(function* () {
		const value: unknown = yield* Schema.decodeEffect(Schema.fromJsonString(Schema.Unknown))(
			text
		).pipe(Effect.mapError(() => unfit(at, "no v1 snapshot: not JSON")))
		if (!isRecord(value)) {
			return yield* unfit(at, "no v1 snapshot: not an object")
		}
		const format = value["format"]
		const levels = value["levels"]
		const derived = value["derived"]
		const rosters = value["rosters"]
		if (
			typeof format !== "string" ||
			!Arr.isArray(levels) ||
			!isRecord(derived) ||
			!isRecord(rosters)
		) {
			return yield* unfit(
				at,
				"no v1 snapshot: it states no format, levels (an array), derived and rosters"
			)
		}
		const layers = new Map<string, string>()
		for (const level of levels) {
			if (
				!isRecord(level) ||
				typeof level["name"] !== "string" ||
				typeof level["schema"] !== "string"
			) {
				return yield* unfit(at, "a v1 level states no name and schema")
			}
			layers.set(level["schema"], level["name"])
		}
		const byTable = derived["tables"]
		if (!isRecord(byTable)) {
			return yield* unfit(at, "the v1 snapshot states no derived.tables")
		}
		const tables: Array<{ schema: string; table: string; relation: string }> = []
		for (const [schema, ts] of Rec.toEntries(byTable)) {
			if (!isRecord(ts)) {
				return yield* unfit(at, `derived.tables.${schema} is no object`)
			}
			for (const [table, t] of Rec.toEntries(ts)) {
				if (!isRecord(t) || typeof t["relation"] !== "string") {
					return yield* unfit(at, `derived.tables.${schema}.${table} states no relation`)
				}
				tables.push({ schema, table, relation: t["relation"] })
			}
		}
		const rostersRead: Array<V1Roster> = []
		for (const [name, slots] of Rec.toEntries(rosters)) {
			if (!Arr.isArray(slots)) {
				return yield* unfit(at, `the roster ${name} is no array`)
			}
			const read: Array<{ kind: "live" | "retired"; handle: string }> = []
			for (const s of slots) {
				if (
					!isRecord(s) ||
					typeof s["handle"] !== "string" ||
					(s["kind"] !== "live" && s["kind"] !== "retired")
				) {
					return yield* unfit(at, `the roster ${name} holds a slot of no handle and kind`)
				}
				read.push({ kind: s["kind"], handle: s["handle"] })
			}
			rostersRead.push({ name, slots: read })
		}
		return { format, layers, layerNames: [...layers.values()], tables, rosters: rostersRead }
	})

/** A text as a string literal: its quotes doubled (standard_conforming_strings, PostgreSQL 19's only setting). */
const literal = (s: string): string => `'${Str.replaceAll("'", "''")(s)}'`

/**
 * Each column of the tables of `schemas`, in attribute order: schema, table, column, the domain's schema and name (empty
 * for a column of a base type), and the base type its chain of domains ends at.
 */
const columnsSql = (schemas: ReadonlyArray<string>): string => `
SELECT n.nspname, c.relname, a.attname,
       CASE WHEN t.typtype = 'd' THEN tn.nspname ELSE '' END,
       CASE WHEN t.typtype = 'd' THEN t.typname ELSE '' END,
       b.typname
  FROM pg_catalog.pg_class c
  JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
  JOIN pg_catalog.pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
  JOIN pg_catalog.pg_type t ON t.oid = a.atttypid
  JOIN pg_catalog.pg_namespace tn ON tn.oid = t.typnamespace
  CROSS JOIN LATERAL (
    WITH RECURSIVE chain(oid, typtype, typbasetype, typname) AS (
      SELECT t.oid, t.typtype, t.typbasetype, t.typname
      UNION ALL
      SELECT bt.oid, bt.typtype, bt.typbasetype, bt.typname
        FROM chain JOIN pg_catalog.pg_type bt ON bt.oid = chain.typbasetype
       WHERE chain.typtype = 'd'
    )
    SELECT typname FROM chain WHERE typtype <> 'd'
  ) b
 WHERE c.relkind IN ('r', 'p') AND n.nspname IN (${Arr.join(Arr.map(schemas, literal), ", ")})
 ORDER BY n.nspname, c.relname, a.attnum`

/** The v1 relations with the catalogue's columns; a relation whose table the catalogue lacks is refused. */
const relationsOf = (
	db: Connection,
	at: string,
	v1: V1Snapshot
): Effect.Effect<ReadonlyArray<V1Relation>, CliError> =>
	Effect.gen(function* () {
		const schemas = Arr.dedupe(Arr.map(v1.tables, (t) => t.schema))
		const answer = yield* Effect.tryPromise({
			try: () => db.flight([utilityMessage(columnsSql(schemas))]).answers[0],
			catch: (e) => {
				const f = failureOf(e)
				return cliError(new DatabaseFault({ detail: `reading v1's catalogue: ${f.message}` }))
			}
		})
		const byTable = new Map<string, Array<{ column: string; stored: V1Stored }>>()
		for (const [
			schema = "",
			table = "",
			column = "",
			dSchema = "",
			dName = "",
			base = ""
		] of answer.rows) {
			const key = `${schema}.${table}`
			const stored: V1Stored =
				dName === ""
					? { kind: "base", base }
					: { kind: "domain", schema: dSchema, name: dName, base }
			const held = byTable.get(key) ?? []
			held.push({ column, stored })
			byTable.set(key, held)
		}
		const relations: Array<V1Relation> = []
		for (const t of v1.tables) {
			const columns = byTable.get(`${t.schema}.${t.table}`)
			const layer = v1.layers.get(t.schema)
			if (columns === undefined) {
				return yield* unfit(
					at,
					`the database holds no table ${t.schema}.${t.table} for v1's ${t.relation}: it is not this v1 installation's catalogue`
				)
			}
			relations.push({
				placement: layer === undefined ? { kind: "internals" } : { kind: "layer", name: layer },
				relation: t.relation,
				schema: t.schema,
				table: t.table,
				columns
			})
		}
		return relations
	})

/** `grizzle migrate cross`: the crossing of the v1 installation at `from` into `root`, drafted as its next folder. */
export const migrateCross = (
	project: Project,
	engine: Engine,
	root: string,
	from: string,
	renames: ReadonlyArray<{ readonly from: string; readonly to: string }>,
	logins: ReadonlyArray<{ readonly from: string; readonly to: string }>
): Effect.Effect<void, CliError, Services> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		const installations = yield* installationsOf(project)
		const installation = Arr.findFirst(installations, (i) => i.root === root)
		if (installation._tag === "None") {
			return yield* unfit(project.configFile, `the project declares no installation ${root}`)
		}
		const snapshotAt = `migrations/${root}/snapshot.json`
		const present = yield* fs
			.exists(path.join(project.root, snapshotAt))
			.pipe(Effect.mapError(fileFault(snapshotAt)))
		if (!present) {
			return yield* unfit(
				snapshotAt,
				`the Next installation ${root} is not installed yet: grizzle migrate new and grizzle migrate install it fresh first`
			)
		}
		const snapshot = yield* fs
			.readFileString(path.join(project.root, snapshotAt))
			.pipe(Effect.mapError(fileFault(snapshotAt)))
		const v1At = path.resolve(project.root, from, "snapshot.json")
		const v1Text = yield* fs
			.readFileString(v1At)
			.pipe(Effect.mapError(() => unfit(v1At, "no v1 snapshot.json")))
		const v1 = yield* v1SnapshotOf(v1At, v1Text)
		const relations = yield* Effect.scoped(
			Effect.gen(function* () {
				const db = yield* Effect.mapError(adminConnection, (u) =>
					cliError(new DatabaseFault({ detail: `connecting: ${u.detail}` }))
				)
				return yield* relationsOf(db, v1At, v1)
			})
		)
		const source: CrossSource = {
			format: v1.format,
			layers: v1.layerNames,
			logins,
			relations,
			renames,
			rosters: v1.rosters
		}
		const folder = yield* nextFolder(project, root, "crossing")
		const target = `migrations/${root}/${folder}`
		const exists = yield* fs
			.exists(path.join(project.root, target))
			.pipe(Effect.mapError(fileFault(target)))
		if (exists) {
			return yield* cliError(new FolderExists({ folder: target }))
		}
		const answer = yield* exchange(engine, requestLine({ kind: "cross", root, snapshot, source }))
		switch (answer.kind) {
			case "migrations": {
				const [m, ...more] = answer.migrations
				if (m.root !== root || more.length > 0 || m.change.kind !== "folder") {
					return yield* internal(
						"the engine answered a crossing with another change than one folder of its installation"
					)
				}
				yield* commit(project, root, folder, false, m.change)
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
