/**
 * A digest grizzle's SQL computes and one TypeScript computes over the same values agree byte for byte: Scalar.Sql's
 * framedSha256 over Scalar.Send's binary forms (each argument's form, its length as an 8-byte big-endian word first),
 * as the gate's build of grizzle-frame-probes prints it (compiler/test/tests.list: built), run on stock
 * PostgreSQL 19, against packages/text's `framed` and sha256 over the same values' forms written here from the forms'
 * definitions (PostgreSQL's send functions: big-endian two's complement integers, a date's days and a timestamp's
 * microseconds since 2000-01-01, numeric_send of the trimmed value, a uuid's 16 bytes, a text's UTF-8 bytes).
 *
 * - Property: over generated values of every type with a form (texts of any Unicode scalar, bytes, sha256s, booleans,
 *   integers at their widths' ends, naturals, numerics with trailing fraction zeros, uuids, dates, timestamps, and
 *   enumeration codes), each printed case's digest is TypeScript's. Oracle: a second implementation, framed and sha256
 *   over the forms as PostgreSQL's send functions define them.
 *
 * Features: each type alone, several types in one digest, the empty text and the empty bytes, a numeric whose fraction
 * ends in zeros.
 */

import { wire } from "@bjornpagen/grizzle-run"
import { framed } from "@bjornpagen/grizzle-text/framing"
import { isArray, isObject, type Json, readJson } from "@bjornpagen/grizzle-text/json"
import { sha256 } from "@bjornpagen/grizzle-text/sha256"
import { assert } from "@bjornpagen/testing/assert"
import {
	array,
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
import { regex } from "arkregex"
import {
	Array as Arr,
	DateTime,
	Effect,
	Number as Num,
	Option,
	Record as Rec,
	Stream,
	String as Str
} from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"
import * as Pg from "pg"

/** The printer the Idris gate builds, run from the checkout under test. */
const printer = new URL("../../../compiler/test/build/tools/grizzle-frame-probes", import.meta.url)
	.pathname

/** One printed case: its argument types, in order, and the SELECT of their digest as hex over $1..$n. */
interface FrameCase {
	readonly types: ReadonlyArray<string>
	readonly sql: string
}

const textOf = (value: Json, key: string): string => {
	const found = isObject(value) ? value.members.get(key) : undefined
	assert.ok(typeof found === "string", `the frame printer wrote ${key} as no text`)
	return found
}

const textsOf = (value: Json, key: string): ReadonlyArray<string> => {
	const found = isObject(value) ? value.members.get(key) : undefined
	assert.ok(found !== undefined && isArray(found), `the frame printer wrote ${key} as no list`)
	return Arr.map(found.items, (item) => {
		assert.ok(typeof item === "string", `the frame printer wrote an item of ${key} as no text`)
		return item
	})
}

/** The probes as the printer of the checkout under test prints them: the setup, then every case. */
const printed: Effect.Effect<
	{ readonly setup: ReadonlyArray<string>; readonly cases: ReadonlyArray<FrameCase> },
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
		const value = read.value
		const cases = isObject(value) ? value.members.get("cases") : undefined
		assert.ok(cases !== undefined && isArray(cases), `${printer} printed no cases`)
		return {
			setup: textsOf(value, "setup"),
			cases: Arr.map(cases.items, (c) => ({ types: textsOf(c, "types"), sql: textOf(c, "sql") }))
		}
	})
)

/** A decimal's base-10000 digit groups, four decimal digits each. */
const FOUR_DIGITS = regex(".{4}", "g")

/** A fraction's trailing zeros, which trim_scale drops. */
const TRAILING_ZEROS = regex("0+$")

/** An integer part's leading zeros. */
const LEADING_ZEROS = regex("^0+")

/** `n` as `width` bytes, big-endian two's complement: the form of PostgreSQL's intNsend. */
const bigEndian = (n: bigint, width: number): Uint8Array => {
	const out = new Uint8Array(width)
	let v = BigInt.asUintN(width * 8, n)
	for (let i = width - 1; i >= 0; i--) {
		out[i] = Number(v & 0xffn)
		v >>= 8n
	}
	return out
}

/** A decimal's numeric_send form after trim_scale: ndigits, weight, sign and dscale as int2s, then its base-10000 digits. */
const fours = (digits: string): ReadonlyArray<string> =>
	Option.match(Str.match(FOUR_DIGITS)(digits), {
		onNone: () => [],
		onSome: (m) => Arr.fromIterable(m)
	})

const numericForm = (decimal: string): Uint8Array => {
	const negative = Str.startsWith("-")(decimal)
	const [whole, fraction = ""] = Str.split(".")(negative ? Str.slice(1)(decimal) : decimal)
	const trimmed = Str.replace(TRAILING_ZEROS, "")(fraction)
	const dscale = trimmed.length
	const intPart = Str.replace(LEADING_ZEROS, "")(whole)
	const intGroups =
		intPart === "" ? [] : fours(Str.padStart(Math.ceil(intPart.length / 4) * 4, "0")(intPart))
	const fracGroups =
		trimmed === "" ? [] : fours(Str.padEnd(Math.ceil(trimmed.length / 4) * 4, "0")(trimmed))
	let groups = Arr.map([...intGroups, ...fracGroups], Number)
	let weight = intGroups.length - 1
	while (groups.length > 0 && groups[0] === 0) {
		groups = groups.slice(1)
		weight--
	}
	while (groups.length > 0 && groups[groups.length - 1] === 0) {
		groups = groups.slice(0, -1)
	}
	const zero = groups.length === 0
	const head = [
		bigEndian(BigInt(groups.length), 2),
		bigEndian(BigInt(zero ? 0 : weight), 2),
		bigEndian(zero || !negative ? 0n : 0x4000n, 2),
		bigEndian(BigInt(dscale), 2)
	]
	return Uint8Array.from([
		...Arr.flatMap(head, (b) => Arr.fromIterable(b)),
		...Arr.flatMap(groups, (g) => Arr.fromIterable(bigEndian(BigInt(g), 2)))
	])
}

/** A generated value of one type: its SQL parameter text and its form's bytes. */
interface Value {
	readonly param: string
	readonly form: Uint8Array
}

const hex = (b: Uint8Array): string =>
	Arr.join(
		Arr.map(Arr.fromIterable(b), (x) => Str.padStart(2, "0")(x.toString(16))),
		""
	)

const dayMillis = 86_400_000
const epoch2000 = 946_684_800_000

const isoAt = (millis: number): string => DateTime.formatIso(DateTime.makeUnsafe(millis))

/** A date `days` after 2000-01-01, as PostgreSQL reads `YYYY-MM-DD`. */
const dateText = (days: number): string => Str.slice(0, 10)(isoAt(epoch2000 + days * dayMillis))

/** A timestamp `micros` after 2000-01-01 UTC, as PostgreSQL reads `YYYY-MM-DD HH:MM:SS.ffffff+00`. */
const timestampText = (micros: bigint): string => {
	const millis = micros / 1000n - (micros % 1000n < 0n ? 1n : 0n)
	const sub = micros - millis * 1000n
	const iso = isoAt(epoch2000 + Number(millis))
	return `${Str.slice(0, 10)(iso)} ${Str.slice(11, 23)(iso)}${Str.padStart(3, "0")(sub.toString())}+00`
}

const int64 = (lo: bigint, hi: bigint): Gen<bigint> =>
	weighted([
		[1, constant(lo)],
		[1, constant(hi)],
		[
			6,
			(s) =>
				BigInt(s.draw(int(-2_097_151, 2_097_151))) * 4_398_046_511_104n +
				BigInt(s.draw(int(0, 4_398_046_511_103)))
		]
	])

/** One generated value of each type name the printer writes. */
const valueGen = (type: string): Gen<Value> => {
	switch (type) {
		case "text":
			return (s) => {
				const t = Str.replaceAll("\u0000", "a")(s.draw(string(unicodeScalar, { min: 0, max: 12 })))
				return { param: t, form: new TextEncoder().encode(t) }
			}
		case "bytea":
			return (s) => {
				const b = s.draw(bytes({ min: 0, max: 40 }))
				return { param: `\\x${hex(b)}`, form: b }
			}
		case "sha256":
			return (s) => {
				const b = s.draw(bytes({ min: 32, max: 32 }))
				return { param: `\\x${hex(b)}`, form: b }
			}
		case "bool":
			return (s) => {
				const v = s.draw(int(0, 1)) === 1
				return { param: v ? "t" : "f", form: Uint8Array.of(v ? 1 : 0) }
			}
		case "int2":
			return (s) => {
				const v = BigInt(s.draw(int(-32_768, 32_767)))
				return { param: v.toString(), form: bigEndian(v, 2) }
			}
		case "enum":
			return (s) => {
				const v = BigInt(s.draw(int(0, 32_767)))
				return { param: v.toString(), form: bigEndian(v, 2) }
			}
		case "set":
			return (s) => {
				const raw = s.draw(array(int(0, 32_767), { min: 0, max: 8 }))
				const sorted = Arr.dedupe(Arr.sort(raw, Num.Order))
				const bytes = Uint8Array.from(
					Arr.flatMap(sorted, (v) => Arr.fromIterable(bigEndian(BigInt(v), 2)))
				)
				return { param: `{${Arr.join(Arr.map(sorted, String), ",")}}`, form: bytes }
			}
		case "int4":
			return (s) => {
				const v = BigInt(s.draw(int(-2_147_483_648, 2_147_483_647)))
				return { param: v.toString(), form: bigEndian(v, 4) }
			}
		case "int8":
			return (s) => {
				const v = s.draw(int64(-9_223_372_036_854_775_808n, 9_223_372_036_854_775_807n))
				return { param: v.toString(), form: bigEndian(v, 8) }
			}
		case "natural":
			return (s) => {
				const v = s.draw(int64(0n, 9_223_372_036_854_775_807n))
				const n = v < 0n ? -v - 1n : v
				return { param: n.toString(), form: bigEndian(n, 8) }
			}
		case "numeric":
			return (s) => {
				const sign = s.draw(int(0, 1)) === 1 ? "-" : ""
				const whole = s.draw(string((t) => String(t.draw(int(0, 9))), { min: 1, max: 14 }))
				const fraction = s.draw(string((t) => String(t.draw(int(0, 9))), { min: 0, max: 10 }))
				const zeros = Str.repeat(s.draw(int(0, 3)))("0")
				const text = `${sign}${whole}${fraction === "" && zeros === "" ? "" : `.${fraction}${zeros}`}`
				return { param: text, form: numericForm(text) }
			}
		case "uuid":
			return (s) => {
				const b = s.draw(bytes({ min: 16, max: 16 }))
				const h = hex(b)
				return {
					param: `${Str.slice(0, 8)(h)}-${Str.slice(8, 12)(h)}-${Str.slice(12, 16)(h)}-${Str.slice(16, 20)(h)}-${Str.slice(20)(h)}`,
					form: b
				}
			}
		case "date":
			return (s) => {
				const days = s.draw(int(-730_119, 2_921_939))
				return { param: dateText(days), form: bigEndian(BigInt(days), 4) }
			}
		case "timestamptz":
			return (s) => {
				const days = BigInt(s.draw(int(-730_119, 2_921_938)))
				const micros =
					days * 86_400_000_000n +
					BigInt(s.draw(int(0, 86_399_999))) * 1000n +
					BigInt(s.draw(int(0, 999)))
				return { param: timestampText(micros), form: bigEndian(micros, 8) }
			}
		case "inet":
			return (s) => {
				const v6 = s.draw(int(0, 1)) === 1
				if (!v6) {
					const octets = [
						s.draw(int(0, 255)),
						s.draw(int(0, 255)),
						s.draw(int(0, 255)),
						s.draw(int(0, 255))
					]
					const addr = Arr.join(Arr.map(octets, String), ".")
					const bare = s.draw(int(0, 2)) === 0
					const text = bare ? addr : `${addr}/${String(s.draw(int(0, 32)))}`
					return { param: text, form: wire.writeInet(text) }
				}
				const groups = Array.from({ length: 8 }, () => s.draw(int(0, 0xffff)).toString(16))
				const addr = Arr.join(groups, ":")
				const bare = s.draw(int(0, 2)) === 0
				const text = bare ? addr : `${addr}/${String(s.draw(int(0, 128)))}`
				return { param: text, form: wire.writeInet(text) }
			}
		case "cidr":
			return (s) => {
				const v6 = s.draw(int(0, 1)) === 1
				if (!v6) {
					const bits = s.draw(int(0, 32))
					const raw = [
						s.draw(int(0, 255)),
						s.draw(int(0, 255)),
						s.draw(int(0, 255)),
						s.draw(int(0, 255))
					]
					const masked = Arr.map(raw, (o, i) => {
						const kept = Num.clamp(bits - i * 8, { minimum: 0, maximum: 8 })
						return kept === 0 ? 0 : o & ((0xff << (8 - kept)) & 0xff)
					})
					const text = `${Arr.join(Arr.map(masked, String), ".")}/${String(bits)}`
					return { param: text, form: wire.writeCidr(text) }
				}
				const bits = s.draw(int(0, 128))
				const rawBytes = Array.from({ length: 16 }, () => s.draw(int(0, 255)))
				const maskedBytes = Arr.map(rawBytes, (b, i) => {
					const kept = Num.clamp(bits - i * 8, { minimum: 0, maximum: 8 })
					return kept === 0 ? 0 : b & ((0xff << (8 - kept)) & 0xff)
				})
				const groups = Array.from({ length: 8 }, (_, i) =>
					(((maskedBytes[i * 2] ?? 0) << 8) | (maskedBytes[i * 2 + 1] ?? 0)).toString(16)
				)
				const text = `${Arr.join(groups, ":")}/${String(bits)}`
				return { param: text, form: wire.writeCidr(text) }
			}
		default:
			return () => {
				assert.fail(`the frame printer names a type no form is written for here: ${type}`)
			}
	}
}

/** The types the printer names, each generated several times so a case of one type twice reads two values. */
const typeNames = [
	"text",
	"bytea",
	"sha256",
	"bool",
	"int2",
	"int4",
	"int8",
	"natural",
	"numeric",
	"uuid",
	"date",
	"timestamptz",
	"inet",
	"cidr",
	"enum",
	"set"
] as const

type Pool = Readonly<Record<string, ReadonlyArray<Value>>>

const poolGen: Gen<Pool> = (s) =>
	Rec.fromEntries(
		Arr.map(typeNames, (t) => [t, s.draw(array(valueGen(t), { min: 8, max: 8 }))] as const)
	)

const templateBudgetMillis = 30_000

/**
 * The CPU a worker may spend running the frame probe printer once per worker.
 *
 * @limitKind measured
 * @owner the frame probe test (test/pg/frame/frame.test.ts)
 * @unit milliseconds of CPU
 * @scope one `grizzle-frame-probes` invocation per worker
 * @evidence cold Chez Scheme probe binary run takes ~230 ms CPU on metis-box; 10_000 ms leaves >40x headroom
 * @observed 2026-12-26
 * @environment metis-box, arm64 Linux, stock Idris 2 on Chez Scheme
 * @decision 10_000 ms bounds a hung printer while never tripping under load
 * @revalidate if the probe binary startup cost changes materially
 */
const probeNeedBudgetMillis = 10_000

/** Worker-scoped cached output of `grizzle-frame-probes` so the binary runs once per worker, not once per case. */
const frameProbes: Need<{
	readonly setup: ReadonlyArray<string>
	readonly cases: ReadonlyArray<FrameCase>
}> = {
	key: "grizzle.test.frame.frame-probes",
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

/** A database with the frame probes' setup DDL already installed once per cluster member. */
const installed = Template.database({
	declaredIn: import.meta,
	name: "frame",
	content: "frame probes setup installed",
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

export const aDigestGrizzlesSqlComputesIsTypeScriptsOverTheSameValues = property.explore(poolGen, {
	needs: { db: Database.fresh(installed), probes: frameProbes },
	situations: [],
	check:
		({ db, probes: probesNeed }) =>
		(pool: Pool) =>
			Effect.scoped(
				Effect.gen(function* () {
					const clone = yield* db
					const probes = yield* probesNeed
					assert.ok(probes.cases.length > 0, "the frame printer printed no case")
					const client = yield* Effect.acquireRelease(
						Effect.promise(() => {
							const c = new Pg.Client(superuser(clone.member, clone.name))
							return c.connect().then(() => c)
						}),
						(c) => Effect.promise(() => c.end())
					)
					for (const c of probes.cases) {
						const values = Arr.map(c.types, (t, i) => {
							const of = pool[t]
							assert.ok(of !== undefined, `no values of ${t}`)
							const v = of[i % of.length]
							assert.ok(v !== undefined, `no value ${String(i)} of ${t}`)
							return v
						})
						const result = yield* Effect.promise(() =>
							client.query({
								text: c.sql,
								values: Arr.map(values, (v) => v.param),
								rowMode: "array"
							})
						)
						const row: ReadonlyArray<unknown> | undefined = result.rows[0]
						const want = hex(sha256(framed(Arr.map(values, (v) => v.form))))
						assert.equal(
							row?.[0],
							want,
							`(${Arr.join(c.types, ", ")}) over ${Arr.join(
								Arr.map(values, (v) => `'${v.param}'`),
								", "
							)}`
						)
					}
				})
			),
	oracle: {
		kind: "second-implementation",
		name: "packages/text's framed and sha256 over the forms PostgreSQL's send functions define"
	},
	kept: [],
	kills: [
		{
			file: "packages/text/src/framing.ts",
			original: "const lengthBytes = 8",
			replacement: "const lengthBytes = 4",
			why: "A field's length is written in 4 bytes where grizzle's SQL writes int8send's 8, so no digest agrees."
		}
	]
})
