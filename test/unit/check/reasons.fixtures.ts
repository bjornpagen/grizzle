/** What the properties of reasons.test.ts read: its spaces, models and helpers. */

import type * as Result from "@bjornpagen/grizzle-text/base/result"
import { assert, defined } from "@bjornpagen/testing/assert"
import {
	aimed,
	type Aimed,
	codePoint,
	constant,
	element,
	type Gen,
	int,
	map,
	oneOf,
	string
} from "@bjornpagen/testing/gen"
import { type Corrupted, corrupted, type CorruptedFeature } from "@bjornpagen/testing/lsw"
import { bigint as bigintGen, double } from "@bjornpagen/testing/values"
import { regex } from "arkregex"
import { Array as Arr, Option } from "effect"
import { checkQuery } from "#compiler/check/index.ts"
import type { CompileError, CompileReasonTag } from "#compiler/core/errors.ts"
import { childLoc, type SourceLoc } from "#compiler/core/loc.ts"
import type { QueryDesc as LocatedQuery } from "#compiler/ir/desc.ts"
import { queryInput } from "#compiler/program/input.ts"
import { placeOf, refusalLoc, refused, succeeded } from "#test/support/assert.ts"
import type { FixtureSchema } from "#test/support/compile.ts"
import {
	type AuthoredExprDesc,
	decodedQuery,
	type QueryDesc
} from "#test/support/fixtures/ir/desc.ts"
import { type BuiltSchema, buildRoot, buildSchema } from "#test/support/oracle/public/build.ts"
import type { Binding, Param, ProgramRead } from "#test/support/oracle/public/program.ts"
import { checking, checkOptions, checkReadBackOf } from "#test/support/policy.ts"
import {
	eq,
	imported,
	lit,
	match,
	param,
	queryDesc,
	ref,
	relationSource,
	rule,
	vars
} from "#test/support/unit/check/dsl.ts"
import {
	faults,
	type Live,
	liveOf,
	type Planted,
	type Boundary,
	type FaultRule
} from "#test/unit/check/faults.ts"
import {
	builtGen,
	drawnSketchGen,
	headVar,
	int4 as int4Type,
	intLiteral,
	programCaseOf,
	rKey,
	type ProgramSketch,
	queryRead,
	R,
	roster,
	rootOf,
	ruleOf,
	rValue,
	varOf
} from "#test/unit/check/programs.fixtures.ts"
import { Qty } from "#test/unit/check/schemas.ts"

/**
 * What a check must answer: a refusal for a reason at exactly the decoded location of the offending declaration, a
 * refusal for a reason below every declaration, located, or the checked result.
 */
type Expected =
	| { readonly kind: "refused at"; readonly reason: CompileReasonTag; readonly at: SourceLoc }
	| { readonly kind: "refused"; readonly reason: CompileReasonTag }
	| { readonly kind: "admitted" }

const admitted: Expected = { kind: "admitted" }

const refusedFor = (reason: CompileReasonTag): Expected => ({ kind: "refused", reason })

const refusedAt = (reason: CompileReasonTag, at: SourceLoc): Expected => ({
	kind: "refused at",
	reason,
	at
})

export const answers = (
	result: Result.Result<unknown, CompileError>,
	expected: Expected,
	why: string
): void => {
	switch (expected.kind) {
		case "admitted":
			succeeded(result, why)
			return
		case "refused":
			refusalLoc(refused(result, expected.reason, why), `${why}: located`)
			return
		case "refused at":
			assert.deepEqual(
				placeOf(refusalLoc(refused(result, expected.reason, why))),
				placeOf(expected.at),
				why
			)
			return
	}
}

/** The decoded location of match `m` of arm `arm` of a decoded rules stage. */
const matchLoc = (
	stage: ReturnType<typeof decodedQuery>["stage"],
	arm: number,
	m: number
): SourceLoc => {
	assert.ok(stage.kind === "rules", "the planted stage is a rules stage")
	return defined(defined(stage.arms[arm]).matches[m]).loc
}

/** Item ids whose qty is the parameter q: Qty is a domain over integer (test/unit/check/schemas.ts). */
const itemsOfQty = queryDesc(
	rule({
		vars: vars("Item", "id"),
		matches: [match(relationSource("Item"), { id: ref("Item", "id"), qty: param("q", Qty) })],
		head: { id: ref("Item", "id") },
		where: [],
		interiors: [],
		attach: []
	})
)

/** An import of itemsOfQty, its parameter bound to `q`. */
const qtyImport = (q: AuthoredExprDesc): QueryDesc =>
	queryDesc(
		rule({
			vars: vars("X", "id"),
			matches: [match(imported(itemsOfQty, { q }), { id: ref("X", "id") })],
			head: { id: ref("X", "id") },
			where: [],
			interiors: [],
			attach: []
		})
	)

const budgetIs = (budget: Parameters<typeof lit>[0]): QueryDesc =>
	queryDesc(
		rule({
			vars: vars("AutomaticTask", "task"),
			matches: [
				match(relationSource("AutomaticTask"), {
					task: ref("AutomaticTask", "task"),
					budget: lit(budget)
				})
			],
			head: { task: ref("AutomaticTask", "task") },
			where: [],
			interiors: [],
			attach: []
		})
	)

const qtyBound = (qty: Parameters<typeof lit>[0]): QueryDesc =>
	queryDesc(
		rule({
			vars: vars("Item", "id"),
			matches: [match(relationSource("Item"), { id: ref("Item", "id"), qty: lit(qty) })],
			head: { id: ref("Item", "id") },
			where: [],
			interiors: [],
			attach: []
		})
	)

const qtyIs = (qty: Parameters<typeof lit>[0]): QueryDesc =>
	queryDesc(
		rule({
			vars: vars("Item", "id", "qty"),
			matches: [match(relationSource("Item"), { id: ref("Item", "id"), qty: ref("Item", "qty") })],
			where: [eq(ref("Item", "qty"), lit(qty))],
			head: { id: ref("Item", "id") },
			interiors: [],
			attach: []
		})
	)

const labelIs = (label: Parameters<typeof lit>[0]): QueryDesc =>
	queryDesc(
		rule({
			vars: vars("Item", "id", "label"),
			matches: [
				match(relationSource("Item"), { id: ref("Item", "id"), label: ref("Item", "label") })
			],
			where: [eq(ref("Item", "label"), lit(label))],
			head: { id: ref("Item", "id") },
			interiors: [],
			attach: []
		})
	)

const labelBound = (label: Parameters<typeof lit>[0]): QueryDesc =>
	queryDesc(
		rule({
			vars: vars("Item", "id"),
			matches: [match(relationSource("Item"), { id: ref("Item", "id"), label: lit(label) })],
			head: { id: ref("Item", "id") },
			where: [],
			interiors: [],
			attach: []
		})
	)

const int4 = Object.freeze({ min: -(2 ** 31), max: 2 ** 31 - 1 })

/**
 * A literal at a typed slot: AutomaticTask.budget, Cents over bigint, at least 0 (Work); Item.qty, Qty over integer, at
 * least 0, bound by a match, compared by a where, or bound by an import's bind map (Lab); and Item.label, the lower-case
 * language (Lab).
 */
type Slot =
	| "Cents bound"
	| "Qty bound"
	| "Qty compared"
	| "Qty an import binds"
	| "lower-case label compared"
	| "lower-case label bound"

interface SlotLiteral {
	readonly slot: Slot
	readonly value: Parameters<typeof lit>[0]
}

const slotGen: Gen<SlotLiteral> = oneOf<SlotLiteral>([
	(source) => ({
		slot: "Cents bound",
		value: source.draw(
			oneOf<bigint | number | string>([
				bigintGen(-(2n ** 40n), 2n ** 40n),
				int(int4.min, int4.max),
				string(codePoint(0x20, 0x7e), { min: 0, max: 3 })
			])
		)
	}),
	(source) => ({
		slot: source.draw(element<Slot>(["Qty bound", "Qty compared", "Qty an import binds"])),
		value: source.draw(
			oneOf([
				int(int4.min, int4.max),
				int(2 ** 31, 2 ** 40),
				double(-Number.MAX_VALUE, Number.MAX_VALUE)
			])
		)
	}),
	(source) => ({
		slot: source.draw(element<Slot>(["lower-case label compared", "lower-case label bound"])),
		value: source.draw(string(codePoint(0x20, 0x7e), { min: 0, max: 6 }))
	})
])

/** The literal property's situations: each slot, and each verdict. */
export const literalSituations = [
	"Cents bound",
	"Qty bound",
	"Qty compared",
	"Qty an import binds",
	"lower-case label compared",
	"lower-case label bound",
	"admitted",
	"DomainLiteral",
	"MalformedDescription"
] as const satisfies ReadonlyArray<LiteralFeature>

/**
 * The literal each situation is reached by on every draw, read off expectedOf: a slot by an admitted literal at it,
 * 5n for Cents, 3 for a Qty slot, "abc" for a label; admitted by Cents' 5n; DomainLiteral by Cents' -1n, below its
 * domain; MalformedDescription by Cents' 1, a number where its base is a bigint. Keyed by every situation, so one with
 * no literal does not compile.
 */
const situationLiteral: { readonly [F in (typeof literalSituations)[number]]: SlotLiteral } = {
	"Cents bound": { slot: "Cents bound", value: 5n },
	"Qty bound": { slot: "Qty bound", value: 3 },
	"Qty compared": { slot: "Qty compared", value: 3 },
	"Qty an import binds": { slot: "Qty an import binds", value: 3 },
	"lower-case label compared": { slot: "lower-case label compared", value: "abc" },
	"lower-case label bound": { slot: "lower-case label bound", value: "abc" },
	admitted: { slot: "Cents bound", value: 5n },
	DomainLiteral: { slot: "Cents bound", value: -1n },
	MalformedDescription: { slot: "Cents bound", value: 1 }
}

/** The literals at their slots, aimed at each situation by the literal that reaches it. */
export const slotSpace: Aimed<SlotLiteral, LiteralFeature> = aimed(slotGen, {
	"Cents bound": constant(situationLiteral["Cents bound"]),
	"Qty bound": constant(situationLiteral["Qty bound"]),
	"Qty compared": constant(situationLiteral["Qty compared"]),
	"Qty an import binds": constant(situationLiteral["Qty an import binds"]),
	"lower-case label compared": constant(situationLiteral["lower-case label compared"]),
	"lower-case label bound": constant(situationLiteral["lower-case label bound"]),
	admitted: constant(situationLiteral["admitted"]),
	DomainLiteral: constant(situationLiteral["DomainLiteral"]),
	MalformedDescription: constant(situationLiteral["MalformedDescription"])
})

/**
 * The answer the literal's type gives it: a value of another host kind or outside the base's range is no literal of
 * the base (MalformedDescription), one outside the domain or the language is DomainLiteral, else admitted. The
 * language is judged here by RegExp; the checker decides it by its own NFA.
 */
export const expectedOf = (
	slot: Slot,
	value: Parameters<typeof lit>[0],
	located: (reason: CompileReasonTag) => Expected
): Expected => {
	switch (slot) {
		case "Cents bound":
			return typeof value !== "bigint"
				? located("MalformedDescription")
				: value < 0n
					? located("DomainLiteral")
					: admitted
		case "lower-case label compared":
		case "lower-case label bound":
			return typeof value === "string" && regex("^[a-z]+$", "u").test(value)
				? admitted
				: located("DomainLiteral")
		case "Qty an import binds":
		case "Qty bound":
		case "Qty compared":
			return typeof value !== "number" ||
				!Number.isInteger(value) ||
				value < int4.min ||
				value > int4.max
				? located("MalformedDescription")
				: value < 0
					? located("DomainLiteral")
					: admitted
	}
}

/**
 * The query holding the literal at its slot, and where it is refused: at the import's bind entry, a declaration, or
 * below every declaration.
 */
export const literalAt = (
	slot: Slot,
	value: Parameters<typeof lit>[0]
): { readonly query: QueryDesc; readonly located: (reason: CompileReasonTag) => Expected } => {
	switch (slot) {
		case "Cents bound":
			return { query: budgetIs(value), located: refusedFor }
		case "Qty bound":
			return { query: qtyBound(value), located: refusedFor }
		case "Qty compared":
			return { query: qtyIs(value), located: refusedFor }
		case "Qty an import binds": {
			const q = qtyImport(lit(value))
			const at = childLoc(childLoc(matchLoc(decodedQuery(q.stage).stage, 0, 0), "bind"), "q")
			return { query: q, located: (reason) => refusedAt(reason, at) }
		}
		case "lower-case label compared":
			return { query: labelIs(value), located: refusedFor }
		case "lower-case label bound":
			return { query: labelBound(value), located: refusedFor }
	}
}

export type LiteralFeature = Slot | "admitted" | "DomainLiteral" | "MalformedDescription"

/** What a planted fault's case reached: the live Description, a fault by its rule, and the reasons refused. */
export type FaultFeature = CorruptedFeature<FaultRule> | "admitted as a read-back"

/** A planted Description read at a boundary, against the case's schema. */
export const readAt = (
	schema: FixtureSchema,
	desc: LocatedQuery,
	boundary: Boundary
): Result.Result<unknown, CompileError> => {
	const checked = checking(schema)
	switch (boundary) {
		case "query":
			return checkQuery(checked, desc, checkOptions("faults"))
		case "read-back":
			return checkReadBackOf(checked, { name: "planted", query: desc }, {})
	}
}

/** The fault-planting property's situations: live, each fault, and a delta admitted as a read-back. */
export const faultSituations = [
	"live",
	"wild an attachment binding no parent column",
	"stale an undeclared variable in a binding",
	"stale an undeclared variable in a bind map",
	"stale a delta outside a read-back",
	"wild a delta of the roster",
	"admitted as a read-back"
] as const satisfies ReadonlyArray<FaultFeature>

/**
 * A program of the fault-planting property, and how each of its reads is broken: by a fault drawn among the faults with
 * a site in the read (`drawn`), or by the one the sketch names, at its first site in the read, the read live where it
 * has none (`named`).
 */
export type FaultSketch = Readonly<{
	program: ProgramSketch
	fault: { readonly kind: "drawn" } | { readonly kind: "named"; readonly rule: FaultRule | "live" }
}>

/** The fault a read is broken by: drawn among those with a site in it, or the one the sketch names. */
const faultOf = (
	fault: FaultSketch["fault"],
	live: Live
): Gen<Corrupted<Live, Planted, FaultRule>> => {
	if (fault.kind === "drawn") {
		return corrupted(live, faults)
	}
	const corruption = Arr.findFirst(faults, (f) => f.rule === fault.rule)
	const site = Option.flatMap(corruption, (c) => Arr.head(c.sites(live)))
	return constant(
		Option.match(Option.all([corruption, site]), {
			onNone: (): Corrupted<Live, Planted, FaultRule> => ({ kind: "live", value: live }),
			onSome: ([c, broken]): Corrupted<Live, Planted, FaultRule> => ({
				kind: c.from,
				rule: c.rule,
				at: broken.at,
				value: broken.value,
				refusal: broken.refusal
			})
		})
	)
}

/** A query read of a fault-planting case: its description as the builder makes it, and the fault it is broken by. */
export type FaultRead = Readonly<{ desc: LocatedQuery; fault: Corrupted<Live, Planted, FaultRule> }>

/**
 * A case of the fault-planting property: its program's schema as the builder makes it, and its query reads, in order,
 * each drawn after the program on the case's tape.
 */
export type FaultCase = Readonly<{ built: BuiltSchema; reads: ReadonlyArray<FaultRead> }>

/**
 * The case of each sketch `sketches` draws: each query read built, the builder admitting it, then its fault drawn
 * against its live artifact.
 */
const plantedIn =
	(sketches: Gen<FaultSketch>): Gen<FaultCase> =>
	(source) => {
		const sketch = sketches(source)
		const c = programCaseOf(sketch.program)
		const built = buildSchema(c.schema)
		const reads: Array<FaultRead> = []
		for (const read of c.reads) {
			if (read.kind !== "query") {
				continue
			}
			const desc = succeeded(
				queryInput(buildRoot(built, built.schema, read.query)),
				"the builder admits a generated read"
			).desc
			reads.push({ desc, fault: faultOf(sketch.fault, liveOf(c, desc))(source) })
		}
		return { built, reads }
	}

/** R's k at a variable, delivered. */
const kBound: Binding<never> = { field: rKey, operand: { kind: "var", var: varOf(0, rKey) } }

/** R's key read, k at a variable: one match of a stored relation, headed. */
const readOfR = queryRead(
	rootOf(ruleOf([{ source: R, bindings: [kBound] }], [headVar(varOf(0, rKey))], [])),
	[],
	[]
)

/** A parameter of the base int4, bound to 1. */
const intParam = (name: string): Param => ({
	name,
	type: int4Type,
	value: intLiteral(1n),
	declaration: { kind: "base" }
})

/** R's v bound to the parameter p0, its k delivered: an importable query with a parameter. */
const p0 = intParam("p0")
const rootOfRAt = rootOf(
	ruleOf(
		[{ source: R, bindings: [kBound, { field: rValue, operand: { kind: "param", param: p0 } }] }],
		[headVar(varOf(0, rKey))],
		[]
	)
)

/** A second read importing the first, its bind map binding p0 to a parameter of its own, p1. */
const p1 = intParam("p1")
const importing = queryRead(
	rootOf(
		ruleOf(
			[
				{
					source: {
						kind: "import",
						read: 0,
						query: rootOfRAt,
						fields: [rKey],
						binds: [{ param: p0, to: { kind: "param", param: p1 } }]
					},
					bindings: [kBound]
				}
			],
			[headVar(varOf(0, rKey))],
			[]
		)
	),
	[p1],
	[]
)

/** The roster matched, its id at a variable. */
const readOfRoster = queryRead(
	rootOf(
		ruleOf(
			[
				{
					source: roster,
					bindings: [{ field: roster.id, operand: { kind: "var", var: varOf(0, roster.id) } }]
				}
			],
			[headVar(varOf(0, roster.id))],
			[]
		)
	),
	[],
	[]
)

/** A built program of `reads` over R, each read broken by the fault `rule` names. */
const named = (
	reads: Arr.NonEmptyReadonlyArray<ProgramRead>,
	rule: FaultRule | "live"
): Gen<FaultSketch> =>
	map(builtGen([R], reads), (program): FaultSketch => ({ program, fault: { kind: "named", rule } }))

/**
 * The program and fault each situation is reached by on every draw, read off the faults' sites (faults.ts): R's read
 * live; R's read under an attachment binding no parent column, an undeclared variable in its binding, or a delta of R
 * outside a read-back, which a read-back admits; a read importing another, its bind map's parameter undeclared; and the
 * roster's read under a delta of the roster. Keyed by every situation, so one with no case does not compile.
 */
const faultCase: { readonly [F in (typeof faultSituations)[number]]: Gen<FaultSketch> } = {
	live: named([readOfR], "live"),
	"wild an attachment binding no parent column": named(
		[readOfR],
		"an attachment binding no parent column"
	),
	"stale an undeclared variable in a binding": named(
		[readOfR],
		"an undeclared variable in a binding"
	),
	"stale an undeclared variable in a bind map": named(
		[queryRead(rootOfRAt, [p0], []), importing],
		"an undeclared variable in a bind map"
	),
	"stale a delta outside a read-back": named([readOfR], "a delta outside a read-back"),
	"wild a delta of the roster": named([readOfRoster], "a delta of the roster"),
	"admitted as a read-back": named([readOfR], "a delta outside a read-back")
}

/** Generated programs, each read's fault drawn, aimed at each situation by a built program and the fault it names. */
export const faultSpace: Aimed<FaultCase, FaultFeature> = aimed(
	plantedIn(map(drawnSketchGen, (program): FaultSketch => ({ program, fault: { kind: "drawn" } }))),
	{
		live: plantedIn(faultCase["live"]),
		"wild an attachment binding no parent column": plantedIn(
			faultCase["wild an attachment binding no parent column"]
		),
		"stale an undeclared variable in a binding": plantedIn(
			faultCase["stale an undeclared variable in a binding"]
		),
		"stale an undeclared variable in a bind map": plantedIn(
			faultCase["stale an undeclared variable in a bind map"]
		),
		"stale a delta outside a read-back": plantedIn(faultCase["stale a delta outside a read-back"]),
		"wild a delta of the roster": plantedIn(faultCase["wild a delta of the roster"]),
		"admitted as a read-back": plantedIn(faultCase["admitted as a read-back"])
	}
)
