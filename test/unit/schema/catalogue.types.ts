/**
 * The scalar catalogue's signatures, held by the type checker: each `ok` is a term the engine's Scalar.Registry types,
 * at the tag stated, and each `@ts-expect-error` a term it refuses, which tsc must refuse too (an unused directive is
 * itself an error, so a signature that loosens fails the typecheck).
 */

import * as g from "@bjornpagen/grizzle-schema"

type Bool = g.Prim<"bool">

const Score = g.refinement("Score", g.int4)
const Rank = g.refinement("Rank", g.int4)
const Grade = g.refinement("Grade", Score)
const Moment = g.refinement("Moment", g.timestamp)
const Kind = g.enumeration("Kind", ["a", "b"])
const Color = g.unorderedEnumeration("Color", ["red", "blue"])
const Hue = g.refinement("Hue", Color.one)
const ShapeTag = g.enumeration("ShapeTag", ["circle", "square"])
const MarkTag = g.enumeration("MarkTag", ["circle"])
const Shape = g.sum(
	"Shape",
	ShapeTag,
	{ circle: { radius: g.int4 }, square: { side: g.int4 } },
	{ circle: g.noCheck, square: g.noCheck }
)
const Mark = g.sum("Mark", MarkTag, { circle: { radius: g.int4 } }, { circle: g.noCheck })
const shape = g.typed(Shape, "(circle,1)")

const i4 = g.int4.of(1n)
const i8 = g.int8.of(1n)
const nat = g.natural.of(1n)
const oneAndAHalf = g.Decimal.fromUnits(15n, 1)
const num = g.numeric.of(oneAndAHalf.tag === "Read" ? oneAndAHalf.value : g.Decimal.zero)
const txt = g.str.any.of("x")
const ts = g.timestamp.of("2026-01-01 00:00:00+00")
const sc = Score.of(3n)
const rk = Rank.of(3n)
const gr = Grade.of(3n)
const during = g.typed(g.range(Moment), "[2026-01-01,2026-02-01)")
const dates = g.typed(g.range(g.date), "[2026-01-01,2026-02-01)")
const v3 = g.typed(g.vector(3), "[1,2,3]")
const v4 = g.typed(g.vector(4), "[1,2,3,4]")
const rawBytes = g.bytea.any.of("\\x000fff")
const digestVal = g.sha256Of(txt)
const DigestRef = g.refinement("DigestRef", g.sha256)
const BytesRef = g.refinement("BytesRef", g.bytea.any)
const digestRefVal = g.typed(
	DigestRef,
	"\\x0000000000000000000000000000000000000000000000000000000000000000"
)
const bytesRefVal = BytesRef.of("\\x000fff")
const Emb3 = g.refinement("Emb3", g.vector(3))
const Near3 = g.checkedRefinement("Near3", g.vector(3), (v) =>
	g.lt(g.cosineDistance(v, g.vector(3).of("[1,0,0]")), g.float8.of("0.5"))
)

declare const va: g.Expr<g.Prim<"int4">, "a.x">
declare const vb: g.Expr<readonly ["refinement", "Score", g.Prim<"int4">], "b.y">
declare const vd: g.Expr<g.Prim<"sha256">, "d.digest">
declare const vdr: g.Expr<readonly ["refinement", "DigestRef", g.Prim<"sha256">], "d.ref">
declare const vbr: g.Expr<readonly ["refinement", "BytesRef", g.Bytea], "b.raw">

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
	rangeOfMoments: g.rangeOf(
		Moment.of("2026-01-01 00:00:00+00"),
		Moment.of("2026-02-01 00:00:00+00")
	) satisfies g.Expr<
		readonly ["range", readonly ["refinement", "Moment", g.Prim<"timestamp">]],
		never
	>,
	rangeOfInts: g.rangeOf(i8, g.add(i8, 1n)) satisfies g.Expr<
		readonly ["range", g.Prim<"int8">],
		never
	>,
	enumOrder: g.lt(Kind.value.a, Kind.value.b) satisfies g.Expr<Bool, never>,
	refinedEquality: g.eq(sc, Score.of(4n)) satisfies g.Expr<Bool, never>,
	refinedOrder: g.lt(sc, Score.of(4n)) satisfies g.Expr<Bool, never>,
	refinedAgainstBase: g.ge(sc, i4) satisfies g.Expr<Bool, never>,
	baseAgainstRefined: g.le(i4, sc) satisfies g.Expr<Bool, never>,
	refinedBetweenBase: g.between(sc, i4, Score.of(9n)) satisfies g.Expr<Bool, never>,
	refinedOfRefined: g.gt(gr, sc) satisfies g.Expr<Bool, never>,
	refinedVariables: g.gt(vb, vb) satisfies g.Expr<Bool, "b.y">,
	text: g.charLength(g.concat(txt, "y")) satisfies g.Expr<g.Prim<"int4">, never>,
	distance: g.cosineDistance(v3, v3) satisfies g.Expr<g.Prim<"float8">, never>,
	distanceRefined: g.cosineDistance(Emb3.of("[1,0,0]"), Near3.of("[1,0,0]")) satisfies g.Expr<
		g.Prim<"float8">,
		never
	>,
	pointIn: g.pointIn(Moment.of("2026-01-15 00:00:00+00"), during) satisfies g.Expr<Bool, never>,
	leastAtBase: g.least(sc, sc) satisfies g.Expr<g.Prim<"int4">, never>,
	listed: g.isIn(i4, [1n, g.int4.of(2n)]) satisfies g.Expr<Bool, never>,
	shard: g.shard(16n, txt, i4) satisfies g.Expr<g.Prim<"int4">, never>,
	later: g.plusMillis(ts, 5n) satisfies g.Expr<g.Prim<"timestamp">, never>,
	variables: g.greatest(va, g.mul(vb, 2n)) satisfies g.Expr<g.Prim<"int4">, "a.x" | "b.y">,
	betweenVariables: g.between(va, 1n, g.cast(g.int4, vb)) satisfies g.Expr<Bool, "a.x" | "b.y">,
	armTag: g.eq(g.sumTag(shape), Shape.tag.circle) satisfies g.Expr<Bool, never>,
	hexBytes: g.hex(rawBytes) satisfies g.Expr<g.Text, never>,
	hexSha256: g.hex(digestVal) satisfies g.Expr<g.Text, never>,
	hexHmac: g.hex(g.hmacSha256(txt, digestVal)) satisfies g.Expr<g.Text, never>,
	hexRefinedSha256Val: g.hex(digestRefVal) satisfies g.Expr<g.Text, never>,
	hexRefinedBytesVal: g.hex(bytesRefVal) satisfies g.Expr<g.Text, never>,
	hexRefinedSha256: g.hex(vdr) satisfies g.Expr<g.Text, "d.ref">,
	hexRefinedBytes: g.hex(vbr) satisfies g.Expr<g.Text, "b.raw">,
	hexVariables: g.hex(vd) satisfies g.Expr<g.Text, "d.digest">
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
	// @ts-expect-error two refinements of one base are two types to an ordering
	otherRefinement: g.lt(sc, rk),
	// @ts-expect-error two refinements of one base are two types to an ordering, either way round
	otherRefinementLeft: g.ge(rk, sc),
	// @ts-expect-error a refinement over another refinement orders against that one, not against its base's other refinement
	refinedOfOther: g.lt(gr, rk),
	// @ts-expect-error a bound of another refinement than the argument's
	otherRefinementBound: g.between(sc, rk, i4),
	// @ts-expect-error a refinement of an unordered base has no order
	unorderedRefinement: g.lt(Hue.of("red"), Hue.of("blue")),
	// @ts-expect-error vectors of two dimension counts
	dimensions: g.cosineDistance(v3, v4),
	// @ts-expect-error refined vector and vector of two dimension counts
	refinedVectorDimensions: g.cosineDistance(Emb3.of("[1,0,0]"), v4),
	// @ts-expect-error a float's `=` is no identity (-0 = 0)
	floatEquality: g.eq(g.float8.of("1"), g.float8.of("2")),
	// @ts-expect-error no range type of text
	textRange: g.range(g.str.any),
	// @ts-expect-error a range of two endpoint types
	rangeOfTwoTypes: g.rangeOf(i8, i4),
	// @ts-expect-error no range of text
	rangeOfText: g.rangeOf(txt, "y"),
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
	dropsVariable: g.add(va, vb) satisfies g.Expr<g.Prim<"int4">, "a.x">,
	// @ts-expect-error hex takes bytes or a sha256, never text
	hexOfText: g.hex(txt),
	// @ts-expect-error hex takes bytes or a sha256, never a host string
	hexOfString: g.hex("deadbeef"),
	// @ts-expect-error hex takes bytes or a sha256, never an int4
	hexOfInt: g.hex(i4)
}

const oneRead = g.Decimal.ofInteger(1n)
const oneDecimal: g.Decimal = oneRead.tag === "Read" ? oneRead.value : g.Decimal.zero
const Currency = g.str.bytes(3)
const Rates = g.constant("Rates", { code: Currency, rate: g.numeric }, (r) => [r.code], [
	{ code: Currency.of("usd"), rate: g.numeric.of(oneDecimal) }
])
const Labels = g.constant("Labels", { label: g.str.any }, (r) => [r.label], [
	{ label: g.str.any.of("a") }
])
declare const code: g.Expr<g.Text, "o.currency">
type ShapeTy = readonly ["sum", "Shape", readonly ["enum", "ShapeTag", "ordered"]]
declare const shapeOf: g.Expr<ShapeTy, "s.shape">

export const sumsAndConstants = {
	made: Shape.make.circle({ radius: g.int4.of(2n) }) satisfies g.Expr<ShapeTy, never>,
	madeReading: Shape.make.square({ side: va }) satisfies g.Expr<ShapeTy, "a.x">,
	analysed: Shape.cases(shapeOf, {
		circle: (c) => g.mul(c.radius, 2n),
		square: (s) => g.add(s.side, va)
	}) satisfies g.Expr<g.Prim<"int4">, "s.shape" | "a.x">,
	has: g.constantHas(Rates, { code }) satisfies g.Expr<Bool, "o.currency">,
	at: g.constantAt(Rates, { code }, (r) => r.rate) satisfies g.Expr<g.Numeric, "o.currency">
}

export const sumsAndConstantsRefused = {
	// @ts-expect-error an arm's attribute left out
	missingAttribute: Shape.make.circle({}),
	// @ts-expect-error an attribute the arm does not have
	extraAttribute: Shape.make.circle({ radius: g.int4.of(1n), side: g.int4.of(1n) }),
	// @ts-expect-error an attribute of another type
	wrongAttribute: Shape.make.circle({ radius: g.int8.of(1n) }),
	// @ts-expect-error an arm the sum does not have
	noSuchMake: Shape.make.triangle,
	// @ts-expect-error an arm left out of the case analysis
	notExhaustive: Shape.cases(shapeOf, { circle: (c) => c.radius }),
	// @ts-expect-error arms of two types
	twoTypes: Shape.cases(shapeOf, { circle: (c) => c.radius, square: () => g.int8.of(1n) }),
	// @ts-expect-error a case analysis over another sum's arms
	otherSum: Mark.cases(shapeOf, { circle: (c) => c.radius }),
	// @ts-expect-error an arm reading another arm's attribute
	otherArmAttribute: Shape.cases(shapeOf, { circle: (c) => c.side, square: (s) => s.side }),
	// @ts-expect-error a key of the wrong type
	keyType: g.constantHas(Rates, { code: g.int4.of(1n) }),
	// @ts-expect-error a key attribute missing
	keyMissing: g.constantHas(Rates, {}),
	// @ts-expect-error a non-key attribute in the key
	keyExtra: g.constantHas(Rates, { code, rate: g.numeric.of(oneDecimal) }),
	// @ts-expect-error a relation that is no constant
	notConstant: g.constantHas(Shape, { code }),
	// @ts-expect-error the attribute of another constant
	otherConstant: g.constantAt(Rates, { code }, () => Labels.row.label) satisfies g.Expr<
		g.Numeric,
		"o.currency"
	>
}

declare const aQuery: g.QueryProgram<g.NoParams>
declare const aWrite: g.Program<g.NoParams>
const alignView = g.appResource(
	"align",
	new TextEncoder().encode("<html></html>"),
	{ connect: [], resource: [], frame: [], baseUri: [] },
	g.prefersBorder
)
/** An app's document is its built bytes: a string, which the description would hold to NFC, is no document. */
export const textView = g.appResource(
	"text",
	// @ts-expect-error a document is bytes (Uint8Array), never a string
	"<html></html>",
	{ connect: [], resource: [], frame: [], baseUri: [] },
	g.prefersBorder
)
const reason = g.choiceField("reason", "Reason", "Why", [{ value: "teaches", title: "It teaches" }])

export const tools = {
	read: g.tool(aQuery, "Read", g.unconfirmed, g.viewless(g.forModel)),
	write: g.tool(
		aWrite,
		"Write",
		g.elicit("Sure?", [reason, g.yesNoField("ok", "OK", "Go on")]),
		g.noView
	),
	shown: g.tool(aWrite, "Shown", g.unconfirmed, g.appView(alignView, g.forModelAndApp))
}

export const toolsRefused = {
	// @ts-expect-error a query's calls are never confirmed
	confirmedRead: g.tool(aQuery, "Read", g.elicit("Sure?", []), g.noView),
	// @ts-expect-error a view names its resource by value, not by its name
	viewByName: g.tool(aQuery, "Read", g.unconfirmed, g.appView("align", g.forApp)),
	// @ts-expect-error a visibility is a value, not a string
	visibilityText: g.viewless("model"),
	// @ts-expect-error a confirmation field is made by its constructor
	rawField: g.elicit("Sure?", [{ kind: "text", name: "n", title: "N", description: "D" }]),
	// @ts-expect-error a text resource is no app view
	textAsView: g.appView(g.textResource("guide", "text"), g.forApp)
}

declare const orderLine: g.QueryProgram<{
	readonly order: typeof g.int8
	readonly line: typeof g.int4
}>
const digestsSpec = g.relationParam({ digest: g.sha256 })
declare const ordersOf: g.QueryProgram<{
	readonly buyer: typeof g.uuid
	readonly digests: typeof digestsSpec
}>

export const routes = {
	get: g.route(g.GET, orderLine, (p) => ["orders", p.order, "lines", p.line]) satisfies g.Route,
	getWithQuery: g
		.route(g.GET, orderLine, (p) => ["orders", p.order])
		.query((p) => [g.queryParam(p.line)]) satisfies g.Route,
	getWithDefaultQuery: g
		.route(g.GET, orderLine, () => ["orders"])
		.query((p) => [g.queryParamAs("o", p.order), g.queryDefault(p.line, "1")])
		.cache(g.cachePrivateMaxAge(60)) satisfies g.Route,
	getImmutable: g
		.route(g.GET, orderLine, (p) => ["orders", p.order, "lines", p.line])
		.cache(g.cacheImmutable) satisfies g.Route,
	getValidator: g
		.route(g.GET, orderLine, (p) => ["orders", p.order])
		.validator((p) => p.line, g.bodyValidator("validator", "stamp", "matched")) satisfies g.Route,
	post: g
		.route(g.POST, ordersOf, (p) => ["buyers", p.buyer, "orders"])
		.status(201) satisfies g.Route,
	postBare: g.route(g.POST, ordersOf, () => ["orders"]) satisfies g.Route,
	put: g
		.route(g.PUT, orderLine, (p) => ["orders", p.order])
		.ifMatch((p) => p.line)
		.status(200) satisfies g.Route,
	patch: g.route(g.PATCH, orderLine, (p) => ["orders", p.order]).status(202) satisfies g.Route,
	del: g
		.route(g.DELETE, orderLine, (p) => ["orders", p.order, "lines", p.line])
		.status(204) satisfies g.Route
}

export const routesRefused = {
	// @ts-expect-error a GET leaving a parameter unbound is not a complete g.Route
	unbound: g.route(g.GET, orderLine, (p) => ["orders", p.order]) satisfies g.Route,
	// @ts-expect-error a parameter bound twice in path
	twice: g.route(g.POST, orderLine, (p) => ["orders", p.order, p.order]),
	pathAndQueryTwice: g
		.route(g.GET, orderLine, (p) => ["orders", p.order])
		// @ts-expect-error a parameter bound in both path and query
		.query((p) => [g.queryParam(p.order)]),
	queryNameTwice: g
		.route(g.GET, orderLine, () => ["orders"])
		// @ts-expect-error a query URL name declared twice
		.query((p) => [g.queryParamAs("x", p.order), g.queryParamAs("x", p.line)]),
	// @ts-expect-error a GET route cannot declare status 204
	getStatus204: g.route(g.GET, orderLine, (p) => ["orders", p.order, "lines", p.line]).status(204),
	// @ts-expect-error a write route cannot declare cacheImmutable
	putCacheImmutable: g.route(g.PUT, orderLine, (p) => ["orders", p.order]).cache(g.cacheImmutable),
	// @ts-expect-error a GET route cannot declare ifMatch
	getIfMatch: g.route(g.GET, orderLine, (p) => ["orders", p.order]).ifMatch((p) => p.line),
	putValidator: g
		.route(g.PUT, orderLine, (p) => ["orders", p.order])
		// @ts-expect-error a write route cannot declare validator
		.validator((p) => p.line, g.rowValidator("stamp", "matched")),
	ifMatchDup: g
		.route(g.PUT, orderLine, (p) => ["orders", p.order])
		// @ts-expect-error If-Match cannot rebind a path-bound parameter
		.ifMatch((p) => p.order),
	// @ts-expect-error a relation parameter is no path segment
	relationSegment: g.route(g.POST, ordersOf, (p) => ["orders", p.digests]),
	// @ts-expect-error a GET cannot bind a relation parameter
	getRelation: g.route(g.GET, ordersOf, (p) => ["buyers", p.buyer]),
	// @ts-expect-error a parameter the program does not have
	noSuchParam: g.route(g.GET, orderLine, (p) => [p.order, p.line, p.buyer]),
	// @ts-expect-error a method is a value
	methodText: g.route("GET", orderLine, (p) => [p.order, p.line])
}

export const extrema = {
	greatestOfThree: g.greatest(va, 1n, g.cast(g.int4, vb)) satisfies g.Expr<
		g.Prim<"int4">,
		"a.x" | "b.y"
	>,
	leastOfFour: g.least(i4, 2n, 3n, i4) satisfies g.Expr<g.Prim<"int4">, never>
}

export const extremaRefused = {
	// @ts-expect-error an extremum of one value
	ofOne: g.greatest(i4),
	// @ts-expect-error a later value of another type
	laterType: g.least(i4, 1n, i8)
}

const FiniteShare = g.checkedRefinement("FiniteShare", g.float8, (x) =>
	g.and(g.isFinite(x), g.ge(x, g.float8.of("0")), g.le(x, g.float8.of("1")))
)

export const finite = {
	ofFloat: g.isFinite(g.float8.of("1")) satisfies g.Expr<Bool, never>,
	ofNumeric: g.isFinite(num) satisfies g.Expr<Bool, never>,
	refinementBase: FiniteShare
}

export const finiteRefused = {
	// @ts-expect-error an integer has no value past the finite ones
	ofInt: g.isFinite(i4),
	// @ts-expect-error a refinement is tested at its base
	ofRefinement: g.isFinite(FiniteShare.of("0.5"))
}

const Pairs = g.relation("Pairs", { k: g.int8, v: g.int8 }, (r) => [r.k])
const PairsLayer = g.schema("PairsLayer", [Pairs], [])

/** Operators nested in a projection keep their variables (a host operand never widens them to string). */
export const nestedHeads = {
	guarded: g.query("guarded", PairsLayer).rule((r) => {
		const { t } = r.vars({ t: Pairs })
		return r
			.atom(Pairs, { k: t.k, v: t.v })
			.project({ u: g.cond(g.ne(t.v, 0n), g.div(t.k, t.v), t.k), w: g.greatest(t.k, 1n, t.v) })
	}),
	compared: g.query("compared", PairsLayer).rule((r) => {
		const { t } = r.vars({ t: Pairs })
		return r
			.atom(Pairs, { k: t.k, v: t.v })
			.project({ big: g.gt(t.v, 1n), finite: g.isFinite(g.cast(g.float8, t.v)) })
	})
}

/** Terms built with no expected type still read their operands' variables. */
const madeFree = Shape.make.square({ side: va })
const analysedFree = Shape.cases(shapeOf, {
	circle: (c) => c.radius,
	square: (s) => g.add(s.side, va)
})
const hasFree = g.constantHas(Rates, { code })
const comparedFree = g.ne(va, 0n)
export const inferred = {
	made: madeFree satisfies g.Expr<ShapeTy, "a.x">,
	analysed: analysedFree satisfies g.Expr<g.Prim<"int4">, "s.shape" | "a.x">,
	has: hasFree satisfies g.Expr<Bool, "o.currency">,
	compared: comparedFree satisfies g.Expr<Bool, "a.x">
}

export const nestedHeadsRefused = {
	unbound: g.query("unbound", PairsLayer).rule((r) => {
		const { t, s } = r.vars({ t: Pairs, s: Pairs })
		// @ts-expect-error a projection reading a variable no atom binds
		return r.atom(Pairs, { k: t.k, v: t.v }).project({ u: g.cond(g.ne(s.v, 0n), t.k, t.v) })
	})
}
