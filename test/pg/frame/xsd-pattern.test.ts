/**
 * is_xsd_pattern's SQL (Grizzle.Scalar.Helpers.Xsd's body, as the gate's build of
 * grizzle-xsd-probes prints it: compiler/test/tests.list, built) decides, on stock PostgreSQL 19, what
 * XML Schema 1.0's pattern reader decides (xsd.fixtures.ts, v1's packages/text regex/xsd.ts trimmed to its reader):
 * whether a text is a string of Appendix F's regExp production.
 *
 * - Property: over batches of texts, each the reader's verdict is the installed function's. Oracle: a second
 *   implementation, the reader.
 *
 * Features (each a situation a batch is aimed at and reaches when the function and the reader agree on a text built
 * for it, its verdict the one it is built for where it is built for one): patterns the grammar generates (groups,
 * branches, quantifiers, counts, escapes, category and block escapes, classes, ranges, subtractions); nested
 * subtractions; a class's `^`, its negation where it stands first and a member anywhere else; a group never closed and a `)` closing none; a subtraction left open and one closed twice; a range
 * from a higher code point to a lower; a range whose ends are escapes; a name no category or block has; counts out of
 * order; counts past any machine number, with leading zeros; a quantifier after a quantifier or after nothing; an
 * escape XML Schema does not define; the empty text; a code point outside XML's Char; astral code points; generated
 * patterns with random edits; random texts of the grammar's characters.
 */

import { isArray, isObject, readJson } from "@bjornpagen/grizzle-text/json"
import { assert } from "@bjornpagen/testing/assert"
import * as Gen from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { type Case, type Need, property } from "@bjornpagen/testing/property"
import {
	Database,
	type PgMember,
	Template,
	type TemplateDatabase
} from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, Number as Num, Option, Stream, String as Str } from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"
import * as Pg from "pg"
import { isXsdPattern, xmlSchemaBlockNames, xsdCategoryNames } from "#test/pg/frame/xsd.fixtures.ts"

/** The printer the Idris gate builds, run from the checkout under test. */
const printer = new URL("../../../compiler/test/build/tools/grizzle-xsd-probes", import.meta.url)
	.pathname

/** The probe as the printer of the checkout under test prints it: the setup, then the call over $1. */
const printed: Effect.Effect<
	{ readonly setup: ReadonlyArray<string>; readonly sql: string },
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
		const setup = isObject(value) ? value.members.get("setup") : undefined
		const sql = isObject(value) ? value.members.get("sql") : undefined
		assert.ok(setup !== undefined && isArray(setup), `${printer} printed no setup`)
		assert.ok(typeof sql === "string", `${printer} printed no call`)
		return {
			setup: Arr.map(setup.items, (item) => {
				assert.ok(typeof item === "string", `${printer} printed a setup statement as no text`)
				return item
			}),
			sql
		}
	})
)

/** The situations a batch is aimed at, each a family of texts built to reach it. */
const features = [
	"generated",
	"nestedSubtraction",
	"negationAndCaret",
	"groupNeverClosed",
	"groupClosingNone",
	"subtractionLeftOpen",
	"subtractionClosedTwice",
	"reversedRange",
	"escapedRangeEnds",
	"unknownName",
	"countsOutOfOrder",
	"hugeCounts",
	"misplacedQuantifier",
	"undefinedEscape",
	"emptyText",
	"nonXmlCharacter",
	"astral",
	"edited",
	"random"
] as const
type Feature = (typeof features)[number]

/** A text built for a situation, and the verdict it is built to have, where it is built for one. */
interface Built {
	readonly feature: Feature
	readonly text: string
	readonly verdict: boolean | "either"
}

const built =
	(feature: Feature, verdict: boolean | "either", text: Gen.Gen<string>): Gen.Gen<Built> =>
	(s) => ({ feature, verdict, text: s.draw(text) })

/** XML characters a pattern holds as themselves: ASCII, a space and the controls XML admits, and past ASCII to U+10FFFF. */
const normals = [
	"a",
	"Z",
	"0",
	"7",
	".",
	"^",
	"$",
	",",
	"-",
	" ",
	"\t",
	"\n",
	"\r",
	"é",
	"א",
	"퟿",
	"",
	"�",
	"\u{10000}",
	"\u{1f600}",
	"\u{10ffff}"
] as const

/** Every name a category escape may hold. */
const names: ReadonlyArray<string> = [
	...xsdCategoryNames,
	...Arr.map(xmlSchemaBlockNames, (b) => `Is${b}`)
]

const nameGen: Gen.Gen<string> = (s) => names[s.pick(0, names.length - 1)] ?? "L"

/** The characters of a text, as an alphabet of at least one. */
const alphabetOf = (text: string): Arr.NonEmptyReadonlyArray<string> => {
	const chars = Array.from(text)
	assert.ok(Arr.isReadonlyArrayNonEmpty(chars), "an alphabet holds a character")
	return chars
}

const singleEscapeGen = Gen.characterOf(alphabetOf("\\|.?*+(){}-[]^nrt"))
const multiEscapeGen = Gen.characterOf(alphabetOf("sSiIcCdDwW"))

const escapeGen: Gen.Gen<string> = Gen.oneOf([
	(s) => `\\${s.draw(singleEscapeGen)}`,
	(s) => `\\${s.draw(multiEscapeGen)}`,
	(s) => `\\${s.pick(0, 1) === 0 ? "p" : "P"}{${s.draw(nameGen)}}`
])

/** The code points a range's ends are drawn from: the ASCII the grammar reads, and past it. */
const rangePoints = [
	0x9, 0xa, 0xd, 0x20, 0x2d, 0x30, 0x39, 0x41, 0x5a, 0x5b, 0x5c, 0x5d, 0x5e, 0x61, 0x7a, 0xe9,
	0x5d0, 0xd7ff, 0xe000, 0xfffd, 0x10000, 0x1f600, 0x10ffff
] as const

/** A range's end as a class writes it: the character itself, or its single-character escape where it must be one. */
const endText = (point: number, escaped: boolean): string => {
	const c = String.fromCodePoint(point)
	if (point === 0x9 && escaped) {
		return "\\t"
	}
	if (point === 0xa && escaped) {
		return "\\n"
	}
	if (point === 0xd && escaped) {
		return "\\r"
	}
	return Str.includes(c)("[]-\\^") || (escaped && Str.includes(c)("|.?*+(){}")) ? `\\${c}` : c
}

const pointGen: Gen.Gen<number> = (s) => rangePoints[s.pick(0, rangePoints.length - 1)] ?? 0x61

/** A class member: a class escape, a character, or a range from a lower end to a higher one. */
const memberGen: Gen.Gen<string> = Gen.oneOf([
	(s) => `\\${s.draw(multiEscapeGen)}`,
	(s) => `\\${s.pick(0, 1) === 0 ? "p" : "P"}{${s.draw(nameGen)}}`,
	(s) => endText(s.draw(pointGen), s.pick(0, 1) === 0),
	(s) => {
		const a = s.draw(pointGen)
		const b = s.draw(pointGen)
		return `${endText(Math.min(a, b), s.pick(0, 1) === 0)}-${endText(Math.max(a, b), s.pick(0, 1) === 0)}`
	}
])

/** A class: `[`, maybe `^`, its members (a leading `-` among them, or a trailing one), and maybe a subtraction. */
const classGen =
	(depth: number): Gen.Gen<string> =>
	(s) => {
		const negated = s.pick(0, 1) === 0 ? "" : "^"
		const lead = s.pick(0, 3) === 0 ? "-" : ""
		const members = Arr.join(s.draw(Gen.array(memberGen, { min: lead === "" ? 1 : 0, max: 4 })), "")
		const subtract = depth > 0 && s.pick(0, 2) === 0
		const trail = !subtract && s.pick(0, 3) === 0 ? "-" : ""
		return `[${negated}${lead}${members}${trail}${subtract ? `-${s.draw(classGen(depth - 1))}` : ""}]`
	}

/** A numeral, sometimes with leading zeros, sometimes past any machine number. */
const numeralGen: Gen.Gen<bigint> = Gen.oneOf([
	(s) => BigInt(s.pick(0, 12)),
	(s) => BigInt(s.choose(0, 300)),
	(s) => BigInt(s.choose(0, 1_000_000)) * 10n ** BigInt(s.pick(10, 40))
])

const numeralText = (n: bigint, zeros: number): string => `${Str.repeat(zeros)("0")}${n.toString()}`

const quantifierGen: Gen.Gen<string> = Gen.oneOf([
	Gen.characterOf(["?", "*", "+"]),
	(s) => `{${numeralText(s.draw(numeralGen), s.pick(0, 2))}}`,
	(s) => `{${numeralText(s.draw(numeralGen), s.pick(0, 2))},}`,
	(s) => {
		const a = s.draw(numeralGen)
		const b = s.draw(numeralGen)
		const [lo, hi] = a <= b ? [a, b] : [b, a]
		return `{${numeralText(lo, s.pick(0, 2))},${numeralText(hi, s.pick(0, 2))}}`
	}
])

/** A pattern Appendix F's grammar generates, groups nested at most `depth` deep. */
const patternGen =
	(depth: number): Gen.Gen<string> =>
	(s) => {
		const atom: Gen.Gen<string> = Gen.weighted<string>([
			[4, Gen.characterOf(normals)],
			[2, escapeGen],
			[2, classGen(2)],
			[1, depth > 0 ? (t) => `(${t.draw(patternGen(depth - 1))})` : () => "()"]
		])
		const piece: Gen.Gen<string> = (t) =>
			`${t.draw(atom)}${t.pick(0, 2) === 0 ? t.draw(quantifierGen) : ""}`
		const branch: Gen.Gen<string> = (t) =>
			Arr.join(t.draw(Gen.array(piece, { min: 0, max: 4 })), "")
		return Arr.join(s.draw(Gen.array(branch, { min: 1, max: 3 })), "|")
	}

const generated = patternGen(2)

/** The characters random texts and edits are drawn from: every metacharacter, digits, letters escapes read, others. */
const edits = alphabetOf("()[]{}\\|?*+-^,.0123456789pPnIsLu}{[]")
const editGen: Gen.Gen<string> = Gen.weighted<string>([
	[8, Gen.characterOf(edits)],
	[1, Gen.characterOf(["\u0001", "\u0008", "\u000b", "￾", "￿", "\u{1f600}", "é"])]
])

/** A generated pattern with a few random edits: a character inserted, removed or replaced. */
const editedGen: Gen.Gen<string> = (s) => {
	let points = Array.from(s.draw(generated))
	const count = s.pick(1, 3)
	for (let k = 0; k < count; k++) {
		const at = s.pick(0, points.length)
		const how = s.pick(0, 2)
		const c = s.draw(editGen)
		points =
			how === 0
				? [...points.slice(0, at), c, ...points.slice(at)]
				: how === 1
					? [...points.slice(0, at), ...points.slice(at + 1)]
					: [...points.slice(0, at), c, ...points.slice(at + 1)]
	}
	return Arr.join(points, "")
}

/** Two distinct range ends. */
const twoPoints: Gen.Gen<readonly [number, number]> = (s) => {
	const a = s.draw(pointGen)
	const b = s.draw(pointGen)
	return a === b ? [a, a === 0x10ffff ? 0x10000 : 0x10ffff] : [a, b]
}

/** For each situation, the texts built to reach it. */
const aims: { readonly [F in Feature]: Gen.Gen<Built> } = {
	generated: built("generated", true, generated),
	nestedSubtraction: built("nestedSubtraction", true, (s) => {
		const depth = s.pick(2, 6)
		return `${Str.repeat(depth)("[a-z-")}[aeiou]${Str.repeat(depth)("]")}${s.draw(generated)}`
	}),
	negationAndCaret: built(
		"negationAndCaret",
		"either",
		Gen.oneOf<string>([
			Gen.characterOf([
				"[^]",
				"[^^]",
				"[^-]",
				"[-^]",
				"[a^]",
				"[^^-a]",
				"[^-^]",
				"[a-[^]]",
				"[a-[^^]]",
				"[\\^-a]",
				"[^\\^]"
			]),
			(s) =>
				`[${s.pick(0, 1) === 0 ? "^" : ""}${s.draw(Gen.string(Gen.characterOf(["^", "-", "a", "]", "["]), { min: 0, max: 4 }))}]`
		])
	),
	groupNeverClosed: built(
		"groupNeverClosed",
		false,
		(s) => `${s.draw(generated)}(${s.draw(generated)}`
	),
	groupClosingNone: built(
		"groupClosingNone",
		false,
		(s) => `(${s.draw(generated)}))${s.draw(generated)}`
	),
	subtractionLeftOpen: built(
		"subtractionLeftOpen",
		false,
		(s) => `[a-z-[aeiou]${s.draw(generated)}`
	),
	subtractionClosedTwice: built(
		"subtractionClosedTwice",
		false,
		(s) => `[a-z-[aeiou]]]${s.draw(generated)}`
	),
	reversedRange: built("reversedRange", false, (s) => {
		const [a, b] = s.draw(twoPoints)
		return `[${endText(Math.max(a, b), s.pick(0, 1) === 0)}-${endText(Math.min(a, b), s.pick(0, 1) === 0)}]`
	}),
	escapedRangeEnds: built("escapedRangeEnds", "either", (s) => {
		const [a, b] = s.draw(twoPoints)
		return `[${endText(a, true)}-${endText(b, true)}]`
	}),
	unknownName: built("unknownName", false, (s) => {
		const name = s.draw(nameGen)
		const wrong = Gen.oneOf<string>([
			() => Str.toLowerCase(name),
			() => `${name}x`,
			() => `Is${name}`,
			() => Str.replace("-", "")(name)
		])
		const bad = s.draw(wrong)
		return names.includes(bad) ? `\\p{${bad}` : `\\p{${bad}}`
	}),
	countsOutOfOrder: built("countsOutOfOrder", false, (s) => {
		const a = s.draw(numeralGen)
		const b = a + BigInt(s.pick(1, 1000))
		return `a{${numeralText(b, s.pick(0, 2))},${numeralText(a, s.pick(0, 2))}}`
	}),
	hugeCounts: built("hugeCounts", true, (s) => {
		const a = 10n ** BigInt(s.pick(20, 60)) + BigInt(s.choose(0, 1000))
		return `a{${numeralText(a, s.pick(0, 3))},${numeralText(a + BigInt(s.pick(0, 1)), s.pick(0, 3))}}`
	}),
	misplacedQuantifier: built(
		"misplacedQuantifier",
		false,
		Gen.oneOf<string>([
			(s) => `${s.draw(quantifierGen)}a`,
			(s) => `a${s.draw(quantifierGen)}${s.draw(quantifierGen)}`,
			(s) => `(${s.draw(quantifierGen)})`,
			(s) => `a|${s.draw(quantifierGen)}`,
			Gen.characterOf(["a{,2}", "a{1", "a{}", "a{x}", "a{1,2,3}", "(?:a)", "a}", "]"])
		])
	),
	undefinedEscape: built(
		"undefinedEscape",
		false,
		Gen.oneOf<string>([
			Gen.characterOf([
				"\\a",
				"\\1",
				"\\,",
				"\\",
				"a\\",
				"\\$",
				"\\b",
				"[\\a]",
				"[a-\\d]",
				"[\\p{L}-a]",
				"\\p",
				"\\pL"
			]),
			(s) => `${s.draw(generated)}\\`
		])
	),
	emptyText: built("emptyText", true, () => ""),
	nonXmlCharacter: built("nonXmlCharacter", false, (s) => {
		const text = Array.from(s.draw(generated))
		const at = s.pick(0, text.length)
		const c = s.draw(Gen.characterOf(["\u0001", "\u0008", "\u000b", "\u000c", "\u001f", "￾", "￿"]))
		return Arr.join([...text.slice(0, at), c, ...text.slice(at)], "")
	}),
	astral: built(
		"astral",
		true,
		(s) => `[\u{10000}-\u{10ffff}]\u{1f600}+[a-\u{10ffff}-[\u{1f600}]]${s.draw(generated)}`
	),
	edited: built("edited", "either", editedGen),
	random: built("random", "either", Gen.string(editGen, { min: 0, max: 24 }))
}

/** A batch's filler: generated, edited and random texts. */
const filler: Gen.Gen<Built> = Gen.oneOf([aims.generated, aims.edited, aims.random])

/** A batch: the texts of its aim among filler. */
const batchOf =
	(aim: Gen.Gen<Built>): Gen.Gen<ReadonlyArray<Built>> =>
	(s) => [
		...s.draw(Gen.array(aim, { min: 4, max: 8 })),
		...s.draw(Gen.array(filler, { min: 16, max: 32 }))
	]

const batches = Gen.aimed<ReadonlyArray<Built>, Feature>(Gen.array(filler, { min: 16, max: 32 }), {
	generated: batchOf(aims.generated),
	nestedSubtraction: batchOf(aims.nestedSubtraction),
	negationAndCaret: batchOf(aims.negationAndCaret),
	groupNeverClosed: batchOf(aims.groupNeverClosed),
	groupClosingNone: batchOf(aims.groupClosingNone),
	subtractionLeftOpen: batchOf(aims.subtractionLeftOpen),
	subtractionClosedTwice: batchOf(aims.subtractionClosedTwice),
	reversedRange: batchOf(aims.reversedRange),
	escapedRangeEnds: batchOf(aims.escapedRangeEnds),
	unknownName: batchOf(aims.unknownName),
	countsOutOfOrder: batchOf(aims.countsOutOfOrder),
	hugeCounts: batchOf(aims.hugeCounts),
	misplacedQuantifier: batchOf(aims.misplacedQuantifier),
	undefinedEscape: batchOf(aims.undefinedEscape),
	emptyText: batchOf(aims.emptyText),
	nonXmlCharacter: batchOf(aims.nonXmlCharacter),
	astral: batchOf(aims.astral),
	edited: batchOf(aims.edited),
	random: batchOf(aims.random)
})

const templateBudgetMillis = 30_000

/**
 * The CPU a worker may spend running the XSD pattern probe printer once per worker.
 *
 * @limitKind measured
 * @owner the XSD pattern probe test (test/pg/frame/xsd-pattern.test.ts)
 * @unit milliseconds of CPU
 * @scope one `grizzle-xsd-probes` invocation per worker
 * @evidence cold Chez Scheme probe binary run takes ~230 ms CPU on metis-box; 10_000 ms leaves >40x headroom
 * @observed 2026-12-26
 * @environment metis-box, arm64 Linux, stock Idris 2 on Chez Scheme
 * @decision 10_000 ms bounds a hung printer while never tripping under load
 * @revalidate if the probe binary startup cost changes materially
 */
const probeNeedBudgetMillis = 10_000

/** Worker-scoped cached output of `grizzle-xsd-probes` so the binary runs once per worker, not once per case. */
const xsdProbes: Need<{
	readonly setup: ReadonlyArray<string>
	readonly sql: string
}> = {
	key: "grizzle.test.frame.xsd-probes",
	budget: probeNeedBudgetMillis,
	runNeeds: [],
	open: Effect.map(printed, (probe) => Effect.succeed(probe))
}

const superuser = (member: PgMember, database: string): Pg.ClientConfig => ({
	host: member.socket,
	port: member.port,
	user: bootstrapSuperuser(),
	database,
	types: { getTypeParser: () => (text: string) => text }
})

/** A database with the XSD pattern probe's setup DDL already installed once per cluster member. */
const installed = Template.database({
	declaredIn: import.meta,
	name: "xsd-pattern",
	content: "xsd pattern probe setup installed",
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

/** A text as a message shows it, quoted: its code points outside printable ASCII, a quote and a backslash as escapes. */
const shown = (text: string): string =>
	`"${Arr.join(
		Arr.map(Array.from(text), (c) => {
			const point = Option.getOrElse(Str.codePointAt(0)(c), () => 0)
			return Num.between({ minimum: 0x20, maximum: 0x7e })(point) && c !== "\\" && c !== '"'
				? c
				: `\\u{${point.toString(16)}}`
		}),
		""
	)}"`

export const isXsdPatternsSqlDecidesWhatXmlSchemasPatternReaderDecides = property.explore(batches, {
	needs: { db: Database.fresh(installed), probe: xsdProbes },
	check:
		({ db, probe: probeNeed }, c: Case<Feature>) =>
		(batch: ReadonlyArray<Built>) =>
			Effect.scoped(
				Effect.gen(function* () {
					const clone = yield* db
					const probe = yield* probeNeed
					const client = yield* Effect.acquireRelease(
						Effect.promise(() => {
							const pg = new Pg.Client(superuser(clone.member, clone.name))
							return pg.connect().then(() => pg)
						}),
						(pg) => Effect.promise(() => pg.end())
					)
					for (const b of batch) {
						const result = yield* Effect.promise(() =>
							client.query({ text: probe.sql, values: [b.text], rowMode: "array" })
						)
						const row: ReadonlyArray<unknown> | undefined = result.rows[0]
						const want = isXsdPattern(b.text)
						assert.equal(
							row?.[0],
							want ? "t" : "f",
							`is_xsd_pattern(${shown(b.text)}) (${b.feature})`
						)
						if (b.verdict !== "either") {
							assert.equal(
								want,
								b.verdict,
								`the reader's verdict on ${shown(b.text)}, built for ${b.feature}`
							)
						}
						c.note(b.feature)
					}
				})
			),
	oracle: {
		kind: "second-implementation",
		name: "XML Schema 1.0's pattern reader, v1's packages/text regex/xsd.ts trimmed to its reader (xsd.fixtures.ts)"
	},
	kept: [],
	kills: [
		{
			file: "test/pg/frame/xsd.fixtures.ts",
			original: "if (last.point < first.point) {",
			replacement: "if (last.point > first.point) {",
			why: "A reader that refuses every upward range and admits every downward one disagrees with the SQL on each range."
		},
		{
			file: "test/pg/frame/xsd.fixtures.ts",
			original: 'if (most.kind === "bounded" && numeralBelow(most.numeral, min)) {',
			replacement: 'if (most.kind === "bounded" && numeralBelow(min, most.numeral)) {',
			why: "A reader that orders a count's numerals backward disagrees with the SQL on every count {n,m}."
		}
	]
})
