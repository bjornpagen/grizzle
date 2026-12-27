/**
 * Each installed helper (Grizzle.Scalar.Helpers) and each function that states inline what a helper once did
 * (collapse, utf16Length, allen, wall) answers, on stock PostgreSQL 19, what TypeScript states the function is, as the
 * gate's build of grizzle-helper-probes prints it (compiler/test/tests.list: built): its setup installs
 * every helper from its one definition, then each case's SELECT runs over generated values.
 *
 * - Property: over generated values (texts of any Unicode scalar and of XML white space runs, astral characters, cut
 *   sets empty or not, int4 and numeric ranges bounded, unbounded, empty and of each bound's inclusivity, masks of any
 *   int4, instants across the timestamp range, sets of codes repeated and unordered, digests' bytes), each case's
 *   answer is TypeScript's. Oracle: a second implementation, written here from each function's statement: XML Schema's
 *   whiteSpace collapse; UTF-16 code units (JavaScript's length); the cut at the first code point among a set; Allen's
 *   thirteen relations of two non-empty ranges read off their least and greatest points on a grid finer than their
 *   ends (an unbounded end past every end), adjacency as no point between; a mask's bit by int32's `&`; an instant
 *   moved by milliseconds and its UTC hour by floored division; a set as its codes ascending, each once; and a shard
 *   as packages/text's framed SHA-256's first eight bytes, unsigned, modulo the count.
 *
 * Features: the empty text, a text of white space alone, a cut set the text holds none of, the empty cut set, the
 * empty range, an unbounded end on either side, equal ranges, adjacent and one-point-apart ranges, negative masks and
 * masks past thirteen bits, the earliest and latest instants, the empty set, a shard count of 1 and of 2^31 - 1.
 */

import { framed } from "@bjornpagen/grizzle-text/framing"
import { isArray, isObject, type Json, readJson } from "@bjornpagen/grizzle-text/json"
import { sha256 } from "@bjornpagen/grizzle-text/sha256"
import { assert } from "@bjornpagen/testing/assert"
import {
	array,
	bytes,
	characterOf,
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
import { Array as Arr, DateTime, Effect, Option, Stream, String as Str } from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"
import * as Pg from "pg"

/** The printer the Idris gate builds, run from the checkout under test. */
const printer = new URL("../../../compiler/test/build/tools/grizzle-helper-probes", import.meta.url)
	.pathname

/** One printed case: its name, its argument types, in order, and the SELECT of its answer as text over $1..$n. */
interface HelperCase {
	readonly name: string
	readonly types: ReadonlyArray<string>
	readonly sql: string
}

const textOf = (value: Json, key: string): string => {
	const found = isObject(value) ? value.members.get(key) : undefined
	assert.ok(typeof found === "string", `the helper printer wrote ${key} as no text`)
	return found
}

const textsOf = (value: Json, key: string): ReadonlyArray<string> => {
	const found = isObject(value) ? value.members.get(key) : undefined
	assert.ok(found !== undefined && isArray(found), `the helper printer wrote ${key} as no list`)
	return Arr.map(found.items, (item) => {
		assert.ok(typeof item === "string", `the helper printer wrote an item of ${key} as no text`)
		return item
	})
}

/** The probes as the printer of the checkout under test prints them: the setup, then every case. */
const printed: Effect.Effect<
	{ readonly setup: ReadonlyArray<string>; readonly cases: ReadonlyArray<HelperCase> },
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
			cases: Arr.map(cases.items, (c) => ({
				name: textOf(c, "name"),
				types: textsOf(c, "types"),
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

/** XML white space: tab, LF, CR and space, and nothing else. */
const isXmlSpace = (c: string): boolean => c === " " || c === "\t" || c === "\n" || c === "\r"

/** whiteSpace collapse (XML Schema 1.0 Part 2, 4.3.6): runs of white space one space, none at either end. */
const collapsed = (t: string): string => {
	const words: Array<string> = []
	let word = ""
	for (const c of t) {
		if (isXmlSpace(c)) {
			if (word !== "") {
				words.push(word)
			}
			word = ""
		} else {
			word += c
		}
	}
	if (word !== "") {
		words.push(word)
	}
	return Arr.join(words, " ")
}

/** The code points of `t` before its first among `chars`, and from it on. */
const cut = (t: string, chars: string): readonly [string, string] => {
	const set = new Set(Array.from(chars))
	const points = Array.from(t)
	const k = Option.getOrElse(
		Arr.findFirstIndex(points, (p) => set.has(p)),
		() => points.length
	)
	return [Arr.join(points.slice(0, k), ""), Arr.join(points.slice(k), "")]
}

/** A range as the test writes it: empty, or two ends, each a value on the grid or unbounded, and inclusive or not. */
type End =
	| { readonly kind: "at"; readonly at: number; readonly inclusive: boolean }
	| { readonly kind: "unbounded" }
type Range =
	| { readonly kind: "empty" }
	| { readonly kind: "span"; readonly lower: End; readonly upper: End }

/** A range's points on the grid of `step` between -limit and limit (an unbounded end reaching the edge). */
const limit = 8
const pointsOf = (r: Range, step: number): ReadonlyArray<number> => {
	if (r.kind === "empty") {
		return []
	}
	const out: Array<number> = []
	for (let x = -limit; x <= limit; x += step) {
		const aboveLower =
			r.lower.kind === "unbounded" || (r.lower.inclusive ? x >= r.lower.at : x > r.lower.at)
		const belowUpper =
			r.upper.kind === "unbounded" || (r.upper.inclusive ? x <= r.upper.at : x < r.upper.at)
		if (aboveLower && belowUpper) {
			out.push(x)
		}
	}
	return out
}

/**
 * The Allen relation two ranges stand in, by its bit (before = 0 ... finishedBy = 12), or none where either is empty:
 * read off their least and greatest grid points, adjacent where no grid point lies between them.
 */
const allenBit = (a: Range, b: Range, step: number): number | undefined => {
	const pa = pointsOf(a, step)
	const pb = pointsOf(b, step)
	const [a0, a1, b0, b1] = [pa[0], pa[pa.length - 1], pb[0], pb[pb.length - 1]]
	if (a0 === undefined || a1 === undefined || b0 === undefined || b1 === undefined) {
		return undefined
	}
	if (a1 < b0) {
		return b0 - a1 === step ? 1 : 0
	}
	if (b1 < a0) {
		return a0 - b1 === step ? 8 : 7
	}
	const lower = Math.sign(a0 - b0)
	const upper = Math.sign(a1 - b1)
	const table: Readonly<Record<string, number>> = {
		"-1,-1": 2,
		"0,-1": 3,
		"1,-1": 4,
		"1,0": 5,
		"0,0": 6,
		"1,1": 9,
		"0,1": 10,
		"-1,1": 11,
		"-1,0": 12
	}
	const bit = table[`${String(lower)},${String(upper)}`]
	assert.ok(bit !== undefined, "two overlapping ranges' ends compare")
	return bit
}

/** A range's text, as PostgreSQL's range input reads it. */
const rangeText = (r: Range): string => {
	if (r.kind === "empty") {
		return "empty"
	}
	const lo =
		r.lower.kind === "unbounded"
			? "("
			: r.lower.inclusive
				? `[${String(r.lower.at)}`
				: `(${String(r.lower.at)}`
	const hi =
		r.upper.kind === "unbounded"
			? ")"
			: r.upper.inclusive
				? `${String(r.upper.at)}]`
				: `${String(r.upper.at)})`
	return `${lo},${hi}`
}

const epoch2000 = 946_684_800_000_000n
const hourMicros = 3_600_000_000n

/** A timestamptz's text: `micros` after 2000-01-01 UTC, as PostgreSQL reads `YYYY-MM-DD HH:MM:SS.ffffff+00`. */
const instantText = (micros: bigint): string => {
	const unix = micros + epoch2000
	const millis = unix / 1000n - (unix % 1000n < 0n ? 1n : 0n)
	const sub = unix - millis * 1000n
	const iso = DateTime.formatIso(DateTime.makeUnsafe(Number(millis)))
	return `${Str.slice(0, 10)(iso)} ${Str.slice(11, 23)(iso)}${Str.padStart(3, "0")(sub.toString())}+00`
}

/** An instant as timestamptz_send's hex: its int8 microseconds since 2000-01-01, big-endian. */
const instantHex = (micros: bigint): string =>
	Str.padStart(16, "0")(BigInt.asUintN(64, micros).toString(16))

/** Floored division and its remainder. */
const floorMod = (a: bigint, n: bigint): bigint => ((a % n) + n) % n

/** A value of a case's type: the parameter's text and what the oracle reads. */
type Value =
	| { readonly kind: "text"; readonly text: string }
	| { readonly kind: "int4"; readonly n: number }
	| { readonly kind: "int8"; readonly n: bigint }
	| { readonly kind: "instant"; readonly micros: bigint }
	| { readonly kind: "range"; readonly range: Range }
	| { readonly kind: "set"; readonly codes: ReadonlyArray<number> }
	| { readonly kind: "bytea"; readonly bytes: Uint8Array }

const paramOf = (v: Value): string => {
	switch (v.kind) {
		case "text":
			return v.text
		case "int4":
			return String(v.n)
		case "int8":
			return v.n.toString()
		case "instant":
			return instantText(v.micros)
		case "range":
			return rangeText(v.range)
		case "set":
			return `{${Arr.join(Arr.map(v.codes, String), ",")}}`
		case "bytea":
			return `\\x${hex(v.bytes)}`
	}
}

const textGen: Gen<string> = weighted([
	[3, (s) => Str.replaceAll("\u0000", "a")(s.draw(string(unicodeScalar, { min: 0, max: 12 })))],
	[
		3,
		string(characterOf([" ", "\t", "\n", "\r", "a", "b", " ", "　", "\u{1d11e}"]), {
			min: 0,
			max: 10
		})
	],
	[1, constant("")]
])

const endGen = (integral: boolean): Gen<End> =>
	weighted([
		[1, constant<End>({ kind: "unbounded" })],
		[
			5,
			(s) => ({
				kind: "at",
				at: s.draw(int(-4, 4)),
				inclusive: integral ? true : s.draw(int(0, 1)) === 1
			})
		]
	])

/** A range, discrete (int4range, every end read as `[lo, hi)` by PostgreSQL's canonical form) or continuous. */
const rangeGen = (integral: boolean): Gen<Range> =>
	weighted([
		[1, constant<Range>({ kind: "empty" })],
		[
			8,
			(s) => {
				const first = s.draw(endGen(integral))
				const second = s.draw(endGen(integral))
				const swapped = first.kind === "at" && second.kind === "at" && first.at > second.at
				const lower = swapped ? second : first
				const upper = swapped ? first : second
				if (integral) {
					return {
						kind: "span",
						lower,
						upper:
							upper.kind === "unbounded" ? upper : { kind: "at", at: upper.at, inclusive: false }
					}
				}
				return { kind: "span", lower, upper }
			}
		]
	])

const maskGen: Gen<number> = weighted([
	[3, int(0, 8191)],
	[3, (s) => 1 << s.draw(int(0, 12))],
	[1, int(-2_147_483_648, 2_147_483_647)],
	[1, constant(-1)]
])

const instantGen: Gen<bigint> = weighted([
	[1, constant(-730_119n * 86_400_000_000n)],
	[1, constant(2_921_939n * 86_400_000_000n - 1n)],
	[
		6,
		(s) =>
			BigInt(s.draw(int(-730_119, 2_921_938))) * 86_400_000_000n +
			BigInt(s.draw(int(0, 86_399_999))) * 1000n +
			BigInt(s.draw(int(0, 999)))
	]
])

const valueGen = (type: string): Gen<Value> => {
	switch (type) {
		case "text":
			return (s) => ({ kind: "text", text: s.draw(textGen) })
		case "int4":
			return (s) => ({ kind: "int4", n: s.draw(maskGen) })
		case "int8":
			return (s) => ({
				kind: "int8",
				n: BigInt(s.draw(int(-1_000_000_000, 1_000_000_000))) * 1000n
			})
		case "timestamptz":
			return (s) => ({ kind: "instant", micros: s.draw(instantGen) })
		case "int4range":
			return (s) => ({ kind: "range", range: s.draw(rangeGen(true)) })
		case "numrange":
			return (s) => ({ kind: "range", range: s.draw(rangeGen(false)) })
		case "set":
			return (s) => ({ kind: "set", codes: s.draw(array(int(0, 9), { min: 0, max: 6 })) })
		case "bytea":
			return (s) => ({ kind: "bytea", bytes: s.draw(bytes({ min: 0, max: 40 })) })
		default:
			return () => {
				assert.fail(`the helper printer names a type no value is generated for here: ${type}`)
			}
	}
}

/** What TypeScript says a case answers over its values, as the text the printed SELECT reads it as. */
const expected = (name: string, values: ReadonlyArray<Value>): string => {
	const [a, b, c] = values
	const text = (v: Value | undefined): string => {
		assert.ok(v?.kind === "text", `${name} reads a text`)
		return v.text
	}
	const codes = (v: Value | undefined): ReadonlyArray<number> => {
		assert.ok(v?.kind === "set", `${name} reads a set`)
		return v.codes
	}
	const instant = (v: Value | undefined): bigint => {
		assert.ok(v?.kind === "instant", `${name} reads an instant`)
		return v.micros
	}
	const setText = (xs: ReadonlyArray<number>): string =>
		`{${Arr.join(
			Arr.map(
				Arr.sort(Arr.dedupe(xs), (x: number, y: number) => (x < y ? -1 : x > y ? 1 : 0)),
				String
			),
			","
		)}}`
	switch (name) {
		case "collapse":
			return collapsed(text(a))
		case "utf16Length":
			return String(text(a).length)
		case "cutBefore":
			return cut(text(a), text(b))[0]
		case "cutFrom":
			return cut(text(a), text(b))[1]
		case "allen-int4range":
		case "allen-numrange": {
			assert.ok(
				a?.kind === "range" && b?.kind === "int4" && c?.kind === "range",
				`${name} reads two ranges and a mask`
			)
			const bit = allenBit(a.range, c.range, name === "allen-int4range" ? 1 : 0.5)
			return bit !== undefined && (b.n & (1 << bit)) !== 0 ? "true" : "false"
		}
		case "wall":
			return instantHex(instant(a))
		case "plusMillis": {
			assert.ok(b?.kind === "int8", "plusMillis reads milliseconds")
			return instantHex(instant(a) + b.n * 1000n)
		}
		case "utcHour":
			return String(floorMod(instant(a), 86_400_000_000n) / hourMicros)
		case "union":
			return setText([...codes(a), ...codes(b)])
		case "intersection":
			return setText(Arr.filter(codes(a), (x) => codes(b).includes(x)))
		case "difference":
			return setText(Arr.filter(codes(a), (x) => !codes(b).includes(x)))
		default: {
			assert.ok(Str.startsWith("shard")(name), `a case the oracle states: ${name}`)
			assert.ok(a?.kind === "bytea", "a shard reads bytes")
			const count = BigInt(Str.slice(5)(name))
			const digest = sha256(framed([a.bytes]))
			let word = 0n
			for (const byte of digest.slice(0, 8)) {
				word = word * 256n + BigInt(byte)
			}
			return (word % count).toString()
		}
	}
}

/** Each case's argument values: one draw a case. */
type Draw = ReadonlyArray<ReadonlyArray<Value>>

const caseTypes: ReadonlyArray<ReadonlyArray<string>> = [
	["text"],
	["text", "text"],
	["int4range", "int4", "int4range"],
	["numrange", "int4", "numrange"],
	["timestamptz"],
	["timestamptz", "int8"],
	["set", "set"],
	["bytea"]
]

/** For each argument-type list the printer may name, several draws of values. */
const drawGen: Gen<ReadonlyMap<string, Draw>> = (s) =>
	new Map(
		Arr.map(
			caseTypes,
			(types) =>
				[
					Arr.join(types, ","),
					s.draw(array((t) => Arr.map(types, (ty) => t.draw(valueGen(ty))), { min: 6, max: 6 }))
				] as const
		)
	)

const templateBudgetMillis = 30_000

/**
 * The CPU a worker may spend running the helper probe printer once per worker.
 *
 * @limitKind measured
 * @owner the helper probe test (test/pg/frame/helpers.test.ts)
 * @unit milliseconds of CPU
 * @scope one `grizzle-helper-probes` invocation per worker
 * @evidence cold Chez Scheme probe binary run takes ~230 ms CPU on metis-box; 10_000 ms leaves >40x headroom
 * @observed 2026-12-26
 * @environment metis-box, arm64 Linux, stock Idris 2 on Chez Scheme
 * @decision 10_000 ms bounds a hung printer while never tripping under load
 * @revalidate if the probe binary startup cost changes materially
 */
const probeNeedBudgetMillis = 10_000

/** Worker-scoped cached output of `grizzle-helper-probes` so the binary runs once per worker, not once per case. */
const helperProbes: Need<{
	readonly setup: ReadonlyArray<string>
	readonly cases: ReadonlyArray<HelperCase>
}> = {
	key: "grizzle.test.frame.helper-probes",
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

/** A database with the helper probes' setup DDL already installed once per cluster member. */
const installed = Template.database({
	declaredIn: import.meta,
	name: "helpers",
	content: "helper probes setup installed",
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

export const eachHelperAnswersWhatTypeScriptStatesItsFunctionIs = property.explore(drawGen, {
	needs: { db: Database.fresh(installed), probes: helperProbes },
	situations: [],
	check:
		({ db, probes: probesNeed }) =>
		(draws: ReadonlyMap<string, Draw>) =>
			Effect.scoped(
				Effect.gen(function* () {
					const clone = yield* db
					const probes = yield* probesNeed
					assert.ok(probes.cases.length > 0, "the helper printer printed no case")
					const client = yield* Effect.acquireRelease(
						Effect.promise(() => {
							const c = new Pg.Client(superuser(clone.member, clone.name))
							return c.connect().then(() => c)
						}),
						(c) => Effect.promise(() => c.end())
					)
					for (const c of probes.cases) {
						const of = draws.get(Arr.join(c.types, ","))
						assert.ok(of !== undefined, `no draws of (${Arr.join(c.types, ", ")})`)
						for (const values of of) {
							const result = yield* Effect.promise(() =>
								client.query({ text: c.sql, values: Arr.map(values, paramOf), rowMode: "array" })
							)
							const row: ReadonlyArray<unknown> | undefined = result.rows[0]
							assert.equal(
								row?.[0],
								expected(c.name, values),
								`${c.name} over ${Arr.join(
									Arr.map(values, (v) => `'${paramOf(v)}'`),
									", "
								)}`
							)
						}
					}
				})
			),
	oracle: {
		kind: "second-implementation",
		name: "each function's statement written here: XML collapse, UTF-16 units, cuts, Allen by grid points, instants, sets, shards"
	},
	kept: [],
	kills: [
		{
			file: "compiler/src/Grizzle/Scalar/Sql.idr",
			original: "               (int 4096) in",
			replacement: "               (int 2048) in",
			why: "finishedBy reads contains' bit, so a mask of contains alone holds a range finishing another."
		},
		{
			file: "compiler/src/Grizzle/Scalar/Helpers.idr",
			original: "(EBinOp OpMod (int 4294967296) n)",
			replacement: "(EBinOp OpMod (int 4294967295) n)",
			why: "The high word is weighted 2^32 - 1, so a shard is not the digest's first eight bytes modulo the count."
		},
		{
			file: "compiler/src/Grizzle/Scalar/Sql.idr",
			original: 'text "[ \\t\\n\\r]+"',
			replacement: 'text "[ \\t\\n]+"',
			why: "A carriage return is no white space to collapse, so a text holding one keeps it."
		}
	]
})
