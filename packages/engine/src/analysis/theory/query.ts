import { appendAll, sameOrder } from "@bjornpagen/grizzle-text/base/array"
import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	extendNonEmpty,
	flatMapNonEmpty,
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import { TupleSet } from "@bjornpagen/grizzle-text/base/tuple-map"
import { refuseAnalysis } from "#compiler/analysis/fail.ts"
import { refuseNamed } from "#compiler/analysis/theory/build.ts"
import {
	type ColumnTypes,
	equal,
	isBare,
	type LeafRewrite,
	mapBindings,
	mapLeaves,
	mapScalarHead,
	renamedColumns,
	typedAs,
	varRef,
	varsOf
} from "#compiler/analysis/theory/leaves.ts"
import type { FieldContainment, RegionFacts } from "#compiler/analysis/theory/unit.ts"
import {
	canonicalEquals,
	encode,
	ownedText,
	refuseWith,
	withoutSourceLocs
} from "#compiler/core/canonical.ts"
import type {
	DefinitionObstacle,
	ForeignRead,
	UnderivedBy,
	UnreadSource,
	UnitRemedy
} from "#compiler/core/causes.ts"
import type { ColumnIdent, StoredRelationName } from "#compiler/core/ids.ts"
import type { SourceLoc } from "#compiler/core/loc.ts"
import { compareStrings } from "#compiler/core/order.ts"
import { isList, isRecord, mapRecord } from "#compiler/core/record.ts"
import type { Refused } from "#compiler/core/refusals.ts"
import type {
	CompareOp,
	ImportDesc,
	Inferred,
	InferredBindings,
	InferredExpr,
	InferredHead,
	InferredMatch,
	InferredQuery,
	InferredRule,
	InferredSource,
	InferredStage,
	Located,
	SelectionDesc,
	TermDesc,
	TransitionKind,
	VarDesc
} from "#compiler/ir/desc.ts"
import {
	callsOf,
	connectiveExpr,
	exprChildren,
	mapExpr,
	refusalCondition,
	stepField,
	termText
} from "#compiler/ir/desc.ts"
import { type ClockHead, type Instants, sameHead, scopeOrder } from "#compiler/ir/instant.ts"
import type { LawField, TheoryRelation } from "#compiler/ir/law.ts"
import type { DeltaSide } from "#compiler/ir/rel.ts"
import type { Unit } from "#compiler/ir/unit.ts"
import { compatible, sameCarrier } from "#compiler/scalar/compute/types.ts"
import { type GuardedTerm, guardedTerm, naturalType } from "#compiler/scalar/natural.ts"
import type { OwnedTransitionLaw } from "#compiler/schema/own.ts"

/**
 * Rules over queries: a rule whose side reads a derived relation, judged on its definition, live.
 *
 * A side over a derived relation is its definition's facts projected onto the side's terms. The definition is read
 * live, one arm for each of its rules (`liveArms`), each joining stored and closed relations by equalities, selecting
 * by conditions over its variables and projecting onto heading terms: the select-project-join queries a rule's side
 * may be. A derived relation or imported query it matches is inlined where its definition is one rule, joined to the
 * arm, and stays one match where it has several (`DefinedMatch`), a union of its arms, never distributed into an arm
 * for each choice of one of its rules. Each negation of such an arm, alone as a filter or inside a conjunction that is
 * one, is read the same way: it negates the arms of a stored or closed relation, of a query or of a derived relation,
 * each an arm of its own that may negate in turn (`Negation`). A variant's arm it matches or negates holds no fact of
 * its own: it is the conditions it is over its value (`armConditions`), its tag the arm's and each field bound its
 * value's field, as a plain field's comparisons are. A rule of a definition that aggregates is one grouped
 * match (`GroupedMatch`), read where the law's binding holds its groups inside one unit and refused where they range
 * units (`refuseAggregatesAcrossUnits`). A definition that recurses, orders or takes, approximates, attaches or nests a stage, or
 * negates a query that does, is refused (UnsupportedLawFamily), naming what it does.
 *
 * Every side of such a rule, a side over a stored relation among them, is read as arms (`SideArm`) by its probes
 * (`probe`), which the judge runs at COMMIT over the rows a transaction wrote, the side its facts meet read by arm, so each probe reads the rows of the keys its write reaches and never the
 * whole side (`readAs`). The rule's violation query (`violationQuery`), which the migration that adds the rule runs
 * over the rows it finds, reads each side whole, as its declared source, each definition a query of its own. Each is a
 * query description the checker reads as any query is, so grizzle's own query compiler types and lowers it. A relation a negated arm matches is read with the
 * negation's polarity, composed through every negation it stands under (`Polarity`): under one, a row it gains
 * withdraws the facts of the side that negates it and a row it loses brings them back; under two, a row it gains
 * withdraws a fact of the arm that negates it and so brings back the side's facts that arm withdrew, and so on, each
 * negation flipping it once more.
 */

/**
 * A match in an arm, its bindings over the arm's variables: of a stored or closed relation (`StoredMatch`), of the
 * groups an aggregating rule folds (`GroupedMatch`), or of a definition of several rules (`DefinedMatch`).
 */
export type ArmMatch = StoredMatch | GroupedMatch | DefinedMatch

/**
 * A match an arm reads at a polarity (Polarity): a stored or closed relation's, or an aggregating rule's groups'. A
 * match of a definition reads what its arms read (`readsAt`).
 */
type ReadMatch = StoredMatch | GroupedMatch

/** A match of a stored or closed relation, binding its fields. */
export interface StoredMatch {
	readonly kind: "stored"
	readonly relation: string
	readonly bindings: InferredBindings
	readonly loc: SourceLoc
}

/**
 * A match of an aggregating rule's facts, one per group (`Groups`), binding its head fields. No row of what it folds
 * is a fact of it: a row its body gains or loses changes its group's fact, the old fact lost and the new one gained,
 * so a write of any relation its body reads touches it both ways, its gained facts its touched groups as they stand
 * at COMMIT and its lost ones those groups at any folded value (`matchTouches`).
 */
export interface GroupedMatch {
	readonly kind: "grouped"
	readonly groups: Groups
	readonly bindings: InferredBindings
	readonly loc: SourceLoc
}

/**
 * A match of a derived relation or an imported query whose definition has several rules, kept whole: its facts are
 * those of any of its arms (`arms`), each closed, its variables its own, as a negated definition's are (Negation), at
 * the heading fields it binds (`bindings`). `source` is the definition as a query reads it live, which a probe meets
 * the match as. Inlined, the arm would be distributed into one arm for each rule of the definition, each spelling
 * every other match again, and a rule over several such definitions, or over a chain of them each matching the one
 * below, into the product of their widths; kept whole, what a write touches of it is what the write moves of the
 * definition (`movedOf`), read once for every match and negation of it (`matchTouches`), and a probe of a write of
 * another of its arm's matches reads it as it stands at the keys the written rows hold (`definitionsKeyed`).
 */
export interface DefinedMatch {
	readonly kind: "defined"
	readonly source: DefinitionSource
	readonly arms: NonEmptyReadonlyArray<LiveArm>
	readonly bindings: InferredBindings
	readonly loc: SourceLoc
}

/** A derived relation's definition or an imported query, as a query reads it live (`LiveReading`), as rules (`rulesOf`). */
type DefinitionSource = Extract<InferredSource, { readonly kind: "query" }>

/**
 * What an aggregating rule folds: the rule read live, a query of its own that a probe reads its groups through; its
 * group fields, the head fields no aggregate derives, at whose values it holds one fact, a fold of the body's facts
 * there (check/checker.ts: a Group keyed by the non-aggregate head terms); and its body, the rule without its folds,
 * as live arms each deriving the group fields, whose facts a write touches.
 */
export interface Groups {
	readonly query: InferredQuery
	readonly keys: ReadonlyArray<string>
	readonly body: NonEmptyReadonlyArray<LiveArm>
}

/**
 * A conjunctive arm: its variables, its matches (ArmMatch), its conditions over the variables, and the fact it derives,
 * a term per heading field.
 */
export interface ConjunctiveArm {
	readonly vars: ReadonlyArray<VarDesc>
	readonly matches: NonEmptyReadonlyArray<ArmMatch>
	readonly where: ReadonlyArray<InferredExpr>
	readonly head: Readonly<Record<string, InferredExpr>>
}

/**
 * A negation in an arm: that no fact of what it negates agrees with `bindings`, a term of the negating arm for each
 * heading field the negation binds. `source` is what it negates as a query reads it live (`LiveReading`): a stored or
 * closed relation by its name, or a derived relation's definition or an imported query, as declared. `arms` are its
 * arms, each closed, its variables its own, each negating in turn, an Active of the sittings no ending and no standing
 * invalidation names, a standing invalidation being one no reinstatement names; an anti-join of one stored or closed
 * relation is the arm of its one match, which negates nothing. A probe reads the arms one by one (`movedOf`), since NOT
 * EXISTS over a union is the conjunction of NOT EXISTS over each arm; a query states the negation once (`absentsOf`).
 */
export interface Negation {
	readonly source: NegatedSource
	readonly bindings: InferredBindings
	readonly arms: NonEmptyReadonlyArray<LiveArm>
}

/** What a negation negates, as a query reads it: a stored or closed relation by its name, or a definition live. */
type NegatedSource = Extract<InferredSource, { readonly kind: "relation" }> | DefinitionSource

/** One arm of a definition: a conjunctive arm, and the negations each of which withdraws the facts it agrees with. */
export interface LiveArm extends ConjunctiveArm {
	readonly negated: ReadonlyArray<Negation>
}

/** One arm of a rule's side: a live arm with the side's selection among its conditions, and the side's terms. */
export interface SideArm extends LiveArm {
	readonly terms: NonEmptyReadonlyArray<InferredExpr>
}

/**
 * A side of a rule over a query as its statement declares it: its relation, stored or derived, its terms and selection,
 * and its relation's heading, every field a fact of it holds, in its order, which a key's and a check's violation reads
 * whole and its statement's stem reads its selection's fields in (spelling.ts spelledRuleSide).
 */
export interface LawSide {
	readonly relation: string
	readonly terms: NonEmptyReadonlyArray<TermDesc>
	readonly selection: SelectionDesc
	readonly heading: NonEmptyReadonlyArray<string>
}

/** A side of a rule over a query as its probes read it: its declaration, and its arms (`SideArm`). */
export interface RuleSide extends LawSide {
	readonly arms: NonEmptyReadonlyArray<SideArm>
}

/** A rule over a query's law over sides `S`: a containment, a key over a side, or a row check over a relation's facts. */
export type RuleLaw<S> =
	| { readonly kind: "contained"; readonly from: S; readonly to: S }
	| { readonly kind: "key"; readonly side: S }
	| {
			readonly kind: "check"
			readonly name: string
			readonly predicate: InferredExpr
			/** The derived relation's facts: a side of every fact, its terms every heading field. */
			readonly side: S
	  }

/**
 * A rule at least one of whose sides reads a derived relation, judged at COMMIT by the rule judge (physical/ddl/rules.ts)
 * by the one strategy its kind states, chosen when the schema compiles (analysis/theory/unit.ts): a rule every relation
 * of whose violation sits in one sealed declared unit whole, its violation read once over each unit a transaction
 * founded, whose rows are all that transaction's own (`WholeRule`); any other by its probes of the facts each row a
 * transaction wrote touches (`ProbedRule`), so what a judge reads follows the rows written, never a unit that grows
 * across transactions.
 */
export type QueryRule = ProbedRule | WholeRule | TransitionRule

/**
 * A law over a transition of an open relation (schema/own.ts OwnedTransitionLaw) no write's compilation discharges, judged
 * at COMMIT by the rule judge over the call's net change: empty(name, T) of entered(R) or step(R), check(name, T, φ),
 * key(on(T, t…)) and contained(on(T, t…), target). Its violation (`judged`) reads each transition it reads as the
 * primary key partition of its relation's netted deltas (`transitionRows`), and a relation target as the call leaves
 * it. A row of a transition exists only where the call wrote its relation, so only that relation's writes can break it:
 * its judge captures both sides of each transition's relation, every field of its heading (`sides`), so its images are
 * whole rows and its netted deltas R1 minus R0 and R0 minus R1 exactly (physical/ddl/deltas.ts), whatever else reads it.
 */
export interface TransitionRule {
	readonly kind: "transition"
	readonly law: OwnedTransitionLaw
	/** The relation of each transition it reads, once, its subject's first: the table its refusal names. */
	readonly relations: NonEmptyReadonlyArray<string>
	/** Every relation its violation reads: each transition's relation, then a relation target's, each once. */
	readonly reads: NonEmptyReadonlyArray<string>
	/** Both sides of each transition's relation, every field of its heading. */
	readonly sides: NonEmptyReadonlyArray<RegionSide>
	/** Its violation over the call's net change, which the judge runs at COMMIT. */
	readonly judged: InferredQuery
}

/** A relation whose transition a law reads (`transitionRows`): its name, its primary key's fields and its others. */
export interface TransitionRelation {
	readonly name: string
	readonly key: NonEmptyReadonlyArray<string>
	readonly others: ReadonlyArray<string>
}

/** The variable a transition's rows bind field `field` of the call's state `at` to (`transitionRows`). */
const transitionVar = (at: "new" | "old", field: string): string => `${at}.${field}`

/**
 * The rows of the transition `kind` of `r`, the primary key partition of its netted deltas, `added` (R1 minus R0) and
 * `removed` (R0 minus R1), whose images are whole rows (TransitionRule `sides`), so a key holds one row on each side at
 * most: entered(R), an added row at a key no removed row holds; exited(R), a removed row at a key no added row holds;
 * step(R), an added row and the removed row at its key, which differ, the key once and every other field f as
 * old_<f> and new_<f> (ir/desc.ts transitionFields).
 */
export const transitionRows = (
	kind: TransitionKind,
	r: TransitionRelation,
	loc: SourceLoc
): InferredQuery => {
	const delta = (side: ProbeSide): InferredSource => ({ kind: "delta", side, relation: r.name })
	const fields = [...r.key, ...r.others]
	const bound = (at: "new" | "old", names: ReadonlyArray<string>) =>
		Object.fromEntries(names.map((f) => [f, varRef(transitionVar(at, f))] as const))
	const vars = (at: "new" | "old", names: ReadonlyArray<string>): ReadonlyArray<VarDesc> =>
		names.map((f) => ({ id: transitionVar(at, f), origin: undefined, loc }))
	const alone = (side: ProbeSide, other: ProbeSide): InferredRule =>
		ruleDesc(
			vars("new", fields),
			[{ source: delta(side), bindings: bound("new", fields), loc }],
			[{ kind: "absent", source: delta(other), bindings: bound("new", r.key) }],
			bound("new", fields),
			loc
		)
	switch (kind) {
		case "entered":
			return queryOf([alone("added", "removed")], loc)
		case "exited":
			return queryOf([alone("removed", "added")], loc)
		case "step":
			return queryOf(
				[
					ruleDesc(
						[...vars("new", fields), ...vars("old", r.others)],
						[
							{ source: delta("added"), bindings: bound("new", fields), loc },
							{
								source: delta("removed"),
								bindings: { ...bound("new", r.key), ...bound("old", r.others) },
								loc
							}
						],
						[],
						Object.fromEntries([
							...r.key.map((f) => [f, varRef(transitionVar("new", f))] as const),
							...r.others.flatMap((f) => [
								[stepField("old", f), varRef(transitionVar("old", f))] as const,
								[stepField("new", f), varRef(transitionVar("new", f))] as const
							])
						]),
						loc
					)
				],
				loc
			)
	}
}

/**
 * The declared unit that holds a rule's occurrences at a write's key, which the borrow rules read
 * (analysis/isolation/facts.ts LawHolding): `unit`, where the rule is unit-local (analysis/theory/unit.ts ruleUnit) and
 * every relation it reads sits in that one declared unit, whose key leads the rule's unit, so every occurrence of a
 * witness through a written row is a row of that unit at the written row's key, which the write borrows exclusively;
 * `none` otherwise. Decided by the unit analysis alone, whichever strategy judges the rule.
 */
export type RuleHeld = { readonly kind: "unit"; readonly unit: string } | { readonly kind: "none" }

/** The law a rule over a query states, whichever strategy judges it: its identity is the law's alone. */
export const lawOfRule = (rule: ProbedRule | WholeRule): RuleLaw<LawSide> => {
	switch (rule.kind) {
		case "contained":
		case "key":
		case "check":
			return rule
		case "whole":
			return rule.law
	}
}

/**
 * A rule the judge's probes judge, each reading the facts that break it about the rows a write touched (`probe`), its
 * sides read as their arms, and the declared unit that holds its occurrences (`held`): every rule but one over sealed
 * units alone (WholeRule), unit-local or not.
 */
export type ProbedRule = RuleLaw<RuleSide> & { readonly held: RuleHeld }

/**
 * A unit-local rule (analysis/theory/unit.ts) every relation of whose violation sits in one sealed declared unit
 * (analysis/theory/frozen.ts foundedAt), leading its key with that unit's key, which every rule of its violation query
 * joins on, so every fact of its violation lies within one unit, whose rows are all inserted by the one transaction
 * that founds it and changed by none after. The judge reads its violation query, the one the migration that adds it
 * runs, over the units a transaction wrote (`judged`), once, never row by row: the units it reads are the ones the
 * transaction founded, every row of which it wrote, so the read is bounded by the rows written. A unit that grows
 * across transactions holds no whole rule: its rules are probed (ProbedRule).
 */
export interface WholeRule {
	readonly kind: "whole"
	readonly law: RuleLaw<LawSide>
	/** Each occurrence of a stored relation its violation query reads, in the order the query reads them. */
	readonly reads: NonEmptyReadonlyArray<RelationRead>
	readonly unit: Unit
	/**
	 * The sealed declared unit every relation it reads sits in, whose key leads its unit (unit.ts membershipOf), decided
	 * once where the rule is: every occurrence of a witness through a written row is a row of that unit at the written
	 * row's key, which the borrow rules read (analysis/isolation/facts.ts LawHolding).
	 */
	readonly sealed: { readonly kind: "unit"; readonly unit: string }
	/** The violation query restricted to the units a transaction wrote (unit.ts restrictToUnits): what the judge runs. */
	readonly judged: InferredQuery
	/**
	 * Each side of a holder its region reads (unit.ts regionOf), with the columns its occurrences there bind: what the
	 * judge captures of the holder's writes, so a side no occurrence's rule reads, a closed holder's rows removed or the
	 * rows a witness proves open no fact (unit.ts proofsOf), is captured by no rule.
	 */
	readonly sides: ReadonlyArray<RegionSide>
	/**
	 * The violation query itself: the rule's check over every row, which the migration that adds the rule runs, the judge
	 * of the transaction that writes every row, whose units are every unit, so no region restricts it. Navigated as the
	 * judge navigates its statements (physical/ddl/rules.ts), it reads each relation by a lookup from the rows its first
	 * read delivers, once, where read per unit it ran a step for every unit of the installation.
	 */
	readonly everyRow: InferredQuery
}

/** A side of a holder a whole rule's region reads (WholeRule `sides`), and the columns its occurrences there bind. */
export interface RegionSide {
	readonly relation: string
	readonly side: ProbeSide
	readonly columns: NonEmptyReadonlyArray<string>
}

/**
 * One occurrence of a stored relation in a whole rule's violation query, and the columns it binds: positive where a
 * row it gains can add a violation (a match), negative where a row it loses can (a match under a negation), and both
 * where either can (a match an aggregate reads, which a row added or removed changes alike), its polarity composed
 * through every negation and aggregate it stands under.
 */
export interface RelationRead {
	readonly relation: string
	readonly polarity: Yields
	readonly columns: ReadonlyArray<string>
}

/**
 * Where a live definition is read: each derived relation's definition by name, undefined for a stored or closed one, and
 * the descriptor each column of a definition, or of a query it imports, is delivered at.
 */
export interface LiveEnv {
	readonly definition: (relation: string) => InferredQuery | undefined
	/**
	 * The descriptor each column of `query`, read as a definition of `relation`, is delivered at, as the checker types
	 * it: the inferred field's own (schema/field-desc.ts fieldDescOf), a computed numeric's among them, which a
	 * bare head literal of the column is typed by, so the literal stands wherever a term of the column does.
	 */
	readonly columnType: (relation: string, query: InferredQuery, loc: SourceLoc) => ColumnTypes
	/** How an aggregating rule a definition reads is read live, its groups' query (Groups `query`). */
	readonly live: LiveReading
	readonly loc: SourceLoc
}

/**
 * What each kind of node reads beyond a definition's own row, by itself: a negation below a disjunction, a negation or a
 * scalar expression, where it is no filter of the rule (check/scan.ts splitWhere), a parameter, a parent's column or a
 * VALUE; any other kind reads nothing beyond the row but through its children (`children`).
 */
const foreignReads: { readonly [K in InferredExpr["kind"]]: ForeignRead | "children" } = {
	absent: "absent",
	exists: "exists",
	param: "param",
	parent: "parent",
	value: "value",
	var: "children",
	field: "children",
	literal: "children",
	compute: "children",
	cast: "children",
	base: "children",
	retype: "children",
	guarded: "children",
	cond: "children",
	cases: "children",
	variant: "children",
	when: "children",
	compare: "children",
	between: "children",
	in: "children",
	and: "children",
	or: "children",
	not: "children",
	allen: "children",
	pointIn: "children",
	call: "children",
	closedAt: "children",
	closedRow: "children",
	closedHas: "children"
}

/** What an expression reads beyond a definition's own row (foreignReads), the first in description order, if any. */
const foreignLeaf = (e: InferredExpr): ForeignRead | undefined => {
	const own = foreignReads[e.kind]
	return own === "children"
		? exprChildren(e).reduce<ForeignRead | undefined>(
				(found, c) => found ?? foreignLeaf(c.term),
				undefined
			)
		: own
}

/** Whether a filter holds a negation as a filter of its rule: it is one, or a conjunction one of whose conjuncts does. */
const holdsNegation = (e: InferredExpr): boolean =>
	e.kind === "absent" || (e.kind === "and" && e.args.some(holdsNegation))

/**
 * A rule's filter as the filters of its conjunction: a conjunction that holds a negation its conjuncts, each so, and any
 * other filter itself, so a negation inside a conjunction is a filter of the rule as one standing alone is
 * (check/scan.ts splitWhere).
 */
const filtersOf = (e: InferredExpr): ReadonlyArray<InferredExpr> =>
	e.kind === "and" && holdsNegation(e) ? e.args.flatMap(filtersOf) : [e]

/** A conjunctive arm joined to terms of another (`joined`): its variables left, its matches and its conditions. */
interface Joined {
	readonly vars: ReadonlyArray<VarDesc>
	readonly matches: NonEmptyReadonlyArray<ArmMatch>
	readonly where: ReadonlyArray<InferredExpr>
	/** The leaves of the arm's variables the bindings replaced, which every expression over them reads through. */
	readonly leaves: LeafRewrite
}

/**
 * A conjunctive arm joined to terms of another through `bindings`, a term for each heading field of the arm it binds:
 * each heading field's variable that no earlier binding replaced is replaced by the term binding it, a bare literal
 * aside, and every other binding is an equality beside the arm's conditions. `missing` refuses a binding of a field the
 * arm derives none of.
 */
const joined = (
	arm: ConjunctiveArm,
	bindings: InferredBindings,
	missing: (field: string) => never
): Joined => {
	const local = new Set(arm.vars.map((v) => v.id))
	const replaced = new Map<string, InferredExpr>()
	const extra: Array<InferredExpr> = []
	const leaves: LeafRewrite = { var: (id) => replaced.get(id), field: () => undefined }
	for (const [field, e] of Object.entries(bindings)) {
		const head = arm.head[field] ?? missing(field)
		const h = mapLeaves(head, leaves)
		if (h.kind === "var" && local.has(h.var) && !replaced.has(h.var) && !isBare(e)) {
			replaced.set(h.var, e)
		} else {
			extra.push(equal(e, h))
		}
	}
	return {
		vars: arm.vars.filter((v) => !replaced.has(v.id)),
		matches: mapNonEmpty(arm.matches, (m) => ({ ...m, bindings: mapBindings(m.bindings, leaves) })),
		where: [...arm.where.map((w) => mapLeaves(w, leaves)), ...extra],
		leaves
	}
}

/** Negated arms with their bindings read through `leaves`. */
const negatedThrough = (
	negated: ReadonlyArray<Negation>,
	leaves: LeafRewrite
): ReadonlyArray<Negation> =>
	negated.map((n) => ({ ...n, bindings: mapBindings(n.bindings, leaves) }))

/** An arm still being flattened: no match yet is the arm of a rule that matched only derived relations so far. */
interface PartialArm {
	readonly vars: ReadonlyArray<VarDesc>
	readonly matches: ReadonlyArray<ArmMatch>
	readonly where: ReadonlyArray<InferredExpr>
	readonly head: Readonly<Record<string, InferredExpr>>
	readonly negated: ReadonlyArray<Negation>
}

/**
 * A variable no match of `p` binds that an equality of its conditions defines: `name`, equal to `term`, a term over
 * variables the matches bind or a constant.
 */
interface Definition {
	readonly name: string
	readonly term: InferredExpr
	readonly at: number
}

/** The first definition among `p`'s conditions of a variable no match binds (Definition), or none. */
const definitionIn = (p: PartialArm): Definition | undefined => {
	const bound = boundVars(p.matches)
	const defines = (v: InferredExpr, term: InferredExpr, at: number): Definition | undefined =>
		v.kind === "var" &&
		!bound.has(v.var) &&
		[...varsOf(term, new Set())].every((id) => bound.has(id))
			? { name: v.var, term, at }
			: undefined
	for (const [at, w] of p.where.entries()) {
		if (w.kind === "compare" && w.op === "eq") {
			const found = defines(w.left, w.right, at) ?? defines(w.right, w.left, at)
			if (found !== undefined) {
				return found
			}
		}
	}
	return undefined
}

/**
 * `p` with every variable no match binds but an equality of its conditions defines replaced by the term it equals, and
 * that equality dropped: inlining a derived relation equates the variable a match binds to a column with the column's
 * head, which is that term where the head is a literal or computed term, so the variable is the term and every variable
 * left in the arm is one a match binds.
 */
const definedArm = (p: PartialArm): PartialArm => {
	const d = definitionIn(p)
	if (d === undefined) {
		return p
	}
	const leaves: LeafRewrite = {
		var: (id) => (id === d.name ? d.term : undefined),
		field: () => undefined
	}
	return definedArm({
		vars: p.vars.filter((v) => v.id !== d.name),
		matches: p.matches.map((m) => ({ ...m, bindings: mapBindings(m.bindings, leaves) })),
		where: p.where.flatMap((w, at) => (at === d.at ? [] : [mapLeaves(w, leaves)])),
		head: mapBindings(p.head, leaves),
		negated: negatedThrough(p.negated, leaves)
	})
}

/** Whether a rule's head folds the facts of its body: some head term aggregates. */
const folds = (head: InferredRule["head"]): boolean =>
	Object.values(head).some((h) => h.kind === "aggregate")

/** A rule's head without its aggregates: its group fields, at whose values it holds one fact. */
const groupFields = (head: InferredRule["head"]): Readonly<Record<string, InferredHead>> =>
	Object.fromEntries(Object.entries(head).filter(([, h]) => h.kind !== "aggregate"))

/**
 * A rule whose head holds a relational existence as a value, `flag: r.exists(S, bindings)`, read as the rules of its two
 * truths (`#rule`): one matching S at the bindings, its flag true, and one negating S there, its flag false. For every
 * binding of the rule's body exactly one holds, so the two derive the rule's facts exactly, a set: a match of S that
 * binds S's other fields to variables no head term reads derives each fact once whatever S holds beside it. So a probe
 * reads the flag as it reads any match and negation, a write of S moving each fact at the bindings from one truth to
 * the other, where a rule that held the existence as a value could only be read over its unit whole. Each existence
 * head term splits in turn; an existence inside a larger head term, or one a filter reads below a disjunction or a
 * scalar expression, stays a foreign read (`foreignReads`).
 */
const existenceRules = (rule: InferredRule): ReadonlyArray<InferredRule> => {
	const found = Object.entries(rule.head).find(([, term]) => term.kind === "exists")
	if (found === undefined) {
		return [rule]
	}
	const [field, term] = found
	if (term.kind !== "exists") {
		return defect("an existence head term")
	}
	const truth = (value: boolean): InferredRule["head"] => ({
		...rule.head,
		[field]: { kind: "literal", value }
	})
	return [
		...existenceRules({
			...rule,
			matches: [...rule.matches, { source: term.source, bindings: term.bindings, loc: rule.loc }],
			head: truth(true)
		}),
		...existenceRules({
			...rule,
			where: [...rule.where, { kind: "absent", source: term.source, bindings: term.bindings }],
			head: truth(false)
		})
	]
}

/** Flattens definitions, each inlined definition's variables under a fresh prefix of its own. */
/**
 * Whether a definition a rule matches `reads` times stays one match of the arm (DefinedMatch) rather than inlined: one
 * of several rules, whose inlining distributes the arm into one arm for each; or one of one rule that joins, matched
 * more than once, whose inlining spells its matches again at each read, so a chain of such definitions each matching
 * the one below `u` times is an arm of `u` to the depth matches, each a probe's occurrence. A definition read once, or
 * one that reads one relation alone, is inlined, as navigation inlines such an import (analysis/theory/navigate.ts
 * sharedImports).
 */
const keptWhole = (inlined: Inlined, reads: number): boolean =>
	inlined.arms.length > 1 || (reads > 1 && inlined.arms[0].matches.length > 1)

/** The identity a rule's matches of one source share (Flattener `kept`): a relation by its name, a query as the one object. */
const sourceKey = (source: InferredSource): unknown =>
	source.kind === "relation" ? source.name : source.kind === "query" ? source.query : source

class Flattener {
	readonly env: LiveEnv
	#next = 0

	constructor(env: LiveEnv) {
		this.env = env
	}

	#refuse(relation: string, definition: DefinitionObstacle): never {
		return refuseWith({
			_tag: "UnsupportedLawFamily",
			at: this.env.loc,
			capability: { kind: "derivedRule", relation, definition }
		})
	}

	/** Refuses a read beyond the definition's own row. */
	#foreign(relation: string, read: ForeignRead): never {
		return this.#refuse(relation, { kind: "foreign", read })
	}

	/** Refuses a source the definition matches or negates (`verb`) that no live reading holds. */
	#unread(relation: string, verb: "matches" | "negates", source: UnreadSource): never {
		return this.#refuse(relation, { kind: "source", verb, source })
	}

	/** Refuses a definition of a kind the types name too: one that aggregates, orders, recurses, searches or nests. */
	#refuseKind(refusal: Refused): never {
		return refuseNamed(this.env.loc, refusal)
	}

	/**
	 * The arms of `query`, a definition of `relation`, flattened, each bare head literal typed at its column's descriptor
	 * (LiveEnv.columnType), which the checker reads `query` for on the first such literal alone.
	 */
	arms(relation: string, query: InferredQuery): NonEmptyReadonlyArray<LiveArm> {
		let read: ColumnTypes | undefined
		const columns: ColumnTypes = (column) => {
			read ??= this.env.columnType(relation, query, this.env.loc)
			return read(column)
		}
		const arms = this.#stage(relation, query.stage, columns)
		if (!isNonEmpty(arms)) {
			return this.#refuse(relation, { kind: "noFact" })
		}
		return arms
	}

	#stage(relation: string, stage: InferredStage, columns: ColumnTypes): ReadonlyArray<LiveArm> {
		switch (stage.kind) {
			case "rules":
				return stage.arms.flatMap((r) => this.#rule(relation, r, columns))
			case "union":
				return [
					...this.#stage(relation, stage.input, columns),
					...stage.arms.flatMap((r) => this.#rule(relation, r, columns))
				]
			case "named":
				return this.#stage(relation, stage.input, columns)
			case "recursive":
				return this.#refuseKind(
					"a rule reads a recursion only where every relation it reads sits in one sealed declared unit, every match of it within one unit and every step carrying the unit from self into its head, so the founding write that writes the unit reads it whole: declare the unit sealed (unit.sealed) where one transaction founds its rows"
				)
			case "attach":
				return this.#refuseKind(
					"a rule reads a derived relation whose definition joins, selects and projects: this one attaches a nested query"
				)
			case "order":
			case "take":
				return this.#refuseKind(
					"a rule reads a derived relation whose definition joins, selects and projects: this one orders and takes"
				)
			case "approx":
				return this.#refuseKind(
					"a rule reads a derived relation whose definition joins, selects and projects: this one approximates a search"
				)
		}
	}

	/**
	 * One rule's arms: its own, every derived relation and imported query it matches inlined, each bare head literal typed
	 * at its column (`columns`).
	 */
	#rule(relation: string, rule: InferredRule, columns: ColumnTypes): ReadonlyArray<LiveArm> {
		if (rule.interiors.length > 0) {
			return this.#refuse(relation, { kind: "nests" })
		}
		if (rule.attach.length > 0) {
			return this.#refuseKind(
				"a rule reads a derived relation whose definition joins, selects and projects: this one attaches a nested query"
			)
		}
		return folds(rule.head)
			? [this.#groupedArm(relation, rule, groupFields(rule.head), columns)]
			: existenceRules(rule).flatMap((r) => this.#conjunctive(relation, r, columns))
	}

	/**
	 * The arm of an aggregating rule's facts: one grouped match (GroupedMatch) binding each head field to a variable of
	 * its own, its head those variables, as the arm of a stored relation's one match is (`#relationArm`). The match holds
	 * the rule read live, its group fields, the head fields `plain` derives, and its body's arms, the rule with `plain`
	 * for its head, each flattened as any rule is, so a body that matches a derived relation, negates or aggregates in
	 * turn is read as it would be anywhere.
	 */
	#groupedArm(
		relation: string,
		rule: InferredRule,
		plain: Readonly<Record<string, InferredHead>>,
		columns: ColumnTypes
	): LiveArm {
		const [first, ...rest] = this.#conjunctive(relation, { ...rule, head: plain }, columns)
		if (first === undefined) {
			return this.#refuse(relation, { kind: "noFact" })
		}
		const prefix = `q${this.#next++}.`
		const bound = Object.fromEntries(
			Object.keys(rule.head).map((f) => [f, varRef(`${prefix}${f}`)] as const)
		)
		return {
			vars: Object.keys(rule.head).map((f) => ({
				id: `${prefix}${f}`,
				origin: undefined,
				loc: rule.loc
			})),
			matches: [
				{
					kind: "grouped",
					groups: {
						query: this.env.live.rule(rule),
						keys: Object.keys(plain),
						body: [first, ...rest]
					},
					bindings: bound,
					loc: rule.loc
				}
			],
			where: [],
			head: bound,
			negated: []
		}
	}

	/**
	 * The arms of a rule whose head folds nothing (`#rule`): one, each definition of one rule it matches joined in
	 * (`#merged`) and each of several a match of its own (`#defined`), never distributed into an arm for each choice of
	 * one of its rules.
	 */
	#conjunctive(relation: string, rule: InferredRule, columns: ColumnTypes): ReadonlyArray<LiveArm> {
		const prefix = `q${this.#next++}.`
		const rename = (id: string): string => `${prefix}${id}`
		const leaves: LeafRewrite = { var: (id) => varRef(rename(id)), field: () => undefined }
		const head: Record<string, InferredExpr> = {}
		for (const [name, term] of Object.entries(rule.head)) {
			const t = this.#headTerm(relation, term)
			head[name] = mapLeaves(isBare(t) ? typedAs(t, columns(name)) : t, leaves)
		}
		const where: Array<InferredExpr> = []
		const negated: Array<Negation> = []
		for (const w of rule.where.flatMap(filtersOf)) {
			if (w.kind === "absent") {
				const filtered = this.#negated(relation, w, leaves, rule.loc)
				appendAll(negated, filtered.negated)
				appendAll(where, filtered.where)
				continue
			}
			const foreign = foreignLeaf(w)
			if (foreign !== undefined) {
				return this.#foreign(relation, foreign)
			}
			where.push(mapLeaves(w, leaves))
		}
		let partials: ReadonlyArray<PartialArm> = [
			{
				vars: rule.vars.map((v) => ({ ...v, id: rename(v.id) })),
				matches: [],
				where,
				head,
				negated
			}
		]
		const reads = new Map<unknown, number>()
		for (const match of rule.matches) {
			const key = sourceKey(match.source)
			reads.set(key, (reads.get(key) ?? 0) + 1)
		}
		for (const match of rule.matches) {
			const bindings = mapBindings(match.bindings, leaves)
			for (const e of Object.values(match.bindings)) {
				const foreign = foreignLeaf(e)
				if (foreign !== undefined) {
					return this.#foreign(relation, foreign)
				}
			}
			const matched = this.#source(relation, match.source, "matches")
			switch (matched.kind) {
				case "stored":
					partials = partials.map((p) => ({
						...p,
						matches: [
							...p.matches,
							{ kind: "stored", relation: matched.stored, bindings, loc: match.loc }
						]
					}))
					break
				case "arm": {
					const conditions = armConditions(matched, leaves, bindings)
					partials = partials.map((p) => ({ ...p, where: [...p.where, ...conditions] }))
					break
				}
				case "inlined":
					partials = keptWhole(matched, reads.get(sourceKey(match.source)) ?? 0)
						? partials.map((p) => ({
								...p,
								matches: [...p.matches, this.#defined(relation, matched, bindings, match.loc)]
							}))
						: partials.flatMap((p) =>
								matched.arms.map((arm) => this.#merged(relation, p, arm, bindings))
							)
			}
		}
		return partials.map((partial) => {
			const p = definedArm(partial)
			const [first, ...rest] = p.matches
			if (first === undefined) {
				return this.#refuse(relation, { kind: "unmatched" })
			}
			return { ...p, matches: [first, ...rest] }
		})
	}

	/**
	 * The partial arm `p` with the inlined arm `arm` joined in, through the bindings `bindings` of the match that inlined
	 * it: each heading field the match binds to an expression of `p` equals that expression, an inlined variable bound
	 * there replaced by it (`joined`), and the inlined arm's negations read through the same replacement.
	 */
	#merged(relation: string, p: PartialArm, arm: LiveArm, bindings: InferredBindings): PartialArm {
		const j = joined(arm, bindings, (field) =>
			this.#refuse(relation, { kind: "underived", field, by: { kind: "matched" } })
		)
		return {
			vars: [...p.vars, ...j.vars],
			matches: [...p.matches, ...j.matches],
			where: [...p.where, ...j.where],
			head: p.head,
			negated: [...p.negated, ...negatedThrough(arm.negated, j.leaves)]
		}
	}

	/**
	 * The match of `inlined`, a definition of several rules, kept whole (DefinedMatch) at the bindings `bindings` of the
	 * match that reads it, each field it binds one every arm of the definition derives.
	 */
	#defined(
		relation: string,
		inlined: Inlined,
		bindings: InferredBindings,
		loc: SourceLoc
	): DefinedMatch {
		this.#derived(relation, inlined.arms, bindings, { kind: "matched" })
		return { kind: "defined", source: inlined.source, arms: inlined.arms, bindings, loc }
	}

	/** Refuses a field of `bindings` some arm of `arms`, the definition `by` names, derives none of. */
	#derived(
		relation: string,
		arms: NonEmptyReadonlyArray<LiveArm>,
		bindings: InferredBindings,
		by: UnderivedBy
	): void {
		for (const arm of arms) {
			for (const field of Object.keys(bindings)) {
				if (arm.head[field] === undefined) {
					this.#refuse(relation, { kind: "underived", field, by })
				}
			}
		}
	}

	/**
	 * The negation `w` in a rule of `relation`'s definition, its bindings read through the rule's `leaves`, its source read
	 * live: of a stored or closed relation, the one arm of its one match; of a derived relation or a query, each arm of its
	 * definition, each with every negation of its own, which a probe reads with the polarity flipped once more
	 * (`Polarity`); of a variant's arm, which holds no fact of its own, the condition that its conditions over its value
	 * do not all hold (`armConditions`), among the rule's.
	 */
	#negated(
		relation: string,
		w: Extract<InferredExpr, { readonly kind: "absent" }>,
		leaves: LeafRewrite,
		loc: SourceLoc
	): Filtered {
		for (const e of Object.values(w.bindings)) {
			const foreign = foreignLeaf(e)
			if (foreign !== undefined) {
				return this.#foreign(relation, foreign)
			}
		}
		const bindings = mapBindings(w.bindings, leaves)
		const source = this.#source(relation, w.source, "negates")
		switch (source.kind) {
			case "stored":
				return {
					negated: [
						{
							source: { kind: "relation", name: source.stored },
							bindings,
							arms: [this.#relationArm(source.stored, Object.keys(bindings), loc)]
						}
					],
					where: []
				}
			case "arm":
				return {
					negated: [],
					where: [
						{
							kind: "not",
							arg: connectiveExpr("and", armConditions(source, leaves, bindings))
						}
					]
				}
			case "inlined": {
				this.#derived(relation, source.arms, bindings, {
					kind: "negated",
					of:
						w.source.kind === "relation"
							? { kind: "relation", relation: w.source.name }
							: { kind: "query" }
				})
				return { negated: [{ source: source.source, bindings, arms: source.arms }], where: [] }
			}
		}
	}

	/** The arm of one match of the stored or closed relation `relation`, binding each of `fields` to a variable it derives. */
	#relationArm(relation: string, fields: ReadonlyArray<string>, loc: SourceLoc): LiveArm {
		const prefix = `q${this.#next++}.`
		const bound = Object.fromEntries(fields.map((f) => [f, varRef(`${prefix}${f}`)] as const))
		return {
			vars: fields.map((f) => ({ id: `${prefix}${f}`, origin: { relation, field: f }, loc })),
			matches: [{ kind: "stored", relation, bindings: bound, loc }],
			where: [],
			head: bound,
			negated: []
		}
	}

	/** A head term of a rule that folds nothing: an aggregating rule is its own arm (`#groupedArm`). */
	#headTerm(relation: string, term: InferredHead): InferredExpr {
		if (term.kind === "aggregate") {
			defect("a rule that folds is read as its groups, never as a conjunctive arm")
		}
		if (term.kind === "producer") {
			return this.#refuseKind(
				"a rule reads a derived relation whose definition joins, selects and projects: this one produces ranges"
			)
		}
		const foreign = foreignLeaf(term)
		return foreign === undefined ? term : this.#foreign(relation, foreign)
	}

	/**
	 * What a source the definition matches or negates (`verb`) is to an arm: a stored or closed relation, which the arm
	 * reads itself, an imported query whose canonical relation is stored among them, by its name (`storedSource`), as a
	 * live reading reads it; a derived relation's definition or an imported query that binds no parameter, live
	 * (Inlined); or a variant's arm, a function of its value, which holds no fact of its own (ArmRead).
	 */
	#source(relation: string, source: InferredSource, verb: "matches" | "negates"): Matched {
		const stored = storedSource(source, this.env.live.stored)
		if (stored !== undefined) {
			return { kind: "stored", stored }
		}
		switch (source.kind) {
			case "relation": {
				const definition = this.env.definition(source.name)
				return definition === undefined
					? { kind: "stored", stored: source.name }
					: this.#inlined(source.name, definition)
			}
			case "query":
				if (Object.keys(source.bind).length > 0) {
					return this.#unread(relation, verb, { kind: "boundQuery" })
				}
				return this.#inlined(relation, inPlace(source, this.env.live.stored).query)
			case "step":
				return this.#unread(relation, verb, { kind: "step" })
			case "param":
				return this.#unread(relation, verb, { kind: "param" })
			case "context":
				return this.#unread(relation, verb, { kind: "context" })
			case "call":
			case "callField":
				return this.#unread(relation, verb, { kind: "call" })
			case "split":
				return this.#unread(relation, verb, { kind: "split" })
			case "series":
				return this.#unread(relation, verb, { kind: "series" })
			case "interior":
			case "self":
			case "delta":
			case "row":
				return this.#unread(relation, verb, { kind: "other", source: source.kind })
			case "arm": {
				const foreign = foreignLeaf(source.value)
				return foreign === undefined
					? { kind: "arm", value: source.value, handle: source.handle }
					: this.#foreign(relation, foreign)
			}
		}
	}

	/**
	 * `query`, the definition of `relation` or an imported query, as a match or a negation reads it (Inlined): read live,
	 * as rules (`rulesOf`), and its arms.
	 */
	#inlined(relation: string, query: InferredQuery): Inlined {
		return {
			kind: "inlined",
			source: { kind: "query", query: rulesOf(this.env.live.query(query)), bind: {} },
			arms: this.arms(relation, query)
		}
	}
}

/**
 * What a match's source is to an arm (Flattener.#source): a stored or closed relation, a definition (Inlined), or a
 * variant's arm (ArmRead).
 */
type Matched = { readonly kind: "stored"; readonly stored: string } | Inlined | ArmRead

/**
 * A variant's arm a definition matches or negates, V.arm(value, handle): no fact of its own but a function of `value`, a
 * term of the rule's scope, one fact of the arm's fields where the value's tag is the arm and none where it is another.
 * So it is the conditions it is over its value (`armConditions`), as a plain field's comparisons are, which every law
 * family reads, a unit-local one or not.
 */
interface ArmRead {
	readonly kind: "arm"
	readonly value: InferredExpr
	readonly handle: string
}

/**
 * The conditions a match of the arm `arm` at `bindings` is, its value read through the rule's `leaves`: the value's tag
 * is the arm's, `V.tag(value) = handle`, and each field the match binds equals the value's field of that arm,
 * `term = V.field(value, handle, field)`, which the tag's equality beside it guards. A variable no other match binds is
 * defined by its equality and replaced by the field (`definedArm`), so it reads the value's field wherever the rule
 * reads it; a negation's are the condition that these do not all hold (Flattener.#negated).
 */
const armConditions = (
	arm: ArmRead,
	leaves: LeafRewrite,
	bindings: InferredBindings
): NonEmptyReadonlyArray<InferredExpr> => {
	const value = mapLeaves(arm.value, leaves)
	return [
		equal(
			{ kind: "variant", op: { kind: "tag" }, args: [value] },
			{ kind: "literal", value: arm.handle }
		),
		...Object.entries(bindings).map(([field, term]) =>
			equal(term, {
				kind: "variant",
				op: { kind: "field", handle: arm.handle, field },
				args: [value]
			})
		)
	]
}

/**
 * What a relational filter of a rule is to its arm (Flattener.#negated): the negations it adds, each read by its probes
 * at the polarity flipped, and the conditions it adds among the rule's, a negated arm's.
 */
interface Filtered {
	readonly negated: ReadonlyArray<Negation>
	readonly where: ReadonlyArray<InferredExpr>
}

/**
 * A definition a rule matches or negates, a derived relation's or an imported query's: the query a query reads it as,
 * live (DefinitionSource), and its arms.
 */
interface Inlined {
	readonly kind: "inlined"
	readonly source: DefinitionSource
	readonly arms: NonEmptyReadonlyArray<LiveArm>
}

/** The live arms of the derived relation `relation`, whose definition is `query`. */
export const liveArms = (
	relation: string,
	query: InferredQuery,
	env: LiveEnv
): NonEmptyReadonlyArray<LiveArm> => new Flattener(env).arms(relation, query)

/**
 * The heading of a derived relation's definition, `relation`'s: the fields its first rule derives, every rule of a
 * definition deriving one heading (schema/own.ts admits no other), and a recursion's its declared row, which every arm
 * of it delivers exactly (check/recursion/scan.ts).
 */
export const headingOf = (
	relation: string,
	query: InferredQuery,
	loc: SourceLoc
): NonEmptyReadonlyArray<string> => {
	const fieldsOf = (stage: InferredStage): ReadonlyArray<string> => {
		switch (stage.kind) {
			case "rules":
				return Object.keys(stage.arms[0].head)
			case "union":
			case "named":
			case "attach":
			case "order":
			case "take":
			case "approx":
				return fieldsOf(stage.input)
			case "recursive":
				return Object.keys(stage.recursive.row)
		}
	}
	const [field, ...fields] = fieldsOf(query.stage)
	return field === undefined
		? refuseAnalysis(loc, { kind: "definitionFields", relation })
		: [field, ...fields]
}

/** A rule's side's term as a row expression: a field, or pred of a natural, the one type a side's pred reads. */
const sideTerm = (term: TermDesc): GuardedTerm => guardedTerm(term, naturalType)

/**
 * A term of a side as its probes read it: a declared term over a field of its relation (ir/desc.ts TermDesc), or one of
 * the relation's law columns, a value grizzle stores beside its fields (a family's successor ‹s›, a counted family's
 * index ‹i› or its predecessor ‹p›), by the identifier it is installed as (`column`), which a probe binds as it binds a
 * field, under that name, defined on every row the side reads (`storedSideArm`).
 */
export type ProbedTerm = TermDesc | { readonly kind: "column"; readonly column: ColumnIdent }

/** The name a stored match binds a probed term's value at: its field's, or its law column's identifier. */
const probedName = (term: ProbedTerm): string => (term.kind === "column" ? term.column : term.field)

/** A probed term's value and its guard (`GuardedTerm`): a law column's value at its binding, under no guard; a declared
 * term's (`sideTerm`). */
const probedTerm = (term: ProbedTerm): GuardedTerm =>
	term.kind === "column"
		? { guard: [], term: { kind: "field", field: term.column } }
		: sideTerm(term)

/**
 * The arms of a side over the derived relation whose live arms are `arms`: each arm with the side's selection, its
 * conjuncts over the heading read at the arm's head, among its conditions, each term's guard (pred(x) above zero)
 * beside them, and its terms read at the arm's head.
 */
export const derivedSideArms = (
	arms: NonEmptyReadonlyArray<LiveArm>,
	terms: NonEmptyReadonlyArray<TermDesc>,
	selection: SelectionDesc,
	loc: SourceLoc
): NonEmptyReadonlyArray<SideArm> =>
	mapNonEmpty(arms, (arm) => {
		const leaves: LeafRewrite = {
			var: () => undefined,
			field: (f) => arm.head[f] ?? refuseAnalysis(loc, { kind: "sideField", field: f })
		}
		const guarded = mapNonEmpty(terms, sideTerm)
		return {
			...arm,
			where: [
				...arm.where,
				...selection.conjuncts.map((c) => mapLeaves(c, leaves)),
				...guarded.flatMap((g) => g.guard.map((x) => mapLeaves(x, leaves)))
			],
			terms: mapNonEmpty(guarded, (g) => mapLeaves(g.term, leaves))
		}
	})

/**
 * Whether `seeds` hold a term of `arm` at one value: a variable they hold, each with every variable an equality of its
 * conditions sets equal to a held one or to a term that reads no variable, or a term that reads no variable.
 */
const heldBy = (
	arm: ConjunctiveArm,
	seeds: ReadonlySet<string>
): ((e: InferredExpr) => boolean) => {
	const held = new Set(seeds)
	const holds = (e: InferredExpr): boolean =>
		e.kind === "var" ? held.has(e.var) : varsOf(e, new Set()).size === 0
	let grew = true
	while (grew) {
		grew = false
		for (const w of arm.where) {
			if (w.kind !== "compare" || w.op !== "eq") {
				continue
			}
			for (const [v, term] of [
				[w.left, w.right],
				[w.right, w.left]
			] as const) {
				if (v.kind === "var" && !held.has(v.var) && holds(term)) {
					held.add(v.var)
					grew = true
				}
			}
		}
	}
	return holds
}

/** A stored relation an aggregating rule's body matches whose unit's fields its groups leave free. */
interface FreeUnit {
	readonly relation: string
	readonly fields: NonEmptyReadonlyArray<string>
}

/**
 * The first stored relation `arm` matches, at any depth of the definitions and aggregates it matches, whose unit's
 * fields (`unitOf`, none for a relation in no declared unit) some binding leaves unheld by `seeds` (`heldBy`): a
 * match of it binding one of them to a variable the seeds do not hold, or not binding it at all, reads its rows across
 * the unit's values. A definition's or an aggregate's arm is read at the variables its heading's fields hold where the
 * match binds them to a held term.
 */
const freeUnitIn = (
	arm: ConjunctiveArm,
	seeds: ReadonlySet<string>,
	unitOf: (relation: string) => ReadonlyArray<string>
): FreeUnit | undefined => {
	const holds = heldBy(arm, seeds)
	for (const m of arm.matches) {
		if (m.kind === "stored") {
			const [first, ...rest] = unitOf(m.relation)
			if (first !== undefined) {
				const fields: NonEmptyReadonlyArray<string> = [first, ...rest]
				const bound = (f: string): boolean => {
					const e = m.bindings[f]
					return e !== undefined && holds(e)
				}
				if (!fields.every(bound)) {
					return { relation: m.relation, fields }
				}
			}
			continue
		}
		const fields = m.kind === "defined" ? Object.keys(m.bindings) : m.groups.keys
		for (const inner of m.kind === "defined" ? m.arms : m.groups.body) {
			const found = freeUnitIn(inner, innerSeeds(m.bindings, fields, inner, holds), unitOf)
			if (found !== undefined) {
				return found
			}
		}
	}
	return undefined
}

/**
 * The variables of `inner`, an arm a match or a negation reads, that its outer arm's held terms hold: each heading field
 * of `fields` the match binds to a term `holds` holds, at the variable the arm's head stands there.
 */
const innerSeeds = (
	bindings: InferredBindings,
	fields: ReadonlyArray<string>,
	inner: ConjunctiveArm,
	holds: (e: InferredExpr) => boolean
): ReadonlySet<string> =>
	new Set(
		fields.flatMap((f) => {
			const outer = bindings[f]
			const head = inner.head[f]
			return outer !== undefined && holds(outer) && head?.kind === "var" ? [head.var] : []
		})
	)

/** An aggregating rule a law reads whose body's unit (`FreeUnit`) its binding leaves free (`aggregateUnitFree`). */
interface FreeAggregate {
	readonly grouped: GroupedMatch
	readonly body: LiveArm
	readonly free: FreeUnit
}

/**
 * The first aggregating rule `arm` reads, at any depth of its matches, definitions, negations and aggregates' bodies,
 * whose body leaves a stored relation's unit fields free (`freeUnitIn`) at the group fields `seeds` hold, through every
 * binding between: a probe at those seeds folds again every group of the body there, across the units.
 */
const aggregateUnitFree = (
	arm: LiveArm,
	seeds: ReadonlySet<string>,
	unitOf: (relation: string) => ReadonlyArray<string>
): FreeAggregate | undefined => {
	const holds = heldBy(arm, seeds)
	/** The first aggregate an arm of `arms`, read at the heading fields `bindings` binds, reads so. */
	const within = (
		bindings: InferredBindings,
		arms: ReadonlyArray<LiveArm>
	): FreeAggregate | undefined => {
		for (const inner of arms) {
			const found = aggregateUnitFree(
				inner,
				innerSeeds(bindings, Object.keys(bindings), inner, holds),
				unitOf
			)
			if (found !== undefined) {
				return found
			}
		}
		return undefined
	}
	for (const m of arm.matches) {
		switch (m.kind) {
			case "stored":
				break
			case "grouped":
				for (const body of m.groups.body) {
					const at = innerSeeds(m.bindings, m.groups.keys, body, holds)
					const free = freeUnitIn(body, at, unitOf)
					const found =
						free === undefined ? aggregateUnitFree(body, at, unitOf) : { grouped: m, body, free }
					if (found !== undefined) {
						return found
					}
				}
				break
			case "defined": {
				const found = within(m.bindings, m.arms)
				if (found !== undefined) {
					return found
				}
			}
		}
	}
	for (const n of arm.negated) {
		const found = within(n.bindings, n.arms)
		if (found !== undefined) {
			return found
		}
	}
	return undefined
}

/**
 * Refuses a rule judged by its probes (`ProbedRule`) whose side over `relation`, read as `arms` at its terms `terms`,
 * reads an aggregating rule at a binding that leaves free the unit fields (`unitOf`: a relation's declared unit's
 * fields, schema/own.ts unitOf, none for a relation in no declared unit) of a stored relation its body matches
 * (`aggregateUnitFree`): a law over an aggregate is judged within a unit or refused. Each probe of the side reads its
 * facts at the terms the rows a write touched bind, and a fact of an aggregate is its group's fold, so a probe at a
 * binding whose groups range the units folds again every row of every group there, its work growing with the units
 * however few rows the write wrote, where a write's law checks are O(k log n) probes for the k facts it moves. Either
 * the groups themselves range the units, and the remedy is to group within a unit, adding the unit's fields to the
 * grouping; or the groups lie inside one unit and the law's terms leave it free, metis's key over a count of each
 * learner's sessions of an item at the item alone, and the remedy is to bind the unit's fields in the law. A binding
 * that holds them reads groups inside one unit, which bounds each re-fold as a unit-local rule's read of its unit is
 * bounded, and stays. No consumer's law reads an aggregate (metis, qti-pie and edullm at 2026-11-26), and an aggregate a
 * workload query reads is untouched.
 *
 * Storage is needed only for these, which are refused. A law over a derived relation that aggregates nothing, read at a
 * binding that leaves its unit free, is judged by keyed probe chains from that binding, each step a lookup of the index
 * its binding requests, so it is O(k log n) for the k facts at the binding, live or stored, with no storage of its own: the consumers' 19 such
 * laws (metis's PartByBase, AwardDemanded and Submitted, qti-pie's ledger and pantry value containments), each shape
 * measured beside 2,048 units and more (test/pg/laws/unit-free.test.ts). A native constraint in place of their judge
 * would gain a constant factor, no ceiling.
 *
 * Were a consumer to need a law over an aggregate across units, its construction is a stored fact, never a re-fold:
 * the aggregating rule stored as a holding of its own (ir/unit.ts StoredHolding `groups`, beside `unit` and
 * `installation`), a table keyed by its group fields holding its folds and a hidden count n of its body's facts, a group
 * of none deleted; kept by a counted upkeep (analysis/theory/upkeep.ts, physical/ddl/rules.ts upkeepBlock, phase A after
 * its body's) over its body's exact net delta, the captured sides of the one relation it matches or, where it joins or
 * negates, of its body stored first as a derived relation keyed by its body's key (FoldOverProjection keys every body
 * fact), `INSERT ... SELECT g, sum(±1), sum(±x) ... GROUP BY g ON CONFLICT (g) DO UPDATE SET n = t.n + excluded.n, ...`
 * and a DELETE of the touched groups whose n is 0, one probe and one upsert a touched group; count and sum so kept,
 * mean read as their quotient, min and max only over closed bodies (monotone: LEAST and GREATEST on gain; a closed
 * holder loses rows only to a migration's data step, which fills the table again) and refused over open ones, which no
 * write keeps in O(1) under deletes. The law then reads the table at each touched group by an index of its binding, a
 * probe PostgreSQL prices at a few tuples whatever the statistics. A group's row is a serialization point across
 * units, which the upsert's row lock orders at READ COMMITTED (the borrow rules would admit the holding by that lock,
 * never a unit's borrow).
 */
export const refuseAggregatesAcrossUnits = (
	relation: string,
	terms: NonEmptyReadonlyArray<TermDesc>,
	arms: ReadonlyArray<LiveArm>,
	unitOf: (relation: string) => ReadonlyArray<string>,
	loc: SourceLoc
): void => {
	for (const arm of arms) {
		const bound = new Set(
			terms.flatMap((t) => {
				const head = arm.head[t.field]
				return head?.kind === "var" ? [head.var] : []
			})
		)
		const found = aggregateUnitFree(arm, bound, unitOf)
		if (found === undefined) {
			continue
		}
		const keys = found.grouped.groups.keys
		const groups = new Set(
			keys.flatMap((k) => {
				const head = found.body.head[k]
				return head?.kind === "var" ? [head.var] : []
			})
		)
		const crossing = freeUnitIn(found.body, groups, unitOf)
		const across = (
			unit: { readonly relation: string; readonly fields: ReadonlyArray<string> },
			remedy: UnitRemedy
		): never =>
			refuseWith({
				_tag: "UnsupportedLawFamily",
				at: loc,
				capability: {
					kind: "aggregateAcrossUnits",
					relation,
					grouping: keys,
					unit: { relation: unit.relation, fields: unit.fields },
					remedy
				}
			})
		if (crossing !== undefined) {
			across(crossing, { kind: "groupWithinUnit" })
		}
		across(found.free, { kind: "bindUnit", terms: terms.map(termText) })
	}
}

/** The fields a selection's conjunct reads. */
const fieldsOf = (e: InferredExpr, into: Set<string>): Set<string> => {
	mapLeaves(e, {
		var: () => undefined,
		field: (f) => {
			into.add(f)
			return undefined
		}
	})
	return into
}

/**
 * The one arm of a side over the stored or closed relation `relation`: a match binding each field the side reads,
 * its terms and its selection's, to a variable of its own, `prefix` keeping the arm's variables apart from another
 * side's.
 */
export const storedSideArm = (
	relation: string,
	terms: NonEmptyReadonlyArray<ProbedTerm>,
	selection: SelectionDesc,
	prefix: string,
	loc: SourceLoc
): SideArm => {
	const r = sideReading({ kind: "relation", relation }, terms, selection, [], prefix, loc)
	return {
		vars: r.vars,
		matches: [{ kind: "stored", relation, bindings: r.bindings, loc }],
		where: r.where,
		head: r.bindings,
		negated: [],
		terms: r.terms
	}
}

/**
 * How one match of `relation` reads a side: each field its terms, its selection and `also` read bound to a variable of
 * its own under `prefix` (`bindings`, by the field's name), its selection and its terms' guards over those variables,
 * and its terms (`storedSideArm`, `wholeSide`).
 */
interface SideReading {
	readonly vars: ReadonlyArray<VarDesc>
	readonly bindings: Readonly<Record<string, InferredExpr>>
	readonly where: ReadonlyArray<InferredExpr>
	readonly terms: NonEmptyReadonlyArray<InferredExpr>
}

/**
 * What names a side's variables after a relation (`sideReading`): a stored relation, whose fields each variable is the
 * origin of, or a transition's rows (TransitionRule), which name none.
 */
export type SideOrigin =
	| { readonly kind: "relation"; readonly relation: string }
	| { readonly kind: "transition" }

const sideReading = (
	origin: SideOrigin,
	terms: NonEmptyReadonlyArray<ProbedTerm>,
	selection: SelectionDesc,
	also: ReadonlyArray<string>,
	prefix: string,
	loc: SourceLoc
): SideReading => {
	const read = new Set<string>([...terms.map(probedName), ...also])
	for (const c of selection.conjuncts) {
		fieldsOf(c, read)
	}
	const fields = [...read].toSorted(compareStrings)
	const id = (f: string): string => `${prefix}${f}`
	const leaves: LeafRewrite = { var: () => undefined, field: (f) => varRef(id(f)) }
	const guarded = mapNonEmpty(terms, probedTerm)
	return {
		vars: fields.map((f) => ({
			id: id(f),
			origin: origin.kind === "relation" ? { relation: origin.relation, field: f } : undefined,
			loc
		})),
		bindings: Object.fromEntries(fields.map((f) => [f, varRef(id(f))] as const)),
		where: [
			...selection.conjuncts.map((c) => mapLeaves(c, leaves)),
			...guarded.flatMap((g) => g.guard.map((x) => mapLeaves(x, leaves)))
		],
		terms: mapNonEmpty(guarded, (g) => mapLeaves(g.term, leaves))
	}
}

/**
 * How an arm reads a relation it matches, composed through every negation the match stands under: `positive`, a match
 * of the arm itself or one under an even count of negations, where a row the relation gains can add a fact of the arm;
 * `negative`, one under an odd count, where a row it loses can.
 */
type Polarity = "positive" | "negative"

/** The polarity a negation turns `p` into. */
const flipped = (p: Polarity): Polarity => (p === "positive" ? "negative" : "positive")

/** What an arm reads (`readsAt`): its matches and its negations, an arm's or an alternative's (Alternative). */
interface ArmReads {
	readonly matches: ReadonlyArray<ArmMatch>
	readonly negated: ReadonlyArray<Negation>
}

/**
 * The matches an arm reads at `polarity` (Polarity), at any depth: its own matches positively, a definition it matches
 * by what each of its arms reads at the same polarity (DefinedMatch), and its negations' (`scopedReadsAt`, its scopes
 * dropped).
 */
const readsAt = (arm: ArmReads, polarity: Polarity): ReadonlyArray<ReadMatch> =>
	scopedReadsAt(arm, 0, polarity, new Scopes()).matches.map((m) => m.match)

/**
 * The stored and closed relations a match reads: a stored or closed relation's itself, and an aggregating rule's every
 * one its body reads, at any depth and either polarity, a row any of them gains or loses changing a group's fact.
 */
const storedOf = (m: ReadMatch): ReadonlyArray<StoredMatch> => {
	switch (m.kind) {
		case "stored":
			return [m]
		case "grouped":
			return m.groups.body.flatMap((arm) =>
				[...readsAt(arm, "positive"), ...readsAt(arm, "negative")].flatMap(storedOf)
			)
	}
}

/** Every match an arm reads, at any depth and either polarity. */
const everyRead = (arm: ArmReads): ReadonlyArray<ReadMatch> => [
	...readsAt(arm, "positive"),
	...readsAt(arm, "negative")
]

/**
 * The stored relations a rule reads, sorted, each once: a probed rule's by a match of its arms or inside a negated arm,
 * at any depth, an aggregating rule's body among them, a whole rule's every occurrence its violation query reads.
 */
export const ruleReads = (rule: QueryRule): ReadonlySet<string> => {
	switch (rule.kind) {
		case "contained":
		case "key":
		case "check":
			return new Set(
				[...breakingArms(rule), ...targetArms(rule)]
					.flatMap((a) =>
						everyRead(a)
							.flatMap(storedOf)
							.map((m) => m.relation)
					)
					.toSorted(compareStrings)
			)
		case "whole":
			return new Set(rule.reads.map((r) => r.relation).toSorted(compareStrings))
		case "transition":
			return new Set(rule.reads.toSorted(compareStrings))
	}
}

/** The arms of a rule's breaking side: a containment's source, a key's side, a check's relation's facts. */
const breakingArms = (rule: ProbedRule): NonEmptyReadonlyArray<SideArm> => {
	switch (rule.kind) {
		case "contained":
			return rule.from.arms
		case "key":
		case "check":
			return rule.side.arms
	}
}

/** The arms a rule's facts are withdrawn from: a containment's target's; a key and a check withdraw none. */
const targetArms = (rule: ProbedRule): ReadonlyArray<SideArm> =>
	rule.kind === "contained" ? rule.to.arms : []

/** The name of a rule's i-th pair, or of its i-th key term, in the queries the rule is written in. */
const termName = (i: number): string => `t${i}`

/** The name a key's query gives a heading field, apart from every term's. */
const headName = (field: string): string => `f_${field}`

/** The fresh variable a key's other fact holds a heading field in. */
const otherId = (field: string): string => `other.${field}`

/** The name a key's grouped read gives the count of the side's facts at a key, apart from every term's. */
const factsName = "facts"

/** The fresh variable a key's violation reads its i-th key term in. */
const keyId = (i: number): string => `key.${i}`

/** The fresh variable a key's violation reads the count of the side's facts at a key in. */
const factsId = "key.facts"

/** The fresh variable a lost tuple's probe reads an unbound term in. */
const wildcardId = (i: number): string => `wild.${i}`

/** An imported query of rules, binding no parameter. */
const imported = (arms: NonEmptyReadonlyArray<InferredRule>, loc: SourceLoc): InferredSource => ({
	kind: "query",
	query: queryOf(arms, loc),
	bind: {}
})

export const queryOf = (
	arms: NonEmptyReadonlyArray<InferredRule>,
	loc: SourceLoc
): InferredQuery => ({
	stage: { kind: "rules", arms, loc }
})

/**
 * A match as a query reads it: a stored or closed relation by its name, an aggregating rule's groups as its query, a
 * definition of several rules as the definition, live.
 */
const matchDesc = (m: ArmMatch): InferredMatch => ({
	source: sourceOf(m),
	bindings: m.bindings,
	loc: m.loc
})

/** What a match reads (`matchDesc`). */
const sourceOf = (m: ArmMatch): InferredSource => {
	switch (m.kind) {
		case "stored":
			return { kind: "relation", name: m.relation }
		case "grouped":
			return { kind: "query", query: m.groups.query, bind: {} }
		case "defined":
			return m.source
	}
}

export const ruleDesc = (
	vars: ReadonlyArray<VarDesc>,
	matches: ReadonlyArray<InferredMatch>,
	where: ReadonlyArray<InferredExpr>,
	head: Readonly<Record<string, InferredHead>>,
	loc: SourceLoc
): InferredRule => ({ vars, matches, where, head, interiors: [], attach: [], loc })

const termHead = (terms: ReadonlyArray<InferredExpr>): Readonly<Record<string, InferredExpr>> =>
	Object.fromEntries(terms.map((t, i) => [termName(i), t] as const))

/**
 * The negation `n` as an anti-join of one stored or closed relation, where its arm is that relation's facts as they are:
 * one match, no condition and no negation, each column it binds bound to a variable of its own, and a head that renames those
 * variables. Its bindings are then the negation's composed through the arm's, each heading field's term bound to the
 * column the field renames, and a column the head does not carry stays unbound, as an anti-join of the relation reads
 * it. Undefined for any other arm.
 */
const relationAbsent = (
	arm: LiveArm,
	negation: InferredBindings
): Extract<InferredExpr, { readonly kind: "absent" }> | undefined => {
	const [match, ...more] = arm.matches
	if (
		match.kind !== "stored" ||
		more.length > 0 ||
		arm.where.length > 0 ||
		arm.negated.length > 0
	) {
		return undefined
	}
	const renamed = renamedColumns(match.bindings, arm.head)
	if (renamed === undefined) {
		return undefined
	}
	const bindings: Record<string, InferredExpr> = {}
	for (const [field, term] of Object.entries(negation)) {
		const column = renamed.get(field)
		if (column === undefined || bindings[column] !== undefined) {
			return undefined
		}
		bindings[column] = term
	}
	return { kind: "absent", source: { kind: "relation", name: match.relation }, bindings }
}

/**
 * That no fact of what a negation negates agrees with its bindings, as a query states it. Of one arm: an anti-join of
 * the one relation the arm reads as it is (`relationAbsent`), a negation of a stored or closed relation among them, as
 * its definition states it, else of the arm read as an imported query, its own negations among its conditions
 * (`conditionsOf`). Of several: one anti-join of its source as declared, read live, which navigation reads arm by arm,
 * each arm keyed by the negating row's terms (analysis/theory/navigate.ts Navigator `#filtered`), where an anti-join of
 * each arm spelled the arm's unfolding, a match of a union in the definition distributed into an arm per rule of the
 * union and each negation of the definition spelled again in each: a negation of a definition that matches a union and
 * negates in turn grew as the product of the unions' widths at every depth.
 */
const absentsOf = (n: Negation, loc: SourceLoc): ReadonlyArray<InferredExpr> =>
	n.arms.length > 1
		? [{ kind: "absent", source: n.source, bindings: n.bindings }]
		: n.arms.map(
				(arm) =>
					relationAbsent(arm, n.bindings) ?? {
						kind: "absent",
						source: imported([armRule(arm, arm.head, loc)], loc),
						bindings: n.bindings
					}
			)

/** An arm's conditions as a query states them: its own, then an anti-join of each of its negations. */
const conditionsOf = (
	arm: Pick<LiveArm, "where" | "negated">,
	loc: SourceLoc
): ReadonlyArray<InferredExpr> => [...arm.where, ...arm.negated.flatMap((n) => absentsOf(n, loc))]

/** The rule an arm states, deriving `head`: its variables, its matches, and its conditions (`conditionsOf`). */
const armRule = (
	arm: Pick<LiveArm, "vars" | "where" | "negated"> & { readonly matches: ReadonlyArray<ArmMatch> },
	head: Readonly<Record<string, InferredExpr>>,
	loc: SourceLoc
): InferredRule => ruleDesc(arm.vars, arm.matches.map(matchDesc), conditionsOf(arm, loc), head, loc)

/** A side's arm as a probe meets it (`readAs`): the arm's query, and the bindings that join it to the meeting terms. */
interface Met {
	readonly source: InferredSource
	readonly bindings: Readonly<Record<string, InferredExpr>>
}

/**
 * The sources a trigger's probe reads the side its breaking side's facts meet as, a containment's target or a key's
 * other fact: an imported query of each arm alone, each arm's rule delivering the row `head` gives it. A probe's facts
 * are the rows its write touched and those its chain reaches from them, and PostgreSQL reads a side at the terms such a
 * fact meets it on only where the side is one select-project-join it can join at those terms: a union, whose
 * duplicates it removes first, it builds whole before any term meets it, so a probe that met the whole side would read
 * every fact of it at every call. Read by arm, a negation of the side is one negation per arm, since no tuple of a
 * union agrees with the terms exactly when no tuple of any arm does, and a match of it is one rule per arm, since the
 * facts that agree with some tuple of a union are those that agree with some tuple of one of its arms: a probe read by
 * arm judges exactly what the whole check (`violationQuery`) does.
 *
 * Each arm is met at `terms`, the terms of the fact or tuple that meets it (`Met`), each term bound to the arm's term of
 * its pair. A probe is navigated before it is checked (physical/ddl/rules.ts compileProbe), which inlines each arm and
 * equates its head with the terms it is met at (analysis/theory/navigate.ts), each literal typed at its column, so a
 * union's arm whose literal differs from the term's is a condition of two literals of the column's type that differ:
 * the arm read alone reads none of the facts the term selects, and the union read by arm still judges what the whole
 * check does.
 */
const readAs = (
	side: RuleSide,
	terms: ReadonlyArray<InferredExpr>,
	head: (arm: SideArm) => Readonly<Record<string, InferredExpr>>,
	loc: SourceLoc
): NonEmptyReadonlyArray<Met> =>
	mapNonEmpty(side.arms, (a) => ({
		source: imported([armRule(a, head(a), loc)], loc),
		bindings: Object.fromEntries(terms.map((term, i) => [termName(i), term] as const))
	}))

/** The tuples of a side's arms met at `terms`, each term under its pair's name: what a containment's other side meets. */
const tuples = (
	side: RuleSide,
	terms: ReadonlyArray<InferredExpr>,
	loc: SourceLoc
): NonEmptyReadonlyArray<Met> => readAs(side, terms, (a) => termHead(a.terms), loc)

/** That no tuple of a side read by arm agrees with `terms`: one negation of each arm's source. */
const lacks = (
	side: RuleSide,
	terms: ReadonlyArray<InferredExpr>,
	loc: SourceLoc
): NonEmptyReadonlyArray<InferredExpr> =>
	mapNonEmpty(tuples(side, terms, loc), (met) => ({ kind: "absent", ...met }))

/**
 * The facts of a key's side met at `terms`: each its terms under their pair names and its heading fields under their
 * head names.
 */
const facts = (
	side: RuleSide,
	terms: ReadonlyArray<InferredExpr>,
	heading: ReadonlyArray<string>,
	loc: SourceLoc
): NonEmptyReadonlyArray<Met> =>
	readAs(
		side,
		terms,
		(a) => ({
			...termHead(a.terms),
			...Object.fromEntries(heading.map((f) => [headName(f), headOf(a, f, loc)] as const))
		}),
		loc
	)

const headOf = (arm: Pick<ConjunctiveArm, "head">, field: string, loc: SourceLoc): InferredExpr =>
	arm.head[field] ?? refuseAnalysis(loc, { kind: "armHeading", field })

/**
 * An arm of a rule's breaking side as a probe reads it (`rowOf`): a side's arm, or one a probe of the added side holds
 * to its region (`gainedOf`), whose matches are the arm's others, none where the arm reads that relation alone.
 */
interface ProbeArm extends Omit<SideArm, "matches"> {
	readonly matches: ReadonlyArray<ArmMatch>
}

/**
 * One row of a probe (`probeOf`): a candidate the write may break the rule at, over its region (`everyRow` for an arm
 * the check over every row reads as it stands), as a rule deriving what the rule's meeting part reads of it (`meetings`):
 * each term under its pair's name and, for a key or a check, each heading field under its head name.
 */
interface ProbeRow {
	readonly region: Region | "everyRow"
	readonly rule: InferredRule
}

/** The heading fields a rule's meeting part reads of a row beside its terms: a key's and a check's side's heading. */
const rowFields = (rule: ProbedRule): ReadonlyArray<string> =>
	rule.kind === "contained" ? [] : rule.side.heading

/** The row an arm of the rule's breaking side states over `region`: its facts as it stands, its conditions and negations among them. */
const rowOf = (
	rule: ProbedRule,
	region: Region | "everyRow",
	arm: ProbeArm,
	loc: SourceLoc
): ProbeRow => ({
	region,
	rule: armRule(arm, rowHeadOf(rule, arm, loc), loc)
})

/** What a row derives of an arm (ProbeRow): its terms under their pair names, and a key's or a check's heading fields. */
const rowHeadOf = (
	rule: ProbedRule,
	arm: Pick<SideArm, "terms" | "head">,
	loc: SourceLoc
): Readonly<Record<string, InferredExpr>> => ({
	...termHead(arm.terms),
	...Object.fromEntries(rowFields(rule).map((f) => [headName(f), headOf(arm, f, loc)] as const))
})

/**
 * What the meeting part of a probe reads its rows as (`meetings`): variables, matches and conditions that hold one row
 * each, its terms, and each heading field a key or a check reads.
 */
interface Reading {
	readonly vars: ReadonlyArray<VarDesc>
	readonly matches: ReadonlyArray<InferredMatch>
	readonly where: ReadonlyArray<InferredExpr>
	readonly terms: NonEmptyReadonlyArray<InferredExpr>
	readonly field: (field: string) => InferredExpr
}

/**
 * The rules of a probe's meeting part over its rows read as `r`, the side they meet read by arm (`readAs`): for a
 * containment, its tuples the target lacks; for a key, its facts another fact of the side agrees with on the key and
 * differs from elsewhere in the heading, a rule per arm of the side; for a check, its facts the condition refuses.
 */
const meetings = (
	rule: ProbedRule,
	r: Reading,
	loc: SourceLoc
): NonEmptyReadonlyArray<InferredRule> => {
	switch (rule.kind) {
		case "contained":
			return [
				ruleDesc(
					r.vars,
					r.matches,
					[...r.where, ...lacks(rule.to, r.terms, loc)],
					termHead(r.terms),
					loc
				)
			]
		case "key": {
			const heading = rule.side.heading
			const other = Object.fromEntries(
				heading.map((f) => [headName(f), varRef(otherId(f))] as const)
			)
			return mapNonEmpty(facts(rule.side, r.terms, heading, loc), (met) =>
				ruleDesc(
					[...r.vars, ...heading.map((f) => ({ id: otherId(f), origin: undefined, loc }))],
					[...r.matches, { source: met.source, bindings: { ...met.bindings, ...other }, loc }],
					[
						...r.where,
						connectiveExpr(
							"or",
							heading.map((f): InferredExpr => ({
								kind: "compare",
								op: "ne",
								left: r.field(f),
								right: varRef(otherId(f))
							}))
						)
					],
					termHead(r.terms),
					loc
				)
			)
		}
		case "check": {
			const leaves: LeafRewrite = { var: () => undefined, field: r.field }
			return [
				ruleDesc(
					r.vars,
					r.matches,
					[...r.where, refusalCondition(mapLeaves(rule.predicate, leaves))],
					termHead(r.terms),
					loc
				)
			]
		}
	}
}

/** `rule` read over `region` (`overRegion`), itself over every row. */
const overAny = (region: Region | "everyRow", rule: InferredRule, loc: SourceLoc): InferredRule =>
	region === "everyRow" ? rule : overRegion(region, rule, loc)

/** The fresh variable a probe's meeting part reads its rows' field `name` in (`probeOf`). */
const rowId = (name: string): string => `row.${name}`

/**
 * The probe of `rows`, the candidates a write may break the rule at: the rule's meeting part (`meetings`) read once over
 * every row, never once per candidate. A probe of one candidate reads it as the meeting part's own matches; of several,
 * the union of their rows, each over its region (`overRegion`), each row of the union the meeting part meets apart,
 * the target's negation keyed by the row's terms as before. A rule breaks at some candidate exactly when it breaks at
 * some row of their union, (∃i)(Cᵢ ∧ ¬T) being (∪ᵢ Cᵢ) ∧ ¬T, so the probe judges what one probe of each candidate did,
 * where each read the meeting part again, a containment's whole target, its derived relations unfolded, once per
 * candidate: edullm ledger's servable rule read Servable's unfolding again in each of 157 probes of Attribute's added
 * rows. A candidate whose key (`probeKey`) an earlier one holds is the same rows and is read once.
 */
const probeOf = (
	rule: ProbedRule,
	rows: NonEmptyReadonlyArray<ProbeRow>,
	loc: SourceLoc
): InferredQuery => {
	const seen = new Set<string>()
	const [first, ...rest] = rows.filter((row) => {
		const key = probeKey(overAny(row.region, row.rule, loc))
		if (seen.has(key)) {
			return false
		}
		seen.add(key)
		return true
	})
	const terms = mapNonEmpty(breakingArms(rule)[0].terms, (_, i) => termName(i))
	const fields = rowFields(rule).map(headName)
	if (first === undefined) {
		defect("a probe of no candidate")
	}
	if (!isNonEmpty(rest)) {
		const head = first.rule.head
		const term = (name: string): InferredExpr => {
			const h = head[name]
			if (h === undefined || h.kind === "aggregate" || h.kind === "producer") {
				defect(`a probe's row derives its term ${name}`)
			}
			return h
		}
		const reading: Reading = {
			vars: first.rule.vars,
			matches: first.rule.matches,
			where: first.rule.where,
			terms: mapNonEmpty(terms, term),
			field: (f) => term(headName(f))
		}
		return queryOf(
			mapNonEmpty(meetings(rule, reading, loc), (m) => overAny(first.region, m, loc)),
			loc
		)
	}
	const read = [...terms, ...fields]
	const reading: Reading = {
		vars: read.map((name) => ({ id: rowId(name), origin: undefined, loc })),
		matches: [
			{
				source: imported(
					mapNonEmpty([first, ...rest], (row) => overAny(row.region, row.rule, loc)),
					loc
				),
				bindings: Object.fromEntries(read.map((name) => [name, varRef(rowId(name))] as const)),
				loc
			}
		],
		where: [],
		terms: mapNonEmpty(terms, (name) => varRef(rowId(name))),
		field: (f) => varRef(rowId(headName(f)))
	}
	return queryOf(meetings(rule, reading, loc), loc)
}

/** `e` with the source of every negation in it read through `source`, at any depth. */
const sourcesThrough = (
	e: InferredExpr,
	source: (s: InferredSource) => InferredSource
): InferredExpr => mapExpr(e, { leaf: (x) => x, term: (x) => sourcesThrough(x, source), source })

/**
 * How a theory's violation queries read their relations live: the source each relation is read through (its
 * RelationReading), an ordinary, closed or stored derived relation by the name of the relation it is installed as, a
 * live derived relation as its definition, read live and imported as a query of its own (`liveQuery`); the stored
 * canonical relation a query imported under an empty bind map is, by its name, none where the import is live
 * (`stored`); and each query read live, once however many laws read it (`liveReading`).
 */
export interface LiveReading {
	readonly relation: (relation: string) => InferredSource
	readonly stored: StoredImports
	readonly query: (query: InferredQuery) => InferredQuery
	/** One rule of a definition as a query of its own, read live, once however many laws read it: an aggregating rule's
	 * groups (Groups `query`). */
	readonly rule: (rule: InferredRule) => InferredQuery
	/** The live derived relation whose definition, read live, is `query`, where the reading read one in its place
	 * (`relation`): what a containment stated on that relation holds of the query's rows. */
	readonly relationOf: (query: InferredQuery) => string | undefined
}

/**
 * The stored canonical relation a query imported under an empty bind map is (analysis/derived/canonical.ts), by its name,
 * where its table holds its rows; none where it is live (analysis/schema.ts CheckedSchema storedImport).
 */
export type StoredImports = (query: InferredQuery) => string | undefined

/**
 * How a reading reads a relation a definition or a law names (LiveReading `relation`): a live derived relation through
 * its definition (`live`), read live and imported as a query of its own; any other, an ordinary, closed or stored
 * derived relation, as the relation it is installed as, by that one's name (`installed`, analysis/schema.ts
 * CheckedSchema installedAs). So a second name of a stored canonical relation (analysis/derived/canonical.ts) reads its
 * canonical relation, by the name its table, its upkeep's captured deltas and its upkeep's stratum go by
 * (physical/ddl/rules.ts stratumOf), as an import of its definition does (`StoredImports`): no reading reads a stored
 * relation by a name its installation holds nothing by.
 */
export type RelationReading =
	| { readonly kind: "live"; readonly definition: InferredQuery }
	| { readonly kind: "installed"; readonly name: string }

/**
 * The stored canonical relation a source is, by its name: a query imported under an empty bind map whose canonical
 * relation is stored (`StoredImports`), which every reading reads as that relation, as it reads a stored derived
 * relation by its name; none for any other source.
 */
const storedSource = (s: InferredSource, stored: StoredImports): string | undefined =>
	s.kind === "query" && Object.keys(s.bind).length === 0 ? stored(s.query) : undefined

/**
 * `i`, an imported query a reading reads in place, its rows its definition's: never one whose canonical relation is
 * stored, which every reading reads by its name (`storedSource`), so no statement an upkeep or the judge runs spells a
 * stored relation's definition again where a definition imports it. One read in place is an internal compiler error.
 */
const inPlace = <I extends ImportDesc<Located, Inferred>>(i: I, stored: StoredImports): I => {
	const name = Object.keys(i.bind).length === 0 ? stored(i.query) : undefined
	if (name !== undefined) {
		defect(
			`stored relation ${name} read by its name wherever a definition imports it, never its definition spelled in place`
		)
	}
	return i
}

/**
 * The live reading of the relations `definition` defines (`LiveReading`), each query read live once: every law over a
 * derived relation reads the one live definition, and every query that definition imports the one live query, so the
 * judge's statements, each a navigated violation of a law, meet one query wherever they read it, its heading checked
 * once (analysis/theory/navigate.ts boundInside, physical/ddl/context.ts InstallBuilder.columns), where each law read
 * a copy of its own.
 */
export const liveReading = (
	read: (relation: string) => RelationReading,
	stored: StoredImports
): LiveReading => {
	const known = new WeakMap<InferredQuery, InferredQuery>()
	const rules = new WeakMap<InferredRule, InferredQuery>()
	const named = new WeakMap<InferredQuery, string>()
	const reading: LiveReading = {
		relation: (relation) => {
			const r = read(relation)
			switch (r.kind) {
				case "live": {
					const query = reading.query(r.definition)
					named.set(query, relation)
					return { kind: "query", query, bind: {} }
				}
				case "installed":
					return { kind: "relation", name: r.name }
			}
		},
		stored,
		query: (query) => {
			const found = known.get(query)
			if (found !== undefined) {
				return found
			}
			const live = liveQuery(query, reading)
			known.set(query, live)
			return live
		},
		rule: (rule) => {
			const found = rules.get(rule)
			if (found !== undefined) {
				return found
			}
			const live = reading.query(queryOf([rule], rule.loc))
			rules.set(rule, live)
			return live
		},
		relationOf: (query) => named.get(query)
	}
	return reading
}

/**
 * A query read live: every derived relation it matches or negates that the reading reads no table of, at any depth, in
 * every stage, interior stage, attachment and import of it, read as its own definition, live, imported (`LiveReading`),
 * every interior stage read as the closed import of its arms (`rule`), and every query it imports read so in turn. Each
 * stays a query of its own, so its rows are computed at a level of their own, joined to the level that reads them by the
 * columns that level binds; none stays a relation by its name, which a walk of the query (analysis/theory/unit.ts) would
 * read as a closed relation, the same at every state and in no unit, and the checker as a table. The query builder
 * names every derived relation by its name, whatever the installation infers of its storage (query/build/state.ts), so
 * the reading is where a definition takes its place. Converse to it, a query imported under an empty bind map whose
 * canonical relation is stored (LiveReading `stored`) is read as that relation, by its name, as a stored derived
 * relation is: a definition a stored relation's table holds is read by reference wherever it stands, its rows that
 * table's, never its definition spelled again in place, so a statement over it, a stored relation's upkeep or a law's
 * judge, is as large as its own definition whatever stands beneath it, and its upkeep runs after the one it reads
 * (physical/ddl/rules.ts stratumOf) and reads that table's captured deltas, as it reads a named one's.
 */
const liveQuery = (query: InferredQuery, live: LiveReading): InferredQuery => {
	/** A query read under a bind map, live, and each query's rows its bind map binds a relation parameter to. */
	const liveImport = <I extends ImportDesc<Located, Inferred>>(i: I): I => ({
		...i,
		query: live.query(i.query),
		bind: mapRecord(i.bind, (b) => (b.kind === "rows" ? liveImport(b) : b))
	})
	const source = (s: InferredSource): InferredSource => {
		const stored = storedSource(s, live.stored)
		if (stored !== undefined) {
			return { kind: "relation", name: stored }
		}
		switch (s.kind) {
			case "relation":
				return live.relation(s.name)
			case "query":
				return liveImport(inPlace(s, live.stored))
			case "step":
				return liveImport(s)
			case "call":
			case "callField":
				return {
					...s,
					args: mapRecord(s.args, (a) => (a.kind === "rows" ? liveImport(a) : a))
				}
			case "arm":
			case "split":
			case "series":
			case "param":
			case "interior":
			case "self":
			case "delta":
			case "context":
			case "row":
				return s
		}
	}
	/**
	 * A rule read live, each interior stage it matches read as the closed import it is, a query of its arms under an
	 * empty bind map, live: an interior stage's arms are rules of their own, which read nothing of the rule that matches
	 * them (query/build/rule.ts interior), so the stage is the closed sub-query an import of its arms is, and every walk
	 * of the reading, a unit's (analysis/theory/unit.ts) among them, reads it as it reads any import, one path.
	 */
	const rule = (r: InferredRule): InferredRule => {
		const interiors = new Map(r.interiors.map((i) => [i.id, i] as const))
		const read = (s: InferredSource): InferredSource => {
			if (s.kind !== "interior") {
				return source(s)
			}
			const interior = defined(interiors.get(s.id), `the interior stage ${s.id} of its rule`)
			return { kind: "query", query: live.query(queryOf(interior.arms, r.loc)), bind: {} }
		}
		return {
			...r,
			matches: r.matches.map((m) => ({ ...m, source: read(m.source) })),
			where: r.where.map((w) => sourcesThrough(w, read)),
			interiors: [],
			attach: r.attach.map((a) => ({ ...a, child: live.query(a.child) }))
		}
	}
	const stage = (st: InferredStage): InferredStage => {
		switch (st.kind) {
			case "rules":
				return { ...st, arms: mapNonEmpty(st.arms, rule) }
			case "union":
				return { ...st, input: stage(st.input), arms: mapNonEmpty(st.arms, rule) }
			case "recursive":
				return {
					...st,
					recursive: {
						...st.recursive,
						base: mapNonEmpty(st.recursive.base, rule),
						rec: mapNonEmpty(st.recursive.rec, rule)
					}
				}
			case "attach":
				return {
					...st,
					input: stage(st.input),
					attach: { ...st.attach, child: live.query(st.attach.child) }
				}
			case "named":
			case "order":
			case "take":
			case "approx":
				return { ...st, input: stage(st.input) }
		}
	}
	return { ...query, stage: stage(query.stage) }
}

/**
 * `query` as a query of rules, the stage a negation's source is read in (`Negation`): a named stage's input, a union's
 * input's rules and then its own, each in order; itself where it is one. A definition a rule reads holds no other stage
 * (`Flattener`).
 */
const rulesOf = (query: InferredQuery): InferredQuery => {
	const arms = (stage: InferredStage): NonEmptyReadonlyArray<InferredRule> => {
		switch (stage.kind) {
			case "rules":
				return stage.arms
			case "union":
				return extendNonEmpty(arms(stage.input), stage.arms)
			case "named":
				return arms(stage.input)
			case "recursive":
			case "attach":
			case "order":
			case "take":
			case "approx":
				defect(`a negated definition of a ${stage.kind} stage, which no rule reads`)
		}
	}
	const stage = query.stage
	switch (stage.kind) {
		case "union":
		case "named":
			return queryOf(arms(stage), stage.loc)
		case "rules":
		case "recursive":
		case "attach":
		case "order":
		case "take":
		case "approx":
			return query
	}
}

/**
 * A side as a rule's full violation query reads it, whole: one match of the side's source (`LiveReading`) binding each
 * field the side reads, its terms', its selection's and `also`, to a variable of its own under `prefix`; its selection
 * and its terms' guards over those variables; its terms; and each bound field's variable by the field's name.
 */
interface WholeSide {
	readonly vars: ReadonlyArray<VarDesc>
	readonly match: InferredMatch
	readonly where: ReadonlyArray<InferredExpr>
	readonly terms: NonEmptyReadonlyArray<InferredExpr>
	readonly fields: Readonly<Record<string, InferredExpr>>
}

const wholeSide = (
	side: ViolationSide,
	read: SideSource,
	also: ReadonlyArray<string>,
	prefix: string,
	loc: SourceLoc
): WholeSide => {
	const r = sideReading(read.origin, side.terms, side.selection, also, prefix, loc)
	return {
		vars: r.vars,
		match: { source: read.source, bindings: r.bindings, loc },
		where: r.where,
		terms: r.terms,
		fields: r.bindings
	}
}

/** The variable a whole side binds `field` to. */
const wholeField = (side: WholeSide, field: string, loc: SourceLoc): InferredExpr =>
	side.fields[field] ?? refuseAnalysis(loc, { kind: "sideField", field })

/**
 * The violation query of a rule over a query, which must be empty: every fact of its breaking side that breaks it, the
 * side it meets read whole. Each side is read as its declared source (`wholeSide`), a derived relation as its
 * definition, live, and every derived relation that definition reads as its own, each a query of its own, rather than
 * as the side's arms (`SideArm`), which inline every definition into one join of every stored relation it reads. The
 * two judge the same facts: a definition's arms are its rules with every definition they read inlined, a join
 * distributed over the arms of a union it reads and a negation of a union read as one negation per arm, and every
 * level both read is a set, so neither multiplicity nor the order of the joins is observable; an equality of a column
 * a definition derives is the equality the inlined arm states over the term that derives it. Read whole, PostgreSQL
 * plans each definition's own joins at a level of their own, a few relations each, where the inlined arms are one join
 * of every relation the definitions read, whose join search grows with the subsets of those relations.
 *
 * A key's violation is every key at which its side holds more than one fact: the side read once, every heading field
 * bound so that each fact is one row of it, grouped by its terms, its facts counted. A side is a set, so two of its
 * facts at one key differ elsewhere in the heading: the keys counted more than once are exactly those at which a fact
 * meets another that agrees with it on the key and differs from it elsewhere, which a self-join of the side asks by
 * deriving the side twice.
 */
export const violationQuery = (
	rule: RuleLaw<LawSide>,
	live: LiveReading,
	loc: SourceLoc
): InferredQuery =>
	violationOver(
		rule,
		(side) => ({
			source: live.relation(side.relation),
			origin: { kind: "relation", relation: side.relation }
		}),
		loc
	)

/** What a side of a violation reads (`violationOver`): its terms, its selection and its source's heading. */
export type ViolationSide = Pick<LawSide, "terms" | "selection" | "heading">

/**
 * Where a side of a violation reads its rows (`violationOver`): its source, and what its variables are named after
 * (SideOrigin).
 */
export interface SideSource {
	readonly source: InferredSource
	readonly origin: SideOrigin
}

/** The violation query of a rule (`violationQuery`), each side read from the source `read` gives it. */
export const violationOver = <S extends ViolationSide>(
	rule: RuleLaw<S>,
	read: (side: S) => SideSource,
	loc: SourceLoc
): InferredQuery => {
	switch (rule.kind) {
		case "contained": {
			const from = wholeSide(rule.from, read(rule.from), [], "s0.", loc)
			const to = wholeSide(rule.to, read(rule.to), [], "s1.", loc)
			return queryOf(
				[
					ruleDesc(
						from.vars,
						[from.match],
						[
							...from.where,
							{
								kind: "absent",
								source: imported(
									[ruleDesc(to.vars, [to.match], to.where, termHead(to.terms), loc)],
									loc
								),
								bindings: termHead(from.terms)
							}
						],
						termHead(from.terms),
						loc
					)
				],
				loc
			)
		}
		case "key": {
			const side = wholeSide(rule.side, read(rule.side), rule.side.heading, "s0.", loc)
			const keyTerms = mapNonEmpty(side.terms, (_, i) => varRef(keyId(i)))
			const counted = imported(
				[
					ruleDesc(
						side.vars,
						[side.match],
						side.where,
						{ ...termHead(side.terms), [factsName]: { kind: "aggregate", fn: "count" } },
						loc
					)
				],
				loc
			)
			return queryOf(
				[
					ruleDesc(
						[
							...keyTerms.map((_, i) => ({ id: keyId(i), origin: undefined, loc })),
							{ id: factsId, origin: undefined, loc }
						],
						[
							{
								source: counted,
								bindings: { ...termHead(keyTerms), [factsName]: varRef(factsId) },
								loc
							}
						],
						[
							{
								kind: "compare",
								op: "gt",
								left: varRef(factsId),
								right: { kind: "literal", value: 1n }
							}
						],
						termHead(keyTerms),
						loc
					)
				],
				loc
			)
		}
		case "check": {
			const heading = rule.side.heading
			const one = wholeSide(rule.side, read(rule.side), heading, "s0.", loc)
			const leaves: LeafRewrite = { var: () => undefined, field: (f) => wholeField(one, f, loc) }
			return queryOf(
				[
					ruleDesc(
						one.vars,
						[one.match],
						[...one.where, refusalCondition(mapLeaves(rule.predicate, leaves))],
						termHead(one.terms),
						loc
					)
				],
				loc
			)
		}
	}
}

/**
 * A side of a table's writes a rule's probe reads (ir/rel.ts DeltaSide): the images the transaction's net write adds to
 * it, `added`, and the rows it found and removes, `removed`. Every other part of the judge names a side by this one
 * vocabulary: the probes of a side (`probe`), what a write of a table can break (Touches) and its session's delta
 * (physical/ddl/rules.ts).
 */
export type ProbeSide = Extract<DeltaSide, "added" | "removed">

/** The variable a probe over its region reads the touched occurrence's field `field` in. */
const regionId = (field: string): string => `region.${field}`

/**
 * The channel a probe over touched groups at nesting `depth` reads its `place`-th group field in (Region `groups`), named
 * by its place, never the field's name: the body a channel reads is then one sub-query whatever the names of the
 * touched set's keys, so a lowering computes it once for every probe that reads it at keys of one domain
 * (lower/shapes/share/copies.ts), where named by field the body read at (child, stage) and at (child, number) was two.
 */
const groupParam = (depth: number, place: number): InferredExpr => ({
	kind: "param",
	name: groupChannel(depth, place),
	type: { kind: "channel" }
})

/** The name of a probe's channel at nesting `depth` for its `place`-th group field (groupParam). */
const groupChannel = (depth: number, place: number): string => `groups${depth}.${place}`

/** The variable a probe over touched groups delivers its head field `field` in. */
const deliveredId = (field: string): string => `delivered.${field}`

/**
 * A probe's region, what it reads first, and the fields of the touched occurrence it holds (`held`):
 *
 * - `delta`: the rows of a stored relation a transaction wrote on one side, a match of that side's delta binding every
 *   field the occurrence binds;
 * - `groups`: a touched set of keys, what a write moves of a definition or of an aggregating rule's body, the groups it
 *   touched (`movedOf`), a query over the write's own region delivering the fields `keys` it holds, read as a step, so
 *   its rows are a set of keys (analysis/physical/consumers.ts), and the probe after it a step of its own reading those
 *   keys through channels (`groupParam`), as a whole rule reads its units (analysis/theory/unit.ts readPerUnit): the
 *   probe runs once per touched key, never once per row its write wrote. On the side of the facts it gains (`gained`)
 *   the probe reads the groups or the definition (`query`) at their keys as they stand at COMMIT, every field of the
 *   occurrence held, a group recomputed from its rows; on the side of those it loses (`lost`), a fact held before the
 *   write, it holds the keys alone, each other field free, as a relaxed match's are (`held`), so every fact held at
 *   those keys at any value is a candidate.
 */
type Region =
	| {
			readonly kind: "delta"
			readonly side: ProbeSide
			readonly relation: string
			readonly fields: ReadonlyArray<string>
	  }
	| {
			readonly kind: "groups"
			readonly depth: number
			readonly touched: InferredQuery
			readonly keys: ReadonlyArray<string>
			readonly read:
				| {
						readonly kind: "gained"
						readonly query: InferredQuery
						readonly fields: ReadonlyArray<string>
				  }
				| { readonly kind: "lost" }
	  }

/** The fields of the touched occurrence `region` holds, each read in its region variable (`regionId`). */
const heldFields = (region: Region): ReadonlyArray<string> => {
	switch (region.kind) {
		case "delta":
			return region.fields
		case "groups":
			return region.read.kind === "gained" ? region.read.fields : region.keys
	}
}

/** The declarations of the variables `region` holds its fields in. */
const regionVars = (region: Region, loc: SourceLoc): ReadonlyArray<VarDesc> =>
	heldFields(region).map((field) => ({
		id: regionId(field),
		origin: region.kind === "delta" ? { relation: region.relation, field } : undefined,
		loc
	}))

/**
 * `rule` read over `region`: a delta's match first and its variables after the rule's own; touched groups as a step of
 * their keys, then the rule as a step reading them through its channels (Region `groups`), the groups at their keys
 * read first inside it on the side of what they gain, its head delivered.
 */
const overRegion = (region: Region, rule: InferredRule, loc: SourceLoc): InferredRule => {
	switch (region.kind) {
		case "delta":
			return {
				...rule,
				vars: [...rule.vars, ...regionVars(region, loc)],
				matches: [
					{
						source: { kind: "delta", side: region.side, relation: region.relation },
						bindings: Object.fromEntries(
							region.fields.map((f) => [f, varRef(regionId(f))] as const)
						),
						loc
					},
					...rule.matches
				]
			}
		case "groups": {
			const read = region.read
			const groups: ReadonlyArray<InferredMatch> =
				read.kind === "gained"
					? [
							{
								source: { kind: "query", query: read.query, bind: {} },
								bindings: Object.fromEntries(
									read.fields.map((f) => [f, varRef(regionId(f))] as const)
								),
								loc
							}
						]
					: []
			const reads = new Set<string>()
			for (const m of [...groups, ...rule.matches]) {
				for (const e of Object.values(m.bindings)) {
					varsOf(e, reads)
				}
			}
			for (const w of rule.where) {
				varsOf(w, reads)
			}
			for (const h of Object.values(rule.head)) {
				if (h.kind !== "aggregate" && h.kind !== "producer") {
					varsOf(h, reads)
				}
			}
			const keys = region.keys.filter((k) => reads.has(regionId(k)))
			const channels = new Map(
				keys.map((k, place) => [regionId(k), groupParam(region.depth, place)] as const)
			)
			const leaves: LeafRewrite = { var: (id) => channels.get(id), field: () => undefined }
			const inner: InferredRule = {
				...rule,
				vars: [
					...rule.vars,
					...regionVars(region, loc).filter((v) => reads.has(v.id) && !channels.has(v.id))
				],
				matches: [...groups, ...rule.matches].map((m) => ({
					...m,
					bindings: mapBindings(m.bindings, leaves)
				})),
				where: rule.where.map((w) => mapLeaves(w, leaves)),
				head: mapScalarHead(rule.head, leaves)
			}
			const fields = Object.keys(rule.head)
			const delivered = Object.fromEntries(fields.map((f) => [f, varRef(deliveredId(f))] as const))
			return ruleDesc(
				[
					...keys.map((k) => ({ id: regionId(k), origin: undefined, loc })),
					...fields.map((f) => ({ id: deliveredId(f), origin: undefined, loc }))
				],
				[
					{
						source: { kind: "step", query: region.touched, bind: {} },
						bindings: Object.fromEntries(keys.map((k) => [k, varRef(regionId(k))] as const)),
						loc
					},
					{
						source: {
							kind: "step",
							query: queryOf([inner], loc),
							bind: Object.fromEntries(
								keys.map(
									(k, place) => [groupChannel(region.depth, place), varRef(regionId(k))] as const
								)
							)
						},
						bindings: delivered,
						loc
					}
				],
				[],
				delivered,
				loc
			)
		}
	}
}

/** The variables a match binds itself, never through an expression over them. */
const boundVars = (matches: ReadonlyArray<ArmMatch>): ReadonlySet<string> =>
	new Set(
		matches.flatMap((m) =>
			Object.values(m.bindings).flatMap((e) => (e.kind === "var" ? [e.var] : []))
		)
	)

/**
 * A probe's match held to its region (`held`): the region, the variables the region's fields replaced, the variables left
 * free, the matches it reads as they stand and its conditions, each read through the replacement.
 */
interface Held {
	readonly region: Region
	readonly replaced: ReadonlySet<string>
	readonly leaves: LeafRewrite
	/** The variables only a dropped match, or a field of the touched one its region does not hold, binds. */
	readonly free: ReadonlySet<string>
	readonly unbound: (e: InferredExpr) => boolean
	readonly kept: ReadonlyArray<ArmMatch>
	readonly where: ReadonlyArray<InferredExpr>
}

/**
 * The match `touched` held to `region` (Region), beside the variables `bound` the rest of the probe binds, the matches
 * `kept` it reads as they stand and the matches `relaxed` it drops: each field the region holds is read from it into a
 * variable of its own, each variable such a field binds that neither `bound` nor a kept match binds is that variable,
 * every other binding of it an equality with it (a pin), after the conditions `where`. A variable only a relaxed match,
 * or only a field the region does not hold (a lost group's folded value), binds is free, and a kept match's binding or
 * a condition over one is dropped, so the probe reads every candidate the dropped matches and values would have let
 * through.
 */
const held = (
	touched: InferredBindings,
	region: Region,
	bound: ReadonlySet<string>,
	kept: ReadonlyArray<ArmMatch>,
	relaxed: ReadonlyArray<ArmMatch>,
	where: ReadonlyArray<InferredExpr>
): Held => {
	const byKept = new Set([...bound, ...boundVars(kept)])
	const holds = new Set(heldFields(region))
	const replaced = new Map<string, InferredExpr>()
	const pinned: Array<InferredExpr> = []
	const unheld: Array<string> = []
	for (const [field, e] of Object.entries(touched)) {
		if (!holds.has(field)) {
			if (e.kind === "var") {
				unheld.push(e.var)
			}
			continue
		}
		const value = varRef(regionId(field))
		if (e.kind === "var" && !byKept.has(e.var) && !replaced.has(e.var)) {
			replaced.set(e.var, value)
		} else {
			pinned.push(equal(e, value))
		}
	}
	const free = new Set(
		[...boundVars(relaxed), ...unheld].filter((id) => !byKept.has(id) && !replaced.has(id))
	)
	const leaves: LeafRewrite = { var: (id) => replaced.get(id), field: () => undefined }
	const unbound = (e: InferredExpr): boolean => [...varsOf(e, new Set())].some((id) => free.has(id))
	return {
		region,
		replaced: new Set(replaced.keys()),
		leaves,
		free,
		unbound,
		kept: kept.map((k): ArmMatch => {
			const bindings: Record<string, InferredExpr> = {}
			for (const [f, e] of Object.entries(k.bindings)) {
				const mapped = mapLeaves(e, leaves)
				if (!unbound(mapped)) {
					bindings[f] = mapped
				}
			}
			return { ...k, bindings }
		}),
		where: [...where, ...pinned].map((w) => mapLeaves(w, leaves)).filter((w) => !unbound(w))
	}
}

/**
 * How a transaction's write of one relation on one side touches an occurrence of an arm: the way the occurrence's facts
 * move, `added` where it may gain facts and `removed` where it may lose some, and the region a probe reads them from. A
 * stored relation's occurrence moves the way its rows do, its region the rows written; an aggregating rule's groups
 * move both ways at once for any write its body reads, whichever side it is on: a row its body gains or loses replaces
 * the fact of its group, so each group it touches (`movedOf` of its body, `bothWays`) is a region of either way (Region
 * `groups`); a definition's facts (DefinedMatch) move the ways what the write moves of the definition does (`movedOf`),
 * the facts it may gain read at the keys they bind as they stand at COMMIT, those it may lose at the fields they bind
 * (Region `groups`) (`matchTouches`).
 */
interface Touch {
	readonly direction: ProbeSide
	readonly region: Region
}

/**
 * The facts of the definition `m` reads that a transaction's write of `relation` on `side` gains, as queries of rules,
 * one for each set of its heading fields its candidates derive as a variable (Moved, `byFields`), none where the write
 * gains none: each candidate of its arms the write's touches reach (`gainedOf`), read from the rows written outward,
 * every other match and every negation as it stands at COMMIT, so each row is a fact of the definition as the
 * transaction leaves it at the fields it delivers, and every fact it gains is a row, as a stored relation's delta form
 * reads its definition (`gainedFacts`). A match of a definition inside it gains in turn by its own gained facts, so a
 * write's gains reach up the definition DAG level by level, each definition's computed once for every reader of it at
 * one depth (MovedMemo `gained`), and a reader's probe reads its occurrence's gained facts as its facts, never the
 * definition again, where they deliver every field it binds; where they deliver fewer, a head field derived by a
 * computed term or a literal, it reads the definition as it stands at the fields they hold (Region `groups` `gained`).
 * Read by the keys they moved and confirmed as they stand, each reader read the definition again, whole at those keys,
 * so a chain of definitions each matching the one below twice read every level below it at every reader's every
 * occurrence (test/unit/physical/judge-size).
 */
const gainedOfDefinition = (
	m: DefinedMatch,
	relation: string,
	side: ProbeSide,
	depth: number,
	memo: MovedMemo,
	loc: SourceLoc
): ReadonlyArray<Moved> =>
	memo.gained(movedKey(m.source), depth, () =>
		byFields(
			gainedOf(m.arms, relation, side, depth, memo, loc),
			Object.keys(m.arms[0].head).toSorted(compareStrings),
			loc
		)
	)

/** How a write of `relation` on `side` touches the match `m` (Touch), its groups' region nested `depth` deep. */
const matchTouches = (
	m: ArmMatch,
	relation: string,
	side: ProbeSide,
	depth: number,
	memo: MovedMemo,
	loc: SourceLoc
): ReadonlyArray<Touch> => {
	switch (m.kind) {
		case "stored":
			return m.relation === relation
				? [
						{
							direction: side,
							region: { kind: "delta", side, relation, fields: Object.keys(m.bindings) }
						}
					]
				: []
		case "defined": {
			const fields = Object.keys(m.bindings)
			const keys = Object.entries(m.bindings)
				.flatMap(([f, e]) => (isBare(e) ? [] : [f]))
				.toSorted(compareStrings)
			const added = gainedOfDefinition(m, relation, side, depth + 1, memo, loc).map(
				(gained): Touch => ({
					direction: "added",
					region: {
						kind: "groups",
						depth,
						touched: gained.query,
						keys: gained.fields,
						read: fields.every((f) => gained.fields.includes(f))
							? { kind: "lost" }
							: { kind: "gained", query: m.source.query, fields }
					}
				})
			)
			return [
				...added,
				...movedOf(m, keys, ["removed"], relation, side, depth + 1, memo, loc).map(
					(moved): Touch => ({
						direction: "removed",
						region: {
							kind: "groups",
							depth,
							touched: moved.query,
							keys: moved.fields,
							read: { kind: "lost" }
						}
					})
				)
			]
		}
		case "grouped": {
			const fields = Object.keys(m.bindings)
			return movedOf(
				{ source: { kind: "query", query: m.groups.query, bind: {} }, arms: m.groups.body },
				m.groups.keys,
				bothWays,
				relation,
				side,
				depth + 1,
				memo,
				loc
			).flatMap((t): ReadonlyArray<Touch> => [
				{
					direction: "added",
					region: {
						kind: "groups",
						depth,
						touched: t.query,
						keys: t.fields,
						read: { kind: "gained", query: m.groups.query, fields }
					}
				},
				{
					direction: "removed",
					region: {
						kind: "groups",
						depth,
						touched: t.query,
						keys: t.fields,
						read: { kind: "lost" }
					}
				}
			])
		}
	}
}

/**
 * The ways a write touches an aggregating rule's groups (GroupedMatch): a row its body gains or loses replaces its
 * group's fact either way, so the groups touched are the keys of every fact of its body the write moves, added or
 * withdrawn (`movedOf`).
 */
const bothWays: NonEmptyReadonlyArray<ProbeSide> = ["added", "removed"]

/** The matches a relaxed probe reads as they stand, and those it drops (`relaxedOf`). */
interface Relaxed {
	readonly kept: ReadonlyArray<ArmMatch>
	readonly dropped: ReadonlyArray<ArmMatch>
}

/**
 * The relaxation of the `at`-th of an arm's `matches`: the matches before it in the arm's relaxation order, read as
 * they stand, and those after it, dropped. The order puts first the matches that bind a variable of `seeds`, what the
 * probe is judged at (a target arm's terms, a breaking arm's variables), then in rounds each match that shares a
 * variable with one already placed, then any other, each round in declared order. Every delete probe of the arm
 * relaxes by the one order, so a tuple whose rows a transaction removes from several matches is withdrawn by the
 * earliest of them in it, whose probe reads every earlier match as it stands: any one order is sound, and in this one
 * a match's probe reaches the seeds through the matches before it wherever the arm's joins connect them, so it reads
 * the rows its own row reaches and not the whole side. A probe whose seeds no earlier match reaches binds them to
 * nothing, and judges every candidate, the whole check.
 */
const relaxation = (
	matches: ReadonlyArray<ArmMatch>,
	seeds: ReadonlySet<string>,
	at: number
): Relaxed => {
	const reads = matches.map((m) =>
		Object.values(m.bindings).reduce((into, e) => varsOf(e, into), new Set<string>())
	)
	const reached = new Set(seeds)
	const order: Array<number> = []
	const next = (): ReadonlyArray<{ readonly i: number; readonly vars: ReadonlySet<string> }> =>
		reads.flatMap((vars, i) =>
			!order.includes(i) && [...vars].some((v) => reached.has(v)) ? [{ i, vars }] : []
		)
	for (let round = next(); round.length > 0; round = next()) {
		for (const { i, vars } of round) {
			order.push(i)
			for (const v of vars) {
				reached.add(v)
			}
		}
	}
	const ordered = [...order, ...matches.flatMap((_, i) => (order.includes(i) ? [] : [i]))]
	const place = ordered.indexOf(at)
	const of = (is: ReadonlyArray<number>): ReadonlyArray<ArmMatch> =>
		matches.flatMap((m, i) => (is.includes(i) ? [m] : []))
	return { kept: of(ordered.slice(0, place)), dropped: of(ordered.slice(place + 1)) }
}

/**
 * The matches of `relaxed` a candidate of a superset reads (`relaxedOf`), the others dropped: each kept match that binds
 * a variable of `seeds`, what the candidate is judged at, that its region leaves unbound (`bound`, the variables the
 * touched occurrence binds at a field its region holds, `regionBound`), then in rounds each that shares such a variable
 * with one placed. A match none reaches binds nothing the candidate is judged at that its region does not bind: it only
 * tests that a row of it stands beside the region's, which every reader of the superset judges again as it stands, and
 * read, it is the one candidate again at each of its rows, each judged again. A fresh test session withdrew
 * ItemStageSession's fact at its child and stage, `match ItemSession(child, stage) where not TestSession(child, stage)`:
 * its candidate read every item session of the stage, the check of each read them all again, each beside a probe of
 * test_session, the 210 item sessions of qti-pie's drill sitting 46,068 pages for no row withdrawn (LVC's takeSitting
 * at grizzle 5a06b8b7), where its candidate is the session's child and stage, judged once.
 */
const reaching = (
	relaxed: Relaxed,
	seeds: ReadonlySet<string>,
	bound: ReadonlySet<string>
): Relaxed => {
	const reads = relaxed.kept.map((m) =>
		Object.values(m.bindings).reduce((into, e) => varsOf(e, into), new Set<string>())
	)
	const reached = new Set([...seeds].filter((v) => !bound.has(v)))
	const placed = new Set<number>()
	for (let grew = true; grew;) {
		grew = false
		for (const [i, vars] of reads.entries()) {
			if (placed.has(i) || ![...vars].some((v) => reached.has(v))) {
				continue
			}
			placed.add(i)
			grew = true
			for (const v of vars) {
				if (!bound.has(v)) {
					reached.add(v)
				}
			}
		}
	}
	return {
		kept: relaxed.kept.filter((_, i) => placed.has(i)),
		dropped: [...relaxed.dropped, ...relaxed.kept.filter((_, i) => !placed.has(i))]
	}
}

/** The variables `touched` binds bare at a field `region` holds (`held`), each read from the region (`reaching`). */
const regionBound = (touched: InferredBindings, region: Region): ReadonlySet<string> => {
	const holds = new Set(heldFields(region))
	return new Set(
		Object.entries(touched).flatMap(([f, e]) => (holds.has(f) && e.kind === "var" ? [e.var] : []))
	)
}

/**
 * A candidate of an arm's facts a write touches, read over its region (`held`): its variables, the matches it reads as
 * they stand, its conditions and the negations it reads as they stand at COMMIT, and the replacement and the free
 * variables its region left, which the arm's head and terms are read through (`leaves`, `unbound`).
 */
interface Candidate {
	readonly region: Region
	readonly vars: ReadonlyArray<VarDesc>
	readonly matches: ReadonlyArray<ArmMatch>
	readonly where: ReadonlyArray<InferredExpr>
	readonly negated: ReadonlyArray<Negation>
	readonly leaves: LeafRewrite
	readonly unbound: (e: InferredExpr) => boolean
}

/**
 * What a write may move of a definition a negation reads (`movedOf`), as one query of its rules: the facts of the
 * definition whose standing the write may change in one direction, each at the heading fields the negation binds that
 * its rule binds, `fields`; a field a rule leaves unbound (a relaxed match's alone) is no field of its query, so its
 * reader joins it at the fields it holds and at no other.
 */
interface Moved {
	readonly fields: ReadonlyArray<string>
	readonly query: InferredQuery
}

/** The direction a negation turns a move: a definition gaining facts withdraws those of the arm that negates it. */
const turned = (direction: ProbeSide): ProbeSide => (direction === "added" ? "removed" : "added")

/**
 * What one probe's walk over the arms a write of `relation` touches reads once (`rowsOf`, `gainedFacts`, `lostFacts`):
 * what the write moves of each definition it meets, by the definition, then its fields, directions and depth
 * (`movedOf`), and how a sibling covers each match of an arm (`coverOf`), by the arm and the match, by the walk's
 * proofs, each arm's stored matches assigned once (`assignedCovers`): none for a walk of no proofs (Proofs `none`).
 */
class MovedMemo {
	readonly #relation: string
	readonly #proofs: Proofs
	readonly #moved = new Map<string | InferredQuery, Map<string, ReadonlyArray<Moved>>>()
	readonly #gained = new Map<string | InferredQuery, Map<number, ReadonlyArray<Moved>>>()
	readonly #covers = new WeakMap<LiveArm, Map<ArmMatch, Covering>>()
	readonly #assigned = new WeakMap<LiveArm, ReadonlyMap<StoredMatch, StoredCovering>>()
	readonly #regains = new WeakMap<Negation, Regain | "unregained">()

	constructor(relation: string, proofs: Proofs) {
		this.#relation = relation
		this.#proofs = proofs
	}

	/** What the walk has moved of the definition read once by `key` (`movedKey`), by fields, directions and depth. */
	movesOf(key: string | InferredQuery): Map<string, ReadonlyArray<Moved>> {
		return this.#moved.getOrInsertComputed(key, () => new Map<string, ReadonlyArray<Moved>>())
	}

	/**
	 * What the walk gains of the definition read once by `key` (`movedKey`) at `depth` (`gainedOfDefinition`), computed by
	 * `compute` the first time.
	 */
	gained(
		key: string | InferredQuery,
		depth: number,
		compute: () => ReadonlyArray<Moved>
	): ReadonlyArray<Moved> {
		return this.#gained
			.getOrInsertComputed(key, () => new Map<number, ReadonlyArray<Moved>>())
			.getOrInsertComputed(depth, compute)
	}

	/** How a sibling covers `m` in `arm` (`coverOf`), `uncovered` where the walk's proofs are none. */
	cover(arm: LiveArm, m: ArmMatch): Covering {
		const proofs = this.#proofs
		if (proofs.kind === "none") {
			return "uncovered"
		}
		const known = this.#covers.getOrInsertComputed(arm, () => new Map<ArmMatch, Covering>())
		const cached = known.get(m)
		if (cached !== undefined) {
			return cached
		}
		const assigned = this.#assigned.getOrInsertComputed(arm, () =>
			assignedCovers(arm, proofs.facts)
		)
		const cover = coverOf(arm, m, this.#relation, proofs.facts, assigned)
		known.set(m, cover)
		return cover
	}

	/**
	 * How a sibling among `arms` regains what `arm`'s negation `n` withdraws (`regainOf`), the clock read by the walk's
	 * proofs, none for a walk of no proofs; `unregained` where no sibling does.
	 */
	regain(arms: ReadonlyArray<LiveArm>, arm: LiveArm, n: Negation): Regain | "unregained" {
		const proofs = this.#proofs
		return this.#regains.getOrInsertComputed(
			n,
			() =>
				regainOf(arms, arm, n, proofs.kind === "facts" ? proofs.facts : undefined) ?? "unregained"
		)
	}

	/**
	 * How a sibling among `arms` regains outright what `arm`'s negation `n` withdraws where a write adds a row of the
	 * written relation (Regain `whole`), `unregained` where none does or `n` negates another relation.
	 */
	regained(arms: ReadonlyArray<LiveArm>, arm: LiveArm, n: Negation): Regained | "unregained" {
		if (n.source.kind !== "relation" || n.source.name !== this.#relation) {
			return "unregained"
		}
		const regain = this.regain(arms, arm, n)
		return regain === "unregained" ? regain : (regain.whole ?? "unregained")
	}
}

/** The key a definition is read once by (MovedMemo): a stored or closed relation by its name, a query as the one object. */
const movedKey = (source: NegatedSource): string | InferredQuery =>
	source.kind === "relation" ? source.name : source.query

/**
 * The facts of a definition, the arms of what a negation negates, of a definition a match reads (DefinedMatch) or of an
 * aggregating rule's body (GroupedMatch), that a transaction's write of `relation` on `side` may move in one of
 * `directions`, at the heading fields `fields` (Moved), as queries of rules, one for each set of those fields its rules
 * bind: the candidates of its arms' facts the write moves those ways, relaxed (`relaxedOf`, seeded at `fields`), each
 * rule its candidate over its region, read nested `depth` deep, delivering the fields it binds to a variable. A field
 * its arm derives by a computed term, a concatenation or a guarded cast an inlined definition's head left, is delivered
 * by no rule: the query is keys a reader holds, and a computed head beside a key's equations is a computation no query
 * holds (check/checker.ts: a concatenation stands in a query only where it is compared), where a reader held at fewer
 * keys reads every fact at those it holds. It is a superset of the facts that move: each candidate reads the matches on
 * its path to `fields` alone, the arm's others and its negations dropped, and every reader reads the facts it delivers
 * again as they stand: a negating arm by its negation at COMMIT (`movedBy`), a matched definition's gained facts by the
 * definition at their keys (`matchTouches`), a fold's touched groups by the fold at their keys, every group moved
 * either way (`bothWays`), and a lost fact by whatever its probe judges it against. So no rule of it reads a
 * definition's facts as they stand to confirm them: its reader reads them so at the keys it delivers, and a
 * confirmation at those keys read the same definition there again (metis's beacon judged Suspended in time over its
 * last presences, a fold of a union of seven rules, whose touched groups read that union again at the presences a
 * beacon moved, 23 of its 71.8 KB).
 *
 * The query is the definition's own, read once whatever reads it: every negation and match of one source at one set of
 * fields in one set of directions and depth reads the one query (`memo`), which navigation navigates once and the
 * checker builds once, so a probe's rows read each definition the write moves once, where each was spelled again on
 * every path of arms down to the occurrence, the product of the arms of every definition along it.
 */
const movedOf = (
	definition: Pick<Negation, "source" | "arms">,
	fields: ReadonlyArray<string>,
	directions: NonEmptyReadonlyArray<ProbeSide>,
	relation: string,
	side: ProbeSide,
	depth: number,
	memo: MovedMemo,
	loc: SourceLoc
): ReadonlyArray<Moved> => {
	const key = `${fields.join(",")} ${directions.join("+")} ${String(depth)}`
	const bySource = memo.movesOf(movedKey(definition.source))
	const known = bySource.get(key)
	if (known !== undefined) {
		return known
	}
	const candidates = directions.flatMap((direction) =>
		relaxedOf(
			definition.arms,
			direction,
			(arm) => fields.map((f) => headOf(arm, f, loc)),
			relation,
			side,
			depth,
			memo,
			loc
		)
	)
	const moved = byFields(candidates, fields, loc)
	bySource.set(key, moved)
	return moved
}

/**
 * `candidates` of a definition's facts as queries of rules (Moved), one for each set of `fields` they deliver: each
 * candidate a rule over its region, its matches, conditions and negations as the candidate keeps them (`armRule`: a
 * relaxed candidate keeps none, a gained one every negation as it stands), delivering every field of `fields` its arm
 * derives as a variable its region leaves bound or as a literal, those that deliver the same fields one query.
 */
const byFields = (
	candidates: ReadonlyArray<{ readonly arm: LiveArm; readonly candidate: Candidate }>,
	fields: ReadonlyArray<string>,
	loc: SourceLoc
): ReadonlyArray<Moved> => {
	const groups = new Map<string, { fields: ReadonlyArray<string>; rules: Array<InferredRule> }>()
	for (const { arm, candidate: c } of candidates) {
		const bound = fields.flatMap((f) => {
			const mapped = mapLeaves(headOf(arm, f, loc), c.leaves)
			return mapped.kind === "literal" || (mapped.kind === "var" && !c.unbound(mapped))
				? [[f, mapped] as const]
				: []
		})
		const r = {
			fields: bound.map(([f]) => f),
			rule: overRegion(c.region, armRule(c, Object.fromEntries(bound), loc), loc)
		}
		const k = r.fields.join(",")
		const group = groups.get(k) ?? { fields: r.fields, rules: [] }
		group.rules.push(r.rule)
		groups.set(k, group)
	}
	return [...groups.values()].flatMap((g): ReadonlyArray<Moved> => {
		const [first, ...more] = g.rules
		return first === undefined ? [] : [{ fields: g.fields, query: queryOf([first, ...more], loc) }]
	})
}

/**
 * What a write moves of a definition (Moved) as a probe's region nested `depth` deep: the keys of a touched set, read as
 * a step, and the probe a step of its own reading them through its channels (Region `groups`, its keys held alone), as
 * a write's touched groups are read, so the probe starts from the moved facts and reads the rest of its arm at the keys
 * they bind, never the arm whole.
 */
const movedRegion = (moved: Moved, depth: number): Region => ({
	kind: "groups",
	depth,
	touched: moved.query,
	keys: moved.fields,
	read: { kind: "lost" }
})

/**
 * The candidate of the facts of `arm` a write moves through a negation, by moving `moved` of the negated definition:
 * the arm over the moved facts as its region (`movedRegion`), each variable a field of `touched` binds held to it
 * (`held`, `negationTouched`), its matches read as `relax` keeps them, reaching its seeds and the variables of `where`, its conditions and
 * `where`, and the negations `negated` keeps of the held candidate, read as they stand at COMMIT. A field bound to a bare
 * literal is read at every value: the moved facts are those whose standing the write may change, so reading more of
 * them only judges more candidates, each judged as it stands, and no literal stands at a column of a query that reads a
 * delta, whose heading no check of a definition types.
 */
const movedBy = (
	arm: LiveArm,
	touched: InferredBindings,
	moved: Moved,
	depth: number,
	relax: (touched: InferredBindings, region: Region) => Relaxed,
	where: ReadonlyArray<InferredExpr>,
	negated: (h: Held) => ReadonlyArray<Negation>
): Candidate => {
	const region = movedRegion(moved, depth)
	const r = relax(touched, region)
	const h = held(touched, region, new Set(), r.kept, r.dropped, [...arm.where, ...where])
	return candidateOf(arm, h, negated(h))
}

/** What the negation `n` binds of `moved`'s fields, each to a term that is no bare literal (`movedBy`). */
const negationTouched = (n: Negation, moved: Moved): InferredBindings =>
	Object.fromEntries(
		moved.fields.flatMap((f) => {
			const term = n.bindings[f]
			return term === undefined || isBare(term) ? [] : [[f, term] as const]
		})
	)

/**
 * What a write moves of the definition `arm`'s negation `n` negates, `definition` (`movedOf`), read at the fields `n`
 * binds and `fields`, those `n`'s regain reads beside them (Regain `fields`, `definition`), the way that moves the arm's facts in `direction` (`turned`),
 * nested a level deeper.
 */
const movedThrough = (
	n: Negation,
	definition: Pick<Negation, "source" | "arms">,
	fields: ReadonlyArray<string>,
	direction: ProbeSide,
	relation: string,
	side: ProbeSide,
	depth: number,
	memo: MovedMemo,
	loc: SourceLoc
): ReadonlyArray<Moved> =>
	movedOf(
		definition,
		[...Object.keys(n.bindings), ...fields].toSorted(compareStrings),
		[turned(direction)],
		relation,
		side,
		depth + 1,
		memo,
		loc
	)

/**
 * The candidate of the facts the `at`-th match of `arm` gains over `region`, which holds every field the match binds:
 * the match held to it, the arm's other matches read as they stand, and its negations as they stand at COMMIT.
 */
const gainedBy = (arm: LiveArm, touched: ArmMatch, at: number, region: Region): Candidate =>
	candidateOf(
		arm,
		held(
			touched.bindings,
			region,
			new Set(),
			arm.matches.filter((_, j) => j !== at),
			[],
			arm.where
		),
		arm.negated
	)

/**
 * The candidate of `arm`'s facts its probe's match held (`held`) reads: the arm's variables but those the region
 * replaced or left free, the matches and conditions it kept, and `negated`, each read through the replacement.
 */
const candidateOf = (arm: LiveArm, h: Held, negated: ReadonlyArray<Negation>): Candidate => ({
	region: h.region,
	vars: arm.vars.filter((v) => !h.replaced.has(v.id) && !h.free.has(v.id)),
	matches: h.kept,
	where: h.where,
	negated: negated.map((n) => ({ ...n, bindings: mapBindings(n.bindings, h.leaves) })),
	leaves: h.leaves,
	unbound: h.unbound
})

/**
 * The row of `arm` over its candidate `c` (`rowOf`): the arm's head and terms read through the candidate's region, its
 * negations among its conditions.
 */
const candidateRow = (rule: ProbedRule, arm: SideArm, c: Candidate, loc: SourceLoc): ProbeRow =>
	rowOf(
		rule,
		c.region,
		{
			vars: c.vars,
			matches: c.matches,
			where: c.where,
			negated: c.negated,
			head: mapBindings(arm.head, c.leaves),
			terms: mapNonEmpty(arm.terms, (t) => mapLeaves(t, c.leaves))
		},
		loc
	)

/** The variable `e` is, if it is a bare one. */
const varOf = (e: InferredExpr): string | undefined => (e.kind === "var" ? e.var : undefined)

/** The variable the term at `field` of `terms` is, if it holds a bare one there. */
const varAt = (
	terms: Readonly<Record<string, InferredExpr>>,
	field: string
): string | undefined => {
	const term = terms[field]
	return term?.kind === "var" ? term.var : undefined
}

/**
 * What a probe's walk proves the occurrences of the written relation it covers by (`coverOf`): `facts`, the schema's
 * containments, closed under composition, and each stored relation's keys (analysis/theory/unit.ts RegionFacts), each a
 * law every committed state holds, whatever discharges it; or `none`, a walk that covers nothing, every occurrence's
 * touches read as its relation's writes move it (`touches` as the witnesses read a rule, analysis/isolation).
 */
export type Proofs =
	| { readonly kind: "facts"; readonly facts: CoverFacts }
	| { readonly kind: "none" }

/**
 * The laws a cover reads (Proofs `facts`): each containment over every row of its source, by its source and its
 * target (`between`), and each stored relation's keys, its primary key first.
 */
export interface CoverFacts {
	readonly between: (from: string, to: string) => ReadonlyArray<FieldContainment>
	readonly keys: RegionFacts["keys"]
	/**
	 * Whether `relation` is closed, an ordinary relation no `mutable` opens: no served write, and no writer its
	 * immutability guard stands before, updates or deletes its rows (physical/ddl/immutable.ts), so its side of the rows
	 * a write removes holds none and no probe reads it.
	 */
	readonly closed: (relation: string) => boolean
	/**
	 * Whether a probe reads the rows a write adds to `relation`, so a fact gained through a row of it a write added is
	 * that probe's: a sibling covers an occurrence only where it is so probed (`coveredBy`). Every relation a law reads,
	 * each written relation's triggers probing its writes (`lawProofs`); an upkeep's holders alone (analysis/theory/
	 * upkeep.ts holderIn), never a relation it reads by reference, whose writes no rule of it reads.
	 */
	readonly probed: (relation: string) => boolean
	/**
	 * The scope's order of the clock `field` of `relation` (ir/instant.ts scopeOrder): its head and the fields of the
	 * relation that hold the head's key; none for a field that is no clock.
	 */
	readonly clock: (relation: string, field: string) => ClockOrder | undefined
}

/** A clock's scope order (CoverFacts `clock`): its head, and its relation's fields that hold the head's key. */
export interface ClockOrder {
	readonly head: ClockHead
	readonly key: NonEmptyReadonlyArray<LawField>
}

/** The scope orders of the clocks of `instants` (CoverFacts `clock`), by relation and field (ir/instant.ts scopeOrder). */
const clockOrders = (instants: Instants): CoverFacts["clock"] => {
	const named = new Map<string, StoredRelationName>(
		[...instants.roles.keys()].map((r) => [r, r] as const)
	)
	return (relation, field) => {
		const name = named.get(relation)
		return name === undefined ? undefined : scopeOrder(instants, name, field)
	}
}

/** No clock's scope order: a walk that proves nothing by a clock, an upkeep's (analysis/theory/upkeep.ts). */
export const noClocks: CoverFacts["clock"] = () => undefined

/**
 * What a law's walk proves a cover by (Proofs `facts`): the theory's region facts over its relations, its clocks' scope
 * orders, and every relation probed (CoverFacts `probed`), each written relation's triggers probing its writes.
 */
export const lawProofs = (theory: {
	readonly regionFacts: RegionFacts
	readonly relations: Readonly<Record<string, TheoryRelation>>
	readonly instants: Instants
}): Proofs =>
	proofsOf(
		theory.regionFacts,
		(relation) => theory.relations[relation],
		clockOrders(theory.instants),
		() => true
	)

/**
 * Whether the relation `name`, as `relations` holds it, is closed: an ordinary relation no `mutable` opens, whose rows
 * no served write updates or deletes, and no writer its immutability guard stands before (physical/ddl/immutable.ts);
 * a name `relations` holds no relation of is none. A data step lifts the guard, and its bracket re-checks what this
 * premise spares (physical/ddl/recheck.ts).
 */
export const isClosedRelation = (
	relations: (name: string) => TheoryRelation | undefined,
	name: string
): boolean => {
	const relation = relations(name)
	return relation?.kind === "relation" && !relation.mutable
}

/**
 * The proofs of `region`'s facts over the theory's `relations` (Proofs), each containment over every row of its source
 * held by its source and target once.
 */
export const proofsOf = (
	region: RegionFacts,
	relations: (relation: string) => TheoryRelation | undefined,
	clock: CoverFacts["clock"],
	probed: CoverFacts["probed"]
): Proofs => {
	const bySource = new Map<string, Map<string, Array<FieldContainment>>>()
	for (const c of region.containments) {
		if (c.selection.length > 0) {
			continue
		}
		const into = bySource.getOrInsertComputed(
			c.from,
			() => new Map<string, Array<FieldContainment>>()
		)
		into.getOrInsertComputed(c.to, () => []).push(c)
	}
	return {
		kind: "facts",
		facts: {
			between: (from, to) => bySource.get(from)?.get(to) ?? [],
			keys: region.keys,
			closed: (relation) => isClosedRelation(relations, relation),
			probed,
			clock
		}
	}
}

/**
 * Why a sibling covers an occurrence of the written relation R in an arm (`coverOf`): the stored match of relation
 * `sibling` beside it, and the containment sibling[F] ⊆ R[G] it is read through (`containment`), each field of R it
 * pins bound to the variable the sibling binds at its pair:
 *
 * - `read`: every field the occurrence reads of R, at any depth, is a pinned field of G. Every row of the sibling a
 *   transaction did not add stood before it, and so did a row of R agreeing with it at G, since the committed state
 *   before the transaction held the containment: one that agrees, at every field the occurrence reads, with any row of
 *   R the transaction added that the fact meets the sibling's row beside. So a fact the arm gains through an added row
 *   of R and a sibling row that stood is the fact it held before, the row of R that stood in place of the added one.
 * - `fresh`: R is closed (CoverFacts `closed`), and the fields of a key of R, `key`, are pinned at every occurrence of
 *   R the match reads, at any depth, and none under a negation; the occurrence may read any other field of R. A sibling
 *   row that stood met a row r₀ of R at the key before the transaction, and an added row r₁ of R at the same key is
 *   not r₀, which stood before; R holds one row at a key, and no write its immutability guard stands before removes a
 *   row of a closed relation (physical/ddl/immutable.ts), so r₀ stands, and r₁ is r₀: a row a write adds of R is a row
 *   of a new key, whose children the same write creates if any. A fact the arm gains through it beside a sibling row
 *   that stood is none, and one beside a row the sibling gained is the sibling's own probe's. A mutable R, whose rows
 *   a write updates and deletes, is covered at no key: an added row at a key a sibling pins may replace the row that
 *   stood there. A migration's data step, which drops the guard, re-checks every rule over a closed relation whole
 *   in its own transaction (physical/ddl/recheck.ts).
 *
 * The containment holds over every row of the sibling's relation (`proofsOf`): one over the rows a selection admits
 * would pin only the rows its condition holds of.
 */
export type Cover =
	| { readonly kind: "read"; readonly sibling: string; readonly containment: FieldContainment }
	| {
			readonly kind: "fresh"
			readonly sibling: string
			readonly containment: FieldContainment
			readonly key: NonEmptyReadonlyArray<string>
	  }

/** What a sibling's cover asks of each occurrence of R (Cover): every field it reads pinned, or a key's. */
type Pinning =
	| { readonly kind: "read" }
	| { readonly kind: "key"; readonly key: NonEmptyReadonlyArray<string> }

/** Whether the arm `a` reads `relation` under a negation, at any depth. */
const negatesRelation = (a: Pick<LiveArm, "negated">, relation: string): boolean =>
	everyRead({ matches: [], negated: a.negated })
		.flatMap(storedOf)
		.some((o) => o.relation === relation)

/** Whether the match `m` reads `relation`, at any depth and either polarity. */
const readsRelation = (m: ArmMatch, relation: string): boolean =>
	everyRead({ matches: [m], negated: [] })
		.flatMap(storedOf)
		.some((o) => o.relation === relation)

/**
 * Whether every occurrence of `relation` `m` reads, at any depth, holds each field `pinning` asks of it (Pinning) at a
 * variable `pinned` accepts, a field R holds read at the variable of the arm the walk began in that the variable it is
 * bound to is delivered at: a stored match of R at its own bindings; a definition of several rules (DefinedMatch) at the
 * heading field each of its arms delivers the variable at, no arm reading R under a negation; and, for a key, an
 * aggregating rule's groups (GroupedMatch) at the group fields its body delivers it at, the body reading R under no
 * negation, since each row of R its body reads then stands in a group of the row's key and no other. A read of every
 * field is held through no group: a group's fact folds its rows, which agreeing at the fields read is no proof of.
 */
const pinnedIn = (
	m: ArmMatch,
	relation: string,
	pinning: Pinning,
	pinned: (field: string, v: string) => boolean
): boolean => {
	/** Whether arm `a`, read at `outer` (the variable the reading match binds at each heading field), pins R. */
	const through = (a: LiveArm, outer: (field: string) => string | undefined): boolean =>
		!negatesRelation(a, relation) &&
		a.matches.every((o) =>
			pinnedIn(o, relation, pinning, (field, w) =>
				Object.entries(a.head).some(([h, e]) => {
					const v = outer(h)
					return varOf(e) === w && v !== undefined && pinned(field, v)
				})
			)
		)
	switch (m.kind) {
		case "stored": {
			if (m.relation !== relation) {
				return true
			}
			const asked = pinning.kind === "read" ? Object.keys(m.bindings) : pinning.key
			return asked.every((field) => {
				const v = varAt(m.bindings, field)
				return v !== undefined && pinned(field, v)
			})
		}
		case "defined":
			return m.arms.every((a) => through(a, (h) => varAt(m.bindings, h)))
		case "grouped":
			return pinning.kind === "key"
				? m.groups.body.every((b) =>
						through(b, (h) => (m.groups.keys.includes(h) ? varAt(m.bindings, h) : undefined))
					)
				: !readsRelation(m, relation)
	}
}

/**
 * How the stored match `s` covers `m`'s reads of `relation` (Cover), through a containment of `s`'s relation into R over
 * every row of it, s[F] ⊆ R[G], one the schema states or composes (`laws`, no selection among them): every field `m`
 * reads of R a field of G at the variable `s` binds at its pair (`read`), else, R closed, a key of R among G so
 * (`fresh`); none where neither holds, or where no probe reads the rows a write adds to `s`'s relation (CoverFacts
 * `probed`), whose gains then no probe reads in the occurrence's place.
 */
const coveredBy = (
	s: StoredMatch,
	m: ArmMatch,
	relation: string,
	laws: CoverFacts
): Cover | undefined => {
	if (!laws.probed(s.relation)) {
		return undefined
	}
	let keyed: Cover | undefined
	for (const c of laws.between(s.relation, relation)) {
		/** The variable `s` binds at the field of F that the field `field` of R is paired with, none where G lacks it. */
		const pin = (field: string): string | undefined => {
			const p = c.pairs.find((x) => x.to === field)
			return p === undefined ? undefined : varAt(s.bindings, p.from)
		}
		const pinned = (field: string, v: string): boolean => pin(field) === v
		if (pinnedIn(m, relation, { kind: "read" }, pinned)) {
			return { kind: "read", sibling: s.relation, containment: c }
		}
		if (keyed !== undefined || !laws.closed(relation)) {
			continue
		}
		const key = (laws.keys.get(relation) ?? []).find((k) =>
			pinnedIn(m, relation, { kind: "key", key: k }, pinned)
		)
		if (key !== undefined) {
			keyed = { kind: "fresh", sibling: s.relation, containment: c, key }
		}
	}
	return keyed
}

/**
 * The sibling that covers each stored match of `arm` (`coveredBy`), each at its own relation, none for a match no
 * sibling covers: assigned once for the arm, in the order of its matches, each match covered by the first stored
 * sibling that covers it at every field it reads, or else by the first that covers it at a key, whose chain of covers,
 * following each covered sibling to the one that covers it, does not reach back to it. So every chain ends at a match
 * the assignment covers by nothing, whose probe reads its relation's added rows: a cycle of containments prunes all of
 * its links but one, and a chain all but its last, its links pinned field to field or not (Session's deadline pinned
 * by Visit's rows beside Test's, though no composition carries Test's key to Visit). The walk of every written
 * relation reads the one assignment, so a match pruned in one relation's probes is a match its sibling's probes read,
 * or prune in turn, down to the chain's end, where the fact is read.
 */
const assignedCovers = (
	arm: LiveArm,
	laws: CoverFacts
): ReadonlyMap<StoredMatch, StoredCovering> => {
	const assigned = new Map<StoredMatch, StoredCovering>()
	/** Whether the chain of covers from `s` reaches `target`, by the assignment made so far. */
	const reaches = (s: StoredMatch, target: StoredMatch): boolean => {
		for (let at = s; ;) {
			if (at === target) {
				return true
			}
			const next = assigned.get(at)
			if (next === undefined || next === "uncovered") {
				return false
			}
			at = next.by
		}
	}
	for (const m of arm.matches) {
		if (m.kind !== "stored") {
			continue
		}
		let chosen: StoredCover | undefined
		for (const s of arm.matches) {
			if (s === m || s.kind !== "stored") {
				continue
			}
			const cover = coveredBy(s, m, m.relation, laws)
			if (cover === undefined || reaches(s, m)) {
				continue
			}
			if (cover.kind === "read") {
				chosen = { by: s, cover }
				break
			}
			chosen ??= { by: s, cover }
		}
		assigned.set(m, chosen ?? "uncovered")
	}
	return assigned
}

/** The sibling that covers a stored match (`assignedCovers`), and how. */
interface StoredCover {
	readonly by: StoredMatch
	readonly cover: Cover
}

/** A stored match's cover (StoredCover), or `uncovered` where no sibling covers it. */
type StoredCovering = StoredCover | "uncovered"

/** How a sibling covers a match (Cover), or `uncovered` where none does. */
type Covering = Cover | "uncovered"

/**
 * How a sibling of `m` in `arm` covers `m`'s reads of the written relation `relation` (Cover), none where none does or
 * `m` reads no row of it: a stored match by its arm's assignment (`assigned`, `assignedCovers`); a definition or a
 * fold, which covers no sibling, by any stored sibling that covers it (`coveredBy`), every such sibling's chain ending
 * at a match the assignment covers by nothing. A cover of every field read is taken before one of a key. Every arm at
 * every depth is so covered, a definition's, a group's body and a negated query's alike: a fact the arm gains through
 * R's added rows at `m` is then one it gains through the sibling's added rows, which the sibling's own touch reads, or
 * its chain's next link's.
 */
const coverOf = (
	arm: LiveArm,
	m: ArmMatch,
	relation: string,
	laws: CoverFacts,
	assigned: ReadonlyMap<StoredMatch, StoredCovering>
): Covering => {
	if (!readsRelation(m, relation)) {
		return "uncovered"
	}
	if (m.kind === "stored") {
		const stored = assigned.get(m) ?? "uncovered"
		return stored === "uncovered" ? stored : stored.cover
	}
	let keyed: Cover | undefined
	for (const s of arm.matches) {
		if (s === m || s.kind !== "stored") {
			continue
		}
		const c = coveredBy(s, m, relation, laws)
		if (c?.kind === "read") {
			return c
		}
		keyed ??= c
	}
	return keyed ?? "uncovered"
}

/**
 * A negation of the written relation R whose loss a sibling arm regains outright (`regainOf`), the clock's class: the fields of
 * R the negation binds, and R's clocks the sibling reads, each stated no earlier than a clock of its scope.
 */
export interface Regained {
	readonly kind: "clock"
	readonly fields: NonEmptyReadonlyArray<string>
	readonly clocks: NonEmptyReadonlyArray<string>
}

/** Why a probe of the rows a write adds to a relation spares an occurrence of it (`coversOf`): a cover, or a regain. */
export type Proved = Cover | Regained

/**
 * Whether two terms, the first's variables renamed by `named` (each of its arm's to the sibling's it pairs with), are one
 * canonically, source locations aside; a variable `named` pairs with none makes them none.
 */
const sameTerm = (
	a: InferredExpr,
	b: InferredExpr,
	named: (id: string) => string | undefined
): boolean => {
	if (![...varsOf(a, new Set<string>())].every((id) => named(id) !== undefined)) {
		return false
	}
	const renamed = mapLeaves(a, {
		var: (id) => {
			const to = named(id)
			return to === undefined ? undefined : varRef(to)
		},
		field: () => undefined
	})
	return ownedText(renamed, withoutSourceLocs) === ownedText(b, withoutSourceLocs)
}

/** Whether two bindings bind the same fields, each to one term under `named` (`sameTerm`). */
const sameBindings = (
	a: InferredBindings,
	b: InferredBindings,
	named: (id: string) => string | undefined
): boolean =>
	sameOrder(Object.keys(a).toSorted(compareStrings), Object.keys(b).toSorted(compareStrings)) &&
	Object.entries(a).every(([f, e]) => {
		const other = b[f]
		return other !== undefined && sameTerm(e, other, named)
	})

/**
 * The pairing of an arm's variables with a sibling's (`regainBy`), its matches and the sibling's `matches` place by
 * place: each of one stored relation, or of one definition's arms, binding the same fields, a variable paired once and
 * with one variable, any other term the same; none where a pair differs.
 */
const pairedMatches = (
	arm: ReadonlyArray<ArmMatch>,
	matches: ReadonlyArray<ArmMatch>
): ReadonlyMap<string, string> | undefined => {
	const paired = new Map<string, string>()
	const taken = new Set<string>()
	const pair = (a: InferredExpr, b: InferredExpr): boolean => {
		if (a.kind !== "var" || b.kind !== "var") {
			return sameTerm(a, b, (id) => paired.get(id))
		}
		const known = paired.get(a.var)
		if (known !== undefined) {
			return known === b.var
		}
		if (taken.has(b.var)) {
			return false
		}
		paired.set(a.var, b.var)
		taken.add(b.var)
		return true
	}
	const sameSource = (a: ArmMatch, b: ArmMatch): boolean => {
		switch (a.kind) {
			case "stored":
				return b.kind === "stored" && a.relation === b.relation
			case "defined":
				return (
					b.kind === "defined" &&
					ownedText(a.arms, withoutSourceLocs) === ownedText(b.arms, withoutSourceLocs)
				)
			case "grouped":
				return false
		}
	}
	const each =
		arm.length === matches.length &&
		arm.every((a, j) => {
			const b = matches[j]
			const fields = Object.keys(a.bindings).toSorted(compareStrings)
			return (
				b !== undefined &&
				sameSource(a, b) &&
				sameOrder(fields, Object.keys(b.bindings).toSorted(compareStrings)) &&
				fields.every((f) => {
					const x = a.bindings[f]
					const y = b.bindings[f]
					return x !== undefined && y !== undefined && pair(x, y)
				})
			)
		})
	return each ? paired : undefined
}
/**
 * What a sibling arm B regains of the facts `arm` A loses through its negation `n` of a definition D (`regainOf`): D as
 * the facts the write moves of it are read (`definition`), a stored relation's one match binding every field B reads of
 * it, where the negation's own arm binds N alone; the fields X of D, beyond the fields N `n` binds, that B reads of the
 * fact r of D that withdraws a fact f of A, sorted, which the facts the write moves of D deliver beside N
 * (`relaxedOf`); the ways B can fail to hold f through r (`lost`), each a
 * condition over A's variables and r's fields (`regionId`), the complement of one of B's statements about r; and, where
 * none is left, every one refuted by the clock, the outright regain (Regained), which no probe of the rows D gains reads.
 */
interface Regain {
	readonly definition: Pick<Negation, "source" | "arms">
	readonly fields: ReadonlyArray<string>
	readonly lost: ReadonlyArray<InferredExpr>
	readonly whole: Regained | undefined
}

/** The comparison that holds exactly where each fails, over values that are never null. */
const complementOf: { readonly [Op in CompareOp]: CompareOp } = {
	eq: "ne",
	ne: "eq",
	lt: "ge",
	le: "gt",
	gt: "le",
	ge: "lt"
}

/** Whether the match `m` reads what the negation of `source`, its arms `arms`, negates. */
const readsNegated = (
	source: NegatedSource,
	arms: ReadonlyArray<LiveArm>,
	m: ArmMatch
): m is StoredMatch | DefinedMatch =>
	source.kind === "relation"
		? m.kind === "stored" && m.relation === source.name
		: m.kind === "defined" &&
			ownedText(m.arms, withoutSourceLocs) === ownedText(arms, withoutSourceLocs)

/**
 * The regain of `arm`'s negation `n` by the first sibling among `arms` that regains it (Regain), none where none does.
 *
 * A sibling B regains `n` where B reads every match of A as A reads it (`pairedMatches`), beside one match m of what `n`
 * negates, D, binding the fields N `n` binds as `n` binds them; every condition of A, and any more; the head of A; and
 * no negation but A's declared before `n`. Let a fact r of D that the write gains withdraw a fact f of A through `n`. B
 * holds f through r exactly where m's every other field agrees with r (a field bound to a term of A's variables, a literal,
 * or a variable m binds twice: an equality of r's field) and B's every further condition holds of f and r: where one
 * fails, the complement of that one holds (`lost`). So a fact of A the write withdraws through `n` that no arm holds at
 * COMMIT is a candidate of one complement, each a probe's candidate of its own (`relaxedOf`), read as A's matches that
 * reach its rule's terms or the complement's variables and A's negations declared before `n`, each as it stands at
 * COMMIT; a fact B holds through r is held by the definition, and the rule's, at COMMIT.
 *
 * The negations before `n` keep it sound. Let a write withdraw f, and S be the negations of A that block f at COMMIT and
 * did not before; S holds a negation, or f's withdrawal is a removed match's, whose probe reads every negation dropped
 * (`relaxedOf`). The first of S in A's order is `n`: no negation before it blocks f at COMMIT, those B reads among them,
 * so where B fails to hold f through r one complement holds, and its candidate reads every negation before `n` as letting
 * f through. A sibling that reads a negation after `n` would read it blocking f at COMMIT and regain nothing.
 *
 * A complement the clock refutes is no candidate (`clockImplied`): D is a closed relation R, and B states a clock of R
 * no earlier than a clock of A's matches of its scope at the same key, `x <= r.at`, which every writer's stamp makes true
 * of a row R gains (ir/instant.ts scopeOrder, physical/ddl/clocked.ts), so its complement holds of none; R is closed, so
 * no write moves a row of it to N, a data step, the one writer that may, re-checking every rule over it whole
 * (physical/ddl/recheck.ts). Where every complement is so refuted, B regains every fact `n` withdraws (`whole`): no probe
 * of the rows R gains reads `n` (`occurrencesOf`). Where one is left, its candidates are read at r: an end of a candidate
 * session reads the session's responses after the end's instant, a key range, where a reference instant, which a caller
 * may state earlier than the responses, leaves `at > end.at` to read (qti-pie's "Inside a candidate session").
 */
const regainOf = (
	arms: ReadonlyArray<LiveArm>,
	arm: LiveArm,
	n: Negation,
	laws: CoverFacts | undefined
): Regain | undefined => {
	const earlier = arm.negated.slice(0, arm.negated.indexOf(n))
	for (const b of arms) {
		const regain = b === arm ? undefined : regainBy(arm, n, earlier, b, laws)
		if (regain !== undefined) {
			return regain
		}
	}
	return undefined
}

/** How `b` regains what `arm`'s negation `n` withdraws (`regainOf`), `earlier` the negations of `arm` before `n`. */
const regainBy = (
	arm: LiveArm,
	n: Negation,
	earlier: ReadonlyArray<Negation>,
	b: LiveArm,
	laws: CoverFacts | undefined
): Regain | undefined => {
	const fields = Object.keys(n.bindings).toSorted(compareStrings)
	if (b.matches.length !== arm.matches.length + 1 || !isNonEmpty(fields)) {
		return undefined
	}
	for (const [at, r] of b.matches.entries()) {
		if (!readsNegated(n.source, n.arms, r)) {
			continue
		}
		const rest = b.matches.filter((_, j) => j !== at)
		const paired = pairedMatches(arm.matches, rest)
		if (paired === undefined) {
			continue
		}
		const named = (id: string): string | undefined => paired.get(id)
		const agrees =
			fields.every((f) => {
				const negated = n.bindings[f]
				const read = r.bindings[f]
				return negated !== undefined && read !== undefined && sameTerm(negated, read, named)
			}) &&
			b.negated.every((y) =>
				earlier.some(
					(x) =>
						ownedText(x.source, withoutSourceLocs) === ownedText(y.source, withoutSourceLocs) &&
						ownedText(x.arms, withoutSourceLocs) === ownedText(y.arms, withoutSourceLocs) &&
						sameBindings(x.bindings, y.bindings, named)
				)
			) &&
			arm.where.every((c) => b.where.some((d) => sameTerm(c, d, named))) &&
			sameBindings(arm.head, b.head, named)
		if (!agrees) {
			continue
		}
		const regain = regainThrough(arm, b, r, rest, fields, paired, laws)
		if (regain !== undefined) {
			return regain
		}
	}
	return undefined
}

/**
 * What `b` regains through its match `r` of what the negation at `fields` withdraws (`regainBy`), `rest` its other
 * matches, `paired` A's variables to B's: none where a statement of B about r has no complement (a condition that is no
 * comparison) or reads a variable neither A nor r binds.
 */
const regainThrough = (
	arm: LiveArm,
	b: LiveArm,
	r: StoredMatch | DefinedMatch,
	rest: ReadonlyArray<ArmMatch>,
	fields: NonEmptyReadonlyArray<string>,
	paired: ReadonlyMap<string, string>,
	laws: CoverFacts | undefined
): Regain | undefined => {
	const inverse = new Map([...paired].map(([a, x]) => [x, a] as const))
	const named = (id: string): string | undefined => paired.get(id)
	const clocked = laws !== undefined && r.kind === "stored" && laws.closed(r.relation)
	const own = new Map<string, InferredExpr>()
	const clocks = new Map<string, ClockOrder>()
	const stamped: Array<string> = []
	const agreements: Array<InferredExpr> = []
	const read = Object.keys(r.bindings)
		.filter((f) => !fields.includes(f))
		.toSorted(compareStrings)
	for (const f of read) {
		const e = defined(r.bindings[f], `the binding of ${f} the match reads`)
		const value = varRef(regionId(f))
		if (e.kind !== "var" || inverse.has(e.var) || own.has(e.var)) {
			agreements.push(equal(e, value))
			continue
		}
		own.set(e.var, value)
		const order = clocked ? laws.clock(r.relation, f) : undefined
		if (order !== undefined) {
			clocks.set(e.var, order)
			stamped.push(f)
		}
	}
	const regionVars = new Set(read.map(regionId))
	const asArm = (e: InferredExpr): InferredExpr | undefined =>
		[...varsOf(e, new Set<string>())].every(
			(id) => inverse.has(id) || own.has(id) || regionVars.has(id)
		)
			? mapLeaves(e, {
					var: (id) => {
						const a = inverse.get(id)
						return a === undefined ? own.get(id) : varRef(a)
					},
					field: () => undefined
				})
			: undefined
	const further = b.where.filter((d) => !arm.where.some((c) => sameTerm(c, d, named)))
	const lost: Array<InferredExpr> = []
	for (const d of [...agreements, ...further]) {
		if (r.kind === "stored" && clocked && clockImplied(d, rest, r, clocks, laws)) {
			continue
		}
		const complement = d.kind === "compare" ? asArm({ ...d, op: complementOf[d.op] }) : undefined
		if (complement === undefined) {
			return undefined
		}
		lost.push(complement)
	}
	return {
		definition:
			r.kind === "stored"
				? { source: { kind: "relation", name: r.relation }, arms: [matchArm(r)] }
				: { source: r.source, arms: r.arms },
		fields: read,
		lost,
		whole:
			lost.length === 0 && isNonEmpty(stamped)
				? { kind: "clock", fields, clocks: stamped }
				: undefined
	}
}

/** The arm of one match of the stored relation `r` reads, binding every field `r` binds to a variable it derives. */
const matchArm = (r: StoredMatch): LiveArm => {
	const fields = Object.keys(r.bindings).toSorted(compareStrings)
	const bound = Object.fromEntries(fields.map((f) => [f, varRef(regainedId(f))] as const))
	return {
		vars: fields.map((f) => ({
			id: regainedId(f),
			origin: { relation: r.relation, field: f },
			loc: r.loc
		})),
		matches: [{ kind: "stored", relation: r.relation, bindings: bound, loc: r.loc }],
		where: [],
		head: bound,
		negated: []
	}
}

/** The variable a regain's arm of a stored relation reads `field` in (`matchArm`). */
const regainedId = (field: string): string => `regained.${field}`

/**
 * Whether a sibling's condition `d` is one the clock implies of a row its match `r` of R reads (`regainThrough`): `x <=
 * w` or `w >= x`, w the variable of a clock of `r` (`clocks`), x a variable a stored match of `rest` binds to a clock of
 * the same scope (ir/instant.ts sameHead), that match binding the scope's key at the variables `r` binds its own at.
 */
const clockImplied = (
	d: InferredExpr,
	rest: ReadonlyArray<ArmMatch>,
	r: StoredMatch,
	clocks: ReadonlyMap<string, ClockOrder>,
	laws: CoverFacts
): boolean => {
	if (d.kind !== "compare" || (d.op !== "le" && d.op !== "ge")) {
		return false
	}
	const [earlier, later] = d.op === "le" ? [d.left, d.right] : [d.right, d.left]
	const order = later.kind === "var" ? clocks.get(later.var) : undefined
	if (earlier.kind !== "var" || order === undefined) {
		return false
	}
	return rest.some(
		(x) =>
			x.kind === "stored" &&
			Object.entries(x.bindings).some(([f, e]) => {
				const theirs =
					e.kind === "var" && e.var === earlier.var ? laws.clock(x.relation, f) : undefined
				return (
					theirs !== undefined &&
					sameHead(theirs.head, order.head) &&
					theirs.key.length === order.key.length &&
					theirs.key.every((k, i) => {
						const mine = x.bindings[k.name]
						const at = order.key[i]
						const other = at === undefined ? undefined : r.bindings[at.name]
						return mine?.kind === "var" && other?.kind === "var" && mine.var === other.var
					})
				)
			})
	)
}

/**
 * How a write of `relation` on `side` touches the match `m` of `arm` (Touch): as `matchTouches` reads it, but where a
 * sibling covers it (`coverOf`, by the walk's proofs, MovedMemo `cover`), not at all on the side of what the write adds,
 * every fact it would gain or move there another touch's.
 */
const occurrenceTouches = (
	arm: LiveArm,
	m: ArmMatch,
	relation: string,
	side: ProbeSide,
	depth: number,
	memo: MovedMemo,
	loc: SourceLoc
): ReadonlyArray<Touch> =>
	side === "added" && memo.cover(arm, m) !== "uncovered"
		? []
		: matchTouches(m, relation, side, depth, memo, loc)

/**
 * The candidates of the facts of `arms` a transaction's write of `relation` on `side` may add, each beside its arm, by
 * the touches of each match a sibling does not cover on that side (`occurrenceTouches`):
 *
 * - by a match that gains facts (Touch `added`): a stored relation's rows added, or an aggregating rule's groups it
 *   touched as they stand (`gainedBy`);
 * - by a negation that no longer blocks them: what the write withdraws of the negated definition (`movedThrough`), the
 *   arm over it (`movedBy`), its every match, condition and negation read as it stands at COMMIT.
 */
const gainedOf = <A extends LiveArm>(
	arms: ReadonlyArray<A>,
	relation: string,
	side: ProbeSide,
	depth: number,
	memo: MovedMemo,
	loc: SourceLoc
): ReadonlyArray<{ readonly arm: A; readonly candidate: Candidate }> => [
	...arms.flatMap((arm) =>
		arm.matches.flatMap((m, at) =>
			occurrenceTouches(arm, m, relation, side, depth, memo, loc).flatMap((t) =>
				t.direction === "added"
					? [
							{
								arm,
								candidate: gainedBy(arm, m, at, definitionsKeyed(arm, t.region, depth, loc))
							}
						]
					: []
			)
		)
	),
	...arms.flatMap((arm) =>
		arm.negated.flatMap((n) =>
			movedThrough(n, n, [], "added", relation, side, depth, memo, loc).map((moved) => ({
				arm,
				candidate: movedBy(
					arm,
					negationTouched(n, moved),
					moved,
					depth,
					() => ({ kept: arm.matches, dropped: [] }),
					[],
					() => arm.negated
				)
			}))
		)
	)
]

/**
 * `region` read at its keys alone (Region `groups` `lost`): the groups or the definition's facts at those keys, each
 * other field free, never read again as they stand, which only a reader of the facts themselves needs (`relaxedOf`).
 */
const keyed = (region: Region): Region =>
	region.kind === "groups" ? { ...region, read: { kind: "lost" } } : region

/**
 * `region` as an arm that reads a definition of several rules as it stands (DefinedMatch) reads its rows, nested
 * `depth` deep: a delta's rows as a set of the keys they hold, every field of them, a step the arm reads through
 * channels (Region `groups`), as touched groups are read, so the definition is read at the keys a row binds it at,
 * restricted inside to them (analysis/theory/navigate.ts boundInside), where beside the delta's rows as a join
 * navigation read it whole, every unit's facts, before the delta's first row; any other region, and any region of an
 * arm that reads no such definition, as it is.
 */
const definitionsKeyed = (
	arm: Pick<LiveArm, "matches">,
	region: Region,
	depth: number,
	loc: SourceLoc
): Region =>
	region.kind === "delta" && arm.matches.some((m) => m.kind === "defined")
		? {
				kind: "groups",
				depth,
				touched: queryOf(
					[
						overRegion(
							region,
							ruleDesc(
								[],
								[],
								[],
								Object.fromEntries(region.fields.map((f) => [f, varRef(regionId(f))] as const)),
								loc
							),
							loc
						)
					],
					loc
				),
				keys: region.fields,
				read: { kind: "lost" }
			}
		: region

/**
 * The candidate of the facts of `arm` that a regain's complement `lost` leaves withdrawn through the negation `n`, by
 * the facts `moved` of what it negates (Regain `lost`): those of the moved facts' candidate (`movedBy`) for which
 * `lost` holds, A's negations declared before `n`, `earlier`, read as they stand. The matches of the arm the complement
 * reaches and the rule's terms, `seeds`, do not, `folded` (the visits of an end other than its own), are read with the
 * moved facts as the candidate's region, a step of its own (`movedRegion`), beside the complement, the arm's conditions
 * over them alone and the negations before `n` over them alone, delivering the variables they bind (`heldField`); the
 * candidate reads the arm's other matches at those, so a navigation of the region's few rows, each filtered as it is
 * read, starts the read of the arm's others (analysis/theory/navigate.ts: a negation is a filter of its chain's end),
 * where read among them every snapshot of the earlier visits was read before a suspension filtered its visit. With none
 * folded, the complement is a condition of the candidate itself, a key range of a match its terms reach.
 */
const complementCandidate = (
	arm: LiveArm,
	n: Negation,
	moved: Moved,
	lost: InferredExpr,
	earlier: ReadonlyArray<Negation>,
	seeds: ReadonlySet<string>,
	depth: number,
	loc: SourceLoc
): Candidate => {
	const touched = negationTouched(n, moved)
	const bound = regionBound(touched, movedRegion(moved, depth))
	const all: Relaxed = { kept: arm.matches, dropped: [] }
	const byTerms = reaching(all, seeds, bound).kept
	const own = new Set(arm.vars.map((v) => v.id))
	const folded = reaching(
		all,
		new Set([...varsOf(lost, new Set<string>())].filter((v) => own.has(v))),
		bound
	).kept.filter((m) => !byTerms.includes(m))
	const readable = (h: Held): ReadonlyArray<Negation> =>
		earlier.filter((x) =>
			Object.values(x.bindings).every((e) => !h.unbound(mapLeaves(e, h.leaves)))
		)
	const relax = (t: InferredBindings, region: Region): Relaxed =>
		reaching(
			{ kept: arm.matches.filter((m) => !folded.includes(m)), dropped: folded },
			seeds,
			regionBound(t, region)
		)
	const fromRegion = new Map(
		Object.entries(touched).flatMap(([f, e]) =>
			e.kind === "var" ? [[e.var, varRef(regionId(f))] as const] : []
		)
	)
	const leaves: LeafRewrite = { var: (id) => fromRegion.get(id), field: () => undefined }
	const inRegion = (e: InferredExpr): InferredExpr => mapLeaves(e, leaves)
	const foldedVars = [...boundVars(folded)].filter((v) => !fromRegion.has(v))
	const within = new Set([...foldedVars, ...fromRegion.keys()])
	const over = (e: InferredExpr): boolean =>
		[...varsOf(e, new Set<string>())].every((v) => within.has(v) || !own.has(v))
	if (folded.length === 0 || !folded.every((m) => Object.values(m.bindings).every(over))) {
		return movedBy(arm, touched, moved, depth, relax, [lost], readable)
	}
	const held = Object.fromEntries(foldedVars.map((v, i) => [heldField(i), varRef(v)] as const))
	const region: Moved = {
		fields: [...moved.fields, ...Object.keys(held)],
		query: queryOf(
			[
				overRegion(
					movedRegion(moved, depth + 1),
					ruleDesc(
						arm.vars.filter((v) => foldedVars.includes(v.id)),
						folded.map((m) => ({ ...matchDesc(m), bindings: mapBindings(m.bindings, leaves) })),
						[
							inRegion(lost),
							...arm.where.filter(over).map(inRegion),
							...earlier
								.filter((x) => Object.values(x.bindings).every(over))
								.flatMap((x) => absentsOf({ ...x, bindings: mapBindings(x.bindings, leaves) }, loc))
						],
						{
							...Object.fromEntries(moved.fields.map((f) => [f, varRef(regionId(f))] as const)),
							...held
						},
						loc
					),
					loc
				)
			],
			loc
		)
	}
	return movedBy(arm, { ...touched, ...held }, region, depth, relax, [], readable)
}

/** The field a complement's region delivers the `i`-th variable its folded matches bind in (`complementCandidate`). */
const heldField = (i: number): string => `held${String(i)}`

/**
 * The candidates of the facts of `arms` a transaction's write of `relation` on `side` may move in `direction`, each
 * beside its arm and relaxed (`relaxation`), `seeds` the terms each arm's candidates are judged at:
 *
 * - by a match whose facts move that way (Touch `direction`): a stored relation's rows written on that side, an
 *   aggregating rule's groups it touched, or what it moves of a definition (DefinedMatch). The occurrence is held to
 *   its region at its keys (`keyed`), the matches before it in the arm's relaxation order (`relaxation`, seeded at the
 *   terms) that reach a term its region leaves unbound (`reaching`) are read as they stand, and the others are
 *   dropped, every term only they bind unbound. Where the facts
 *   are withdrawn, a fact whose rows the transaction removes from several matches is still withdrawn by the first of
 *   them in that order, whose probe reads none of the later ones; where they are added, the facts each candidate holds
 *   are a superset of those its match adds, each of which stands at COMMIT on every match. The arm's negations are
 *   dropped too: a fact the transaction both withdraws and blocks, its row deleted and a row of a negated relation
 *   inserted, is withdrawn by the delete, whose probe reads no insert, where the insert's probe reads the row as it
 *   stands, deleted;
 * - by a negation that moves them that way: what the write moves of the negated definition the other way
 *   (`movedThrough`), the arm's matches that reach a term its region leaves unbound (`reaching`) read as they
 *   stand, its other matches and its negations dropped. Where a sibling arm regains what the negation withdraws
 *   (`regainOf`), the facts a write withdraws through it are read at the fields the sibling reads of the withdrawing
 *   fact too, once for each way the sibling can fail to hold them (Regain `lost`), its matches reaching that
 *   condition's variables too and the arm's negations before this one read as they stand; none where the sibling
 *   regains them all. A suspension of a candidate session, withdrawing the facts of the session's open arm, reads the
 *   session's responses after its instant alone, which the suspended arm does not hold, where it read every response
 *   of the sitting (test/pg/laws/rule-unit-slope).
 *
 * What a containment's target loses is read so (`lostRows`), its rows judged against the target as it stands, as is
 * what a write moves of a definition (`movedOf`) either way, a superset its every reader reads again as it stands.
 */
const relaxedOf = <A extends LiveArm>(
	arms: ReadonlyArray<A>,
	direction: ProbeSide,
	seeds: (arm: A) => ReadonlyArray<InferredExpr>,
	relation: string,
	side: ProbeSide,
	depth: number,
	memo: MovedMemo,
	loc: SourceLoc
): ReadonlyArray<{ readonly arm: A; readonly candidate: Candidate }> => {
	const seedsOf = (arm: A): ReadonlySet<string> =>
		seeds(arm).reduce((into, s) => varsOf(s, into), new Set<string>())
	return [
		...arms.flatMap((arm) =>
			arm.matches.flatMap((m, at) =>
				occurrenceTouches(arm, m, relation, side, depth, memo, loc).flatMap((t) => {
					if (t.direction !== direction) {
						return []
					}
					const region = keyed(definitionsKeyed(arm, t.region, depth, loc))
					const armSeeds = seedsOf(arm)
					const r = reaching(
						relaxation(arm.matches, armSeeds, at),
						armSeeds,
						regionBound(m.bindings, region)
					)
					return [
						{
							arm,
							candidate: candidateOf(
								arm,
								held(m.bindings, region, new Set(), r.kept, r.dropped, arm.where),
								[]
							)
						}
					]
				})
			)
		),
		...arms.flatMap((arm) =>
			arm.negated.flatMap((n) => {
				const relax = (touched: InferredBindings, region: Region): Relaxed =>
					reaching({ kept: arm.matches, dropped: [] }, seedsOf(arm), regionBound(touched, region))
				const regain = direction === "removed" ? memo.regain(arms, arm, n) : "unregained"
				const moved = movedThrough(
					n,
					regain === "unregained" ? n : regain.definition,
					regain === "unregained" ? [] : regain.fields,
					direction,
					relation,
					side,
					depth,
					memo,
					loc
				)
				const plain = (m: Moved): Candidate =>
					movedBy(arm, negationTouched(n, m), m, depth, relax, [], () => [])
				if (regain === "unregained") {
					return moved.map((m) => ({ arm, candidate: plain(m) }))
				}
				const earlier = arm.negated.slice(0, arm.negated.indexOf(n))
				return moved.flatMap((m) =>
					regain.fields.every((f) => m.fields.includes(f))
						? regain.lost.map((lost) => ({
								arm,
								candidate: complementCandidate(arm, n, m, lost, earlier, seedsOf(arm), depth, loc)
							}))
						: [{ arm, candidate: plain(m) }]
				)
			})
		)
	]
}

/**
 * The rows of the facts of the rule's breaking side a transaction's write of `relation` on `side` may add (`gainedOf`):
 * each its arm over its candidate, the arm's head and terms read through the candidate's region, its negations among
 * its conditions.
 */
const gainedRows = (
	rule: ProbedRule,
	relation: string,
	side: ProbeSide,
	memo: MovedMemo,
	loc: SourceLoc
): ReadonlyArray<ProbeRow> =>
	gainedOf(breakingArms(rule), relation, side, 0, memo, loc).map(({ arm, candidate }) =>
		candidateRow(rule, arm, candidate, loc)
	)

/**
 * The rows of the target tuples of a containment a transaction's write of `relation` on `side` may withdraw (`relaxedOf`,
 * seeded at each target arm's terms): each the source tuples that agree with the candidate on its bound terms, every term its region left unbound a wildcard, a row per arm of the
 * source. The arm's negations are dropped: the meeting part judges each row against the target, so a candidate the
 * dropped matches or negations would have excluded is judged against the target all the same.
 */
const lostRows = (
	rule: Extract<ProbedRule, { readonly kind: "contained" }>,
	relation: string,
	side: ProbeSide,
	memo: MovedMemo,
	loc: SourceLoc
): ReadonlyArray<ProbeRow> =>
	relaxedOf(rule.to.arms, "removed", (arm) => arm.terms, relation, side, 0, memo, loc).flatMap(
		({ arm, candidate: c }) => {
			const mappedTerms = arm.terms.map((t) => mapLeaves(t, c.leaves))
			const bound = mapNonEmpty(arm.terms, (t, i): InferredExpr => {
				const mapped = mappedTerms[i] ?? t
				return c.unbound(mapped) ? varRef(wildcardId(i)) : mapped
			})
			const wilds = mappedTerms.flatMap((t, i) =>
				c.unbound(t) ? [{ id: wildcardId(i), origin: undefined, loc }] : []
			)
			return tuples(rule.from, bound, loc).map((met): ProbeRow => ({
				region: c.region,
				rule: ruleDesc(
					[...c.vars, ...wilds],
					[...c.matches.map(matchDesc), { ...met, loc }],
					conditionsOf(c, loc),
					termHead(bound),
					loc
				)
			}))
		}
	)

/**
 * The place of an arm's anchor in the check over every row (`everyRowProbe`), -1 where it matches no stored relation:
 * its first match of a stored relation, read as it stands, unless the arm reads that match whole (`readsEvery`) and a
 * containment over every row (CoverFacts `between`) places another of its stored matches in it at the variables both
 * bind; then that contained match, each of whose rows meets a row of the first, so the check reads the
 * contained relation's rows and seeks the first's at them, never the first's every row beside the few it holds (a rare
 * mark beside an item, Rare in Item at their key). A first match the arm restricts, at a literal or by a condition of
 * its own, stays the anchor: it may hold fewer rows than the contained match.
 */
const anchorAt = (arm: SideArm, stored: (relation: string) => boolean, proofs: Proofs): number => {
	const storedAt = arm.matches.flatMap((m, i): ReadonlyArray<readonly [StoredMatch, number]> =>
		m.kind === "stored" && stored(m.relation) ? [[m, i]] : []
	)
	/** The variables `m` binds its fields to. */
	const varsBound = (m: StoredMatch): ReadonlySet<string> =>
		new Set(Object.values(m.bindings).flatMap((b) => (b.kind === "var" ? [b.var] : [])))
	/** Whether a containment over every row of `m`'s relation places each row `m` reads in a row `n` reads: its pairs
	 * bind the same terms in both, and cover every variable both bind, so no variable `n` shares with `m` stays free. */
	const containedIn = (m: StoredMatch, n: StoredMatch): boolean => {
		const shared = [...varsBound(m)].filter((v) => varsBound(n).has(v))
		return (
			proofs.kind === "facts" &&
			proofs.facts.between(m.relation, n.relation).some(
				(c) =>
					c.pairs.length > 0 &&
					c.pairs.every((p) => {
						const a = m.bindings[p.from]
						const b = n.bindings[p.to]
						return a !== undefined && b !== undefined && sameTerm(a, b, (id) => id)
					}) &&
					shared.every((v) =>
						c.pairs.some((p) => {
							const b = n.bindings[p.to]
							return b?.kind === "var" && b.var === v
						})
					)
			)
		)
	}
	/** Whether the arm reads every row of `n`: each field it binds a variable of its own, none twice, and no condition
	 * or negation of the arm restricts `n`'s rows alone, reading its variables and none another match binds (a
	 * negation's own variables among them), so a row of the contained match meets one row of `n` the arm reads. A
	 * condition over `n`'s variables and another match's restricts their pairs, which the chain from the contained
	 * match reads one a row. */
	const readsEvery = (n: StoredMatch): boolean => {
		const bound = Object.values(n.bindings)
		const nVars = varsBound(n)
		if (nVars.size !== bound.length) {
			return false
		}
		const elsewhere = new Set(storedAt.flatMap(([m]) => (m === n ? [] : [...varsBound(m)])))
		const own = (read: ReadonlySet<string>): boolean =>
			[...read].some((v) => nVars.has(v)) &&
			[...read].every((v) => nVars.has(v) || !elsewhere.has(v))
		const restricts = [
			...arm.where.map((w) => {
				const read = new Set<string>()
				varsOf(w, read)
				return read
			}),
			...arm.negated.map((g) => {
				const read = new Set<string>()
				for (const b of Object.values(g.bindings)) {
					varsOf(b, read)
				}
				return read
			})
		]
		return !restricts.some(own)
	}
	const first = storedAt[0]
	if (first === undefined) {
		return -1
	}
	const [n, at] = first
	const contained = readsEvery(n)
		? storedAt.find(([m, i]) => i !== at && containedIn(m, n))
		: undefined
	return (contained ?? first)[1]
}

/**
 * The relations a probed rule's check over every row starts from (`everyRowProbe`): each breaking arm's anchor's, the
 * relation every fact of the arm reads a row of, as `anchors` reads them; `standing` where an arm anchors on no stored
 * relation, read as it stands. Where none of them holds a row, no arm holds a fact, and the check finds none.
 */
export const everyRowStarts = <S>(
	rule: ProbedRule,
	stored: (relation: string) => boolean,
	proofs: Proofs,
	anchors: (relations: NonEmptyReadonlyArray<string>) => S
): S | { readonly kind: "standing" } => {
	const starts: Array<string> = []
	for (const arm of breakingArms(rule)) {
		const anchor = arm.matches[anchorAt(arm, stored, proofs)]
		if (anchor?.kind !== "stored") {
			return { kind: "standing" }
		}
		starts.push(anchor.relation)
	}
	return isNonEmpty(starts) ? anchors(starts) : { kind: "standing" }
}

/**
 * The check of a probed rule over every row, the one the migration that adds the rule runs: the judge of the
 * transaction that writes every row into an installation that holds none, whose net write adds every row of each
 * relation and removes none. Each fact of an arm of the breaking side reads a row of every stored relation the arm
 * matches, so the row of the facts one of its matches adds (`gainedBy`), its region every row of that match's
 * relation, holds every fact of the arm: the arm's first match of a stored relation (`stored`), whose rows the probe
 * reads once, each the start of a chain of lookups (analysis/theory/navigate.ts). An arm of closed relations and
 * aggregating rules' groups alone, which reads no stored row of its own, is read as it stands. The judge's other
 * rows add nothing: that transaction removes no row, so it withdraws no target tuple, and the facts' row is met by the
 * target as it stands, blocked wherever its rows block it. One probe of every arm's row (`probeOf`).
 */
export const everyRowProbe = (
	rule: ProbedRule,
	stored: (relation: string) => boolean,
	proofs: Proofs,
	loc: SourceLoc
): InferredQuery =>
	probeOf(
		rule,
		mapNonEmpty(breakingArms(rule), (arm): ProbeRow => {
			const at = anchorAt(arm, stored, proofs)
			const anchor = arm.matches[at]
			if (anchor?.kind !== "stored") {
				return rowOf(rule, "everyRow", arm, loc)
			}
			return candidateRow(
				rule,
				arm,
				gainedBy(arm, anchor, at, {
					kind: "delta",
					side: "added",
					relation: anchor.relation,
					fields: Object.keys(anchor.bindings)
				}),
				loc
			)
		}),
		loc
	)

/**
 * Whether a write's removal of rows of `relation` withdraws, from a containment's target, only facts no source row holds
 * after the write but one the write itself added (`rowsOf`): the containment's source is `relation` alone, each arm one
 * match of it whose terms are its fields `F`, which hold a key of it (Proofs `keys`); and every target arm reads
 * `relation` only by matches of its own, positive, each binding `F` to the arm's terms, place by place, never inside a
 * definition, a group or a negation. A fact the removal of a row r withdraws then stands at r's values of `F`, a key of
 * `relation`: the one row of it there after the write is one the write added, which the probe of the rows it adds reads
 * against the target as it stands at COMMIT, so no row of the removed side breaks the rule, and its lost rows are none.
 * metis's Assignment ⊆ AssignmentStatus and qti-pie's PartClock ⊆ ClockReach, each target reading its source at the
 * containment's fields, a key of the source: a beacon's put of PartClock probed ClockReach from the row it replaced,
 * which no fact could break.
 */
const withdrawnAtSourceKey = (
	rule: Extract<ProbedRule, { readonly kind: "contained" }>,
	relation: string,
	proofs: Proofs
): boolean => {
	if (proofs.kind === "none") {
		return false
	}
	/** The fields of `relation` a source arm's terms are, place by place, none where a term is no field of its match. */
	const sourceFields = (arm: SideArm): ReadonlyArray<string> | undefined => {
		const [m, ...more] = arm.matches
		if (m.kind !== "stored" || m.relation !== relation || more.length > 0) {
			return undefined
		}
		const fields = arm.terms.map((t) =>
			Object.keys(m.bindings).find((f) => {
				const b = m.bindings[f]
				return b !== undefined && sameTerm(b, t, (id) => id)
			})
		)
		return fields.every((f) => f !== undefined) ? fields : undefined
	}
	const [first, ...rest] = rule.from.arms.map(sourceFields)
	if (
		first === undefined ||
		rest.some((f) => f === undefined || f.join("\u0000") !== first.join("\u0000"))
	) {
		return false
	}
	const fromFields = new Set(first)
	const keys = proofs.facts.keys.get(relation) ?? []
	if (!keys.some((key) => key.every((f) => fromFields.has(f)))) {
		return false
	}
	return rule.to.arms.every((arm) => {
		const direct = arm.matches.filter(
			(m): m is StoredMatch => m.kind === "stored" && m.relation === relation
		)
		const reads = everyRead(arm)
			.flatMap(storedOf)
			.filter((m) => m.relation === relation)
		return (
			reads.length === direct.length &&
			direct.every((m) =>
				first.every((f, i) => {
					const b = m.bindings[f]
					const t = arm.terms[i]
					return b !== undefined && t !== undefined && sameTerm(b, t, (id) => id)
				})
			)
		)
	})
}

/**
 * The rows of `rule` a transaction's write of `relation` on `side` may break it at, each over its region: the facts of
 * its breaking side the write may add (`gainedRows`) and, of a containment, the target tuples it may withdraw
 * (`lostRows`). On the side of what a transaction adds (delta.added, the images the relation holds at COMMIT that it did
 * not hold before, so a row is read from the net write and never again from its table), the gained first; on the side
 * of what it removes (delta.removed, the rows a DELETE or an UPDATE of a column read found), the lost first. A match
 * of the written relation that a sibling covers by `proofs` (`coverOf`) adds no row on the side of what it adds: every
 * fact it gains another row of the rule reads, the sibling's.
 */
const rowsOf = (
	rule: ProbedRule,
	relation: string,
	side: ProbeSide,
	proofs: Proofs,
	loc: SourceLoc
): ReadonlyArray<ProbeRow> => {
	const memo = new MovedMemo(relation, proofs)
	const gained = gainedRows(rule, relation, side, memo, loc)
	const lost =
		rule.kind === "contained" &&
		!(side === "removed" && withdrawnAtSourceKey(rule, relation, proofs))
			? lostRows(rule, relation, side, memo, loc)
			: []
	return side === "added" ? [...gained, ...lost] : [...lost, ...gained]
}

/** The rows of `rule` a transaction's write of `relation` on `side` may break it at (`rowsOf`), each over its region. */
export const probeRows = (
	rule: ProbedRule,
	relation: string,
	side: ProbeSide,
	proofs: Proofs,
	loc: SourceLoc
): ReadonlyArray<InferredRule> =>
	rowsOf(rule, relation, side, proofs, loc).map((row) => overAny(row.region, row.rule, loc))

/**
 * The probe of `rule` over what a transaction wrote of `relation` on `side`, none where the write breaks it at no row:
 * the rule's meeting part over every row the write may break it at (`probeOf`), each row read from the net write's
 * region outward (analysis/theory/navigate.ts), the side its rows meet read by arm (`readAs`): a key's side and a
 * containment's target arm by arm, each negation of the target keyed by the row's terms. `proofs` are the schema's
 * containments, closed under composition, and keys (analysis/theory/unit.ts RegionFacts, `proofsOf`), which every
 * committed state holds.
 */
export const probe = (
	rule: ProbedRule,
	relation: string,
	side: ProbeSide,
	proofs: Proofs,
	loc: SourceLoc
): InferredQuery | undefined => {
	const rows = rowsOf(rule, relation, side, proofs, loc)
	return isNonEmpty(rows) ? probeOf(rule, rows, loc) : undefined
}

/**
 * The facts of a stored relation's definition, its live arms `arms`, that a transaction's write of `relation` on `side`
 * gains, each a rule over its region delivering the definition's heading (analysis/theory/upkeep.ts, a delta program's
 * gained rules): the arm read from the written rows outward, every other match and every negation as it stands at
 * COMMIT (`gainedOf`), what a law's probe reads of a derived side's facts, here every fact itself. So each row is a fact
 * of the definition as the transaction leaves it, and every fact it gains is a row: each derivation of a fact it did not
 * hold reads a row the transaction wrote, or one a negation no longer blocks.
 */
export const gainedFacts = (
	arms: NonEmptyReadonlyArray<LiveArm>,
	relation: string,
	side: ProbeSide,
	loc: SourceLoc,
	proofs: Proofs
): ReadonlyArray<InferredRule> =>
	gainedOf(arms, relation, side, 0, new MovedMemo(relation, proofs), loc).map(
		({ arm, candidate: c }) =>
			overAny(c.region, armRule(c, mapBindings(arm.head, c.leaves), loc), loc)
	)

/**
 * `rules`, the facts a write gains, as one query that evaluates their heads' calls once (Gained of a delta form,
 * analysis/theory/upkeep.ts gainedQuery): where each rule's head computes the same calls of a declared function, its
 * fields `calls` the same terms in each rule but for their variables, the rules are a union `drivers` of their other
 * head fields and the calls' arguments (`a0`, `a1`, …), each argument the variable of its rule the call reads at its
 * place; the calls one rule over the drivers' distinct arguments (`computed`), each call evaluated once for each
 * distinct tuple of them, its projection reading the drivers as a set (analysis/physical/consumers.ts), and read whole,
 * before every step, its rows read from the region alone (analysis/theory/navigate.ts callsOnce); and the facts one
 * rule joining each driver to its arguments' calls. Each arm of a union is navigated apart, so an inlined call in each
 * rule's head ran once for every rule that derives the fact: a closed delta form's gain of a place and its link written
 * in one transaction, three rules each joined to the place's value, compiled the value three times
 * (test/pg/derived/stored's calls); and `computed` read at each read, keyed by the drivers before it, ran its call
 * once per driver: two linked places of one value, compiled twice. The rules as they are where no head calls a
 * function, or where the calls' terms or the fields they leave apart differ between rules.
 */
export const sharedCalls = (
	rules: NonEmptyReadonlyArray<InferredRule>,
	loc: SourceLoc
): InferredQuery => {
	const [first] = rules
	const calls = Object.keys(first.head)
		.filter((f) => callsOf(first.head[f]).size > 0)
		.toSorted(compareStrings)
	if (!isNonEmpty(calls)) {
		return queryOf(rules, loc)
	}
	const named = (j: number): string => `a${j}`
	const fields = Object.keys(first.head).toSorted(compareStrings)
	const plain = fields.filter((f) => !calls.includes(f))
	/**
	 * A rule's call terms, each of `calls` in turn, with their arguments, the variables they read in the order they read
	 * them: none where its head's fields are not the first rule's or a call field holds no scalar term.
	 */
	const callsIn = (
		r: InferredRule
	):
		| { readonly terms: ReadonlyArray<InferredExpr>; readonly args: ReadonlyArray<string> }
		| undefined => {
		if (!sameOrder(Object.keys(r.head).toSorted(compareStrings), fields)) {
			return undefined
		}
		const terms: Array<InferredExpr> = []
		for (const f of calls) {
			const term = r.head[f]
			if (term === undefined || term.kind === "aggregate" || term.kind === "producer") {
				return undefined
			}
			terms.push(term)
		}
		return { terms, args: [...terms.reduce((read, t) => varsOf(t, read), new Set<string>())] }
	}
	/** Call terms with their variables named by their argument's place under `prefix`. */
	const placed = (
		terms: ReadonlyArray<InferredExpr>,
		args: ReadonlyArray<string>,
		prefix: string
	): ReadonlyArray<InferredExpr> => {
		const place = new Map(args.map((a, j) => [a, `${prefix}${named(j)}`] as const))
		return terms.map((term) =>
			mapLeaves(term, {
				var: (id) => varRef(defined(place.get(id), "a call's argument")),
				field: () => undefined
			})
		)
	}
	const shapeOf = (c: {
		readonly terms: ReadonlyArray<InferredExpr>
		readonly args: ReadonlyArray<string>
	}) => ownedText(placed(c.terms, c.args, ""), withoutSourceLocs)
	const ofFirst = callsIn(first)
	if (ofFirst === undefined) {
		return queryOf(rules, loc)
	}
	const shape = shapeOf(ofFirst)
	const argNames = ofFirst.args.map((_, j) => named(j))
	const taken = new Set(fields)
	const each = rules.map((r) => {
		const c = callsIn(r)
		return c === undefined || shapeOf(c) !== shape ? undefined : { rule: r, args: c.args }
	})
	if (each.some((e) => e === undefined) || argNames.some((a) => taken.has(a))) {
		return queryOf(rules, loc)
	}
	const [d0, ...ds] = mapNonEmpty(rules, (rule, i) => {
		const { args } = defined(each[i], "a rule whose calls are the first's")
		return {
			...rule,
			head: {
				...Object.fromEntries(
					plain.map((f) => [f, defined(rule.head[f], "a head field")] as const)
				),
				...Object.fromEntries(args.map((a, j) => [named(j), varRef(a)] as const))
			}
		}
	})
	const drivers: InferredSource = { kind: "query", query: queryOf([d0, ...ds], loc), bind: {} }
	const fresh = (prefix: string, field: string): VarDesc => ({
		id: `${prefix}.${field}`,
		origin: undefined,
		loc
	})
	const computedCalls = placed(ofFirst.terms, ofFirst.args, "in.")
	const computed: InferredSource = {
		kind: "query",
		query: queryOf(
			[
				ruleDesc(
					argNames.map((a) => fresh("in", a)),
					[
						{
							source: drivers,
							bindings: Object.fromEntries(argNames.map((a) => [a, varRef(`in.${a}`)] as const)),
							loc
						}
					],
					[],
					{
						...Object.fromEntries(argNames.map((a) => [a, varRef(`in.${a}`)] as const)),
						...Object.fromEntries(
							calls.map((f, i) => [f, defined(computedCalls[i], "a call's term")] as const)
						)
					},
					loc
				)
			],
			loc
		),
		bind: {}
	}
	const driverFields = [...plain, ...argNames]
	return queryOf(
		[
			ruleDesc(
				[...driverFields.map((f) => fresh("d", f)), ...calls.map((f) => fresh("c", f))],
				[
					{
						source: drivers,
						bindings: Object.fromEntries(driverFields.map((f) => [f, varRef(`d.${f}`)] as const)),
						loc
					},
					{
						source: computed,
						bindings: {
							...Object.fromEntries(argNames.map((a) => [a, varRef(`d.${a}`)] as const)),
							...Object.fromEntries(calls.map((f) => [f, varRef(`c.${f}`)] as const))
						},
						loc
					}
				],
				[],
				{
					...Object.fromEntries(plain.map((f) => [f, varRef(`d.${f}`)] as const)),
					...Object.fromEntries(calls.map((f) => [f, varRef(`c.${f}`)] as const))
				},
				loc
			)
		],
		loc
	)
}

/**
 * The candidates of the facts of a stored relation of heading `heading` that a transaction's write of `relation` on
 * `side` may withdraw from its definition, its live arms `arms`, each a rule over its region delivering a fact
 * (analysis/theory/upkeep.ts, a delta form's lost rules): the facts the write moves out (`relaxedOf`, seeded at the
 * head, what a containment's lost probe reads of its target), each its arm's head read through the candidate. The
 * candidates are a superset of the facts the write withdraws: a fact the definition lost lost each of its derivations,
 * each of which read a row the transaction removed or meets a row a negation reads that the transaction added, which a
 * candidate of that match or of that negation reads. Which of them the definition no longer derives is checked once over
 * their union (`lostQuery`).
 *
 * A candidate that leaves fields of the heading free, fields only a match its relaxation drops binds, reads the facts at
 * the fields it binds from the stored table itself, `stored` (StoredAt): its rows there hold every fact the definition
 * derived before the write that agrees with the candidate, the facts it lost among them. That costs the stored rows at
 * those fields, one range of an index the read requests, so it is read only where the fields it binds hold the stored
 * relation's unit and more: a removed snapshot's facts in each candidate session of its sitting (ledger's
 * SessionSnapshot, its candidate the snapshot, the visit it read dropped), never the learner's whole history. A field
 * the candidate computes from its variables is bound and checked as it stands, a negation binding a column to a term
 * computed from its region (check/checker.ts #negatedTerm): each settled sitting with its learner's number,
 * `Type.base(child)`, is checked at the fact. Undefined where a candidate leaves a field free that no such read delivers
 * (`readAtStored`): no lost rule keeps such a definition (upkeep.ts deltaClassOf).
 */
export const lostFacts = (
	arms: NonEmptyReadonlyArray<LiveArm>,
	relation: string,
	side: ProbeSide,
	heading: NonEmptyReadonlyArray<string>,
	stored: StoredAt,
	loc: SourceLoc,
	proofs: Proofs
): ReadonlyArray<InferredRule> | undefined => {
	const rules: Array<InferredRule> = []
	const candidates = relaxedOf(
		arms,
		"removed",
		(arm) => heading.map((f) => headOf(arm, f, loc)),
		relation,
		side,
		0,
		new MovedMemo(relation, proofs),
		loc
	)
	for (const { arm, candidate: c } of candidates) {
		const derived = Object.fromEntries(
			heading.map((f) => [f, mapLeaves(headOf(arm, f, loc), c.leaves)] as const)
		)
		const read = readAtStored(derived, heading, c.unbound, stored, loc)
		if (read === undefined) {
			return undefined
		}
		rules.push(
			overAny(
				c.region,
				ruleDesc(
					[...c.vars, ...read.vars],
					[...c.matches.map(matchDesc), ...read.matches],
					c.where,
					read.fact,
					loc
				),
				loc
			)
		)
	}
	return rules
}

/**
 * The facts a checked form's write withdraws (analysis/theory/upkeep.ts CheckedLoss): the union of the candidates of
 * every holder's every side (`lostFacts`), each fact read once, kept where no arm of the definition derives it as the
 * transaction leaves its holders: one negation of each arm, met at the fact's heading (`readAs`'s reading of a side),
 * which navigation reads keyed by the fact's fields, since no fact of a union agrees with the row exactly when no fact
 * of any arm does, and an arm whose head holds another literal than a candidate's derives none of its facts, so the
 * candidates are checked by the arms they meet, grouped by them. A fact the definition lost is a candidate the check
 * keeps, and a candidate it still derives is one the check drops, so the rows are exactly the facts the definition lost,
 * and the stored table's rows they meet are its rows the write withdraws. The check is stated once over each group's
 * union, (∪ᵢ Cᵢ) ∧ ¬D, never once per candidate: each candidate that checked the definition again spelt every arm of it
 * again, a lost statement of k candidates over a definition of a arms spelling k · a arms (qti-pie's ItemSessionOpen,
 * four rules, 49 KB a statement, run at every answer). A group of one candidate is checked in place.
 */
export const lostQuery = (
	arms: NonEmptyReadonlyArray<LiveArm>,
	heading: NonEmptyReadonlyArray<string>,
	candidates: NonEmptyReadonlyArray<InferredRule>,
	loc: SourceLoc
): InferredQuery => {
	/** The fact a candidate delivers, its every field a term of its head. */
	const factOf = (c: InferredRule): Readonly<Record<string, InferredExpr>> =>
		Object.fromEntries(
			heading.map((f) => {
				const h = c.head[f]
				if (h === undefined || h.kind === "aggregate" || h.kind === "producer") {
					defect(`a lost fact's candidate delivers its field ${f}`)
				}
				return [f, h] as const
			})
		)
	/** The arms that may derive a candidate's facts: each whose head holds, at every field where both hold a literal,
	 * the candidate's, as navigation reads a union met at literals (navigate.ts); an arm of another literal derives none
	 * of them. */
	const meeting = (fact: Readonly<Record<string, InferredExpr>>): ReadonlyArray<number> =>
		arms.flatMap((a, i) =>
			heading.every((f) => {
				const term = fact[f]
				const head = a.head[f]
				return (
					term?.kind !== "literal" ||
					head?.kind !== "literal" ||
					canonicalEquals(head.value, term.value)
				)
			})
				? [i]
				: []
		)
	/** The check at `fact` against the arms `met`: a negation of each. */
	const absent = (
		fact: Readonly<Record<string, InferredExpr>>,
		met: ReadonlyArray<number>
	): ReadonlyArray<InferredExpr> =>
		met.map((i): InferredExpr => {
			const a = defined(arms[i], "an arm a candidate meets")
			return { kind: "absent", source: imported([armRule(a, a.head, loc)], loc), bindings: fact }
		})
	const factVar = (f: string): string => `lost.${f}`
	const fact = Object.fromEntries(heading.map((f) => [f, varRef(factVar(f))] as const))
	/** The candidates by the arms they meet, each group checked once against its arms: one candidate in place, several
	 * as their union. */
	const groups = Map.groupBy(candidates, (c) => meeting(factOf(c)).join(","))
	const [first, ...rest] = [...groups.values()].map((group): InferredRule => {
		const [one, ...more] = group
		const met = meeting(factOf(defined(one, "a group's candidate")))
		return one !== undefined && !isNonEmpty(more)
			? { ...one, where: [...one.where, ...absent(factOf(one), met)] }
			: ruleDesc(
					heading.map((f) => ({ id: factVar(f), origin: undefined, loc })),
					[
						{
							source: imported([defined(one, "a group's candidate"), ...more], loc),
							bindings: fact,
							loc
						}
					],
					absent(fact, met),
					fact,
					loc
				)
	})
	return queryOf([defined(first, "a group of the candidates"), ...rest], loc)
}

/**
 * Where a candidate reads the lost facts at the fields it binds (`lostFacts`): `table`, the stored relation's own, by
 * the derived relation's declared name, which every query of its schema reads as its table, with its unit's fields,
 * which those fields must hold and pass; or `none`, for a relation no query names, a canonical one an import is, whose
 * candidates must bind its whole heading.
 */
export type StoredAt =
	| {
			readonly kind: "table"
			readonly relation: string
			readonly unit: NonEmptyReadonlyArray<string>
	  }
	| { readonly kind: "none" }

/**
 * The fact a candidate stands for, `derived` its heading's terms through it, where it binds each field (`unbound` none
 * of them), as it is; where it leaves some free, the stored relation `stored`'s rows at the fields it binds, each a
 * fact, read by a match of the table binding those fields to the candidate's terms and each free one to a variable of its
 * own, with those variables; none where the relation has no table or a free field's read would bind no more than the
 * unit's fields (`lostFacts`).
 */
const readAtStored = (
	derived: Readonly<Record<string, InferredExpr>>,
	heading: NonEmptyReadonlyArray<string>,
	unbound: (e: InferredExpr) => boolean,
	stored: StoredAt,
	loc: SourceLoc
):
	| {
			readonly fact: Readonly<Record<string, InferredExpr>>
			readonly vars: ReadonlyArray<VarDesc>
			readonly matches: ReadonlyArray<InferredMatch>
	  }
	| undefined => {
	const free = heading.filter((f) => {
		const term = derived[f]
		return term === undefined || unbound(term)
	})
	const bound = heading.filter((f) => !free.includes(f))
	if (free.length === 0) {
		return { fact: derived, vars: [], matches: [] }
	}
	if (stored.kind === "none") {
		return undefined
	}
	if (bound.length <= stored.unit.length || !stored.unit.every((f) => bound.includes(f))) {
		return undefined
	}
	const id = (f: string): string => `stored.${f}`
	const fact = Object.fromEntries(
		heading.map((f) => [f, free.includes(f) ? varRef(id(f)) : defined(derived[f], f)] as const)
	)
	return {
		fact,
		vars: free.map((f) => ({ id: id(f), origin: { relation: stored.relation, field: f }, loc })),
		matches: [{ source: { kind: "relation", name: stored.relation }, bindings: fact, loc }]
	}
}

/** The fields of each stored relation's primary key, in key order, by its name; none for a closed relation. */
export type KeysOf = (relation: string) => ReadonlyArray<string> | undefined

/** A stored relation's field as the law model holds it (ir/law.ts LawField), its type and its descriptor; none else. */
export type FieldsOf = (relation: string, field: string) => LawField | undefined

/**
 * `term`, a value of the field `from`, as it stands at the field `to` its equality with `from` binds it to, each field
 * as `fieldOf` holds it: itself where the two types meet (scalar/compute/types.ts compatible), or where `fieldOf` holds
 * either field of no stored relation; retyped to `to`'s type where they are two refinements of one base carrier, which
 * the equality proves it lies in (ir/desc.ts RetypeDesc); itself otherwise, which the checker refuses as operands of
 * two types.
 */
const standingAt = (
	term: InferredExpr,
	fieldOf: FieldsOf,
	from: readonly [relation: string, field: string],
	to: readonly [relation: string, field: string]
): InferredExpr => {
	const source = fieldOf(...from)
	const target = fieldOf(...to)
	return source === undefined ||
		target === undefined ||
		compatible(source.type, target.type) ||
		!sameCarrier(source.type, target.type)
		? term
		: { kind: "retype", to: target.desc, arg: term }
}

/**
 * What a probe's guard reads (`probeGuard`): the stored relation `relation` every row of the probe reads as it stands
 * at the unit, its fields `fields` there, and the fields `delta` of the written relation's delta that hold the same unit,
 * position by position.
 */
interface Guard {
	readonly relation: string
	readonly fields: NonEmptyReadonlyArray<string>
	readonly delta: NonEmptyReadonlyArray<string>
}

/**
 * The guard of the probe of `rule` over what a transaction wrote of `relation` on `side` (`probe`): the rows of a stored
 * relation S at the units of that side's delta, a query the judge runs before the probe and the probe only where it
 * finds a row (physical/ddl/rules.ts), so a write whose units hold no row of S neither plans nor runs the probe:
 * PL/pgSQL plans a statement when it first runs it. None where no such S is found.
 *
 * The guard is the probe's own necessary condition. S qualifies where every arm of the rule's breaking side matches S,
 * a relation other than the written one, each binding the same fields of S, `fields`, to variables of its own, the
 * arm's unit (a learner's rows' package and path beside the content they read), and every way the written relation
 * reaches the arm carries that unit to it (`Carry`): each of its matches of the written relation
 * binds the unit at the same fields of it, `delta`, and each definition, group or negation through which the arm reads
 * it binds the unit at heading fields its every arm holds as its own unit in turn. Every row of the probe (`rowsOf`) is
 * then an arm's candidate whose region is some rows of the written side, a delta's rows or what they move of a
 * definition, so its unit is the unit of some row of that side's delta; and it reads every other match of its arm as
 * it stands at COMMIT (`gainedBy`, `movedBy`), S's among them, at that unit, so a unit of the delta that holds no row
 * of S holds no row of the probe. A containment's target loses tuples by rows of the written side too (`lostRows`):
 * each such row reads the source's tuples at the row's terms, so S qualifies there only where the source's unit
 * variables are terms of each of its arms, at positions every arm of the target holds as variables the written
 * relation carries the unit to. A written S is no guard: a row the write adds is a row the probe reads, which the
 * delta holds, not S as it stood. The guard reads S as it stands at COMMIT, a row the same transaction wrote among
 * them.
 *
 * Which S rows can break an arm: only those its match of S reads, and that match binds S's `fields` to the unit
 * variables, so a fact of the arm holds an S row whose `fields` are the fact's unit. And a fact the write may break the
 * rule at is a row of the probe, whose unit is, by the carry, the `delta` fields of a row of the written side: every
 * occurrence of the written relation in the arm, at any depth, binds those variables at those fields, so a row that
 * starts from it holds the written row's values there. An S row of another unit than every written row's is no row
 * of any fact a row of the probe holds. The carry is checked on every way the arm reads the written relation, never
 * on matches that read none of it: a closed relation, a roster's constant rows (qti's kinds and base types beside the
 * content in Human within maximum), holds no stored row a write moves, so no row of the probe starts from it, and its
 * rows, which bind no unit, join a fact at whatever unit the fact's other matches hold, as a definition over other
 * relations does. An arm that reaches the written relation through a match binding the unit's variable to nothing of
 * the written row (Carry `#occurrence` refuses it), or reads S other than at the unit's variables (`armUnit` finds no
 * match), is no guarded arm: no guard stands before its probe (test/pg/laws/rule-guard, Linked). The unit is each field
 * of S whose variable the written relation carries alone, all of them together.
 *
 * The carry is checked on the ways that yield a row of the probe's side, never on the others (Carry `Yields`). A row is
 * a fact the side's write may break the rule at: a breaking arm's fact it adds (`gainedOf`), which an occurrence of the
 * written relation at the side's polarity yields, positive under an even count of negations where the side adds rows,
 * negative where it removes them; or, of a containment, a target's fact it withdraws (`lostRows`, `relaxedOf`), which
 * an occurrence at the other polarity yields; an aggregating rule's groups move both ways for either. An occurrence at
 * the other polarity only moves its arm's facts the other way, into the rule's favour, so no row of this probe starts
 * from it: an S row at the unit it would bind, or at none, breaks nothing the probe judges. qti's ItemSession in
 * Servable reads Node two ways: under one negation at the item's own package (an unresolved processing), and under two
 * at a published template's package, any package. Adding a Node only makes items servable by the second, so the probe
 * of Node's added rows is guarded by ItemSession at the written package; removing one can make an item of another
 * package unservable by it, so the probe of Node's removed rows is not (test/pg/laws/rule-guard, Ready).
 *
 * Which S guards is a cost, never a soundness, choice: the guard is one more statement of each COMMIT that writes the
 * relation, which pays only where a write of it finds no row of S at its units. S guards where its key leads with no
 * field of the unit (`keys`): its rows at a unit are another lifecycle's, a learner's rows keyed by the learner beside
 * the content they read, which a first publish of the content precedes; a relation keyed by a field of the unit holds
 * the unit's own rows, which every write of the unit's other rows accompanies, so its guard would always find a row.
 */
export const probeGuard = (
	rule: ProbedRule,
	relation: string,
	side: ProbeSide,
	keys: KeysOf,
	fieldOf: FieldsOf,
	loc: SourceLoc
): InferredQuery | undefined => {
	const breaking = breakingArms(rule)
	for (const m of breaking[0].matches) {
		if (m.kind !== "stored" || m.relation === relation) {
			continue
		}
		const fields = Object.entries(m.bindings)
			.flatMap(([f, e]) =>
				e.kind === "var" && guardOf(rule, relation, side, m.relation, [f]) !== undefined ? [f] : []
			)
			.toSorted(compareStrings)
		const lead = keys(m.relation)?.[0]
		if (!isNonEmpty(fields) || lead === undefined || fields.includes(lead)) {
			continue
		}
		const guard = guardOf(rule, relation, side, m.relation, fields)
		if (guard !== undefined) {
			const vars = mapNonEmpty(guard.fields, (_, k) => ({ id: guardId(k), origin: undefined, loc }))
			return queryOf(
				[
					ruleDesc(
						vars,
						[
							{
								source: { kind: "delta", side, relation },
								bindings: Object.fromEntries(
									guard.delta.map((f, k) => [f, varRef(guardId(k))] as const)
								),
								loc
							},
							{
								source: { kind: "relation", name: guard.relation },
								bindings: Object.fromEntries(
									guard.fields.map(
										(f, k) =>
											[
												f,
												standingAt(
													varRef(guardId(k)),
													fieldOf,
													[relation, guard.delta[k] ?? f],
													[guard.relation, f]
												)
											] as const
									)
								),
								loc
							}
						],
						[],
						Object.fromEntries(guard.fields.map((f, k) => [f, varRef(guardId(k))] as const)),
						loc
					)
				],
				loc
			)
		}
	}
	return undefined
}

/** The variable a probe's guard reads position `k` of the unit in (`probeGuard`). */
const guardId = (k: number): string => `guard.${k}`

/**
 * The guard of `rule`'s probes of `written` on `side` by the stored relation `relation` at its fields `fields`
 * (`probeGuard`): none where some arm of the breaking side does not match it there at its unit, or the written relation
 * does not carry every arm's unit to fields of its own along every way that yields a row of the side (`Carry`), the
 * target's arms' too for a containment: a breaking arm gains facts by its occurrences of the side's polarity, a
 * positive one where the side adds rows and a negative one where it removes them (`gainedOf`), and a target arm loses
 * them by the other (`lostRows`, `relaxedOf`).
 */
const guardOf = (
	rule: ProbedRule,
	written: string,
	side: ProbeSide,
	relation: string,
	fields: NonEmptyReadonlyArray<string>
): Guard | undefined => {
	const carry = new Carry(written, fields.length)
	const gains: Polarity = side === "added" ? "positive" : "negative"
	const breaking = breakingArms(rule)
	const units: Array<ReadonlyMap<string, number>> = []
	for (const arm of breaking) {
		const unit = armUnit(arm, relation, fields)
		if (unit === undefined || !carry.arm(arm, unit, gains)) {
			return undefined
		}
		units.push(unit)
	}
	if (rule.kind === "contained") {
		const positions = fields.map((_, k) => {
			const at = breaking.map((arm, i) =>
				arm.terms.findIndex((t) => t.kind === "var" && units[i]?.get(t.var) === k)
			)
			const [j, ...rest] = at
			return j !== undefined && j >= 0 && rest.every((x) => x === j) ? j : undefined
		})
		for (const arm of rule.to.arms) {
			const unit = new Map<string, number>()
			for (const [k, j] of positions.entries()) {
				const term = j === undefined ? undefined : arm.terms[j]
				if (term?.kind !== "var") {
					return undefined
				}
				unit.set(term.var, k)
			}
			if (unit.size !== fields.length || !carry.arm(arm, unit, flipped(gains))) {
				return undefined
			}
		}
	}
	const delta = carry.fields()
	return delta === undefined ? undefined : { relation, fields, delta }
}

/**
 * The unit of `arm` a match of `relation` at `fields` reads it at: each field's variable, one a position, where `arm`
 * matches `relation` binding every field of `fields` to a variable of its own; none otherwise.
 */
const armUnit = (
	arm: LiveArm,
	relation: string,
	fields: NonEmptyReadonlyArray<string>
): ReadonlyMap<string, number> | undefined => {
	for (const m of arm.matches) {
		if (m.kind !== "stored" || m.relation !== relation) {
			continue
		}
		const unit = new Map<string, number>()
		for (const [k, f] of fields.entries()) {
			const e = m.bindings[f]
			if (e?.kind !== "var" || unit.has(e.var)) {
				break
			}
			unit.set(e.var, k)
		}
		if (unit.size === fields.length) {
			return unit
		}
	}
	return undefined
}

/**
 * The polarity of an occurrence of a relation, read from the arm it stands in, composed through every negation and
 * aggregate it stands under: one polarity, or either under an aggregating rule's groups, which a write of their body
 * touches both ways (`matchTouches`). What yields a row of a probe (`Carry`) and what a whole rule's read of a relation
 * carries (RelationRead `polarity`).
 */
export type Yields = Polarity | "both"

/** Whether an occurrence of polarity `p` yields a row where `yields` does. */
const yieldsAt = (yields: Yields, p: Polarity): boolean => yields === "both" || yields === p

/** What a negation turns `yields` into: an occurrence below it moves the negating arm the other way. */
export const flippedYields = (yields: Yields): Yields =>
	yields === "both" ? "both" : flipped(yields)

/**
 * Whether the written relation carries a unit to every way an arm reads it that yields a row of the probe
 * (`probeGuard`), and the fields of it that hold each position of the unit, the same at every such occurrence
 * (`fields`).
 */
class Carry {
	readonly #written: string
	/** The unit's width, its positions 0 to width − 1. */
	readonly #width: number
	/** The field of the written relation that holds each position of the unit, by the position, once one does. */
	readonly #at = new Map<number, string>()
	/** Whether an arm reads the written relation at a polarity that yields a row, by the arm and the polarity. */
	readonly #reads = new WeakMap<LiveArm, Map<Yields, boolean>>()

	constructor(written: string, width: number) {
		this.#written = written
		this.#width = width
	}

	/** The written relation's fields that hold each position of the unit, none where it is read nowhere. */
	fields(): NonEmptyReadonlyArray<string> | undefined {
		const out: Array<string> = []
		for (let k = 0; k < this.#width; k++) {
			const f = this.#at.get(k)
			if (f === undefined) {
				return undefined
			}
			out.push(f)
		}
		return isNonEmpty(out) ? out : undefined
	}

	/**
	 * Whether every way `arm`, whose variables `unit` hold its unit by position, reads the written relation at a
	 * polarity `yields` admits carries the unit to it: each such match of it binds every position at one field of it,
	 * the field of every other occurrence; each definition, group or negation that reads it so binds every position at
	 * a heading field each of its arms holds as a variable, carried in that arm in turn, a negation's at the polarity
	 * turned. An occurrence of the other polarity moves the arm's facts the other way only, so it yields no row of the
	 * probe and need carry nothing.
	 */
	arm(arm: LiveArm, unit: ReadonlyMap<string, number>, yields: Yields): boolean {
		for (const m of arm.matches) {
			switch (m.kind) {
				case "stored":
					if (
						m.relation === this.#written &&
						yieldsAt(yields, "positive") &&
						!this.#occurrence(m.bindings, unit)
					) {
						return false
					}
					break
				case "defined":
					if (!this.#through(m.bindings, m.arms, unit, yields)) {
						return false
					}
					break
				case "grouped":
					if (!this.#through(m.bindings, m.groups.body, unit, "both")) {
						return false
					}
					break
			}
		}
		return arm.negated.every((n) => this.#through(n.bindings, n.arms, unit, flippedYields(yields)))
	}

	/** Whether an occurrence of the written relation binding `bindings` binds every position of `unit` where the others do. */
	#occurrence(bindings: InferredBindings, unit: ReadonlyMap<string, number>): boolean {
		const at = new Map(this.#at)
		for (const [f, e] of Object.entries(bindings)) {
			const k = e.kind === "var" ? unit.get(e.var) : undefined
			if (k !== undefined && !at.has(k)) {
				at.set(k, f)
			}
		}
		for (let k = 0; k < this.#width; k++) {
			const f = at.get(k)
			const e = f === undefined ? undefined : bindings[f]
			if (f === undefined || e?.kind !== "var" || unit.get(e.var) !== k) {
				return false
			}
			this.#at.set(k, f)
		}
		return true
	}

	/**
	 * Whether a definition, group or negation over `arms`, read at `bindings`, carries the unit: it reads the written
	 * relation nowhere, or it binds every position at a heading field each of its arms holds as a variable of its own,
	 * which carries it in that arm.
	 */
	#through(
		bindings: InferredBindings,
		arms: NonEmptyReadonlyArray<LiveArm>,
		unit: ReadonlyMap<string, number>,
		yields: Yields
	): boolean {
		if (!arms.some((a) => this.#readsWritten(a, yields))) {
			return true
		}
		const fields = new Map<string, number>()
		for (const [f, e] of Object.entries(bindings)) {
			const k = e.kind === "var" ? unit.get(e.var) : undefined
			if (k !== undefined && ![...fields.values()].includes(k)) {
				fields.set(f, k)
			}
		}
		if (fields.size !== unit.size) {
			return false
		}
		return arms.every((a) => {
			const inner = new Map<string, number>()
			for (const [f, k] of fields) {
				const head = a.head[f]
				if (head?.kind !== "var" || inner.has(head.var)) {
					return false
				}
				inner.set(head.var, k)
			}
			return this.arm(a, inner, yields)
		})
	}

	/**
	 * Whether `arm` reads the written relation at any depth at a polarity `yields` admits, a match, a definition, a
	 * group or a negation of it.
	 */
	#readsWritten(arm: LiveArm, yields: Yields): boolean {
		const memo = this.#reads.get(arm) ?? new Map<Yields, boolean>()
		this.#reads.set(arm, memo)
		const known = memo.get(yields)
		if (known !== undefined) {
			return known
		}
		memo.set(yields, false)
		const reads =
			arm.matches.some((m) => this.#matchReads(m, yields)) ||
			arm.negated.some((n) => n.arms.some((a) => this.#readsWritten(a, flippedYields(yields))))
		memo.set(yields, reads)
		return reads
	}

	/** Whether match `m` reads the written relation at any depth at a polarity `yields` admits (`#readsWritten`). */
	#matchReads(m: ArmMatch, yields: Yields): boolean {
		switch (m.kind) {
			case "stored":
				return m.relation === this.#written && yieldsAt(yields, "positive")
			case "defined":
				return m.arms.some((a) => this.#readsWritten(a, yields))
			case "grouped":
				return m.groups.body.some((a) => this.#readsWritten(a, "both"))
		}
	}
}

/**
 * A probe's identity up to its variables' names (`probe`): its canonical text, source locations omitted, with every
 * variable renamed `v0`, `v1`, … in the order a walk of it first names one, each record's members in canonical order.
 * The renaming is a bijection of the probe's variables, applied to each declaration (VarDesc `id`) and each reference
 * (a `var` leaf) alike, so two probes have one key exactly when each is the other with its variables renamed: one
 * query, the same rows at every state. Flattening names the variables of each definition it inlines apart, under a
 * prefix of its own (`Flattener`), so the probes of one occurrence reached through two reads of its definition differ
 * in their names alone, and the judge compiles one probe of each key (physical/ddl/rules.ts), where it compiled every
 * one and kept one statement of each canonical text after.
 */
export const probeKey = (row: InferredRule): string => {
	const names = new Map<string, string>()
	const named = (id: string): string => {
		const known = names.get(id)
		if (known !== undefined) {
			return known
		}
		const fresh = `v${names.size}`
		names.set(id, fresh)
		return fresh
	}
	const renamed = (value: unknown): unknown => {
		if (isList(value)) {
			return value.map(renamed)
		}
		if (!isRecord(value)) {
			return value
		}
		const out: Record<string, unknown> = {}
		for (const key of Object.keys(value).toSorted(compareStrings)) {
			const member = value[key]
			const variable =
				typeof member === "string" &&
				((key === "var" && value["kind"] === "var") || (key === "id" && "origin" in value))
			out[key] = variable ? named(member) : renamed(member)
		}
		return out
	}
	const text = encode(renamed(row), withoutSourceLocs)
	if (!text.ok) {
		defect(`a probe's canonical text: ${text.error.message}`)
	}
	return text.value
}

/**
 * What a write of one relation can break of a rule that reads it, by ProbeSide: by INSERT or by an UPDATE of a column
 * read, the facts it adds as a breaking side's match and the target tuples it blocks as a match of a negated arm of a
 * containment's target (`added`); by DELETE or by an UPDATE of a column read, the target tuples it withdraws as a
 * target's match and the facts it unblocks as a match of a negated arm of the breaking side (`removed`); or both. Each
 * names the columns read.
 */
export type Touches =
	| { readonly kind: "added"; readonly added: ReadonlyArray<string> }
	| { readonly kind: "removed"; readonly removed: ReadonlyArray<string> }
	| {
			readonly kind: "both"
			readonly added: ReadonlyArray<string>
			readonly removed: ReadonlyArray<string>
	  }

/** The columns `touches` reads on `side`, none where it reads none there. */
export const touchedOn = (touches: Touches, side: ProbeSide): ReadonlyArray<string> | undefined => {
	switch (touches.kind) {
		case "added":
			return side === "added" ? touches.added : undefined
		case "removed":
			return side === "removed" ? touches.removed : undefined
		case "both":
			return touches[side]
	}
}

/** The columns a side's occurrences of a relation bind (Touches), or `unread` where none reads it. */
type SideRead = ReadonlyArray<string> | "unread"

/** The Touches of the columns read on each side, undefined where neither reads any. */
const touchesOf = (added: SideRead, removed: SideRead): Touches | undefined => {
	if (added === "unread") {
		return removed === "unread" ? undefined : { kind: "removed", removed }
	}
	return removed === "unread" ? { kind: "added", added } : { kind: "both", added, removed }
}

/**
 * The columns `relation`'s matches among `reads` read, sorted, each once: of the matches the breaking arms read at one
 * polarity and the target's arms at the other (Polarity), at any depth.
 */
const columnsOf = (reads: ReadonlyArray<StoredMatch>, relation: string): SideRead => {
	const read = reads.filter((m) => m.relation === relation)
	return read.length === 0
		? "unread"
		: [...new Set(read.flatMap((m) => Object.keys(m.bindings)))].toSorted(compareStrings)
}

/**
 * What writing `relation` can break of `rule` (`Touches`), undefined where no probe of the rule reads a row of it: a
 * probed rule's by `proofs`, its occurrences a sibling covers read on the side of what a write removes alone
 * (`probedTouches`).
 */
export const touches = (rule: QueryRule, relation: string, proofs: Proofs): Touches | undefined => {
	switch (rule.kind) {
		case "contained":
		case "key":
		case "check":
			return probedTouches(rule, relation, proofs)
		case "whole":
		case "transition":
			return regionTouches(rule.sides, relation)
	}
}

/**
 * What writing `relation` can break of a whole rule or a transition rule (`touches`): the sides of it the rule's region
 * reads (WholeRule `sides`, TransitionRule `sides`), each with the columns its occurrences there bind.
 */
const regionTouches = (sides: ReadonlyArray<RegionSide>, relation: string): Touches | undefined => {
	const on = (side: ProbeSide): SideRead =>
		sides.find((s) => s.relation === relation && s.side === side)?.columns ?? "unread"
	return touchesOf(on("added"), on("removed"))
}

/**
 * An occurrence of a relation a probed rule reads (`occurrencesOf`): its match; its polarity, read from the breaking
 * side, so a target's arms read the other way (Polarity), or both under an aggregating rule's groups; and the cover of
 * the outermost match on its way down from the rule's arm a sibling covers (`coverOf`), none where none is.
 */
interface Occurrence {
	readonly match: StoredMatch
	readonly yields: Yields
	readonly under: Covering
}

/**
 * Each occurrence of `relation` `arm` reads at `yields` (Occurrence), at any depth, each match of every arm on the way
 * covered as a probe's walk covers it (MovedMemo `cover`): a definition's arms at the arm's polarity, a group's body
 * both ways, a negation's arms the other way. The way down is the walk's, so an occurrence a covered match stands in is
 * one no probe of the side of what a write adds reads (`occurrenceTouches`).
 */
const occurrencesOf = (
	arms: ReadonlyArray<LiveArm>,
	arm: LiveArm,
	yields: Yields,
	under: Covering,
	relation: string,
	memo: MovedMemo
): ReadonlyArray<Occurrence> => [
	...arm.matches.flatMap((m) =>
		matchOccurrences(m, yields, under === "uncovered" ? memo.cover(arm, m) : under, relation, memo)
	),
	...arm.negated.flatMap((n) =>
		yields === "negative" && memo.regained(arms, arm, n) !== "unregained"
			? []
			: n.arms.flatMap((a) =>
					occurrencesOf(n.arms, a, flippedYields(yields), under, relation, memo)
				)
	)
]

/** Each occurrence of `relation` the match `m` reads at `yields` (`occurrencesOf`), the way down covered by `under`. */
const matchOccurrences = (
	m: ArmMatch,
	yields: Yields,
	under: Covering,
	relation: string,
	memo: MovedMemo
): ReadonlyArray<Occurrence> => {
	switch (m.kind) {
		case "stored":
			return m.relation === relation ? [{ match: m, yields, under }] : []
		case "defined":
			return m.arms.flatMap((a) => occurrencesOf(m.arms, a, yields, under, relation, memo))
		case "grouped":
			return m.groups.body.flatMap((b) =>
				occurrencesOf(m.groups.body, b, "both", under, relation, memo)
			)
	}
}

/**
 * Each occurrence of `relation` a probed rule reads (`occurrencesOf`), its breaking arms read positively and its
 * target's arms negatively, each match on the way covered by `proofs` as a probe's walk covers it.
 */
const ruleOccurrences = (
	rule: ProbedRule,
	relation: string,
	proofs: Proofs
): ReadonlyArray<Occurrence> => {
	const memo = new MovedMemo(relation, proofs)
	const breaking = breakingArms(rule)
	const target = targetArms(rule)
	return [
		...breaking.flatMap((a) => occurrencesOf(breaking, a, "positive", "uncovered", relation, memo)),
		...target.flatMap((a) => occurrencesOf(target, a, "negative", "uncovered", relation, memo))
	]
}

/**
 * What writing `relation` can break of a probed rule (`touches`), by its occurrences (`occurrencesOf`, read from the
 * breaking arms positively and the target's arms negatively): by adding rows, those of positive polarity no sibling
 * covers on their way down, a write's added rows of a covered one opening no fact another probe does not read
 * (`coverOf`); by removing them, those of negative polarity; an aggregating rule's groups both ways. Each names the
 * columns its occurrences bind. A closed relation's rows are never removed (CoverFacts `closed`), so no probe reads the
 * side of what a write removes of it.
 */
const probedTouches = (rule: ProbedRule, relation: string, proofs: Proofs): Touches | undefined => {
	const read = ruleOccurrences(rule, relation, proofs)
	const at = (keep: (o: Occurrence) => boolean): ReadonlyArray<StoredMatch> =>
		read.flatMap((o) => (keep(o) ? [o.match] : []))
	return touchesOf(
		columnsOf(
			at((o) => yieldsAt(o.yields, "positive") && o.under === "uncovered"),
			relation
		),
		proofs.kind === "facts" && proofs.facts.closed(relation)
			? "unread"
			: columnsOf(
					at((o) => yieldsAt(o.yields, "negative")),
					relation
				)
	)
}

/**
 * The covers of the occurrences of `relation` a probed rule reads at the polarity a write's added rows break it at
 * (Cover, `occurrencesOf`), each once, in the order the rule's walk first meets it, then each negation of it a target's
 * sibling arm regains outright (Regained, `regainOf`): why a probe of the rows a write
 * adds to the relation reads none of them there, what generate records beside the installation (deploy/snapshot
 * build.ts provedOf). None for a whole rule, whose region reads every occurrence by its witnesses (unit.ts), and none for a
 * transition rule, which reads each row its relation's write leaves in its netted deltas.
 */
export const coversOf = (
	rule: QueryRule,
	relation: string,
	proofs: Proofs
): ReadonlyArray<Proved> => {
	if (rule.kind === "whole" || rule.kind === "transition") {
		return []
	}
	const seen = new TupleSet<ReadonlyArray<string>>()
	const once = (p: Proved, identity: ReadonlyArray<string>): ReadonlyArray<Proved> => {
		if (seen.has(identity)) {
			return []
		}
		seen.add(identity)
		return [p]
	}
	const memo = new MovedMemo(relation, proofs)
	const target = targetArms(rule)
	return [
		...ruleOccurrences(rule, relation, proofs).flatMap((o) => {
			const c = o.under
			return c === "uncovered" || !yieldsAt(o.yields, "positive")
				? []
				: once(c, [
						c.kind,
						c.sibling,
						...c.containment.pairs.flatMap((p) => [p.from, p.to]),
						...(c.kind === "read" ? [] : c.key)
					])
		}),
		...target.flatMap((a) =>
			a.negated.flatMap((n) => {
				const r = memo.regained(target, a, n)
				return r === "unregained" ? [] : once(r, [r.kind, ...r.fields, "", ...r.clocks])
			})
		)
	]
}

/**
 * One shape a rule's violation takes, by the stored and closed relations it reads, each occurrence once, in arm order:
 *
 * - `rows`: one row of each, present: the matches of one arm of the breaking side, or of a key, the matches of each of
 *   the two arms its pair of facts comes through, an arm paired with itself listing its matches twice;
 * - `present`: rows it needs present beyond those, any number of each: what a containment's target reads negatively,
 *   each blocking a target tuple the source's fact would meet, and what its breaking arms read positively under two
 *   negations or more, each blocking a fact that would block the breaking fact (Polarity);
 * - `absent`: rows it needs absent: what its breaking arms read negatively, at any depth, and what a containment's
 *   target reads positively, at any depth.
 *
 * A whole rule's one witness is every occurrence its violation query reads: its positive occurrences among `rows`, its
 * negative ones among `absent`, and an occurrence of both polarities, which only an aggregate reads (RelationRead), a
 * read of its whole group, among `present` and `absent`, never among `rows`: a count, a sum, a min or a max changes
 * with every row of its group a write puts or takes, so no row of it is one row of a match, and its writer's row is never
 * the one occurrence its write makes true. A relation it reads twice counts twice, as two matches of an arm do. With no
 * positive occurrence, every occurrence stands among `rows`.
 *
 * Every violation of the rule is a violation through one of its witnesses. A write that makes a row present can break
 * the rule exactly where its relation stands among some witness's `rows` or `present`, and one that makes a row absent
 * where it stands among some witness's `absent`, as Touches names them (`touches`).
 */
export interface Witness {
	readonly rows: NonEmptyReadonlyArray<WitnessOccurrence>
	readonly present: ReadonlyArray<WitnessOccurrence>
	readonly absent: ReadonlyArray<WitnessOccurrence>
}

/**
 * One occurrence of a witness: the relation one row of which it reads; the class of each field of that row the
 * witness binds to a variable of its arms (number), by the field's name; and every field of that row it reads
 * (`reads`), each its match binds, to a variable or to any other term, and each column a whole rule reads of it, so a
 * write that changes none of them changes nothing the witness reads of the row. Two fields of a witness's occurrences
 * that share a class hold one value in every violation through it: one variable of one arm, or two its matches tie
 * together, a definition's head to the term its match binds there, a negation's arm's head to the term it negates at, a
 * key's two facts at its terms, and a containment's source to its target at theirs. A field bound to any other term,
 * every field of an aggregate's read and of a whole rule's occurrences, has no class: none is stated equal to any other.
 */
export interface WitnessOccurrence {
	readonly relation: string
	readonly fields: ReadonlyMap<string, number>
	readonly reads: ReadonlySet<string>
}

/** A whole rule's read of a relation as an occurrence, no field of which the witness ties to another. */
const unclassed = (read: RelationRead): WitnessOccurrence => ({
	relation: read.relation,
	fields: new Map(),
	reads: new Set(read.columns)
})

/** The scoped variable a term is, none for any other term: a variable of one instance of an arm a witness reads, by the
 * instance's scope, a number of the witness's own, and its name. */
const scopedVar = (scope: number, term: InferredExpr): string | undefined =>
	term.kind === "var" ? `${scope} ${term.var}` : undefined

/** Two scoped variables a witness holds one value at. */
type Link = readonly [string, string]

/** The fresh scopes one rule's witnesses are built in: every instance of an arm its own. */
class Scopes {
	#next = 0
	fresh(): number {
		return this.#next++
	}
}

/**
 * The links a match of a definition, or a negation, makes between the terms it binds in the scope `outer` and the head
 * an arm of what it matches delivers there, in the arm's scope `inner`: each heading field both state as a variable.
 */
const headLinks = (
	outer: number,
	bindings: InferredBindings,
	inner: number,
	head: Readonly<Record<string, InferredExpr>>
): ReadonlyArray<Link> =>
	Object.entries(bindings).flatMap(([field, term]): ReadonlyArray<Link> => {
		const from = scopedVar(outer, term)
		const at = head[field]
		const to = at === undefined ? undefined : scopedVar(inner, at)
		return from === undefined || to === undefined ? [] : [[from, to]]
	})

/** A match an alternative reads, with the scope its bindings' variables are in. */
interface ScopedMatch {
	readonly match: ReadMatch
	readonly scope: number
}

/** A negation an alternative states, with the scope its bindings' terms are in. */
interface ScopedNegation {
	readonly negation: Negation
	readonly scope: number
}

/**
 * An arm with each definition it matches (DefinedMatch) read through one of the definition's arms, at any depth: one
 * choice of a rule at every match of a definition, the facts of the arm being those of some choice. Its matches are
 * the arm's own and the chosen arms', in the arm's order, each with its scope, and its negations the arm's own, then the
 * chosen arms'; `links` ties each definition's match to the head of the arm chosen for it.
 */
interface Alternative {
	readonly matches: ReadonlyArray<ScopedMatch>
	readonly negated: ReadonlyArray<ScopedNegation>
	readonly links: ReadonlyArray<Link>
}

/**
 * The alternatives of `arm` (Alternative), its variables in the scope `scope`, one for each choice of an arm at every
 * definition it matches, at any depth, each chosen arm in a fresh scope: a witness is a shape of a violation through
 * one row of each match, so it reads one rule of a union it matches, as an arm the union is distributed into does.
 * Inside a negation no choice is made: no fact of a definition agrees with the negated terms exactly when none of any of
 * its arms does, so a negation reads every arm (`scopedReadsAt`).
 */
const alternativesOf = (
	arm: Pick<LiveArm, "matches" | "negated">,
	scope: number,
	scopes: Scopes
): NonEmptyReadonlyArray<Alternative> =>
	arm.matches.reduce<NonEmptyReadonlyArray<Alternative>>(
		(partials, m) =>
			m.kind === "defined"
				? flatMapNonEmpty(partials, (p) =>
						flatMapNonEmpty(m.arms, (a) => {
							const inner = scopes.fresh()
							return mapNonEmpty(alternativesOf(a, inner, scopes), (c) => ({
								matches: [...p.matches, ...c.matches],
								negated: [...p.negated, ...c.negated],
								links: [...p.links, ...headLinks(scope, m.bindings, inner, a.head), ...c.links]
							}))
						})
					)
				: mapNonEmpty(partials, (p) => ({ ...p, matches: [...p.matches, { match: m, scope }] })),
		[{ matches: [], negated: arm.negated.map((negation) => ({ negation, scope })), links: [] }]
	)

/** The matches some reads read, each with its scope, and the links that tie their scopes to the reading arm's. */
interface ScopedReads {
	readonly matches: ReadonlyArray<ScopedMatch>
	readonly links: ReadonlyArray<Link>
}

const joinedReads = (reads: ReadonlyArray<ScopedReads>): ScopedReads => ({
	matches: reads.flatMap((r) => r.matches),
	links: reads.flatMap((r) => r.links)
})

/**
 * What an arm in scope `scope` reads at `polarity` (`readsAt`), each match with its scope: its own matches positively,
 * a definition it matches by what each of its arms reads at the same polarity, each arm in a fresh scope tied to the
 * match's terms, and its negations' (`negationReads`).
 */
const scopedReadsAt = (
	arm: ArmReads,
	scope: number,
	polarity: Polarity,
	scopes: Scopes
): ScopedReads =>
	joinedReads([
		...arm.matches.map((m): ScopedReads => {
			if (m.kind === "defined") {
				return joinedReads(
					m.arms.map((a) => {
						const inner = scopes.fresh()
						const read = scopedReadsAt(a, inner, polarity, scopes)
						return {
							...read,
							links: [...headLinks(scope, m.bindings, inner, a.head), ...read.links]
						}
					})
				)
			}
			return polarity === "positive" ? { matches: [{ match: m, scope }], links: [] } : noReads
		}),
		...arm.negated.map((negation) => negationReads({ negation, scope }, polarity, scopes))
	])

const noReads: ScopedReads = Object.freeze({ matches: [], links: [] })

/** What a negation's arms read at the polarity it turns `polarity` into, each in a fresh scope tied to its terms. */
const negationReads = (n: ScopedNegation, polarity: Polarity, scopes: Scopes): ScopedReads =>
	joinedReads(
		n.negation.arms.map((a) => {
			const inner = scopes.fresh()
			const read = scopedReadsAt(a, inner, flipped(polarity), scopes)
			return {
				...read,
				links: [...headLinks(n.scope, n.negation.bindings, inner, a.head), ...read.links]
			}
		})
	)

/** What an alternative reads at `polarity`, at any depth: its matches positively, and its negations'. */
const alternativeReads = (alt: Alternative, polarity: Polarity, scopes: Scopes): ScopedReads =>
	joinedReads([
		polarity === "positive" ? { matches: alt.matches, links: [] } : noReads,
		...alt.negated.map((n) => negationReads(n, polarity, scopes))
	])

/** What an alternative's negations alone read at `polarity`, at any depth. */
const alternativeNegated = (alt: Alternative, polarity: Polarity, scopes: Scopes): ScopedReads =>
	joinedReads(alt.negated.map((n) => negationReads(n, polarity, scopes)))

/**
 * One witness being built: the links its alternatives and its law make, and each occurrence by its relation and each
 * field's scoped variable, which `built` resolves into classes, one per set of variables the links tie together.
 */
class WitnessBuilder {
	readonly #links: Array<Link> = []
	readonly #scopes: Scopes
	constructor(scopes: Scopes) {
		this.#scopes = scopes
	}
	get scopes(): Scopes {
		return this.#scopes
	}
	link(links: ReadonlyArray<Link>): void {
		appendAll(this.#links, links)
	}
	/** Each term of `from`, in its scope, tied to the one at its place in `to`, in its own. */
	terms(
		from: { readonly scope: number; readonly terms: ReadonlyArray<InferredExpr> },
		to: { readonly scope: number; readonly terms: ReadonlyArray<InferredExpr> }
	): void {
		from.terms.forEach((term, i) => {
			const a = scopedVar(from.scope, term)
			const at = to.terms[i]
			const b = at === undefined ? undefined : scopedVar(to.scope, at)
			if (a !== undefined && b !== undefined) {
				this.#links.push([a, b])
			}
		})
	}
	/** The witness of its occurrences, each stored match's fields resolved into the classes its links make. */
	built(parts: {
		readonly rows: NonEmptyReadonlyArray<PendingOccurrence>
		readonly present: ReadonlyArray<PendingOccurrence>
		readonly absent: ReadonlyArray<PendingOccurrence>
	}): Witness {
		const parent = new Map<string, string>()
		const size = new Map<string, number>()
		/** The root of `v`'s class, every variable on the way pointed at it (path compression). */
		const find = (v: string): string => {
			let root = v
			for (let up = parent.get(root); up !== undefined; up = parent.get(root)) {
				root = up
			}
			for (let at = v, up = parent.get(at); up !== undefined; at = up, up = parent.get(at)) {
				parent.set(at, root)
			}
			return root
		}
		for (const [a, b] of this.#links) {
			const [ra, rb] = [find(a), find(b)]
			if (ra === rb) {
				continue
			}
			const [small, large] = (size.get(ra) ?? 1) < (size.get(rb) ?? 1) ? [ra, rb] : [rb, ra]
			parent.set(small, large)
			size.set(large, (size.get(large) ?? 1) + (size.get(small) ?? 1))
		}
		const classes = new Map<string, number>()
		const resolve = (o: PendingOccurrence): WitnessOccurrence => ({
			relation: o.relation,
			reads: o.reads,
			fields: new Map(
				o.fields.map(([field, v]) => [
					field,
					classes.getOrInsertComputed(find(v), () => classes.size)
				])
			)
		})
		return {
			rows: mapNonEmpty(parts.rows, resolve),
			present: parts.present.map(resolve),
			absent: parts.absent.map(resolve)
		}
	}
}

/** An occurrence before its witness resolves its classes: its relation, each field's scoped variable, and every field
 * it reads (WitnessOccurrence `reads`). */
interface PendingOccurrence {
	readonly relation: string
	readonly fields: ReadonlyArray<readonly [string, string]>
	readonly reads: ReadonlySet<string>
}

/** A stored match's occurrence, each field it binds to a variable by that variable in its scope, every field it binds
 * read. */
const storedOccurrence = (m: StoredMatch, scope: number): PendingOccurrence => ({
	relation: m.relation,
	reads: new Set(Object.keys(m.bindings)),
	fields: Object.entries(m.bindings).flatMap(([field, term]) => {
		const v = scopedVar(scope, term)
		return v === undefined ? [] : [[field, v] as const]
	})
})

/**
 * The occurrences the aggregating rules among some matches read (`storedOf`), at any depth, each in a fresh scope of its
 * body's arm, the arm's group fields tied to the terms the match binds them to (`headLinks`): every row of a group a
 * fold reads holds the group's key, the value the match binds there.
 */
const groupedOccurrences = (
	b: WitnessBuilder,
	matches: ReadonlyArray<ScopedMatch>
): ReadonlyArray<PendingOccurrence> =>
	matches.flatMap(({ match, scope }) =>
		match.kind !== "grouped"
			? []
			: match.groups.body.flatMap((arm) => {
					const inner = b.scopes.fresh()
					b.link(headLinks(scope, match.bindings, inner, arm.head))
					const reads = joinedReads([
						scopedReadsAt(arm, inner, "positive", b.scopes),
						scopedReadsAt(arm, inner, "negative", b.scopes)
					])
					return [...readOccurrences(b, reads), ...groupedOccurrences(b, reads.matches)]
				})
	)

/**
 * The occurrences of an alternative's matches a witness holds one row of each of, in order: its stored and closed
 * matches', then every relation the aggregating rules it matches read (`groupedOccurrences`), a row of each group it
 * reads, whether or not it matches a stored relation beside them. A group's fact holds a row of its group, so a write of
 * a row there meets another call's row of the same group as one more occurrence, beside the group's present and absent
 * readings (`groupedAt`): two attempts of one group under a cap each keep its count within a check's bound alone and
 * break it together.
 */
const matched = (
	b: WitnessBuilder,
	matches: ReadonlyArray<ScopedMatch>
): NonEmptyReadonlyArray<PendingOccurrence> => {
	const stored = matches.flatMap(({ match, scope }) =>
		match.kind === "stored" ? [storedOccurrence(match, scope)] : []
	)
	const [one, ...more] = [...stored, ...groupedOccurrences(b, matches)]
	if (one === undefined) {
		defect("an arm's matches read some relation")
	}
	return [one, ...more]
}

/** The occurrences of the stored matches some reads read, each in its scope, and their links made the witness's. */
const readOccurrences = (
	b: WitnessBuilder,
	reads: ScopedReads
): ReadonlyArray<PendingOccurrence> => {
	b.link(reads.links)
	return reads.matches.flatMap(({ match, scope }) =>
		match.kind === "stored" ? [storedOccurrence(match, scope)] : []
	)
}

/**
 * The occurrences the aggregating rules an alternative reads at any depth read (`groupedOccurrences`): a witness holds
 * them both present and absent, a fold changed by every row of its group a write puts or takes, as a whole rule's
 * occurrence of both polarities is.
 */
const groupedAt = (b: WitnessBuilder, alt: Alternative): ReadonlyArray<PendingOccurrence> => {
	const reads = joinedReads([
		alternativeReads(alt, "positive", b.scopes),
		alternativeReads(alt, "negative", b.scopes)
	])
	b.link(reads.links)
	return groupedOccurrences(b, reads.matches)
}

/** A breaking or target arm of a rule as one witness reads it: one of its alternatives, its terms in its root scope. */
interface ArmAt {
	readonly alt: Alternative
	readonly scope: number
	readonly terms: ReadonlyArray<InferredExpr>
}

/** Every alternative of each of `arms`, each arm's root in a fresh scope. */
const armsAt = (
	arms: NonEmptyReadonlyArray<SideArm>,
	scopes: Scopes
): NonEmptyReadonlyArray<ArmAt> =>
	flatMapNonEmpty(arms, (arm) => {
		const scope = scopes.fresh()
		return mapNonEmpty(alternativesOf(arm, scope, scopes), (alt) => ({
			alt,
			scope,
			terms: arm.terms
		}))
	})

/**
 * The witnesses of a rule (Witness): one per alternative (`alternativesOf`) of an arm of a check's side and of a
 * containment's source, each beside every alternative of the target, its terms tied to the source's, and one per pair
 * of alternatives of a key's side, each with itself and with every one after it, each instance in scopes of its own and
 * the two tied at the key's terms. A whole rule's one witness is its every read, unclassed.
 */
export const witnesses = (rule: QueryRule): NonEmptyReadonlyArray<Witness> => {
	const scopes = new Scopes()
	switch (rule.kind) {
		case "transition":
			return [
				{
					rows: mapNonEmpty(rule.sides, (side) => ({
						relation: side.relation,
						fields: new Map<string, number>(),
						reads: new Set(side.columns)
					})),
					present: [],
					absent: []
				}
			]
		case "whole": {
			const at = (polarities: ReadonlyArray<Yields>): ReadonlyArray<WitnessOccurrence> =>
				rule.reads.flatMap((r) => (polarities.includes(r.polarity) ? [unclassed(r)] : []))
			const [first, ...rest] = at(["positive"])
			return [
				{
					rows: first === undefined ? mapNonEmpty(rule.reads, unclassed) : [first, ...rest],
					present: at(["both"]),
					absent: at(["negative", "both"])
				}
			]
		}
		case "check":
			return mapNonEmpty(armsAt(rule.side.arms, scopes), ({ alt }) => {
				const b = new WitnessBuilder(scopes)
				b.link(alt.links)
				return b.built({
					rows: matched(b, alt.matches),
					present: [
						...readOccurrences(b, alternativeNegated(alt, "positive", scopes)),
						...groupedAt(b, alt)
					],
					absent: [
						...readOccurrences(b, alternativeReads(alt, "negative", scopes)),
						...groupedAt(b, alt)
					]
				})
			})
		case "contained":
			return mapNonEmpty(armsAt(rule.from.arms, scopes), (from) => {
				const b = new WitnessBuilder(scopes)
				b.link(from.alt.links)
				const target = armsAt(rule.to.arms, scopes).map((t) => {
					b.link(t.alt.links)
					b.terms(from, t)
					return {
						present: readOccurrences(b, alternativeReads(t.alt, "negative", scopes)),
						absent: readOccurrences(b, alternativeReads(t.alt, "positive", scopes)),
						grouped: groupedAt(b, t.alt)
					}
				})
				const grouped = target.flatMap((t) => t.grouped)
				return b.built({
					rows: matched(b, from.alt.matches),
					present: [
						...target.flatMap((t) => t.present),
						...grouped,
						...readOccurrences(b, alternativeNegated(from.alt, "positive", scopes)),
						...groupedAt(b, from.alt)
					],
					absent: [
						...readOccurrences(b, alternativeReads(from.alt, "negative", scopes)),
						...groupedAt(b, from.alt),
						...target.flatMap((t) => t.absent),
						...grouped
					]
				})
			})
		case "key": {
			return flatMapNonEmpty(armsAt(rule.side.arms, scopes), (first, i) => {
				const [head, ...tail] = armsAt(rule.side.arms, scopes).slice(i)
				if (head === undefined) {
					defect("a key's side yields its alternatives alike at every reading")
				}
				return mapNonEmpty([head, ...tail], (other) => {
					const b = new WitnessBuilder(scopes)
					b.link(first.alt.links)
					b.link(other.alt.links)
					b.terms(first, other)
					return b.built({
						rows: extendNonEmpty(matched(b, first.alt.matches), matched(b, other.alt.matches)),
						present: [
							...readOccurrences(b, alternativeNegated(first.alt, "positive", scopes)),
							...readOccurrences(b, alternativeNegated(other.alt, "positive", scopes)),
							...groupedAt(b, first.alt),
							...groupedAt(b, other.alt)
						],
						absent: [
							...readOccurrences(b, alternativeReads(first.alt, "negative", scopes)),
							...readOccurrences(b, alternativeReads(other.alt, "negative", scopes)),
							...groupedAt(b, first.alt),
							...groupedAt(b, other.alt)
						]
					})
				})
			})
		}
	}
}

/**
 * How deep a probed rule's definitions kept whole (DefinedMatch) nest: 0 where no arm of a side matches one, at any
 * depth of its negations and of an aggregating rule's body; else one more than the deepest nesting inside the arms of
 * its deepest such match. A probe statement reads each definition's unfolding at each of its occurrences, so a chain
 * of definitions each matching the one below `u` times reads its leaf `u (u^depth - 1)` times: inherent to a probe
 * without recursion.
 */
export const definitionDepth = (rule: ProbedRule): number => {
	const deepest = <A>(items: ReadonlyArray<A>, depthOf: (item: A) => number): number =>
		items.reduce((deep, item) => Math.max(deep, depthOf(item)), 0)
	const armsDepth = (arms: ReadonlyArray<LiveArm>): number => deepest(arms, armDepth)
	const armDepth = (arm: LiveArm): number =>
		Math.max(
			deepest(arm.matches, matchDepth),
			deepest(arm.negated, (negation) => armsDepth(negation.arms))
		)
	const matchDepth = (match: ArmMatch): number => {
		switch (match.kind) {
			case "stored":
				return 0
			case "grouped":
				return armsDepth(match.groups.body)
			case "defined":
				return 1 + armsDepth(match.arms)
		}
	}
	switch (rule.kind) {
		case "contained":
			return Math.max(armsDepth(rule.from.arms), armsDepth(rule.to.arms))
		case "key":
		case "check":
			return armsDepth(rule.side.arms)
	}
}
