/**
 * GRADE's crossing cases, owned by CUTOVER-CONVERT: the one-shot offline crossing of the populated v1 `qti`
 * installation to Next, driven through its entry point, `crossing/cross.sh <step> <database> <bind.env>` in a worktree
 * of grizzle main, step by step (load, freeze, archive, fence, cross; reopen the rollback; retire the one destructive
 * step), its Next side the stand-in crossing/rehearse/standin.sh writes per database until GENERATIONS and NEXT-TOOLS
 * emit it, on a throwaway database of the case's own. Each case states what the crossing must do and reads the database
 * to see it done: rows preserved both ways, issued revisions unchanged, crash and resume at every step boundary, a kill
 * inside the cross, rollback before every destructive step, the typed refusals (GX001 to GX010), the lost response
 * replayed, no CASCADE, no privilege or replication widening, and the metadata invariants before and after. Where the
 * entry point is absent, every case is red, naming it.
 */

import { DevtoolFailure } from "@bjornpagen/devtools/devtool"
import { awaitFact } from "@bjornpagen/testing/fact"
import { regex } from "arkregex"
import {
	Array as Arr,
	Effect,
	Fiber,
	FileSystem,
	Option,
	Order,
	Record as Rec,
	String as Str
} from "effect"
import { exec, fail, oneLine, type Services } from "#test/e2e/harness.ts"
import { type Context, type GradeCase } from "#test/grade/cases.ts"
import { withV1 } from "#test/grade/mechanics.ts"
import { scalar, session, show, timed } from "#test/grade/pg.ts"
import { qtiNames, qtiRelation, v1Files, v1Head, v1Roles, v1Schemas } from "#test/grade/sealed.ts"
import { populatedRows, roleOf, type V1, v1Invariants, v1Rows } from "#test/grade/v1.ts"

/** The crossing's steps in order, as CUTOVER-CONVERT fixed them; retire alone destroys. */
const steps = ["load", "freeze", "archive", "fence", "cross"] as const
type Step = (typeof steps)[number] | "reopen" | "retire" | "rename"

/** The crossing's typed refusals: SQLSTATE and the refusal's name, raised as the constraint. */
const refusals = {
	ambiguousRoot: ["GX001", "ambiguous_root"],
	halfPresent: ["GX002", "half_present"],
	unaccountedData: ["GX003", "unaccounted_data"],
	headDrift: ["GX004", "head_drift"],
	oldWritersLive: ["GX005", "old_writers_live"],
	catalogChanged: ["GX006", "catalog_changed"],
	privilegeWidened: ["GX008", "privilege_widened"],
	replicationExposed: ["GX009", "replication_exposed"],
	outOfOrder: ["GX010", "out_of_order"]
} as const

const entryOf = (ctx: Context): string => `${ctx.crossing}/crossing/cross.sh`

/**
 * How long the cross may wait on the v1 ledger's exclusive lock, its drain, before it refuses old writers (GX005).
 *
 * @limitKind derived
 * @owner GRADE (test/grade)
 * @unit a PostgreSQL interval
 * @scope one cross step of one GRADE case
 * @derivation a case's database has no writer but the ones the case opens; a writer the case holds open is held until
 *   after the step ends, so any wait refuses it, and this bounds only how long the refusal takes
 */
const lockWait = "2s"

/** Next's qti install for the case's database: the crossing's stand-in, written per database and prefix. */
const nextDirOf = (ctx: Context, v1: V1): string => `${ctx.run.dir}/next/${v1.database}`

/** The case's bind.env: the sealed v1 tree, its role prefix, its head, Next's qti install, the archive, the drain's wait. */
const bindOf = (
	ctx: Context,
	v1: V1,
	head: string
): Effect.Effect<string, DevtoolFailure, Services> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const archive = `${ctx.run.dir}/archive/${v1.database}`
		const file = `${ctx.run.dir}/bind/${v1.database}-${Str.slice(0, 8)(head)}.env`
		const io = (e: { readonly message: string }) => DevtoolFailure.make({ detail: e.message })
		yield* fs.makeDirectory(archive, { recursive: true }).pipe(Effect.mapError(io))
		yield* fs.makeDirectory(`${ctx.run.dir}/bind`, { recursive: true }).pipe(Effect.mapError(io))
		const standin = `${ctx.crossing}/crossing/rehearse/standin.sh`
		const present = yield* fs.exists(standin).pipe(Effect.orElseSucceed(() => false))
		if (!present) {
			return yield* fail(
				`no Next stand-in at ${standin} (CUTOVER-CONVERT's crossing/rehearse/standin.sh)`
			)
		}
		const next = nextDirOf(ctx, v1)
		const made = yield* exec(
			ctx.run,
			"standin",
			{ side: "consumer", dir: ctx.crossing, database: v1.database },
			"bash",
			[standin, v1.database, v1.prefix, `qti_${v1.prefix}`, `${ctx.sealed}/manifest.json`, next]
		)
		if (made.exit !== 0) {
			return yield* fail(
				`standin.sh ended ${made.exit}: ${Str.slice(0, 300)(oneLine(`${made.stderr}\n${made.stdout}`))}`
			)
		}
		yield* fs
			.writeFileString(
				file,
				`V1_DIR=${ctx.sealed}\nV1_PREFIX=${v1.prefix}\nV1_HEAD=${head}\nNEXT_DIR=${next}\nARCHIVE=${archive}\nLOCK_WAIT=${lockWait}\n`
			)
			.pipe(Effect.mapError(io))
		return file
	})

/** One step's run: its exit status and output. */
interface Stepped {
	readonly exit: number
	readonly output: string
}

const runStep = (
	ctx: Context,
	phase: string,
	v1: V1,
	step: Step,
	bind: string
): Effect.Effect<Stepped, DevtoolFailure, Services> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const present = yield* fs.exists(entryOf(ctx)).pipe(Effect.orElseSucceed(() => false))
		if (!present) {
			return yield* fail(
				`no crossing entry point at ${entryOf(ctx)} (CUTOVER-CONVERT's crossing/cross.sh)`
			)
		}
		const ran = yield* exec(
			ctx.run,
			phase,
			{ side: "consumer", dir: ctx.crossing, database: v1.database },
			"bash",
			[entryOf(ctx), step, v1.database, bind]
		)
		return { exit: ran.exit, output: `${ran.stderr}\n${ran.stdout}` }
	})

/** Runs `step`, requiring it to succeed. */
const stepOk = (ctx: Context, phase: string, v1: V1, step: Step, bind: string) =>
	Effect.filterOrElse(
		runStep(ctx, phase, v1, step, bind),
		(s) => s.exit === 0,
		(s) => fail(`crossing step ${step} ended ${s.exit}: ${Str.slice(0, 400)(oneLine(s.output))}`)
	)

/** Where `step` stands among the crossing's ordered steps; reopen and retire stand after them all. */
const stepIndex = (step: Step): number =>
	Option.getOrElse(
		Arr.findFirstIndex(steps, (s) => s === step),
		() => steps.length
	)

/** Runs the steps from `from` through `to`, each required to succeed. */
const stepsOk = (ctx: Context, phase: string, v1: V1, from: Step, to: Step, bind: string) =>
	Effect.forEach(
		steps.slice(stepIndex(from), stepIndex(to) + 1),
		(s) => stepOk(ctx, phase, v1, s, bind),
		{ discard: true }
	)

/** Runs `step`, requiring the crossing's refusal `refusal`: psql's verbose error line with its SQLSTATE, and its name. */
const stepRefused = (
	ctx: Context,
	phase: string,
	v1: V1,
	step: Step,
	bind: string,
	refusal: (typeof refusals)[keyof typeof refusals]
) =>
	Effect.flatMap(runStep(ctx, phase, v1, step, bind), (s) => {
		const [code, name] = refusal
		return s.exit !== 0 &&
			Str.includes(`ERROR:  ${code}:`)(s.output) &&
			Str.includes(name)(s.output)
			? Effect.succeed(`${step} refused ${code} ${name}`)
			: fail(
					`${step} should refuse ${code} ${name}; it ended ${s.exit}: ${Str.slice(0, 300)(oneLine(s.output))}`
				)
	})

/** Writes the case's bind.env and runs the steps through cross, each required to succeed. */
export const crossAll = (ctx: Context, phase: string, v1: V1) =>
	Effect.flatMap(bindOf(ctx, v1, v1Head), (bind) => stepsOk(ctx, phase, v1, "load", "cross", bind))

/** The Next schemas of key qti and its private schema, as they stand: GRZ-2349's qti_<level> and __grizzle_qti. */
const nextObjects = (ctx: Context, v1: V1): Effect.Effect<ReadonlyArray<string>, DevtoolFailure> =>
	Effect.scoped(
		Effect.gen(function* () {
			const s = yield* session(ctx.server, v1.database, ctx.server.superuser)
			const rows = yield* s.rows(
				"SELECT nspname FROM pg_namespace WHERE nspname = '__grizzle_qti' OR nspname = ANY($1::text[]) ORDER BY 1",
				[Rec.values(qtiNames)]
			)
			return Arr.map(rows, (r) => String(r[0]))
		})
	)

/** Requires the v1 installation exactly as before the crossing touched it, and nothing of Next. */
const v1Untouched = (ctx: Context, v1: V1, rowsBefore: string, fenced: boolean) =>
	Effect.gen(function* () {
		const next = yield* nextObjects(ctx, v1)
		if (Arr.isReadonlyArrayNonEmpty(next)) {
			return yield* fail(`Next objects stand where none should: ${Arr.join(next, ", ")}`)
		}
		const rows = yield* v1Rows(ctx.server, v1)
		if (rows !== rowsBefore) {
			return yield* fail(`v1 rows changed: before ${rowsBefore}, now ${rows}`)
		}
		const nextRoles = yield* Effect.scoped(
			Effect.gen(function* () {
				const s = yield* session(ctx.server, v1.database, ctx.server.superuser)
				return yield* s.rows("SELECT rolname FROM pg_roles WHERE starts_with(rolname, $1)", [
					`qti_${v1.prefix}`
				])
			})
		)
		if (Arr.isReadonlyArrayNonEmpty(nextRoles)) {
			return yield* fail(`Next roles stand where none should: ${show(nextRoles)}`)
		}
		if (fenced) {
			return "v1 rows unchanged, nothing of Next"
		}
		const invariants = yield* v1Invariants(ctx.server, v1)
		const admitted = yield* Effect.scoped(
			Effect.gen(function* () {
				const w = yield* session(
					ctx.server,
					v1.database,
					roleOf(v1, "timeback_lists__timeback_writer_app")
				)
				return yield* w.run("SELECT qti.__snapshot_guard($1)", [v1Head])
			})
		)
		return admitted.tag === "Done"
			? `${invariants}; a new v1 writer login is admitted at the head`
			: yield* fail(`a new v1 writer is not admitted after the crossing let go: ${show(admitted)}`)
	})

/**
 * The crossed state, as every completed crossing must leave it: each populated v1 relation's rows under its approved name
 * in the same count, the v1 relations unchanged until retire, __grizzle_qti holding the predecessor digest 565d1915, no
 * table of the qti_ schemas granted to PUBLIC or to a role outside the installation's prefixes (v1's roles, V1_PREFIX,
 * and Next's, qti_V1_PREFIX), every v1 rubric revision's payload the same under qti_rubrics (an attempt pinned to an
 * issued revision reads it as issued, never the latest), and no role of the prefix
 * with a cluster privilege.
 */
const crossed = (ctx: Context, v1: V1, rowsBefore: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const s = yield* session(ctx.server, v1.database, ctx.server.superuser)
			const counts = yield* Effect.forEach(Rec.toEntries(populatedRows), ([rel, n]) =>
				Effect.gen(function* () {
					const target = qtiRelation(rel)
					const thereRows = yield* s.rows("SELECT to_regclass($1) IS NOT NULL", [target])
					const there = scalar(thereRows)
					if (there !== "true") {
						return `${target} missing`
					}
					const differing = yield* s.rows(
						`SELECT count(*) FROM ((SELECT to_jsonb(t) FROM ${rel} t EXCEPT ALL SELECT to_jsonb(u) FROM ${target} u)
						   UNION ALL (SELECT to_jsonb(u) FROM ${target} u EXCEPT ALL SELECT to_jsonb(t) FROM ${rel} t)) d`,
						[]
					)
					const c = scalar(differing)
					return c === "0"
						? ""
						: `${target} and ${rel} differ in ${c} of ${n} rows (payloads compared whole, both ways)`
				})
			)
			const wrong = Arr.filter(counts, (c) => c !== "")
			if (Arr.isArrayNonEmpty(wrong)) {
				return yield* fail(`rows not carried: ${Arr.join(wrong, "; ")}`)
			}
			const rows = yield* v1Rows(ctx.server, v1)
			if (rows !== rowsBefore) {
				return yield* fail(`the crossing changed v1's rows before retire: ${rows}`)
			}
			const tables = yield* s.rows(
				"SELECT format('%I.%I', schemaname, tablename) FROM pg_tables WHERE schemaname = '__grizzle_qti'",
				[]
			)
			let bound = 0
			for (const [t] of tables) {
				const holding = yield* s.rows(
					`SELECT count(*) FROM ${String(t)} r WHERE r::text LIKE '%' || $1 || '%'`,
					[v1Head]
				)
				bound += Number(scalar(holding))
			}
			if (bound === 0) {
				return yield* fail(
					`no row of __grizzle_qti's ${tables.length} tables holds the predecessor digest ${v1Head}`
				)
			}
			const widened = yield* s.rows(
				`SELECT DISTINCT grantee FROM information_schema.role_table_grants
				 WHERE (starts_with(table_schema, 'qti_') OR table_schema = '__grizzle_qti')
				   AND grantee <> current_user AND (grantee = 'PUBLIC' OR NOT (starts_with(grantee, $1) OR starts_with(grantee, $2)))`,
				[v1.prefix, `qti_${v1.prefix}`]
			)
			if (Arr.isReadonlyArrayNonEmpty(widened)) {
				return yield* fail(
					`Next's qti objects are granted beyond the installation: ${show(widened)}`
				)
			}
			const issuedRows = yield* s.rows(
				`SELECT count(*) FROM rubrics.rubric_version v FULL JOIN qti_rubrics.rubric_version n
				   ON (n.family, n.version) = (v.family, v.version)
				 WHERE v.family IS NULL OR n.family IS NULL OR (n.body, n.digest, n.model) IS DISTINCT FROM (v.body, v.digest, v.model)`,
				[]
			)
			const issued = scalar(issuedRows)
			if (issued !== "0") {
				return yield* fail(
					`${issued} rubric revisions differ between v1 and qti_rubrics: an issued revision must read as issued`
				)
			}
			const privileged = yield* s.rows(
				`SELECT r.rolname FROM pg_roles r
				 WHERE (starts_with(r.rolname, $1) OR starts_with(r.rolname, $2))
				   AND (r.rolsuper OR r.rolreplication OR r.rolbypassrls OR r.rolcreaterole OR r.rolcreatedb
				     OR EXISTS (SELECT FROM pg_auth_members m JOIN pg_roles g ON g.oid = m.roleid
				                WHERE m.member = r.oid AND (g.rolsuper OR g.rolreplication OR g.rolbypassrls OR starts_with(g.rolname, 'pg_'))))
				 UNION ALL
				 SELECT 'outside member ' || x.rolname FROM pg_auth_members m JOIN pg_roles g ON g.oid = m.roleid JOIN pg_roles x ON x.oid = m.member
				 WHERE (starts_with(g.rolname, $1) OR starts_with(g.rolname, $2)) AND NOT (starts_with(x.rolname, $1) OR starts_with(x.rolname, $2))
				 UNION ALL
				 SELECT 'publication ' || pubname FROM pg_publication
				 UNION ALL
				 SELECT 'replication slot ' || slot_name FROM pg_replication_slots WHERE database = current_database()`,
				[v1.prefix, `qti_${v1.prefix}`]
			)
			if (Arr.isReadonlyArrayNonEmpty(privileged)) {
				return yield* fail(`replication or cluster privilege exposed: ${show(privileged)}`)
			}
			return `${Rec.keys(populatedRows).length} relations carried with every payload equal both ways, v1 unchanged, every issued rubric revision identical, predecessor ${Str.slice(0, 8)(v1Head)} bound in ${bound} __grizzle_qti rows, no grant beyond the prefixes, no cluster or replication privilege, publication or slot`
		})
	)

/** A case of a fresh populated installation, its rows read before the crossing touches it. */
const crossingCase = (
	ctx: Context,
	name: string,
	tag: string,
	body: (
		v1: V1,
		bind: string,
		rowsBefore: string
	) => Effect.Effect<string, DevtoolFailure, Services>
): GradeCase => ({
	name,
	owner: "CUTOVER-CONVERT",
	setup: false,
	needs: ["v1-populated"],
	body: withV1(ctx, name, tag, (v1) =>
		Effect.gen(function* () {
			const rowsBefore = yield* v1Rows(ctx.server, v1)
			yield* v1Invariants(ctx.server, v1)
			const bind = yield* bindOf(ctx, v1, v1Head)
			return yield* body(v1, bind, rowsBefore)
		})
	)
})

/** Superuser SQL on the case's database, for a fault the case injects. */
const inject = (ctx: Context, v1: V1, text: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const s = yield* session(ctx.server, v1.database, ctx.server.superuser)
			yield* s.rows(text, [])
		})
	)

/** A second v1 root claiming the same installation: the ledger's tables copied, head and all, into another level. */
const secondRoot =
	"CREATE TABLE rubrics.__ledger AS TABLE qti.__ledger; CREATE TABLE rubrics.__ledger_head AS TABLE qti.__ledger_head"

/** A prior Next install left part-way: its private schema present, its levels absent. */
const halfInstall = "CREATE SCHEMA __grizzle_qti"

/** Rows in a relation of the installation's schemas that no correspondence names. */
const strayRows =
	"CREATE TABLE timeback.grade_stray(id int PRIMARY KEY); INSERT INTO timeback.grade_stray VALUES (1)"

/** An object outside the installation that depends on a v1 relation: retire must stop at it, never drop it. */
const outsideDependent = "CREATE VIEW public.grade_dependent AS SELECT package FROM qti.package"

/** A Next install that grants wider than v1 did: qti's documents readable by every role. */
const widenedGrant = "GRANT SELECT ON qti_content.document TO PUBLIC;"

/** A line of a crossing source that states CASCADE, and a line that is a comment. */
const cascadeWord = regex("\\bCASCADE\\b", "i")
const commentLine = regex("^\\s*(--|#)")

/**
 * Next's qti state as text: every row of every table under qti_* and __grizzle_qti with its xmin, and every grant on
 * them, so two reads compare equal exactly when nothing of Next was rewritten, re-inserted or re-granted.
 */
const nextDigest = (ctx: Context, v1: V1) =>
	Effect.scoped(
		Effect.gen(function* () {
			const s = yield* session(ctx.server, v1.database, ctx.server.superuser)
			const tables = yield* s.rows(
				"SELECT format('%I.%I', schemaname, tablename) FROM pg_tables WHERE starts_with(schemaname, 'qti_') OR schemaname = '__grizzle_qti' ORDER BY 1",
				[]
			)
			const parts = yield* Effect.forEach(tables, ([t]) =>
				Effect.map(
					s.rows(
						`SELECT encode(sha256(convert_to(coalesce(string_agg(xmin::text || r::text, ',' ORDER BY r::text COLLATE "C"), ''), 'UTF8')), 'hex') FROM ${String(t)} r`,
						[]
					),
					(rows) => `${String(t)}:${scalar(rows)}`
				)
			)
			const grants = yield* s.rows(
				`SELECT coalesce(string_agg(grantee || ' ' || privilege_type || ' ' || table_schema || '.' || table_name, ',' ORDER BY 1), '')
				 FROM information_schema.role_table_grants WHERE starts_with(table_schema, 'qti_') OR table_schema = '__grizzle_qti'`,
				[]
			)
			return `${Arr.join(parts, "|")}#${scalar(grants)}`
		})
	)

/**
 * The installation's identity by OID, names left out, so a rename in place reads the same before and after and a drop
 * and recreate never does: every relation, schema, function and type of the six v1 schemas with its owner and grants
 * (grantees by OID), every role of the prefix with its attributes and memberships, and every populated row's tuple
 * locator and inserting transaction.
 */
const identity = (ctx: Context, v1: V1, schemas: ReadonlyArray<string>) =>
	Effect.scoped(
		Effect.gen(function* () {
			const s = yield* session(ctx.server, v1.database, ctx.server.superuser)
			const catalog = yield* s.rows(
				`SELECT coalesce(string_agg(x, ',' ORDER BY x), '') FROM (
				   SELECT 'n' || n.oid || ':' || n.nspowner || ':' || coalesce((SELECT string_agg(a.grantee || a.privilege_type, ' ' ORDER BY 1) FROM aclexplode(n.nspacl) a), '') AS x
				   FROM pg_namespace n WHERE n.nspname = ANY($1::text[])
				   UNION ALL
				   SELECT 'c' || c.oid || ':' || c.relfilenode || ':' || c.relowner || ':' || coalesce((SELECT string_agg(a.grantee || a.privilege_type, ' ' ORDER BY 1) FROM aclexplode(c.relacl) a), '')
				   FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = ANY($1::text[])
				   UNION ALL
				   SELECT 'p' || p.oid || ':' || p.proowner || ':' || coalesce((SELECT string_agg(a.grantee || a.privilege_type, ' ' ORDER BY 1) FROM aclexplode(p.proacl) a), '')
				   FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = ANY($1::text[])
				   UNION ALL
				   SELECT 't' || t.oid || ':' || t.typowner FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = ANY($1::text[])
				   UNION ALL
				   SELECT 'r' || r.oid || ':' || r.rolcanlogin || r.rolinherit || r.rolconnlimit || ':' || coalesce((SELECT string_agg(m.roleid::text, ' ' ORDER BY 1) FROM pg_auth_members m WHERE m.member = r.oid), '')
				   FROM pg_roles r WHERE starts_with(r.rolname, $2)) i`,
				[schemas, v1.prefix]
			)
			const rows = yield* Effect.forEach(Rec.keys(populatedRows), (rel) =>
				Effect.map(
					s.rows(
						`SELECT string_agg(ctid::text || xmin::text, ',' ORDER BY ctid) FROM ${schemas === v1Schemas ? rel : qtiRelation(rel)}`,
						[]
					),
					(r) => scalar(r)
				)
			)
			return `${scalar(catalog)}#${Arr.join(rows, "|")}`
		})
	)

/** INSTALL-KEY's final v1 folder, the in-place rename to the approved names, as it will stand in the sealed drop. */
const renameFolder = "3_qti_names"

/**
 * Applies a v1 folder's SQL files in order to the case's database as v1's runner does, each in one transaction with
 * `lockWait` as its lock_timeout, stopping at the first that fails; answers its exit and output.
 */
const applyFolder = (ctx: Context, v1: V1, folder: string, lockWait: string) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const entries = yield* fs
			.readDirectory(folder)
			.pipe(Effect.mapError((e) => DevtoolFailure.make({ detail: e.message })))
		const files = Arr.sort(
			Arr.filter(entries, (f) => Str.endsWith(".sql")(f)),
			Order.String
		)
		const vars = Arr.flatMap(v1Roles, (r) => ["-v", `${r}=${roleOf(v1, r)}`])
		let output = ""
		for (const f of files) {
			const ran = yield* exec(
				ctx.run,
				"v1-rename-in-place",
				{ side: "consumer", dir: ctx.run.dir, database: v1.database },
				"psql",
				[
					"-X",
					"-q",
					"-v",
					"ON_ERROR_STOP=1",
					...vars,
					"-c",
					`SET lock_timeout = '${lockWait}'`,
					"-1",
					"-f",
					`${folder}/${f}`
				]
			)
			output = `${output}${ran.stderr}${ran.stdout}`
			if (ran.exit !== 0) {
				return { exit: ran.exit, output }
			}
		}
		return { exit: 0, output }
	})

export const crossingCases = (ctx: Context): ReadonlyArray<GradeCase> => [
	crossingCase(ctx, "cross-populated", "cx", (v1, bind, before) =>
		Effect.gen(function* () {
			const [, ms] = yield* timed(stepsOk(ctx, "cross-populated", v1, "load", "cross", bind))
			return `${yield* crossed(ctx, v1, before)}; ${steps.length} steps in ${ms} ms`
		})
	),
	...Arr.map(steps, (after) =>
		crossingCase(
			ctx,
			`crash-resume-after-${after}`,
			`cr${steps.indexOf(after)}`,
			(v1, bind, before) =>
				Effect.gen(function* () {
					const phase = `crash-resume-after-${after}`
					yield* stepsOk(ctx, phase, v1, "load", after, bind)
					yield* inject(
						ctx,
						v1,
						"SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = current_database() AND pid <> pg_backend_pid()"
					)
					yield* stepsOk(ctx, phase, v1, after, "cross", bind)
					return `stopped after ${after}, resumed from it: ${yield* crossed(ctx, v1, before)}`
				})
		)
	),
	crossingCase(ctx, "crash-inside-cross", "ck", (v1, bind, before) =>
		Effect.gen(function* () {
			yield* stepsOk(ctx, "crash-inside-cross", v1, "load", "fence", bind)
			const crossing = yield* Effect.forkChild(
				runStep(ctx, "crash-inside-cross", v1, "cross", bind)
			)
			const killed = yield* Effect.scoped(
				Effect.gen(function* () {
					const s = yield* session(ctx.server, v1.database, ctx.server.superuser)
					return yield* awaitFact(
						Effect.gen(function* () {
							const k = yield* s.rows(
								`SELECT count(*) FILTER (WHERE pg_terminate_backend(pid)) FROM pg_stat_activity
								 WHERE datname = current_database() AND pid <> pg_backend_pid() AND state = 'active'
								   AND backend_type = 'client backend' AND backend_xid IS NOT NULL`,
								[]
							)
							if (scalar(k) !== "0") {
								return Option.some(true)
							}
							return crossing.pollUnsafe() === undefined ? Option.none() : Option.some(false)
						})
					)
				})
			)
			const result = yield* Fiber.join(crossing)
			if (!killed) {
				return yield* fail("the cross step was never seen running to kill")
			}
			if (result.exit === 0) {
				return yield* fail("the cross step reported success though its backend was killed")
			}
			const untouched = yield* v1Untouched(ctx, v1, before, true)
			yield* stepOk(ctx, "crash-inside-cross", v1, "cross", bind)
			return `killed inside cross: ${untouched}; rerun: ${yield* crossed(ctx, v1, before)}`
		})
	),
	...Arr.map(steps, (upTo) =>
		crossingCase(ctx, `rollback-after-${upTo}`, `rb${steps.indexOf(upTo)}`, (v1, bind, before) =>
			Effect.gen(function* () {
				const phase = `rollback-after-${upTo}`
				yield* stepsOk(ctx, phase, v1, "load", upTo, bind)
				yield* stepOk(ctx, phase, v1, "reopen", bind)
				return `reopened after ${upTo}: ${yield* v1Untouched(ctx, v1, before, false)}`
			})
		)
	),
	crossingCase(ctx, "retire-no-cascade", "rt", (v1, bind, before) =>
		Effect.gen(function* () {
			yield* stepsOk(ctx, "retire-no-cascade", v1, "load", "cross", bind)
			const after = yield* crossed(ctx, v1, before)
			const nextBefore = yield* nextDigest(ctx, v1)
			yield* inject(ctx, v1, outsideDependent)
			const blocked = yield* runStep(ctx, "retire-no-cascade", v1, "retire", bind)
			const kept = yield* Effect.scoped(
				Effect.gen(function* () {
					const s = yield* session(ctx.server, v1.database, ctx.server.superuser)
					return yield* s.rows(
						"SELECT to_regclass('public.grade_dependent') IS NOT NULL AND to_regclass('qti.package') IS NOT NULL",
						[]
					)
				})
			)
			if (blocked.exit === 0 || scalar(kept) !== "true") {
				return yield* fail(
					"retire went through, or dropped, an object outside the installation that depends on v1"
				)
			}
			yield* inject(ctx, v1, "DROP VIEW public.grade_dependent")
			yield* stepOk(ctx, "retire-no-cascade", v1, "retire", bind)
			const nextAfter = yield* nextDigest(ctx, v1)
			if (nextAfter !== nextBefore) {
				return yield* fail("retire changed Next's rows, metadata or grants")
			}
			const left = yield* Effect.scoped(
				Effect.gen(function* () {
					const s = yield* session(ctx.server, v1.database, ctx.server.superuser)
					return yield* s.rows("SELECT nspname FROM pg_namespace WHERE nspname = ANY($1::text[])", [
						[...v1Schemas]
					])
				})
			)
			if (Arr.isReadonlyArrayNonEmpty(left)) {
				return yield* fail(`retire left v1 schemas: ${show(left)}`)
			}
			const fs = yield* FileSystem.FileSystem
			const files = yield* fs
				.readDirectory(`${ctx.crossing}/crossing`, { recursive: true })
				.pipe(Effect.mapError((e) => DevtoolFailure.make({ detail: e.message })))
			const cascades: Array<string> = []
			for (const f of files) {
				if (!Str.endsWith(".sql")(f) && !Str.endsWith(".sh")(f)) {
					continue
				}
				const text = yield* fs
					.readFileString(`${ctx.crossing}/crossing/${f}`)
					.pipe(Effect.mapError((e) => DevtoolFailure.make({ detail: `${f}: ${e.message}` })))
				const hits = Arr.filter(
					Str.split("\n")(text),
					(l) => cascadeWord.test(l) && !commentLine.test(l)
				)
				if (Arr.isArrayNonEmpty(hits)) {
					cascades.push(f)
				}
			}
			return Arr.isArrayNonEmpty(cascades)
				? yield* fail(`CASCADE in the crossing's sources: ${Arr.join(cascades, ", ")}`)
				: `${after}; retire refused while an outside view depended on v1 and dropped nothing; then dropped all ${v1Schemas.length} v1 schemas by its list, Next's rows and grants unchanged, no CASCADE in ${files.length} crossing files`
		})
	),
	crossingCase(ctx, "refuse-old-writers", "ow", (v1, bind, before) =>
		Effect.scoped(
			Effect.gen(function* () {
				const w = yield* session(
					ctx.server,
					v1.database,
					roleOf(v1, "timeback_lists__timeback_writer_app")
				)
				yield* w.rows("BEGIN", [])
				yield* w.rows("SELECT 1 FROM qti.__ledger LIMIT 1", [])
				yield* stepsOk(ctx, "refuse-old-writers", v1, "load", "fence", bind)
				const refused = yield* stepRefused(
					ctx,
					"refuse-old-writers",
					v1,
					"cross",
					bind,
					refusals.oldWritersLive
				)
				const untouched = yield* v1Untouched(ctx, v1, before, true)
				yield* w.rows("COMMIT", [])
				yield* stepOk(ctx, "refuse-old-writers", v1, "cross", bind)
				return `${refused}; ${untouched}; once the writer drained, cross: ${yield* crossed(ctx, v1, before)}`
			})
		)
	),
	crossingCase(ctx, "refuse-catalog-changed-under-fence", "cc", (v1, bind, before) =>
		Effect.gen(function* () {
			yield* stepsOk(ctx, "refuse-catalog-changed-under-fence", v1, "load", "fence", bind)
			yield* inject(ctx, v1, "ALTER TABLE qti.package ADD COLUMN grade_injected int")
			const refused = yield* stepRefused(
				ctx,
				"refuse-catalog-changed-under-fence",
				v1,
				"cross",
				bind,
				refusals.catalogChanged
			)
			return `${refused}; ${yield* v1Untouched(ctx, v1, before, true)}`
		})
	),
	crossingCase(ctx, "refuse-head-drift", "hd", (v1, _bind, before) =>
		Effect.gen(function* () {
			const stale = yield* bindOf(ctx, v1, `${Str.slice(0, 56)(v1Head)}00000000`)
			yield* runStep(ctx, "refuse-head-drift", v1, "load", stale)
			const refused = yield* stepRefused(
				ctx,
				"refuse-head-drift",
				v1,
				"freeze",
				stale,
				refusals.headDrift
			)
			return `${refused}; ${yield* v1Untouched(ctx, v1, before, false)}`
		})
	),
	...Arr.map(
		[
			["refuse-ambiguous-root", "ar", secondRoot, refusals.ambiguousRoot],
			["refuse-unaccounted-data", "ud", strayRows, refusals.unaccountedData],
			["refuse-replication-exposed", "rx", "", refusals.replicationExposed]
		] as const,
		([name, tag, fault, refusal]) =>
			crossingCase(ctx, name, tag, (v1, bind, before) =>
				Effect.gen(function* () {
					yield* inject(
						ctx,
						v1,
						fault === ""
							? `ALTER ROLE "${roleOf(v1, "timeback_lists__timeback_reader_app")}" REPLICATION`
							: fault
					)
					yield* stepOk(ctx, name, v1, "load", bind)
					const refused = yield* stepRefused(ctx, name, v1, "freeze", bind, refusal)
					const rows = yield* v1Rows(ctx.server, v1)
					return rows === before
						? `${refused}; v1 rows unchanged`
						: yield* fail(`v1 rows changed by a refused freeze: ${rows}`)
				})
			)
	),
	crossingCase(ctx, "refuse-half-present-install", "hp", (v1, bind, before) =>
		Effect.gen(function* () {
			yield* inject(ctx, v1, halfInstall)
			yield* stepOk(ctx, "refuse-half-present-install", v1, "load", bind)
			const refused = yield* stepRefused(
				ctx,
				"refuse-half-present-install",
				v1,
				"freeze",
				bind,
				refusals.halfPresent
			)
			const next = yield* nextObjects(ctx, v1)
			const rows = yield* v1Rows(ctx.server, v1)
			return rows === before && next.length === 1
				? `${refused}; v1 rows unchanged, nothing of Next added beside the half-present schema`
				: yield* fail(
						`a refused freeze changed the database: Next ${Arr.join(next, ", ")}, rows ${rows}`
					)
		})
	),
	crossingCase(ctx, "refuse-privilege-widened", "pw", (v1, bind, before) =>
		Effect.gen(function* () {
			yield* stepsOk(ctx, "refuse-privilege-widened", v1, "load", "fence", bind)
			const fs = yield* FileSystem.FileSystem
			yield* fs
				.writeFileString(`${nextDirOf(ctx, v1)}/install.sql`, `\n${widenedGrant}\n`, { flag: "a" })
				.pipe(Effect.mapError((e) => DevtoolFailure.make({ detail: e.message })))
			const refused = yield* stepRefused(
				ctx,
				"refuse-privilege-widened",
				v1,
				"cross",
				bind,
				refusals.privilegeWidened
			)
			return `${refused}; ${yield* v1Untouched(ctx, v1, before, true)}`
		})
	),
	crossingCase(ctx, "lost-response-replay", "lr", (v1, bind, before) =>
		Effect.gen(function* () {
			yield* stepsOk(ctx, "lost-response-replay", v1, "load", "cross", bind)
			const first = yield* nextDigest(ctx, v1)
			const replayed = yield* stepOk(ctx, "lost-response-replay", v1, "cross", bind)
			if (!Str.includes("AlreadyCrossed")(replayed.output)) {
				return yield* fail(
					`the replayed cross succeeded without answering AlreadyCrossed: ${Str.slice(0, 300)(oneLine(replayed.output))}`
				)
			}
			const second = yield* nextDigest(ctx, v1)
			if (first !== second) {
				return yield* fail("replaying the committed cross changed Next's rows, metadata or grants")
			}
			const other = yield* bindOf(ctx, v1, `ffffffff${Str.slice(8)(v1Head)}`)
			const refused = yield* stepRefused(
				ctx,
				"lost-response-replay",
				v1,
				"cross",
				other,
				refusals.outOfOrder
			)
			const third = yield* nextDigest(ctx, v1)
			if (first !== third) {
				return yield* fail("a refused differing replay changed Next's rows, metadata or grants")
			}
			return `replay of the committed cross answers AlreadyCrossed and executes nothing (rows, xmin, grants unchanged); a differing replay: ${refused}, nothing changed; ${yield* crossed(ctx, v1, before)}`
		})
	),
	...Arr.map(
		[
			["refuse-fence-before-archive", "oo1", "freeze", "fence"],
			["refuse-cross-before-fence", "oo2", "archive", "cross"],
			["refuse-retire-before-cross", "oo3", "fence", "retire"]
		] as const,
		([name, tag, upTo, early]) =>
			crossingCase(ctx, name, tag, (v1, bind, before) =>
				Effect.gen(function* () {
					yield* stepsOk(ctx, name, v1, "load", upTo, bind)
					const refused = yield* stepRefused(ctx, name, v1, early, bind, refusals.outOfOrder)
					const rows = yield* v1Rows(ctx.server, v1)
					const next = yield* nextObjects(ctx, v1)
					return rows === before && next.length === 0
						? `${refused}; v1 rows unchanged, nothing of Next`
						: yield* fail(
								`a refused ${early} changed the database: Next ${Arr.join(next, ", ")}, rows ${rows}`
							)
				})
			)
	),
	{
		name: "v1-rename-in-place",
		owner: "INSTALL-KEY",
		setup: false,
		needs: ["v1-populated"],
		body: withV1(ctx, "v1-rename-in-place", "rn", (v1) =>
			Effect.scoped(
				Effect.gen(function* () {
					const fs = yield* FileSystem.FileSystem
					const folder = `${ctx.sealed}/${renameFolder}`
					const present = yield* fs.exists(folder).pipe(Effect.orElseSucceed(() => false))
					if (!present) {
						return yield* fail(
							`no v1 rename migration at ${folder}: INSTALL-KEY's final v1 folder (ALTER SCHEMA/ROLE RENAME to ${Arr.join(Rec.values(qtiNames), ", ")}, qti__<login>_app) is not in the sealed drop`
						)
					}
					const was = yield* identity(ctx, v1, v1Schemas)
					const oldLogin = roleOf(v1, "timeback_lists__timeback_writer_app")
					const w = yield* session(ctx.server, v1.database, oldLogin)
					yield* w.rows("BEGIN", [])
					yield* w.rows(`SET LOCAL ROLE "${roleOf(v1, "timeback_lists__writer")}"`, [])
					yield* w.rows("SELECT count(*) FROM qti.document", [])
					const whileLive = yield* applyFolder(ctx, v1, folder, "5s")
					if (whileLive.exit === 0) {
						yield* w.run("ROLLBACK", [])
						return yield* fail(
							"the rename committed while a v1 writer under the old names was mid-transaction: old and new writers overlap"
						)
					}
					yield* w.rows("COMMIT", [])
					const applied = yield* applyFolder(ctx, v1, folder, "5s")
					if (applied.exit !== 0) {
						return yield* fail(
							`the rename did not apply once the writer drained: ${Str.slice(0, 300)(oneLine(applied.output))}`
						)
					}
					const is = yield* identity(ctx, v1, Rec.values(qtiNames))
					if (is !== was) {
						return yield* fail(
							"STOP: the rename changed an OID, owner, grant, membership or row locator: something was dropped and recreated, or rewritten"
						)
					}
					const oldRefused = yield* session(ctx.server, v1.database, oldLogin).pipe(
						Effect.scoped,
						Effect.isFailure
					)
					const newLogin = `${v1.prefix}qti__writer_app`
					const signedIn = yield* session(ctx.server, v1.database, newLogin).pipe(
						Effect.flatMap((n) => n.run("SELECT 1", [])),
						Effect.scoped
					)
					return oldRefused && signedIn.tag === "Done"
						? `the rename waited for the live v1 writer (refused while it ran), then ran in place: every OID, owner, grant, membership and row locator unchanged under ${Arr.join(Rec.values(qtiNames), ", ")}; the old login is gone and ${newLogin} signs in`
						: yield* fail(
								`after the rename: old login refused ${oldRefused}, new login ${show(signedIn)}`
							)
				})
			)
		)
	},
	crossingCase(ctx, "archive-holds-v1-evidence", "av", (v1, bind, before) =>
		Effect.gen(function* () {
			yield* stepsOk(ctx, "archive-holds-v1-evidence", v1, "load", "archive", bind)
			const dir = `${ctx.run.dir}/archive/${v1.database}`
			const evidence = yield* Effect.forEach(
				Arr.filter(v1Files, (f) => f.folder === "2_f"),
				(f) =>
					Effect.map(
						exec(ctx.run, "archive-holds-v1-evidence", { side: "repository" }, "grep", [
							"-rlc",
							f.sha256,
							dir
						]),
						(ran) => (ran.exit === 0 ? "" : f.file)
					)
			)
			const missing = Arr.filter(evidence, (m) => m !== "")
			const untouched = yield* v1Untouched(ctx, v1, before, false)
			return Arr.isArrayNonEmpty(missing)
				? yield* fail(
						`the archive ${dir} names no ledger digest of 2_f's ${Arr.join(missing, ", ")}`
					)
				: `the archive holds the ledger's file digests read from the database; ${untouched}`
		})
	)
]
