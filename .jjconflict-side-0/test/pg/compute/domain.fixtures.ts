/** What the property of domain.test.ts reads: its domain Rate, its literals and its evaluator schema. */
import { array, element, type Gen, int, weighted, steeredAt } from "@bjornpagen/testing/gen"
import { pipe, String as Str } from "effect"
import { computeCore } from "#compiler/scalar/compute/builders.ts"
import { evaluatorTemplate } from "#test/support/pg/compute/support.ts"
import { testDomain, testPg } from "#test/support/unit/compute/support.ts"

/**
 * The evaluator's schema (compute/support.ts evaluatorTemplate) each case's transaction creates its declared domain in
 * and casts its literals over, the domain undone with the transaction.
 */
export const domainEvaluator = evaluatorTemplate(import.meta, "domain evaluator")

/** The domain the rounding property casts into: a rate of numeric(7, 6) within [0, 1]. */
export const Rate = testDomain("Rate", testPg.numericOf(7, 6), (x) =>
	computeCore.between(x, 0n, 1n)
)

/**
 * What the domain cast did with a literal: admitted it as written, rounded it to Rate's scale and admitted that, or
 * refused it.
 */
export type RoundingFeature =
	| "a literal the cast admits as written"
	| "a literal past Rate's scale the cast rounds into Rate"
	| "a literal the cast refuses"

/** Rate's literal the cast admits as written: within its bounds, of four fraction digits. */
const writtenEdges = ["0.0625"] as const

/**
 * Rate's literals past its scale that the cast rounds into its bounds: less than a half-unit of its scale either side of
 * 0, a half-unit above it, and the same about 1.
 */
const roundedEdges = [
	"0.0000005",
	"0.0000004",
	"-0.0000004",
	"0.9999994",
	"0.9999995",
	"0.99999949",
	"1.0000004",
	"1.00000049999"
] as const

/** Rate's literals the cast refuses: past its bounds once rounded, past its typmod, and NaN. */
const refusedEdges = ["-0.0000005", "1.0000005", "1.5", "9.9999995", "10", "NaN"] as const

/** Rate's rounding edges: values a half-unit of its scale either side of its bounds, and a few beyond its typmod. */
const roundingEdges = [...writtenEdges, ...roundedEdges, ...refusedEdges] as const

/** A literal of eight fraction digits about Rate's bounds. */
const roundingLiteral: Gen<string> = (source) =>
	`${source.draw(int(-1, 1))}.${pipe(String(source.draw(int(0, 99999999))), Str.padStart(8, "0"))}`

/** A batch of literals cast into Rate: its edges weighted among the drawn ones. */
const drawnBatch: Gen<ReadonlyArray<string>> = array(
	weighted<string>([
		[1, element(roundingEdges)],
		[8, roundingLiteral]
	]),
	{ min: 1, max: 300 }
)

/** A drawn batch with one of `edges` beside it. */
const besides =
	(edges: readonly [string, ...ReadonlyArray<string>]): Gen<ReadonlyArray<string>> =>
	(s) => [...s.draw(drawnBatch), s.draw(element(edges))]

/**
 * The batches, aimed: a turn aimed at what the cast does is a drawn batch beside an edge it does that to, so it reaches
 * that situation, whatever the batch drew.
 */
export const roundingBatch = steeredAt(drawnBatch, {
	"a literal the cast admits as written": besides(writtenEdges),
	"a literal past Rate's scale the cast rounds into Rate": besides(roundedEdges),
	"a literal the cast refuses": besides(refusedEdges)
})
