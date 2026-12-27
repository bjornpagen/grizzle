/**
 * The TypeScript numeric reader (`Decimal.fromText`, `Decimal.compare`, `Decimal.equals` in
 * packages/text/src/decimal.ts, plus `kit.encode` `numericAny` and `wire.numeric` in packages/run) against stock
 * PostgreSQL 19's own `numeric_in` and `numeric_out` (`pg_input_error_info(s, 'numeric')` and `s::numeric::text`):
 *
 * - Property: across boundary spellings (leading-zero exponents of 11+ digits, zero mantissas with exponents past
 *   147,455 up to and past PG_INT32_MAX / 2, zero mantissas with negative exponents at/past NUMERIC_DSCALE_MAX, small
 *   mantissas cancelling large positive exponents, large mantissas cancelling negative exponents, and exact weight and
 *   scale limits), `Decimal.fromText`, `kit.encode(...numericAny)` and `wire.numeric` agree with PostgreSQL 19.
 * - Property: over generated exact decimal spellings (drawing leading-zero exponents, zero mantissas with huge
 *   exponents, cancelling mantissa and exponent, and exponents near and beyond every limit), `Decimal.fromText` accepts
 *   exactly what PostgreSQL 19's `numeric_in` accepts, yields the exact text `numeric_out` prints, refuses with
 *   `numericRange` exactly what PostgreSQL refuses with SQLSTATE 22003, and `Decimal.compare`/`Decimal.equals` agree
 *   with PostgreSQL's numeric ordering.
 *
 * Oracle: PostgreSQL 19 itself (`pg_input_error_info(s, 'numeric')`, `s::numeric::text`, and numeric comparison).
 */

import { kit, wire } from "@bjornpagen/grizzle-run"
import { Decimal, type DecimalRead } from "@bjornpagen/grizzle-text/decimal"
import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import {
	boolean,
	element,
	finite,
	type Gen,
	int,
	string as genString,
	weighted
} from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { type Case, NeedFailed, property } from "@bjornpagen/testing/property"
import { type DatabaseNeed, Template, type TemplateDatabase } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, Option, String as Str } from "effect"
import * as Pg from "pg"

/**
 * The CPU a worker may spend building the empty template database.
 *
 * @limitKind provisional
 * @owner the runtime's PostgreSQL tests (test/pg/run)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 10_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "decimal",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: (_: TemplateDatabase) => Effect.void
})

const sessionKey = `test/pg/run/decimal.test.ts#client ${empty.key}`

/** One read-only superuser connection on a worker-scoped empty database clone. */
const workerClient: DatabaseNeed<Pg.Client> = {
	key: sessionKey,
	template: empty,
	budget: templateBudgetMillis,
	runNeeds: [],
	open: Effect.map(
		Effect.gen(function* () {
			const opened = yield* empty.open
			const clone = yield* opened.clone
			return yield* Effect.acquireRelease(
				Effect.tryPromise({
					try: () => {
						const client = new Pg.Client({
							host: clone.member.socket,
							port: clone.member.port,
							user: bootstrapSuperuser(),
							database: clone.name
						})
						return client.connect().then(() => client)
					},
					catch: (cause) =>
						NeedFailed.make({ need: sessionKey, message: `connect failed: ${String(cause)}` })
				}),
				(client) => Effect.ignore(Effect.promise(() => client.end()))
			)
		}),
		(client) => Effect.succeed(client)
	)
}

interface PgNumericResult {
	readonly sqlstate: string | null
	readonly printed: string | null
}

const probeQuery =
	"SELECT err.sql_error_code AS sqlstate, CASE WHEN err.sql_error_code IS NULL THEN u.s::numeric::text END AS printed FROM unnest($1::text[]) WITH ORDINALITY AS u(s, i), LATERAL pg_input_error_info(u.s, 'numeric') AS err ORDER BY u.i"

const outcome = (r: DecimalRead): string => (r.tag === "Read" ? r.value : `refused ${r.fault}`)

const pgOutcome = (row: PgNumericResult): string => {
	if (row.sqlstate === null) {
		assert.ok(row.printed !== null, "accepted numeric has printed text")
		return row.printed
	}
	if (row.sqlstate === "22003") {
		return "refused numericRange"
	}
	if (row.sqlstate === "22P02") {
		return "refused decimalSyntax"
	}
	return assert.fail(`unexpected SQLSTATE from numeric_in: ${row.sqlstate}`)
}

const preview = (text: string): string =>
	text.length > 64 ? `${Str.slice(0, 32)(text)}...${Str.slice(-24)(text)}` : text

const assertMatchesPg = (text: string, pg: PgNumericResult): void => {
	const read = Decimal.fromText(text)
	const want = pgOutcome(pg)
	assert.equal(outcome(read), want, `Decimal.fromText('${preview(text)}') matches PostgreSQL 19`)
	const encoded = kit.encode(200_000, (k) => k.numericAny(text, ["n"]))
	if (read.tag === "Read") {
		assert.equal(encoded.tag, "Encoded", `kit.encode numericAny accepts '${preview(text)}'`)
		if (encoded.tag === "Encoded") {
			assert.equal(encoded.value, want, `kit.encode numericAny prints '${preview(text)}'`)
		}
		assert.equal<string>(wire.numeric(want), want, `wire.numeric round-trips '${preview(text)}'`)
	} else {
		assert.equal(encoded.tag, "InputRefused", `kit.encode numericAny refuses '${preview(text)}'`)
	}
}

const boundaryGroups = [
	"leading-zero exponents",
	"zero mantissas with large exponents",
	"cancelling mantissa and exponent",
	"weight and dscale edges"
] as const
type BoundaryGroup = (typeof boundaryGroups)[number]

const groupInputs: Readonly<Record<BoundaryGroup, ReadonlyArray<string>>> = {
	"leading-zero exponents": [
		"1e00000000001",
		"1e+00000000001",
		"1e-00000000001",
		"1e00000000000000000000000",
		"1.50e00000000001",
		"-0.0e-0000000000001",
		"0e0000000001073741823",
		"0e0000000001073741824"
	],
	"zero mantissas with large exponents": [
		"0e147456",
		"-0e147456",
		"0.0e147456",
		"0e1073741823",
		"-0e1073741823",
		"0e1073741824",
		"-0e1073741824",
		"0e-16383",
		"-0e-16383",
		"0e-16384",
		`0.${Str.repeat(16383)("0")}`,
		`0.${Str.repeat(16384)("0")}`,
		`0.${Str.repeat(16384)("0")}e1`
	],
	"cancelling mantissa and exponent": [
		`0.${Str.repeat(20000)("0")}1e20000`,
		`0.${Str.repeat(20000)("0")}1e20001`,
		`0.${Str.repeat(20000)("0")}1e3618`,
		`0.${Str.repeat(20000)("0")}1e3617`,
		`0.${Str.repeat(16384)("0")}1e147456`,
		`0.${Str.repeat(16384)("0")}1e147457`,
		`1${Str.repeat(131072)("0")}e-1`,
		`1${Str.repeat(147454)("0")}e-16383`,
		`1${Str.repeat(147455)("0")}e-16383`,
		`1${Str.repeat(147455)("0")}e-16384`
	],
	"weight and dscale edges": [
		"1e131071",
		"1e131072",
		"0.1e131072",
		"0.1e131073",
		"10e131070",
		"10e131071",
		"00001e131071",
		"00001e131072",
		"1e-16383",
		"1e-16384",
		"1.0e-16382",
		"1.0e-16383",
		`${Str.repeat(131072)("9")}.${Str.repeat(16383)("9")}`,
		`-${Str.repeat(131072)("9")}.${Str.repeat(16383)("9")}`
	]
}

export const everyBoundaryDecimalSpellingMatchesPostgresNumericInAndOut = property.exhaust(
	finite((source) => source.draw(element(boundaryGroups))),
	{
		needs: { client: workerClient },
		situations: [...boundaryGroups] satisfies ReadonlyArray<Reached<BoundaryGroup>>,
		check:
			({ client: clientNeed }, c: Case<BoundaryGroup>) =>
			(group) =>
				Effect.gen(function* () {
					const client = yield* clientNeed
					const inputs = groupInputs[group]
					const { rows } = yield* Effect.promise(() =>
						client.query<PgNumericResult>(probeQuery, [inputs])
					)
					assert.equal(rows.length, inputs.length, "one PostgreSQL result per spelling")
					Arr.forEach(inputs, (text, i) => {
						const row = rows[i]
						assert.ok(row !== undefined, `row ${String(i)}`)
						assertMatchesPg(text, row)
					})
					c.note(group)
				}),
		oracle: {
			kind: "second-implementation",
			name: "PostgreSQL 19 numeric_in and numeric_out via pg_input_error_info and ::numeric::text"
		},
		box: "boundary decimal spellings across leading-zero exponents, zero mantissas with large exponents, cancelling mantissa and exponent, and weight/dscale edges",
		kept: [],
		kills: [
			{
				file: "packages/text/src/decimal.ts",
				original: '\t\tif (end === expStart) {\n\t\t\treturn refused("decimalSyntax")\n\t\t}',
				replacement:
					'\t\tif (end === expStart || end - expStart > 10) {\n\t\t\treturn refused(end === expStart ? "decimalSyntax" : "numericRange")\n\t\t}',
				why: "Leading-zero exponents of 11+ digits disagree with PostgreSQL 19 numeric_in."
			},
			{
				file: "packages/text/src/decimal.ts",
				original: "const maxExponent = 1_073_741_823",
				replacement: "const maxExponent = 147_455",
				why: "Zero mantissas and cancelling mantissas with exponent > 147455 disagree with PostgreSQL 19."
			},
			{
				file: "packages/text/src/decimal.ts",
				original: "if (magnitude > maxExponent) {",
				replacement: "if (magnitude >= maxExponent) {",
				why: "0e1073741823 is accepted by PostgreSQL 19 numeric_in."
			},
			{
				file: "packages/text/src/decimal.ts",
				original: '\t\tif (magnitude > maxExponent) {\n\t\t\treturn refused("numericRange")\n\t\t}',
				replacement:
					'\t\tif (magnitude > maxExponent * 10) {\n\t\t\treturn refused("numericRange")\n\t\t}',
				why: "0e1073741824 is refused 22003 by PostgreSQL 19 numeric_in."
			}
		]
	}
)

type PgDiffSituation =
	| "leading-zero exponent accepted"
	| "zero mantissa exponent past 147455 accepted"
	| "exponent past PG_INT32_MAX/2 refused"
	| "cancelling mantissa and exponent accepted"
	| "dense significant digits at both limits accepted"
	| "long integer and long fraction together accepted"
	| "compare/equals on long values"
	| "weight or dscale overflow refused"

type Sign = "" | "+" | "-"

const signGen: Gen<Sign> = element(["", "+", "-"] as const)
const expMarkerGen: Gen<"e" | "E"> = element(["e", "E"] as const)
const digitCharGen: Gen<string> = (s) => String(s.draw(int(0, 9)))
const nonZeroDigitGen: Gen<string> = (s) => String(s.draw(int(1, 9)))
const nonZeroDigitsGen =
	(maxTail: number): Gen<string> =>
	(s) =>
		`${s.draw(nonZeroDigitGen)}${s.draw(genString(digitCharGen, { min: 0, max: maxTail }))}`

const formatExp = (
	marker: "e" | "E",
	expSign: Sign,
	leadZeros: number,
	magnitude: string
): string => `${marker}${expSign}${Str.repeat(leadZeros)("0")}${magnitude}`

const expMagnitudeGen: Gen<string> = weighted([
	[3, (s) => String(s.draw(int(0, 30)))],
	[2, (s) => String(s.draw(int(16_380, 16_388)))],
	[2, (s) => String(s.draw(int(131_068, 131_076)))],
	[2, (s) => String(s.draw(int(147_452, 147_462)))],
	[2, (s) => String(s.draw(int(147_456, 1_073_741_823)))],
	[2, (s) => String(s.draw(int(1_073_741_821, 1_073_741_826)))],
	[
		2,
		(s) =>
			`${s.draw(int(1_073_741_824, 2_147_483_647))}${s.draw(genString(digitCharGen, { min: 0, max: 5 }))}`
	]
])

interface PgDiffCase {
	readonly kind:
		| "zero-exp"
		| "leading-zero-exp"
		| "small-cancel"
		| "large-cancel"
		| "dense-both-limits"
		| "long-both"
		| "ordinary"
	readonly text: string
	readonly pairA: string
	readonly pairB: string
	readonly longPair: boolean
}

const denseDigitsGen =
	(len: number): Gen<string> =>
	(s) => {
		if (len <= 0) {
			return ""
		}
		if (len === 1) {
			return s.draw(nonZeroDigitGen)
		}
		const head = s.draw(nonZeroDigitGen)
		const tail = s.draw(nonZeroDigitGen)
		const middleLen = len - 2
		if (middleLen === 0) {
			return `${head}${tail}`
		}
		const block = s.draw(genString(digitCharGen, { min: 13, max: 23 }))
		const repeats = Math.ceil(middleLen / block.length)
		return `${head}${Str.slice(0, middleLen)(Str.repeat(repeats)(block))}${tail}`
	}

const mutateLateDigit = (digits: string, delta: number): string => {
	const at = Math.max(0, digits.length - 1 - delta)
	const next = Option.match(Str.charCodeAt(at)(digits), {
		onNone: () => "0",
		onSome: (code) => (code === 0x39 ? "0" : String(code - 0x30 + 1))
	})
	return `${Str.slice(0, at)(digits)}${next}${Str.slice(at + 1)(digits)}`
}

const smallDecimalGen: Gen<string> = (s) => {
	const sign = s.draw(signGen)
	const intPart = s.draw(boolean) ? s.draw(genString(digitCharGen, { min: 1, max: 5 })) : ""
	const hasDot = intPart === "" || s.draw(boolean)
	const fracPart = hasDot
		? s.draw(genString(digitCharGen, { min: intPart === "" ? 1 : 0, max: 5 }))
		: ""
	const expPart = s.draw(boolean)
		? formatExp(
				s.draw(expMarkerGen),
				s.draw(signGen),
				s.draw(int(0, 12)),
				String(s.draw(int(0, 8)))
			)
		: ""
	return `${sign}${intPart}${hasDot ? "." : ""}${fracPart}${expPart}`
}

interface PgComparePair {
	readonly a: string
	readonly b: string
	readonly longPair: boolean
}

const pgComparePairGen: Gen<PgComparePair> = weighted<PgComparePair>([
	[
		4,
		(s): PgComparePair => ({
			a: s.draw(smallDecimalGen),
			b: s.draw(smallDecimalGen),
			longPair: false
		})
	],
	[
		2,
		(s): PgComparePair => {
			const sign = s.draw(boolean) ? "-" : ""
			const intLen = s.draw(int(4_000, 20_000))
			const fracLen = s.draw(int(1_000, 8_000))
			const baseInt = s.draw(denseDigitsGen(intLen))
			const baseFrac = s.draw(denseDigitsGen(fracLen))
			const variant = s.draw(int(0, 2))
			if (variant === 0) {
				return {
					a: `${sign}${baseInt}.${baseFrac}`,
					b: `${sign}${baseInt}.${baseFrac}${Str.repeat(s.draw(int(1, 4)))("0")}`,
					longPair: true
				}
			}
			if (variant === 1) {
				return {
					a: `${sign}${baseInt}.${baseFrac}`,
					b: `${sign}${baseInt}.${mutateLateDigit(baseFrac, s.draw(int(0, 6)))}`,
					longPair: true
				}
			}
			return {
				a: `${sign}${baseInt}.${baseFrac}`,
				b: `${sign}${mutateLateDigit(baseInt, s.draw(int(0, 6)))}.${baseFrac}`,
				longPair: true
			}
		}
	]
])

const pgDiffCaseGen: Gen<PgDiffCase> = (s) => {
	const primary = s.draw(
		weighted([
			[
				3,
				(t): { readonly kind: PgDiffCase["kind"]; readonly text: string } => {
					const sign = t.draw(signGen)
					const zeroMant = t.draw(
						weighted([
							[2, (u) => Str.repeat(u.draw(int(1, 5)))("0")],
							[2, (u) => `0.${Str.repeat(u.draw(int(1, 5)))("0")}`],
							[1, (u) => `.${Str.repeat(u.draw(int(1, 4)))("0")}`]
						])
					)
					return {
						kind: "zero-exp",
						text: `${sign}${zeroMant}${formatExp(t.draw(expMarkerGen), t.draw(signGen), t.draw(int(0, 14)), t.draw(expMagnitudeGen))}`
					}
				}
			],
			[
				3,
				(t): { readonly kind: PgDiffCase["kind"]; readonly text: string } => {
					const sign = t.draw(signGen)
					const mant = `${t.draw(nonZeroDigitsGen(4))}${t.draw(boolean) ? `.${t.draw(genString(digitCharGen, { min: 0, max: 4 }))}` : ""}`
					const mag = t.draw(
						weighted([
							[4, (u) => String(u.draw(int(0, 20)))],
							[1, (u) => String(u.draw(int(16_381, 16_385)))],
							[1, (u) => String(u.draw(int(131_070, 131_074)))]
						])
					)
					return {
						kind: "leading-zero-exp",
						text: `${sign}${mant}${formatExp(t.draw(expMarkerGen), t.draw(signGen), t.draw(int(10, 18)), mag)}`
					}
				}
			],
			[
				2,
				(t): { readonly kind: PgDiffCase["kind"]; readonly text: string } => {
					const sign = t.draw(signGen)
					const fracZeros = t.draw(int(16_382, 18_000))
					const tail = t.draw(nonZeroDigitsGen(2))
					const fracLen = fracZeros + tail.length
					const target = t.draw(
						weighted([
							[2, (u) => fracLen - 16_383 + u.draw(int(-2, 2))],
							[2, (u) => fracLen + u.draw(int(-2, 2))],
							[2, (u) => fracZeros + 131_072 + u.draw(int(-2, 2))]
						])
					)
					const expSign: Sign = target < 0 ? "-" : t.draw(element(["", "+"] as const))
					return {
						kind: "small-cancel",
						text: `${sign}0.${Str.repeat(fracZeros)("0")}${tail}${formatExp(t.draw(expMarkerGen), expSign, t.draw(int(0, 12)), String(Math.abs(target)))}`
					}
				}
			],
			[
				2,
				(t): { readonly kind: PgDiffCase["kind"]; readonly text: string } => {
					const sign = t.draw(signGen)
					const intZeros = t.draw(int(131_071, 147_456))
					const lead = t.draw(nonZeroDigitGen)
					const intLen = 1 + intZeros
					const negExp = Math.max(
						0,
						t.draw(
							weighted([
								[2, (u) => intLen - 131_072 + u.draw(int(-2, 2))],
								[2, (u) => 16_383 + u.draw(int(-2, 2))]
							])
						)
					)
					return {
						kind: "large-cancel",
						text: `${sign}${lead}${Str.repeat(intZeros)("0")}${formatExp(t.draw(expMarkerGen), "-", t.draw(int(0, 12)), String(negExp))}`
					}
				}
			],
			[
				2,
				(t): { readonly kind: PgDiffCase["kind"]; readonly text: string } => {
					const sign = t.draw(signGen)
					const intPart = t.draw(denseDigitsGen(t.draw(int(131_069, 131_074))))
					const fracPart = t.draw(denseDigitsGen(t.draw(int(16_381, 16_385))))
					const expPart = t.draw(boolean)
						? formatExp(
								t.draw(expMarkerGen),
								t.draw(signGen),
								t.draw(int(0, 10)),
								String(t.draw(int(0, 3)))
							)
						: ""
					return { kind: "dense-both-limits", text: `${sign}${intPart}.${fracPart}${expPart}` }
				}
			],
			[
				2,
				(t): { readonly kind: PgDiffCase["kind"]; readonly text: string } => {
					const sign = t.draw(signGen)
					const intPart = t.draw(denseDigitsGen(t.draw(int(2_000, 20_000))))
					const fracLen = t.draw(int(2_000, 16_386))
					const fracPart = t.draw(denseDigitsGen(fracLen))
					const expMag = Math.max(0, fracLen - 16_383 + t.draw(int(-2, 2)))
					const expPart = t.draw(boolean)
						? formatExp(t.draw(expMarkerGen), t.draw(signGen), t.draw(int(0, 10)), String(expMag))
						: ""
					return { kind: "long-both", text: `${sign}${intPart}.${fracPart}${expPart}` }
				}
			],
			[
				3,
				(t): { readonly kind: PgDiffCase["kind"]; readonly text: string } => {
					const sign = t.draw(signGen)
					const intPart = t.draw(boolean)
						? `${Str.repeat(t.draw(int(0, 3)))("0")}${t.draw(genString(digitCharGen, { min: 1, max: 5 }))}`
						: ""
					const hasDot = intPart === "" || t.draw(boolean)
					const fracPart = hasDot
						? t.draw(genString(digitCharGen, { min: intPart === "" ? 1 : 0, max: 5 }))
						: ""
					const expPart = t.draw(boolean)
						? formatExp(
								t.draw(expMarkerGen),
								t.draw(signGen),
								t.draw(int(0, 12)),
								t.draw(expMagnitudeGen)
							)
						: ""
					return {
						kind: "ordinary",
						text: `${sign}${intPart}${hasDot ? "." : ""}${fracPart}${expPart}`
					}
				}
			]
		])
	)
	const pair = s.draw(pgComparePairGen)
	return {
		kind: primary.kind,
		text: primary.text,
		pairA: pair.a,
		pairB: pair.b,
		longPair: pair.longPair
	}
}

export const generatedExactDecimalSpellingsMatchPostgresNumericInAndOut = property.explore(
	pgDiffCaseGen,
	{
		needs: { client: workerClient },
		situations: [
			"leading-zero exponent accepted",
			"zero mantissa exponent past 147455 accepted",
			"exponent past PG_INT32_MAX/2 refused",
			"cancelling mantissa and exponent accepted",
			"dense significant digits at both limits accepted",
			"long integer and long fraction together accepted",
			"compare/equals on long values",
			"weight or dscale overflow refused"
		] satisfies ReadonlyArray<Reached<PgDiffSituation>>,
		check:
			({ client: clientNeed }, c: Case<PgDiffSituation>) =>
			(sample) =>
				Effect.gen(function* () {
					const client = yield* clientNeed
					const { rows } = yield* Effect.promise(() =>
						client.query<PgNumericResult>(probeQuery, [[sample.text, sample.pairA, sample.pairB]])
					)
					const mainRow = rows[0]
					const aRow = rows[1]
					const bRow = rows[2]
					assert.ok(mainRow !== undefined && aRow !== undefined && bRow !== undefined, "three rows")
					assertMatchesPg(sample.text, mainRow)
					assertMatchesPg(sample.pairA, aRow)
					assertMatchesPg(sample.pairB, bRow)

					const ra = Decimal.fromText(sample.pairA)
					const rb = Decimal.fromText(sample.pairB)
					if (ra.tag === "Read" && rb.tag === "Read") {
						const cmp = yield* Effect.promise(() =>
							client.query<{ readonly cmp: number }>(
								"SELECT CASE WHEN $1::numeric < $2::numeric THEN -1 WHEN $1::numeric > $2::numeric THEN 1 ELSE 0 END AS cmp",
								[sample.pairA, sample.pairB]
							)
						)
						const raw = cmp.rows[0]?.cmp
						const want: -1 | 0 | 1 =
							raw === -1 || raw === 0 || raw === 1
								? raw
								: assert.fail(`unexpected cmp: ${String(raw)}`)
						assert.equal(
							Decimal.compare(ra.value, rb.value),
							want,
							`compare(${ra.value}, ${rb.value})`
						)
						assert.equal(
							Decimal.equals(ra.value, rb.value),
							want === 0,
							`equals(${preview(ra.value)}, ${preview(rb.value)})`
						)
						if (sample.longPair) {
							c.note("compare/equals on long values")
						}
					}

					const expVal = Str.indexOf("e")(sample.text).pipe(
						Option.orElse(() => Str.indexOf("E")(sample.text)),
						Option.match({
							onNone: () => 0n,
							onSome: (at) => BigInt(Str.slice(at + 1)(sample.text))
						})
					)
					if (sample.kind === "leading-zero-exp" && mainRow.sqlstate === null) {
						c.note("leading-zero exponent accepted")
					} else if (sample.kind === "zero-exp" && mainRow.sqlstate === null) {
						if (expVal > 147_455n) {
							c.note("zero mantissa exponent past 147455 accepted")
						}
					} else if (
						(sample.kind === "small-cancel" || sample.kind === "large-cancel") &&
						mainRow.sqlstate === null
					) {
						c.note("cancelling mantissa and exponent accepted")
					} else if (sample.kind === "dense-both-limits" && mainRow.sqlstate === null) {
						c.note("dense significant digits at both limits accepted")
					} else if (sample.kind === "long-both" && mainRow.sqlstate === null) {
						c.note("long integer and long fraction together accepted")
					} else if (mainRow.sqlstate === "22003") {
						if (expVal > 1_073_741_823n || expVal < -1_073_741_823n) {
							c.note("exponent past PG_INT32_MAX/2 refused")
						} else {
							c.note("weight or dscale overflow refused")
						}
					}
				}),
		oracle: {
			kind: "second-implementation",
			name: "PostgreSQL 19 numeric_in, numeric_out and numeric comparison"
		},
		kept: [],
		kills: [
			{
				file: "packages/text/src/decimal.ts",
				original: "if (scale > maxFractionDigits || (!zero && sigPoint > maxIntegerDigits)) {",
				replacement: "if (scale > maxFractionDigits || sigPoint > maxIntegerDigits) {",
				why: "Zero mantissas with large positive exponents disagree with PostgreSQL 19 numeric_in."
			},
			{
				file: "packages/text/src/decimal.ts",
				original: "const sigPoint = point - first",
				replacement: "const sigPoint = point",
				why: "Leading zeros in the mantissa disagree with PostgreSQL 19 numeric_in weight stripping."
			}
		]
	}
)
