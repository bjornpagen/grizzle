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

import { adminConnection, type PipelinedConnection } from "@bjornpagen/grizzle-run"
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
import {
	adminConnectionError,
	type CliError,
	CrossSourceUnfit,
	cliError,
	DatabaseFault
} from "#cli/errors.ts"
import { assertInternalsV2 } from "#cli/format-migration.ts"
import { installationsOf, internal, nextFolder, refusedLines } from "#cli/installations.ts"
import { commit, verifyFolder } from "#cli/migrate.ts"
import type { Project } from "#cli/project.ts"
import {
	decodeSnapshotBytes,
	snapshotCompressedName,
	snapshotPlainName
} from "#cli/snapshot-file.ts"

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
       b.spelling, coalesce(f.attname::text,''),
       CASE WHEN ft.typnamespace = 'pg_catalog'::pg_catalog.regnamespace AND f.atttypmod < 0
            THEN ft.typname::text ELSE '' END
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
    SELECT oid, CASE WHEN oid = 'pg_catalog.numeric'::pg_catalog.regtype AND modifier >= 0
                THEN pg_catalog.replace(pg_catalog.format_type(oid, modifier), ',', ', ')
                ELSE typname::text END AS spelling
      FROM chain WHERE typtype <> 'd'
  ) b
  JOIN pg_catalog.pg_type bt ON bt.oid = b.oid
  LEFT JOIN pg_catalog.pg_attribute f ON bt.typtype = 'c' AND f.attrelid = bt.typrelid
                                    AND f.attnum > 0 AND NOT f.attisdropped
  LEFT JOIN pg_catalog.pg_type ft ON ft.oid = f.atttypid
 WHERE c.relkind IN ('r', 'p') AND n.nspname::text = ANY (ARRAY[${Arr.join(Arr.map(schemas, literal), ", ")}]::text[])
 ORDER BY n.nspname, c.relname, a.attnum, f.attnum`

/** The ordered column pairs of each checked foreign key in the same schema. */
const keysSql = (schemas: ReadonlyArray<string>) => `
SELECT n.nspname, c.relname, k.conname, r.relname, a.attname, b.attname
 FROM pg_catalog.pg_constraint k
 JOIN pg_catalog.pg_class c ON c.oid=k.conrelid
 JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
 JOIN pg_catalog.pg_class r ON r.oid=k.confrelid AND r.relnamespace=n.oid
 CROSS JOIN LATERAL pg_catalog.generate_subscripts(k.conkey,1) i
 JOIN pg_catalog.pg_attribute a ON a.attrelid=k.conrelid AND a.attnum=k.conkey[i] AND NOT a.attisdropped
 JOIN pg_catalog.pg_attribute b ON b.attrelid=k.confrelid AND b.attnum=k.confkey[i] AND NOT b.attisdropped
 WHERE k.contype='f' AND k.convalidated AND k.conenforced
   AND n.nspname::text = ANY (ARRAY[${Arr.join(Arr.map(schemas, literal), ", ")}]::text[])
 ORDER BY k.oid,i`

interface ForeignKey {
	readonly schema: string
	readonly source: string
	readonly name: string
	readonly target: string
	readonly local: Array<string>
	readonly referenced: Array<string>
}

const referencesOf = (db: PipelinedConnection, v1: V1Snapshot, schemas: ReadonlyArray<string>) =>
	Effect.gen(function* () {
		const keys: Array<ForeignKey> = []
		if (v1.families.length === 0) {
			return keys
		}
		const result = yield* Effect.promise(() => db.utility(keysSql(schemas)))
		if (result.tag === "Failed") {
			return yield* cliError(
				new DatabaseFault({ detail: `reading v1's foreign keys: ${result.failure.message}` })
			)
		}
		for (const [schema = "", source = "", name = "", target = "", local = "", remote = ""] of result
			.answer.rows) {
			const prior = keys.at(-1)
			if (
				prior === undefined ||
				prior.schema !== schema ||
				prior.source !== source ||
				prior.name !== name ||
				prior.target !== target
			) {
				keys.push({ schema, source, name, target, local: [local], referenced: [remote] })
			} else {
				prior.local.push(local)
				prior.referenced.push(remote)
			}
		}
		return keys
	})

const chainsOf = (
	v1: V1Snapshot,
	schema: string,
	table: string,
	keys: ReadonlyArray<ForeignKey>
): V1Relation["chains"] => {
	const chains: Array<V1Relation["chains"][number]> = []
	for (const f of v1.families) {
		if (f.member !== table || f.schema !== schema) {
			continue
		}
		const matches = (source: string, names: ReadonlyArray<string>) =>
			Arr.filter(
				keys,
				(k) =>
					k.schema === schema &&
					k.source === source &&
					k.target === table &&
					names.includes(k.name) &&
					k.local.length === f.keys.length + 2 + f.sums.length
			)
		const heads = matches(f.owner, f.heads)
		const links = matches(f.member, f.links)
		const [head] = heads
		const [link] = links
		if (
			heads.length === 1 &&
			links.length === 1 &&
			head !== undefined &&
			link !== undefined &&
			Arr.every(head.referenced, (c, i) => link.referenced[i] === c)
		) {
			chains.push({
				count: f.count,
				head: head.local,
				keys: f.keys,
				link: link.local,
				owner: f.owner,
				sums: f.sums,
				target: head.referenced
			})
		}
	}
	return chains
}

/** The v1 relations with the catalogue's columns; a relation whose table the catalogue lacks is refused. */
const relationsOf = (
	db: PipelinedConnection,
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
			base = "",
			field = "",
			fieldType = ""
		] of answer.rows) {
			const byTable = bySchema.get(schema) ?? new Map<string, Columns>()
			const held = byTable.get(table) ?? []
			const last = held.at(-1)
			const stored: V1Stored =
				dName === ""
					? { kind: "base", base }
					: field === ""
						? { kind: "domain", schema: dSchema, name: dName, base }
						: {
								kind: "variant",
								schema: dSchema,
								name: dName,
								base,
								fields: [
									...(last?.column === column && last.stored.kind === "variant"
										? last.stored.fields
										: []),
									{ column: field, type: fieldType }
								]
							}
			if (last?.column === column) {
				if (last.stored.kind !== "variant" || stored.kind !== "variant" || fieldType === "") {
					return yield* unfit(at, `unsupported source composite ${schema}.${table}.${column}`)
				}
				held.pop()
			}
			held.push({ column, generation: generated === "s" ? "generated" : "plain", stored })
			byTable.set(table, held)
			bySchema.set(schema, byTable)
		}
		const keys = yield* referencesOf(db, v1, schemas)
		const relations: Array<V1Relation> = []
		for (const t of v1.tables) {
			const columns = bySchema.get(t.schema)?.get(t.table)
			if (columns === undefined) {
				return yield* unfit(
					at,
					`the database holds no table ${t.schema}.${t.table} for v1's ${t.relation}: it is not this v1 installation's catalogue`
				)
			}
			relations.push({ ...t, columns, chains: chainsOf(v1, t.schema, t.table, keys) })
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
		const v1Dir = path.resolve(project.root, from)
		const v1PlainAt = path.join(v1Dir, snapshotPlainName)
		const v1GzAt = path.join(v1Dir, snapshotCompressedName)
		const hasV1Plain = yield* fs.exists(v1PlainAt).pipe(Effect.orElseSucceed(() => false))
		const hasV1Gz = yield* fs.exists(v1GzAt).pipe(Effect.orElseSucceed(() => false))
		if (hasV1Plain && hasV1Gz) {
			return yield* unfit(
				v1Dir,
				`holds both ${snapshotPlainName} and ${snapshotCompressedName}; keep only one`
			)
		}
		if (!hasV1Plain && !hasV1Gz) {
			return yield* unfit(v1PlainAt, "no v1 snapshot.json")
		}
		const v1At = hasV1Gz ? v1GzAt : v1PlainAt
		const v1Bytes = yield* fs
			.readFile(v1At)
			.pipe(
				Effect.mapError(() =>
					unfit(v1At, `no v1 ${hasV1Gz ? snapshotCompressedName : snapshotPlainName}`)
				)
			)
		const v1Decoded = decodeSnapshotBytes(v1Bytes, hasV1Gz)
		if (Result.isFailure(v1Decoded)) {
			return yield* unfit(v1At, v1Decoded.failure)
		}
		const v1Text = v1Decoded.success
		const read = readV1Snapshot(v1Text)
		if (read.kind === "malformed") {
			return yield* unfit(v1At, read.detail)
		}
		const v1 = read.value
		const relations = yield* Effect.scoped(
			Effect.gen(function* () {
				const db = yield* Effect.mapError(adminConnection, (u) =>
					adminConnectionError(u, "connecting")
				)
				yield* assertInternalsV2(
					db,
					project.configFile,
					"cross",
					Arr.map(installations, (i) => ({ root: i.root, internals: `__grizzle__${i.root}` }))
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
