/**
 * `u.update(Rel, expr)` (`UpdateOfExpression`) on stock PostgreSQL 19 with `planAdvice: "on"`, through the built
 * compiler and generated installation (`test/fixtures/update-expression`):
 *
 * 1. `updateExpressionsMatchOracleAndMaintainDerivedParity` (`property.explore`):
 *    Random sequences of CAS updates (`casBump`: matching revision, stale revision, frozen doc), multi-row expression
 *    updates (`batchBumpExpr`: shuffled/reverse PK batches), `u.guard`-lifted partial updates (`guardedPatch`),
 *    unsplit single-row expression updates (`directScoreExpr`: existing and missing PKs), freeze/unfreeze transitions,
 *    commit-time denial violations (`DocOverCap`, SQLSTATE `23514`), and sum-arm state-machine transitions
 *    (`bumpTicket`, `closeTicket` via `TicketState.arm`) against a pure TypeScript reference model.
 *    Verifies row-for-row parity of `Doc` (including recomputed `digest` and monotonic `updatedAt`), incremental
 *    delta parity of stored derived relation `ActiveDoc` (`relkind = 'r'`) and ordered read `topActiveDocs`, exact
 *    refusal SQLSTATEs (`23514`, `P0002`), and `Ticket` sum-arm state parity.
 *
 * 2. `concurrentCasAndSumArmUpdatesSerializeUnderReadCommitted` (`property.interleave`):
 *    Real multi-session concurrent `READ COMMITTED` transactions racing on PostgreSQL 19 across every schedule of:
 *    - `cas-vs-cas`: two concurrent `casBump` calls racing on the same `(doc, expectedRev)`.
 *    - `cas-vs-freeze`: concurrent `casBump` and `freezeDoc` racing on the same `doc`.
 *    - `sum-arm-vs-sum-arm`: two concurrent `bumpTicket` calls racing on the same `Ticket` (verifying `atomsCols`
 *      tracks `BSumArm` reads under `RobustRC` so concurrent increments serialize without lost updates).
 *    Verifies zero deadlocks, strict serializability (exact agreement with one serial order, zero lost updates),
 *    observed advisory lock blocking (`a move waited`), and stored derived relation `ActiveDoc` parity.
 *
 * Oracle: pure TypeScript relational state model for sequential traces and serial-order equivalence for concurrent
 * `READ COMMITTED` interleavings.
 */

import { itemsOf, member as memberAt } from "@bjornpagen/grizzle-oracle/json"
import { sha256 } from "@bjornpagen/grizzle-text/sha256"
import { assert, defined } from "@bjornpagen/testing/assert"
import { awaitFact } from "@bjornpagen/testing/fact"
import { array, constant, element, type Gen, int, weighted } from "@bjornpagen/testing/gen"
import type { Driver, Ended, Interleave, Wait } from "@bjornpagen/testing/interleave"
import { assertThat, isSortedBy, setOf } from "@bjornpagen/testing/matcher"
import { property } from "@bjornpagen/testing/property"
import {
	Database,
	type PgMember,
	Template,
	type TemplateDatabase
} from "@bjornpagen/testing/resources"
import { regex } from "arkregex"
import { Array as Arr, Effect, FileSystem, Option, String as Str } from "effect"
import type * as Pg from "pg"
import {
	asSuperuser,
	begin,
	client,
	copied,
	grizzle,
	node,
	printedJson,
	query,
	readRole
} from "#test/pg/cli/cli.fixtures.ts"
import { repoRoot } from "#test/support/files.ts"

/**
 * The CPU one template build of the update-expression installation may take: generate, draft, and apply its migration.
 *
 * @limitKind provisional
 * @owner the update-expression test (test/pg/run/update-expression.test.ts)
 * @unit milliseconds of CPU
 * @scope one template build of root UpdateExpr's installation on one member
 * @guards a build that hangs holds a worker without bound
 */
const installationBudgetMillis = 60_000

/**
 * Maximum distinct document keys per explored case: small enough for frequent collisions on CAS, freeze, and batch
 * operations while exercising multi-row PK ordering.
 *
 * @limitKind derived
 * @owner the update-expression test (test/pg/run/update-expression.test.ts)
 * @unit document rows
 * @scope one explored trace in updateExpressionsMatchOracleAndMaintainDerivedParity
 * @derivation 4 keys suffice for shuffled 3-row batches, frozen/unfrozen splits, and a guaranteed missing key (5)
 */
const maxDocKeys = 4

/**
 * Maximum sequential operations per explored trace: enough to exercise seed, CAS, freeze/unfreeze, batch, denial, and
 * sum-arm transitions in one run.
 *
 * @limitKind provisional
 * @owner the update-expression test (test/pg/run/update-expression.test.ts)
 * @unit operations per case
 * @scope one explored trace in updateExpressionsMatchOracleAndMaintainDerivedParity
 * @guards keeps per-case PG transaction time bounded while reaching all transitions
 */
const maxOpsPerTrace = 12

const CREATE_ROLE = regex('^CREATE ROLE "([^"]+)"')
const SQL_FILE = regex("^\\d+\\.sql$")

const root = "UpdateExpr"

const writeProgramNames = [
	"seedDocs",
	"seedCaps",
	"casBump",
	"batchBumpExpr",
	"guardedPatch",
	"directScoreExpr",
	"freezeDoc",
	"unfreezeDoc",
	"seedTicket",
	"bumpTicket",
	"closeTicket"
] as const

type WriteProgramName = (typeof writeProgramNames)[number]

const sha256Hex = (text: string): string =>
	Buffer.from(sha256(Buffer.from(text, "utf8"))).toString("hex")

/** Makes `CREATE ROLE` idempotent so a role already on the cluster never fails a template build. */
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

/** Prints each installed program's call SQL and exact `$1..$n` parameter order from the generated module. */
const programPrinter = Arr.join(
	[
		`import * as T from "./update-expr.schema.g.js"`,
		`const samples = {`,
		`  seedDocs: { rows: [{ doc: 1n, rev: 0n, score: 1n, note: "a" }] },`,
		`  seedCaps: { rows: [{ doc: 1n, maxScore: 10n }] },`,
		`  casBump: { doc: 101n, expectedRev: 202n, delta: 303n, note: "NOTE_SENTINEL" },`,
		`  batchBumpExpr: { bumps: [{ doc: 1n, delta: 1n }] },`,
		`  guardedPatch: { doc: 101n, note: "NOTE_SENTINEL" },`,
		`  directScoreExpr: { doc: 101n, score: 202n },`,
		`  freezeDoc: { doc: 101n },`,
		`  unfreezeDoc: { doc: 101n },`,
		`  seedTicket: { id: 101n, tries: 202 },`,
		`  bumpTicket: { id: 101n },`,
		`  closeTicket: { id: 101n, code: 202 }`,
		`}`,
		`const sentinels = {`,
		`  casBump: { "101": "doc", "202": "expectedRev", "303": "delta", "NOTE_SENTINEL": "note" },`,
		`  guardedPatch: { "101": "doc", "NOTE_SENTINEL": "note" },`,
		`  directScoreExpr: { "101": "doc", "202": "score" },`,
		`  freezeDoc: { "101": "doc" },`,
		`  unfreezeDoc: { "101": "doc" },`,
		`  seedTicket: { "101": "id", "202": "tries" },`,
		`  bumpTicket: { "101": "id" },`,
		`  closeTicket: { "101": "id", "202": "code" }`,
		`}`,
		`const out = { topActiveDocs: { text: T.topActiveDocs.prepared.statement.text, params: [] }, readTicketState: { text: T.readTicketState.prepared.statement.text, params: ["id"] } }`,
		`for (const name of process.argv.slice(1)) {`,
		`  const call = T[name].calls.writer`,
		`  const enc = call.encode(samples[name])`,
		`  if (enc.tag !== "Encoded") throw new Error("encode failed for " + name)`,
		`  const map = sentinels[name]`,
		`  const params = map === undefined ? Object.keys(samples[name]) : enc.value.map((v) => { const k = map[String(v)]; if (k === undefined) throw new Error("unknown sentinel " + String(v) + " for " + name); return k })`,
		`  out[name] = { text: call.statement.text, params }`,
		`}`,
		`console.log(JSON.stringify(out))`
	],
	"\n"
)

interface ProgramEntry {
	readonly text: string
	readonly params: ReadonlyArray<string>
}

type ProgramMap = Readonly<
	Record<WriteProgramName | "topActiveDocs" | "readTicketState", ProgramEntry>
>

const installation = Template.database({
	declaredIn: import.meta,
	name: "update-expression",
	content:
		"the update-expression installation (test/fixtures/update-expression) and its programs' statements",
	from: Template.cluster,
	budget: installationBudgetMillis,
	build: (target: TemplateDatabase) =>
		Effect.scoped(
			Effect.gen(function* () {
				const fs = yield* FileSystem.FileSystem
				const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-update-expr-" })
				const fixture = `${repoRoot}/test/fixtures/update-expression`
				yield* copied(`${fixture}/grizzle.config.ts`, `${dir}/grizzle.config.ts`)
				yield* copied(`${fixture}/update-expr.schema.ts`, `${dir}/update-expr.schema.ts`)
				yield* fs.symlink(`${repoRoot}/node_modules`, `${dir}/node_modules`)
				const run = (argv: ReadonlyArray<string>) =>
					grizzle(repoRoot, dir, argv, target.member, target.name, asSuperuser)
				const generated = yield* run(["generate", "grizzle.config.ts"])
				assert.equal(generated.status, 0, `generate: ${Arr.join(generated.lines, "; ")}`)
				const drafted = yield* run(["migrate", "new", "grizzle.config.ts", "init"])
				assert.equal(drafted.status, 0, `migrate new: ${Arr.join(drafted.lines, "; ")}`)
				const folder = `${dir}/migrations/${root}/1_init`
				const files = Arr.sort(
					Arr.filter(yield* fs.readDirectory(folder), (f) => SQL_FILE.test(f)),
					Str.Order
				)
				const pg = yield* client(target.member, target.name)
				for (const file of files) {
					const sql = yield* fs.readFileString(`${folder}/${file}`)
					yield* Effect.promise(() => pg.query(installable(sql)))
				}
				const printed = yield* node(
					dir,
					programPrinter,
					writeProgramNames,
					target.member,
					target.name,
					asSuperuser
				)
				assert.equal(printed.status, 0, `programPrinter: ${Arr.join(printed.lines, "; ")}`)
				const map = printedJson(printed)
				yield* query(
					pg,
					"CREATE TABLE public.program (name text PRIMARY KEY, statement text NOT NULL, params text NOT NULL)"
				)
				for (const name of [...writeProgramNames, "topActiveDocs", "readTicketState"] as const) {
					const entry = memberAt(map, name).pipe(
						Option.getOrElse(() => assert.fail(`program ${name}`))
					)
					const text = memberAt(entry, "text").pipe(
						Option.filter((v): v is string => typeof v === "string"),
						Option.getOrElse(() => assert.fail(`program ${name} text`))
					)
					const params = memberAt(entry, "params").pipe(
						Option.map(itemsOf),
						Option.map((xs) =>
							Arr.map(xs, (x) => (typeof x === "string" ? x : assert.fail("param name")))
						),
						Option.getOrElse(() => assert.fail(`program ${name} params`))
					)
					yield* query(
						pg,
						`INSERT INTO public.program (name, statement, params) VALUES ('${name}', '${Str.replaceAll("'", "''")(text)}', '${Arr.join(params, ",")}')`
					)
				}
			}).pipe(Effect.orDie)
		)
})

const programsOf = (pg: Pg.Client): Effect.Effect<ProgramMap> =>
	Effect.map(query(pg, "SELECT name, statement, params FROM public.program"), (lines) => {
		const out: Record<string, ProgramEntry> = {}
		for (const line of lines) {
			const first = Str.indexOf("|")(line)
			const last = Str.lastIndexOf("|")(line)
			if (Option.isNone(first) || Option.isNone(last) || first.value >= last.value) {
				continue
			}
			const name = Str.slice(0, first.value)(line)
			const text = Str.slice(first.value + 1, last.value)(line)
			const rawParams = Str.slice(last.value + 1)(line)
			const params = rawParams.length === 0 ? [] : Str.split(rawParams, ",")
			out[name] = { text, params }
		}
		const get = (k: WriteProgramName | "topActiveDocs" | "readTicketState"): ProgramEntry =>
			defined(out[k], k)
		return {
			seedDocs: get("seedDocs"),
			seedCaps: get("seedCaps"),
			casBump: get("casBump"),
			batchBumpExpr: get("batchBumpExpr"),
			guardedPatch: get("guardedPatch"),
			directScoreExpr: get("directScoreExpr"),
			freezeDoc: get("freezeDoc"),
			unfreezeDoc: get("unfreezeDoc"),
			seedTicket: get("seedTicket"),
			bumpTicket: get("bumpTicket"),
			closeTicket: get("closeTicket"),
			topActiveDocs: get("topActiveDocs"),
			readTicketState: get("readTicketState")
		}
	})

const bindArgs = (
	entry: ProgramEntry,
	values: Readonly<Record<string, string>>
): ReadonlyArray<string> => Arr.map(entry.params, (name) => defined(values[name], `param ${name}`))

type PgCallOutcome =
	| { readonly kind: "ok"; readonly rows: ReadonlyArray<ReadonlyArray<string>> }
	| {
			readonly kind: "err"
			readonly code: string
			readonly constraint: string
			readonly message: string
	  }

const pgErrorOf = (cause: unknown): PgCallOutcome => {
	if (typeof cause === "object" && cause !== null) {
		const code: unknown = Reflect.get(cause, "code")
		const constraint: unknown = Reflect.get(cause, "constraint")
		const message: unknown = Reflect.get(cause, "message")
		return {
			kind: "err",
			code: typeof code === "string" ? code : "UNKNOWN",
			constraint: typeof constraint === "string" ? constraint : "",
			message: typeof message === "string" ? message : ""
		}
	}
	return { kind: "err", code: "UNKNOWN", constraint: "", message: "" }
}

const runRawStatement = (
	pg: Pg.Client,
	sql: string,
	args: ReadonlyArray<string>
): Effect.Effect<PgCallOutcome> =>
	Effect.tryPromise({
		try: () =>
			pg.query({ text: sql, values: [...args], rowMode: "array" }).then((res): PgCallOutcome => ({
				kind: "ok",
				rows: Arr.map(res.rows, (r: ReadonlyArray<unknown>) =>
					Arr.map(r, (cell) => (typeof cell === "string" ? cell : String(cell)))
				)
			})),
		catch: pgErrorOf
	}).pipe(Effect.catch((err) => Effect.succeed(err)))

const assertOk = (res: PgCallOutcome, what: string): void => {
	assert.equal(
		res.kind,
		"ok",
		res.kind === "err" ? `${what}: ${res.code} (${res.constraint}) ${res.message}` : what
	)
}

const runTxProgram = (
	pg: Pg.Client,
	role: string,
	entry: ProgramEntry,
	values: Readonly<Record<string, string>>
): Effect.Effect<PgCallOutcome> =>
	Effect.gen(function* () {
		yield* begin(pg, role)
		const res = yield* runRawStatement(pg, entry.text, bindArgs(entry, values))
		if (res.kind === "ok") {
			yield* query(pg, "COMMIT")
		} else {
			yield* query(pg, "ROLLBACK")
		}
		return res
	})

interface DocState {
	readonly doc: bigint
	readonly rev: bigint
	readonly score: bigint
	readonly note: string
	readonly digest: string
}

interface ActiveDocRow {
	readonly doc: bigint
	readonly rev: bigint
	readonly score: bigint
	readonly note: string
}

type TicketStateModel =
	| { readonly tag: "open"; readonly tries: number }
	| { readonly tag: "closed"; readonly code: number }

const readDocs = (pg: Pg.Client): Effect.Effect<ReadonlyArray<DocState>> =>
	Effect.map(
		query(
			pg,
			`SELECT doc, rev, score, note, encode(digest, 'hex') FROM "${root}"."Doc" ORDER BY doc`
		),
		(lines) =>
			Arr.map(lines, (line) => {
				const p = Str.split(line, "|")
				return {
					doc: BigInt(defined(p[0], "doc")),
					rev: BigInt(defined(p[1], "rev")),
					score: BigInt(defined(p[2], "score")),
					note: defined(p[3], "note"),
					digest: defined(p[4], "digest")
				}
			})
	)

const readDocTimestamps = (pg: Pg.Client): Effect.Effect<ReadonlyMap<bigint, string>> =>
	Effect.map(
		query(pg, `SELECT doc, "updatedAt"::text FROM "${root}"."Doc" ORDER BY doc`),
		(lines) =>
			new Map(
				Arr.map(lines, (line) => {
					const p = Str.split(line, "|")
					return [BigInt(defined(p[0], "doc")), defined(p[1], "updatedAt")] as const
				})
			)
	)

const readActiveDocs = (pg: Pg.Client): Effect.Effect<ReadonlyArray<ActiveDocRow>> =>
	Effect.map(
		query(pg, `SELECT doc, rev, score, note FROM "${root}"."ActiveDoc" ORDER BY doc`),
		(lines) =>
			Arr.map(lines, (line) => {
				const p = Str.split(line, "|")
				return {
					doc: BigInt(defined(p[0], "doc")),
					rev: BigInt(defined(p[1], "rev")),
					score: BigInt(defined(p[2], "score")),
					note: defined(p[3], "note")
				}
			})
	)

const readTopActiveDocs = (
	pg: Pg.Client,
	role: string,
	entry: ProgramEntry
): Effect.Effect<ReadonlyArray<ActiveDocRow>> =>
	Effect.gen(function* () {
		yield* begin(pg, role)
		const res = yield* runRawStatement(pg, entry.text, [])
		yield* query(pg, "COMMIT")
		assert.equal(res.kind, "ok", "topActiveDocs succeeds")
		if (res.kind !== "ok") {
			return []
		}
		return Arr.map(res.rows, (row) => ({
			doc: BigInt(defined(row[0], "doc")),
			note: defined(row[1], "note"),
			rev: BigInt(defined(row[2], "rev")),
			score: BigInt(defined(row[3], "score"))
		}))
	})

const readFrozen = (pg: Pg.Client): Effect.Effect<ReadonlySet<bigint>> =>
	Effect.map(
		query(pg, `SELECT doc FROM "${root}"."Frozen" ORDER BY doc`),
		(lines) => new Set(Arr.map(lines, (line) => BigInt(line)))
	)

const readTicket = (
	pg: Pg.Client,
	role: string,
	entry: ProgramEntry,
	id: bigint
): Effect.Effect<TicketStateModel> =>
	Effect.gen(function* () {
		yield* begin(pg, role)
		const res = yield* runRawStatement(pg, entry.text, [String(id)])
		yield* query(pg, "COMMIT")
		assertOk(res, "readTicketState succeeds")
		const row = res.kind === "ok" ? defined(res.rows[0], "ticket row") : assert.fail("ticket row")
		const isOpen = defined(row[0], "isOpen") === "t" || defined(row[0], "isOpen") === "true"
		const val = Number(defined(row[1], "val"))
		return isOpen ? { tag: "open", tries: val } : { tag: "closed", code: val }
	})

const notes = ["alpha", "beta", "gamma", "delta", "omega"] as const

const encodeDocRows = (rows: ReadonlyArray<DocState>): string =>
	`{${Arr.join(
		Arr.map(rows, (r) => `"(${String(r.doc)},${r.note},${String(r.rev)},${String(r.score)})"`),
		","
	)}}`

const encodeCapRows = (caps: ReadonlyArray<readonly [bigint, bigint]>): string =>
	`{${Arr.join(
		Arr.map(caps, ([doc, maxScore]) => `"(${String(doc)},${String(maxScore)})"`),
		","
	)}}`

const encodeBumps = (bumps: ReadonlyArray<readonly [bigint, bigint]>): string =>
	`{${Arr.join(
		Arr.map(bumps, ([doc, delta]) => `"(${String(delta)},${String(doc)})"`),
		","
	)}}`

type TraceOp =
	| {
			readonly kind: "casBump"
			readonly doc: bigint
			readonly revDelta: bigint
			readonly delta: bigint
			readonly note: string
	  }
	| {
			readonly kind: "batchBump"
			readonly docs: ReadonlyArray<readonly [bigint, bigint]>
	  }
	| { readonly kind: "guardedPatch"; readonly doc: bigint; readonly note: string }
	| { readonly kind: "directScore"; readonly doc: bigint; readonly score: bigint }
	| { readonly kind: "freeze"; readonly doc: bigint }
	| { readonly kind: "unfreeze"; readonly doc: bigint }
	| { readonly kind: "bumpTicket" }
	| { readonly kind: "closeTicket"; readonly code: number }

interface TraceCase {
	readonly docCount: number
	readonly initialScores: ReadonlyArray<bigint>
	readonly capForDoc1: bigint
	readonly initialTries: number
	readonly ops: ReadonlyArray<TraceOp>
}

const traceOpGen = (docCount: number) =>
	weighted<TraceOp>([
		[
			4,
			(s) => ({
				kind: "casBump",
				doc: BigInt(s.draw(int(1, docCount))),
				revDelta: BigInt(
					s.draw(
						weighted([
							[2, constant(0)],
							[1, constant(1)]
						])
					)
				),
				delta: BigInt(s.draw(int(-3, 8))),
				note: s.draw(element(notes))
			})
		],
		[
			3,
			(s) => {
				const count = s.draw(int(1, Math.min(3, docCount)))
				const picked: Array<number> = []
				for (let i = 0; i < count; i += 1) {
					const d = s.draw(int(1, docCount))
					if (!picked.includes(d)) {
						picked.push(d)
					}
				}
				const reversed = Arr.reverse(picked)
				return {
					kind: "batchBump",
					docs: Arr.map(reversed, (d) => [BigInt(d), BigInt(s.draw(int(-2, 5)))] as const)
				}
			}
		],
		[
			2,
			(s) => ({
				kind: "guardedPatch",
				doc: BigInt(s.draw(int(1, docCount))),
				note: s.draw(element(notes))
			})
		],
		[
			2,
			(s) => ({
				kind: "directScore",
				doc: BigInt(s.draw(element([1, docCount, maxDocKeys + 1] as const))),
				score: BigInt(s.draw(int(0, 25)))
			})
		],
		[2, (s) => ({ kind: "freeze", doc: BigInt(s.draw(int(1, docCount))) })],
		[1, (s) => ({ kind: "unfreeze", doc: BigInt(s.draw(int(1, docCount))) })],
		[2, () => ({ kind: "bumpTicket" })],
		[1, (s) => ({ kind: "closeTicket", code: s.draw(int(1, 9)) })]
	])

const traceGen: Gen<TraceCase> = (source) => {
	const docCount = source.draw(int(2, maxDocKeys))
	const initialScores = Array.from({ length: docCount }, () => BigInt(source.draw(int(0, 10))))
	const doc1Initial = defined(initialScores[0], "doc 1 initial score")
	const capForDoc1 = doc1Initial + BigInt(source.draw(int(2, 10)))
	const initialTries = source.draw(int(0, 5))
	const ops = source.draw(array(traceOpGen(docCount), { min: 4, max: maxOpsPerTrace }))
	return { docCount, initialScores, capForDoc1, initialTries, ops }
}

const oracleActiveDocs = (
	docs: ReadonlyMap<bigint, DocState>,
	frozen: ReadonlySet<bigint>
): ReadonlyArray<ActiveDocRow> =>
	Arr.flatMap([...docs.values()], (d): ReadonlyArray<ActiveDocRow> =>
		frozen.has(d.doc) ? [] : [{ doc: d.doc, rev: d.rev, score: d.score, note: d.note }]
	)

const compareActiveOrder = (a: ActiveDocRow, b: ActiveDocRow): -1 | 0 | 1 =>
	a.score !== b.score ? (a.score < b.score ? -1 : 1) : a.doc < b.doc ? -1 : a.doc > b.doc ? 1 : 0

/** Expression-fed updates agree row-for-row with the pure model across CAS, batches, guards, denials, and stored views. */
export const updateExpressionsMatchOracleAndMaintainDerivedParity = property.explore(traceGen, {
	needs: { db: Database.fresh(installation) },
	situations: [],
	check:
		({ db }) =>
		(tc: TraceCase) =>
			Effect.scoped(
				Effect.gen(function* () {
					const clone = yield* db
					const pg = yield* client(clone.member, clone.name)
					const programs = yield* programsOf(pg)
					const role = yield* readRole(pg, root)

					const relkind = yield* query(
						pg,
						`SELECT relkind::text FROM pg_catalog.pg_class WHERE oid = '"${root}"."ActiveDoc"'::regclass`
					)
					assert.deepEqual(relkind, ["r"], "ActiveDoc is a stored derived table (relkind = r)")

					const docs = new Map<bigint, DocState>()
					const frozen = new Set<bigint>()
					const caps = new Map<bigint, bigint>([[1n, tc.capForDoc1]])
					const initialRows = Arr.map(tc.initialScores, (score, idx) => {
						const doc = BigInt(idx + 1)
						const row: DocState = {
							doc,
							rev: 0n,
							score,
							note: "alpha",
							digest: sha256Hex("alpha")
						}
						docs.set(doc, row)
						return row
					})

					const seeded = yield* runTxProgram(pg, role, programs.seedDocs, {
						rows: encodeDocRows(initialRows)
					})
					assertOk(seeded, "seedDocs succeeds")

					const capSeeded = yield* runTxProgram(pg, role, programs.seedCaps, {
						rows: encodeCapRows([[1n, tc.capForDoc1]])
					})
					assertOk(capSeeded, "seedCaps succeeds")

					const ticketSeeded = yield* runTxProgram(pg, role, programs.seedTicket, {
						id: "1",
						tries: String(tc.initialTries)
					})
					assertOk(ticketSeeded, "seedTicket succeeds")
					let ticket: TicketStateModel = { tag: "open", tries: tc.initialTries }

					const verifyState = (stepLabel: string) =>
						Effect.gen(function* () {
							const actualDocs = yield* readDocs(pg)
							assertThat(actualDocs, setOf([...docs.values()]), `${stepLabel}: Doc matches oracle`)
							const expectedActive = oracleActiveDocs(docs, frozen)
							const actualActive = yield* readActiveDocs(pg)
							assertThat(
								actualActive,
								setOf(expectedActive),
								`${stepLabel}: stored ActiveDoc matches oracle`
							)
							const actualTop = yield* readTopActiveDocs(pg, role, programs.topActiveDocs)
							assertThat(
								actualTop,
								setOf(expectedActive),
								`${stepLabel}: topActiveDocs holds ActiveDoc rows`
							)
							assertThat(
								actualTop,
								isSortedBy(compareActiveOrder),
								`${stepLabel}: topActiveDocs ordered by (score ASC, doc ASC)`
							)
							const actualTicket = yield* readTicket(pg, role, programs.readTicketState, 1n)
							assert.deepEqual(actualTicket, ticket, `${stepLabel}: Ticket matches oracle`)
						})

					yield* verifyState("seed")

					for (let idx = 0; idx < tc.ops.length; idx += 1) {
						const op = defined(tc.ops[idx], `op ${String(idx)}`)
						const label = `step ${String(idx)} (${op.kind})`
						if (op.kind === "casBump") {
							const cur = defined(docs.get(op.doc), "existing doc")
							const expectedRev = cur.rev + op.revDelta
							const tsBefore = yield* readDocTimestamps(pg)
							const res = yield* runTxProgram(pg, role, programs.casBump, {
								doc: String(op.doc),
								expectedRev: String(expectedRev),
								delta: String(op.delta),
								note: op.note
							})
							const willMatch = op.revDelta === 0n && !frozen.has(op.doc)
							const nextScore = cur.score + op.delta
							const cap = caps.get(op.doc)
							const violatesCap = willMatch && cap !== undefined && nextScore > cap
							if (violatesCap) {
								assert.equal(res.kind, "err", `${label}: DocOverCap refuses casBump`)
								if (res.kind === "err") {
									assert.equal(res.code, "23514", `${label}: SQLSTATE 23514`)
								}
							} else {
								assert.equal(res.kind, "ok", `${label}: casBump succeeds`)
								if (willMatch) {
									docs.set(op.doc, {
										doc: op.doc,
										rev: cur.rev + 1n,
										score: nextScore,
										note: op.note,
										digest: sha256Hex(op.note)
									})
								} else {
									const tsAfter = yield* readDocTimestamps(pg)
									assert.deepEqual(tsAfter, tsBefore, `${label}: no-op CAS keeps timestamps`)
								}
							}
						} else if (op.kind === "batchBump") {
							const res = yield* runTxProgram(pg, role, programs.batchBumpExpr, {
								bumps: encodeBumps(op.docs)
							})
							const next = new Map<bigint, DocState>(docs)
							let violatesCap = false
							for (const [doc, delta] of op.docs) {
								const cur = next.get(doc)
								if (cur === undefined || frozen.has(doc)) {
									continue
								}
								const nextScore = cur.score + delta
								const cap = caps.get(doc)
								if (cap !== undefined && nextScore > cap) {
									violatesCap = true
								}
								next.set(doc, { ...cur, rev: cur.rev + 1n, score: nextScore })
							}
							if (violatesCap) {
								assert.equal(res.kind, "err", `${label}: DocOverCap refuses batchBumpExpr`)
								if (res.kind === "err") {
									assert.equal(res.code, "23514", `${label}: SQLSTATE 23514`)
								}
							} else {
								assert.equal(res.kind, "ok", `${label}: batchBumpExpr succeeds`)
								for (const [k, v] of next) {
									docs.set(k, v)
								}
							}
						} else if (op.kind === "guardedPatch") {
							const cur = defined(docs.get(op.doc), "existing doc")
							const res = yield* runTxProgram(pg, role, programs.guardedPatch, {
								doc: String(op.doc),
								note: op.note
							})
							assert.equal(res.kind, "ok", `${label}: guardedPatch succeeds`)
							if (!frozen.has(op.doc)) {
								docs.set(op.doc, { ...cur, note: op.note, digest: sha256Hex(op.note) })
							}
						} else if (op.kind === "directScore") {
							const cur = docs.get(op.doc)
							const res = yield* runTxProgram(pg, role, programs.directScoreExpr, {
								doc: String(op.doc),
								score: String(op.score)
							})
							if (cur === undefined) {
								assert.equal(res.kind, "err", `${label}: missing PK refused`)
								if (res.kind === "err") {
									assert.equal(res.code, "P0002", `${label}: missing PK raises P0002`)
								}
							} else {
								const cap = caps.get(op.doc)
								if (cap !== undefined && op.score > cap) {
									assert.equal(res.kind, "err", `${label}: DocOverCap refuses directScoreExpr`)
									if (res.kind === "err") {
										assert.equal(res.code, "23514", `${label}: SQLSTATE 23514`)
									}
								} else {
									assert.equal(res.kind, "ok", `${label}: directScoreExpr succeeds`)
									docs.set(op.doc, { ...cur, score: op.score })
								}
							}
						} else if (op.kind === "freeze") {
							const res = yield* runTxProgram(pg, role, programs.freezeDoc, {
								doc: String(op.doc)
							})
							assert.equal(res.kind, "ok", `${label}: freezeDoc succeeds`)
							frozen.add(op.doc)
						} else if (op.kind === "unfreeze") {
							const res = yield* runTxProgram(pg, role, programs.unfreezeDoc, {
								doc: String(op.doc)
							})
							if (frozen.has(op.doc)) {
								assert.equal(res.kind, "ok", `${label}: unfreezeDoc succeeds`)
								frozen.delete(op.doc)
							} else {
								assert.equal(res.kind, "err", `${label}: unfreezeDoc of unfrozen raises P0002`)
								if (res.kind === "err") {
									assert.equal(res.code, "P0002", `${label}: SQLSTATE P0002`)
								}
							}
						} else if (op.kind === "bumpTicket") {
							const res = yield* runTxProgram(pg, role, programs.bumpTicket, { id: "1" })
							assert.equal(res.kind, "ok", `${label}: bumpTicket succeeds`)
							if (ticket.tag === "open") {
								ticket = { tag: "open", tries: ticket.tries + 1 }
							}
						} else {
							const res = yield* runTxProgram(pg, role, programs.closeTicket, {
								id: "1",
								code: String(op.code)
							})
							assert.equal(res.kind, "ok", `${label}: closeTicket succeeds`)
							if (ticket.tag === "open") {
								ticket = { tag: "closed", code: op.code }
							}
						}
						yield* verifyState(label)
					}
				})
			),
	oracle: {
		kind: "specification",
		name: "pure TypeScript relational model for Doc, stored derived ActiveDoc, DocOverCap denial, missing-key P0002, and sum-typed Ticket"
	},
	kept: [],
	kills: []
})

type RaceSession = "sA" | "sB"
type RaceMove = "begin" | "exec" | "commit"
type RaceKind = "cas-vs-cas" | "cas-vs-freeze" | "sum-arm-vs-sum-arm"

interface RaceCase {
	readonly kind: RaceKind
	readonly docId: bigint
	readonly initialScore: bigint
	readonly deltaA: bigint
	readonly deltaB: bigint
	readonly noteA: string
	readonly noteB: string
	readonly initialTries: number
}

const raceKinds = ["cas-vs-cas", "cas-vs-freeze", "sum-arm-vs-sum-arm"] as const

const raceGen: Gen<RaceCase> = (source) => {
	const kind = source.draw(element(raceKinds))
	const docId = BigInt(source.draw(int(1, 3)))
	const initialScore = BigInt(source.draw(int(0, 10)))
	const deltaA = BigInt(source.draw(int(1, 5)))
	const deltaB = BigInt(source.draw(int(6, 10)))
	const noteA = source.draw(element(["alpha", "beta"] as const))
	const noteB = source.draw(element(["gamma", "delta"] as const))
	const initialTries = source.draw(int(0, 4))
	return { kind, docId, initialScore, deltaA, deltaB, noteA, noteB, initialTries }
}

interface RaceFinalState {
	readonly docs: ReadonlyArray<DocState>
	readonly activeDocs: ReadonlyArray<ActiveDocRow>
	readonly frozen: ReadonlySet<bigint>
	readonly ticket: TicketStateModel
}

const connectSession = (member: PgMember, database: string) =>
	Effect.gen(function* () {
		const pg = yield* client(member, database)
		const [pidText] = yield* query(pg, "SELECT pg_catalog.pg_backend_pid()::text")
		yield* query(pg, "SET deadlock_timeout = '20ms'")
		return { pg, pid: Number(defined(pidText, "backend pid")) }
	})

const raceSessions = (): Interleave<RaceSession, RaceMove, "final"> => ({
	sessions: {
		sA: { moves: ["begin", "exec", "commit"], after: Option.none() },
		sB: { moves: ["begin", "exec", "commit"], after: Option.none() }
	},
	exclusive: [],
	state: Option.some("final")
})

const runSessionMove = (
	pg: Pg.Client,
	role: string,
	programs: ProgramMap,
	rc: RaceCase,
	session: RaceSession,
	move: RaceMove
): Effect.Effect<PgCallOutcome> => {
	if (move === "begin") {
		return Effect.gen(function* () {
			const started = yield* runRawStatement(pg, "BEGIN ISOLATION LEVEL READ COMMITTED", [])
			if (started.kind === "err") {
				return started
			}
			const roled = yield* runRawStatement(pg, `SET LOCAL ROLE "${role}"`, [])
			if (roled.kind === "err") {
				return roled
			}
			return yield* runRawStatement(pg, "SELECT set_config('grizzle_r.claims', '{}', true)", [])
		})
	}
	if (move === "commit") {
		return runRawStatement(pg, "COMMIT", [])
	}
	if (rc.kind === "cas-vs-cas") {
		const delta = session === "sA" ? rc.deltaA : rc.deltaB
		const note = session === "sA" ? rc.noteA : rc.noteB
		return runRawStatement(
			pg,
			programs.casBump.text,
			bindArgs(programs.casBump, {
				doc: String(rc.docId),
				expectedRev: "0",
				delta: String(delta),
				note
			})
		)
	}
	if (rc.kind === "cas-vs-freeze") {
		return session === "sA"
			? runRawStatement(
					pg,
					programs.casBump.text,
					bindArgs(programs.casBump, {
						doc: String(rc.docId),
						expectedRev: "0",
						delta: String(rc.deltaA),
						note: rc.noteA
					})
				)
			: runRawStatement(
					pg,
					programs.freezeDoc.text,
					bindArgs(programs.freezeDoc, { doc: String(rc.docId) })
				)
	}
	return runRawStatement(pg, programs.bumpTicket.text, bindArgs(programs.bumpTicket, { id: "1" }))
}

const blockingWaitOf = (
	observer: Pg.Client,
	pidOf: Readonly<Record<RaceSession, number>>,
	session: RaceSession
): Effect.Effect<Wait<RaceSession, string>> =>
	awaitFact(
		Effect.gen(function* () {
			const pid = pidOf[session]
			const rows = yield* Effect.uninterruptible(
				query(
					observer,
					`SELECT l.locktype::text, array_to_string(pg_catalog.pg_blocking_pids(${String(pid)}), ',') FROM pg_catalog.pg_locks l WHERE l.pid = ${String(pid)} AND NOT l.granted LIMIT 1`
				)
			)
			const line = rows[0]
			if (line === undefined) {
				return Option.none()
			}
			const parts = Str.split(line, "|")
			const locktype = defined(parts[0], "locktype")
			const rawBlockers = defined(parts[1], "blockers")
			if (rawBlockers.length === 0) {
				return Option.none()
			}
			const blockerPids = Arr.map(Str.split(rawBlockers, ","), (x) => Number(x))
			const other: RaceSession = session === "sA" ? "sB" : "sA"
			return blockerPids.includes(pidOf[other])
				? Option.some({ on: [other] as const, detail: locktype })
				: Option.none()
		})
	)

const classifyOutcome = (
	_move: RaceMove,
	ended: Ended<PgCallOutcome>
): { readonly key: string; readonly session: "continues" | "ends" } => {
	if (ended.kind === "cancelled") {
		return { key: "cancelled", session: "ends" }
	}
	return ended.outcome.kind === "ok"
		? { key: "ok", session: "continues" }
		: { key: `err:${ended.outcome.code}`, session: "ends" }
}

/** Concurrent READ COMMITTED CAS updates, CAS-vs-freeze, and sum-arm RMW updates serialize cleanly with zero deadlocks. */
export const concurrentCasAndSumArmUpdatesSerializeUnderReadCommitted = property.interleave(
	raceGen,
	{
		needs: { db: Database.fresh(installation) },
		situations: [],
		sessions: raceSessions,
		driver:
			({ db }) =>
			(rc) =>
				Effect.gen(function* () {
					const clone = yield* db
					const observer = yield* client(clone.member, clone.name)
					const obsA = yield* client(clone.member, clone.name)
					const obsB = yield* client(clone.member, clone.name)
					const sA = yield* connectSession(clone.member, clone.name)
					const sB = yield* connectSession(clone.member, clone.name)
					const programs = yield* programsOf(observer)
					const role = yield* readRole(observer, root)
					const clients: Readonly<Record<RaceSession, Pg.Client>> = { sA: sA.pg, sB: sB.pg }
					const observers: Readonly<Record<RaceSession, Pg.Client>> = { sA: obsA, sB: obsB }
					const pids: Readonly<Record<RaceSession, number>> = { sA: sA.pid, sB: sB.pid }

					const drv: Driver<
						RaceSession,
						RaceMove,
						PgCallOutcome,
						"final",
						RaceFinalState,
						string,
						never,
						never
					> = {
						reset: Effect.gen(function* () {
							yield* query(
								observer,
								`TRUNCATE "${root}"."Doc", "${root}"."Frozen", "${root}"."ScoreCap", "${root}"."ActiveDoc", "${root}"."Ticket"`
							)
							const seedDocRes = yield* runTxProgram(observer, role, programs.seedDocs, {
								rows: encodeDocRows([
									{
										doc: rc.docId,
										rev: 0n,
										score: rc.initialScore,
										note: "init",
										digest: sha256Hex("init")
									}
								])
							})
							assertOk(seedDocRes, "reset seedDocs")
							const seedTicketRes = yield* runTxProgram(observer, role, programs.seedTicket, {
								id: "1",
								tries: String(rc.initialTries)
							})
							assertOk(seedTicketRes, "reset seedTicket")
						}).pipe(Effect.orDie),
						run: (session, move) =>
							runSessionMove(clients[session], role, programs, rc, session, move),
						waitOf: (session, move) =>
							move === "exec"
								? blockingWaitOf(observers[session], pids, session).pipe(Effect.orDie)
								: Effect.never,
						quiesce: () => Effect.void,
						outcome: classifyOutcome,
						release: (session) =>
							Effect.promise(() =>
								clients[session].query("ROLLBACK").then(
									() => undefined,
									() => undefined
								)
							),
						commute: () => false,
						onWait: () => "wait",
						read: () =>
							Effect.gen(function* () {
								const docs = yield* readDocs(observer)
								const activeDocs = yield* readActiveDocs(observer)
								const frozen = yield* readFrozen(observer)
								const ticket = yield* readTicket(observer, role, programs.readTicketState, 1n)
								return { docs, activeDocs, frozen, ticket }
							}).pipe(Effect.orDie)
					}
					return drv
				}),
		strategy: () => ({ kind: "every", reduction: "none" }),
		judge: () => (rc) => (run) =>
			Effect.sync(() => {
				assert.equal(run.deadlocks.length, 0, `${rc.kind}: zero deadlocks under READ COMMITTED`)
				assert.equal(run.ending.kind, "finished", `${rc.kind}: interleaving finished`)
				for (const rec of run.order) {
					assert.ok(
						Option.isSome(rec.result) && rec.result.value.key === "ok",
						`${rc.kind}: move ${rec.session}.${rec.move} succeeded`
					)
				}
				const recOf = (s: RaceSession, m: RaceMove) =>
					Arr.findFirst(run.order, (r) => r.session === s && r.move === m)
				const execA = recOf("sA", "exec")
				const commitA = recOf("sA", "commit")
				const execB = recOf("sB", "exec")
				if (
					Option.isSome(execA) &&
					Option.isSome(execA.value.ended) &&
					Option.isSome(commitA) &&
					Option.isSome(execB) &&
					execA.value.ended.value < execB.value.issued &&
					execB.value.issued < commitA.value.issued
				) {
					assert.ok(
						Option.isSome(execB.value.waited),
						`${rc.kind}: sB.exec blocked on sA's advisory lock while sA held uncommitted transaction`
					)
				}
				const finalState = Option.getOrElse(run.state, () => assert.fail("final state read"))
				const expectedActive = oracleActiveDocs(
					new Map(Arr.map(finalState.docs, (d) => [d.doc, d] as const)),
					finalState.frozen
				)
				assertThat(
					finalState.activeDocs,
					setOf(expectedActive),
					`${rc.kind}: stored ActiveDoc agrees with Doc minus Frozen`
				)
				const doc = defined(finalState.docs[0], "one Doc row")
				if (rc.kind === "cas-vs-cas") {
					assert.equal(doc.rev, 1n, "exactly one concurrent CAS update applied (rev = 1)")
					const wonA =
						doc.score === rc.initialScore + rc.deltaA &&
						doc.note === rc.noteA &&
						doc.digest === sha256Hex(rc.noteA)
					const wonB =
						doc.score === rc.initialScore + rc.deltaB &&
						doc.note === rc.noteB &&
						doc.digest === sha256Hex(rc.noteB)
					assert.ok(
						wonA || wonB,
						"final Doc matches one exact serial CAS winner with zero lost update"
					)
				} else if (rc.kind === "cas-vs-freeze") {
					assert.ok(finalState.frozen.has(rc.docId), "doc is frozen")
					assert.equal(finalState.activeDocs.length, 0, "frozen doc removed from ActiveDoc")
					const casFirst =
						doc.rev === 1n &&
						doc.score === rc.initialScore + rc.deltaA &&
						doc.note === rc.noteA &&
						doc.digest === sha256Hex(rc.noteA)
					const freezeFirst =
						doc.rev === 0n &&
						doc.score === rc.initialScore &&
						doc.note === "init" &&
						doc.digest === sha256Hex("init")
					assert.ok(
						casFirst || freezeFirst,
						"final Doc matches either (casBump then freezeDoc) or (freezeDoc then casBump)"
					)
				} else {
					assert.deepEqual(
						finalState.ticket,
						{ tag: "open", tries: rc.initialTries + 2 },
						"concurrent sum-arm bumpTicket calls serialize with zero lost updates (tries + 2)"
					)
				}
			}),
		oracle: {
			kind: "specification",
			name: "serializability under READ COMMITTED advisory locks (zero deadlocks, zero lost updates, exact derived-view parity)"
		},
		kept: [],
		kills: []
	}
)
