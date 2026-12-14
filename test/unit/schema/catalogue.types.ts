/**
 * The scalar catalogue's signatures, held by the type checker: each `ok` is a term the engine's Scalar.Registry types,
 * at the tag stated, and each `@ts-expect-error` a term it refuses, which tsc must refuse too (an unused directive is
 * itself an error, so a signature that loosens fails the typecheck).
 */

import * as g from "@bjornpagen/grizzle-schema"

type Bool = g.Prim<"bool">

const Score = g.refinement("Score", g.int4)
const Moment = g.refinement("Moment", g.timestamp)
const Kind = g.enumeration("Kind", ["a", "b"])
const Color = g.unorderedEnumeration("Color", ["red", "blue"])
const Shape = g.sum("Shape", { circle: { radius: g.int4 }, square: { side: g.int4 } })
const Mark = g.sum("Mark", { circle: { radius: g.int4 } })
const shape = g.typed(Shape, "(circle,1)")

const i4 = g.int4.of(1n)
const i8 = g.int8.of(1n)
const nat = g.natural.of(1n)
const num = g.numeric.of("1.5")
const txt = g.str.any.of("x")
const ts = g.timestamp.of("2026-01-01 00:00:00+00")
const sc = Score.of(3n)
const during = g.typed(g.range(Moment), "[2026-01-01,2026-02-01)")
const dates = g.typed(g.range(g.date), "[2026-01-01,2026-02-01)")
const v3 = g.typed(g.vector(3), "[1,2,3]")
const v4 = g.typed(g.vector(4), "[1,2,3,4]")

declare const va: g.Expr<g.Prim<"int4">, "a.x">
declare const vb: g.Expr<readonly ["refinement", "Score", g.Prim<"int4">], "b.y">

export const accepted = {
	addition: g.add(i4, 1n) satisfies g.Expr<g.Prim<"int4">, never>,
	atBase: g.add(sc, i4) satisfies g.Expr<g.Prim<"int4">, never>,
	naturalDifference: g.sub(nat, nat) satisfies g.Expr<g.Prim<"int8">, never>,
	quotient: g.quot(i4, 2n) satisfies g.Expr<g.Prim<"int8">, never>,
	rounded: g.round(num, 2n) satisfies g.Expr<g.Numeric, never>,
	refinedBound: g.upper(during) satisfies g.Expr<
		readonly ["refinement", "Moment", g.Prim<"timestamp">],
		never
	>,
	dateWidth: g.width(dates) satisfies g.Expr<g.Prim<"int4">, never>,
	enumOrder: g.lt(Kind.value.a, Kind.value.b) satisfies g.Expr<Bool, never>,
	refinedEquality: g.eq(sc, Score.of(4n)) satisfies g.Expr<Bool, never>,
	text: g.charLength(g.concat(txt, "y")) satisfies g.Expr<g.Prim<"int4">, never>,
	distance: g.cosineDistance(v3, v3) satisfies g.Expr<g.Prim<"float8">, never>,
	pointIn: g.pointIn(Moment.of("2026-01-15 00:00:00+00"), during) satisfies g.Expr<Bool, never>,
	leastAtBase: g.least(sc, sc) satisfies g.Expr<g.Prim<"int4">, never>,
	listed: g.isIn(i4, 1n, g.int4.of(2n)) satisfies g.Expr<Bool, never>,
	shard: g.shard(16n, txt, i4) satisfies g.Expr<g.Prim<"int4">, never>,
	later: g.plusMillis(ts, 5n) satisfies g.Expr<g.Prim<"timestamp">, never>,
	variables: g.greatest(va, g.mul(vb, 2n)) satisfies g.Expr<g.Prim<"int4">, "a.x" | "b.y">,
	betweenVariables: g.between(va, 1n, g.cast(g.int4, vb)) satisfies g.Expr<Bool, "a.x" | "b.y">,
	armTag: g.eq(g.sumTag(shape), Shape.tag.circle) satisfies g.Expr<Bool, never>
}

export const refused = {
	// @ts-expect-error int4 and int8 are two types
	twoTypes: g.add(i4, i8),
	// @ts-expect-error text has no addition
	textAddition: g.add(txt, txt),
	// @ts-expect-error round is numeric's alone
	roundInt: g.round(i4, 2n),
	// @ts-expect-error a tstzrange has no width
	timestampWidth: g.width(during),
	// @ts-expect-error an unordered enumeration has no order
	unorderedOrder: g.lt(Color.value.red, Color.value.blue),
	// @ts-expect-error a refinement is ordered at its base, by a cast
	refinedOrder: g.lt(sc, sc),
	// @ts-expect-error vectors of two dimension counts
	dimensions: g.cosineDistance(v3, v4),
	// @ts-expect-error a float's `=` is no identity (-0 = 0)
	floatEquality: g.eq(g.float8.of("1"), g.float8.of("2")),
	// @ts-expect-error no range type of text
	textRange: g.range(g.str.any),
	// @ts-expect-error a text where an int4 goes
	textAsInt: g.add(i4, "1"),
	// @ts-expect-error a refinement and its base are two types to a comparison
	refinedAndBase: g.eq(sc, i4),
	// @ts-expect-error the tag of a term that is no sum
	tagOfInt: g.sumTag(i4),
	// @ts-expect-error a point of another type than the range's endpoint
	pointType: g.pointIn(ts, during),
	// @ts-expect-error an arm tag of another sum
	otherSumTag: g.eq(g.sumTag(shape), Mark.tag.circle),
	// @ts-expect-error an arm the sum does not have
	noSuchArm: Shape.tag.triangle,
	// @ts-expect-error an arm tag is no text
	tagAsText: g.eq(g.sumTag(shape), "circle"),
	// @ts-expect-error the result reads b.y too
	dropsVariable: g.add(va, vb) satisfies g.Expr<g.Prim<"int4">, "a.x">
}
