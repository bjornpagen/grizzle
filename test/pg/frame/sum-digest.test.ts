/**
 * A sum's digest grizzle's SQL computes is the identity image grizzle v1's Variant.digest computed, byte for byte, so a
 * digest a v1 installation stored stays one value's across the crossing: Scalar.Sql's image of FnSumDigest
 * (Scalar.Image's table), as the gate's build of grizzle-digest-probes prints it (compiler/test/
 * tests.list: built), run on stock PostgreSQL 19, against v1's image written here from v1's table
 * (packages/engine/src/scalar/variant-digest.ts at grizzle v1): the SHA-256 of the arm's handle's SHA-256, then each
 * field's image in declared order.
 *
 * - Property: over generated values of every field type an arm holds (booleans, integers at their widths' ends,
 *   floats with -0, NaN, the infinities and subnormals, numerics with trailing fraction zeros at no typmod and at
 *   numeric(12, 4), texts of any Unicode scalar, sha256s, uuids, dates, inets and cidrs, an enumeration's handle and a set of
 *   its handles), each arm's digest is v1's. Oracle: a second implementation, v1's table
 *   over the values. The probes' codebook gives handles codes unlike their positions, so an image of codes fails.
 *
 * Features: each image of the table, a fieldless arm (its handle's digest alone), several fields in one arm, the empty
 * set and the empty text, -0 apart from 0, every NaN one.
 */

import { isArray, isNumber, isObject, type Json, readJson } from "@bjornpagen/grizzle-text/json"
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
	Order,
	Record as Rec,
	Stream,
	String as Str
} from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"
import * as Pg from "pg"

/** The printer the Idris gate builds, run from the checkout under test. */
const printer = new URL("../../../compiler/test/build/tools/grizzle-digest-probes", import.meta.url)
	.pathname

/** One printed case: an arm, its fields' types in order, and the SELECT of its cell's digest as hex over $1..$n. */
interface ImageCase {
	readonly arm: string
	readonly types: ReadonlyArray<string>
	readonly sql: string
}

const textOf = (value: Json, key: string): string => {
	const found = isObject(value) ? value.members.get(key) : undefined
	assert.ok(typeof found === "string", `the image printer wrote ${key} as no text`)
	return found
}

const textsOf = (value: Json, key: string): ReadonlyArray<string> => {
	const found = isObject(value) ? value.members.get(key) : undefined
	assert.ok(found !== undefined && isArray(found), `the image printer wrote ${key} as no list`)
	return Arr.map(found.items, (item) => {
		assert.ok(typeof item === "string", `the image printer wrote an item of ${key} as no text`)
		return item
	})
}

/** The probes as the printer of the checkout under test prints them: the setup, the colours' codes, every case. */
const printed: Effect.Effect<
	{
		readonly setup: ReadonlyArray<string>
		readonly colours: Readonly<Record<string, number>>
		readonly cases: ReadonlyArray<ImageCase>
	},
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
		const codes = isObject(value) ? value.members.get("colours") : undefined
		assert.ok(codes !== undefined && isObject(codes), `${printer} printed no colours`)
		return {
			setup: textsOf(value, "setup"),
			colours: Rec.fromEntries(
				Arr.map(Arr.fromIterable(codes.members), ([h, c]) => {
					assert.ok(isNumber(c), `colour ${h}'s code is no number`)
					return [h, Number(c.text)] as const
				})
			),
			cases: Arr.map(cases.items, (c) => ({
				arm: textOf(c, "arm"),
				types: textsOf(c, "types"),
				sql: textOf(c, "sql")
			}))
		}
	})
)

/** A fraction's trailing zeros, which trim_scale drops. */
const TRAILING_ZEROS = regex("0+$")

/** An integer part's leading zeros. */
const LEADING_ZEROS = regex("^0+")

const utf8 = (text: string): Uint8Array => new TextEncoder().encode(text)

/**
 * A text's image, and a handle's: the SHA-256 of its UTF-8, as v1's identity image takes it
 * (packages/engine/src/scalar/variant-digest.ts at grizzle v1).
 */
const textImage = (text: string): Uint8Array => sha256(utf8(text))

/** `n` as `width` bytes, big-endian two's complement: intNsend's. */
const bigEndian = (n: bigint, width: number): Uint8Array => {
	const out = new Uint8Array(width)
	let v = BigInt.asUintN(width * 8, n)
	for (let i = width - 1; i >= 0; i--) {
		out[i] = Number(v & 0xffn)
		v >>= 8n
	}
	return out
}

/** v1's floatBits: a double's IEEE 754 bits, every NaN the quiet NaN 0x7ff8000000000000. */
const floatImage = (value: number): Uint8Array => {
	if (Number.isNaN(value)) {
		return bigEndian(0x7ff8_0000_0000_0000n, 8)
	}
	const view = new DataView(new ArrayBuffer(8))
	view.setFloat64(0, value)
	return new Uint8Array(view.buffer)
}

/** numeric_out of trim_scale(value): no trailing fraction zero, no leading integer zero, `0` for zero. */
const numericText = (decimal: string): string => {
	const negative = Str.startsWith("-")(decimal)
	const [whole, fraction = ""] = Str.split(".")(negative ? Str.slice(1)(decimal) : decimal)
	const digits = Str.replace(LEADING_ZEROS, "")(whole)
	const trimmed = Str.replace(TRAILING_ZEROS, "")(fraction)
	const body = `${digits === "" ? "0" : digits}${trimmed === "" ? "" : `.${trimmed}`}`
	return negative && body !== "0" ? `-${body}` : body
}

const concat = (parts: ReadonlyArray<Uint8Array>): Uint8Array =>
	Uint8Array.from(Arr.flatMap(parts, (p) => Arr.fromIterable(p)))

/** A set's image: the SHA-256 of its members' handles' digests in code point order of the handles (the probes'
 * handles are ASCII, whose code point order is their order as strings). */
const membersImage = (members: ReadonlyArray<string>): Uint8Array =>
	sha256(concat(Arr.map(Arr.sort(members, Order.String), textImage)))

/** A generated value of one type: its SQL parameter text, under the printed codebook (a colour's is its code), and v1's
 * image of it. */
interface Value {
	readonly param: (code: (handle: string) => number) => string
	readonly image: Uint8Array
}

const hex = (b: Uint8Array): string =>
	Arr.join(
		Arr.map(Arr.fromIterable(b), (x) => Str.padStart(2, "0")(x.toString(16))),
		""
	)

const dayMillis = 86_400_000
const epoch2000 = 946_684_800_000

/** A date `days` after 2000-01-01, as PostgreSQL reads `YYYY-MM-DD`. */
const dateText = (days: number): string =>
	DateTime.makeUnsafe(epoch2000 + days * dayMillis).pipe(DateTime.formatIso, Str.slice(0, 10))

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

/** A double's text PostgreSQL reads back exactly: the shortest round trip, -0 and the specials by name. */
const floatText = (v: number): string =>
	Number.isNaN(v)
		? "NaN"
		: v === Number.POSITIVE_INFINITY
			? "Infinity"
			: v === Number.NEGATIVE_INFINITY
				? "-Infinity"
				: Object.is(v, -0)
					? "-0"
					: String(v)

const doubleGen: Gen<number> = weighted([
	[1, constant(Number.NaN)],
	[1, constant(-0)],
	[1, constant(0)],
	[1, constant(Number.POSITIVE_INFINITY)],
	[1, constant(Number.NEGATIVE_INFINITY)],
	[1, constant(5e-324)],
	[
		6,
		(s) => {
			const view = new DataView(new ArrayBuffer(8))
			view.setUint32(0, s.draw(int(0, 0x7fef_ffff)) + (s.draw(int(0, 1)) === 1 ? 0x8000_0000 : 0))
			view.setUint32(4, s.draw(int(0, 0xffff_ffff)))
			return view.getFloat64(0)
		}
	]
])

const digitsGen = (min: number, max: number): Gen<string> =>
	string((t) => String(t.draw(int(0, 9))), { min, max })

const decimalGen =
	(wholeMax: number, fractionMax: number): Gen<string> =>
	(s) => {
		const sign = s.draw(int(0, 1)) === 1 ? "-" : ""
		const whole = s.draw(digitsGen(1, wholeMax))
		const fraction = s.draw(digitsGen(0, fractionMax))
		return `${sign}${whole}${fraction === "" ? "" : `.${fraction}`}`
	}

const octet: Gen<number> = int(0, 255)

/** An IPv4 address's four octets and a mask. */
const ipv4 = (
	s: Parameters<Gen<number>>[0]
): { readonly octets: ReadonlyArray<number>; readonly mask: number } => ({
	octets: [s.draw(octet), s.draw(octet), s.draw(octet), s.draw(octet)],
	mask: s.draw(int(0, 32))
})

const colourNames = ["red", "green", "blue"] as const

/** One generated value of each type name the printer writes. */
const valueGen = (type: string): Gen<Value> => {
	switch (type) {
		case "bool":
			return (s) => {
				const v = s.draw(int(0, 1)) === 1
				return { param: () => (v ? "t" : "f"), image: Uint8Array.of(v ? 1 : 0) }
			}
		case "int2":
			return (s) => {
				const v = BigInt(
					s.draw(
						weighted([
							[1, constant(-32_768)],
							[1, constant(32_767)],
							[6, int(-32_768, 32_767)]
						])
					)
				)
				return { param: () => v.toString(), image: bigEndian(v, 2) }
			}
		case "int4":
			return (s) => {
				const v = BigInt(s.draw(int(-2_147_483_648, 2_147_483_647)))
				return { param: () => v.toString(), image: bigEndian(v, 4) }
			}
		case "int8":
			return (s) => {
				const v = s.draw(int64(-9_223_372_036_854_775_808n, 9_223_372_036_854_775_807n))
				return { param: () => v.toString(), image: bigEndian(v, 8) }
			}
		case "float8":
			return (s) => {
				const v = s.draw(doubleGen)
				return { param: () => floatText(v), image: floatImage(v) }
			}
		case "float4":
			return (s) => {
				const v = Math.fround(s.draw(doubleGen))
				return { param: () => floatText(v), image: floatImage(v) }
			}
		case "numeric":
			return (s) => {
				const text = s.draw(
					weighted([
						[1, constant("NaN")],
						[8, decimalGen(8, 4)]
					])
				)
				return { param: () => text, image: textImage(text === "NaN" ? "NaN" : numericText(text)) }
			}
		case "text":
			return (s) => {
				const t = Str.replaceAll("\u0000", "a")(s.draw(string(unicodeScalar, { min: 0, max: 12 })))
				return { param: () => t, image: textImage(t) }
			}
		case "sha256":
			return (s) => {
				const b = s.draw(bytes({ min: 32, max: 32 }))
				return { param: () => `\\x${hex(b)}`, image: b }
			}
		case "uuid":
			return (s) => {
				const b = s.draw(bytes({ min: 16, max: 16 }))
				const h = hex(b)
				return {
					param: () =>
						`${Str.slice(0, 8)(h)}-${Str.slice(8, 12)(h)}-${Str.slice(12, 16)(h)}-${Str.slice(16, 20)(h)}-${Str.slice(20)(h)}`,
					image: b
				}
			}
		case "date":
			return (s) => {
				const days = s.draw(int(-730_119, 2_921_939))
				return { param: () => dateText(days), image: bigEndian(BigInt(days), 4) }
			}
		case "inet":
			return (s) => {
				const { octets, mask } = ipv4(s)
				const address = Arr.join(Arr.map(octets, String), ".")
				const bare = s.draw(int(0, 3)) === 0
				return {
					param: () => (bare ? address : `${address}/${String(mask)}`),
					image: textImage(`${address}/${String(bare ? 32 : mask)}`)
				}
			}
		case "cidr":
			return (s) => {
				const { octets, mask } = ipv4(s)
				const network = Arr.map(octets, (o, i) => {
					const kept = Num.clamp(mask - i * 8, { minimum: 0, maximum: 8 })
					return o & ((0xff << (8 - kept)) & 0xff)
				})
				const text = `${Arr.join(Arr.map(network, String), ".")}/${String(mask)}`
				return { param: () => text, image: textImage(text) }
			}
		case "colour":
			return (s) => {
				const h = colourNames[s.draw(int(0, 2))] ?? "red"
				return { param: (code) => String(code(h)), image: textImage(h) }
			}
		case "colours":
			return (s) => {
				const members = Arr.filter(colourNames, () => s.draw(int(0, 1)) === 1)
				return {
					param: (code) =>
						`{${Arr.join(
							Arr.map(members, (h) => String(code(h))),
							","
						)}}`,
					image: membersImage(members)
				}
			}
		default:
			return () => {
				assert.fail(`the image printer names a type no image is written for here: ${type}`)
			}
	}
}

/** The types the printer names. */
const typeNames = [
	"bool",
	"int2",
	"int4",
	"int8",
	"float8",
	"float4",
	"numeric",
	"text",
	"sha256",
	"uuid",
	"date",
	"inet",
	"cidr",
	"colour",
	"colours"
] as const

/** Several values of each type, so a case of one type twice reads two. */
type Pool = Readonly<Record<string, ReadonlyArray<Value>>>

const poolGen: Gen<Pool> = (s) =>
	Rec.fromEntries(
		Arr.map(typeNames, (t) => [t, s.draw(array(valueGen(t), { min: 6, max: 6 }))] as const)
	)

const templateBudgetMillis = 30_000

/**
 * The CPU a worker may spend running the digest probe printer once per worker.
 *
 * @limitKind measured
 * @owner the sum-digest probe test (test/pg/frame/sum-digest.test.ts)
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
const sumDigestProbes: Need<{
	readonly setup: ReadonlyArray<string>
	readonly colours: Readonly<Record<string, number>>
	readonly cases: ReadonlyArray<ImageCase>
}> = {
	key: "grizzle.test.frame.sum-digest-probes",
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

/** A database with the sum-digest probes' setup DDL already installed once per cluster member. */
const installed = Template.database({
	declaredIn: import.meta,
	name: "sum-digest",
	content: "sum digest probes setup installed",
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

export const aSumsDigestIsV1sIdentityImage = property.explore(poolGen, {
	needs: { db: Database.fresh(installed), probes: sumDigestProbes },
	situations: [],
	check:
		({ db, probes: probesNeed }) =>
		(pool: Pool) =>
			Effect.scoped(
				Effect.gen(function* () {
					const clone = yield* db
					const probes = yield* probesNeed
					assert.ok(probes.cases.length > 0, "the image printer printed no case")
					const client = yield* Effect.acquireRelease(
						Effect.promise(() => {
							const c = new Pg.Client(superuser(clone.member, clone.name))
							return c.connect().then(() => c)
						}),
						(c) => Effect.promise(() => c.end())
					)
					const code = (h: string): number => {
						const c = probes.colours[h]
						assert.ok(c !== undefined, `the image printer wrote no code for ${h}`)
						return c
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
							client.query({
								text: c.sql,
								values: Arr.map(values, (v) => v.param(code)),
								rowMode: "array"
							})
						)
						const row: ReadonlyArray<unknown> | undefined = result.rows[0]
						const want = hex(sha256(concat([textImage(c.arm), ...Arr.map(values, (v) => v.image)])))
						assert.equal(
							row?.[0],
							want,
							`${c.arm}(${Arr.join(c.types, ", ")}) over ${Arr.join(
								Arr.map(values, (v) => `'${v.param(code)}'`),
								", "
							)}`
						)
					}
				})
			),
	oracle: {
		kind: "second-implementation",
		name: "grizzle v1's Variant.digest identity image (scalar/variant-digest.ts's table) over the values"
	},
	kept: [],
	kills: [
		{
			file: "compiler/src/Grizzle/Scalar/Image.idr",
			original: "codePointOrder hs = sortBy (\\a, b => compare a.text b.text) (neToList hs)",
			replacement: "codePointOrder hs = neToList hs",
			why: "A set's members are imaged in declared order, not code point order: {red, blue}'s image is not v1's."
		},
		{
			file: "compiler/src/Grizzle/Scalar/Sql.idr",
			original: "bytes (bytesFromList [0x7f, 0xf8, 0, 0, 0, 0, 0, 0])",
			replacement: "bytes (bytesFromList [0x7f, 0xf8, 0, 0, 0, 0, 0, 1])",
			why: "NaN is imaged by another NaN's bits than v1's one form, so a float field's NaN digests apart."
		}
	]
})
