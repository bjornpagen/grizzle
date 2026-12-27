/**
 * A host's rows of a relation's caller, held by the type checker: `g.CallerRow<typeof R>` is the runtime wire value of
 * each attribute R's caller writes, none the database writes (matching generated `.schema.g.d.ts` and `packages/run`),
 * and `g.CallerRows<typeof L>` is that row of each relation a layer and its bases hold that its caller writes, by name.
 * Each `@ts-expect-error` states a row tsc must refuse (an unused directive is itself an error, so a form that loosens
 * fails the typecheck).
 */

import * as g from "@bjornpagen/grizzle-schema"

const Level = g.enumeration("Level", ["a", "b"])
const Grade = g.relation(
	"Grade",
	{ level: Level.one, points: g.int8, at: g.transactionTime(g.timestamp) },
	(r) => [r.level]
)
const Note = g.relation("Note", { id: g.int8, text: g.str.bytes(80) }, (r) => [r.id])
const Base = g.schema("RowsBase", [Grade], [])
const L = g.layer("Rows", [Base], [Note], [])

export const grade: g.CallerRow<typeof Grade> = { level: "a", points: 4n }
export const rows: g.CallerRows<typeof L> = {
	Grade: { level: "b", points: 3n },
	Note: { id: 1n, text: "kept" }
}

/** Where a relation's wire types match its literal types (int8, enumeration), a caller row also passes to `g.tuples`. */
export const literal = g.tuples(Grade, [grade])

// @ts-expect-error the database writes `at`, never its caller
export const stamped: g.CallerRow<typeof Grade> = { level: "a", points: 4n, at: 0n }
// @ts-expect-error a row lacks no attribute its caller writes
export const lacking: g.CallerRow<typeof Grade> = { level: "a" }
// @ts-expect-error a value of no value of its type
export const outside: g.CallerRow<typeof Grade> = { level: "c", points: 4n }
// @ts-expect-error a relation the layer does not hold
export const stray: g.CallerRows<typeof L>["Other"] = { id: 1n }

const Count = g.refinement("Count", g.int4)
const SmallCount = g.refinement("SmallCount", Count)
const Moment = g.refinement("Moment", g.timestamp)
const DueDay = g.refinement("DueDay", g.date)
const Score = g.refinement("Score", g.float8)
const Payload = g.refinement("Payload", g.bytea.bytes(32))
const Code = g.refinement("Code", g.str.matching(g.regex("^c_[0-9]+$")))
const WholeCount = g.refinement("WholeCount", g.integral)
const FixedAmount = g.refinement("FixedAmount", g.numericOf(10, 2))
const PayloadTag = g.enumeration("PayloadTag", ["count", "measure", "at", "bytes"])
const PayloadSum = g.sum(
	"PayloadSum",
	PayloadTag,
	{
		count: { n: g.int4 },
		measure: { x: g.float8 },
		at: { when: g.timestamp },
		bytes: { raw: g.bytea.any }
	},
	{ count: g.noCheck, measure: g.noCheck, at: g.noCheck, bytes: g.noCheck }
)

const WireRowRel = g.relation(
	"WireRowRel",
	{
		i2: g.int2,
		i4: g.int4,
		i8: g.int8,
		nat: g.natural,
		f4: g.float4,
		f8: g.float8,
		day: g.date,
		when: g.timestamp,
		raw: g.bytea.any,
		utf8Raw: g.bytea.utf8(64),
		digest: g.sha256,
		amount: g.numeric,
		fixed: g.numericOf(10, 2),
		whole: g.integral,
		flag: g.bool,
		code: Code,
		refinedI4: Count,
		nestedI4: SmallCount,
		moment: Moment,
		refinedDay: DueDay,
		refinedF8: Score,
		refinedBytes: Payload,
		refinedWhole: WholeCount,
		refinedFixed: FixedAmount,
		cell: PayloadSum
	},
	(r) => [r.i8]
)

type WireRow = g.CallerRow<typeof WireRowRel>

const sampleBytes = new Uint8Array([1, 2, 3])
const sampleDigest = g.Sha256.ofBytes(sampleBytes)
const sampleDecimalRead = g.Decimal.ofInteger(42n)
const sampleDecimal: g.Decimal =
	sampleDecimalRead.tag === "Read" ? sampleDecimalRead.value : g.Decimal.zero

export const wireRowValid: WireRow = {
	i2: 1,
	i4: 2,
	i8: 3n,
	nat: 4n,
	f4: 1.5,
	f8: 2.5,
	day: 20_000,
	when: 1_700_000_000_000_000n,
	raw: sampleBytes,
	utf8Raw: sampleBytes,
	digest: sampleDigest,
	amount: sampleDecimal,
	fixed: sampleDecimal,
	whole: 9n,
	flag: true,
	code: "c_1",
	refinedI4: 5,
	nestedI4: 6,
	moment: 1_700_000_000_000_000n,
	refinedDay: 20_001,
	refinedF8: 9.5,
	refinedBytes: sampleBytes,
	refinedWhole: 10n,
	refinedFixed: sampleDecimal,
	cell: { tag: "measure", x: 3.25 }
}

export const wireRowChecks = {
	i2: wireRowValid.i2 satisfies number,
	i4: wireRowValid.i4 satisfies number,
	i8: wireRowValid.i8 satisfies bigint,
	nat: wireRowValid.nat satisfies bigint,
	f4: wireRowValid.f4 satisfies number,
	f8: wireRowValid.f8 satisfies number,
	day: wireRowValid.day satisfies number,
	when: wireRowValid.when satisfies bigint,
	raw: wireRowValid.raw satisfies Uint8Array,
	utf8Raw: wireRowValid.utf8Raw satisfies Uint8Array,
	digest: wireRowValid.digest satisfies g.Sha256,
	amount: wireRowValid.amount satisfies g.Decimal,
	fixed: wireRowValid.fixed satisfies g.Decimal,
	whole: wireRowValid.whole satisfies bigint,
	flag: wireRowValid.flag satisfies boolean,
	refinedI4: wireRowValid.refinedI4 satisfies number,
	nestedI4: wireRowValid.nestedI4 satisfies number,
	moment: wireRowValid.moment satisfies bigint,
	refinedDay: wireRowValid.refinedDay satisfies number,
	refinedF8: wireRowValid.refinedF8 satisfies number,
	refinedBytes: wireRowValid.refinedBytes satisfies Uint8Array,
	refinedWhole: wireRowValid.refinedWhole satisfies bigint,
	refinedFixed: wireRowValid.refinedFixed satisfies g.Decimal,
	sumCount: { tag: "count", n: 7 } satisfies WireRow["cell"],
	sumAt: { tag: "at", when: 0n } satisfies WireRow["cell"],
	sumBytes: { tag: "bytes", raw: sampleBytes } satisfies WireRow["cell"]
}

export const wireRowRefused = {
	// @ts-expect-error int2 is number on the wire, never bigint
	i2Bigint: { ...wireRowValid, i2: 1n } satisfies WireRow,
	// @ts-expect-error int4 is number on the wire, never bigint
	i4Bigint: { ...wireRowValid, i4: 2n } satisfies WireRow,
	// @ts-expect-error float4 is number on the wire, never string
	f4String: { ...wireRowValid, f4: "1.5" } satisfies WireRow,
	// @ts-expect-error float8 is number on the wire, never string
	f8String: { ...wireRowValid, f8: "2.5" } satisfies WireRow,
	// @ts-expect-error date is epoch-day number on the wire, never ISO string
	dayString: { ...wireRowValid, day: "2026-01-01" } satisfies WireRow,
	// @ts-expect-error timestamp is epoch-microsecond bigint on the wire, never ISO string
	whenString: { ...wireRowValid, when: "2026-01-01 00:00:00+00" } satisfies WireRow,
	// @ts-expect-error bytea is Uint8Array on the wire, never hex string
	rawString: { ...wireRowValid, raw: "\\x0102" } satisfies WireRow,
	// @ts-expect-error bytea.utf8 is Uint8Array on the wire, never string
	utf8RawString: { ...wireRowValid, utf8Raw: "abc" } satisfies WireRow,
	// @ts-expect-error sha256 requires branded Sha256, never raw Uint8Array
	digestRaw: { ...wireRowValid, digest: sampleBytes } satisfies WireRow,
	// @ts-expect-error numeric requires Decimal, never raw string
	amountRaw: { ...wireRowValid, amount: "42" } satisfies WireRow,
	// @ts-expect-error integral is bigint, never Decimal
	wholeDecimal: { ...wireRowValid, whole: sampleDecimal } satisfies WireRow,
	// @ts-expect-error pattern refinement keeps its pattern type
	badCode: { ...wireRowValid, code: "x" } satisfies WireRow,
	// @ts-expect-error refinement over int4 is number on the wire, never bigint
	refinedI4Bigint: { ...wireRowValid, refinedI4: 5n } satisfies WireRow,
	// @ts-expect-error nested refinement over int4 is number on the wire, never bigint
	nestedI4Bigint: { ...wireRowValid, nestedI4: 6n } satisfies WireRow,
	// @ts-expect-error refinement over timestamp is bigint on the wire, never string
	momentString: { ...wireRowValid, moment: "2026-01-01 00:00:00+00" } satisfies WireRow,
	// @ts-expect-error refinement over date is number on the wire, never string
	refinedDayString: { ...wireRowValid, refinedDay: "2026-01-01" } satisfies WireRow,
	// @ts-expect-error refinement over float8 is number on the wire, never string
	refinedF8String: { ...wireRowValid, refinedF8: "9.5" } satisfies WireRow,
	// @ts-expect-error refinement over bytea is Uint8Array on the wire, never string
	refinedBytesString: { ...wireRowValid, refinedBytes: "\\x01" } satisfies WireRow,
	// @ts-expect-error sum arm int4 is number on the wire, never bigint
	sumCountBigint: { ...wireRowValid, cell: { tag: "count", n: 7n } } satisfies WireRow,
	// @ts-expect-error sum arm float8 is number on the wire, never string
	sumMeasureString: { ...wireRowValid, cell: { tag: "measure", x: "3.25" } } satisfies WireRow,
	// @ts-expect-error sum arm timestamp is bigint on the wire, never string
	sumAtString: { ...wireRowValid, cell: { tag: "at", when: "2026-01-01" } } satisfies WireRow,
	// @ts-expect-error sum arm bytea is Uint8Array on the wire, never string
	sumBytesString: { ...wireRowValid, cell: { tag: "bytes", raw: "\\x01" } } satisfies WireRow
}
