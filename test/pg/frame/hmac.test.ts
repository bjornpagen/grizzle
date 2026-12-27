/**
 * HMAC-SHA256 grizzle's SQL computes (Scalar.Sql's hmacSql over PostgreSQL's own sha256, no extension) is RFC 2104's,
 * byte for byte: Node's createHmac("sha256") over the same bytes, as the gate's build of
 * grizzle-digest-probes prints it (compiler/test/tests.list: built), run on stock PostgreSQL 19.
 *
 * - Property: over generated keys and messages of every input type (bytes of 0 to 200, so keys shorter than, as long as
 *   and longer than SHA-256's 64-byte block; sha256s; texts of any Unicode scalar, whose bytes are their UTF-8), each
 *   printed case's HMAC is createHmac's. Oracle: a second implementation, Node's crypto.
 * - Known answers: RFC 4231's test cases 1 to 7 (case 5 truncated to its 128 bits, as RFC 4231 states it), and the
 *   ledger's two ordering ranks qti-pie pins (packages/plate/src/digest.test.ts: a decision seed's key over `ordering`
 *   ␟ a package's hex ␟ an identifier, one non-ASCII), each held equal in PostgreSQL and in createHmac.
 *
 * Features: a key of no byte, of exactly a block, longer than a block (hashed first); a message of no byte; text and
 * bytes on either side.
 */

import { isArray, isObject, type Json, readJson } from "@bjornpagen/grizzle-text/json"
import { assert } from "@bjornpagen/testing/assert"
import {
	bytes,
	constant,
	type Gen,
	int,
	string,
	unicodeScalar,
	weighted
} from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { type Need, property } from "@bjornpagen/testing/property"
import {
	Database,
	type PgMember,
	Template,
	type TemplateDatabase
} from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, Record as Rec, Stream, String as Str } from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"
import * as Pg from "pg"

/** The printer the Idris gate builds, run from the checkout under test. */
const printer = new URL("../../../compiler/test/build/tools/grizzle-digest-probes", import.meta.url)
	.pathname

/** One printed case: its key's and its message's input types and the SELECT of their HMAC as hex over $1, $2. */
interface HmacCase {
	readonly key: string
	readonly message: string
	readonly sql: string
}

const textOf = (value: Json, key: string): string => {
	const found = isObject(value) ? value.members.get(key) : undefined
	assert.ok(typeof found === "string", `the digest printer wrote ${key} as no text`)
	return found
}

/** The probes as the printer of the checkout under test prints them: the setup (the internals schema and the UTF-8
 * helper), then every HMAC case. */
const printed: Effect.Effect<
	{ readonly setup: ReadonlyArray<string>; readonly cases: ReadonlyArray<HmacCase> },
	never,
	ChildProcessSpawner.ChildProcessSpawner
> = Effect.scoped(
	Effect.gen(function* () {
		const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
		const handle = yield* Effect.orDie(spawner.spawn(ChildProcess.make(printer, [], { env: {} })))
		const [stdout, status] = yield* Effect.orDie(
			Effect.all([handle.stdout.pipe(Stream.decodeText, Stream.mkString), handle.exitCode], {
				concurrency: "unbounded"
			})
		)
		assert.equal(Number(status), 0, `${printer} ended with status ${String(status)}`)
		const read = readJson(stdout)
		assert.ok(read.tag === "Read", `${printer} printed no JSON`)
		const cases = isObject(read.value) ? read.value.members.get("hmac") : undefined
		assert.ok(cases !== undefined && isArray(cases), `${printer} printed no HMAC cases`)
		const setup = isObject(read.value) ? read.value.members.get("setup") : undefined
		assert.ok(setup !== undefined && isArray(setup), `${printer} printed no setup`)
		return {
			setup: Arr.map(setup.items, (s) => {
				assert.ok(typeof s === "string", "a setup statement is no text")
				return s
			}),
			cases: Arr.map(cases.items, (c) => ({
				key: textOf(c, "key"),
				message: textOf(c, "message"),
				sql: textOf(c, "sql")
			}))
		}
	})
)

const hex = (b: Uint8Array): string =>
	Arr.join(
		Arr.map(Arr.fromIterable(b), (x) => Str.padStart(2, "0")(x.toString(16))),
		""
	)

const utf8 = (text: string): Uint8Array => new TextEncoder().encode(text)

/** A value of one input type: its SQL parameter text and its bytes. */
interface Input {
	readonly type: "bytea" | "sha256" | "text"
	readonly param: string
	readonly bytes: Uint8Array
}

const byteaOf = (b: Uint8Array): Input => ({ type: "bytea", param: `\\x${hex(b)}`, bytes: b })
const textInput = (t: string): Input => ({ type: "text", param: t, bytes: utf8(t) })

const inputGen = (type: string): Gen<Input> => {
	switch (type) {
		case "bytea":
			return (s) =>
				byteaOf(
					s.draw(
						weighted([
							[1, constant(new Uint8Array(0))],
							[1, bytes({ min: 64, max: 64 })],
							[1, bytes({ min: 65, max: 200 })],
							[5, bytes({ min: 0, max: 200 })]
						])
					)
				)
		case "sha256":
			return (s) => {
				const b = s.draw(bytes({ min: 32, max: 32 }))
				return { type: "sha256", param: `\\x${hex(b)}`, bytes: b }
			}
		case "text":
			return (s) =>
				textInput(
					Str.replaceAll(
						"\u0000",
						"a"
					)(s.draw(string(unicodeScalar, { min: 0, max: s.draw(int(0, 80)) })))
				)
		default:
			return () => {
				assert.fail(`the digest printer names an input type no value is written for here: ${type}`)
			}
	}
}

/** A key and a message of each input type. */
interface Pool {
	readonly keys: Readonly<Record<string, Input>>
	readonly messages: Readonly<Record<string, Input>>
}

const inputTypes = ["bytea", "sha256", "text"] as const

const poolGen: Gen<Pool> = (s) => ({
	keys: Rec.fromEntries(Arr.map(inputTypes, (t) => [t, s.draw(inputGen(t))] as const)),
	messages: Rec.fromEntries(Arr.map(inputTypes, (t) => [t, s.draw(inputGen(t))] as const))
})

/** node:crypto, the platform's OpenSSL. */
const nodeCrypto = process.getBuiltinModule("node:crypto")

/** node:crypto's HMAC-SHA256 of `message` under `key`, in hex: Node's createHmac. */
const nodeHmac = (key: Uint8Array, message: Uint8Array): string =>
	nodeCrypto.createHmac("sha256", key).update(message).digest("hex")

/** A known answer: a key, a message and the HMAC's leading bytes as hex (all of it but for RFC 4231's case 5). */
interface KnownAnswer {
	readonly name: string
	readonly key: Input
	readonly message: Input
	readonly hmac: string
}

const filled = (byte: number, n: number): Uint8Array => new Uint8Array(n).fill(byte)

const knownAnswers: ReadonlyArray<KnownAnswer> = [
	{
		name: "RFC 4231 case 1",
		key: byteaOf(filled(0x0b, 20)),
		message: textInput("Hi There"),
		hmac: "b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7"
	},
	{
		name: "RFC 4231 case 2",
		key: textInput("Jefe"),
		message: textInput("what do ya want for nothing?"),
		hmac: "5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843"
	},
	{
		name: "RFC 4231 case 3",
		key: byteaOf(filled(0xaa, 20)),
		message: byteaOf(filled(0xdd, 50)),
		hmac: "773ea91e36800e46854db8ebd09181a72959098b3ef8c122d9635514ced565fe"
	},
	{
		name: "RFC 4231 case 4",
		key: byteaOf(Uint8Array.from({ length: 25 }, (_, i) => i + 1)),
		message: byteaOf(filled(0xcd, 50)),
		hmac: "82558a389a443c0ea4cc819899f2083a85f0faa3e578f8077a2e3ff46729665b"
	},
	{
		name: "RFC 4231 case 5 (its 128 bits)",
		key: byteaOf(filled(0x0c, 20)),
		message: textInput("Test With Truncation"),
		hmac: "a3b6167473100ee06e0c796c2955552b"
	},
	{
		name: "RFC 4231 case 6",
		key: byteaOf(filled(0xaa, 131)),
		message: textInput("Test Using Larger Than Block-Size Key - Hash Key First"),
		hmac: "60e431591ee0b67f0d8a26aacbf5b77f8e0bc6213728c5140546040f0ee37f54"
	},
	{
		name: "RFC 4231 case 7",
		key: byteaOf(filled(0xaa, 131)),
		message: textInput(
			"This is a test using a larger than block-size key and a larger than block-size data. The key needs to be hashed before being used by the HMAC algorithm."
		),
		hmac: "9b09ffa71b942fcb27635fbcd5b0e944bfdc63644f0713938a7f51535c3a35e2"
	},
	{
		name: "qti-pie's ledger ordering rank",
		key: textInput("00000000-0000-4000-8000-000000000001"),
		message: textInput(Arr.join(["ordering", Str.repeat(32)("ab"), "item-1"], "\u001f")),
		hmac: "0c7d350e860f8b9106c5115268569abd4298ed85154deebfd1a3bc72a3131546"
	},
	{
		name: "qti-pie's ledger ordering rank of a non-ASCII identifier",
		key: textInput("7f3c2a10-5b6e-4d8f-9a21-c4e5f6a7b8c9"),
		message: textInput(
			Arr.join(["ordering", Str.repeat(4)("0123456789abcdef"), "choice_été"], "\u001f")
		),
		hmac: "18db959d4dbdd828a1e27aca52971e3967d96f04c204920014fa34755650e5f1"
	}
]

const templateBudgetMillis = 30_000

/**
 * The CPU a worker may spend running the digest probe printer once per worker.
 *
 * @limitKind measured
 * @owner the HMAC probe test (test/pg/frame/hmac.test.ts)
 * @unit milliseconds of CPU
 * @scope one `grizzle-digest-probes` invocation per worker
 * @evidence cold Chez Scheme probe binary run takes ~230 ms CPU on metis-box; 10_000 ms leaves >40x headroom
 * @observed 2026-12-26
 * @environment metis-box, arm64 Linux, stock Idris 2 on Chez Scheme
 * @decision 10_000 ms bounds a hung printer while never tripping under load
 * @revalidate if the probe binary startup cost changes materially
 */
const probeNeedBudgetMillis = 10_000

/** Worker-scoped cached output of `grizzle-digest-probes` so the binary runs once per worker, not once per case. */
const hmacProbes: Need<{
	readonly setup: ReadonlyArray<string>
	readonly cases: ReadonlyArray<HmacCase>
}> = {
	key: "grizzle.test.frame.hmac-probes",
	budget: probeNeedBudgetMillis,
	runNeeds: [],
	open: Effect.map(printed, (probes) => Effect.succeed(probes))
}

const superuser = (member: PgMember, database: string): Pg.ClientConfig => ({
	host: member.socket,
	port: member.port,
	user: bootstrapSuperuser(),
	database,
	types: { getTypeParser: () => (text: string) => text }
})

/** A database with the digest probes' setup DDL already installed once per cluster member. */
const installed = Template.database({
	declaredIn: import.meta,
	name: "hmac",
	content: "digest probes setup installed",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: (target: TemplateDatabase) =>
		Effect.gen(function* () {
			const { setup } = yield* printed
			yield* Effect.acquireUseRelease(
				Effect.promise(() => {
					const c = new Pg.Client(superuser(target.member, target.name))
					return c.connect().then(() => c)
				}),
				(client) =>
					Effect.forEach(setup, (sql) => Effect.promise(() => client.query(sql)), {
						discard: true
					}),
				(client) => Effect.promise(() => client.end())
			)
		})
})

export const anHmacGrizzlesSqlComputesIsCreateHmacs = property.explore(poolGen, {
	needs: { db: Database.fresh(installed), probes: hmacProbes },
	situations: [],
	check:
		({ db, probes }) =>
		(pool: Pool) =>
			Effect.scoped(
				Effect.gen(function* () {
					const clone = yield* db
					const { cases } = yield* probes
					assert.equal(
						cases.length,
						9,
						"the digest printer printed an HMAC case per pair of input types"
					)
					const client = yield* Effect.acquireRelease(
						Effect.promise(() => {
							const c = new Pg.Client(superuser(clone.member, clone.name))
							return c.connect().then(() => c)
						}),
						(c) => Effect.promise(() => c.end())
					)
					const run = (c: HmacCase, key: Input, message: Input) =>
						Effect.promise(() =>
							client.query({ text: c.sql, values: [key.param, message.param], rowMode: "array" })
						).pipe(
							Effect.map((result) => {
								const row: ReadonlyArray<unknown> | undefined = result.rows[0]
								return row?.[0]
							})
						)
					const caseOf = (key: Input, message: Input): HmacCase => {
						const found = Arr.findFirst(
							cases,
							(c) => c.key === key.type && c.message === message.type
						)
						assert.ok(found._tag === "Some", `no HMAC case of ${key.type} and ${message.type}`)
						return found.value
					}
					for (const known of knownAnswers) {
						const node = nodeHmac(known.key.bytes, known.message.bytes)
						assert.ok(Str.startsWith(known.hmac)(node), `${known.name}: createHmac gives ${node}`)
						const got = yield* run(caseOf(known.key, known.message), known.key, known.message)
						assert.equal(got, node, `${known.name} in PostgreSQL`)
					}
					for (const c of cases) {
						const key = pool.keys[c.key]
						const message = pool.messages[c.message]
						assert.ok(
							key !== undefined && message !== undefined,
							`no input of ${c.key} or ${c.message}`
						)
						const got = yield* run(c, key, message)
						assert.equal(
							got,
							nodeHmac(key.bytes, message.bytes),
							`hmac(${c.key} '${key.param}', ${c.message} '${message.param}')`
						)
					}
				})
			),
	oracle: {
		kind: "second-implementation",
		name: "Node's createHmac('sha256') over the same bytes"
	},
	kept: [],
	kills: [
		{
			file: "compiler/src/Grizzle/Scalar/Sql.idr",
			original: "inner = cat FnSha256 [EBinOp OpConcat (xored kb 0x3636363636363636) message] in",
			replacement:
				"inner = cat FnSha256 [EBinOp OpConcat (xored kb 0x3636363636363637) message] in",
			why: "The inner pad is not 0x36 repeated, so no HMAC is RFC 2104's."
		},
		{
			file: "compiler/src/Grizzle/Scalar/Sql.idr",
			original:
				"let short = ECase ((EBinOp OpGt (cat FnOctetLength [key]) (int (natToInteger block)), cat FnSha256 [key]) ::: []) key in",
			replacement: "let short = key in",
			why: "A key longer than the block is truncated where RFC 2104 hashes it first: RFC 4231 case 6 differs."
		}
	]
})
