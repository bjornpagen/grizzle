/**
 * First-class `g.hex(bytes)` (`FnHex`, lowering to `pg_catalog.encode(bytes, E'hex')`) on stock PostgreSQL 19,
 * end to end through `grizzle migrate new`, `grizzle generate`, and the installed database:
 *
 * - Operates over arbitrary `g.bytea.any` (empty bytes, leading zero bytes `0x00`, arbitrary random bytes),
 *   `g.sha256` (32-byte digests, including leading zero bytes), refinements over both (`PkgDigest`, `RawPayload`),
 *   and `g.hmacSha256(...)` (mirroring `orderingRank`'s `hmacSha256(key, "ordering" ␟ hex(pkg) ␟ identifier)`).
 * - Verified in generated computed columns (`GENERATED ALWAYS AS (...) STORED`), write programs (`record` writing
 *   `g.hex(...)` into `WrittenHex`), live query projections (`readHex`), and claim-bound query selections (`byHex`,
 *   proving `FnText HexBytes` and `FnText HexSha256` are leakproof in `Access.Terms`).
 * - Verified under both `SET bytea_output = 'hex'` and `SET bytea_output = 'escape'` (after confirming that
 *   `E'\\x00'::bytea::text` renders as `\\000` in `'escape'` mode where `translate(bytea::text, '\\x', '')` breaks).
 *
 * Oracle: a second implementation, Node's `Buffer.from(bytes).toString("hex")` and `createHmac("sha256", ...)`.
 *
 * Features: empty bytea, leading zero bytea, non-empty arbitrary bytea, leading zero sha256, non-ASCII HMAC input.
 */

import { itemsOf, member as memberAt, parseJson } from "@bjornpagen/grizzle-oracle/json"
import * as g from "@bjornpagen/grizzle-schema"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { encodeInput } from "@bjornpagen/grizzle-schema/wire"
import { assert, defined } from "@bjornpagen/testing/assert"
import {
	aimed,
	array,
	bytes,
	constant,
	type Gen,
	int,
	string,
	unicodeScalar,
	weighted
} from "@bjornpagen/testing/gen"
import { assertThat, multisetOf } from "@bjornpagen/testing/matcher"
import { type Case, type Need, property } from "@bjornpagen/testing/property"
import { Database, Template, type TemplateDatabase } from "@bjornpagen/testing/resources"
import { regex } from "arkregex"
import { Array as Arr, Effect, FileSystem, Option, Order, Stream, String as Str } from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"
import type * as Pg from "pg"
import {
	client,
	projectOf,
	query,
	readRole,
	rowArraySql,
	rowParamSpec,
	writeFunction
} from "#test/pg/cli/cli.fixtures.ts"
import { repoRoot } from "#test/support/files.ts"

/**
 * The CPU one template build of root ScalarHex's installation may take.
 *
 * @limitKind provisional
 * @owner the scalar-hex test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of ScalarHex's migration DDL on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 60_000

/**
 * The CPU one worker may spend compiling ScalarHex once to read its generated SQL statements.
 *
 * @limitKind provisional
 * @owner the scalar-hex test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one compile of ScalarHex's schema per test worker
 * @guards a hung compile holds a worker without bound
 */
const compileBudgetMillis = 60_000

const root = "ScalarHex"

const CREATE_ROLE = regex('^CREATE ROLE "([^"]+)"')
const SQL_FILE = regex("^\\d+\\.sql$")

/** node:crypto, the platform's OpenSSL. */
const nodeCrypto = process.getBuiltinModule("node:crypto")

/** Lowercase hexadecimal encoding of `b`, as Node's Buffer writes it. */
const hexOfBytes = (b: Uint8Array): string => Buffer.from(b).toString("hex")

/** RFC 2104 HMAC-SHA256 matching `orderingRank`: `hmacSha256(key, "ordering" ␟ hex(pkg) ␟ identifier)` in lowercase hex. */
const orderingHmacHex = (key: string, pkg: Uint8Array, identifier: string): string =>
	nodeCrypto
		.createHmac("sha256", Buffer.from(key, "utf8"))
		.update(Buffer.from(`ordering\u001F${hexOfBytes(pkg)}\u001F${identifier}`, "utf8"))
		.digest("hex")

/** Makes `CREATE ROLE` idempotent so standing cluster-wide roles never fail a template rebuild. */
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

/** Runs an ES module snippet in `dir` with an empty environment (no PostgreSQL needed). */
const runNode = (dir: string, program: string, argv: ReadonlyArray<string>) =>
	Effect.scoped(
		Effect.gen(function* () {
			const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
			const handle = yield* spawner.spawn(
				ChildProcess.make(process.execPath, ["--input-type=module", "-e", program, "--", ...argv], {
					cwd: dir,
					extendEnv: false,
					env: {},
					stdin: "ignore"
				})
			)
			const [out, err, status] = yield* Effect.all(
				[
					handle.stdout.pipe(Stream.decodeText, Stream.mkString),
					handle.stderr.pipe(Stream.decodeText, Stream.mkString),
					handle.exitCode
				],
				{ concurrency: "unbounded" }
			)
			return {
				status: Number(status),
				lines: Arr.filter(Str.split(`${out}${err}`, "\n"), Str.isNonEmpty)
			}
		})
	)

/** The command line driver over pre-described `.desc` inputs, matching `cli.fixtures.ts`. */
const describedDriver = (checkoutRoot: string, descs: ReadonlyArray<string>): string =>
	Arr.join(
		[
			`import { readFileSync } from "node:fs"`,
			`import * as NodeServices from "@effect/platform-node/NodeServices"`,
			`import { Effect } from "effect"`,
			`import { decodeInput } from "${checkoutRoot}/packages/schema/src/wire.ts"`,
			`import { spawnEngine } from "${checkoutRoot}/packages/cli/src/engine.ts"`,
			`import { runCliWith } from "${checkoutRoot}/packages/cli/src/main.ts"`,
			`import { describedProject } from "${checkoutRoot}/packages/cli/src/project.ts"`,
			`const executable = "${checkoutRoot}/compiler/build/exec/grizzle-compile"`,
			`const described = [${Arr.join(
				Arr.map(descs, (d) => `"${d}"`),
				", "
			)}].map((file) => { const text = readFileSync(file, "utf8"); const decoded = decodeInput(text); if (decoded.kind !== "decoded") throw new Error(file + ": " + decoded.refusal.message); return { input: decoded.input, text } })`,
			`process.exitCode = await Effect.runPromise(runCliWith(process.argv.slice(1), process.cwd(), Effect.succeed(spawnEngine(executable, [])), (file) => describedProject(file, described)).pipe(Effect.provide(NodeServices.layer)))`
		],
		"\n"
	)

/** The ScalarHex schema's canonical compile input, exercising `g.hex` in computed columns, writes and claim-bound queries. */
const scalarHexInput = (checkoutRoot: string): string => {
	const PkgDigest = g.refinement("PkgDigest", g.sha256)
	const RawPayload = g.refinement("RawPayload", g.bytea.any)
	const Session = g.claims("Session", { tenant: g.int8 }, g.fromToken)

	const Sample = g.relation(
		"Sample",
		g.withComputed(
			{
				tenant: g.int8,
				id: g.int8,
				raw: g.bytea.any,
				digest: g.sha256,
				pkg: PkgDigest,
				payload: RawPayload,
				hmacKey: g.str.any,
				identifier: g.str.any
			},
			(r) => ({
				rawHex: g.computed(g.str.any, g.hex(r.raw)),
				digestHex: g.computed(g.str.any, g.hex(r.digest)),
				pkgHex: g.computed(g.str.any, g.hex(r.pkg)),
				payloadHex: g.computed(g.str.any, g.hex(r.payload)),
				hmacHex: g.computed(
					g.str.any,
					g.hex(
						g.hmacSha256(
							r.hmacKey,
							g.concat(g.concat("ordering\u001F", g.hex(r.pkg)), g.concat("\u001F", r.identifier))
						)
					)
				)
			})
		),
		(r) => [r.tenant, r.id]
	)

	const WrittenHex = g.relation(
		"WrittenHex",
		{
			tenant: g.int8,
			id: g.int8,
			rawHex: g.str.any,
			digestHex: g.str.any,
			pkgHex: g.str.any,
			payloadHex: g.str.any,
			hmacHex: g.str.any
		},
		(r) => [r.tenant, r.id]
	)

	const ScalarHex = g.schema("ScalarHex", [Sample, WrittenHex], [Session])

	const record = g.updateProgram(
		"record",
		ScalarHex,
		g.call,
		g
			.transition(ScalarHex)
			.params({
				samples: g.relationParam({
					id: g.int8,
					raw: g.bytea.any,
					digest: g.sha256,
					pkg: PkgDigest,
					payload: RawPayload,
					hmacKey: g.str.any,
					identifier: g.str.any
				})
			})
			.changes((u, p) => [
				u.insert(Sample, (r) => {
					const { s } = r.vars({ s: p.samples })
					return r
						.atom(p.samples, {
							id: s.id,
							raw: s.raw,
							digest: s.digest,
							pkg: s.pkg,
							payload: s.payload,
							hmacKey: s.hmacKey,
							identifier: s.identifier
						})
						.project({
							tenant: Session.claim.tenant,
							id: s.id,
							raw: s.raw,
							digest: s.digest,
							pkg: s.pkg,
							payload: s.payload,
							hmacKey: s.hmacKey,
							identifier: s.identifier
						})
				}),
				u.insert(WrittenHex, (r) => {
					const { s } = r.vars({ s: p.samples })
					return r
						.atom(p.samples, {
							id: s.id,
							raw: s.raw,
							digest: s.digest,
							pkg: s.pkg,
							payload: s.payload,
							hmacKey: s.hmacKey,
							identifier: s.identifier
						})
						.project({
							tenant: Session.claim.tenant,
							id: s.id,
							rawHex: g.hex(s.raw),
							digestHex: g.hex(s.digest),
							pkgHex: g.hex(s.pkg),
							payloadHex: g.hex(s.payload),
							hmacHex: g.hex(
								g.hmacSha256(
									s.hmacKey,
									g.concat(
										g.concat("ordering\u001F", g.hex(s.pkg)),
										g.concat("\u001F", s.identifier)
									)
								)
							)
						})
				})
			]),
		[],
		[],
		() => []
	)

	const readHex = g.query("readHex", ScalarHex).rule((r) => {
		const { s, w } = r.vars({ s: Sample, w: WrittenHex })
		return r
			.atom(Sample, {
				tenant: Session.claim.tenant,
				id: s.id,
				raw: s.raw,
				digest: s.digest,
				pkg: s.pkg,
				payload: s.payload,
				hmacKey: s.hmacKey,
				identifier: s.identifier,
				rawHex: s.rawHex,
				digestHex: s.digestHex,
				pkgHex: s.pkgHex,
				payloadHex: s.payloadHex,
				hmacHex: s.hmacHex
			})
			.atom(WrittenHex, {
				tenant: Session.claim.tenant,
				id: s.id,
				rawHex: w.rawHex,
				digestHex: w.digestHex,
				pkgHex: w.pkgHex,
				payloadHex: w.payloadHex,
				hmacHex: w.hmacHex
			})
			.project({
				id: s.id,
				compRawHex: s.rawHex,
				compDigestHex: s.digestHex,
				compPkgHex: s.pkgHex,
				compPayloadHex: s.payloadHex,
				compHmacHex: s.hmacHex,
				queryRawHex: g.hex(s.raw),
				queryDigestHex: g.hex(s.digest),
				queryPkgHex: g.hex(s.pkg),
				queryPayloadHex: g.hex(s.payload),
				queryHmacHex: g.hex(
					g.hmacSha256(
						s.hmacKey,
						g.concat(g.concat("ordering\u001F", g.hex(s.pkg)), g.concat("\u001F", s.identifier))
					)
				),
				writeRawHex: w.rawHex,
				writeDigestHex: w.digestHex,
				writePkgHex: w.pkgHex,
				writePayloadHex: w.payloadHex,
				writeHmacHex: w.hmacHex
			})
	})

	const byHex = g
		.query("byHex", ScalarHex)
		.params({ digestHex: g.str.any, rawHex: g.str.any })
		.rule((r, p) => {
			const { s } = r.vars({ s: Sample })
			return r
				.atom(Sample, {
					tenant: Session.claim.tenant,
					id: s.id,
					raw: s.raw,
					digest: s.digest,
					pkg: s.pkg,
					hmacKey: s.hmacKey,
					identifier: s.identifier
				})
				.select(g.and(g.eq(g.hex(s.digest), p.digestHex), g.eq(g.hex(s.raw), p.rawHex)))
				.project({
					id: s.id,
					hmacHex: g.hex(
						g.hmacSha256(
							s.hmacKey,
							g.concat(g.concat("ordering\u001F", g.hex(s.pkg)), g.concat("\u001F", s.identifier))
						)
					)
				})
		})

	const reader = g.principal(
		"reader",
		ScalarHex,
		[Session],
		[readHex, byHex],
		[record],
		[],
		[],
		[
			g.policy(
				Sample,
				g.tuplesWhere((t) => g.eq(t.tenant, Session.claim.tenant))
			),
			g.policy(
				WrittenHex,
				g.tuplesWhere((t) => g.eq(t.tenant, Session.claim.tenant))
			)
		],
		[],
		[]
	)

	const app = g.loginRole("app", ScalarHex, [reader], 8, 5_000)

	const described = descOf(checkoutRoot, [
		{ module: "ScalarHex.schema.ts", export: "ScalarHex", value: ScalarHex },
		{ module: "ScalarHex.schema.ts", export: "PkgDigest", value: PkgDigest },
		{ module: "ScalarHex.schema.ts", export: "RawPayload", value: RawPayload },
		{ module: "ScalarHex.schema.ts", export: "Session", value: Session },
		{ module: "ScalarHex.schema.ts", export: "Sample", value: Sample },
		{ module: "ScalarHex.schema.ts", export: "WrittenHex", value: WrittenHex },
		{ module: "ScalarHex.schema.ts", export: "record", value: record },
		{ module: "ScalarHex.schema.ts", export: "readHex", value: readHex },
		{ module: "ScalarHex.schema.ts", export: "byHex", value: byHex },
		{ module: "ScalarHex.schema.ts", export: "reader", value: reader },
		{ module: "ScalarHex.schema.ts", export: "app", value: app }
	])
	assert.ok(described.kind === "described", "ScalarHex schema describes cleanly")
	const [input] = described.inputs
	const written = encodeInput(defined(input, "one installation"))
	return written.kind === "text" ? written.text : assert.fail(written.refusal.message)
}

/** Extracts `readHex` and `byHex` SQL texts and column orders from the generated JS module. */
const readsPrinter = Arr.join(
	[
		`import * as m from "./${root}.schema.g.js"`,
		`const info = (q) => ({ text: q.prepared.statement.text, columns: q.prepared.statement.columns.map((c) => c.name) })`,
		`console.log(JSON.stringify({ readHex: info(m.readHex), byHex: info(m.byHex) }))`
	],
	"\n"
)

/** Reads `{ text, columns }` from `parsed` under `key`. */
const readQueryInfo = (
	parsed: ReturnType<typeof parseJson> extends Option.Option<infer J> ? J : never,
	key: string
): { readonly sql: string; readonly columns: ReadonlyArray<string> } => {
	const entry = memberAt(parsed, key).pipe(
		Option.getOrElse(() => assert.fail(`missing ${key} info`))
	)
	const sql = memberAt(entry, "text").pipe(
		Option.filter((v): v is string => typeof v === "string"),
		Option.getOrElse(() => assert.fail(`missing ${key} statement text`))
	)
	const colsNode = memberAt(entry, "columns").pipe(
		Option.getOrElse(() => assert.fail(`missing ${key} columns`))
	)
	const columns = Arr.map(itemsOf(colsNode), (item) =>
		typeof item === "string" ? item : assert.fail(`non-string column name in ${key}`)
	)
	return { sql, columns }
}

/** Compiles ScalarHex in a fresh scoped directory, returning its migration SQL files and generated read SQL. */
const compileScalarHex = Effect.gen(function* () {
	const fs = yield* FileSystem.FileSystem
	const { dir, descs } = yield* projectOf(repoRoot, [[root, scalarHexInput(repoRoot)]])
	const driver = describedDriver(repoRoot, descs)
	for (const argv of [
		["migrate", "new", "grizzle.config.ts", "init"],
		["generate", "grizzle.config.ts"]
	]) {
		const ran = yield* runNode(dir, driver, argv)
		assert.equal(ran.status, 0, `grizzle ${Arr.join(argv, " ")}: ${Arr.join(ran.lines, "; ")}`)
	}
	const initDir = `${dir}/migrations/${root}/1_init`
	const entries = yield* fs.readDirectory(initDir)
	const sqlFiles = Arr.sort(
		Arr.filter(entries, (name) => SQL_FILE.test(name)),
		Order.String
	)
	const migrationSql = yield* Effect.forEach(sqlFiles, (name) =>
		fs.readFileString(`${initDir}/${name}`)
	)
	const printed = yield* runNode(dir, readsPrinter, [])
	assert.equal(printed.status, 0, `importing generated module: ${Arr.join(printed.lines, "; ")}`)
	const parsed = Arr.last(printed.lines).pipe(
		Option.flatMap(parseJson),
		Option.getOrElse(() =>
			assert.fail(`generated module printed no JSON: ${Arr.join(printed.lines, "; ")}`)
		)
	)
	const readHex = readQueryInfo(parsed, "readHex")
	const byHex = readQueryInfo(parsed, "byHex")
	return {
		migrationSql,
		readHexSql: readHex.sql,
		readHexColumns: readHex.columns,
		byHexSql: byHex.sql,
		byHexColumns: byHex.columns
	}
})

const scalarHexTemplate = Template.database({
	declaredIn: import.meta,
	name: "scalar-hex",
	content:
		"ScalarHex installation with g.hex in computed columns, write programs and claim-bound queries",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: (target: TemplateDatabase) =>
		Effect.gen(function* () {
			const compiled = yield* compileScalarHex
			const admin = yield* client(target.member, target.name)
			for (const sql of compiled.migrationSql) {
				yield* Effect.promise(() => admin.query(installable(sql)))
			}
		}).pipe(Effect.scoped, Effect.orDie)
})

/** Compiled SQL statements for ScalarHex's queries, computed once per worker. */
interface CompiledQueries {
	readonly readHexSql: string
	readonly readHexColumns: ReadonlyArray<string>
	readonly byHexSql: string
	readonly byHexColumns: ReadonlyArray<string>
}

/** Compiles ScalarHex once per worker without touching PostgreSQL, returning the generated query SQL texts. */
const compiledQueriesNeed: Need<CompiledQueries> = {
	key: "scalar-hex-queries",
	budget: compileBudgetMillis,
	runNeeds: [],
	open: compileScalarHex.pipe(
		Effect.orDie,
		Effect.scoped,
		Effect.map((compiled) =>
			Effect.succeed({
				readHexSql: compiled.readHexSql,
				readHexColumns: compiled.readHexColumns,
				byHexSql: compiled.byHexSql,
				byHexColumns: compiled.byHexColumns
			})
		)
	)
}

/** One drawn input row for `Sample`. */
interface SampleInput {
	readonly raw: Uint8Array
	readonly digest: Uint8Array
	readonly pkg: Uint8Array
	readonly payload: Uint8Array
	readonly hmacKey: string
	readonly identifier: string
}

type Feature =
	| "empty bytea"
	| "leading zero bytea"
	| "non-empty arbitrary bytea"
	| "leading zero sha256"
	| "non-ascii hmac input"

const cleanNfc = (raw: string): string =>
	Str.normalize("NFC")(Str.replaceAll("\u0000", "a")(Str.replaceAll("\u001F", "_")(raw)))

const nfcTextGen: Gen<string> = (s) =>
	cleanNfc(s.draw(string(unicodeScalar, { min: 0, max: s.draw(int(0, 24)) })))

const leadingZeroBytesGen =
	(maxTail: number): Gen<Uint8Array> =>
	(s) => {
		const tail = s.draw(bytes({ min: 0, max: maxTail }))
		const out = new Uint8Array(1 + tail.length)
		out[0] = 0
		out.set(tail, 1)
		return out
	}

const nonZeroLeadBytesGen =
	(maxTail: number): Gen<Uint8Array> =>
	(s) => {
		const first = s.draw(int(1, 255))
		const tail = s.draw(bytes({ min: 0, max: maxTail }))
		const out = new Uint8Array(1 + tail.length)
		out[0] = first
		out.set(tail, 1)
		return out
	}

const byteaGen: Gen<Uint8Array> = weighted([
	[1, constant(new Uint8Array(0))],
	[2, leadingZeroBytesGen(32)],
	[4, nonZeroLeadBytesGen(63)]
])

const sha256Gen: Gen<Uint8Array> = weighted([
	[
		2,
		(s) => {
			const tail = s.draw(bytes({ min: 31, max: 31 }))
			const out = new Uint8Array(32)
			out[0] = 0
			out.set(tail, 1)
			return out
		}
	],
	[5, bytes({ min: 32, max: 32 })]
])

const sampleGen: Gen<SampleInput> = (s) => ({
	raw: s.draw(byteaGen),
	digest: s.draw(sha256Gen),
	pkg: s.draw(sha256Gen),
	payload: s.draw(byteaGen),
	hmacKey: s.draw(nfcTextGen),
	identifier: s.draw(nfcTextGen)
})

const batchGen: Gen<ReadonlyArray<SampleInput>> = array(sampleGen, { min: 1, max: 4 })

const aimedBatch = aimed<ReadonlyArray<SampleInput>, Feature>(batchGen, {
	"empty bytea": (s) => [{ ...s.draw(sampleGen), raw: new Uint8Array(0) }],
	"leading zero bytea": (s) => [{ ...s.draw(sampleGen), raw: s.draw(leadingZeroBytesGen(16)) }],
	"non-empty arbitrary bytea": (s) => [
		{ ...s.draw(sampleGen), raw: s.draw(nonZeroLeadBytesGen(32)) }
	],
	"leading zero sha256": (s) => {
		const tail = s.draw(bytes({ min: 31, max: 31 }))
		const digest = new Uint8Array(32)
		digest[0] = 0
		digest.set(tail, 1)
		return [{ ...s.draw(sampleGen), digest }]
	},
	"non-ascii hmac input": (s) => [
		{
			...s.draw(sampleGen),
			hmacKey: `kéy-${s.draw(nfcTextGen)}`,
			identifier: `λ-${s.draw(nfcTextGen)}`
		}
	]
})

const sqlTextLiteral = (text: string): string => `'${Str.replaceAll("'", "''")(text)}'::text`
const sqlByteaLiteral = (b: Uint8Array): string => `'\\x${hexOfBytes(b)}'::bytea`

/** Runs a parameterized query returning rows as string arrays. */
const queryRows = (c: Pg.Client, sql: string, values: ReadonlyArray<string>) =>
	Effect.map(
		Effect.promise(() => c.query({ text: sql, values: [...values], rowMode: "array" })),
		(res) => Arr.map(res.rows, (row: ReadonlyArray<unknown>) => Arr.map(row, String))
	)

const hasNonAscii = (text: string): boolean => {
	for (let i = 0; i < text.length; i++) {
		const code = Option.getOrElse(Str.charCodeAt(i)(text), () => 0)
		if (code > 0x7f) {
			return true
		}
	}
	return false
}

/**
 * `g.hex(bytes)` equals `Buffer.from(bytes).toString("hex")` across computed columns, write programs, live query
 * projections and claim-bound query selections, for both `bytea` and `sha256` (and refinements over them),
 * identically under `SET bytea_output = 'hex'` and `SET bytea_output = 'escape'`.
 */
export const gHexMatchesNodeHexAcrossModesAndSites = property.explore(aimedBatch, {
	needs: { db: Database.fresh(scalarHexTemplate), compiled: compiledQueriesNeed },
	check:
		({ db, compiled }, c: Case<Feature>) =>
		(samples: ReadonlyArray<SampleInput>) =>
			Effect.scoped(
				Effect.gen(function* () {
					for (const s of samples) {
						if (s.raw.length === 0) {
							c.note("empty bytea")
						} else if (s.raw[0] === 0) {
							c.note("leading zero bytea")
						} else {
							c.note("non-empty arbitrary bytea")
						}
						if (s.digest[0] === 0) {
							c.note("leading zero sha256")
						}
						if (hasNonAscii(s.hmacKey) || hasNonAscii(s.identifier)) {
							c.note("non-ascii hmac input")
						}
					}

					const clone = yield* db
					const queries = yield* compiled
					const pg = yield* client(clone.member, clone.name)
					const write = yield* writeFunction(pg, root)
					const spec = yield* rowParamSpec(pg, write)
					const role = yield* readRole(pg, root)

					const modes = [
						{ mode: "hex", tenant: 1, zeroCastText: "\\x00" },
						{ mode: "escape", tenant: 2, zeroCastText: "\\000" }
					] as const

					for (const { mode, tenant, zeroCastText } of modes) {
						yield* query(pg, "BEGIN")
						yield* query(pg, `SET LOCAL bytea_output = '${mode}'`)

						const castProbe = yield* query(pg, "SELECT (E'\\\\x00'::bytea)::text")
						assert.deepEqual(
							castProbe,
							[zeroCastText],
							`bytea::text under bytea_output = '${mode}' reflects the session setting`
						)

						yield* query(pg, `SET LOCAL ROLE "${role}"`)
						yield* query(
							pg,
							`SELECT pg_catalog.set_config('grizzle_r.claims', '{"Session__tenant":"${tenant}"}', true)`
						)

						const rowSql = rowArraySql(
							spec,
							Arr.map(samples, (sample, index) => ({
								id: `${index + 1}::int8`,
								raw: sqlByteaLiteral(sample.raw),
								digest: sqlByteaLiteral(sample.digest),
								pkg: sqlByteaLiteral(sample.pkg),
								payload: sqlByteaLiteral(sample.payload),
								hmacKey: sqlTextLiteral(sample.hmacKey),
								identifier: sqlTextLiteral(sample.identifier)
							}))
						)
						yield* query(pg, `SELECT ${write}(${rowSql})`)

						const readRows = yield* queryRows(pg, queries.readHexSql, [])
						const expectedRows = Arr.map(samples, (sample, index) => {
							const rawHex = hexOfBytes(sample.raw)
							const digestHex = hexOfBytes(sample.digest)
							const pkgHex = hexOfBytes(sample.pkg)
							const payloadHex = hexOfBytes(sample.payload)
							const hmacHex = orderingHmacHex(sample.hmacKey, sample.pkg, sample.identifier)
							const byCol: Readonly<Record<string, string>> = {
								id: String(index + 1),
								compRawHex: rawHex,
								compDigestHex: digestHex,
								compPkgHex: pkgHex,
								compPayloadHex: payloadHex,
								compHmacHex: hmacHex,
								queryRawHex: rawHex,
								queryDigestHex: digestHex,
								queryPkgHex: pkgHex,
								queryPayloadHex: payloadHex,
								queryHmacHex: hmacHex,
								writeRawHex: rawHex,
								writeDigestHex: digestHex,
								writePkgHex: pkgHex,
								writePayloadHex: payloadHex,
								writeHmacHex: hmacHex
							}
							return Arr.map(queries.readHexColumns, (col) =>
								defined(byCol[col], `unexpected readHex column ${col}`)
							)
						})
						assertThat(
							Arr.map(readRows, (row) => Arr.join(row, "|")),
							multisetOf(Arr.map(expectedRows, (row) => Arr.join(row, "|"))),
							`computed, query and write-program g.hex values match Node hex under bytea_output = '${mode}'`
						)

						for (const [index, sample] of samples.entries()) {
							const digestHex = hexOfBytes(sample.digest)
							const rawHex = hexOfBytes(sample.raw)
							const matched = yield* queryRows(pg, queries.byHexSql, [digestHex, rawHex])
							const expectedMatched = Arr.flatMap(samples, (other, otherIndex) => {
								if (hexOfBytes(other.digest) !== digestHex || hexOfBytes(other.raw) !== rawHex) {
									return []
								}
								const byCol: Readonly<Record<string, string>> = {
									id: String(otherIndex + 1),
									hmacHex: orderingHmacHex(other.hmacKey, other.pkg, other.identifier)
								}
								return [
									Arr.map(queries.byHexColumns, (col) =>
										defined(byCol[col], `unexpected byHex column ${col}`)
									)
								]
							})
							assertThat(
								Arr.map(matched, (row) => Arr.join(row, "|")),
								multisetOf(Arr.map(expectedMatched, (row) => Arr.join(row, "|"))),
								`claim-bound byHex filter matches sample ${index + 1} under bytea_output = '${mode}'`
							)
						}

						yield* query(pg, "COMMIT")
					}
				})
			),
	oracle: {
		kind: "second-implementation",
		name: "Node's Buffer.from(bytes).toString('hex') and createHmac('sha256') over the same bytes"
	},
	kept: [],
	kills: []
})
