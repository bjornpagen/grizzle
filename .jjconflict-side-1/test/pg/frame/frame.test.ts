/**
 * A digest grizzle's SQL computes and one TypeScript computes over the same values agree byte for byte: Scalar.Sql's
 * framedSha256 over Scalar.Send's binary forms (each argument's form, its length as an 8-byte big-endian word first),
 * as the gate's build of compiler/ir/test/grizzle-frame-probes prints it (compiler/test/tests.list: built), run on stock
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

import { framed } from "@bjornpagen/grizzle-text/framing"
import { isArray, isObject, type Json, readJson } from "@bjornpagen/grizzle-text/json"
import { sha256 } from "@bjornpagen/grizzle-text/sha256"
import { assert } from "@bjornpagen/testing/assert"
import { array, bytes, constant, type Gen, int, string, unicodeScalar, weighted } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, Stream } from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"
import * as Pg from "pg"

/** The printer the Idris gate builds, run from the checkout under test. */
const printer = new URL("../../../compiler/test/build/tools/grizzle-frame-probes", import.meta.url).pathname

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

// -- The forms, as PostgreSQL's send functions define them ----------------------------------------------------------

/** `n` as `width` bytes, big-endian two's complement. */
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
const numericForm = (decimal: string): Uint8Array => {
	const negative = decimal.startsWith("-")
	const [whole = "0", fraction = ""] = (negative ? decimal.slice(1) : decimal).split(".")
	const trimmed = fraction.replace(/0+$/, "")
	const dscale = trimmed.length
	const intPart = whole.replace(/^0+/, "")
	const intGroups = intPart === "" ? [] : intPart.padStart(Math.ceil(intPart.length / 4) * 4, "0").match(/.{4}/g) ?? []
	const fracGroups = trimmed === "" ? [] : trimmed.padEnd(Math.ceil(trimmed.length / 4) * 4, "0").match(/.{4}/g) ?? []
	let groups = [...intGroups, ...fracGroups].map(Number)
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
	return Uint8Array.from([...head.flatMap((b) => [...b]), ...groups.flatMap((g) => [...bigEndian(BigInt(g), 2)])])
}

/** A generated value of one type: its SQL parameter text and its form's bytes. */
interface Value {
	readonly param: string
	readonly form: Uint8Array
}

const hex = (b: Uint8Array): string => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("")

const dayMillis = 86_400_000
const epoch2000 = Date.UTC(2000, 0, 1)

/** A date `days` after 2000-01-01, as PostgreSQL reads `YYYY-MM-DD`. */
const dateText = (days: number): string => new Date(epoch2000 + days * dayMillis).toISOString().slice(0, 10)

/** A timestamp `micros` after 2000-01-01 UTC, as PostgreSQL reads `YYYY-MM-DD HH:MM:SS.ffffff+00`. */
const timestampText = (micros: bigint): string => {
	const millis = micros / 1000n - (micros % 1000n < 0n ? 1n : 0n)
	const sub = micros - millis * 1000n
	const iso = new Date(epoch2000 + Number(millis)).toISOString()
	return `${iso.slice(0, 10)} ${iso.slice(11, 23)}${sub.toString().padStart(3, "0")}+00`
}

const int64 = (lo: bigint, hi: bigint): Gen<bigint> =>
	weighted([
		[1, constant(lo)],
		[1, constant(hi)],
		[6, (s) => BigInt(s.draw(int(-2_097_151, 2_097_151))) * 4_398_046_511_104n + BigInt(s.draw(int(0, 4_398_046_511_103)))]
	])

/** One generated value of each type name the printer writes. */
const valueGen = (type: string): Gen<Value> => {
	switch (type) {
		case "text":
			return (s) => {
				const t = s.draw(string(unicodeScalar, { min: 0, max: 12 })).replaceAll("\u0000", "a")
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
				const zeros = "0".repeat(s.draw(int(0, 3)))
				const text = `${sign}${whole}${fraction === "" && zeros === "" ? "" : `.${fraction}${zeros}`}`
				return { param: text, form: numericForm(text) }
			}
		case "uuid":
			return (s) => {
				const b = s.draw(bytes({ min: 16, max: 16 }))
				const h = hex(b)
				return {
					param: `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`,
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
				const micros = days * 86_400_000_000n + BigInt(s.draw(int(0, 86_399_999))) * 1000n + BigInt(s.draw(int(0, 999)))
				return { param: timestampText(micros), form: bigEndian(micros, 8) }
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
	"enum"
] as const

type Pool = Readonly<Record<string, ReadonlyArray<Value>>>

const poolGen: Gen<Pool> = (s) =>
	Object.fromEntries(Arr.map(typeNames, (t) => [t, s.draw(array(valueGen(t), { min: 8, max: 8 }))]))

const templateBudgetMillis = 30_000

/** An empty database: what the probes' setup installs into. */
const empty = Template.database({
	declaredIn: import.meta,
	name: "frame",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const superuser = (member: PgMember, database: string): Pg.ClientConfig => ({
	host: member.socket,
	port: member.port,
	user: bootstrapSuperuser(),
	database,
	types: { getTypeParser: () => (text: string) => text }
})

export const aDigestGrizzlesSqlComputesIsTypeScriptsOverTheSameValues = property.explore(poolGen, {
	needs: { db: Database.fresh(empty) },
	situations: [],
	check:
		({ db }) =>
		(pool: Pool) =>
			Effect.scoped(
				Effect.gen(function* () {
					const clone = yield* db
					const probes = yield* printed
					assert.ok(probes.cases.length > 0, "the frame printer printed no case")
					const client = yield* Effect.acquireRelease(
						Effect.promise(() => {
							const c = new Pg.Client(superuser(clone.member, clone.name))
							return c.connect().then(() => c)
						}),
						(c) => Effect.promise(() => c.end())
					)
					for (const sql of probes.setup) {
						yield* Effect.promise(() => client.query(sql))
					}
					for (const c of probes.cases) {
						const values = Arr.map(c.types, (t, i) => {
							const of = pool[t]
							assert.ok(of !== undefined, `no values of ${t}`)
							const v = of[i % of.length]
							assert.ok(v !== undefined, `no value ${String(i)} of ${t}`)
							return v
						})
						const result = yield* Effect.promise(() =>
							client.query({ text: c.sql, values: Arr.map(values, (v) => v.param), rowMode: "array" })
						)
						const row: ReadonlyArray<unknown> | undefined = result.rows[0]
						const want = hex(sha256(framed(Arr.map(values, (v) => v.form))))
						assert.equal(
							row?.[0],
							want,
							`(${c.types.join(", ")}) over ${values.map((v) => JSON.stringify(v.param)).join(", ")}`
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
