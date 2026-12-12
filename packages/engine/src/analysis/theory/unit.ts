/**
 * Unit-local rules: a rule over a query every fact of whose violation lies within one unit, a value of the key every
 * relation it reads leads with, each of them immutable or all of them in one declared unit (ir/unit.ts), which the
 * judge reads whole over the units a transaction wrote, never probing the rows it wrote (analysis/theory/query.ts
 * WholeRule).
 *
 * A rule is unit-local when its violation query (query.ts violationQuery), the one the migration that adds it runs,
 * joins within one unit at every rule of it: every stored relation it reads leads its primary key with k fields of one
 * sequence of types; in every rule of the query, at any depth, every match of a stored relation binds those k fields to
 * one sequence of variables, the rule's unit, every match of an imported query binds the fields its head delivers its
 * unit at (`Delivered`) to those same variables, and every negation is correlated at them; an import whose head holds
 * no unit is the only source of a unit its rule reads; every rule of a union delivers its unit alike; and an
 * aggregating rule's head delivers its unit, so its groups lie inside one unit. A fact of such a query is then derived
 * from the rows of one unit alone, and a write changes it only at the units whose rows it writes. The width k is the
 * most for which the query is unit-local, so a unit is as narrow as the rule's joins allow; a rule unit-local at no
 * width is probed.
 *
 * The judge reads a whole rule's violation restricted to the units a transaction wrote (`restrictToUnits`): every
 * outermost rule of the query that binds a unit, from a stored relation it matches or a query that delivers one, is
 * read per unit (`unitStep`), the region of the units' keys first, a step made a set of them (`regionOf`), then the rule
 * as a step, a subquery PostgreSQL plans apart and reads LATERAL once per unit, its unit's variables the step's
 * channels. The unit is bound once, there: every rule the step's imports and negations read reads it from the channels,
 * joined or correlated at them, and
 * matches no region of its own (`Restriction`), which the step would read again for each unit of the region outside
 * it, the delta's every row once per written unit, or which PostgreSQL would anti-join against a second copy of the
 * region by a nested loop. The judge navigates the rule a step reads where it joins or negates a join
 * (analysis/theory/navigate.ts navigateQuery, physical/ddl/rules.ts judgedStatement): each relation it reads a step of
 * its own, a lookup by the unit's channels and the columns the steps before it bound, a negated derived relation's
 * definition included. So every read of a stored relation is an index range
 * at the unit key, which leads each stored relation's primary key, inside a step whose region holds the written units
 * alone: an aggregate's rule groups that unit's rows alone, and a negation reads the written units' rows alone, whether
 * PostgreSQL probes it at each fact or hashes it whole, whatever PostgreSQL estimates of the region. The region is a
 * set of unit keys: the union, over each
 * stored relation the rule reads and each side of its writes its captures hold (physical/ddl/rules.ts), of the leading
 * key fields of the rows that side holds. The restriction is one function for every whole rule, and it is the query's
 * own text, which the checker and the lowering read as they read any query.
 */
import { sameOrder } from "@bjornpagen/grizzle-text/base/array"
import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	headNonEmpty,
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import { TupleSet } from "@bjornpagen/grizzle-text/base/tuple-map"
import { refuseAnalysis } from "#compiler/analysis/fail.ts"
import {
	type LeafRewrite,
	mapBindings,
	mapLeaves,
	mapScalarHead,
	varRef
} from "#compiler/analysis/theory/leaves.ts"
import {
	flippedYields,
	isClosedRelation,
	type LawSide,
	type ProbeSide,
	queryOf,
	type RelationRead,
	type RegionSide,
	ruleDesc,
	type RuleLaw,
	type WholeRule,
	type Yields
} from "#compiler/analysis/theory/query.ts"
import { successorOf } from "#compiler/analysis/theory/successor.ts"
import type { CountedForm, DeltaForm } from "#compiler/analysis/theory/upkeep.ts"
import { canonicalEquals, canonicalTextOf } from "#compiler/core/canonical.ts"
import type { CallUnfit, UnitLocality } from "#compiler/core/causes.ts"
import { type FieldName, statedFieldName } from "#compiler/core/field-name.ts"
import type { SourceLoc } from "#compiler/core/loc.ts"
import {
	combineAll,
	type Comparator,
	compareBooleans,
	compareNumbers,
	compareStrings,
	listOrder,
	mapInput
} from "#compiler/core/order.ts"
import { integerRanges } from "#compiler/ir/carriers.ts"
import {
	callsOf,
	conjunctsOf,
	exprChildren,
	type ExprDesc,
	exprVars,
	type FieldDesc,
	guardedExpr,
	type InferredExpr,
	type InferredHead,
	type InferredMatch,
	type InferredQuery,
	type InferredRule,
	type InferredSource,
	type InferredStage,
	type LiteralDesc,
	type Located,
	mapBindTerms,
	mapExprChildren,
	type MatchDesc,
	type QueryDesc,
	queryParamNames,
	type QueryStageDesc,
	readsRelation,
	type Refs,
	type RuleDesc,
	type TermDesc,
	type VarDesc
} from "#compiler/ir/desc.ts"
import type { TypedLiteral } from "#compiler/ir/expr.ts"
import {
	relationKeyNames,
	relationKeys,
	type PrimaryKeyShape,
	type RelationInfo,
	type TheoryRelation
} from "#compiler/ir/law.ts"
import { closedHandles, type ScalarType, sameScalarType } from "#compiler/ir/scalar.ts"
import type { DeclaredHolding, FrozenUnit, StoredUnit, Unit } from "#compiler/ir/unit.ts"
import { integerHostOf } from "#compiler/scalar/compute/literal.ts"
import type { OwnedStatement, StatedStatement } from "#compiler/schema/own.ts"

/** The name the region delivers position `j` of the unit key under. */
const unitColumn = (j: number): string => `u${j}`

/** The variable a region's rule binds position `j` of the unit key to. */
const regionVar = (j: number): string => `unit.${j}`

/**
 * How the restricting pass reads a decided query (`restricted`), the units a transaction wrote its region:
 *
 * - `region`: at the root, where no rule binds the unit yet: an outermost rule that binds a unit, as the deciding walk
 *   found it (DecidedRule `unit`), matches the region and is read per unit as a step (`unitStep`), and one that binds
 *   none leaves the region to the rules it reads;
 * - `bound`: inside such a step, whose channels hold one unit at a time: every rule there reads its unit from them,
 *   through the import that joins it or the negation correlated at them, so it matches no region of its own, which
 *   would be read again for every unit of the region outside; a recursion, which PostgreSQL computes whole whatever
 *   restricts what reads it, reads the unit at the channels in each of its rules, its seeds' and steps' own imports'
 *   recursions among them (`restrictedRecursion`).
 */
type Restriction = "region" | "bound"

/**
 * What the deciding walk of a query reads (`walked`): the stored relations that may hold its unit, each with the
 * leading key fields that hold it; and every occurrence of a stored relation the walk meets, in the order it meets
 * them. It decides, and leaves the text it read as it was: the restricting pass reads its decision (`restricted`).
 */
interface Walk {
	readonly holders: ReadonlyMap<string, NonEmptyReadonlyArray<string>>
	/** The theory's relations, by name: what a rule's closed matches state of its variables (`knownConditions`). */
	readonly relations: ReadonlyMap<string, TheoryRelation>
	readonly reads: Array<RelationRead>
	/** Every occurrence of a unit's holder the walk meets, with the conditions on its own row (`RegionRead`). */
	readonly regions: Array<RegionRead>
	/** The places of the row of the recursion whose step the walk reads, where it reads one, that hold its unit. */
	readonly self: ReadonlyArray<Place> | undefined
	/** How it reads a declared function's call (`CallAdmission`). */
	readonly calls: CallAdmission
	/** Each rule the walk meets that binds a unit, with the variables it binds it at (`HiddenUnit`). */
	readonly ruleUnits: Map<InferredRule, NonEmptyReadonlyArray<string>>
	/** Each rule body the walk meets, with its own occurrences and the queries it imports (`RuleRegion`). */
	readonly bodies: Array<RuleRegion>
	/** The rules of the walked query's top it has met, in the order it met them, each at its place (Rooted `root`). */
	readonly roots: Array<InferredRule>
	/** Each choice it has met past a root (Taken `choice`), in the order it met them, by its count of alternatives. */
	readonly choices: Array<number>
}

/**
 * One rule's body as the walk met it: the places among the walk's occurrences (Walk `regions`) of the holders it
 * matches itself, the rule, its conditions and head read by what binds a variable of it (unitRooted), the variables its
 * own sources bind its unit to (`ruleBody`), none where it reads no unit or a hidden one, and each query it imports with
 * the variables the import binds its head's fields to.
 */
interface RuleRegion {
	readonly members: ReadonlyArray<number>
	readonly rule: InferredRule
	readonly unit: ReadonlyArray<string>
	readonly imports: ReadonlyArray<{
		readonly query: InferredQuery
		readonly bindings: Readonly<Record<string, InferredExpr>>
	}>
}

/**
 * How a walk reads a declared function's call: `rule`, as a rule's discharge always has, a call term through its
 * arguments and a call source as a source no unit holds; `stored`, a stored relation's admission (`storedUnit`), whose
 * every call is of a function immutable throughout, which it checks before the walk, a call admitted where it passes no
 * rows and no relation's existence, a call source then read as a function of the binding it stands at, which the rule's
 * other sources give its unit, as a text's tokens are.
 */
type CallAdmission = "rule" | "stored"

/** The variable `bindings` binds `field` to, where it binds it to one. */
const varAt = (
	bindings: Readonly<Record<string, InferredExpr>>,
	field: string
): string | undefined => {
	const e = bindings[field]
	return e?.kind === "var" ? e.var : undefined
}

/**
 * Every head field `rule` delivers one of the variables `vs` at, in name order, none where it delivers none: a set,
 * whatever order its head states its fields in, as each fact holds one value at all of them.
 */
const headFieldsOf = (rule: InferredRule, vs: ReadonlyArray<string>): ReadonlyArray<string> =>
	Object.entries(rule.head)
		.flatMap(([field, h]) => (h.kind === "var" && vs.includes(h.var) ? [field] : []))
		.toSorted(compareStrings)

/** Every sequence holding one member of each of `sets` in its place: none where one of them is empty. */
const everyChoice = (
	sets: ReadonlyArray<ReadonlyArray<string>>
): ReadonlyArray<ReadonlyArray<string>> =>
	sets.reduce<ReadonlyArray<ReadonlyArray<string>>>(
		(chosen, set) => chosen.flatMap((prefix) => set.map((x) => [...prefix, x])),
		[[]]
	)

/**
 * Why a call of `fn` with `args` is no unit-local read under `w` (`CallAdmission`), none where it is one. A rule's walk
 * admits a call term (`source` false) and reads no call source; a stored relation's admits either where every argument
 * is a value of the binding.
 */
const callUnfit = (
	fn: string,
	args: ReadonlyArray<InferredExpr | { readonly kind: "rows" }>,
	source: boolean,
	w: Walk
): NotLocal | undefined => {
	switch (w.calls) {
		case "rule":
			return source ? lacking({ condition: "shape", shape: { kind: "callSource", fn } }) : undefined
		case "stored":
			return args.some((a) => a.kind === "rows" || readsRelation(a))
				? lacking({ condition: "call", fn, call: { kind: "passes" } })
				: undefined
	}
}

/** Where a walk stands in its query: the polarity of what it reads there. */
interface At {
	readonly polarity: Yields
	/** What the walk here reads of a rule of the top (Rooted): `root` walking the top itself, none inside a recursion. */
	readonly rooted: Rooted | "root" | undefined
}

/**
 * Where an occurrence stands against a rule of the walked query's top, its root, whose facts are the query's: the
 * root's place among the top's rules (`root`); the variable of the root each name holds (`of`), a variable of the rule
 * being walked, or, walking a query that rule reads, a head field of that query, so that in every derivation of a fact
 * of the root the occurrence's field holds the root's value of that variable, the bindings and heads between them each
 * a variable; and which derivations of a fact of the root hold a row the occurrence matches (Required).
 */
interface Rooted {
	readonly root: number
	readonly of: (name: string) => string | undefined
	readonly required: Required
}

/**
 * One alternative of a choice a walk met on its way from a root (Required `along`): the choice's place among the walk's
 * (Walk `choices`), and the alternative's among its alternatives. A choice is a query of several rules a match or an
 * existence reads, each rule an alternative: a fact holds through one of them.
 */
interface Taken {
	readonly choice: number
	readonly alternative: number
}

/**
 * Which derivations of a fact of its root hold a row an occurrence matches: `along`, every one that takes each
 * alternative of `taken`, the choices met from the root to it outermost first, every other step a match or an existence
 * (one stands only as a rule's filter or a conjunct of one, check/checker.ts); `none`, not every such one, where it stands
 * under a negation, an aggregate or a head's mark.
 */
type Required =
	| { readonly kind: "along"; readonly taken: ReadonlyArray<Taken> }
	| { readonly kind: "none" }

/** Required under no choice: every derivation of a fact of the root holds a row the occurrence matches. */
const everywhere: Required = Object.freeze({ kind: "along", taken: [] })

/** Required nowhere (Required `none`). */
const nowhere: Required = Object.freeze({ kind: "none" })

/** `required` past alternative `alternative` of the choice `choice` (Taken). */
const takenAt = (required: Required, choice: number, alternative: number): Required =>
	required.kind === "none"
		? required
		: { kind: "along", taken: [...required.taken, { choice, alternative }] }

/** `at` past a new choice of `count` alternatives (Walk `choices`), at each alternative; `at` itself at each where it
 * reads no root's facts (Rooted) or there is one alternative. */
const alternativesAt = (at: At, count: number, w: Walk): ((alternative: number) => At) => {
	const rooted = at.rooted
	if (rooted === undefined || rooted === "root" || count < 2) {
		return () => at
	}
	const choice = w.choices.length
	w.choices.push(count)
	return (alternative) => ({
		...at,
		rooted: { ...rooted, required: takenAt(rooted.required, choice, alternative) }
	})
}

/** `at` where no derivation needs what it reads (Required `none`). */
const unrequired = (at: At): At =>
	at.rooted === undefined || at.rooted === "root"
		? at
		: { ...at, rooted: { ...at.rooted, required: nowhere } }

/** The polarity a query's breaking facts are read at: positive, at its top, each rule there a root (Rooted). */
const top: At = { polarity: "positive", rooted: "root" }

/** What a rule's variables hold of its root (Rooted), the rule read at `outer` (`walkedRule`). */
const ruleRooted = (
	r: InferredRule,
	outer: At,
	aggregates: boolean,
	w: Walk
): Rooted | undefined => {
	const rooted = outer.rooted
	if (rooted === undefined) {
		return undefined
	}
	if (rooted === "root") {
		const root = w.roots.length
		w.roots.push(r)
		return { root, of: (v) => v, required: aggregates ? nowhere : everywhere }
	}
	return {
		root: rooted.root,
		required: aggregates ? nowhere : rooted.required,
		of: (v) =>
			headFieldsOf(r, [v])
				.map((field) => rooted.of(field))
				.find((held) => held !== undefined)
	}
}

/** What a query read at `bindings` holds of the reading rule's root (Rooted), by its head fields. */
const queryRooted = (
	rooted: At["rooted"],
	bindings: Readonly<Record<string, InferredExpr>>
): Rooted | undefined =>
	rooted === undefined || rooted === "root"
		? undefined
		: {
				root: rooted.root,
				required: rooted.required,
				of: (field) => {
					const v = varAt(bindings, field)
					return v === undefined ? undefined : rooted.of(v)
				}
			}

/**
 * That a query is not unit-local, at which the walk stops: the first condition of unit-locality it met that the query
 * lacks (core/causes.ts UnitLocality), which a stored relation's admission refuses by (`storedUnit`) and a rule's
 * discharge reads only as "not whole" (`wholeRule`).
 */
class NotLocal {
	readonly lacks: UnitLocality
	constructor(lacks: UnitLocality) {
		this.lacks = lacks
	}
}

/** The query lacks the condition of unit-locality `lacks`, with where. */
const lacking = (lacks: UnitLocality): NotLocal => new NotLocal(lacks)

/**
 * How a query delivers the units of its facts to a rule that matches or negates it: `none`, it reads no stored relation,
 * so its facts are the same at every state; `at` its head fields, every fact within the unit its places hold (`Place`);
 * or `hidden`, every fact within one unit, which no head field holds, so a rule that reads it with any other unit's
 * facts cannot keep the two in one unit.
 */
type Delivered =
	| { readonly kind: "none" }
	| { readonly kind: "at"; readonly places: ReadonlyArray<Place> }
	| { readonly kind: "hidden" }

/**
 * Where a query delivers one position of its unit's key: every head field that holds it in each fact, a set in name
 * order, so a rule whose head names its unit's variable at two fields delivers it at both, and a union of rules
 * delivers it at the fields every rule delivers it at (`joinedDelivery`), whatever order a head states its fields in.
 */
type Place = NonEmptyReadonlyArray<string>

const noUnit: Delivered = { kind: "none" }
const hiddenUnit: Delivered = { kind: "hidden" }
/** A query as the deciding walk found it unit-local: its decision (Decided), and how it delivers its facts' units. */
interface Walked {
	readonly decided: Decided
	readonly delivered: Delivered
}

/**
 * A query the deciding walk found unit-local, its parse for the restricting pass (`restricted`): its text and its
 * stage's decision. Only the stages a unit-local query holds stand in it, so the pass reads no other.
 */
interface Decided {
	readonly query: InferredQuery
	readonly stage: DecidedStage
}

/**
 * A stage's decision (Decided): a rules stage's and a union's rules, a name's input, or a recursion's rules, its seeds
 * and steps, each in its place among the recursion's base and recursive rules (a recursive rule that reads no self is a
 * seed), with the fields of its row that carry the unit.
 */
type DecidedStage =
	| {
			readonly kind: "rules"
			readonly stage: Extract<InferredStage, { readonly kind: "rules" }>
			readonly arms: NonEmptyReadonlyArray<DecidedRule>
	  }
	| {
			readonly kind: "union"
			readonly stage: Extract<InferredStage, { readonly kind: "union" }>
			readonly input: DecidedStage
			readonly arms: NonEmptyReadonlyArray<DecidedRule>
	  }
	| {
			readonly kind: "named"
			readonly stage: Extract<InferredStage, { readonly kind: "named" }>
			readonly input: DecidedStage
	  }
	| {
			readonly kind: "recursive"
			readonly stage: Extract<InferredStage, { readonly kind: "recursive" }>
			readonly places: ReadonlyArray<Place>
			readonly base: NonEmptyReadonlyArray<DecidedRule>
			readonly rec: NonEmptyReadonlyArray<DecidedRule>
	  }

/**
 * A rule's decision (Decided): its text as the walk read it (a seed typed, `typedSeed`), the variables its sources bind
 * its unit to, none where it reads no unit or a hidden one, and each query it reads, by the match or the relational
 * filter that reads it, with that query's decision.
 */
interface DecidedRule {
	readonly rule: InferredRule
	readonly unit: NonEmptyReadonlyArray<string> | undefined
	readonly imports: ReadonlyMap<InferredMatch | InferredExpr, Import>
}

/** A query a rule reads, a match's or a filter's source of no bind map, and its decision (DecidedRule `imports`). */
interface Import {
	readonly source: Extract<InferredSource, { readonly kind: "query" }>
	readonly decided: Decided
}

/**
 * The variables `bindings` binds each of `places` to (`Place`), in order: at each, every variable it binds a field of
 * the place to, in name order, one value in each fact the source gives; where it binds no field of a place to a
 * variable, the match reads beyond one unit, as `read` names it.
 */
const varsAt = (
	bindings: Readonly<Record<string, InferredExpr>>,
	places: ReadonlyArray<Place>,
	read: string
): ReadonlyArray<Place> | NotLocal => {
	const out: Array<Place> = []
	for (const place of places) {
		const vars = [
			...new Set(
				place.flatMap((f) => {
					const e = bindings[f]
					return e?.kind === "var" ? [e.var] : []
				})
			)
		].toSorted(compareStrings)
		if (!isNonEmpty(vars)) {
			const f = headNonEmpty(place)
			const e = bindings[f]
			return lacking({
				condition: "split",
				split: { kind: "field", read, field: f, bound: e === undefined ? "nothing" : "constant" }
			})
		}
		out.push(vars)
	}
	return out
}

/** Whether the places of variables `vars` hold the unit `unit` binds, each its variable at that position among them. */
const holdsUnit = (vars: ReadonlyArray<Place>, unit: ReadonlyArray<string>): boolean =>
	vars.length === unit.length && unit.every((v, j) => vars[j]?.includes(v) === true)

/** Each field of `fields` a place of its own (`Place`): a stored relation's unit fields, each one position of its key. */
const placesOf = (fields: ReadonlyArray<string>): ReadonlyArray<Place> => fields.map((f) => [f])

/**
 * The unit a source gives the rule that matches or negates it: `none`, a closed relation or a query that reads no
 * stored relation; `vars`, at each position of the unit's key the rule's variables a stored relation's leading key
 * field, or the fields of an imported query's place that delivers it (`Place`), are bound to, one value in each fact;
 * or `hidden`, an imported query whose head delivers no unit.
 */
type SourceUnit =
	| { readonly kind: "none" }
	| { readonly kind: "vars"; readonly vars: ReadonlyArray<Place> }
	| { readonly kind: "hidden" }

/**
 * One occurrence of a unit's holder in a whole rule's violation query, as the region reads its writes: its relation,
 * the polarity it is read at, and the conditions its reading states of its row alone, over the row's fields: a field
 * its match binds to a literal, two it binds to one variable, and each condition of the rule that reads only
 * variables the match binds. A row of the relation that fails them gives the occurrence no fact, so writing it changes
 * nothing the occurrence reads, and its unit is no unit the occurrence needs judged.
 */
export interface RegionRead {
	readonly relation: string
	readonly polarity: Yields
	/**
	 * What reads it in its rule (`ReadRole`): a match, whose rows the rule joins, or a filter, the relation an `absent` or
	 * an `exists` tests directly, an existence probe at the fields it binds, whatever polarity it stands at.
	 */
	readonly role: ReadRole
	readonly where: ReadonlyArray<InferredExpr>
	/** Its match's bindings, each field with the term it is bound to. */
	readonly bindings: Readonly<Record<string, InferredExpr>>
	/** Each field its match binds to a variable, with that variable. */
	readonly bound: Readonly<Record<string, string>>
	/**
	 * Each field its match or its row's conditions hold at a constant, a value no row, variable or parameter gives
	 * (`constantAt`): a literal, a closed relation's code, a function of them.
	 */
	readonly fixed: ReadonlyArray<string>
	/**
	 * The place among the walk's occurrences (Walk `regions`) of every other occurrence of a holder its rule matches
	 * beside it, at its polarity: each fact the occurrence reads holds a row of each of them, at the variables they
	 * share.
	 */
	readonly beside: ReadonlyArray<number>
	/**
	 * Where it stands against its root (Rooted), none inside a recursion: the root's place, whether every derivation of a
	 * fact of the root holds a row it matches, and each field it binds that holds a variable of the root, with that
	 * variable.
	 */
	readonly rooted:
		| {
				readonly root: number
				readonly required: Required
				readonly fields: Readonly<Record<string, string>>
		  }
		| undefined
}

/**
 * How a rule reads an occurrence (RegionRead `role`): `match`, a match of its rules, a join of its rows, inside an
 * imported query or a negated one as well as at the top; `filter`, the relation an `absent` or an `exists` names
 * itself, an existence test of a row at the fields it binds, one descent of an index of them.
 */
type ReadRole = "match" | "filter"

/** The fields `bindings` binds to a variable, with the variable. */
const boundVars = (
	bindings: Readonly<Record<string, InferredExpr>>
): Readonly<Record<string, string>> =>
	Object.fromEntries(
		Object.entries(bindings).flatMap(([field, e]) =>
			e.kind === "var" ? [[field, e.var] as const] : []
		)
	)

/** Whether `e` is a constant: it reads no variable, field, parameter or source at any depth. */
const constantExpr = (e: InferredExpr): boolean =>
	e.kind !== "var" &&
	e.kind !== "field" &&
	e.kind !== "param" &&
	e.kind !== "absent" &&
	e.kind !== "exists" &&
	exprChildren(e).every((c) => constantExpr(c.term))

/**
 * The fields of a row an occurrence's `bindings` and its row's `conditions` (rowConditions) hold at a constant
 * (RegionRead `fixed`): each field bound to one, and each a conjunct of a condition equates to one, as pantry's
 * attributeValues holds an attribute's name in `and(eq(name, …), or(eq(kind, …), …))`.
 */
const constantAt = (
	bindings: Readonly<Record<string, InferredExpr>>,
	conditions: ReadonlyArray<InferredExpr>
): ReadonlyArray<string> => [
	...new Set([
		...Object.entries(bindings).flatMap(([field, e]) => (constantExpr(e) ? [field] : [])),
		...conditions
			.flatMap(conjunctsOf)
			.flatMap((c) =>
				c.kind !== "compare" || c.op !== "eq"
					? []
					: c.left.kind === "field" && constantExpr(c.right)
						? [c.left.field]
						: c.right.kind === "field" && constantExpr(c.left)
							? [c.right.field]
							: []
			)
	])
]

/** A field of the row a region reads, as a condition of it names it. */
const rowField = (field: string): InferredExpr => ({ kind: "field", field })

/** Whether `e` reads only the variables `bound` holds, and no parameter or source. */
const readsOnly = (e: InferredExpr, bound: ReadonlyMap<string, string>): boolean => {
	switch (e.kind) {
		case "absent":
		case "exists":
		case "param":
			return false
		case "var":
			return bound.has(e.var)
		case "field":
		case "value":
		case "parent":
		case "literal":
		case "compute":
		case "cast":
		case "base":
		case "retype":
		case "guarded":
		case "cond":
		case "cases":
		case "variant":
		case "when":
		case "compare":
		case "between":
		case "in":
		case "and":
		case "or":
		case "not":
		case "allen":
		case "pointIn":
		case "closedAt":
		case "closedRow":
		case "closedHas":
		case "call":
			return exprChildren(e).every((c) => readsOnly(c.term, bound))
	}
}

/**
 * The conditions an occurrence's reading states of its row alone (`RegionRead`), from its bindings and `where`, the
 * conditions of the rule that matches it, none for a negation's beyond its bindings.
 */
const rowConditions = (
	bindings: Readonly<Record<string, InferredExpr>>,
	where: ReadonlyArray<InferredExpr>
): ReadonlyArray<InferredExpr> => {
	const fieldOf = new Map<string, string>()
	const conditions: Array<InferredExpr> = []
	for (const [field, e] of Object.entries(bindings)) {
		if (e.kind === "literal") {
			conditions.push({ kind: "compare", op: "eq", left: rowField(field), right: e })
		} else if (e.kind === "var") {
			const first = fieldOf.get(e.var)
			if (first === undefined) {
				fieldOf.set(e.var, field)
			} else {
				conditions.push({
					kind: "compare",
					op: "eq",
					left: rowField(first),
					right: rowField(field)
				})
			}
		}
	}
	const leaves: LeafRewrite = {
		var: (id) => {
			const field = fieldOf.get(id)
			return field === undefined ? undefined : rowField(field)
		},
		field: () => undefined
	}
	for (const c of where) {
		if (readsOnly(c, fieldOf)) {
			conditions.push(mapLeaves(c, leaves))
		}
	}
	return conditions
}

/**
 * A closed relation's typed value as a rule's literal states it (ir/desc.ts LiteralDesc): a closed id's handle, a text,
 * an integer or a boolean, as written; none for any other kind, which no closed join's restriction reads.
 */
const literalOf = (value: TypedLiteral | undefined): string | bigint | boolean | undefined => {
	switch (value?.kind) {
		case "handle":
			return value.handle
		case "text":
		case "int":
		case "bool":
			return value.value
		case undefined:
		case "numeric":
		case "float":
		case "floatSpecial":
		case "money":
		case "uuid":
		case "sha256":
		case "date":
		case "inet":
		case "cidr":
		case "handles":
		case "range":
		case "vector":
		case "pattern":
			return undefined
	}
}

/**
 * A rule's literal as `literalOf` reads a closed relation's value: a text or a handle, an integer, as a bigint whatever
 * its spelling, or a boolean; none for any other, which then agrees with every fact of a closed relation.
 */
const literalStated = (value: LiteralDesc): string | bigint | boolean | undefined =>
	typeof value === "string" || typeof value === "bigint" || typeof value === "boolean"
		? value
		: typeof value === "number" && Number.isSafeInteger(value)
			? BigInt(value)
			: undefined

/**
 * What every fact `rule` derives holds of its variables, known when the schema compiles: its WHERE, and what each of its
 * matches of a closed relation states. A closed relation's facts are constants, so a match of one, C, finds in every
 * derivation a fact of C among those that agree with the match's constants: each variable the match binds a field of C
 * to holds one of the values that field takes over those facts, `v IN (…)`, membership in a set the schema states. Each
 * occurrence of a holder reads these conditions of its own row (`rowConditions`), whatever stated them, so a region
 * narrows by a closed join as by a WHERE: ledger's DeclarationElement, the nodes of the kinds DeclarationNodeKind lists,
 * put every node a package's publish wrote in its upkeep's region, 10,908 nodes probed for its declarations (LVC's
 * timing probe, 77,743 pages at the COMMIT), where its region is the nodes of those kinds. A field every value of whose
 * type its facts hold, a roster matched at its own id, states nothing its type does not.
 */
const knownConditions = (
	rule: InferredRule,
	relations: ReadonlyMap<string, TheoryRelation>
): ReadonlyArray<InferredExpr> => [
	...rule.where,
	...rule.matches.flatMap((m): ReadonlyArray<InferredExpr> => {
		const closed = m.source.kind === "relation" ? relations.get(m.source.name) : undefined
		if (closed?.kind !== "closed") {
			return []
		}
		const agreeing = closed.rows.filter((row) =>
			closed.fields.every((f, j) => {
				const bound = m.bindings[f.name]
				const stated = bound?.kind === "literal" ? literalStated(bound.value) : undefined
				const held = literalOf(row[j])
				return stated === undefined || held === undefined || stated === held
			})
		)
		return closed.fields.flatMap((f, j): ReadonlyArray<InferredExpr> => {
			const bound = m.bindings[f.name]
			const values = [...new Set(agreeing.map((row) => literalOf(row[j])))]
			const every = closedHandles(f.type)?.length
			return bound?.kind !== "var" || !allDefined(values) || values.length === every
				? []
				: [{ kind: "in", arg: bound, values }]
		})
	})
]

/** What a source delivers to the rule that reads it: its unit, and the query it imports with its decision, none for a
 * source of any other kind. */
interface SourceRead {
	readonly unit: SourceUnit
	readonly imported: Import | undefined
}

/**
 * A source read where a rule matches or negates it with `bindings`, at `at` (`SourceRead`), the reading rule stating
 * `where` of it: a stored relation by its leading key fields; an imported query of no bind map walked, by the head
 * fields that deliver its unit; a closed relation by none, and a text's tokens by none, a function of the binding it
 * stands at, which the rule's other sources give its unit; not unit-local for any other source. Every occurrence of a
 * stored or closed relation is read, and every occurrence of a holder with the conditions on its row (`RegionRead`).
 */
const sourceUnit = (
	source: InferredSource,
	bindings: Readonly<Record<string, InferredExpr>>,
	where: ReadonlyArray<InferredExpr>,
	at: At,
	role: ReadRole,
	w: Walk
): SourceRead | NotLocal => {
	switch (source.kind) {
		case "relation": {
			w.reads.push({
				relation: source.name,
				polarity: at.polarity,
				columns: Object.keys(bindings).toSorted(compareStrings)
			})
			const fields = w.holders.get(source.name)
			if (fields === undefined) {
				return { unit: { kind: "none" }, imported: undefined }
			}
			const conditions = rowConditions(bindings, where)
			const rooted = at.rooted === "root" ? undefined : at.rooted
			w.regions.push({
				relation: source.name,
				polarity: at.polarity,
				role,
				where: conditions,
				bindings,
				bound: boundVars(bindings),
				fixed: constantAt(bindings, conditions),
				beside: [],
				rooted:
					rooted === undefined
						? undefined
						: {
								root: rooted.root,
								required: rooted.required,
								fields: Object.fromEntries(
									Object.entries(bindings).flatMap(([field, e]) => {
										const v = e.kind === "var" ? rooted.of(e.var) : undefined
										return v === undefined ? [] : [[field, v] as const]
									})
								)
							}
			})
			const vars = varsAt(bindings, placesOf(fields), `a match of ${source.name}`)
			return vars instanceof NotLocal ? vars : { unit: { kind: "vars", vars }, imported: undefined }
		}
		case "query": {
			if (Object.keys(source.bind).length > 0) {
				return lacking({ condition: "shape", shape: { kind: "bindMap" } })
			}
			const inner = walked(
				source.query,
				{ polarity: at.polarity, rooted: queryRooted(at.rooted, bindings) },
				w
			)
			if (inner instanceof NotLocal) {
				return inner
			}
			const imported: Import = { source, decided: inner.decided }
			const delivered = inner.delivered
			switch (delivered.kind) {
				case "none":
					return { unit: { kind: "none" }, imported }
				case "hidden":
					return { unit: { kind: "hidden" }, imported }
				case "at": {
					const vars = varsAt(bindings, delivered.places, "a match of a query it imports")
					return vars instanceof NotLocal ? vars : { unit: { kind: "vars", vars }, imported }
				}
			}
		}
		case "self": {
			if (w.self === undefined) {
				return lacking({ condition: "recursion", recursion: "self" })
			}
			const vars = varsAt(bindings, w.self, "a step's read of self")
			return vars instanceof NotLocal ? vars : { unit: { kind: "vars", vars }, imported: undefined }
		}
		case "arm":
		case "split":
		case "series":
			return { unit: { kind: "none" }, imported: undefined }
		case "call":
		case "callField": {
			const unfit = callUnfit(source.function, Object.values(source.args), true, w)
			return unfit ?? { unit: { kind: "none" }, imported: undefined }
		}
		case "step":
		case "param":
		case "interior":
		case "delta":
		case "context":
		case "row":
			return lacking({ condition: "shape", shape: { kind: "source", source: source.kind } })
	}
}

/**
 * Why an expression is not unit-local, none where it is (`walkedExpr`, each of `xs` in order), each query a relational
 * filter in it reads recorded in `imports`.
 */
const walkedExprs = (
	xs: ReadonlyArray<InferredExpr>,
	unit: ReadonlyArray<string> | undefined,
	at: At,
	imports: Map<InferredMatch | InferredExpr, Import>,
	w: Walk
): NotLocal | undefined => {
	for (const x of xs) {
		const lacks = walkedExpr(x, unit, at, imports, w)
		if (lacks !== undefined) {
			return lacks
		}
	}
	return undefined
}

/**
 * An expression walked: every relational filter in it, at any depth, its source walked under the filter, a negation's
 * at the flipped polarity and an existence's at the rule's own where it is a conjunct of the filter, and each below
 * any other operator a value, a mark (`marking`), and its unit, where it reads one, the rule's own,
 * `unit`, at which it is correlated, so the facts it reads lie in the rule's unit; why it is not unit-local, none where
 * it is, each query a filter reads recorded in `imports` by the filter.
 */
const walkedExpr = (
	e: InferredExpr,
	unit: ReadonlyArray<string> | undefined,
	at: At,
	imports: Map<InferredMatch | InferredExpr, Import>,
	w: Walk
): NotLocal | undefined => {
	if (e.kind === "absent" || e.kind === "exists") {
		const polarity = e.kind === "absent" ? flippedYields(at.polarity) : at.polarity
		const { rooted } = e.kind === "absent" ? unrequired(at) : at
		const read = sourceUnit(
			e.source,
			e.bindings,
			[],
			{ polarity, rooted: rooted === "root" ? undefined : rooted },
			"filter",
			w
		)
		if (read instanceof NotLocal) {
			return read
		}
		const correlated =
			read.unit.kind === "none" ||
			(read.unit.kind === "vars" && unit !== undefined && holdsUnit(read.unit.vars, unit))
		if (!correlated) {
			return lacking({
				condition: "negation",
				form: e.kind === "absent" ? "negation" : "existence",
				of:
					e.source.kind === "relation"
						? { kind: "relation", relation: e.source.name }
						: { kind: "query" }
			})
		}
		if (read.imported !== undefined) {
			imports.set(e, read.imported)
		}
		return undefined
	}
	if (e.kind === "call") {
		const unfit = callUnfit(e.function, Object.values(e.args), false, w)
		if (unfit !== undefined) {
			return unfit
		}
	}
	return walkedExprs(
		exprChildren(e).map((c) => c.term),
		unit,
		e.kind === "and" ? at : marking(at),
		imports,
		w
	)
}

/** A rule as the deciding walk found it: its decision, and how it delivers its facts' units. */
interface WalkedRule {
	readonly decided: DecidedRule
	readonly delivered: Delivered
}

/** A rule's body as the deciding walk found it (`walkedRule`): the unit its sources bind (`BoundUnit`), none where they
 * bind none, whether one hides it, and the queries it reads. */
interface RuleBody {
	readonly bound: BoundUnit | undefined
	readonly hidden: boolean
	readonly imports: ReadonlyMap<InferredMatch | InferredExpr, Import>
}

/**
 * The unit a rule's sources bind (`boundUnit`): at each position of its key, the one variable every source that gives
 * variables binds it to, the first in name order where several are, which the restricting pass reads the unit at
 * (DecidedRule `unit`); and every variable some source binds it to (`held`), the common one first, each one value with it in each fact, since
 * the source that binds it binds that variable too, the variables the rule's head may deliver it at.
 */
interface BoundUnit {
	readonly unit: NonEmptyReadonlyArray<string>
	readonly held: ReadonlyArray<Place>
}

/**
 * The unit the sources whose variables are `vars` bind (`BoundUnit`), each the variables of one source at each
 * position; none where no source binds one, and not unit-local where at some position no variable is every source's.
 */
const boundUnit = (vars: ReadonlyArray<ReadonlyArray<Place>>): BoundUnit | undefined | NotLocal => {
	const [first, ...rest] = vars
	if (first === undefined) {
		return undefined
	}
	const unit: Array<string> = []
	const held: Array<Place> = []
	for (const [j, place] of first.entries()) {
		const others = rest.map((v) =>
			defined(v[j], "a source's variables at each position of the unit's key")
		)
		const common = place.find((x) => others.every((o) => o.includes(x)))
		if (common === undefined) {
			return lacking({ condition: "split", split: { kind: "matches" } })
		}
		unit.push(common)
		held.push([common, ...new Set([...place, ...others.flat()].filter((x) => x !== common))])
	}
	return isNonEmpty(unit) ? { unit, held } : undefined
}

/**
 * A rule's matches and conditions walked under `w` (`walkedRule`): its unit is its sources' (`SourceUnit`), every
 * source that gives variables giving the same ones; a source whose unit is hidden is its only source with a unit, and
 * its facts each lie within one unit hidden in turn, so it negates nothing of a unit and aggregates nothing; and each
 * negation in its conditions is correlated at its unit.
 */
const ruleBody = (r: InferredRule, at: At, aggregates: boolean, w: Walk): RuleBody | NotLocal => {
	const units: Array<SourceUnit> = []
	const imports = new Map<InferredMatch | InferredExpr, Import>()
	/** Where in `w.regions` each holder this rule matches itself stands, its own occurrences beside one another. */
	const own: Array<number> = []
	const known = knownConditions(r, w.relations)
	for (const match of r.matches) {
		const before = w.regions.length
		const read = sourceUnit(match.source, match.bindings, known, at, "match", w)
		if (read instanceof NotLocal) {
			return read
		}
		if (match.source.kind === "relation" && w.regions.length === before + 1) {
			own.push(before)
		}
		units.push(read.unit)
		if (read.imported !== undefined) {
			imports.set(match, read.imported)
		}
	}
	for (const [j, i] of own.entries()) {
		const occurrence = defined(w.regions[i], "an occurrence this rule matches")
		w.regions[i] = { ...occurrence, beside: own.filter((_, k) => k !== j) }
	}
	const bearing = units.filter((u) => u.kind !== "none")
	const hidden = bearing.some((u) => u.kind === "hidden")
	if (hidden && (bearing.length > 1 || aggregates)) {
		return lacking({ condition: "hidden", hidden: aggregates ? "aggregate" : "beside" })
	}
	const bound = boundUnit(bearing.flatMap((u) => (u.kind === "vars" ? [u.vars] : [])))
	if (bound instanceof NotLocal) {
		return bound
	}
	const unit = bound?.unit
	w.bodies.push({
		members: own,
		rule: r,
		unit: unit ?? [],
		imports: r.matches.flatMap((m) =>
			m.source.kind === "query" ? [{ query: m.source.query, bindings: m.bindings }] : []
		)
	})
	const lacks =
		walkedExprs(r.where, unit, at, imports, w) ??
		walkedExprs(scalarHeads(r), unit, marking(at), imports, w)
	return lacks ?? { bound, hidden, imports }
}

/** A rule's head terms that are values of its row, each a scalar expression: every one but an aggregate and a producer. */
const scalarHeads = (r: InferredRule): ReadonlyArray<InferredExpr> =>
	Object.values(r.head).flatMap((h) => (h.kind === "aggregate" || h.kind === "producer" ? [] : [h]))

/**
 * Where an existence read as a value stands (`ruleBody`, `walkedExpr`), in a head term or below a filter's operator
 * other than its conjunction (r.exists, r.not, ir/rel.ts MarkJoin): it is each fact's mark, so a row of its source
 * gained turns a fact's mark true and one lost turns it false, each a fact withdrawn and one derived at once, read at
 * both polarities; and no fact needs it to hold, its derivations holding no row of it.
 */
const marking = (at: At): At => ({ ...unrequired(at), polarity: "both" })

/**
 * A rule walked (`ruleBody`). An aggregating rule's matches are read at both polarities and its head delivers its unit,
 * so its groups lie inside one unit. The unit it binds, from a stored relation it matches or a query that delivers one,
 * is what the restricting pass binds the region at (`restrictedRule`): the unit is bound once, by the outermost rule that
 * binds it, so the two sides of a containment between two queries are read inside one step, not each per unit of a
 * region of its own; a rule that binds no unit, which reads closed relations alone or a query whose unit is hidden,
 * leaves the restriction to the rules it reads.
 */
const walkedRule = (r: InferredRule, outer: At, w: Walk): WalkedRule | NotLocal => {
	if (r.interiors.length > 0 || r.attach.length > 0) {
		return lacking({ condition: "shape", shape: { kind: "nests" } })
	}
	const aggregates = Object.values(r.head).some((h) => h.kind === "aggregate")
	const rooted = ruleRooted(r, outer, aggregates, w)
	const at: At = aggregates ? { polarity: "both", rooted } : { ...outer, rooted }
	const body = ruleBody(r, at, aggregates, w)
	if (body instanceof NotLocal) {
		return body
	}
	const { bound, imports } = body
	const decided: DecidedRule = { rule: r, unit: bound?.unit, imports }
	if (bound === undefined) {
		return { decided, delivered: body.hidden ? hiddenUnit : noUnit }
	}
	w.ruleUnits.set(r, bound.unit)
	const places = bound.held.flatMap((vs) => {
		const fields = headFieldsOf(r, vs)
		return isNonEmpty(fields) ? [fields] : []
	})
	const delivered: Delivered =
		places.length === bound.held.length ? { kind: "at", places } : hiddenUnit
	if (aggregates && delivered.kind !== "at") {
		return lacking({ condition: "aggregate" })
	}
	return { decided, delivered }
}

/**
 * The bind map of an import whose query, restricted with the unit bound (`Restriction`), reads the channels of the step it
 * stands in, a recursion's seeds and steps reading the unit there: each channel it reads bound to the importer's own of
 * that name, so the step's channels reach it, as an imported query's parameters are bound only by its bind map. A
 * violation query reads no parameter of its own, so every parameter a walked query reads is a channel; none for a query
 * that reads none.
 */
const passedChannels = (query: InferredQuery): Readonly<Record<string, InferredExpr>> =>
	Object.fromEntries(
		[...queryParamNames(query)].map((name): readonly [string, InferredExpr] => [
			name,
			{ kind: "param", name, type: { kind: "channel" } }
		])
	)

/** The channel a rule read per unit binds position `j` of its unit key to (`unitStep`). */
const unitParam = (j: number): InferredExpr => ({
	kind: "param",
	name: `unit${j}`,
	type: { kind: "channel" }
})

/** The variable a rule read per unit delivers its head field `field` in. */
const deliveredVar = (field: string): string => `delivered.${field}`

/**
 * The region of a whole rule or an upkeep as the rules read per unit match it (`regionOf`): a step (ir/rel.ts Step),
 * which no rewrite inlines into the rule that reads it, never an import, whose delta the rewrites would read as the
 * occurrence itself, once per row written.
 */
type RegionStep = Extract<InferredSource, { readonly kind: "step" }>

/**
 * A rule read per unit of the region: the region's keys first, each bound to the rule's unit variables, then the rule
 * itself as a step (ir/desc.ts SourceDesc `step`), its unit variables its channels (`channelled`), which the step's bind
 * map binds to the region's keys, delivering its head (`readPerUnit`). A step is a subquery PostgreSQL never pulls up,
 * read LATERAL after the region (lower/conservative/step), so the rule runs once per unit the transaction wrote, its
 * every read an index range at that unit's key, and an aggregate or a negation in it reads that unit alone, whatever
 * PostgreSQL estimates of the region.
 */
const unitStep = (r: InferredRule, unit: ReadonlyArray<string>, region: RegionStep): InferredRule =>
	readPerUnit(
		queryOf([channelled(r, unit)], r.loc),
		r.vars.filter((v) => unit.includes(v.id)),
		Object.keys(r.head),
		region,
		r.loc
	)

/**
 * A rule with its unit's variables `unit` read as the channels a step's bind map binds them to, position by position,
 * wherever the rule reads them: its matches' bindings, the terms its sources take in its scope (ir/desc.ts
 * mapBindTerms: a call's arguments, a text's split, an import's bind map), its conditions and its head.
 */
const channelled = (r: InferredRule, unit: ReadonlyArray<string>): InferredRule => {
	const channels = new Map(unit.map((v, j) => [v, unitParam(j)] as const))
	const leaves: LeafRewrite = { var: (id) => channels.get(id), field: () => undefined }
	return {
		...r,
		vars: r.vars.filter((v) => !channels.has(v.id)),
		matches: r.matches.map((m) => ({
			...m,
			source: mapBindTerms(m.source, (e) => mapLeaves(e, leaves)),
			bindings: mapBindings(m.bindings, leaves)
		})),
		where: r.where.map((x) => mapLeaves(x, leaves)),
		head: mapScalarHead(r.head, leaves)
	}
}

/**
 * The query `step`, every rule of which reads the unit at the channels, read per unit of the region: the region's keys
 * first, bound to `unit`'s variables, then `step` as a step whose bind map binds the channels to them, its facts'
 * `fields` delivered.
 */
const readPerUnit = (
	step: InferredQuery,
	unit: ReadonlyArray<VarDesc>,
	fields: ReadonlyArray<string>,
	region: RegionStep,
	loc: SourceLoc
): InferredRule => ({
	vars: [...unit, ...fields.map((f) => ({ id: deliveredVar(f), origin: undefined, loc }))],
	matches: [
		{
			source: region,
			bindings: Object.fromEntries(unit.map((v, j) => [unitColumn(j), varRef(v.id)] as const)),
			loc
		},
		{
			source: {
				kind: "step",
				query: step,
				bind: Object.fromEntries(unit.map((v, j) => [`unit${j}`, varRef(v.id)] as const))
			},
			bindings: Object.fromEntries(fields.map((f) => [f, varRef(deliveredVar(f))] as const)),
			loc
		}
	],
	where: [],
	head: Object.fromEntries(fields.map((f) => [f, varRef(deliveredVar(f))] as const)),
	interiors: [],
	attach: [],
	loc
})

/** The rules of a stage walked, with how they deliver their facts' units (`walkedRules`). */
interface WalkedStage {
	readonly rules: NonEmptyReadonlyArray<DecidedRule>
	readonly delivered: Delivered
}

/**
 * How a union of facts delivered as `a` and as `b` delivers them: at each place the fields both deliver it at, every
 * fact of the union holding the unit there (`Place`); hidden where both hold their facts within units, but at some
 * position at no field alike; and not unit-local where one reads no unit and the other does, whose facts no unit holds.
 */
const joinedDelivery = (a: Delivered, b: Delivered): Delivered | NotLocal => {
	if (a.kind === "none" || b.kind === "none") {
		return a.kind === b.kind ? a : lacking({ condition: "split", split: { kind: "union" } })
	}
	if (a.kind === "hidden" || b.kind === "hidden" || a.places.length !== b.places.length) {
		return hiddenUnit
	}
	const places = a.places.flatMap((p, j) => {
		const both = p.filter((f) => b.places[j]?.includes(f) === true)
		return isNonEmpty(both) ? [both] : []
	})
	return places.length === a.places.length ? { kind: "at", places } : hiddenUnit
}

/** Rules of one stage walked, the `i`th at `at(i)`, and how the union of their facts delivers its units
 * (`joinedDelivery`). */
const walkedRules = (
	rules: NonEmptyReadonlyArray<InferredRule>,
	at: (i: number) => At,
	w: Walk
): WalkedStage | NotLocal => {
	const out: Array<WalkedRule> = []
	for (const [i, r] of rules.entries()) {
		const read = walkedRule(r, at(i), w)
		if (read instanceof NotLocal) {
			return read
		}
		out.push(read)
	}
	const [first, ...rest] = out
	if (first === undefined) {
		defect("a stage of at least one rule")
	}
	let delivered: Delivered | NotLocal = first.delivered
	for (const r of rest) {
		delivered = delivered instanceof NotLocal ? delivered : joinedDelivery(delivered, r.delivered)
	}
	return delivered instanceof NotLocal
		? delivered
		: { rules: mapNonEmpty([first, ...rest], (r) => r.decided), delivered }
}

/** Whether a rule reads self among its matches: a recursion's step, where the checker admits it (check/recursion). */
const readsSelf = (r: InferredRule): boolean => r.matches.some((m) => m.source.kind === "self")

/**
 * A recursion walked where it is unit-local, the one decision of it that both the admission (`wholeRule`) and the
 * restriction (`restrictedRecursion`) read: its seeds, its base rules and every recursive rule that reads no self, which
 * the checker folds into the base (check/recursion/scan.ts), each walked as any rule is and delivering the recursion's
 * unit alike, at the fields `fields` of its row (`joinedDelivery`); and every step, a recursive rule that reads self,
 * carrying the unit: walked with self read at those fields (`sourceUnit`), its self match and every match of a stored
 * relation or a query binding the unit to one sequence of variables (`walkedRule`), and its head delivering exactly
 * those variables at those same fields (`carries`). Not unit-local where a seed delivers no unit or a hidden one, or a
 * step leaves it. A seed's bare head literals are typed by the row's declared columns (`typedSeed`), as the checker
 * types them in a recursion's arm.
 */
const unitLocalRecursion = (
	st: Extract<InferredStage, { readonly kind: "recursive" }>,
	at: At,
	w: Walk
): WalkedQueryStage | NotLocal => {
	const row = st.recursive.row
	const read = new Map<InferredRule, WalkedRule>()
	let delivered: Delivered | NotLocal | undefined
	for (const r of [...st.recursive.base, ...st.recursive.rec.filter((x) => !readsSelf(x))]) {
		const seed = walkedRule(typedSeed(r, row), { ...at, rooted: undefined }, w)
		if (seed instanceof NotLocal) {
			return seed
		}
		delivered =
			delivered === undefined
				? seed.delivered
				: delivered instanceof NotLocal
					? delivered
					: joinedDelivery(delivered, seed.delivered)
		read.set(r, seed)
	}
	if (delivered instanceof NotLocal) {
		return delivered
	}
	if (delivered?.kind !== "at") {
		return lacking({ condition: "recursion", recursion: "seeds" })
	}
	const places = delivered.places
	const stepWalk: Walk = { ...w, self: places }
	for (const r of st.recursive.rec) {
		if (read.has(r)) {
			continue
		}
		const step = walkedRule(r, { ...at, rooted: undefined }, stepWalk)
		if (step instanceof NotLocal) {
			return step
		}
		if (!carries(step.delivered, places)) {
			return lacking({ condition: "recursion", recursion: "step" })
		}
		read.set(r, step)
	}
	const decidedOf = (r: InferredRule): DecidedRule =>
		defined(read.get(r), "a walked rule per rule of the recursion").decided
	return {
		stage: {
			kind: "recursive",
			stage: st,
			places,
			base: mapNonEmpty(st.recursive.base, decidedOf),
			rec: mapNonEmpty(st.recursive.rec, decidedOf)
		},
		delivered
	}
}

/** The variable a recursion read per unit binds position `j` of the region's unit key to (`unitLocalRecursion`). */
const recursionUnitVar = (j: number): string => `recursion.unit.${j}`

/** A seed with each bare literal of its head typed by the row's declared column of its field (`unitLocalRecursion`). */
const typedSeed = (r: InferredRule, row: Readonly<Record<string, FieldDesc>>): InferredRule => ({
	...r,
	head: Object.fromEntries(
		Object.entries(r.head).map(([field, h]): readonly [string, InferredHead] => {
			const declared = row[field]
			return [
				field,
				h.kind === "literal" && h.type === undefined && declared !== undefined
					? { ...h, type: declared }
					: h
			]
		})
	)
})

/**
 * Whether a walked step, delivering as `step`, carries its recursion's unit: its head delivers its unit at every field
 * of each of `places`, the places self holds it at, so every row it adds holds the unit there as its seeds' rows do.
 */
const carries = (step: Delivered, places: ReadonlyArray<Place>): boolean =>
	step.kind === "at" &&
	step.places.length === places.length &&
	places.every((p, j) => p.every((f) => step.places[j]?.includes(f) === true))

/** A stage walked, its decision and how it delivers its facts' units. */
interface WalkedQueryStage {
	readonly stage: DecidedStage
	readonly delivered: Delivered
}

/**
 * A query walked (`Walked`): each rule of its rules and union stages, through a name, walked (`walkedRule`), a union's
 * input and arms joined (`joinedDelivery`); a recursion walked where it carries its unit through every step
 * (`unitLocalRecursion`); an order, a take, an approximation or an attachment is no unit-local query. Read past a root,
 * its rules are one choice's alternatives (Required), each rule at its own; where it derives rows outside its rules (a
 * recursion's, TopRules `unrooted`), no derivation needs what any of them reads.
 */
const walked = (query: InferredQuery, at: At, w: Walk): Walked | NotLocal => {
	const derives = topRules(query.stage)
	const alternative =
		derives.kind === "rules" ? alternativesAt(at, derives.count, w) : () => unrequired(at)
	const stage = (st: InferredStage, first: number): WalkedQueryStage | NotLocal => {
		switch (st.kind) {
			case "rules": {
				const read = walkedRules(st.arms, (i) => alternative(first + i), w)
				return read instanceof NotLocal
					? read
					: { stage: { kind: "rules", stage: st, arms: read.rules }, delivered: read.delivered }
			}
			case "union": {
				const input = stage(st.input, first)
				const read = walkedRules(st.arms, (i) => alternative(first + rulesBefore(st.input) + i), w)
				if (input instanceof NotLocal) {
					return input
				}
				if (read instanceof NotLocal) {
					return read
				}
				const delivered = joinedDelivery(input.delivered, read.delivered)
				return delivered instanceof NotLocal
					? delivered
					: {
							stage: { kind: "union", stage: st, input: input.stage, arms: read.rules },
							delivered
						}
			}
			case "named": {
				const input = stage(st.input, first)
				return input instanceof NotLocal
					? input
					: {
							stage: { kind: "named", stage: st, input: input.stage },
							delivered: input.delivered
						}
			}
			case "recursive":
				return unitLocalRecursion(st, alternative(first), w)
			case "attach":
			case "order":
			case "take":
			case "approx":
				return lacking({ condition: "shape", shape: { kind: "stage", stage: st.kind } })
		}
	}
	const read = stage(query.stage, 0)
	return read instanceof NotLocal
		? read
		: { decided: { query, stage: read.stage }, delivered: read.delivered }
}

/**
 * The restricting pass (see the header): a decided query (Decided) read with its unit bound as `mode` says
 * (`Restriction`), over the region's step `region`, each copy it makes of a query recorded as made of that query
 * (`definitions`, WholeRule `definitionOf`). A pure reading of the deciding walk's decision: every query, stage and rule
 * it reads is one the walk found unit-local, so it decides nothing and refuses nothing. It shares every part of the text
 * it leaves as it was, the query itself where it changes nothing, so a query the laws' violations import, read by each
 * law live as one (query.ts liveReading), is one query in every statement the judge navigates (navigate.ts boundInside).
 */
interface Restricting {
	readonly region: RegionStep
	readonly definitions: WeakMap<InferredQuery, InferredQuery>
	readonly units: UnitReads
}

/**
 * How an outermost rule that binds a unit reads the rows its holders hold there (`restrictedRule`): `tables`, per unit
 * of the region, each holder read at the unit's key; `founded`, at units the run's transaction founded and no earlier
 * run of it derived (FoundedForm), whose holders hold exactly the rows of their sides of news the run reads, a rule of
 * no import whose matches read one of `drivers`, the holders whose side of news the region reads, from that side alone
 * (`drivenRule`).
 */
type UnitReads =
	| { readonly kind: "tables" }
	| { readonly kind: "founded"; readonly drivers: ReadonlySet<string> }

/** A decided query restricted (`Restricting`), itself where nothing in it changes, else a copy recorded as made of it. */
const restricted = (d: Decided, mode: Restriction, cx: Restricting): InferredQuery => {
	const stage = restrictedStage(d.stage, mode, cx)
	if (stage === d.query.stage) {
		return d.query
	}
	return copied(d.query, stage, cx)
}

/** A copy of `query` at the stage the pass leaves it (`restricted`), recorded as made of `query` (Restricting
 * `definitions`). */
const copied = (query: InferredQuery, stage: InferredStage, cx: Restricting): InferredQuery => {
	const copy: InferredQuery = { ...query, stage }
	cx.definitions.set(copy, query)
	return copy
}

/** A decided stage restricted (`restricted`), itself where nothing in it changes. */
const restrictedStage = (s: DecidedStage, mode: Restriction, cx: Restricting): InferredStage => {
	switch (s.kind) {
		case "rules": {
			const arms = mapNonEmpty(s.arms, (r) => restrictedRule(r, mode, cx))
			return sameOrder(arms, s.stage.arms) ? s.stage : { ...s.stage, arms }
		}
		case "union": {
			const input = restrictedStage(s.input, mode, cx)
			const arms = mapNonEmpty(s.arms, (r) => restrictedRule(r, mode, cx))
			return input === s.stage.input && sameOrder(arms, s.stage.arms)
				? s.stage
				: { ...s.stage, input, arms }
		}
		case "named": {
			const input = restrictedStage(s.input, mode, cx)
			return input === s.stage.input ? s.stage : { ...s.stage, input }
		}
		case "recursive":
			return restrictedRecursion(s, mode, cx)
	}
}

/**
 * A decided rule restricted: at the region, one that binds a unit read per unit (`unitStep`), its body with the unit
 * bound; any other its body read as `mode` says (`restrictedBody`).
 */
const restrictedRule = (r: DecidedRule, mode: Restriction, cx: Restricting): InferredRule => {
	if (mode !== "region" || r.unit === undefined) {
		return restrictedBody(r, mode, cx)
	}
	const driven = cx.units.kind === "founded" ? drivenRule(r, cx.units.drivers) : undefined
	return driven ?? unitStep(restrictedBody(r, "bound", cx), r.unit, cx.region)
}

/**
 * A rule of no import that binds a unit, read at founded units (UnitReads `founded`): its first match of a holder of
 * `drivers` read from the holder's side of news, every other read as it stands, so the rows it derives are those of
 * the rows the run wrote there, each read once, where a step per unit read the holder again at each unit's key, one
 * index range a unit beside the region's own read of the side. At a founded unit the holder holds exactly that side's
 * rows (FoundedForm), so the rule's facts there are the same; every unit the side touches is founded where the founded
 * call runs (physical/ddl/rules.ts CallRuns `fresh`), so a unit outside the region yields only facts of a fresh unit.
 * None where the rule reads an import, which reads the unit at a step's channels (`passedChannels`), or matches no
 * driver.
 */
const drivenRule = (r: DecidedRule, drivers: ReadonlySet<string>): InferredRule | undefined => {
	const text = r.rule
	const at = text.matches.findIndex(
		(m) => m.source.kind === "relation" && drivers.has(m.source.name)
	)
	const driver = text.matches[at]
	if (r.imports.size > 0 || driver?.source.kind !== "relation") {
		return undefined
	}
	const relation = driver.source.name
	return {
		...text,
		matches: text.matches.map((m, i) =>
			i === at ? { ...m, source: { kind: "delta", side: "added", relation } } : m
		)
	}
}

/**
 * A decided rule's text with each query it reads, by a match, a relational filter or a head existence at any depth, restricted as `mode`
 * says, its import passing the channels it reads (`passedChannels`); the rule itself where nothing in it changes.
 */
const restrictedBody = (r: DecidedRule, mode: Restriction, cx: Restricting): InferredRule => {
	const text = r.rule
	const read = (at: InferredMatch | InferredExpr, source: InferredSource): InferredSource => {
		const imported = r.imports.get(at)
		if (imported === undefined) {
			return source
		}
		const query = restricted(imported.decided, mode, cx)
		const bind = passedChannels(query)
		return query === imported.source.query && Object.keys(bind).length === 0
			? imported.source
			: { ...imported.source, query, bind }
	}
	const expr = (e: InferredExpr): InferredExpr => {
		if (e.kind === "absent" || e.kind === "exists") {
			const source = read(e, e.source)
			return source === e.source ? e : { ...e, source }
		}
		const changed = { any: false }
		const each = mapExprChildren(e, (x) => {
			const y = expr(x)
			changed.any ||= y !== x
			return y
		})
		return changed.any ? each : e
	}
	const matches = text.matches.map((m) => {
		const source = read(m, m.source)
		return source === m.source ? m : { ...m, source }
	})
	const where = text.where.map(expr)
	const head = Object.entries(text.head).map(([field, h]): readonly [string, InferredHead] => [
		field,
		h.kind === "aggregate" || h.kind === "producer" ? h : expr(h)
	])
	return sameOrder(matches, text.matches) &&
		sameOrder(where, text.where) &&
		head.every(([field, h]) => h === text.head[field])
		? text
		: { ...text, matches, where, head: Object.fromEntries(head) }
}

/**
 * A decided recursion restricted: every seed and every step read at the channels (`channelled`), its body with the unit
 * bound, so a recursion one of their imports reads is read at the channels in turn; at the region, the recursion read
 * per unit of the region as one query (`readPerUnit`). Each read of a stored relation is then an index range at the
 * unit's key, the step's as well as the seed's, whatever PostgreSQL estimates of the working table. That is the whole
 * restriction of the fixed point: every state is derived from one seed by steps, each of which delivers the unit it
 * read from self, so every state holds its seed's unit, and the states of one unit are exactly the fixed point of the
 * seeds at that unit under the same steps, σ(lfp(B, T)) = lfp(σB, T) for σ over the carried unit fields; a step reads
 * the channel where it read self's unit, which every state it extends holds. No rule of the recursion is read per unit
 * on its own (`unitStep`): a step read so would nest self inside a subquery, which no recursion admits.
 */
const restrictedRecursion = (
	s: Extract<DecidedStage, { readonly kind: "recursive" }>,
	mode: Restriction,
	cx: Restricting
): InferredStage => {
	const ruleOf = (r: DecidedRule): InferredRule => {
		const text = restrictedBody(r, "bound", cx)
		return r.unit === undefined ? text : channelled(text, r.unit)
	}
	const st = s.stage
	const recursion: InferredStage = {
		...st,
		recursive: {
			...st.recursive,
			base: mapNonEmpty(s.base, ruleOf),
			rec: mapNonEmpty(s.rec, ruleOf)
		}
	}
	switch (mode) {
		case "bound":
			return recursion
		case "region": {
			const unit = s.places.map((_, j): VarDesc => ({
				id: recursionUnitVar(j),
				origin: undefined,
				loc: st.loc
			}))
			return {
				kind: "rules",
				arms: [
					readPerUnit({ stage: recursion }, unit, Object.keys(st.recursive.row), cx.region, st.loc)
				],
				loc: st.loc
			}
		}
	}
}

/** A unit's holders by relation, each with its leading key fields. */
const holdersOf = (unit: Unit): ReadonlyMap<string, NonEmptyReadonlyArray<string>> =>
	new Map(unit.holders.map((h) => [h.relation, h.fields] as const))

/** The variable a region's rule binds `field` of a written row to, beside its unit key's (`regionOf`). */
const rowVar = (field: string): string => `row.${field}`

/** The sides of a relation's writes an occurrence read at `polarity` needs: what it gains where it is read positively,
 * what it loses where negatively, both where either changes it. */
const sidesAt = (polarity: Yields): ReadonlyArray<ProbeSide> => {
	switch (polarity) {
		case "positive":
			return ["added"]
		case "negative":
			return ["removed"]
		case "both":
			return ["added", "removed"]
	}
}

/** A field of a containment's source and the field of its target it is paired with. */
interface FieldPair {
	readonly from: FieldName
	readonly to: FieldName
}

/**
 * A containment of one relation's fields in another's, field for field, over the rows of its source its selection
 * admits: each row of `from` every conjunct of `selection` holds of, every row where it states none, holds at
 * `pairs[i].from` the values some row of `to` holds at `pairs[i].to`. One the schema states (`regionFactsOf`,
 * analysis/derived/drawn.ts SchemaContainments) is a law, holding in every committed state: the migration that adds it
 * checks every row, and every COMMIT after holds it, whatever discharges it, its foreign key or the rule judge. One a
 * derived relation's definition draws (drawn.ts viewContainments) holds of every row the definition derives.
 */
export interface FieldContainment {
	readonly from: string
	readonly to: string
	readonly pairs: NonEmptyReadonlyArray<FieldPair>
	/** The conjuncts of its source's selection, each a predicate of a row of `from` over its fields. */
	readonly selection: ReadonlyArray<ExprDesc>
}

/**
 * The containments a schema's statements and definitions state and compose (`containmentFactsOf`), each over the rows
 * of its source its selection admits, indexed once per schema by target and by source, and each tree's root fields by
 * its relation: decided once where the schema is checked (analysis/schema.ts CheckedSchema `containments`), read by a
 * stored relation's admission (UnitFacts `containments`, a read by reference's reach) and by the theory's region facts
 * alike (RegionFacts).
 */
export interface ContainmentFacts {
	readonly containments: ReadonlyArray<FieldContainment>
	/**
	 * The containments by their target, each target's in their order among `containments`: what an occurrence's proof
	 * reads (`witnessesOf`), indexed once with the facts, O(1) an occurrence where each occurrence scanned every
	 * containment of the schema, O(occurrences x containments) over a theory: 5,171,760 tests over the 2,612 occurrences
	 * of edullm's QTI schema's whole rules (qti-pie 1bf7dcc).
	 */
	readonly into: ReadonlyMap<string, ReadonlyArray<FieldContainment>>
	/**
	 * The containments over every row of their source, of no selection, by the source, each source's in their order among
	 * `containments`: what navigation orders a chain by (analysis/theory/navigate.ts Navigation), indexed once with the
	 * facts, where each navigation, one for each judged statement and each ChangeSet's front end, filtered and grouped
	 * every containment of the schema again (metis's suite installation at grizzle 501bb32f: 11 s of its judge's CPU).
	 */
	readonly over: ReadonlyMap<string, ReadonlyArray<FieldContainment>>
	/**
	 * Every containment by its source, each source's in their order among `containments`: what a read by reference's
	 * reach reads (`unreachedReference`), each containment out of a relation the rule matches whose selection the
	 * match's conditions imply, indexed once with the facts where each stored relation's admission grouped every
	 * containment of the schema again.
	 */
	readonly outOf: ReadonlyMap<string, ReadonlyArray<FieldContainment>>
	/**
	 * Each relation a tree statement states the tree of, `tree(T, parent, at, n)`, with its
	 * root fields r…, which its primary key (r…, start) leads with (analysis/theory/families.ts treeShape): its rows at
	 * one value of r… are one tree, its every row but its root a member of its parent at one slot below its count.
	 */
	readonly roots: ReadonlyMap<string, NonEmptyReadonlyArray<string>>
}

/** What a whole rule's region reads of the schema's laws (`regionOf`): each containment over the rows of its source its
 * selection admits, and each tree's root fields by its relation (`witnessesOf`, ContainmentFacts); and what navigation
 * orders a chain by (analysis/theory/navigate.ts Navigation `narrower`), those containments and each stored relation's
 * keys. */
export interface RegionFacts extends ContainmentFacts {
	/**
	 * Each stored relation, by name, with its keys over every row (ir/law.ts relationKeyNames), each once: an ordinary
	 * relation's primary key, then each candidate key a statement states of it; a closed relation's key; a stored derived
	 * relation's primary key, then each other key its definition proves, each a unique index of its table. A lookup bound
	 * at every field of one reads one row at most, and one row stands at each of its values at a time.
	 */
	readonly keys: ReadonlyMap<string, NonEmptyReadonlyArray<NonEmptyReadonlyArray<string>>>
	/**
	 * Each stored relation that sits in a declared unit, by name, with the unit and the fields its primary key leads
	 * with (schema/own.ts unitOf): every write of its rows borrows that unit at their key exclusively, so its rows at a
	 * unit a transaction writes are the transaction's own until it commits (`membershipOf`).
	 */
	readonly members: ReadonlyMap<string, DeclaredMember>
}

/**
 * Containment facts of `parts`, their containments indexed by target, by source and, over every row, by source
 * (ContainmentFacts `into`, `outOf`, `over`), each index derived here of the containments it indexes, so no facts value
 * holds an index of other containments than its own.
 */
const containmentFacts = (
	parts: Pick<ContainmentFacts, "containments" | "roots">
): ContainmentFacts => ({
	containments: parts.containments,
	into: Map.groupBy(parts.containments, (c) => c.to),
	over: Map.groupBy(
		parts.containments.filter((c) => c.selection.length === 0),
		(c) => c.from
	),
	outOf: Map.groupBy(parts.containments, (c) => c.from),
	roots: parts.roots
})

/** Region facts of `parts`: its containments indexed (`containmentFacts`), beside its keys and its members. */
export const regionFacts = (
	parts: Pick<RegionFacts, "containments" | "keys" | "roots" | "members">
): RegionFacts => ({ ...containmentFacts(parts), keys: parts.keys, members: parts.members })

/**
 * The region facts of a schema whose containments are `contained` (`containmentFactsOf`), over `relations`, the theory's,
 * and `members`: each relation with its keys (RegionFacts `keys`), whatever its kind, its primary key, then each other
 * key not already held as a set of its fields.
 */
export const regionFactsOf = (
	contained: ContainmentFacts,
	relations: ReadonlyMap<string, TheoryRelation>,
	members: ReadonlyMap<string, DeclaredMember>
): RegionFacts => ({
	...contained,
	keys: new Map(
		[...relations.values()].map((r) => {
			const [primary, ...others] = relationKeyNames(r)
			const held: [NonEmptyReadonlyArray<string>, ...Array<NonEmptyReadonlyArray<string>>] = [
				primary
			]
			for (const key of others) {
				if (!held.some((k) => k.length === key.length && key.every((f) => k.includes(f)))) {
					held.push(key)
				}
			}
			return [r.name, held] as const
		})
	),
	members
})

/**
 * The containments derived relation `name`'s definition states of it into a relation it reads (`regionFactsOf`): D(F) ⊆
 * N(G) wherever every rule of its one rules stage matches N, stored or derived, by a match that binds each field of G
 * to the variable the rule's head delivers at the paired field of F, the pairs every rule's match binds alike. Each row
 * of D is a rule's fact, derived from a row n of N its match reads, and the rule delivers at each field of F the
 * variable the match binds at its pair in G, so the row holds at F the values n holds at G. The first rule's matches of
 * N each start a candidate, which each later rule narrows to the pairs of its match that keeps the most of them; a
 * definition of another stage, a recursion or an order, states none.
 */
const definedOf = (
	name: string,
	query: QueryDesc,
	held: (name: string) => boolean
): ReadonlyArray<FieldContainment> => {
	const stage = query.stage
	if (stage.kind !== "rules") {
		return []
	}
	/** The pairs of D's head fields and N's fields a rule's match `m` binds alike. */
	const pairsOf = (rule: RuleDesc, m: MatchDesc): ReadonlyArray<FieldPair> =>
		Object.entries(rule.head).flatMap(([from, h]) =>
			h.kind === "var"
				? Object.entries(m.bindings).flatMap(([to, b]) =>
						b.kind === "var" && b.var === h.var
							? [{ from: statedFieldName(from), to: statedFieldName(to) }]
							: []
					)
				: []
		)
	const same = (a: FieldPair, b: FieldPair) => a.from === b.from && a.to === b.to
	const [first, ...rest] = stage.arms
	return first.matches.flatMap((m) => {
		const n = m.source.kind === "relation" ? m.source.name : undefined
		if (n === undefined || !held(n)) {
			return []
		}
		const pairs = rest.reduce(
			(kept, rule) =>
				rule.matches
					.filter((o) => o.source.kind === "relation" && o.source.name === n)
					.map((o) => kept.filter((p) => pairsOf(rule, o).some((q) => same(p, q))))
					.reduce<ReadonlyArray<FieldPair>>(
						(best, next) => (next.length > best.length ? next : best),
						[]
					),
			pairsOf(first, m)
		)
		return isNonEmpty(pairs) ? [{ from: name, to: n, pairs, selection: [] }] : []
	})
}

/**
 * The containments one statement states (`regionFactsOf`), each a FieldContainment: a `contained` statement's between
 * any two relations `held` names, stored or derived, a law every committed state holds whatever kind its sides are; a
 * family's or a tree's between its stored relations.
 */
const statedOf = (
	s: OwnedStatement,
	stored: (name: string) => RelationInfo | undefined,
	held: (name: string) => boolean
): ReadonlyArray<FieldContainment> => {
	switch (s.kind) {
		case "contained": {
			const pairs = s.pairs.flatMap((p) =>
				p.left.kind === "field" && p.right.kind === "field"
					? [{ from: statedFieldName(p.left.field), to: statedFieldName(p.right.field) }]
					: []
			)
			return held(s.left.relation) &&
				held(s.right.relation) &&
				isNonEmpty(pairs) &&
				pairs.length === s.pairs.length
				? [
						{
							from: s.left.relation,
							to: s.right.relation,
							pairs,
							selection: s.left.selection.conjuncts
						}
					]
				: []
		}
		case "family":
		case "tree": {
			const member = stored(s.member.relation)
			const owner = stored(s.slots.owner)
			if (member === undefined || owner === undefined) {
				return []
			}
			const group =
				s.kind === "family"
					? s.member.terms.slice(0, owner.primary.fields.length)
					: [
							...s.root.map((field): TermDesc => ({ kind: "field", field })),
							...s.member.terms.slice(0, 1)
						]
			const pairs = owner.primary.fields.flatMap((key, j) => {
				const term = group[j]
				return term?.kind === "field" ? [{ from: statedFieldName(term.field), to: key.name }] : []
			})
			return isNonEmpty(pairs) && pairs.length === owner.primary.fields.length
				? [{ from: member.name, to: owner.name, pairs, selection: [] }]
				: []
		}
		case "key":
		case "mutable":
		case "race":
		case "transition":
		case "check":
		case "fold":
		case "unit":
		case "series":
			return []
	}
}

/** A containment's relations and field pairs as one text: what two canonically equal containments share. */
const pairedKey = (c: FieldContainment): string =>
	[c.from, c.to, ...c.pairs.flatMap((p) => [p.from, p.to])].join("\u0000")

/**
 * The containments `statements` state over the rows of a relation its source's selection admits, field by field into a
 * relation (`RegionFacts`), and every one they compose to:
 *
 * - a `contained` statement whose source and target are each a stored or a derived relation, at its pairs of a field
 *   on each side, its source's selection its own (FieldContainment `selection`), its
 *   target selecting rows or not, since a row in a selection of `to` is a row of `to`;
 * - a derived relation into each relation every rule of its definition matches at the fields its head delivers there
 *   (`definedOf`), so a containment into a derived relation composes into the relations its definition reads;
 * - a family's member relation at its group into its owner at the owner's primary key, the group's j-th field paired
 *   with the key's j-th, as counted(on(F, g…), fin(O, n)) and ordered(on(F, g…, i), fin(O, n)) pair them
 *   (analysis/theory/families.ts familyShape), over every row of F: every member names its owner, a law every
 *   committed state holds, whatever discharges it; and a tree's relation into itself at its root fields and its parent
 *   paired with its root fields and its start (treeShape), over every row: every member's parent is a row of its tree,
 *   and each root is its own parent;
 * - and E ⊆ N wherever E ⊆ M and M ⊆ N hold, M ⊆ N over every row of M, at each pair of M ⊆ N whose field of M one of
 *   E ⊆ M's pairs reaches, over the rows of E E ⊆ M's selection admits (`composed`).
 *
 * A containment holds at any of its pairs alone, its projection: each row of its source meets a row of its target at
 * every pair, and so at those kept. So a composition keeps the pairs of M ⊆ N that E ⊆ M reaches, where it reaches
 * one, and a witness reads a containment at the pairs its two occurrences bind alike (`witnessesOf`). A statement with
 * a pred term holds only of the rows whose predecessor is defined, a condition none of its field pairs states, so it
 * states no fact a region reads. A containment of a relation into itself at its own fields
 * states nothing and is not held. In statement order, then each composition in the order the closure meets it, each
 * containment once. Beside them, each tree statement's stored relation with its root fields (ContainmentFacts
 * `roots`).
 */
export const containmentFactsOf = (
	statements: ReadonlyArray<StatedStatement>,
	relations: ReadonlyMap<string, TheoryRelation>,
	definitions: ReadonlyMap<string, QueryDesc>
): ContainmentFacts => {
	const stored = (name: string): RelationInfo | undefined => {
		const r = relations.get(name)
		return r?.kind === "relation" ? r : undefined
	}
	const known = (name: string): boolean => stored(name) !== undefined || definitions.has(name)
	const stated = [
		...statements.flatMap(({ statement }) => statedOf(statement, stored, known)),
		...[...definitions].flatMap(([name, query]) => definedOf(name, query, known))
	]
	const containments: Array<FieldContainment> = []
	/**
	 * The containments held, by their relations and field pairs (`pairedKey`): one held is another only where both are
	 * alike, so a containment is compared, by canonical equality, with the few held at its own pairs alone.
	 */
	const heldAt = new Map<string, Array<FieldContainment>>()
	const hold = (c: FieldContainment): void => {
		const states = c.from !== c.to || c.pairs.some((p) => p.from !== p.to)
		if (!states) {
			return
		}
		const key = pairedKey(c)
		const alike = heldAt.get(key) ?? []
		if (alike.some((held) => canonicalEquals(held, c))) {
			return
		}
		alike.push(c)
		heldAt.set(key, alike)
		containments.push(c)
	}
	stated.forEach(hold)
	/** The stated containments over every row of their source, by it: each a second a composition reads (`composed`). */
	const everyRowOf = Map.groupBy(
		stated.filter((s) => s.selection.length === 0),
		(s) => s.from
	)
	for (let at = 0; at < containments.length; at++) {
		const first = defined(containments[at], "a containment the closure holds")
		for (const second of everyRowOf.get(first.to) ?? []) {
			const c = composed(first, second)
			if (c !== undefined) {
				hold(c)
			}
		}
	}
	const roots = new Map(
		statements.flatMap(({ statement: s }) =>
			s.kind === "tree" && stored(s.member.relation) !== undefined
				? [[s.member.relation, s.root] as const]
				: []
		)
	)
	return containmentFacts({ containments, roots })
}

/** E ⊆ N from E ⊆ M (`first`) and M ⊆ N (`second`), a containment over every row of M (`regionFactsOf` reads each
 * stated one out of first's target), over the rows of E `first`'s selection admits, at the pairs of `second` whose
 * field of M one of `first`'s pairs reaches, its projection there, where `first` reaches one. */
const composed = (
	first: FieldContainment,
	second: FieldContainment
): FieldContainment | undefined => {
	const pairs = second.pairs.flatMap((p) => {
		const from = first.pairs.find((q) => q.to === p.from)
		return from === undefined ? [] : [{ from: from.from, to: p.to }]
	})
	return isNonEmpty(pairs)
		? { from: first.from, to: second.to, pairs, selection: first.selection }
		: undefined
}

/**
 * The field `e` bounds and the literals it bounds it within (`implies`, `covers`): an equality of a field with a
 * literal, either side, the literal alone, or a field's membership in a list of literals; none for any other condition.
 */
const literalBound = <R extends Refs>(
	e: ExprDesc<Located, R>
): { readonly field: string; readonly values: ReadonlyArray<LiteralDesc> } | undefined => {
	if (e.kind === "in") {
		return e.arg.kind === "field" ? { field: e.arg.field, values: e.values } : undefined
	}
	if (e.kind !== "compare" || e.op !== "eq") {
		return undefined
	}
	if (e.left.kind === "field" && e.right.kind === "literal") {
		return { field: e.left.field, values: [e.right.value] }
	}
	return e.right.kind === "field" && e.left.kind === "literal"
		? { field: e.right.field, values: [e.left.value] }
		: undefined
}

/** Whether each of `values` is one of `within`, as canonical text spells literals. */
const among = (values: ReadonlyArray<LiteralDesc>, within: ReadonlyArray<LiteralDesc>): boolean =>
	values.every((v) => within.some((w) => canonicalEquals(v, w)))

/**
 * Whether every row a reading's `conditions` admit meets `conjunct`, a selection's conjunct over the same row's fields
 * (`covers`): some condition is the conjunct itself, as canonical text spells both; or the conjunct bounds a field
 * within literals (`literalBound`) and some condition bounds the field within some of them. A condition holds of every
 * row the reading reads, so a row it admits meets the conjunct. No other conjunct is implied: a selection the
 * conditions do not imply states no fact of the rows they read.
 */
const implies = (conditions: ReadonlyArray<InferredExpr>, conjunct: ExprDesc): boolean => {
	if (conditions.some((c) => canonicalEquals(c, conjunct))) {
		return true
	}
	const within = literalBound(conjunct)
	return (
		within !== undefined &&
		conditions.some((c) => {
			const bound = literalBound(c)
			return bound?.field === within.field && among(bound.values, within.values)
		})
	)
}

/**
 * Whether every row of `from` a reading's `conditions` admit meets one of `selections`, each a selection's conjuncts
 * (`witnessesOf`): the conditions imply one of them at each of its conjuncts (`implies`); or each is one conjunct
 * bounding one field f within literals (`literalBound`), and together they list every value of f a row the conditions
 * admit can hold: every value some condition bounds f within, or every value of f's type, a boolean's true and false or
 * a closed id's every handle, no type's domain holding a null. No other union is read: a value of f none of them lists,
 * which a row the conditions admit can hold, is one of a row none of them meets.
 */
const covers = (
	conditions: ReadonlyArray<InferredExpr>,
	selections: ReadonlyArray<ReadonlyArray<ExprDesc>>,
	from: RelationInfo
): boolean => {
	if (selections.some((s) => s.every((conjunct) => implies(conditions, conjunct)))) {
		return true
	}
	const bounds = selections.flatMap((s) => {
		const [only, ...more] = s
		const bound = only !== undefined && more.length === 0 ? literalBound(only) : undefined
		return bound === undefined ? [] : [bound]
	})
	const [first] = bounds
	if (
		first === undefined ||
		bounds.length !== selections.length ||
		!bounds.every((b) => b.field === first.field)
	) {
		return false
	}
	const listed = bounds.flatMap((b) => b.values)
	const type = from.heading.find((f) => f.name === first.field)?.type
	const domain = type === undefined ? undefined : finiteDomain(type)
	return (
		conditions.some((c) => {
			const bound = literalBound(c)
			return bound?.field === first.field && among(bound.values, listed)
		}) ||
		(domain !== undefined && among(domain, listed))
	)
}

/** Every value of a type, where it has finitely many a selection's literals can list (`covers`): a boolean's true and
 * false, every handle a closed id can be (ir/scalar.ts closedHandles), a domain's its base's; none for any other type. */
const finiteDomain = (t: ScalarType): ReadonlyArray<LiteralDesc> | undefined =>
	t.carrier === "bool" ? [true, false] : closedHandles(t)

/**
 * What a witness fixes N's rows at (`witnessesOf`): `key`, the fields its two occurrences bind alike, a key of N among
 * them, or `roots`, N's tree's root fields, which they bind alike, no key among them.
 */
interface FixedAt {
	readonly by: "key" | "roots"
	readonly fields: NonEmptyReadonlyArray<string>
}

/** A witness of an occurrence (`witnessesOf`): what it fixes N's rows at, and the place of the occurrence beside it the
 * proof rests on. */
interface Witness extends FixedAt {
	readonly beside: number
}

/** A key's witness before a root's (`witnessOrder`). */
const fixedRank = { key: 0, roots: 1 } as const satisfies Record<FixedAt["by"], number>

/**
 * The order of an occurrence's witnesses (`witnessesOf`), a total order over what each witness is and none over where the
 * schema states its containment, so the order the schema states its containments in decides no proof: a key's before a
 * root's; then the fields by name, element by element, the longer first where one begins the other (core/order.ts
 * listOrder); then the occurrence beside, in the walk's order.
 */
const witnessOrder: Comparator<Witness> = combineAll([
	mapInput(compareNumbers, (w: Witness) => fixedRank[w.by]),
	mapInput(listOrder(compareStrings), (w: Witness) => w.fields),
	mapInput(compareNumbers, (w: Witness) => w.beside)
])

/**
 * The witnesses that may prove an occurrence `r` of a holder N needs no unit of a row N gained (`proofsOf`), each the
 * place of the occurrence beside it the proof rests on and the fields of N at which a row of N standing fixes N's rows: `r` positive, matched beside an occurrence of E at its polarity, a
 * containment of E into N over the rows of E its selection admits, read at its projection onto the pairs the two
 * occurrences bind alike, each pair's field of E and of N to one variable, F_E and F_N; the containment one the schema
 * states or composes (RegionFacts `containments`), or N's identity, N ⊆ N at each of its fields, which every row of N
 * holds of itself, so that two occurrences of N bound alike at a key, or in one tree, witness each other; the fields
 * named those at which a row of N standing fixes N's rows (`proofsOf`): F_N, where a key of N is among them, else the
 * root fields of N's tree (RegionFacts `roots`), where they are among them; and the occurrence of E reading only rows
 * the containment holds over: its conditions imply its selection (`implies`), or the selections of every containment
 * of E into N that witnesses at that occurrence and those fields together hold every row its conditions admit
 * (`covers`), each such row of E in one of them, which proves it at the same fields. Every such occurrence beside
 * `r`, those whose one containment's selection its conditions imply and those the union of their containments'
 * selections covers alone, in the order of what each reads (`witnessOrder`), least first, so the order the schema
 * states its containments in decides no proof; none where `r` is not positive, or N is mutable: an update of N's row in
 * place gains a row at a key where the side of olds lost none, since it captures an update only where it changes a
 * column that side reads (query.ts wholeTouches), so no proof finds the gained row a replacement. A mutable E needs no
 * such care: an update of a row of E beside `r` changes a column the rule reads there, or none the proof rests on, and
 * its unit is captured as any write of its side is.
 */
const witnessesOf = (
	r: RegionRead,
	regions: ReadonlyArray<RegionRead>,
	facts: RegionFacts,
	relations: ReadonlyMap<string, TheoryRelation>
): ReadonlyArray<Witness> => {
	const n = relations.get(r.relation)
	if (r.polarity !== "positive" || n?.kind !== "relation" || n.mutable) {
		return []
	}
	const root = facts.roots.get(n.name)
	/** The fields among `alike` at which a row of N standing fixes N's rows: themselves where a key of N is among them,
	 * N's tree's root fields where they are among them. */
	const fixedAt = (alike: NonEmptyReadonlyArray<string>): FixedAt | undefined =>
		relationKeys(n).some((key) => key.fields.every((f) => alike.includes(f.name)))
			? { by: "key", fields: alike }
			: root?.every((f) => alike.includes(f)) === true
				? { by: "roots", fields: root }
				: undefined
	const identity: FieldContainment = {
		from: n.name,
		to: n.name,
		pairs: mapNonEmpty(n.heading, (f) => ({ from: f.name, to: f.name })),
		selection: []
	}
	/** Each containment into N of the relation of an occurrence beside `r`, by the occurrence's place, at the fields of N
	 * it fixes N's rows at (`fixedAt`) among the pairs both bind alike, with the selection it holds over. */
	const held = [...(facts.into.get(n.name) ?? []), identity].flatMap((c) =>
		r.beside.flatMap((beside) => {
			const e = defined(regions[beside], "an occurrence beside another")
			if (e.relation !== c.from) {
				return []
			}
			const alike = c.pairs.flatMap((p) => {
				const v = r.bound[p.to]
				return v !== undefined && v === e.bound[p.from] ? [p.to] : []
			})
			const fixed = isNonEmpty(alike) ? fixedAt(alike) : undefined
			return fixed === undefined ? [] : [{ ...fixed, beside, selection: c.selection }]
		})
	)
	const where = (beside: number): ReadonlyArray<InferredExpr> =>
		defined(regions[beside], "an occurrence beside another").where
	/** Whether two containments witness at one occurrence and one set of fields. */
	const together = (a: (typeof held)[number], b: (typeof held)[number]): boolean =>
		a.beside === b.beside && sameOrder(a.fields, b.fields)
	const implied = held.filter((h) =>
		h.selection.every((conjunct) => implies(where(h.beside), conjunct))
	)
	const united = held.filter((h, j) => {
		const e = relations.get(defined(regions[h.beside], "an occurrence beside another").relation)
		return (
			e?.kind === "relation" &&
			held.findIndex((o) => together(o, h)) === j &&
			!implied.some((w) => together(w, h)) &&
			covers(
				where(h.beside),
				held.filter((o) => together(o, h)).map((o) => o.selection),
				e
			)
		)
	})
	return [...implied, ...united]
		.map(({ by, beside, fields }) => ({ by, beside, fields }))
		.toSorted(witnessOrder)
}

/**
 * Each occurrence of the walk `regions` a witness proves needs none of the rows N gained (`regionOf`), N closed, by its
 * place, with the fields the witness names: the proofs made at generate time,
 * once, as one assignment. The assignment takes the occurrences fewer conditions restrict first, then in the walk's
 * order, each proved by its first witness in the order of what each reads (`witnessesOf`, `witnessOrder`) whose chain
 * does not reach back to it: following each proved occurrence to the occurrence its witness rests on, every chain ends
 * at an occurrence the assignment proves of nothing, which reads every row its relation gained that its conditions
 * admit. A proof spares the region the rows its occurrence's relation gained, and an occurrence its conditions restrict
 * reads fewer of them where it stands unproved, so where occurrences prove each other, the one its conditions restrict
 * most is the one read.
 *
 * The proof. Let `r` be a positive occurrence of N matched beside an occurrence of E, a containment of E into N, one
 * the schema states or composes or N's identity, holding over the rows of E its selection admits, the occurrence of E
 * reading only such rows, and E(F_E) ⊆ N(F_N) its projection onto the pairs both occurrences bind to one variable each
 * (`witnessesOf`), N immutable. The projection holds wherever the containment does: each row of E meets a row of N at
 * every pair, so at the pairs kept; and E and N may be one relation, a tree's own parent axis or N's identity, two
 * occurrences of it beside each other. A fact that `r` reads from a row n that a transaction gave N holds a row e of E
 * with e[F_E] = n[F_N], one the occurrence of E reads, so one the selection admits. If the transaction gave E the row e
 * too, the fact holds a row its relation gained at the occurrence of E, which the assignment proves of nothing, so its
 * region reads e among the rows E gained, an update of a mutable E at a field the occurrence reads among them (query.ts
 * wholeTouches), or proves by a witness of its own, whose chain is shorter by one: by induction along the chain, which
 * ends at an occurrence proved of nothing, every occurrence of it beside the next in one rule and so in the fact, the
 * fact's unit is the region's, through a row gained at that last occurrence or a row lost at one before it. Otherwise e
 * stood before the transaction at the fields the occurrence reads, F_E among them, in a committed state, where the
 * containment held: a row n0 of N stood with n0[F_N] = e[F_E] = n[F_N], and so at n's values of the fields G the
 * witness names, no field of N `r` reads being changed in place, N immutable, which its immutability guard holds
 * against every UPDATE (physical/ddl/immutable.ts):
 *
 * - G = F_N, a key of N among them: N holds at most one row at those values, so the transaction removed n0, which its
 *   delta of the rows N lost holds, at n's values of F_N;
 * - G = r…, the root fields of N's tree (RegionFacts `roots`): the rows of N at n's values of r… before the transaction,
 *   n0 among them, were one tree, its root ρ the one at start 0 (T2 and the root pin; the key r…, start). Were no row
 *   of N at those values lost, every one stood after it, ρ among them, and the rows gained there would be rows of that
 *   one tree: the one of them of least start, g, is no root, since ρ is the one row at start 0; so its parent p, whose
 *   start is below g's (T3, T4 and T6: a member starts past its parent's start), stands after the transaction and was
 *   not gained, g's start being least, so p stood before; p's count is the same in both states, and in each its members
 *   fill exactly the slots below it, one each (its family's laws, at the key r…, parent, at); the member at g's slot
 *   before the transaction is no row lost, so it stands after at that slot, and it is g, which so was not gained. So the
 *   transaction lost a row of N at n's values of r….
 *
 * So a row N gained opens a fact through `r` only where E gained its row or where N lost a row at the row's values of
 * G; and N being closed, a row of it is lost only to a migration's data step, whose bracket checks the rule whole
 * (physical/ddl/recheck.ts), so the region reads no row N gained at `r` (`regionOf`).
 *
 * The proof reads `r`'s own polarity alone, positive, and changes no other occurrence's reads: an occurrence of N under
 * a negation, or one an aggregate reads, where a row N loses can open a violation, reads its own sides as before
 * (`sidesAt`), the rows N lost among them.
 */
const proofsOf = (
	regions: ReadonlyArray<RegionRead>,
	facts: RegionFacts,
	relations: ReadonlyMap<string, TheoryRelation>
): ReadonlyMap<number, NonEmptyReadonlyArray<string>> => {
	const proved = new Map<
		number,
		{ readonly beside: number; readonly fields: NonEmptyReadonlyArray<string> }
	>()
	/** Whether following the proofs from the occurrence at `from` to the occurrences they rest on reaches `to`. */
	const reaches = (from: number, to: number): boolean => {
		for (let at: number | undefined = from; at !== undefined; at = proved.get(at)?.beside) {
			if (at === to) {
				return true
			}
		}
		return false
	}
	const order = regions
		.map((r, at) => ({ at, conditions: r.where.length }))
		.toSorted((a, b) => a.conditions - b.conditions || a.at - b.at)
	for (const { at } of order) {
		const r = defined(regions[at], "an occurrence of the walk")
		const proof = witnessesOf(r, regions, facts, relations).find((w) => !reaches(w.beside, at))
		if (proof !== undefined) {
			proved.set(at, proof)
		}
	}
	return new Map([...proved].map(([at, proof]) => [at, proof.fields] as const))
}

/**
 * The places of the negative occurrences whose rows a transaction removes open no fact (`regionOf`): each occurrence o
 * of a relation B under a negation whose bindings hold a key K of B at variables of its root (RegionRead `rooted`),
 * where an occurrence p of B its root requires (every derivation of a fact holds a row p matches), positive, binds K at
 * the same variables of the root. Such as a containment's target that reads its own source, AssignmentStatus's rule of
 * the assignments no event is of reading Assignment at the containment's fields, Assignment ⊆ AssignmentStatus.
 *
 * The proof. Let a fact f of the root be one a transaction's removal of a row x of B opens through o: x matched o
 * before, so x[K] holds f's values of the root's variables at K; and f holds after, so a row y of B matches p after,
 * y[K] holding the same values. B holds one row at K at a time: if y stood before, it is x, which the transaction
 * removed, so y does not stand after; so the transaction gave B the row y, at p's polarity, positive, where the region
 * reads the rows B gains (`sidesAt`), a mutable B's row replaced at its key among them. So f's unit is read through p,
 * and o's side of the rows B lost adds no unit. A closed B loses no row at all (`regionOf`).
 */
const withdrawnAlone = (
	regions: ReadonlyArray<RegionRead>,
	facts: RegionFacts
): ReadonlySet<number> =>
	new Set(
		regions.flatMap((o, place) => {
			const rooted = o.rooted
			if (o.polarity !== "negative" || rooted === undefined) {
				return []
			}
			const proved = (facts.keys.get(o.relation) ?? []).some(
				(key) =>
					key.every((k) => rooted.fields[k] !== undefined) &&
					regions.some(
						(p) =>
							p.relation === o.relation &&
							p.polarity === "positive" &&
							p.rooted?.required.kind === "along" &&
							p.rooted.required.taken.length === 0 &&
							p.rooted.root === rooted.root &&
							key.every((k) => p.rooted?.fields[k] === rooted.fields[k])
					)
			)
			return proved ? [place] : []
		})
	)

/**
 * What a region's rule of an occurrence is canonically (`regionOf`): its side, its relation, the fields it binds in
 * their order, and the canonical text of each of its occurrence's conditions in their order, each segment of fields
 * led by its length. Its rule's every other part is a function of these: its variables and bindings of its fields,
 * named apart by `varOf`, its conditions those conditions with their fields renamed by it, its head its unit's key. Two
 * occurrences hold one identity exactly when their rules are canonically one rule.
 */
type RuleIdentity = ReadonlyArray<string | number>

/**
 * The fields a region's rule of occurrence `r` of a holder whose unit key is `key` binds (`occurrenceRule`): the key's,
 * then each field its conditions on its row read, in name order, each once.
 */
const occurrenceFields = (
	key: NonEmptyReadonlyArray<string>,
	r: RegionRead
): ReadonlyArray<string> => {
	const read = new Set<string>()
	for (const c of r.where) {
		mapLeaves(c, {
			var: () => undefined,
			field: (f) => {
				read.add(f)
				return undefined
			}
		})
	}
	return [...new Set([...key, ...[...read].toSorted(compareStrings)])]
}

/**
 * The region's rule of occurrence `r` of a holder whose unit key is `key` over its side `side` (`regionOf`): the unit
 * keys of the rows the side holds that meet the occurrence's conditions on its row, under `u0`…`u(k-1)`.
 */
const occurrenceRule = (
	key: NonEmptyReadonlyArray<string>,
	r: RegionRead,
	side: ProbeSide,
	loc: SourceLoc
): InferredRule => {
	const varOf = (field: string): string => {
		const j = key.indexOf(field)
		return j >= 0 ? regionVar(j) : rowVar(field)
	}
	const fields = occurrenceFields(key, r)
	const leaves: LeafRewrite = { var: () => undefined, field: (f) => varRef(varOf(f)) }
	return ruleDesc(
		fields.map((field) => ({ id: varOf(field), origin: { relation: r.relation, field }, loc })),
		[
			{
				source: { kind: "delta", side, relation: r.relation },
				bindings: Object.fromEntries(fields.map((f) => [f, varRef(varOf(f))] as const)),
				loc
			}
		],
		r.where.map((c) => mapLeaves(c, leaves)),
		Object.fromEntries(key.map((_, j) => [unitColumn(j), varRef(regionVar(j))] as const)),
		loc
	)
}

/**
 * The region of a unit's keys: the union, over each occurrence of a holder (`RegionRead`) and each side its polarity
 * reads, delta.added for a side of news and delta.removed for one of olds, of the leading key fields of the rows the
 * side holds that meet the occurrence's conditions on its row, a set of unit keys under `u0`…`u(k-1)`, each rule once.
 * A written row that meets no occurrence's conditions changes no fact the query reads, so its unit is read only where
 * another row puts it there: a containment of the nodes of one kind reads the units of the nodes of that kind a
 * transaction wrote, and of the rows of its target it removed.
 *
 * Three sides are read of no occurrence: a closed holder's side of the rows a write removes, which no write its
 * immutability guard stands before fills (physical/ddl/immutable.ts); the side of the rows a write removes of a negative
 * occurrence whose root requires its row at a key (`withdrawnAlone`), whose removed row's fact the rows the holder
 * gains already put in the region; and the side of the rows a write adds of an occurrence a witness proves
 * (`proofsOf`), whose relation is closed, so a row it gains opens a fact only beside a row the witness's relation
 * gained, whose own occurrence's rule reads the unit, the replacement of a row it lost being a data step's alone, which
 * its bracket checks whole (physical/ddl/recheck.ts). So a closed
 * parent's rows beside the children that pin them, a new sitting's at its start, put no unit in the region by
 * themselves, and the region reads neither delta of them. Each side the region reads is recorded with the columns its
 * occurrences bind (`sides`), what the rule's captures hold.
 *
 * The region is a step (ir/rel.ts Step), which no rewrite inlines into the rule that reads it, so its rows are the unit
 * keys alone, and as the occurrence before the rule's step it is made a set of them (analysis/physical/consumers.ts):
 * the rule's step runs once per written unit. An import would be inlined, its delta read as the occurrence itself, a set
 * by the delta's own key that holds a unit once per row written, and the rule's step would run once per row: a package's
 * publish would read the package once for each of its rows.
 */
const regionOf = (
	unit: Unit,
	regions: ReadonlyArray<RegionRead>,
	facts: RegionFacts,
	relations: ReadonlyMap<string, TheoryRelation>,
	loc: SourceLoc,
	reading: RegionReading
): Region => {
	const holders = holdersOf(unit)
	const rules: Array<InferredRule> = []
	const sides = new Map<string, { added: Set<string>; removed: Set<string> }>()
	const proofs = proofsOf(regions, facts, relations)
	const withdrawn = withdrawnAlone(regions, facts)
	/**
	 * The identity of each rule made (RuleIdentity), so a rule is made once, at the first occurrence that makes it. A walk
	 * reads an import once at each place it is read, so one occurrence stands many times in a region, and a region of o
	 * occurrences making r rules compared each occurrence with what was made before: its rule with every rule held, O(o ·
	 * r) canonical comparisons of whole rules, then its conditions with every set made at its side, relation and proof,
	 * O(o · b) for the b sets of each, with every new rule still compared with every rule held. A rule's identity is
	 * exactly what its rule is canonically, so the region makes O(o) lookups of a set of identities, each identity reading
	 * its occurrence's conditions by their canonical texts, each condition's written once (`textOf`). Over the 559 regions
	 * of edullm's QTI schema (qti-pie 1bf7dcc; 5,626 sides of 4,957 occurrences, 1,935 rules, one region of 1,319
	 * occurrences and 50 rules) the comparisons were 7,453 of conditions and 6,835 of rules, and the regions of a lawsOf
	 * went from 162 to 185 ms to 143 to 153 ms, four runs of each.
	 */
	const made = new TupleSet<RuleIdentity>()
	const texts = new Map<InferredExpr, string>()
	const textOf = (c: InferredExpr): string => texts.getOrInsertComputed(c, canonicalTextOf)
	for (const [place, r] of regions.entries()) {
		const key = defined(holders.get(r.relation), "a region read's relation, a holder of its unit")
		const fields = occurrenceFields(key, r)
		const conditions = r.where.map(textOf)
		const closed = isClosedRelation((name) => relations.get(name), r.relation)
		for (const side of sidesAt(reading.kind === "rule" ? r.polarity : reading.polarity)) {
			if (side === "removed" ? closed || withdrawn.has(place) : proofs.has(place)) {
				continue
			}
			const touched = sides.getOrInsertComputed(r.relation, () => ({
				added: new Set<string>(),
				removed: new Set<string>()
			}))
			for (const column of Object.keys(r.bindings)) {
				touched[side === "added" ? "added" : "removed"].add(column)
			}
			const identity: RuleIdentity = [side, r.relation, fields.length, ...fields, ...conditions]
			if (made.has(identity)) {
				continue
			}
			made.add(identity)
			rules.push(occurrenceRule(key, r, side, loc))
		}
	}
	const [first, ...more] = rules
	if (first === undefined) {
		return refuseAnalysis(loc, { kind: "wholeRule" })
	}
	return {
		query: queryOf([first, ...more], loc),
		sides: [...sides].flatMap(([relation, touched]) =>
			(["added", "removed"] as const).flatMap((side): ReadonlyArray<RegionSide> => {
				const columns = [...touched[side]].toSorted(compareStrings)
				return isNonEmpty(columns) ? [{ relation, side, columns }] : []
			})
		)
	}
}

/**
 * The sides of each occurrence's writes a region reads (`regionOf`): a whole rule's, the sides its own polarity reads
 * (`sidesAt`), those that can break the rule; an upkeep's, the sides `polarity` names for every occurrence, both for a
 * unit form, since a row a holder gains or loses at either polarity changes the stored rows, the rows removed alone for
 * a monotone delta form's re-derived units (analysis/theory/upkeep.ts). Either way the proofs read each occurrence at
 * its own polarity (`proofsOf`, `withdrawnAlone`): a positive occurrence of a closed holder a witness proves opens no
 * fact by a row it gained, so its unit changes no stored row either, the stored rows being the facts.
 */
type RegionReading =
	| { readonly kind: "rule" }
	| { readonly kind: "upkeep"; readonly polarity: "both" | "negative" }

/** A whole rule's region (`regionOf`): the step of its unit keys, and each side of a holder its rules read. */
interface Region {
	readonly query: InferredQuery
	readonly sides: ReadonlyArray<RegionSide>
}

/**
 * The query `found` decided restricted to the units a transaction wrote, the one restriction of every whole rule (see the header):
 * the region of `unit`'s keys, read from the occurrences of its holders `regions` (`regionOf`), matched in every
 * outermost rule of the query that binds a unit, the restricting pass over the query as `found`'s walk decided it
 * (`restricted`).
 */
const restrictToUnits = (
	found: UnitFound,
	facts: RegionFacts,
	relations: ReadonlyMap<string, TheoryRelation>,
	loc: SourceLoc,
	reading: RegionReading
): Pick<WholeRule, "judged" | "sides" | "definitionOf"> & {
	readonly region: InferredQuery
	readonly founded: InferredQuery
} => {
	const region = regionOf(found.unit, found.regions, facts, relations, loc, reading)
	const definitions = new WeakMap<InferredQuery, InferredQuery>()
	const step: RegionStep = { kind: "step", query: region.query, bind: {} }
	const judged = restricted(found.decided, "region", {
		region: step,
		definitions,
		units: { kind: "tables" }
	})
	const founded = restricted(found.decided, "region", {
		region: step,
		definitions,
		units: {
			kind: "founded",
			drivers: new Set(region.sides.flatMap((s) => (s.side === "added" ? [s.relation] : [])))
		}
	})
	const definitionOf = (query: InferredQuery): InferredQuery => {
		const walkedFrom = definitions.get(query)
		return walkedFrom === undefined ? query : definitionOf(walkedFrom)
	}
	return { judged, founded, sides: region.sides, definitionOf, region: region.query }
}

/** What a query unit-local at a width reads (`unitAt`): its unit, every occurrence of a stored relation it reads, every
 * occurrence of a holder with the conditions on its row, and how its head delivers the unit. */
interface UnitFound {
	readonly unit: Unit
	readonly reads: NonEmptyReadonlyArray<RelationRead>
	readonly regions: ReadonlyArray<RegionRead>
	readonly delivered: Delivered
	/** Each rule it walked that binds the unit, with the variables it binds it at (Walk `ruleUnits`). */
	readonly ruleUnits: ReadonlyMap<InferredRule, NonEmptyReadonlyArray<string>>
	/** Each rule body it walked (Walk `bodies`). */
	readonly bodies: ReadonlyArray<RuleRegion>
	/** The rules of its top, each at its place (Walk `roots`), the root a region's `rooted` names. */
	readonly roots: ReadonlyArray<InferredRule>
	/** Each choice past a root, by its count of alternatives (Walk `choices`). */
	readonly choices: ReadonlyArray<number>
	/** The query as the walk decided it, which the restricting pass reads (`restricted`). */
	readonly decided: Decided
}

/**
 * A stored relation's definition admitted unit-local at its stored unit, walked once (`storedUnit`, `admittedUnit`): the
 * definition, read live, its stored unit, the relations it was walked over, what its walk found (UnitFound) and the
 * relations it reads apart from those it reads by reference (`storedReads`). Every reader of the admission reads this
 * one walk (`unitKeyed`, `unitRooted`, `ruleClosures`, `holderReads`, `unitForm`, `storedUpkeep`), each occurrence's
 * places (RegionRead `beside`, `rooted`) among the walk's own.
 */
export interface Admitted {
	readonly kind: "admitted"
	readonly definition: InferredQuery
	readonly stored: StoredUnit
	readonly relations: ReadonlyMap<string, TheoryRelation>
	readonly found: UnitFound
	readonly read: NonEmptyReadonlyArray<HolderRelation>
}

/**
 * The unit of a query at width `k` over the stored relations it reads, `stored`, where it is unit-local there, its
 * calls read as `calls` admits them: its key's types and holders, every occurrence of a stored relation it reads and
 * how its head delivers the unit; the first condition it lacks where it is not.
 */
const unitAt = (
	query: InferredQuery,
	stored: NonEmptyReadonlyArray<HolderRelation>,
	k: number,
	calls: CallAdmission,
	relations: ReadonlyMap<string, TheoryRelation>
): UnitFound | NotLocal => {
	const [first] = stored
	const key = first.primary.fields.slice(0, k).map((f) => f.type)
	if (!isNonEmpty(key) || key.length !== k) {
		return lacking({
			condition: "unitKey",
			relation: first.name,
			fields: k,
			key: { kind: "fewer" }
		})
	}
	const holders: Array<Unit["holders"][number]> = []
	for (const r of stored) {
		const fields = r.primary.fields.slice(0, k)
		const names = fields.map((f) => f.name)
		if (
			!isNonEmpty(names) ||
			names.length !== k ||
			!fields.every((f, j) => {
				const t = key[j]
				return t !== undefined && sameScalarType(f.type, t)
			})
		) {
			return lacking({
				condition: "unitKey",
				relation: r.name,
				fields: k,
				key: { kind: "unlike", first: first.name }
			})
		}
		holders.push({ relation: r.name, fields: names })
	}
	const [h0, ...hs] = holders
	if (h0 === undefined) {
		defect("a unit's holders, one per stored relation read")
	}
	return unitWalk(query, Object.freeze({ key, holders: [h0, ...hs] }), calls, relations)
}

/**
 * The walk of a query at `unit`, its holders' fields holding its key, where it is unit-local there, its calls read as
 * `calls` admits them: every occurrence of a stored relation it reads and how its head delivers the unit; the first
 * condition it lacks where it is not. Whichever fields of a holder hold the key, the walk reads them alike: its
 * primary key's first (`unitAt`), or the fields a count's rule groups its rows at (`countedAdmission`).
 */
const unitWalk = (
	query: InferredQuery,
	unit: Unit,
	calls: CallAdmission,
	relations: ReadonlyMap<string, TheoryRelation>
): UnitFound | NotLocal => {
	const reads: Array<RelationRead> = []
	const regions: Array<RegionRead> = []
	const ruleUnits = new Map<InferredRule, NonEmptyReadonlyArray<string>>()
	const bodies: Array<RuleRegion> = []
	const roots: Array<InferredRule> = []
	const choices: Array<number> = []
	const read = walked(query, top, {
		holders: holdersOf(unit),
		relations,
		reads,
		regions,
		self: undefined,
		calls,
		ruleUnits,
		bodies,
		roots,
		choices
	})
	if (read instanceof NotLocal) {
		return read
	}
	const [r0, ...rs] = reads
	return r0 === undefined
		? lacking({ condition: "noUnit", reads: "stored" })
		: {
				unit,
				reads: [r0, ...rs],
				regions,
				delivered: read.delivered,
				ruleUnits,
				bodies,
				roots,
				choices,
				decided: read.decided
			}
}

/**
 * The whole rule of `law`, whose violation query is `violation`, where it is unit-local (see the header), decided once
 * when the schema compiles: every stored relation it reads immutable, so every row it reads holds the values it was
 * inserted with until it is deleted, which its immutability guard holds against every UPDATE
 * (physical/ddl/immutable.ts), or, where it reads a mutable one, every relation it reads sitting in one declared unit
 * whose key leads its own, the admission a stored relation's definition passes (`membershipOf`): every write of their
 * rows, a mutable relation's updates and deletes among them, borrows that unit exclusively, so the rows the judge reads
 * at a unit its transaction wrote are that transaction's alone until it commits, and an update of a column the rule
 * reads is captured as any write of its side is (query.ts wholeTouches), the unit written; at the widest unit key its
 * joins allow, its violation restricted to the units a transaction wrote (`restrictToUnits`); none where it is not
 * unit-local, which its probes judge.
 */
export const wholeRule = (
	law: RuleLaw<LawSide>,
	violation: InferredQuery,
	relations: ReadonlyMap<string, TheoryRelation>,
	facts: RegionFacts,
	loc: SourceLoc
): WholeRule | undefined => {
	const stored = storedReads(violation, relations, new Set())
	const [first, ...rest] = stored
	if (first === undefined) {
		return undefined
	}
	const all: NonEmptyReadonlyArray<HolderRelation> = [first, ...rest]
	for (let k = widestOf(all); k >= 1; k--) {
		const found = unitAt(violation, all, k, "rule", relations)
		if (found instanceof NotLocal) {
			continue
		}
		const membership = membershipOf(found.unit, (relation) => facts.members.get(relation))
		if (all.some((r) => r.mutable) && membership.kind === "outside") {
			return undefined
		}
		const { judged, sides, definitionOf } = restrictToUnits(found, facts, relations, loc, {
			kind: "rule"
		})
		return Object.freeze({
			kind: "whole",
			law,
			reads: found.reads,
			unit: found.unit,
			declared:
				membership.kind === "member"
					? ({ kind: "unit", unit: membership.member.unit } as const)
					: ({ kind: "none" } as const),
			judged,
			sides,
			definitionOf,
			everyRow: violation
		})
	}
	return undefined
}

/** The widest unit a query over `stored` may have: the shortest primary key among them. */
const widestOf = (stored: NonEmptyReadonlyArray<HolderRelation>): number =>
	stored.reduce(
		(k, r) => Math.min(k, r.primary.fields.length),
		headNonEmpty(stored).primary.fields.length
	)

/** A stored relation's membership in a declared unit (schema/own.ts UnitMember): the unit, and its fields holding the
 * unit's key, its primary key's first. */
export interface DeclaredMember {
	readonly unit: string
	readonly fields: NonEmptyReadonlyArray<FieldName>
}

/**
 * Whether every holder of `unit` sits in one declared unit whose key leads the unit's (`memberOf`, the schema's
 * Owned.unitOf and each stored relation's admission, ir/unit.ts StoredUnit `declared`): `member`, that unit, its key m
 * fields wide, so the rows a query unit-local at `unit` reads at one of its units are rows of that declared unit at one
 * key, every write of which borrows it exclusively there; or `outside`, why not: a holder sits in no declared unit, two
 * sit in two, or the declared unit is wider than `unit`, so a query reads several declared units at one of its own,
 * each written under a borrow of its own. What a whole rule's discharge (`wholeRule`, WholeRule `declared`) and a
 * stored relation's admission (`storedUnit`, which slices its head's fields at the m places) read alike.
 */
type Membership =
	| { readonly kind: "member"; readonly member: DeclaredMember }
	| { readonly kind: "outside"; readonly lacks: UnitLocality }

const membershipOf = (
	unit: Unit,
	memberOf: (relation: string) => DeclaredMember | undefined
): Membership => {
	const [h0, ...hs] = unit.holders
	const outside = (
		borrow: Extract<UnitLocality, { readonly condition: "borrow" }>["borrow"]
	): Membership => ({
		kind: "outside",
		lacks: { condition: "borrow", borrow }
	})
	const first = memberOf(h0.relation)
	if (first === undefined) {
		return outside({ kind: "unitless", relation: h0.relation })
	}
	for (const h of hs) {
		const member = memberOf(h.relation)
		if (member === undefined) {
			return outside({ kind: "unitless", relation: h.relation })
		}
		if (member.unit !== first.unit) {
			return outside({
				kind: "apart",
				relation: h.relation,
				unit: member.unit,
				holder: h0.relation,
				holderUnit: first.unit
			})
		}
	}
	return first.fields.length > unit.key.length
		? outside({ kind: "wider", unit: first.unit, fields: first.fields, own: h0.fields })
		: { kind: "member", member: first }
}

/**
 * A definition unit-local at a unit its head hides and determines (`storedUnit`): every rule of its outermost stages
 * (`ownRules`) binds the unit, its head delivering the unit's variables at the same places of the unit's key and hiding
 * the others, each hidden one determined by the head through one key of one relation, the same in every rule
 * (`determinations`), so no two facts at one head lie in two units; and no head names `fields`, the unit's first
 * holder's fields at the places hidden. The definition with its head extended by them (`withUnitHeads`), each rule's
 * bound to the variables of `vars` it binds there, in their order, delivers the whole unit, and its admission stores
 * that extension, every reader reading the head's columns of it (analysis/derived/storage.ts derivedHolding); `lacks`
 * is why it is live otherwise.
 */
export interface HiddenUnit {
	readonly kind: "hidden"
	readonly lacks: UnitLocality
	readonly fields: NonEmptyReadonlyArray<FieldName>
	readonly vars: ReadonlyArray<NonEmptyReadonlyArray<string>>
}

/**
 * The rules of a query's outermost stages, in order, those whose heads are its own: a rules stage's arms, a union's
 * input's and then its arms, a name's input's; none where a stage of another kind stands there, whose rows no rule's
 * head states.
 */
const ownRules = <L, R extends Refs>(
	stage: QueryStageDesc<L, R>
): ReadonlyArray<RuleDesc<L, R>> | undefined => {
	switch (stage.kind) {
		case "rules":
			return stage.arms
		case "union": {
			const input = ownRules(stage.input)
			return input === undefined ? undefined : [...input, ...stage.arms]
		}
		case "named":
			return ownRules(stage.input)
		case "recursive":
		case "attach":
		case "order":
		case "take":
		case "approx":
			return undefined
	}
}

/**
 * `query` with the head of each rule of its outermost stages (`ownRules`), the i-th in their order, given `fields`,
 * each bound to the variable of the i-th of `vars` at its place: the query a stored relation whose head hides its unit
 * keeps in its table (`HiddenUnit`). A Description and its live reading (query.ts liveReading) have the same outermost
 * rules in the same order, so `vars`, read of the one, extend the other.
 */
export const withUnitHeads = <L, R extends Refs>(
	query: QueryDesc<L, R>,
	fields: NonEmptyReadonlyArray<string>,
	vars: ReadonlyArray<NonEmptyReadonlyArray<string>>
): QueryDesc<L, R> => {
	let next = 0
	const extended = (rule: RuleDesc<L, R>): RuleDesc<L, R> => {
		const bound = defined(vars[next], "the unit's variables of each outermost rule")
		next += 1
		return {
			...rule,
			head: {
				...rule.head,
				...Object.fromEntries(
					fields.map((field, j) => [
						field,
						{ kind: "var", var: defined(bound[j], "a variable for each unit field") }
					])
				)
			}
		}
	}
	const stage = (st: QueryStageDesc<L, R>): QueryStageDesc<L, R> => {
		switch (st.kind) {
			case "rules":
				return { ...st, arms: mapNonEmpty(st.arms, extended) }
			case "union": {
				const input = stage(st.input)
				return { ...st, input, arms: mapNonEmpty(st.arms, extended) }
			}
			case "named":
				return { ...st, input: stage(st.input) }
			case "recursive":
			case "attach":
			case "order":
			case "take":
			case "approx":
				defect("a query whose outermost rules state its heads")
		}
	}
	const out = { ...query, stage: stage(query.stage) }
	if (next !== vars.length) {
		defect("one unit's variables for each outermost rule")
	}
	return out
}

/**
 * The ways `rule`'s head determines the variable `v`, which it hides: each relation it matches that binds `v` at a field
 * and every field of one of its keys, its primary key or another, to a variable its head delivers, so at one head the
 * relation holds one row and `v` one value; each the relation, that field, the key and the head fields delivering its
 * fields, as one text, so two rules that determine `v` alike determine it at one head to one value. A match that binds
 * `v` at several fields, or a head that delivers a key field's variable at several, determines it at each of them.
 */
const determinations = (
	rule: InferredRule,
	v: string,
	relations: ReadonlyMap<string, TheoryRelation>
): ReadonlySet<string> => {
	const out = new Set<string>()
	for (const m of rule.matches) {
		const r = m.source.kind === "relation" ? relations.get(m.source.name) : undefined
		if (r === undefined) {
			continue
		}
		const ats = Object.entries(m.bindings).flatMap(([field, e]) =>
			e.kind === "var" && e.var === v ? [field] : []
		)
		for (const key of relationKeyNames(r)) {
			const heads = everyChoice(
				key.map((f) => {
					const e = m.bindings[f]
					return e?.kind === "var" ? headFieldsOf(rule, [e.var]) : []
				})
			)
			for (const at of ats) {
				for (const head of heads) {
					out.add(canonicalTextOf([r.name, at, key, head]))
				}
			}
		}
	}
	return out
}

/**
 * The unit `found` hides from `definition`'s head, where every rule of its outermost stages binds it and no head names
 * the fields that carry it (`HiddenUnit`); none otherwise.
 */
const hiddenAt = (
	definition: InferredQuery,
	found: UnitFound,
	relations: ReadonlyMap<string, TheoryRelation>
): HiddenUnit | undefined => {
	const rules = ownRules(definition.stage)
	const [first] = rules ?? []
	if (rules === undefined || first === undefined) {
		return undefined
	}
	const holder = headNonEmpty(found.unit.holders).fields
	/** The places of the unit's key a rule's head hides, each a variable no head field holds. */
	const hiddenOf = (
		rule: InferredRule,
		bound: NonEmptyReadonlyArray<string>
	): ReadonlyArray<number> =>
		bound.flatMap((v, j) =>
			Object.values(rule.head).some((h) => h.kind === "var" && h.var === v) ? [] : [j]
		)
	const firstBound = found.ruleUnits.get(first)
	if (firstBound === undefined) {
		return undefined
	}
	const places = hiddenOf(first, firstBound)
	const fields = places.map((j) =>
		defined(holder[j], "a holder's field at each place of the unit's key")
	)
	if (!isNonEmpty(fields)) {
		return undefined
	}
	const vars: Array<NonEmptyReadonlyArray<string>> = []
	/** The ways every rule so far determines each hidden place's variable alike (`determinations`). */
	const alike = places.map((): ReadonlySet<string> | undefined => undefined)
	for (const rule of rules) {
		const bound = found.ruleUnits.get(rule)
		if (
			bound === undefined ||
			!sameOrder(hiddenOf(rule, bound), places) ||
			fields.some((f) => Object.hasOwn(rule.head, f))
		) {
			return undefined
		}
		const hidden = mapNonEmpty(fields, (_, i) =>
			defined(bound[defined(places[i], "a hidden place")], "its variable")
		)
		for (const [i, v] of hidden.entries()) {
			const ways = determinations(rule, v, relations)
			const before = alike[i]
			const kept = new Set(before === undefined ? ways : [...before].filter((w) => ways.has(w)))
			if (kept.size === 0) {
				return undefined
			}
			alike[i] = kept
		}
		vars.push(hidden)
	}
	const hidden: HiddenUnit = {
		kind: "hidden",
		lacks: { condition: "hidden", hidden: "head" },
		fields,
		vars
	}
	return Object.freeze(hidden)
}

/**
 * What a stored relation's admission reads of the schema's units (`storedUnit`): the declared unit each relation's rows
 * sit under, an ordinary relation's by the schema's unit statements and a stored derived relation's by its admission
 * (ir/unit.ts StoredUnit `declared`); whether a declared unit is sealed (analysis/theory/frozen.ts foundedAt); the
 * containments the schema states and composes (ContainmentFacts, the schema's one value), which hold in every committed
 * state; and the keys of sealed units each admitted stored derived relation's definition reaches at its head
 * (`reachedHeadsOf`, each relation's read once for the schema), its table holding its definition's rows at every
 * COMMIT, so a key its definition reaches at its head is reached at its reader's binding of its fields, as an import's
 * is.
 */
export interface UnitFacts {
	readonly memberOf: (relation: string) => DeclaredMember | undefined
	readonly sealed: (unit: string) => boolean
	readonly containments: ContainmentFacts
	readonly reachedAt: (relation: string) => ReachedKeys | undefined
	/** The live derived relation whose definition, read live, is `query`, where it is one (analysis/theory/query.ts
	 * LiveReading `relationOf`). */
	readonly readAs: (query: InferredQuery) => string | undefined
}

/** Keys of sealed units a query reaches at its head (`reachedHeadsOf`), each the unit's name and then the head fields
 * holding its key fields, in order. */
export type ReachedKeys = TupleSet<ReadonlyArray<string>>

/**
 * The unit of a stored derived relation's definition, read live (ir/unit.ts StoredUnit), decided once when the schema
 * compiles, by the one walk a whole rule's discharge reads: unit-local, every relation it reads sitting in one declared
 * unit whose key leads its own (`membershipOf`), so
 * every write of its rows, a mutable relation's updates and deletes among them, is a write of that unit, which the
 * judge borrows exclusively at the written keys before its upkeep at COMMIT reads them (physical/ddl/rules.ts
 * judgeBorrow), every declared function it calls anywhere, its head's among them,
 * immutable throughout (`unfit` names why one is not, none where it is), at the widest unit whose key its head delivers,
 * so its rows at one unit are replaced by that unit's key; or the condition it lacks (core/causes.ts UnitLocality): its
 * unit and its calls first, then, of the narrowest unit, one field wide, the first the walk meets in the definition's
 * order, then its head, its declared unit, and last the keys it reads its references at.
 * A unit the head hides but determines, every outermost rule binding it, is the unit at its width as one it delivers
 * is, hidden (`HiddenUnit`), which its admission stores with the unit's fields beside the head. An immutable function's
 * value at one argument tuple is the same at every state, and a call's Description carries the digest of the whole
 * function, body included (ir/expr.ts CalledFunction), so its rows change only with its unit's rows, and with a
 * migration that changes the function.
 *
 * A definition that reads relations of a sealed unit beside relations of another unit reads the sealed ones by
 * reference (`sealedReferences`, ir/unit.ts StoredUnit `references`): the walk reads each as it reads a closed
 * relation, a source no unit holds, and its unit is its other relations' alone, so a learner's credit over a
 * package's content stands in the learner's unit. That is exact where every read of a reference stands at a key some
 * row of the unit it is read beside reaches by a stated containment into the sealed unit (`unreachedReference`): such a
 * row stands only where the key was founded, and the one transaction that founds a key writes every row of the sealed
 * unit there, which no later write changes, so the rows a reference holds at the keys a unit's rows name are the same
 * at every state those rows stand in, and a write changes the stored rows only at the units it writes. A key no such row
 * reaches, a package read beside no learner's row naming it, could gain rows at a later founding that no write of the
 * unit sees, so a definition that reads one is live (`reference`).
 */
export const storedUnit = (
	definition: InferredQuery,
	relations: ReadonlyMap<string, TheoryRelation>,
	unfit: (fn: string) => CallUnfit | undefined,
	units: UnitFacts,
	frozen: FrozenUnit | undefined
): Admitted | FrozenUnit | HiddenUnit | UnitLocality => {
	for (const fn of [...callsOf(definition)].toSorted(compareStrings)) {
		const why = unfit(fn)
		if (why !== undefined) {
			return { condition: "call", fn, call: { kind: "unfit", unfit: why } }
		}
	}
	if (frozen !== undefined) {
		return frozen
	}
	const read = storedReads(definition, relations, new Set())
	const references = sealedReferences(read, units)
	const [first, ...rest] = read.filter((r) => !references.has(r.name))
	if (first === undefined) {
		return { condition: "noUnit", reads: "changed" }
	}
	const all: NonEmptyReadonlyArray<HolderRelation> = [first, ...rest]
	for (let k = widestOf(all); k >= 1; k--) {
		const found = unitAt(definition, all, k, "stored", relations)
		if (found instanceof NotLocal) {
			if (k === 1) {
				return found.lacks
			}
			continue
		}
		const delivered = found.delivered
		if (
			delivered.kind === "at" &&
			new Set(delivered.places.flat()).size < delivered.places.flat().length
		) {
			continue
		}
		if (delivered.kind === "at" && isNonEmpty(delivered.places)) {
			const membership = membershipOf(found.unit, units.memberOf)
			if (membership.kind === "outside") {
				return membership.lacks
			}
			const { member } = membership
			const holder = headNonEmpty(found.unit.holders).fields
			const fields = mapNonEmpty(delivered.places, (place, j) =>
				statedFieldName(headNonEmpty(placeOrdered(place, holder[j])))
			)
			const declared: DeclaredHolding = Object.freeze({
				kind: "members",
				unit: member.unit,
				fields: mapNonEmpty(member.fields, (_, j) =>
					defined(fields[j], "a head field at each place of the declared unit's key")
				)
			})
			const unreached = unreachedReference(definition, references, units, relations)
			if (unreached !== undefined) {
				return unreached
			}
			const stored: StoredUnit = Object.freeze({
				kind: "unit",
				unit: found.unit,
				fields,
				declared,
				references: [...references].toSorted(compareStrings)
			})
			return Object.freeze({ kind: "admitted", definition, stored, relations, found, read: all })
		}
		const hidden = delivered.kind === "hidden" ? hiddenAt(definition, found, relations) : undefined
		if (hidden !== undefined) {
			return hidden
		}
		if (k === 1) {
			return { condition: "hidden", hidden: "head" }
		}
	}
	defect("a stored relation's definition decided at some width from its widest to one")
}

/**
 * A count of one relation's rows `counted` whose groups hold the key of the declared unit `declared` at fields of those
 * rows other than the ones that place them in their own unit (analysis/derived/storage.ts groupCount), admitted at
 * `unit`, whose one holder is `counted` at those fields: walked there as any definition is (`unitWalk`), so its aggregate
 * groups by the unit and its head delivers the unit's key, the stored relation's `fields`; none where it does not. Its
 * declared unit is `counted` (ir/unit.ts DeclaredHolding): no write of `counted`'s rows holds it, so the count's own
 * lock does (physical/ddl/rules.ts).
 */
export const countedAdmission = (
	definition: InferredQuery,
	unit: Unit,
	declared: { readonly unit: string; readonly counted: string },
	relations: ReadonlyMap<string, TheoryRelation>
): Admitted | undefined => {
	const [first, ...rest] = storedReads(definition, relations, new Set())
	if (first === undefined || rest.length > 0 || first.name !== declared.counted) {
		return undefined
	}
	const found = unitWalk(definition, unit, "stored", relations)
	if (found instanceof NotLocal) {
		return undefined
	}
	const { delivered } = found
	if (
		delivered.kind !== "at" ||
		!isNonEmpty(delivered.places) ||
		new Set(delivered.places.flat()).size < delivered.places.flat().length
	) {
		return undefined
	}
	const holder = headNonEmpty(unit.holders).fields
	const fields = mapNonEmpty(delivered.places, (place, j) =>
		statedFieldName(headNonEmpty(placeOrdered(place, holder[j])))
	)
	const stored: StoredUnit = Object.freeze({
		kind: "unit",
		unit,
		fields,
		declared: Object.freeze({ kind: "counted", unit: declared.unit, fields, counted: declared.counted }),
		references: []
	})
	return Object.freeze({ kind: "admitted", definition, stored, relations, found, read: [first] })
}

/**
 * The fields of `place` in the order a stored relation's admission reads them (`storedUnit`), the first its table's
 * unit field there: the field the unit's holders name at that position, `named`, first where the head delivers it there,
 * then the rest in name order, so a head that names its unit's variable at several fields keeps the holders' own name,
 * whatever order it states its fields in.
 */
const placeOrdered = (place: Place, named: string | undefined): Place => {
	const [first, ...rest] = place.toSorted(
		combineAll([mapInput(compareBooleans, (f: string) => f !== named), compareStrings])
	)
	return [defined(first, "a place's first field"), ...rest]
}

/**
 * The relations among `read` a definition reads by reference (`storedUnit`): each that sits under a sealed unit, where
 * some relation of `read` sits under no sealed one, whose unit is then the definition's own; none where every one sits
 * under a sealed unit, a definition of the sealed unit itself, which its founding write keeps (analysis/theory/frozen.ts
 * foundedAt).
 */
const sealedReferences = (
	read: ReadonlyArray<HolderRelation>,
	units: UnitFacts
): ReadonlySet<string> => {
	const sealed = read.filter((r) => {
		const member = units.memberOf(r.name)
		return member !== undefined && units.sealed(member.unit)
	})
	return sealed.length > 0 && sealed.length < read.length
		? new Set(sealed.map((r) => r.name))
		: new Set()
}

/** Each relational filter of `e`, a negation's or an existence's, at any depth, outermost first. */
const filtersOf = (
	e: InferredExpr
): ReadonlyArray<Extract<InferredExpr, { readonly kind: "absent" | "exists" }>> =>
	e.kind === "absent" || e.kind === "exists"
		? [e]
		: exprChildren(e).flatMap((c) => filtersOf(c.term))

/** Whether every item of `xs` is defined, which narrows it. */
const allDefined = <T>(xs: ReadonlyArray<T | undefined>): xs is ReadonlyArray<T> =>
	xs.every((x) => x !== undefined)

/** A read of a sealed unit's relation at a key no row of its own unit reaches (UnitLocality `reference`). */
type SealedReference = Extract<UnitLocality, { readonly condition: "reference" }>

/**
 * The first read of a relation of `references` in `definition` at a key no row of the definition's own unit reaches
 * (`storedUnit`), named, none where every one stands at a reached key. A key of a sealed unit P is reached in a rule at
 * the variables v… holding P's key fields in order where:
 *
 * - the rule matches a relation H under no sealed unit, binding fields f… of it to v…, and a containment the schema
 *   states or composes (UnitFacts `containments`) holds H(f…) within a relation M under P at M's fields holding P's key,
 *   over every row of H the match's conditions admit (`implies`): each row of H names a key some row of M stands at, so
 *   one P's founding wrote;
 * - or the rule matches an imported query, or a stored derived relation (UnitFacts `reachedAt`), named or an
 *   import read by its name, whose every outermost rule, of the query or of its definition, reaches the key at the head
 *   fields the match binds to v… (`reachedHeads`): its rows are those rules' facts;
 * - or the rule delivers v… at head fields its reader binds to a key reached in the reader's rule, the import's read of
 *   them standing at the reader's binding of those fields, as a reference-only query of a package's content is read at
 *   the package a learner's row names. A recursion's rules take no key from their reader, since a step derives facts at
 *   one key from facts at another.
 *
 * A negation, an existence and an import are read at the binding their rule gives them, so each of their reads is
 * reached in turn by what reaches its rule.
 */
const unreachedReference = (
	definition: InferredQuery,
	references: ReadonlySet<string>,
	units: UnitFacts,
	relations: ReadonlyMap<string, TheoryRelation>
): SealedReference | undefined => {
	if (references.size === 0) {
		return undefined
	}
	const { reachedIn } = headReach(units, relations)
	/** The first read of a reference in `rules` at a key unreached, its reader giving the keys `given` names reached at
	 * their head fields. */
	const unreachedInRules = (
		rules: ReadonlyArray<InferredRule>,
		given: (unit: string, fields: ReadonlyArray<string>) => boolean
	): SealedReference | undefined => {
		for (const rule of rules) {
			const own = reachedIn(rule)
			const reached = (unit: string, vars: ReadonlyArray<string>): boolean => {
				if (own.has([unit, ...vars])) {
					return true
				}
				return everyChoice(vars.map((v) => headFieldsOf(rule, [v]))).some((fields) =>
					given(unit, fields)
				)
			}
			const readAt = (
				source: InferredSource,
				bindings: Readonly<Record<string, InferredExpr>>
			): SealedReference | undefined => {
				if (source.kind === "relation" && references.has(source.name)) {
					const member = defined(sealedMemberOf(units, source.name), "a reference's sealed unit")
					const vars = member.fields.map((f) => varAt(bindings, f))
					return allDefined(vars) && reached(member.unit, vars)
						? undefined
						: {
								condition: "reference",
								relation: source.name,
								unit: member.unit,
								fields: member.fields
							}
				}
				return source.kind === "query"
					? unreachedIn(source.query, (unit, fields) => {
							const vars = fields.map((f) => varAt(bindings, f))
							return allDefined(vars) && reached(unit, vars)
						})
					: undefined
			}
			for (const m of rule.matches) {
				const why = readAt(m.source, m.bindings)
				if (why !== undefined) {
					return why
				}
			}
			for (const filter of rule.where.flatMap(filtersOf)) {
				const why = readAt(filter.source, filter.bindings)
				if (why !== undefined) {
					return why
				}
			}
		}
		return undefined
	}
	/** The first read of a reference in `query` at a key unreached, its reader giving `given` (`unreachedInRules`). */
	const unreachedIn = (
		query: InferredQuery,
		given: (unit: string, fields: ReadonlyArray<string>) => boolean
	): SealedReference | undefined => {
		const inStage = (stage: InferredStage): SealedReference | undefined => {
			switch (stage.kind) {
				case "rules":
					return unreachedInRules(stage.arms, given)
				case "union":
					return inStage(stage.input) ?? unreachedInRules(stage.arms, given)
				case "named":
				case "attach":
				case "order":
				case "take":
				case "approx":
					return inStage(stage.input)
				case "recursive":
					return unreachedInRules([...stage.recursive.base, ...stage.recursive.rec], () => false)
			}
		}
		return inStage(query.stage)
	}
	return unreachedIn(definition, () => false)
}

/**
 * The relation a match's source reads by its name (`headReach`): a relation's own name, or the live derived relation
 * whose definition a query is, read in its place (UnitFacts `readAs`), so a containment stated on a derived relation
 * reaches through a match of it whether its rows are a table's or its definition's; none for any other source.
 */
const namedRelation = (source: InferredSource, units: UnitFacts): string | undefined => {
	switch (source.kind) {
		case "relation":
			return source.name
		case "query":
			return units.readAs(source.query)
		case "self":
		case "arm":
		case "split":
		case "series":
		case "call":
		case "callField":
		case "step":
		case "param":
		case "interior":
		case "delta":
		case "context":
		case "row":
			return undefined
	}
}

/** The sealed unit `relation` sits under, with the fields that hold its key, where it sits under a sealed one. */
const sealedMemberOf = (units: UnitFacts, relation: string): DeclaredMember | undefined => {
	const member = units.memberOf(relation)
	return member !== undefined && units.sealed(member.unit) ? member : undefined
}

/**
 * How the rules of a definition reach keys of sealed units (`unreachedReference`), over the schema's containments and
 * each stored relation's reached heads (UnitFacts): `reachedIn`, the keys a rule reaches itself, each its unit's name and
 * then the variables holding its key fields in order; `reachedHeads`, the keys every outermost rule of a query reaches
 * at its head (ReachedKeys), each query's read once for the reach.
 */
const headReach = (
	units: UnitFacts,
	relations: ReadonlyMap<string, TheoryRelation>
): {
	readonly reachedIn: (rule: InferredRule) => ReachedKeys
	readonly reachedHeads: (query: InferredQuery) => ReachedKeys
} => {
	const heads = new WeakMap<InferredQuery, ReachedKeys>()
	const reachedIn = (rule: InferredRule): ReachedKeys => {
		const out: ReachedKeys = new TupleSet<ReadonlyArray<string>>()
		/** The keys `at` reaches at its head fields, read at `m`, at the variables `m` binds them to. */
		const throughHeads = (at: ReachedKeys, m: InferredMatch): void => {
			for (const [unit, ...fields] of at) {
				const vars = fields.map((f) => varAt(m.bindings, f))
				if (unit !== undefined && allDefined(vars)) {
					out.add([unit, ...vars])
				}
			}
		}
		for (const m of rule.matches) {
			const s = m.source
			const named = namedRelation(s, units)
			if (named !== undefined && sealedMemberOf(units, named) === undefined) {
				const stored = units.reachedAt(named)
				if (stored !== undefined) {
					throughHeads(stored, m)
				}
				const conditions = rowConditions(m.bindings, knownConditions(rule, relations))
				for (const c of units.containments.outOf.get(named) ?? []) {
					const target = sealedMemberOf(units, c.to)
					const vars = target?.fields.map((k) => {
						const pair = c.pairs.find((p) => p.to === k)
						return pair === undefined ? undefined : varAt(m.bindings, pair.from)
					})
					if (
						target !== undefined &&
						vars !== undefined &&
						allDefined(vars) &&
						c.selection.every((conjunct) => implies(conditions, conjunct))
					) {
						out.add([target.unit, ...vars])
					}
				}
			}
			if (s.kind === "query") {
				throughHeads(reachedHeads(s.query), m)
			}
		}
		return out
	}
	const reachedHeads = (query: InferredQuery): ReachedKeys => {
		const known = heads.get(query)
		if (known !== undefined) {
			return known
		}
		const atHead = (ownRules(query.stage) ?? []).map((rule) => {
			const out = new TupleSet<ReadonlyArray<string>>()
			for (const [unit, ...vars] of reachedIn(rule)) {
				for (const fields of everyChoice(vars.map((v) => headFieldsOf(rule, [v])))) {
					if (unit !== undefined) {
						out.add([unit, ...fields])
					}
				}
			}
			return out
		})
		const [first, ...rest] = atHead
		const out = new TupleSet<ReadonlyArray<string>>()
		for (const key of first ?? []) {
			if (rest.every((r) => r.has(key))) {
				out.add(key)
			}
		}
		heads.set(query, out)
		return out
	}
	return { reachedIn, reachedHeads }
}

/**
 * The keys of sealed units every outermost rule of a stored relation's definition, read live, reaches at its head
 * (ReachedKeys, `headReach`): what its readers reach at their binding of its fields (UnitFacts `reachedAt`), read once
 * for the schema where each stored relation's admission read the definitions it matched again.
 */
export const reachedHeadsOf = (
	definition: InferredQuery,
	units: UnitFacts,
	relations: ReadonlyMap<string, TheoryRelation>
): ReachedKeys => headReach(units, relations).reachedHeads(definition)

/**
 * The occurrences of the holders `definition` reads at `unit`, at either polarity and in every query it imports, each
 * with the variables its unit fields bind, and whether an occurrence's match binds one of its keys, its primary key or
 * another, each field at a variable of a set or a constant (RegionRead `fixed`): what unitKeyed and unitRooted read.
 */
const unitOccurrences = (
	admitted: Admitted
): {
	readonly occurrences: ReadonlyArray<{
		readonly read: RegionRead
		readonly unitVars: ReadonlySet<string>
	}>
	readonly keyedBy: (read: RegionRead, vars: ReadonlySet<string>) => boolean
	readonly bodies: ReadonlyArray<RuleRegion>
} => {
	const { found, relations } = admitted
	const holders = holdersOf(found.unit)
	return {
		bodies: found.bodies,
		occurrences: found.regions.map((read) => ({
			read,
			unitVars: new Set(
				(holders.get(read.relation) ?? []).flatMap((f) => {
					const bound = read.bound[f]
					return bound === undefined ? [] : [bound]
				})
			)
		})),
		/** A filter is a probe of whether a row stands at the columns its rule binds, one row at most, keyed or not; a
		 * match, at any polarity, a negated query's among them, joins its rows, one at most only at a key. */
		keyedBy: (read, vars) => {
			const r = relations.get(read.relation)
			return (
				read.role === "filter" ||
				(r !== undefined &&
					holders.has(read.relation) &&
					relationKeyNames(r).some((key) =>
						key.every((f) => {
							const bound = read.bound[f]
							return read.fixed.includes(f) || (bound !== undefined && vars.has(bound))
						})
					))
			)
		}
	}
}

/**
 * Whether every occurrence of a holder `definition` reads at `unit`, in every query it imports, reads it at one of its
 * keys, its primary key or another, each field of which the occurrence binds to a variable of the unit or holds at a
 * constant, or tests it as a filter (RegionRead `role`), a probe of one row at most: at one key of the unit its upkeep reads at most one row of each
 * (analysis/derived/storage.ts deltaBounded). A key field bound to the unit's variable through an equality, a root's own scope at Scope(root, root),
 * is bound as a unit field is.
 */
export const unitKeyed = (admitted: Admitted): boolean => {
	const { occurrences, keyedBy } = unitOccurrences(admitted)
	return occurrences.every((o) => keyedBy(o.read, o.unitVars))
}

/**
 * Whether `definition` at `unit` is rooted: in each rule (`ruleGroups`), some occurrence of a holder it reads, its root,
 * read at the unit, binds with the unit's variables a key of every other occurrence of the rule, one after another, each occurrence a key binds adding the
 * variables it binds, so its upkeep at a key a write touched reads the root's rows there and one row of every other
 * occurrence for each (analysis/derived/storage.ts deltaBounded): linear in the root's rows at the key, each read a
 * descent of a key's index. unitKeyed is the case where the unit's variables alone bind every key. A definition that
 * reads a holder at a prefix of the unit beside another's rows, ledger's presentedRanges (the least moment of a sitting
 * after each presentation, each presentation's moments read at the sitting and a range), reads one holder's rows for
 * each row of the other at every write: no root, so a stored unit wider than the declared unit bounds nothing.
 */
export const unitRooted = (admitted: Admitted): boolean => {
	const { occurrences, keyedBy, bodies } = unitOccurrences(admitted)
	return bodies.every((body) => {
		const members = body.members.map((i) =>
			defined(occurrences[i], "an occurrence of a rule's body")
		)
		return (
			members.length === 0 ||
			members.some(
				(root) =>
					ruleClosure(
						body,
						members,
						new Set([...body.unit, ...Object.values(root.read.bound)]),
						admitted.relations,
						keyedBy
					).unreached.length === 0
			)
		)
	})
}

/**
 * Each rule body of `definition` at `unit` with its occurrences, and its closure from a start of the caller's (lane
 * DELTAUP's dispatch: an occurrence's bound variables with the unit's and the constants, or the head's): the one
 * reading of a rule's determinations unitRooted reads too.
 */
export const ruleClosures = (
	admitted: Admitted
): ReadonlyArray<{
	readonly rule: InferredRule
	/** The variables its own sources bind its unit to (RuleRegion `unit`). */
	readonly unit: ReadonlyArray<string>
	readonly occurrences: ReadonlyArray<{
		readonly read: RegionRead
		readonly unitVars: ReadonlySet<string>
	}>
	readonly close: (start: ReadonlySet<string>) => RuleClosure
}> => {
	const { occurrences, keyedBy, bodies } = unitOccurrences(admitted)
	return bodies.map((body) => {
		const members = body.members.map((i) =>
			defined(occurrences[i], "an occurrence of a rule's body")
		)
		return {
			rule: body.rule,
			unit: body.unit,
			occurrences: members,
			close: (start) => ruleClosure(body, members, start, admitted.relations, keyedBy)
		}
	})
}

/**
 * How a step of a rule's closure binds an occurrence (`ruleClosure`): by a key, one row; by a successor, one probe of a
 * key's order; by a seek, an existence test of one occurrence at the fields the closure binds, one descent of an index
 * of them, and at most one range of one more column; or by a probe, an existence test that reads rows: a join of
 * several occurrences, or conditions over its unbound columns no index range serves.
 */
type StepBy = "key" | "successor" | "seek" | "probe"

/**
 * A rule's closure from `start`, the variables bound before it (ruleClosure): each occurrence it reaches, in order, with
 * how, and those it leaves.
 */
export interface RuleClosure {
	readonly steps: ReadonlyArray<{ readonly read: RegionRead; readonly by: StepBy }>
	readonly unreached: ReadonlyArray<RegionRead>
	/** The variables the start, its keys and its computed equalities bind, a key read each:
	 * every variable it binds but those only a successor binds. */
	readonly keyed: ReadonlySet<string>
}

/**
 * An injective form `e` of one variable `x` solved for it: `x = v - c` for `v = x + c` or `v = c + x`, `x = v + c` for
 * `v = x - c`, `x = v` for a cast or a base of x. The inverse is exact wherever x's column holds the value: a probe of
 * x's key at a value its domain does not hold (a natural at -1) finds no row, so no guard beyond the probe is needed.
 */
interface Solved {
	readonly x: string
	readonly from: string
	readonly inverse:
		| { readonly fn: "add" | "sub"; readonly constant: InferredExpr }
		| { readonly fn: "same" }
}

/**
 * The conjuncts `rule`'s computed equalities state once `bound` is, read off its closure from `bound` (`closure`), the
 * one fixpoint a rule's closure is (`ruleClosure`): each equality the closure reads, in its order, beside the keys it
 * reaches, each match of a relation of `relations` other than its first, the delta's, reached by a key its bindings,
 * its constants and the variables bound before hold, or by a successor; a forward value `v = e`, e's variables bound,
 * stated as v's probe (`statedValue`), and a backward one, v bound and e injective in one variable x the binding does
 * not hold (`solvedOf`), the equality solved for x at x's own integer type (`fieldOf`, from the variable's origin);
 * nothing for a cast or a base of x, which the conjunct states already, nor for an x of no integer type or a constant
 * no integer literal is. So an equality that reads a variable a key binds is solved too, the link's target its key
 * binds solving the mark's number (test/unit/derived/delta-solved.test.ts). Lane DELTAUP adds them to a gained rule
 * beside the conjunct they solve, so a delta row's navigation probes the key x completes
 * (SittingOrder's suspension of session k from the visit of session k + 1): `base(x) = CASE WHEN v within [lo, hi]
 * THEN (v - c)::carrier ELSE lo END`, its right side free of x's relation and in x's carrier, an index qual of the step's
 * parameterized path. The guard holds the inverse inside x's domain (its carrier's range, a natural's 0 and up), so no
 * cast raises; outside it the probe is at lo, which the conjunct the solution stands beside refuses, as it refuses every
 * row there: no value of x solves an out-of-range v.
 */
export const solvedConjuncts = (
	rule: InferredRule,
	bound: ReadonlySet<string>,
	fieldOf: (x: string) => FieldDesc | undefined,
	relations: ReadonlyMap<string, TheoryRelation>
): ReadonlyArray<InferredExpr> => {
	const conjuncts = rule.where.flatMap(conjunctsOf)
	const known = knownConditions(rule, relations)
	const occurrences = rule.matches.slice(1).flatMap((m): ReadonlyArray<Reachable> => {
		const r = m.source.kind === "relation" ? relations.get(m.source.name) : undefined
		if (r === undefined) {
			return []
		}
		const keys = relationKeyNames(r)
		const fixed = constantAt(m.bindings, rowConditions(m.bindings, known))
		const at = boundVars(m.bindings)
		const beside = rule.matches.flatMap((o) => (o === m ? [] : Object.values(o.bindings)))
		return [
			{
				bound: at,
				by: (vars) =>
					keys.some((key) =>
						key.every((f) => {
							const v = at[f]
							return fixed.includes(f) || (v !== undefined && vars.has(v))
						})
					)
						? "key"
						: successorOf(
									m.bindings,
									keys,
									{ head: rule.head, conditions: conjuncts, beside },
									(v) => vars.has(v)
							  ) !== undefined
							? "successor"
							: undefined
			}
		]
	})
	const { steps } = closure(conjuncts, occurrences, bound)
	return steps.flatMap((step) => {
		if (step.kind !== "equality") {
			return []
		}
		const stated =
			step.solved === undefined
				? statedValue(step.side, step.e, fieldOf)
				: statedSolution(step.side, step.e, step.solved, fieldOf)
		return stated === undefined ? [] : [stated]
	})
}

/** PostgreSQL's integer types, each by its pg_type name, which is its carrier's. */
const integerCarriers: ReadonlyMap<string, "int2" | "int4" | "int8"> = new Map([
	["int2", "int2"],
	["int4", "int4"],
	["int8", "int8"]
] as const)

/** The integer carrier a field holds and the least value its type admits: a nonnegative domain's 0, a nonzero one's 1. */
const integerDomainOf = (desc: FieldDesc): IntegerDomain | undefined => {
	if (desc.kind === "pg") {
		const carrier = integerCarriers.get(desc.type)
		return carrier === undefined ? undefined : { carrier, least: integerRanges[carrier][0] }
	}
	if (desc.kind !== "domain") {
		return undefined
	}
	const base = integerDomainOf(desc.base)
	if (base === undefined) {
		return undefined
	}
	const floor = desc.facts.includes("nonnegative")
		? desc.facts.includes("nonzero")
			? 1n
			: 0n
		: base.least
	return { carrier: base.carrier, least: floor > base.least ? floor : base.least }
}

/** The integer value of a literal constant, undefined for any other term. */
const integerOf = (e: InferredExpr): bigint | undefined =>
	e.kind !== "literal"
		? undefined
		: typeof e.value === "bigint"
			? e.value
			: typeof e.value === "number" && Number.isInteger(e.value)
				? BigInt(e.value)
				: undefined

/** An integer carrier and the least value its field's type admits (`integerDomainOf`). */
type IntegerDomain = { readonly carrier: "int2" | "int4" | "int8"; readonly least: bigint }

/** The subject of a probe's guard (`probeAt`): the term the guard compares, and its integer domain. */
interface GuardSubject {
	readonly term: InferredExpr
	readonly domain: IntegerDomain
}

/**
 * `e` as a probe's guard subject, a variable or its base, its integer domain by the variable's origin (`fieldOf`): the
 * domain a probe's guard over it compares at, its bounds values of it (`probeAt`). A cast's domain is its target's,
 * never its variable's, so a cast states nothing.
 */
const guardSubjectOf = (
	e: InferredExpr,
	fieldOf: (x: string) => FieldDesc | undefined
): GuardSubject | undefined => {
	const x = e.kind === "var" || e.kind === "base" ? varOf(e) : undefined
	const desc = x === undefined ? undefined : fieldOf(x)
	const domain = desc === undefined ? undefined : integerDomainOf(desc)
	return domain === undefined ? undefined : { term: e, domain }
}

/** The conjunct a solution states at x's integer type (`solvedConjuncts`), undefined where none is typed. */
const statedSolution = (
	side: InferredExpr,
	other: InferredExpr,
	solved: Solved,
	fieldOf: (x: string) => FieldDesc | undefined
): InferredExpr | undefined => {
	const desc = fieldOf(solved.x)
	if (solved.inverse.fn === "same" || other.kind !== "compute" || desc === undefined) {
		return undefined
	}
	const domain = integerDomainOf(desc)
	const c = integerOf(solved.inverse.constant)
	const [a, b] = other.args
	const term = a !== undefined && varOf(a) === solved.x ? a : b
	const subject = guardSubjectOf(side, fieldOf)
	if (domain === undefined || c === undefined || term === undefined || subject === undefined) {
		return undefined
	}
	const greatest = integerRanges[domain.carrier][1]
	/** v - c within [least, greatest] where the inverse subtracts c, v + c where it adds it. */
	const [low, high] =
		solved.inverse.fn === "sub"
			? [domain.least + c, greatest + c]
			: [domain.least - c, greatest - c]
	const fn = solved.inverse.fn
	const constant = solved.inverse.constant
	return probeAt(term, subject, (p) => ({ kind: "compute", fn, args: [p, constant] }), domain, [
		low,
		high
	])
}

/**
 * A computed value of a variable stated as its probe (`solvedConjuncts`): `v = x + c`, `v = c + x` or `v = x - c`, v
 * unbound and x bound, as `base(v) = CASE WHEN x within [least - c, greatest - c] THEN (x + c)::carrier ELSE least END`
 * (`x + c` from `x - c`'s bounds alike), the guard on x itself, which proves the cast as the backward solution's guard on
 * v does (SittingOrder's visit of session k + 1 from the suspension of session k). Any other value states nothing: the
 * closure's forward binding stands without a probe.
 */
const statedValue = (
	side: InferredExpr,
	e: InferredExpr,
	fieldOf: (x: string) => FieldDesc | undefined
): InferredExpr | undefined => {
	const v = varOf(side)
	const desc = v === undefined ? undefined : fieldOf(v)
	const domain = desc === undefined ? undefined : integerDomainOf(desc)
	if (domain === undefined || e.kind !== "compute" || (e.fn !== "add" && e.fn !== "sub")) {
		return undefined
	}
	const [a, b] = e.args
	if (a === undefined || b === undefined) {
		return undefined
	}
	const first = varOf(a) !== undefined
	const [x, c] = first
		? [a, integerOf(b)]
		: e.fn === "add" && varOf(b) !== undefined
			? [b, integerOf(a)]
			: [undefined, undefined]
	const subject = x === undefined ? undefined : guardSubjectOf(x, fieldOf)
	if (x === undefined || c === undefined || subject === undefined) {
		return undefined
	}
	const fn = e.fn
	const greatest = integerRanges[domain.carrier][1]
	const shift = fn === "add" ? c : -c
	return probeAt(
		side,
		subject,
		(p) => ({ kind: "compute", fn, args: first ? [p, b] : [a, p] }),
		domain,
		[domain.least - shift, greatest - shift]
	)
}

/**
 * `term = CASE WHEN subject within [low, high] THEN value::carrier ELSE least END`, the value computed from the when's
 * parameter, the subject guarded (`value`), the one term the guard's range holds of: a conjunct in the term's own
 * carrier, its right side free of the term's relation, so a probe of the term's key reads it as an index qual; the
 * guard keeps the cast inside the domain, and out of it the probe at the domain's least value is refused by the
 * conjunct it stands beside. The guard's bounds are values of the subject's own integer domain (`subject.domain`),
 * clamped to it and held as its carrier holds them (scalar/compute/literal.ts integerHostOf), a JavaScript integer for
 * smallint and integer, as the guard compares them with the subject at its type: no value outside it stands in the
 * subject, so the clamp keeps every value the range held; a range the subject's domain holds no value of states
 * nothing, the forward binding standing without a probe.
 */
const probeAt = (
	term: InferredExpr,
	subject: GuardSubject,
	value: (guarded: InferredExpr) => InferredExpr,
	domain: IntegerDomain,
	[low, high]: readonly [bigint, bigint]
): InferredExpr | undefined => {
	const sLeast = subject.domain.least
	const sGreatest = integerRanges[subject.domain.carrier][1]
	if (low > sGreatest || high < sLeast || low > high) {
		return undefined
	}
	const bound = (n: bigint): number | bigint =>
		integerHostOf(subject.domain.carrier, n < sLeast ? sLeast : n > sGreatest ? sGreatest : n)
	const carrier: FieldDesc = { kind: "pg", type: domain.carrier }
	const guard = { kind: "within", low: bound(low), high: bound(high) } as const
	return {
		kind: "compare",
		op: "eq",
		left: term.kind === "var" ? { kind: "base", arg: term } : term,
		right: {
			kind: "when",
			guard,
			subject: subject.term,
			proved: { kind: "cast", to: carrier, arg: value(guardedExpr(guard, subject.term)) },
			otherwise: {
				kind: "literal",
				value: integerHostOf(domain.carrier, domain.least),
				type: carrier
			}
		}
	}
}

/** `e` solved for its one variable where it is injective in it (`Solved`): undefined for any other expression. */
const solvedOf = (e: InferredExpr, from: string): Solved | undefined => {
	const x = varOf(e)
	if (x !== undefined) {
		return { x, from, inverse: { fn: "same" } }
	}
	if (e.kind !== "compute" || (e.fn !== "add" && e.fn !== "sub") || e.args.length !== 2) {
		return undefined
	}
	const [a, b] = e.args
	if (a === undefined || b === undefined) {
		return undefined
	}
	const left = varOf(a)
	const right = varOf(b)
	if (left !== undefined && constantExpr(b)) {
		return { x: left, from, inverse: { fn: e.fn === "add" ? "sub" : "add", constant: b } }
	}
	if (e.fn === "add" && right !== undefined && constantExpr(a)) {
		return { x: right, from, inverse: { fn: "sub", constant: a } }
	}
	return undefined
}

/**
 * The occurrences of one rule's body `members` that `start` binds, one after another, and the variables each adds: the
 * determinations a rule's facts give, read off its matches, conditions and head:
 * - a key: an occurrence each field of one of whose keys is bound or held at a constant (`keyedBy`), or a filter's, a
 *   probe of one row;
 * - a computed equality: a conjunct `v = e` of the rule's conditions, e's variables bound, binds v (SittingOrder's
 *   suspension of a candidate session beside the next one's visit, `next.k = k + 1`);
 * - an imported fold is read as a relation: grouped by the rule's unit, as unit-locality holds it, its canonical relation
 *   is stored and read by its name (analysis/schema.ts storedImport), its groups its key, so a key step binds its head
 *   (ledger's latestMoments, a sitting's latest moment, at the sitting); one read in place is live, so unrooted, its
 *   own body among the reader's every body none roots, or no unit-local reading, and binds nothing here;
 * - a successor: an occurrence each field of a key of which is bound but one, `x`, that the head folds to its least
 *   (greatest) beside a conjunct holding `x` above (below) a bound value, nothing else of the rule reading x or another
 *   variable of the occurrence's own (analysis/theory/successor.ts successorOf), is one probe of that key's order, the
 *   next row after the value (ledger's presentedRanges, the least moment of a sitting after each presentation), the probe
 *   navigation reads it by (analysis/theory/navigate.ts #chain);
 * - a probe: occurrences whose variables the rule binds nowhere else and neither its head nor a negation or existence
 *   test of its conditions reads, joined to one another, are an existence test of the bound ones, one witness (metis's
 *   laterReports, a later report of a sitting; PausedOver, a pause after a part's opening); one such occurrence alone,
 *   no other occurrence reading its unbound variables and no condition but comparisons of one of them, bare, with bound
 *   terms, is a seek (`seekOf`): one descent of an index of its bound fields, then of that variable's range, whatever the
 *   relation holds there (ledger's UnsettledSitting, a sitting one of whose attempts is unprocessed; ItemSessionOpen's
 *   tried session, a control above its counted attempts).
 */
const ruleClosure = (
	body: RuleRegion,
	members: ReadonlyArray<{ readonly read: RegionRead }>,
	start: ReadonlySet<string>,
	relations: ReadonlyMap<string, TheoryRelation>,
	keyedBy: (read: RegionRead, vars: ReadonlySet<string>) => boolean
): RuleClosure => {
	const conjuncts = body.rule.where.flatMap(conjunctsOf)
	const headTerms = Object.values(body.rule.head)
	const headVars = new Set(
		headTerms.flatMap((h) =>
			h.kind === "aggregate"
				? "arg" in h
					? exprVars(h.arg)
					: []
				: h.kind === "producer"
					? h.args.flatMap(exprVars)
					: exprVars(h)
		)
	)
	const successor = (read: RegionRead, vars: ReadonlySet<string>): boolean => {
		const r = relations.get(read.relation)
		return (
			r !== undefined &&
			successorOf(
				read.bindings,
				relationKeyNames(r),
				{
					head: body.rule.head,
					conditions: conjuncts,
					beside: [
						...members.flatMap((o) => (o.read === read ? [] : Object.values(o.read.bindings))),
						...body.imports.flatMap((i) => Object.values(i.bindings))
					]
				},
				(v) => vars.has(v)
			) !== undefined
		)
	}
	const reached = closure(
		conjuncts,
		members.map((o): Reachable => ({
			bound: o.read.bound,
			by: (vars) =>
				keyedBy(o.read, vars) ? "key" : successor(o.read, vars) ? "successor" : undefined
		})),
		start
	)
	const vars = reached.vars
	const steps: Array<{ readonly read: RegionRead; readonly by: StepBy }> = reached.steps.flatMap(
		(step) =>
			step.kind === "reached"
				? [{ read: defined(members[step.at], "a member the closure reached").read, by: step.by }]
				: []
	)
	const pending = members.filter((_, at) => !reached.reached.has(at))
	const negated = new Set(conjuncts.flatMap(negatedVars))
	const probing = pending.filter((o) =>
		Object.values(o.read.bound).every(
			(v) =>
				vars.has(v) ||
				(!headVars.has(v) &&
					!negated.has(v) &&
					body.imports.every(
						(imported) => !Object.values(imported.bindings).flatMap(exprVars).includes(v)
					))
		)
	)
	for (const o of probing) {
		steps.push({
			read: o.read,
			by: seekOf(
				o.read,
				pending.filter((x) => x !== o),
				conjuncts,
				vars
			)
				? "seek"
				: "probe"
		})
	}
	return {
		steps,
		unreached: pending.filter((o) => !probing.includes(o)).map((o) => o.read),
		keyed: new Set([...vars].filter((v) => !reached.bySuccessor.has(v)))
	}
}

/**
 * An occurrence a closure may reach (`closure`): the variables its match binds, by field, and how the variables bound
 * so far reach it, by a key of it, one row, or a successor, one probe of a key's order, or not yet.
 */
interface Reachable {
	readonly bound: Readonly<Record<string, string>>
	readonly by: (vars: ReadonlySet<string>) => "key" | "successor" | undefined
}

/**
 * A step of a closure (`closure`): an equality `side = e` of the rule's conditions that binds side's variable from e's,
 * forwards (`solved` none), or solved backwards for the one variable of e it leaves (`solvedOf`); or an occurrence
 * reached, by its place among the closure's occurrences, by a key or a successor.
 */
type ClosureStep =
	| {
			readonly kind: "equality"
			readonly side: InferredExpr
			readonly e: InferredExpr
			readonly solved: Solved | undefined
	  }
	| { readonly kind: "reached"; readonly at: number; readonly by: "key" | "successor" }

/**
 * The closure of a rule's conditions `conjuncts` and its `occurrences` from `start`, the one fixpoint of a rule's
 * determinations every reader reads (`ruleClosure`, `solvedConjuncts`): each round binds what each equality of the
 * conditions binds, forwards from the variables of its other side or solved backwards from its own (`solvedOf`), then
 * reaches the first occurrence, in order, the variables bound reach by a key or a successor, binding its variables;
 * until a round binds nothing. Its steps in order, the variables bound, those a successor bound first, no key read, and
 * the places of the occurrences reached.
 */
const closure = (
	conjuncts: ReadonlyArray<InferredExpr>,
	occurrences: ReadonlyArray<Reachable>,
	start: ReadonlySet<string>
): {
	readonly steps: ReadonlyArray<ClosureStep>
	readonly vars: ReadonlySet<string>
	readonly bySuccessor: ReadonlySet<string>
	readonly reached: ReadonlySet<number>
} => {
	const vars = new Set(start)
	const steps: Array<ClosureStep> = []
	const bySuccessor = new Set<string>()
	const reached = new Set<number>()
	for (let grew = true; grew;) {
		grew = false
		for (const c of conjuncts) {
			if (c.kind !== "compare" || c.op !== "eq") {
				continue
			}
			for (const [side, e] of [
				[c.left, c.right],
				[c.right, c.left]
			] as const) {
				const v = varOf(side)
				if (v === undefined) {
					continue
				}
				if (!vars.has(v) && exprVars(e).every((u) => vars.has(u))) {
					vars.add(v)
					grew = true
					steps.push({ kind: "equality", side, e, solved: undefined })
					continue
				}
				const solved = vars.has(v) ? solvedOf(e, v) : undefined
				if (solved !== undefined && !vars.has(solved.x)) {
					vars.add(solved.x)
					grew = true
					steps.push({ kind: "equality", side, e, solved })
				}
			}
		}
		for (const [at, o] of occurrences.entries()) {
			const by = reached.has(at) ? undefined : o.by(vars)
			if (by === undefined) {
				continue
			}
			steps.push({ kind: "reached", at, by })
			reached.add(at)
			for (const v of Object.values(o.bound)) {
				if (by === "successor" && !vars.has(v)) {
					bySuccessor.add(v)
				}
				vars.add(v)
			}
			grew = true
			break
		}
	}
	return { steps, vars, bySuccessor, reached }
}

/**
 * Whether the existence test of `read` at the variables `bound` binds is a seek (StepBy `seek`): no occurrence of
 * `others`, the rule's other occurrences the closure left, reads a variable `read` leaves unbound, so no join reads its
 * rows; and every conjunct of `conditions` that reads one is a comparison of that one variable, bare, with a term of
 * bound variables alone, every such conjunct the same variable's: so the test reads one entry of an index of its bound
 * fields, then of that variable's order, whatever rows stand at them, where a join or a condition over several of its
 * columns reads every row there.
 */
const seekOf = (
	read: RegionRead,
	others: ReadonlyArray<{ readonly read: RegionRead }>,
	conditions: ReadonlyArray<InferredExpr>,
	bound: ReadonlySet<string>
): boolean => {
	const free = new Set(Object.values(read.bound).filter((v) => !bound.has(v)))
	if (others.some((o) => Object.values(o.read.bound).some((v) => free.has(v)))) {
		return false
	}
	const ranged = new Set<string>()
	for (const c of conditions) {
		const reads = exprVars(c).filter((v) => free.has(v))
		if (reads.length === 0) {
			continue
		}
		if (c.kind !== "compare" || c.op === "eq" || c.op === "ne") {
			return false
		}
		const [left, right] = [c.left, c.right]
		const ranges = [
			[left, right],
			[right, left]
		].flatMap(([column, against]) => {
			const v = column?.kind === "var" ? column.var : undefined
			return v !== undefined &&
				free.has(v) &&
				against !== undefined &&
				exprVars(against).every((u) => bound.has(u))
				? [v]
				: []
		})
		const [v] = ranges
		if (v === undefined) {
			return false
		}
		ranged.add(v)
	}
	return ranged.size <= 1
}

/**
 * The variables a negation or an existence test in `e` reads, at any depth: an occurrence whose own variable one reads is
 * no existence probe of one witness, the test running once for each of its rows. A root that is such an occurrence reads
 * its rows itself; a closure from a start that binds no variable of it, the head's variables or another root's, leaves
 * it (lane DELTAUP2's lost fact, metis's AssignmentStatus, a sitting's start event no later event follows), so a rule
 * each of whose roots leaves another such occurrence is rooted at none (unitRooted).
 */
const negatedVars = (e: InferredExpr): ReadonlyArray<string> =>
	e.kind === "absent" || e.kind === "exists"
		? Object.values(e.bindings).flatMap(exprVars)
		: exprChildren(e).flatMap((c) => negatedVars(c.term))

/** The variable `e` is, under any retyping of it (a cast, a base, a retype): undefined for any other expression. */
const varOf = (e: InferredExpr): string | undefined =>
	e.kind === "var"
		? e.var
		: e.kind === "cast" || e.kind === "base" || e.kind === "retype"
			? (() => {
					const [only] = exprChildren(e)
					return only === undefined ? undefined : varOf(only.term)
				})()
			: undefined

/**
 * How grizzle keeps a stored derived relation equal to its definition at COMMIT (physical/ddl/rules.ts, the judge's
 * phase A): each occurrence of a holder its definition reads, at both polarities, since a row a holder gains or loses
 * changes the stored rows whatever negation or aggregate reads it, a delta form's rules reading the rows a write adds
 * and those it removes alike; and its form (analysis/theory/upkeep.ts). A relation it reads by reference (ir/unit.ts
 * StoredUnit `references`) stands under a sealed unit, closed, so no served write removes a row of one: only a
 * migration's data step does, whose bracket's re-check makes the stored relation its definition's rows again
 * (physical/ddl/recheck.ts), and no capture writes a reference's removed rows. A founding write adds rows at a key no
 * unit's row names before it commits, by the containment each read of a reference stands on, so the rows it adds change
 * the stored rows only at the units its own transaction writes, which its upkeep's region holds; and no write but the
 * founder's adds a row at a founded key (physical/ddl/seal.ts).
 */
export interface StoredUpkeep {
	readonly relation: string
	readonly stored: StoredUnit
	/** Each read of a holder of its unit, a relation whose rows a write changes (`storedReads`), whose captures the
	 * upkeep's block reads: never a closed relation's, whose rows no write changes, which its definition may match
	 * itself or through a live derived relation it reads (a roster's constants, Declares-like facts). */
	readonly reads: NonEmptyReadonlyArray<RelationRead>
	/** Each side of a holder its block's statements read (query.ts RegionSide), with the columns its reads of the holder
	 * bind: what the judge captures for it, so a closed holder's rows removed, which no served write removes, and a
	 * holder's rows no rule of its form reads are captured for no upkeep (analysis/theory/upkeep.ts). */
	readonly sides: ReadonlyArray<RegionSide>
	/** Each side of a holder a write of which can withdraw a stored row, as its form's own proof gives them: a unit
	 * form's and a counted form's at each holder read's polarity (`withdrawingOf`), a delta form's its loss's sides
	 * (analysis/theory/upkeep.ts lossSides), none for a founded form, which inserts at the founding write alone. What the
	 * borrow rules read as the writes that make a row of it absent (analysis/isolation/borrows.ts borrowInstallation). */
	readonly withdrawing: ReadonlyArray<HolderSide>
	/** Each holder its definition reads, with the field of it that holds each field of the stored relation in every
	 * derivation through each of its occurrences (`lineageOf`): what a served write of the holder borrows a law's unit at
	 * (analysis/isolation/borrows.ts upkeptPlaces). */
	readonly lineage: Lineage
	/** How its block keeps it (analysis/theory/upkeep.ts): its definition re-derived at the units a write touched, read
	 * and inserted at the units a founding write founded, each group's count moved by the rows a write added and removed
	 * there, or its delta program. */
	readonly form: UnitForm | FoundedForm | CountedForm | DeltaForm
	/** The stored relation's declaration, which a refusal of its upkeep names. */
	readonly loc: SourceLoc
}

/** A side of a holder's writes (StoredUpkeep `withdrawing`): the rows a write of `relation` adds or removes. */
export interface HolderSide {
	readonly relation: string
	readonly side: ProbeSide
}

/**
 * The sides of its holders' writes that can withdraw a row of a stored relation whose definition reads them as `reads`
 * (UnitFound `reads`, each at its own polarity, composed through every negation and aggregate it stands under): the
 * rows a holder read positively loses, the rows one read negatively gains, both of one read both ways (an aggregate's
 * body), each side of a holder once. A closed holder's lost rows are none (query.ts isClosedRelation), no served write
 * removing a row of it, and a relation read by reference is no holder, the containment each read of one stands on
 * keeping a founding's rows from every committed stored row (StoredUpkeep). The stored rows that stay are never touched
 * (physical/ddl/rules.ts, the unit form's set difference), so a write of no side here removes no stored row: the
 * relation's rows, once committed, stay.
 */
const withdrawingOf = (
	reads: ReadonlyArray<RelationRead>,
	relations: ReadonlyMap<string, TheoryRelation>
): ReadonlyArray<HolderSide> => {
	const seen = new TupleSet<readonly [string, ProbeSide]>()
	return reads.flatMap((r) =>
		sidesAt(flippedYields(r.polarity)).flatMap((side): ReadonlyArray<HolderSide> => {
			if (
				(side === "removed" && isClosedRelation((name) => relations.get(name), r.relation)) ||
				seen.has([r.relation, side])
			) {
				return []
			}
			seen.add([r.relation, side])
			return [{ relation: r.relation, side }]
		})
	)
}

/**
 * The unit form of an upkeep (analysis/theory/upkeep.ts): the units a transaction wrote (`region`, a query of their keys
 * under u0…u(k-1)), and its definition read at those units alone (`judged`), whose rows replace the stored rows there;
 * and the definition each query `judged` reads was walked from (WholeRule `definitionOf`). Its region reads both sides of
 * every occurrence, where a rule's reads only the sides that can break it: a removal, which no positive occurrence of a
 * rule reads, is a change of the stored rows. A witness narrows it as it narrows a rule's (`proofsOf`): a positive
 * occurrence of a closed holder its witness proves opens no fact by a row it gained, so it changes no stored row there.
 */
export interface UnitForm {
	readonly kind: "unit"
	readonly region: InferredQuery
	readonly judged: InferredQuery
	readonly definitionOf: (query: InferredQuery) => InferredQuery
}

/**
 * The founded form of an upkeep (analysis/theory/upkeep.ts), its stored relation's declared unit `unit` sealed
 * (analysis/theory/frozen.ts foundedAt): at the units a judge run touches, where every one is fresh, founded by the
 * run's transaction and touched by no earlier run of it (physical/ddl/seal.ts foundingFresh), its definition read
 * there (`fresh`, each outermost rule of no import read from the side of news of a holder it matches, UnitReads
 * `founded`, else as a unit form's `judged`) and inserted, nothing removed, run only where the run's deltas meet its needs
 * (`needs`); anywhere else, the unit form over the same region (`region`), its stale rows removed then its rows
 * inserted. A fresh unit's holders hold only the rows its one founding transaction wrote (physical/ddl/seal.ts), every
 * one of them in this run's deltas, since no earlier run of the transaction cleared a delta of it, and the stored
 * relation holds no row there, since no earlier run derived one: the unit form's removal there finds none, and its
 * rows need what FoundingNeeds states of the run's deltas. pantry's publish of one document ran 175 such removals,
 * 8,990 probes that found nothing, and qti-pie's publish of one item called 93 upkeeps of 160 that derived nothing.
 * `keyed` is each holder's fields that hold the declared unit's key, in its key's order, a prefix of the holder's
 * fields of the stored relation's unit (ir/unit.ts StoredUnit `declared`): what a run reads the keys it touched from
 * off every row of every delta of a holder, its conditions none, and marks read in the founding table
 * (physical/ddl/seal.ts FoundingProbes), a superset of every unit the form reads, so a later run of the transaction
 * finds each unit an earlier run read a delta at settled.
 */
export interface FoundedForm {
	readonly kind: "founded"
	readonly unit: string
	readonly region: InferredQuery
	readonly judged: InferredQuery
	readonly fresh: InferredQuery
	readonly definitionOf: (query: InferredQuery) => InferredQuery
	readonly needs: FoundingNeeds
	readonly keyed: ReadonlyMap<string, NonEmptyReadonlyArray<string>>
}

/**
 * What rows a set of written rows must hold for a statement over them to find one: nothing (`always`), or some
 * (Needed).
 */
export type Need<L> = { readonly kind: "always" } | Needed<L>

/**
 * A need of some rows, each leaf (`holds`) a row of what `of` names: `all`, every one of `needs`; `any`, one of them.
 * Built by `allOf` and `anyOf` alone, so an `all` or an `any` holds two needs or more, none of its own kind and no two
 * leaves of one `of` (`distinctNeeds`).
 */
export type Needed<L> =
	| { readonly kind: "holds"; readonly of: L }
	| { readonly kind: "all"; readonly needs: NonEmptyReadonlyArray<Needed<L>> }
	| { readonly kind: "any"; readonly needs: NonEmptyReadonlyArray<Needed<L>> }

/** The need of nothing (Need `always`). */
export const noNeed: Need<never> = Object.freeze({ kind: "always" })

/** `needs` with every leaf after the first of its `of` dropped: a need held once is held. */
const distinctNeeds = <L>(needs: ReadonlyArray<Needed<L>>): ReadonlyArray<Needed<L>> => {
	const held = new Set<L>()
	return needs.filter((n) => {
		if (n.kind !== "holds") {
			return true
		}
		const first = !held.has(n.of)
		held.add(n.of)
		return first
	})
}

/** That `needs` all hold (Need `all`), each `always` dropped, each `all` flattened, each leaf once. */
export const allOf = <L>(needs: ReadonlyArray<Need<L>>): Need<L> => {
	const flat = needs.flatMap((n): ReadonlyArray<Needed<L>> =>
		n.kind === "always" ? [] : n.kind === "all" ? n.needs : [n]
	)
	const [first, ...rest] = distinctNeeds(flat)
	return first === undefined
		? noNeed
		: isNonEmpty(rest)
			? { kind: "all", needs: [first, ...rest] }
			: first
}

/** That one of `needs` holds (Need `any`), `always` where one of them is, each `any` flattened, each leaf once. */
const anyOf = <L>(needs: NonEmptyReadonlyArray<Need<L>>): Need<L> => {
	if (needs.some((n) => n.kind === "always")) {
		return noNeed
	}
	const kept = needs.flatMap((n): ReadonlyArray<Needed<L>> =>
		n.kind === "always" ? [] : n.kind === "any" ? n.needs : [n]
	)
	const [first, ...rest] = distinctNeeds(kept)
	if (first === undefined) {
		defect("an alternative of a nonempty choice")
	}
	return isNonEmpty(rest) ? { kind: "any", needs: [first, ...rest] } : first
}

/** `need` with each leaf's `of` read as the need `leaf` gives it. */
export const needOver = <L, M>(need: Need<L>, leaf: (of: L) => Need<M>): Need<M> => {
	switch (need.kind) {
		case "always":
			return noNeed
		case "holds":
			return leaf(need.of)
		case "all":
			return allOf(need.needs.map((n) => needOver(n, leaf)))
		case "any":
			return anyOf(mapNonEmpty(need.needs, (n) => needOver(n, leaf)))
	}
}

/**
 * What a founded form's rows at a unit need of the rows the founding write wrote there (`foundingNeeds`), each leaf an
 * occurrence of a holder every derivation along its choices holds a row of (Required `along`: a match or an existence of
 * the rule or of a query it reads, under no negation and no aggregate), as the region's rule over the holder's added
 * side that reads it (`regionOf`), its rows those its occurrence's conditions on its row admit: for some rule of its
 * definition's top, every occurrence it requires under no choice, and at each choice it meets, some alternative's
 * (`alongNeed`). `always` where its top derives rows outside its rules (a recursion's).
 *
 * Why the rows the transaction wrote decide it: a founded unit's holders hold, at a key, only the rows the one
 * transaction that founds it wrote there (analysis/theory/frozen.ts foundedAt, physical/ddl/seal.ts), and every unit the
 * form's region reads is one such, so at each of them a holder's rows are the rows its added side holds there. A fact
 * holds through some rule of the top and, at each choice its derivation meets, one alternative, a rule of the query it
 * reads, and every occurrence along them holds a row there; where none of those finds a row of its holder's
 * added side, the form derives nothing at any of them.
 */
export type FoundingNeeds = Need<InferredQuery>

/** An occurrence's need (Need `holds`) and the choices it stands along (Required `along`), past those already met. */
interface Along {
	readonly taken: ReadonlyArray<Taken>
	readonly need: FoundingNeeds
}

/**
 * The need of the occurrences `along`, each past the choices it shares with the rest (Along): each one under no further
 * choice, and at each choice the first of the rest's takes, one of its `choices[choice]` alternatives, the need of the
 * occurrences along that one, `always` for one none stands along.
 */
const alongNeed = (along: ReadonlyArray<Along>, choices: ReadonlyArray<number>): FoundingNeeds => {
	const met = [...new Set(along.flatMap((o) => o.taken.slice(0, 1).map((t) => t.choice)))]
	return allOf([
		...along.flatMap((o) => (o.taken.length === 0 ? [o.need] : [])),
		...met.map((choice) => {
			const count = defined(choices[choice], "a choice the walk met")
			const [first, ...rest] = Array.from({ length: count }, (_, alternative) =>
				alongNeed(
					along.flatMap((o) => {
						const [t, ...past] = o.taken
						return t?.choice === choice && t.alternative === alternative
							? [{ taken: past, need: o.need }]
							: []
					}),
					choices
				)
			)
			if (first === undefined) {
				defect("a choice of at least one alternative")
			}
			return anyOf([first, ...rest])
		})
	])
}

/**
 * The founding needs of a definition its walk found unit-local at `unit` as `found` (FoundingNeeds), over its
 * definition's top derives its rows as `derives`: one of its roots' needs, each its required positive occurrences'
 * whose holder's added side the region reads (`captured`, the form's sides). The region spares a side a witness proves
 * (`proofsOf`): no capture holds it for the form, so its occurrence needs nothing, a weaker need, never a read of a
 * delta the judge does not hold (a containment of Rare into Item spares Item's added side under Item ⋈ Rare, whose
 * needs read Rare's alone).
 */
const foundingNeeds = (
	found: UnitFound,
	derives: TopRules,
	captured: ReadonlyArray<RegionSide>,
	loc: SourceLoc
): FoundingNeeds => {
	const [first, ...rest] = found.roots
	if (derives.kind === "unrooted" || first === undefined || found.roots.length !== derives.count) {
		return noNeed
	}
	const holders = holdersOf(found.unit)
	const required = found.regions.flatMap((r) => {
		const key = holders.get(r.relation)
		const rooted = r.rooted
		return key === undefined ||
			r.polarity !== "positive" ||
			rooted === undefined ||
			rooted.required.kind === "none" ||
			!captured.some((s) => s.relation === r.relation && s.side === "added")
			? []
			: [
					{
						root: rooted.root,
						along: {
							taken: rooted.required.taken,
							need: {
								kind: "holds",
								of: queryOf([occurrenceRule(key, r, "added", loc)], loc)
							} satisfies FoundingNeeds
						}
					}
				]
	})
	return anyOf(
		mapNonEmpty([first, ...rest], (_, root) =>
			alongNeed(
				required.flatMap((o) => (o.root === root ? [o.along] : [])),
				found.choices
			)
		)
	)
}

/**
 * How a definition's top derives its rows: by its rules alone, `count` of them, each a root of its walk (Walk `roots`),
 * or beside a recursion's, whose rules no walk roots (`unitLocalRecursion`), or by a stage no unit-local walk reads.
 */
type TopRules = { readonly kind: "rules"; readonly count: number } | { readonly kind: "unrooted" }

/** How many rules `stage` derives its rows by, none where it derives them outside its rules (TopRules). */
const rulesBefore = (stage: InferredStage): number => {
	const derives = topRules(stage)
	return derives.kind === "rules" ? derives.count : 0
}

/** How `stage`, a definition's top, derives its rows (TopRules). */
const topRules = (stage: InferredStage): TopRules => {
	switch (stage.kind) {
		case "rules":
			return { kind: "rules", count: stage.arms.length }
		case "union": {
			const input = topRules(stage.input)
			return input.kind === "rules"
				? { kind: "rules", count: input.count + stage.arms.length }
				: input
		}
		case "named":
			return topRules(stage.input)
		case "recursive":
		case "attach":
		case "order":
		case "take":
		case "approx":
			return { kind: "unrooted" }
	}
}

/** The upkeep of stored relation `relation`, admitted at `stored` over `definition`, read live (`StoredUpkeep`), its
 * unit form, or its founded form where its declared unit is founded (`founded`). */
export const storedUpkeep = (
	relation: string,
	admitted: Admitted,
	facts: RegionFacts,
	loc: SourceLoc,
	kind: (UnitForm | FoundedForm)["kind"]
): StoredUpkeep => {
	const { reads, form, founded, sides, withdrawing, lineage } = unitForm(
		admitted,
		facts,
		loc,
		"both"
	)
	return Object.freeze({
		relation,
		stored: admitted.stored,
		reads,
		sides,
		withdrawing: kind === "unit" ? withdrawing : [],
		lineage,
		form:
			kind === "unit"
				? form
				: Object.freeze({
						kind,
						unit: admitted.stored.declared.unit,
						region: form.region,
						judged: form.judged,
						fresh: founded,
						definitionOf: form.definitionOf,
						needs: foundingNeeds(admitted.found, topRules(admitted.definition.stage), sides, loc),
						keyed: new Map(
							[...holdersOf(admitted.found.unit)].map(
								([holder, fields]) =>
									[
										holder,
										mapNonEmpty(admitted.stored.declared.fields, (_, j) =>
											defined(fields[j], `the field of ${holder} holding the unit key's place ${j}`)
										)
									] as const
							)
						)
					}),
		loc
	})
}

/**
 * The unit form of the upkeep of a stored relation admitted at `stored` over `definition`, read live (UnitForm): its
 * region the units the rows its holders' occurrences read on the sides `polarity` names touched, both for a unit form's
 * every write, the removed rows alone for a delta form's units to re-derive (analysis/theory/upkeep.ts); and each read of
 * a holder, at both polarities.
 */
export const unitForm = (
	admitted: Admitted,
	facts: RegionFacts,
	loc: SourceLoc,
	polarity: "both" | "negative"
): HolderReads & {
	readonly form: UnitForm
	readonly founded: InferredQuery
	readonly sides: ReadonlyArray<RegionSide>
} => {
	const { reads, withdrawing, lineage } = holderReads(admitted)
	const { judged, founded, definitionOf, region, sides } = restrictToUnits(
		admitted.found,
		facts,
		admitted.relations,
		loc,
		{ kind: "upkeep", polarity }
	)
	return {
		reads,
		withdrawing,
		lineage,
		sides,
		founded,
		form: Object.freeze({ kind: "unit", region, judged, definitionOf })
	}
}

/** Each read of a holder of a stored relation at both polarities (StoredUpkeep `reads`), the sides of its holders'
 * writes that can withdraw a row of it (StoredUpkeep `withdrawing`), and the holders' fields that hold its own
 * (StoredUpkeep `lineage`). */
interface HolderReads {
	readonly reads: NonEmptyReadonlyArray<RelationRead>
	readonly withdrawing: ReadonlyArray<HolderSide>
	readonly lineage: Lineage
}

/**
 * Each holder a stored relation's definition reads, by name, with each field of the stored relation, by name, that one
 * field of the holder holds in every derivation through every occurrence of it, with that field (`lineageOf`).
 */
export type Lineage = ReadonlyMap<string, ReadonlyMap<string, string>>

/**
 * Each read of a holder of a stored relation as its admission walked it (StoredUpkeep `reads`), at both polarities: what
 * a delta form's every statement reads of the deltas (analysis/theory/upkeep.ts); the sides of its holders' writes that
 * can withdraw a row of it, read at each read's own (`withdrawingOf`); and its lineage (`lineageOf`).
 */
export const holderReads = (admitted: Admitted): HolderReads => {
	const { found, read, stored, relations } = admitted
	const holders = new Set<string>(read.map((h) => h.name))
	const [held, ...more] = found.reads.filter((r) => holders.has(r.relation))
	if (held === undefined) {
		defect("a stored relation's definition, which reads a holder of its unit")
	}
	return {
		reads: mapNonEmpty([held, ...more], (r): RelationRead => ({ ...r, polarity: "both" })),
		withdrawing: withdrawingOf([held, ...more], relations),
		lineage:
			stored.references.length > 0
				? new Map<string, ReadonlyMap<string, string>>()
				: lineageOf(found, read)
	}
}

/**
 * The lineage of a stored relation whose definition reads its holders `read` as `found` walked it (Lineage): for each
 * holder, each field `f` of the stored relation with a field `g` of the holder, the first in name order, where every
 * occurrence of the holder stands against its root (RegionRead `rooted`) with `g` at the variable the root's head
 * delivers at `f`. A row the holder gains or loses changes then only the stored rows whose `f` is its `g`: a match finds
 * it only there, a negation or an aggregate's body reads it only at the binding whose `f` that is. None of a holder one
 * of whose occurrences stands inside a recursion, which holds no root, and none for a definition that reads a relation
 * by reference (StoredUnit `references`), which its upkeep stands on beside its holders.
 */
const lineageOf = (found: UnitFound, read: ReadonlyArray<HolderRelation>): Lineage =>
	new Map(
		read.map((h) => {
			const pairs = found.regions
				.filter((r) => r.relation === h.name)
				.map((r) => {
					const held = new TupleSet<readonly [string, string]>()
					const rooted = r.rooted
					const root = rooted === undefined ? undefined : found.roots[rooted.root]
					for (const [g, v] of Object.entries(rooted?.fields ?? {})) {
						for (const [f, e] of Object.entries(root?.head ?? {})) {
							if (e.kind === "var" && e.var === v) {
								held.add([f, g])
							}
						}
					}
					return held
				})
			const [first, ...rest] = pairs
			const lineage = new Map<string, string>()
			for (const [f, g] of [...(first ?? [])]
				.filter((pair) => rest.every((p) => p.has(pair)))
				.toSorted(([f1, g1], [f2, g2]) => compareStrings(f1, f2) || compareStrings(g1, g2))) {
				if (!lineage.has(f)) {
					lineage.set(f, g)
				}
			}
			return [h.name, lineage] as const
		})
	)

/**
 * A stored relation's definition `definition` admitted at `stored` (Admitted), walked once where the theory reads the
 * definition anew (analysis/theory/theory.ts, its upkeep's text read live and typed): walked at its stored unit's own
 * holders (`unitWalk`), as its admission decided over the same definition (`storedUnit`, `countedAdmission`), over the
 * stored relations it reads apart from those it reads by reference (`storedReads`), every one of which a unit-local
 * definition reads.
 */
export const admittedUnit = (
	definition: InferredQuery,
	stored: StoredUnit,
	relations: ReadonlyMap<string, TheoryRelation>
): Admitted => {
	const [first, ...rest] = storedReads(definition, relations, new Set(stored.references))
	if (first === undefined) {
		defect("a stored relation's definition, which reads a stored relation")
	}
	const read: NonEmptyReadonlyArray<HolderRelation> = [first, ...rest]
	const found = unitWalk(definition, stored.unit, "stored", relations)
	if (found instanceof NotLocal) {
		defect("a stored relation's definition unit-local at its admitted unit")
	}
	return Object.freeze({ kind: "admitted", definition, stored, relations, found, read })
}

/** The ordinary and stored derived relations a query matches, filters by or marks the existence of (`scalarHeads`), at
 * any depth, sorted by name, each once
 * (HolderRelation), but those of `references`, which it reads by reference (ir/unit.ts StoredUnit `references`). */
const storedReads = (
	query: InferredQuery,
	relations: ReadonlyMap<string, TheoryRelation>,
	references: ReadonlySet<string>
): ReadonlyArray<HolderRelation> => {
	const names = new Set<string>()
	const inSource = (s: InferredSource): void => {
		if (s.kind === "relation") {
			names.add(s.name)
		} else if (s.kind === "query" || s.kind === "step") {
			inQuery(s.query)
		}
	}
	const inExpr = (e: InferredExpr): void => {
		if (e.kind === "absent" || e.kind === "exists") {
			inSource(e.source)
			return
		}
		for (const c of exprChildren(e)) {
			inExpr(c.term)
		}
	}
	const inRule = (r: InferredRule): void => {
		for (const m of r.matches) {
			inSource(m.source)
		}
		for (const e of [...r.where, ...scalarHeads(r)]) {
			inExpr(e)
		}
	}
	const inStage = (st: InferredStage): void => {
		switch (st.kind) {
			case "rules":
				st.arms.forEach(inRule)
				return
			case "union":
				inStage(st.input)
				st.arms.forEach(inRule)
				return
			case "named":
			case "attach":
			case "order":
			case "take":
			case "approx":
				inStage(st.input)
				return
			case "recursive":
				st.recursive.base.forEach(inRule)
				st.recursive.rec.forEach(inRule)
				return
		}
	}
	const inQuery = (q: InferredQuery): void => inStage(q.stage)
	inQuery(query)
	return [...names]
		.filter((name) => !references.has(name))
		.toSorted(compareStrings)
		.flatMap((name): ReadonlyArray<HolderRelation> => {
			const r = relations.get(name)
			if (r?.kind === "relation") {
				return [r]
			}
			return r?.kind === "stored" && r.unit.kind === "unit"
				? [
						{
							kind: "relation",
							name: r.name,
							primary: r.primary,
							mutable: false
						}
					]
				: []
		})
}

/**
 * A relation a query reads that may hold its unit, as unit-locality reads it (`storedReads`): an ordinary relation, or a
 * stored derived relation, immutable, whose rows only the judge's phase A deletes and inserts, so none changes in place
 * and its primary key leads with its unit's fields (analysis/theory/theory.ts storedRelationOf).
 */
type HolderRelation = Pick<RelationInfo, "kind" | "name" | "mutable"> & {
	readonly primary: PrimaryKeyShape
}
