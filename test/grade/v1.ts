/**
 * A populated v1 `qti` installation on a throwaway PostgreSQL 19 database: PS-1280's timeback history at its verified
 * head, its catalog from the sealed SQL (sealed.ts, every file's digest checked first), its roles under a prefix of the
 * case's own, its ledger as v1's migrate leaves a completed folder (engine/src/deploy/ledger at grizzle 2248ec04: one
 * folder row per applied folder, its files and their digests, the head at the last folder's target, complete, the run
 * empty), and synthetic rows of the shapes QTI's loader writes: packages sealed with their manifests and documents,
 * content by its SHA-256, rubric families of several versions. No production row, dump or student datum: every text
 * is generated here.
 */

import { DevtoolFailure } from "@bjornpagen/devtools/devtool"
import { Array as Arr, Effect, FileSystem, Order, Record as Rec, String as Str } from "effect"
import { exec, fail, oneLine, type Run, type Services } from "#test/e2e/harness.ts"
import { type Server, session, scalar, show, timed } from "#test/grade/pg.ts"
import { v1Files, v1Folders, v1Head, v1Roles, v1Schemas } from "#test/grade/sealed.ts"

/** One case's v1 installation: its database and the prefix its roles carry. */
export interface V1 {
	readonly database: string
	readonly prefix: string
}

/**
 * The synthetic population's sizes. Each is the smallest that gives every case a row of each shape it reads and more
 * than one row per key prefix it ranges.
 *
 * @limitKind derived
 * @owner GRADE (test/grade)
 * @unit rows
 * @scope one case's v1 installation
 * @derivation packages × documents gives several documents under one package key (the (package, path) key's prefix);
 *   families × versions gives a version chain of length 3, so the predecessor reference is exercised past its root
 */
export const population = { packages: 20, documents: 9, families: 10, versions: 3 } as const

/**
 * One content text past PostgreSQL's TOAST threshold, of non-ASCII NFC characters, quotes, newlines and backslashes,
 * so a crossing that rewrites, truncates or re-encodes a stored text cannot carry it unchanged by accident.
 */
const wideText = Str.repeat(1200)('<p class="é">Ünïcode\n\\ ')

/** The rows the population writes, by relation, for the counts every case compares. */
export const populatedRows = {
	"qti.content": population.packages + population.packages * population.documents + 1,
	"qti.package": population.packages,
	"qti.package_manifest": population.packages,
	"qti.document": population.packages * population.documents,
	"rubrics.rubric_version": population.families * population.versions
} as const

/** The role `name` of the v1 SQL under the case's prefix. */
export const roleOf = (v1: V1, name: (typeof v1Roles)[number]): string => `${v1.prefix}${name}`

/** Verifies every sealed file's bytes against its digest, answering how many it read. */
export const verifySealed = (
	run: Run,
	phase: string,
	sealed: string
): Effect.Effect<string, DevtoolFailure, Services> =>
	Effect.gen(function* () {
		const files = [
			...Arr.map(v1Files, (f) => [`${f.folder}/${f.file}`, f.sha256] as const),
			...Arr.map(v1Folders, (f) => [`${f.folder}/meta.json`, f.meta] as const)
		]
		const ran = yield* exec(
			run,
			phase,
			{ side: "repository" },
			"sha256sum",
			Arr.map(files, ([p]) => `${sealed}/${p}`)
		)
		if (ran.exit !== 0) {
			return yield* fail(`sha256sum over the sealed tree ended ${ran.exit}: ${oneLine(ran.stderr)}`)
		}
		const lines = Arr.filter(Str.split("\n")(ran.stdout), (l) => l !== "")
		const wrong = Arr.filter(
			files,
			([p, digest]) => !Arr.some(lines, (l) => l === `${digest}  ${sealed}/${p}`)
		)
		return Arr.isArrayNonEmpty(wrong)
			? yield* fail(
					`the sealed tree's bytes differ from HEADS.md at ${Arr.join(
						Arr.map(wrong, ([p]) => p),
						", "
					)}`
				)
			: `${files.length} sealed files match HEADS.md's digests; head ${Str.slice(0, 8)(v1Head)}`
	})

/** Drops the case's database and roles, if there. */
export const dropV1 = (
	run: Run,
	phase: string,
	server: Server,
	v1: V1
): Effect.Effect<void, DevtoolFailure, Services> =>
	Effect.gen(function* () {
		yield* exec(run, phase, { side: "repository" }, "dropdb", [
			"-h",
			server.socket,
			"--if-exists",
			"--force",
			v1.database
		])
		yield* Effect.scoped(
			Effect.gen(function* () {
				const s = yield* session(server, "postgres", server.superuser)
				yield* Effect.forEach([...v1Roles].reverse(), (r) =>
					s.run(`DROP ROLE IF EXISTS "${roleOf(v1, r)}"`, [])
				)
			})
		)
	})

/**
 * Installs the v1 catalog into a fresh database: each sealed SQL file in order, in one transaction each but the files
 * that build indexes CONCURRENTLY (which v1's migrate ran outside one), then the ledger rows. Answers the elapsed
 * milliseconds.
 */
export const installV1 = (
	run: Run,
	phase: string,
	server: Server,
	sealed: string,
	v1: V1
): Effect.Effect<number, DevtoolFailure, Services> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		yield* dropV1(run, phase, server, v1)
		const [, ms] = yield* timed(
			Effect.gen(function* () {
				const made = yield* exec(run, phase, { side: "repository" }, "createdb", [
					"-h",
					server.socket,
					v1.database
				])
				if (made.exit !== 0) {
					return yield* fail(`createdb ${v1.database}: ${oneLine(made.stderr)}`)
				}
				const vars = Arr.flatMap(v1Roles, (r) => ["-v", `${r}=${roleOf(v1, r)}`])
				for (const f of v1Files) {
					const path = `${sealed}/${f.folder}/${f.file}`
					const text = yield* fs
						.readFileString(path)
						.pipe(Effect.mapError((e) => DevtoolFailure.make({ detail: `${path}: ${e.message}` })))
					const concurrent = Str.includes(" CONCURRENTLY ")(text)
					const ran = yield* exec(run, phase, { side: "repository" }, "psql", [
						"-h",
						server.socket,
						"-d",
						v1.database,
						"-X",
						"-q",
						"-v",
						"ON_ERROR_STOP=1",
						...vars,
						...(concurrent ? [] : ["-1"]),
						"-f",
						path
					])
					if (ran.exit !== 0) {
						return yield* fail(`${f.folder}/${f.file} did not apply: ${oneLine(ran.stderr)}`)
					}
				}
				yield* Effect.scoped(
					Effect.gen(function* () {
						const s = yield* session(server, v1.database, server.superuser)
						yield* s.rows("BEGIN", [])
						for (const folder of v1Folders) {
							const files = Arr.filter(v1Files, (f) => f.folder === folder.folder)
							yield* s.rows(
								`INSERT INTO qti.__ledger(folder, source, target, files, meta, started)
						 VALUES ($1, decode($2, 'hex'), decode($3, 'hex'), $4, decode($5, 'hex'), $4)`,
								[folder.folder, folder.source, folder.target, files.length, folder.meta]
							)
							yield* Effect.forEach(files, (f, i) =>
								s.rows(
									"INSERT INTO qti.__ledger_files(folder, ordinal, file, digest) VALUES ($1, $2, $3, decode($4, 'hex'))",
									[f.folder, i + 1, f.file, f.sha256]
								)
							)
						}
						yield* s.rows(
							"INSERT INTO qti.__ledger_head(head, folder, target, complete) VALUES (true, '2_f', decode($1, 'hex'), true)",
							[v1Head]
						)
						yield* s.rows("COMMIT", [])
					})
				)
			})
		)
		return ms
	})

/** Writes the synthetic population in one transaction (a sealed unit's rows are founded together), answering ms. */
export const populateV1 = (server: Server, v1: V1): Effect.Effect<number, DevtoolFailure> =>
	Effect.scoped(
		Effect.gen(function* () {
			const s = yield* session(server, v1.database, server.superuser)
			const p = population
			const [, ms] = yield* timed(
				Effect.gen(function* () {
					const h = (t: string) => `sha256(convert_to(${t}, 'UTF8'))`
					yield* s.rows("BEGIN", [])
					yield* s.rows(
						`INSERT INTO qti.content(text, digest) SELECT t, ${h("t")}
				 FROM (SELECT 'grade content ' || i AS t FROM generate_series(1, $1::int) i) s`,
						[populatedRows["qti.content"] - 1]
					)
					yield* s.rows(
						`INSERT INTO qti.content(text, digest) VALUES ($1::text, ${h("$1::text")})`,
						[wideText]
					)
					yield* s.rows(
						`INSERT INTO qti.package(package, digest) SELECT ${h("'grade package ' || p")}, ${h("'grade content ' || p")}
				 FROM generate_series(1, $1::int) p`,
						[p.packages]
					)
					yield* s.rows(
						`INSERT INTO qti.package_manifest(package, digest) SELECT ${h("'grade package ' || p")}, ${h("'grade content ' || p")}
				 FROM generate_series(1, $1::int) p`,
						[p.packages]
					)
					yield* s.rows(
						`INSERT INTO qti.document(package, path, identifier, root, extractor, digest)
				 SELECT ${h("'grade package ' || p")}, 'items/i' || d || '.xml', 'item-' || d, 1, 0,
				   ${h("'grade content ' || ($1::int + (p - 1) * $2::int + d)")}
				 FROM generate_series(1, $1::int) p, generate_series(1, $2::int) d`,
						[p.packages, p.documents]
					)
					yield* s.rows(
						`INSERT INTO rubrics.rubric_version(family, version, body, combine, digest, form, model)
				 SELECT 'family-' || f, v, 'rubric body ' || f || '.' || v, 0, ${h("'rubric ' || f || '.' || v")}, 0, 'grade-model'
				 FROM generate_series(1, $1::int) f, generate_series(1, $2::int) v`,
						[p.families, p.versions]
					)
					yield* s.rows("COMMIT", [])
					yield* s.rows("ANALYZE", [])
				})
			)
			return ms
		})
	)

/**
 * The v1 metadata invariants, read before and after every case that changes anything: the ledger's head at 565d1915
 * and complete, both folders recorded with their files' digests, the v1 snapshot guard admitting the head and refusing
 * any other fingerprint, every relation of the installation in its six schemas, no installation role a superuser,
 * replicator, RLS bypasser or role creator, and no table of the installation granted to PUBLIC.
 */
export const v1Invariants = (server: Server, v1: V1): Effect.Effect<string, DevtoolFailure> =>
	Effect.scoped(
		Effect.gen(function* () {
			const s = yield* session(server, v1.database, server.superuser)
			const head = yield* s.rows(
				"SELECT folder, encode(target, 'hex'), complete FROM qti.__ledger_head",
				[]
			)
			const [folder, target, complete] = head[0] ?? []
			if (head.length !== 1 || folder !== "2_f" || target !== v1Head || complete !== true) {
				return yield* fail(`the v1 head is ${show(head)}, not 2_f at ${v1Head} complete`)
			}
			const filesText = Arr.join(
				Arr.map(v1Folders, (folder) =>
					Arr.join(
						Arr.map(
							Arr.filter(v1Files, (f) => f.folder === folder.folder),
							(f, i) => `${f.folder}/${i + 1}/${f.file}/${f.sha256}`
						),
						","
					)
				),
				","
			)
			const recordedRows = yield* s.rows(
				`SELECT coalesce(string_agg(folder || '/' || ordinal || '/' || file || '/' || encode(digest, 'hex'), ',' ORDER BY folder, ordinal), '')
				 FROM qti.__ledger_files`,
				[]
			)
			if (scalar(recordedRows) !== filesText) {
				return yield* fail(
					`the ledger's files are ${scalar(recordedRows)}, not the sealed ${filesText}`
				)
			}
			const foldersText = Arr.join(
				Arr.map(v1Folders, (f) => `${f.folder}/${f.source}/${f.target}/${f.meta}`),
				","
			)
			const folderRows = yield* s.rows(
				`SELECT coalesce(string_agg(folder || '/' || encode(source, 'hex') || '/' || encode(target, 'hex') || '/' || encode(meta, 'hex'), ',' ORDER BY folder), '')
				 FROM qti.__ledger`,
				[]
			)
			if (scalar(folderRows) !== foldersText) {
				return yield* fail(`the ledger's folders are ${scalar(folderRows)}, not ${foldersText}`)
			}
			const runRows = yield* s.rows("SELECT count(*) FROM qti.__ledger_run", [])
			if (scalar(runRows) !== "0") {
				return yield* fail(
					`the ledger's run holds ${scalar(runRows)} rows after a completed folder`
				)
			}
			const roleCountRows = yield* s.rows(
				"SELECT count(*) FROM pg_roles WHERE rolname = ANY($1::text[])",
				[Arr.map(v1Roles, (r) => roleOf(v1, r))]
			)
			if (scalar(roleCountRows) !== `${v1Roles.length}`) {
				return yield* fail(`${scalar(roleCountRows)} of the ${v1Roles.length} v1 roles exist`)
			}
			const guard = yield* s.run("SELECT qti.__snapshot_guard($1)", [v1Head])
			if (guard.tag !== "Done") {
				return yield* fail(`the v1 guard refuses its own head: ${guard.code} ${guard.message}`)
			}
			const other = yield* s.run("SELECT qti.__snapshot_guard($1)", [Str.repeat(32)("00")])
			if (other.tag !== "Refused" || other.code !== "55Z01") {
				return yield* fail("the v1 guard admits a fingerprint that is not its head")
			}
			const roles = yield* s.rows(
				`SELECT rolname FROM pg_roles WHERE starts_with(rolname, $1)
				 AND (rolsuper OR rolreplication OR rolbypassrls OR rolcreaterole OR rolcreatedb)`,
				[v1.prefix]
			)
			if (Arr.isReadonlyArrayNonEmpty(roles)) {
				return yield* fail(`installation roles hold cluster privileges: ${show(roles)}`)
			}
			const publicRows = yield* s.rows(
				`SELECT count(*) FROM information_schema.role_table_grants
				 WHERE grantee = 'PUBLIC' AND table_schema = ANY($1::text[])`,
				[[...v1Schemas]]
			)
			const publicGrants = scalar(publicRows)
			if (publicGrants !== "0") {
				return yield* fail(`${publicGrants} grants of the installation's tables to PUBLIC`)
			}
			const tableRows = yield* s.rows(
				`SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
				 WHERE c.relkind = 'r' AND n.nspname = ANY($1::text[])`,
				[[...v1Schemas]]
			)
			const tables = scalar(tableRows)
			if (tables === "0") {
				return yield* fail("the installation's schemas hold no table")
			}
			return `head 2_f ${Str.slice(0, 8)(v1Head)} complete, ${v1Files.length} files recorded, guard admits only the head, ${tables} tables in ${v1Schemas.length} schemas, no cluster privilege, no PUBLIC grant`
		})
	)

/** The installation's rows by relation, as `relation=count` sorted, plus a digest of every populated row's payload. */
export const v1Rows = (server: Server, v1: V1): Effect.Effect<string, DevtoolFailure> =>
	Effect.scoped(
		Effect.gen(function* () {
			const s = yield* session(server, v1.database, server.superuser)
			const parts = yield* Effect.forEach(Arr.sort(Rec.keys(populatedRows), Order.String), (r) =>
				Effect.flatMap(
					s.rows(
						`SELECT count(*), encode(sha256(convert_to(coalesce(string_agg(t::text, E'\\n' ORDER BY t::text COLLATE "C"), ''), 'UTF8')), 'hex') FROM ${r} t`,
						[]
					),
					(rows) => {
						const [count, digest] = rows[0] ?? []
						return count === `${populatedRows[r]}`
							? Effect.succeed(`${r}=${scalar([[count]])}:${Str.slice(0, 12)(scalar([[digest]]))}`)
							: fail(`${r} holds ${scalar([[count]])} rows, the population ${populatedRows[r]}`)
					}
				)
			)
			return Arr.join(parts, " ")
		})
	)
