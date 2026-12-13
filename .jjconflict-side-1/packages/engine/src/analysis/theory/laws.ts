import { sameMembers } from "@bjornpagen/grizzle-text/base/array"
import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	extendNonEmpty,
	flatMapNonEmpty,
	headNonEmpty,
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import { provesKey } from "#compiler/analysis/derived/analyze.ts"
import { refuseAnalysis } from "#compiler/analysis/fail.ts"
import {
	type JoinColumn,
	type Met,
	meetType,
	metColumn,
	type SelfJoin,
	type ViolationBuilder
} from "#compiler/analysis/theory/build.ts"
import {
	axisBase,
	drawnNamed,
	type FamilyShape,
	type FamilyStatement,
	carriedRank,
	FamilyEntry,
	familyShape,
	familyText,
	type FoldEntry,
	foldEntry,
	foldPlanes,
	type FoldStatement,
	formerRank,
	isTree,
	membersSelection,
	Namings,
	type Ride,
	type RidingPair,
	riddenFamily,
	ridesOf,
	slotsText,
	type TreeFamilyShape,
	type TreeStatement,
	familySides,
	relationField,
	fieldTermOf,
	treeShape
} from "#compiler/analysis/theory/families.ts"
import {
	derivedSideArms,
	headingOf,
	type LawSide,
	type LiveEnv,
	liveArms,
	type LiveReading,
	type QueryRule,
	refuseAggregatesAcrossUnits,
	type RuleLaw,
	type RegionSide,
	type RuleSide,
	ruleReads,
	type SideSource,
	storedSideArm,
	type TransitionRelation,
	type TransitionRule,
	transitionRows,
	type ViolationSide,
	violationOver,
	violationQuery,
	type WholeRule
} from "#compiler/analysis/theory/query.ts"
import { type RegionFacts, wholeRule } from "#compiler/analysis/theory/unit.ts"
import { combineRule, foldPlane } from "#compiler/check/fold.ts"
import {
	canonicalEquals,
	catchRefusal,
	ownedText,
	refuse,
	refuseWith,
	unwrap,
	withoutSourceLocs
} from "#compiler/core/canonical.ts"
import type { FamilyName } from "#compiler/core/causes.ts"
import type { CompileError } from "#compiler/core/errors.ts"
import { grizzleFieldName } from "#compiler/core/field-name.ts"
import { type DeclaredName, type Identity, identifierOf } from "#compiler/core/identity.ts"
import type { Identifier } from "#compiler/core/ids.ts"
import { childLoc, type SourceLoc } from "#compiler/core/loc.ts"
import { compareStrings } from "#compiler/core/order.ts"
import type { Refused } from "#compiler/core/refusals.ts"
import type { MonoidName } from "#compiler/core/writings.ts"
import {
	connectiveExpr,
	type ExprDesc,
	everyFact,
	exprChildren,
	expandSeries,
	type FieldDesc,
	fieldTermsOf,
	type InferredExpr,
	type InferredQuery,
	type LevelPlace,
	levelWithin,
	type QueryDesc,
	type SelectionDesc,
	seriesPair,
	type TermDesc,
	termText,
	type TransitionDesc,
	type TransitionKind,
	transitionFields
} from "#compiler/ir/desc.ts"
import {
	type ExprSpec,
	OpId,
	type ScalarExpr,
	type TypedLiteral,
	storedColumn
} from "#compiler/ir/expr.ts"
import type { AxisKind, Family, FamilyFold, TreeFamily } from "#compiler/ir/family.ts"
import type { ViewRead } from "#compiler/ir/keys.ts"
import {
	type ClosedTheoryRelation,
	type DeclaredSide,
	type FamilyKey,
	familyKey,
	isRangeField,
	relationKeys,
	type OrdinaryKey,
	keyLawShape,
	type LawField,
	type LawShape,
	type LawSource,
	type NormalizedLaw,
	type RelationInfo,
	type Selector,
	type RangeField,
	type StoredDerivedRelation,
	type TheoryRelation
} from "#compiler/ir/law.ts"
import { accumulations, type CombineFn, combine, monoidSpecs } from "#compiler/ir/monoid.ts"
import type { RelNode } from "#compiler/ir/rel.ts"
import { conservativeMeta, countedEvery, type HeadingColumn } from "#compiler/ir/rel.ts"
import { baseOf, type DomainInfo, type ScalarType, rangeOf } from "#compiler/ir/scalar.ts"
import { countOverload, unaryOverload } from "#compiler/scalar/aggregate.ts"
import { irLiteral, literalAt } from "#compiler/scalar/compute/literal.ts"
import {
	type LowerEnv,
	type Lowered,
	lowerPredicate,
	lowerTerm
} from "#compiler/scalar/compute/lower.ts"
import { noParams } from "#compiler/scalar/compute/typing.ts"
import { guardedTerm } from "#compiler/scalar/natural.ts"
import type { PatternAutomata } from "#compiler/scalar/regex/patterns.ts"
import {
	keptBy,
	type OwnedDeclaredDomain,
	type OwnedKey,
	type OwnedStatement,
	type OwnedTransitionLaw,
	ownedTargetRelations,
	ownedTransitionRelations,
	type StatedStatement,
	type SidePair,
	type SideScope
} from "#compiler/schema/own.ts"
import {
	btreeEntry,
	type DatumBound,
	datumBound,
	type EntryColumn,
	setDatumBound
} from "#compiler/schema/representability.ts"
import type { StatedEntry } from "#compiler/types/changeset/changeset.ts"

/** A row check as its statement states it: its relation, its name and predicate, and its constraint identifier, which
 * ownership named. */
interface StatedCheck {
	readonly kind: "check"
	readonly relation: string
	readonly rel: TheoryRelation
	readonly name: DeclaredName
	readonly predicate: ExprDesc
	readonly named: Identity<"check">
}

/**
 * A rule one of whose sides reads a derived relation, judged on its definition at every commit by the deferred
 * constraint triggers the law model plans for it (analysis/theory/query.ts), as its statement states it.
 */
interface StatedRule {
	readonly kind: "rule"
	readonly rule: QueryRule
}

/** A side of a rule over a query as its statement writes it: its scope, its terms, and its variables' prefix. */
interface SideInput {
	readonly scope: SideScope
	readonly terms: NonEmptyReadonlyArray<TermDesc>
	readonly prefix: string
}

/** A side as its statement writes it (`SideInput`), with its declaration resolved (query.ts LawSide). */
interface WrittenSide {
	readonly input: SideInput
	readonly declared: LawSide
}

/** A law with each side mapped by `f`. */
const lawOver = <A, B>(law: RuleLaw<A>, f: (side: A) => B): RuleLaw<B> => {
	switch (law.kind) {
		case "contained":
			return { kind: "contained", from: f(law.from), to: f(law.to) }
		case "key":
			return { kind: "key", side: f(law.side) }
		case "check":
			return { kind: "check", name: law.name, predicate: law.predicate, side: f(law.side) }
	}
}

/** A law with each side mapped by `f`, a refusal of either side its refusal. */
const lawSidesOf = <A, B, E>(
	law: RuleLaw<A>,
	f: (side: A) => Result.Result<B, E>
): Result.Result<RuleLaw<B>, E> => {
	switch (law.kind) {
		case "contained":
			return Result.flatMap(f(law.from), (from) =>
				Result.map(f(law.to), (to): RuleLaw<B> => ({ kind: "contained", from, to }))
			)
		case "key":
			return Result.map(f(law.side), (side): RuleLaw<B> => ({ kind: "key", side }))
		case "check":
			return Result.map(f(law.side), (side): RuleLaw<B> => ({
				kind: "check",
				name: law.name,
				predicate: law.predicate,
				side
			}))
	}
}

/** A law over its sides' declarations. */
const lawSides = (law: RuleLaw<WrittenSide>): RuleLaw<LawSide> =>
	lawOver(law, (side) => side.declared)

/**
 * One foreign key a containment rule over a query lowers to: the source side over the terms one match of its target's
 * definition holds, contained in that match's relation over the fields the match binds them at, selected by the
 * constants the match fixes, as a hand-written containment into a select() side is (laws/model/plan.ts #fixedTarget).
 */
interface LoweredPart {
	readonly from: ResolvedSide
	readonly to: ResolvedSide
}

/**
 * How a rule over a query is discharged at every COMMIT: by its deferred constraint triggers (query.ts), or, for a
 * containment into a key-shaped conjunction of stored relations, by one deferred foreign key per match of its target's
 * definition (`Normalizer.#lowering`), which the conjunction of the parts' containments is.
 */
type RuleLowering =
	| { readonly kind: "triggers" }
	| { readonly kind: "foreignKeys"; readonly parts: NonEmptyReadonlyArray<LoweredPart> }

/** A rule over a query as its detail is written: as stated, with how it is discharged. Its identity reads the rule
 * alone, so a rule is one law whichever way it is discharged. */
interface WrittenRule extends StatedRule {
	readonly lowering: RuleLowering
}

/**
 * A law's detail as normalization states it, before its violation query is written: a row check's predicate not yet
 * lowered, a rule's violation query not yet checked, and a family's or a tree's shape before the containments it
 * carries and the folds over it. Every written detail is one of these too, so a law's identity reads either.
 */
export type StatedDetail =
	| Exclude<LawDetail, { readonly kind: "family" | "tree" | "rule" }>
	| StatedRule
	| { readonly kind: "family"; readonly family: Omit<Family, "axes" | "folds"> }
	| { readonly kind: "tree"; readonly family: Omit<TreeFamily, "axes" | "folds"> }

/**
 * Where a containment lowers: to its own native, or onto the axis of a family it rides (families.ts ridesOf), its pairs beyond the
 * axis's key carried by that axis's foreign key and its law among the laws the foreign key states.
 */
export type ContainmentLowering =
	| { readonly kind: "own" }
	| { readonly kind: "rides"; readonly family: FamilyName; readonly axis: AxisKind }

/**
 * What a law states beyond its shape and the relations it reads, per shape family.
 *
 * Each side's fields are its pairs' fields on that side, in pair order. A family's and a tree's detail is its resolved
 * Family, every axis's carried pairs and every fold over it included; a fold's names its family and its position among
 * the family's folds, beside the statement it is.
 */
export type LawDetail =
	| {
			readonly kind: "key"
			readonly relation: string
			readonly rel: TheoryRelation
			/** The key as the checked schema minted it (ir/law.ts KeyShape), named by its constraint. */
			readonly key: OrdinaryKey
	  }
	| StatedCheck
	| {
			readonly kind: "domain"
			readonly domain: string
			readonly owned: OwnedDeclaredDomain
			readonly uses: ReadonlyArray<DeclaredDomainUse>
	  }
	| {
			/**
			 * A key over a side of an ordinary or closed relation beyond a relation key's: a selected side's, or one with
			 * a pred term.
			 */
			readonly kind: "projectedKey"
			readonly side: ResolvedSide & { readonly rel: RelationInfo | ClosedTheoryRelation }
	  }
	| {
			/**
			 * A key over a stored derived relation's scalar fields, over every row (`projectedKeyDetail`): the UNIQUE its
			 * table holds (laws/model/plan.ts storedKey), over `fields`, the side's terms in its order, under the name its
			 * side states, `rel` the relation its table is installed as.
			 */
			readonly kind: "storedKey"
			readonly side: ResolvedSide
			readonly rel: StoredDerivedRelation
			readonly fields: NonEmptyReadonlyArray<LawField>
	  }
	| {
			readonly kind: "containment"
			readonly from: ResolvedSide
			readonly to: ResolvedSide
			readonly pairs: NonEmptyReadonlyArray<ResolvedPair>
			readonly pairing: ContainmentPairing
			/** Its own native, or a family axis it rides. */
			readonly lowers: ContainmentLowering
	  }
	| { readonly kind: "family"; readonly family: Family }
	| { readonly kind: "tree"; readonly family: TreeFamily }
	| (WrittenRule & {
			/** Its violation query as normalization wrote it (query.ts violationQuery), which the violation queries'
			 * writer checks against the checked schema and reads (laws/model/violations.ts). */
			readonly violation: InferredQuery
	  })
	| {
			readonly kind: "fold"
			readonly family: FamilyName
			/** Its position among its family's folds (Family.folds). */
			readonly fold: number
			readonly monoid: MonoidName
			/** The step side over the family's member, and the end side over its owner, as the statement declares them. */
			readonly step: ResolvedSide
			readonly end: ResolvedSide
	  }

/** A containment's source term with the target term it meets. */
export interface ContainmentPair {
	readonly from: TermDesc
	readonly to: TermDesc
}

/** A term of a declared side, the handle of its field resolved: the field's own value, or its pred. */
export type ResolvedTerm = TermDesc & { readonly column: LawField }

/** A resolved term over a range field. */
export type RangeTerm = TermDesc & { readonly column: RangeField }

export const isRangeTerm = (t: ResolvedTerm): t is RangeTerm => isRangeField(t.column)

/** A containment pair with its two terms resolved. */
interface ResolvedPair {
	readonly from: ResolvedTerm
	readonly to: ResolvedTerm
}

/** A selector of a declared side, with the handle of the field it selects. */
export interface ResolvedSelector extends Selector {
	readonly col: LawField
}

/**
 * One conjunct of a declared side's selection, resolved: its predicate and canonical text, which a law's identity
 * reads, and the fields of its relation it reads, in declared field order. It is `fixed` when it fixes a field to a
 * literal, `field = literal` with the literal a value of its field's type exactly (`LawSides.selector`) and no other
 * conjunct fixing that field, the form a constant selection and evidence read; any other is `general`.
 */
export type ResolvedConjunct =
	| (ConjunctOf<"fixed"> & { readonly selector: ResolvedSelector })
	| ConjunctOf<"general">

/** What every resolved conjunct holds, of its form `K`. */
interface ConjunctOf<K extends "fixed" | "general"> {
	readonly kind: K
	readonly predicate: ExprDesc
	readonly text: string
	readonly reads: ReadonlyArray<LawField>
}

/** A fixed conjunct (`ResolvedConjunct`). */
type FixedConjunct = Extract<ResolvedConjunct, { readonly kind: "fixed" }>

/** A declared side's selection resolved: its conjuncts, in canonical order. None reads every fact. */
export interface ResolvedSelection {
	readonly conjuncts: ReadonlyArray<ResolvedConjunct>
}

/** A selection every conjunct of which is fixed: what evidence reads, and closed facts. */
export interface FixedSelection extends ResolvedSelection {
	readonly conjuncts: ReadonlyArray<FixedConjunct>
}

/** The selection as one of fixed conjuncts, or undefined when a conjunct is general. */
export const fixedSelection = (selection: ResolvedSelection): FixedSelection | undefined => {
	const fixed = selection.conjuncts.filter((c): c is FixedConjunct => c.kind === "fixed")
	return fixed.length === selection.conjuncts.length ? { conjuncts: fixed } : undefined
}

/** A fixed selection's selectors, in field name order: none for every fact. */
export const selectorsOf = (selection: FixedSelection): ReadonlyArray<ResolvedSelector> =>
	selection.conjuncts.map((c) => c.selector).toSorted((a, b) => compareStrings(a.column, b.column))

/**
 * A side a statement declares, with the relation it names and the field of each term resolved where the statement is
 * normalized, and its selection resolved, of the kind `S` proves. The terms and the conjuncts' predicates stay what a
 * law's identity reads; the resolved members are what its consumers read.
 */
export interface ResolvedSide<
	S extends ResolvedSelection = ResolvedSelection
> extends DeclaredSide {
	readonly rel: TheoryRelation
	readonly terms: NonEmptyReadonlyArray<ResolvedTerm>
	readonly selection: S
}

/**
 * How a containment law's sides pair: term by term, or with one range field each, a coverage law that pairs the
 * source's range `from` with the target's range `to`.
 */
type ContainmentPairing = { readonly kind: "scalar" } | ({ readonly kind: "range" } & RangePair)

/** The shape a containment law is: a coverage law when its sides pair a range, else a containment. */
const containmentShape = (pairing: ContainmentPairing): LawShape => {
	switch (pairing.kind) {
		case "range":
			return "coverage"
		case "scalar":
			return "contained"
	}
}

/**
 * The law a key over the projected side `side` states, read once where the key is normalized: over a stored derived
 * relation, a key over its scalar fields over every row, the UNIQUE its table holds (`storedKey`); over any other
 * relation, a key over its side (`projectedKey`). A key over a stored derived relation's selection, a term not a field,
 * or a range is refused: its law column, or its range's exclusion constraint, would be an object of a table only its
 * upkeep writes, which no statement of the law model alters (d11-design §3.2).
 */
const projectedKeyDetail = (
	side: ResolvedSide,
	loc: SourceLoc
): Extract<LawDetail, { readonly kind: "projectedKey" | "storedKey" }> => {
	const rel = side.rel
	if (rel.kind !== "stored") {
		return { kind: "projectedKey", side: { ...side, rel } }
	}
	const whole = side.selection.conjuncts.length === 0
	const fields = whole ? fieldTermsOf(side.terms) : undefined
	if (fields === undefined || fields.some((t) => isRangeField(t.column))) {
		return refuseWith({
			_tag: "UnsupportedLawFamily",
			at: loc,
			capability: {
				kind: "storedKey",
				relation: rel.name,
				side: { relation: side.relation, terms: side.terms.map(termText) },
				selected: whole ? "whole" : "selected"
			}
		})
	}
	return { kind: "storedKey", side, rel, fields: mapNonEmpty(fields, (t) => t.column) }
}

/** Where a domain's values are stored: a column of the domain itself, or one endpoint of a range over it. */
export interface DeclaredDomainUse {
	readonly relation: string
	readonly rel: TheoryRelation
	readonly field: LawField
	readonly at: "column" | "lower" | "upper"
}

/**
 * A normalized law: the frozen record (ir/law.ts) with every statement it came from and its detail.
 *
 * Law normalization: statements to normalized laws with their violation queries.
 *
 * Every law is a query that must be empty. Each statement of the owned schema is normalized into one or
 * more recognized shapes, each with its source identity, the relations it reads, and the violation query the shape
 * denotes. A side a statement declares is a partial projection: each row its selection holds on gives the tuple of its
 * terms where every term is defined, a pred term where its field is above zero.
 *
 * - a relation's primary key and each candidate key: two facts agreeing on the key and differing elsewhere; a key
 *   with a range field is a pointwise nonoverlap rule, so two different facts agreeing on its scalar fields whose ranges
 *   share a point;
 * - a key over a projected side: two rows of the side agreeing on its terms and differing elsewhere;
 * - a domain: a stored value whose domain predicate is false, at every column of the domain and at both
 *   endpoints of every range over it;
 * - a row check: a row whose predicate is false;
 * - a containment: a source tuple with no matching target tuple, a pred term compared in numeric; one whose sides pair
 *   a range field is a coverage law: a source fact a point of whose range no target fact of its scalar group covers, evaluated
 *   against the maximal covered segments;
 * - a family: a member with no owner, and, ordered, two members at one slot, a slot at or past its owner's
 *   count, a slot above zero with no member below it, or a count above zero with no member at its last slot; counted,
 *   an owner whose count is not its number of members; each arm naming the owner;
 * - a tree: its family's lemmas over every row but its roots, and T2 to T6 with the root pin, each arm naming a
 *   row;
 * - a fold: with its accumulators named, its copies, its combine and its identity pins; hidden, an owner
 *   whose end is not the monoid's aggregate of its members' step values; each arm naming the owner;
 * - a containment that rides a family axis and carries an accumulated column: besides, a base row of the axis whose
 *   copy is not its start, each arm naming the axis's group.
 *
 * A containment pairing more than one range field is UnsupportedLawFamily. Coverage into a target without a range key has
 * an exact violation query and is normalized; its lowering, not its meaning, is what law specialization refuses.
 */
export interface TheoryLaw extends NormalizedLaw {
	/** A theory law's own identifier, never a text pattern's. */
	readonly id: Identifier<"law">
	/** The law's identity at the naming door (theory.ts lawIdentityOf), whose identifier is its `id`. */
	readonly named: Identity<"law">
	readonly statements: ReadonlyArray<number>
	readonly detail: LawDetail
	/**
	 * The catalog entry its statements' author declares for it, merged over every statement that states it
	 * (runtime/law-entry.ts mergedEntry), or none, so its entry is derived: no part of its identity.
	 */
	readonly entry: StatedEntry
}

/** What a law's identity is computed from: everything but its id, its location, its catalog entry and its detail as
 * written, its detail as stated. */
export type LawIdentity = Omit<TheoryLaw, "id" | "named" | "loc" | "detail" | "entry"> & {
	readonly detail: StatedDetail
}

/** A statement a law comes from: its index in the owned schema's statements, and where it is declared. */
interface StatementSource {
	readonly index: number
	readonly loc: SourceLoc
}

/** A law before it has an identity: its record but its statements, the statements it comes from, and how its detail is
 * written. */
interface LawDraft {
	readonly identity: Omit<LawIdentity, "statements">
	readonly sources: ReadonlyArray<StatementSource>
	readonly write: LawWriting
}

/**
 * How a law's detail is written as the theory carries it (theory.ts buildTheory): a family's and a tree's resolved once
 * the theory resolves its families, any other law's as stated; or, for a rule over a query, with its violation query, a
 * description the checker reads (analysis/theory/query.ts violationQuery), which the theory admits and carries checked,
 * and how it is discharged (`RuleLowering`).
 * No law's violation query is written here (laws/model/violations.ts), and no predicate is lowered: law specialization
 * lowers what it serves or installs.
 */
type LawWriting =
	| { readonly kind: "built"; readonly detail: () => LawDetail }
	| { readonly kind: "query"; readonly violation: InferredQuery; readonly detail: WrittenRule }

/** A draft whose detail is as stated: every law but a family and a tree. */
interface StatedDraft {
	readonly identity: Omit<LawIdentity, "statements" | "detail"> & {
		readonly detail: Exclude<LawDetail, { readonly kind: "family" | "tree" }>
	}
	readonly sources: ReadonlyArray<StatementSource>
}

/** A stated draft as a law draft: its detail as stated. */
const lawDraft = (draft: StatedDraft): LawDraft => ({
	identity: draft.identity,
	sources: draft.sources,
	write: { kind: "built", detail: () => draft.identity.detail }
})

/** The draft of a key ownership owned over `r`, its handles the checked schema's: a relation's primary key, or a key
 * statement's. */
const keyDraft = (
	r: TheoryRelation,
	key: OrdinaryKey,
	source: { readonly kind: "relation" | "key"; readonly statement: number },
	sources: ReadonlyArray<StatementSource>
): StatedDraft => {
	const relation = r.name
	return {
		identity: {
			shape: keyLawShape(key),
			source,
			reads: new Set([relation]),
			detail: { kind: "key", relation, rel: r, key }
		},
		sources
	}
}

/** An ordinary relation with the law of its primary key, as kept. */
export interface PrimaryKeyKept {
	readonly relation: RelationInfo
	readonly kept: KeptLaw
}

/** A fold's nonempty step selection, lowered over a scan of its member's row, which `region` is. */
interface FoldSelection {
	readonly region: RelNode
	readonly where: NonEmptyReadonlyArray<ScalarExpr>
}

/** The families resolved (Normalizer.resolve), with each fold's nonempty step selection and its scan. */
export interface ResolvedFamilies {
	readonly families: ReadonlyArray<Family>
	readonly selections: ReadonlyArray<FoldSelection>
}

/** A row check's predicate lowered over a scan of its relation's row, which `region` is. */
interface CheckPredicate {
	readonly region: RelNode
	readonly predicate: ScalarExpr
}

/**
 * A law the normalizer keeps: the first draft of its identity, with the statements of every equivalent draft merged
 * into it, and the location its first draft was tracked at.
 */
export class KeptLaw {
	readonly named: Identity<"law">
	readonly draft: LawDraft
	/** Where the first draft was normalized: a statement's, a relation's for its primary key, a domain's. */
	readonly tracked: SourceLoc
	#sources: ReadonlyArray<StatementSource>

	constructor(named: Identity<"law">, draft: LawDraft, tracked: SourceLoc) {
		this.named = named
		this.draft = draft
		this.tracked = tracked
		this.#sources = draft.sources
	}

	/** Merges an equivalent draft's statements: every statement once, in statement order. */
	merge(sources: ReadonlyArray<StatementSource>): void {
		this.#sources = [
			...new Map([...this.#sources, ...sources].map((s) => [s.index, s] as const)).values()
		].toSorted((a, b) => a.index - b.index)
	}

	/** The law's record but its id, violation and location: the draft's, with every statement it came from. */
	get identity(): LawIdentity {
		return { ...this.draft.identity, statements: this.#sources.map((s) => s.index) }
	}

	/**
	 * Where the law is declared: its first declaring statement's location, or, for a primary key or a domain, which no
	 * statement declares, the relation's or the domain's it was tracked at.
	 */
	get loc(): SourceLoc {
		const [first] = this.#sources
		return first === undefined ? this.tracked : first.loc
	}
}

/** The range pair of a coverage law: the pair, and its source and target terms, each over a range field. */
interface RangePair {
	readonly pair: ResolvedPair
	readonly from: RangeTerm
	readonly to: RangeTerm
}

/**
 * What a law's sides are resolved in (LawSides) and its violation query written in (lawViolation): the schema's
 * relations, and what lowering a law's predicate or term reads of the schema's types, with the closed relations it may
 * apply.
 */
export interface SidesEnv {
	readonly relations: ReadonlyMap<string, TheoryRelation>
	readonly lowerEnv: {
		readonly fieldType: LowerEnv["fieldType"]
		readonly patterns: PatternAutomata
		readonly closed: LowerEnv["closed"]
	}
}

/** What normalizing the schema's laws reads of it: its sides' environment, and what a statement's laws are read by. */
export interface NormalizeEnv extends SidesEnv {
	/** Each derived relation's definition, by name: undefined for a stored or closed relation. */
	readonly definition: (relation: string) => QueryDesc | undefined
	/**
	 * Each derived relation's definition as a Base over it reads it, its proven keys (analysis/derived/analyze.ts
	 * DerivedDefinition `read`), by name, live or stored: undefined for an authored or closed relation.
	 */
	readonly derivedRead: (relation: string) => ViewRead | undefined
	/** The descriptor each column of a definition is delivered at (query.ts LiveEnv.columnType). */
	readonly columnType: LiveEnv["columnType"]
	/** How the violation queries read their relations live, each query read once (query.ts LiveReading). */
	readonly live: LiveReading
	/** A law's identity at the naming door (theory.ts lawIdentityOf). */
	readonly named: (law: LawIdentity) => Identity<"law">
	/** The containments of the schema's statements a whole rule's region reads (unit.ts RegionFacts). */
	readonly regionFacts: RegionFacts
	/**
	 * Whether a declared unit is sealed (analysis/theory/frozen.ts foundedAt): every row of every relation under it at a
	 * key is inserted by the one transaction that founds the key, so a whole rule's read of a unit that transaction wrote
	 * reads the rows it wrote, its delta, and nothing more (`#accrues`).
	 */
	readonly sealed: (unit: string) => boolean
	/** Each level's place (schema/own.ts OwnedLevel), what a relation's `level` is read by (ir/desc.ts levelWithin). */
	readonly levels: ReadonlyArray<LevelPlace>
}

/** A statement's pairs as a containment from its left side into its right. */
const leftToRight = (
	pairs: NonEmptyReadonlyArray<SidePair>
): NonEmptyReadonlyArray<ContainmentPair> =>
	mapNonEmpty(pairs, (p) => ({ from: p.left, to: p.right }))

/** A key statement as ownership admitted it. */
type KeyStatement = Extract<OwnedStatement, { readonly kind: "key" }>

/** Each domain a type is, from the outside in (a domain may be declared over another, scalar/compute/types.ts). */
const domainChain = (t: ScalarType): ReadonlyArray<DomainInfo> => {
	const chain: Array<DomainInfo> = []
	for (let domain = t.domain; domain !== undefined; domain = domain.base.domain) {
		chain.push(domain)
	}
	return chain
}

/** A side's scope: its relation and its selection, the terms beside it. */
const scopeOf = (side: {
	readonly relation: string
	readonly selection: SelectionDesc
}): SideScope => ({
	relation: side.relation,
	selection: side.selection
})

/** A side over `relation` whose selection is `conjuncts`. */
const scopeOver = (relation: string, conjuncts: ReadonlyArray<ExprDesc>): SideScope => ({
	relation,
	selection: { conjuncts }
})

/** A field as a description's operand, its domain stripped to its base: the form a fold's combine is proved in. */
const based = (f: LawField): ExprDesc => ({ kind: "base", arg: { kind: "field", field: f.name } })

/** `f`'s value holds the handle `h` of its roster: the set {h} meets it. */
const holds = (f: LawField, h: string): ExprDesc => ({
	kind: "not",
	arg: {
		kind: "compute",
		fn: "disjoint",
		args: [
			{ kind: "literal", value: { handles: [h] }, type: f.desc },
			{ kind: "field", field: f.name }
		]
	}
})

/**
 * A copy an axis carries whose source column is accumulated, pinned at the axis's base: its relation's rows where `at`
 * is 0 hold `start` in `field`.
 */
interface Pin {
	readonly relation: RelationInfo
	readonly at: LawField
	readonly field: LawField
	/** What the field holds at the base, where the axis names no row to copy: its start. */
	readonly start: TypedLiteral
}

/**
 * The sides a family's laws read, each resolved once where its law is kept: the members over their group, over their
 * slots and over their predecessors' slots, and the owner over its key, over its count and over its last slot. The
 * slot sides are an ordered family's, whose index is a field (`ordered`); an unordered family has none (`unordered`).
 */
interface FamilySides {
	readonly witness: NonEmptyReadonlyArray<HeadingColumn>
	readonly group: ResolvedSide
	readonly owner: ResolvedSide
	readonly counted: ResolvedSide
	readonly slots:
		| {
				readonly kind: "ordered"
				readonly at: ResolvedSide
				readonly before: ResolvedSide
				readonly last: ResolvedSide
		  }
		| { readonly kind: "unordered" }
}

/**
 * The sides a tree's own laws read beside its family's, T2 to T6 (treeArms). T0, each member's root fields its
 * parent's, and T1, (r…, start) a key, are its family's owner lemma and its relation's primary key.
 */
interface TreeSides {
	/** T4: each later child's start is its predecessor's end. */
	readonly next: readonly [ResolvedSide, ResolvedSide]
	/** T5: each parent's last child's end is the parent's end. */
	readonly close: readonly [ResolvedSide, ResolvedSide]
	/** T2, the root pin, T3 and T6, row checks of the tree relation. */
	readonly checks: ReadonlyArray<ExprDesc>
}

/** The sides one fold's law reads: its copies and pins when its accumulators are fields, its aggregate when hidden. */
type FoldSides =
	| {
			readonly kind: "visible"
			/** Per plane: the predecessor copy before ← after, and the last copy end ← after. */
			readonly planes: NonEmptyReadonlyArray<{
				readonly copy: readonly [ResolvedSide, ResolvedSide]
				readonly last: readonly [ResolvedSide, ResolvedSide]
				readonly before: LawField
				readonly end: LawField
				readonly identity: TypedLiteral
			}>
			readonly index: LawField
			/** The combine every member row proves, after = combine(before, x) where the step selects it. */
			readonly combine: ExprDesc
	  }
	| {
			readonly kind: "aggregate"
			/** Its end's aggregate over its members' steps (ir/monoid.ts Accumulation): count's a sum of ones, their count. */
			readonly aggregate: "sum" | "max"
			/** The members the fold steps over, by their group. */
			readonly members: ResolvedSide
			/** The owner over its key and its end. */
			readonly owner: ResolvedSide
			/** What each member steps the fold by (FamilyFold `step`): one, or its field's value. */
			readonly step: FamilyFold["step"]
			readonly identity: TypedLiteral
	  }
	| {
			readonly kind: "handles"
			/** Per handle of the step value's roster, the members holding it and the owners whose end plane holds it. */
			readonly handles: NonEmptyReadonlyArray<{
				readonly members: ResolvedSide
				readonly ends: NonEmptyReadonlyArray<ResolvedSide>
			}>
	  }

/**
 * A law's sides over an owned schema's relations, resolved where its statement names them: each relation and field
 * by its handle, each selection's conjuncts with their texts and the fields they read, each fixed one's literal typed
 * at its field. Normalization resolves its laws' sides by it, and the violation queries' writer the sides a family's,
 * a tree's and a fold's violation query reads (lawViolation), which no other reader needs.
 */
export class LawSides {
	readonly env: SidesEnv

	constructor(env: SidesEnv) {
		this.env = env
	}

	/** The scalar type of a declared field type, at `loc`, or its refusal thrown. */
	type(desc: FieldDesc, loc: SourceLoc): ScalarType {
		return unwrap(this.env.lowerEnv.fieldType(desc, loc))
	}

	relation(name: string, loc: SourceLoc): TheoryRelation {
		const r = this.env.relations.get(name)
		if (r === undefined) {
			return refuseAnalysis(loc, { kind: "unknownRelation", name })
		}
		return r
	}

	/** The law side of `scope` over `terms`, its relation and each term's field resolved, and its selection resolved. */
	side(scope: SideScope, terms: NonEmptyReadonlyArray<TermDesc>, loc: SourceLoc): ResolvedSide {
		const r = this.relation(scope.relation, loc)
		return this.sideOver(
			scope,
			r,
			mapNonEmpty(terms, (t) => this.term(r, t, loc)),
			loc
		)
	}

	/** The term `t` of a side of `r`, its field resolved. */
	term(r: TheoryRelation, t: TermDesc, loc: SourceLoc): ResolvedTerm {
		return { ...t, column: relationField(r, t.field, loc) }
	}

	/** The side of `scope` over `r` with its terms resolved, its selection resolved. */
	sideOver(
		scope: SideScope,
		r: TheoryRelation,
		terms: NonEmptyReadonlyArray<ResolvedTerm>,
		loc: SourceLoc
	): ResolvedSide {
		return {
			relation: scope.relation,
			rel: r,
			terms,
			selection: this.#selection(r, scope.selection, loc)
		}
	}

	/**
	 * The selector `field = literal` states over `r` (`ResolvedSelector`): the literal at the field's type, where it is a
	 * value of it exactly. A literal with no type of its own takes the field's type as written, and is refused where it
	 * is no value of it, a decimal of more digits than the field's numeric(p, s) holds among them
	 * (scalar/compute/literal.ts comparedRounding), as a predicate's operand and a match's binding are: never
	 * rounded, since the selection compares the field with it exactly. A literal typed at a type of its own compares at
	 * that type, so it fixes the field only where the field's type holds its value exactly: 1.30 at numeric(10, 2) over
	 * a numeric(5, 1) field is its 1.3, while 1.25 there, or a text the field's refinement does not admit, equals no
	 * value of the field and fixes nothing, its conjunct a general one.
	 */
	selector(
		r: TheoryRelation,
		field: string,
		literal: LiteralOperand,
		loc: SourceLoc
	): ResolvedSelector | undefined {
		const col = relationField(r, field, loc)
		const typed = literalAt.compared(literal.value, col.type)
		if (literal.type === undefined) {
			if (typed.ok) {
				return { column: col.name, value: typed.value, col }
			}
			switch (typed.error.kind) {
				case "host":
					return refuse(
						"MalformedDescription",
						loc,
						`a selection on ${r.name}.${field}: ${typed.error.what}`
					)
				case "outside":
					return refuseWith({
						_tag: "MalformedDescription",
						at: loc,
						what: {
							kind: "literalOutside",
							place: { kind: "selection", relation: r.name, field },
							outside: typed.error.outside
						}
					})
			}
		}
		const own = irLiteral(literal.value, this.type(literal.type, loc))
		return typed.ok && own.ok && canonicalEquals(own.value, typed.value)
			? { column: col.name, value: typed.value, col }
			: undefined
	}

	/**
	 * A side's selection resolved over `r` (`ResolvedSelection`): each conjunct with its canonical text and the fields it
	 * reads, fixed where it fixes a field no other conjunct fixes, at a literal its type holds (`selector`).
	 */
	#selection(r: TheoryRelation, selection: SelectionDesc, loc: SourceLoc): ResolvedSelection {
		const read = selection.conjuncts.map((predicate) => {
			const equality = fieldEquality(predicate)
			return {
				predicate,
				text: ownedText(predicate, withoutSourceLocs),
				reads: r.fields.filter((f) => mentions(predicate, f.name)),
				selector:
					equality === undefined
						? undefined
						: this.selector(r, equality.field, equality.literal, loc)
			}
		})
		const fixings = (field: string): number =>
			read.filter((c) => c.selector?.column === field).length
		return {
			conjuncts: read.map(({ selector, ...c }): ResolvedConjunct =>
				selector === undefined || fixings(selector.column) > 1
					? { kind: "general", ...c }
					: { kind: "fixed", ...c, selector }
			)
		}
	}

	/** The sides a family's lemmas read (FamilySides), over its members' selection. */
	familySides(f: FamilyShape, loc: SourceLoc): FamilySides {
		const members = membersSelection(f)
		const group = mapNonEmpty(f.group, (p) => fieldTermOf(p.member))
		const keys = mapNonEmpty(f.group, (p) => fieldTermOf(p.owner))
		const memberSide = (terms: NonEmptyReadonlyArray<TermDesc>): ResolvedSide =>
			this.side(scopeOver(f.member.name, members), terms, loc)
		const ownerSide = (terms: NonEmptyReadonlyArray<TermDesc>): ResolvedSide =>
			this.side(scopeOver(f.owner.name, []), terms, loc)
		const index = f.shape.index.kind === "field" ? f.shape.index.field.name : undefined
		return {
			witness: familyWitness(f),
			group: memberSide(group),
			owner: ownerSide(keys),
			counted: ownerSide([...keys, fieldTermOf(f.count)]),
			slots:
				index === undefined
					? { kind: "unordered" }
					: {
							kind: "ordered",
							at: memberSide([...group, { kind: "field", field: index }]),
							before: memberSide([...group, { kind: "pred", field: index }]),
							last: ownerSide([...keys, { kind: "pred", field: f.count.name }])
						}
		}
	}

	/**
	 * A tree's sides, which its violation query reads: its family's (`familySides`), and T2 to T6's with the root pin,
	 * each a side of its member or its owner, each check a row predicate of its member.
	 */
	treeSides(
		f: TreeFamilyShape,
		loc: SourceLoc
	): { readonly sides: FamilySides; readonly tree: TreeSides } {
		const sides = this.familySides(f, loc)
		const t = f.shape
		const at = f.shape.index.field
		const root = mapNonEmpty(t.root, fieldTermOf)
		const every = (terms: NonEmptyReadonlyArray<TermDesc>): ResolvedSide =>
			this.side(scopeOver(f.member.name, []), terms, loc)
		const memberSide = (terms: NonEmptyReadonlyArray<TermDesc>): ResolvedSide =>
			this.side(scopeOver(f.member.name, membersSelection(f)), terms, loc)
		const field = (g: LawField): ExprDesc => ({ kind: "field", field: g.name })
		const zero: ExprDesc = { kind: "literal", value: 0n }
		const one: ExprDesc = { kind: "literal", value: 1n }
		const compare = (op: "eq" | "ne" | "gt", l: ExprDesc, r: ExprDesc): ExprDesc => ({
			kind: "compare",
			op,
			left: l,
			right: r
		})
		const successor = (g: LawField): ExprDesc => ({
			kind: "compute",
			fn: "add",
			args: [based(g), one]
		})
		/** T2: each root is the one self-parented row of its tree, at start 0. */
		const rooted = connectiveExpr("or", [
			connectiveExpr("and", [
				compare("eq", field(t.parent), field(t.start)),
				compare("eq", field(t.start), zero)
			]),
			connectiveExpr("and", [
				compare("ne", field(t.parent), field(t.start)),
				compare("ne", field(t.start), zero)
			])
		])
		/** The root pin: each root, outside its family, is at slot 0. */
		const pinned = connectiveExpr("or", [
			compare("gt", field(t.start), zero),
			compare("eq", field(at), zero)
		])
		/** T3: each first child's start is one past its parent's start, which its parent holds. */
		const first = connectiveExpr("or", [
			compare("eq", field(t.start), zero),
			compare("gt", field(at), zero),
			compare("eq", based(t.start), successor(t.parent))
		])
		/** T6: every interval is non-empty, and a leaf's holds exactly itself. */
		const nonEmpty = connectiveExpr("and", [
			compare("gt", field(t.end), field(t.start)),
			connectiveExpr("or", [
				compare("gt", field(f.count), zero),
				compare("eq", based(t.end), successor(t.start))
			])
		])
		const tree: TreeSides = {
			next: [
				memberSide(
					extendNonEmpty(root, [
						fieldTermOf(t.parent),
						{ kind: "pred", field: at.name },
						fieldTermOf(t.start)
					])
				),
				memberSide(
					extendNonEmpty(root, [fieldTermOf(t.parent), fieldTermOf(at), fieldTermOf(t.end)])
				)
			],
			close: [
				every(
					extendNonEmpty(root, [
						fieldTermOf(t.start),
						{ kind: "pred", field: f.count.name },
						fieldTermOf(t.end)
					])
				),
				memberSide(
					extendNonEmpty(root, [fieldTermOf(t.parent), fieldTermOf(at), fieldTermOf(t.end)])
				)
			],
			checks: [rooted, pinned, first, nonEmpty]
		}
		return { sides, tree }
	}

	/** The sides a fold's law reads (FoldSides). */
	foldSides(f: FamilyShape, fold: FoldEntry, loc: SourceLoc): FoldSides {
		const members = membersSelection(f)
		const group = mapNonEmpty(f.group, (p) => fieldTermOf(p.member))
		const keys = mapNonEmpty(f.group, (p) => fieldTermOf(p.owner))
		const memberSide = (
			terms: NonEmptyReadonlyArray<TermDesc>,
			more: ReadonlyArray<ExprDesc>
		): ResolvedSide => this.side(scopeOver(f.member.name, [...members, ...more]), terms, loc)
		const ownerSide = (
			terms: NonEmptyReadonlyArray<TermDesc>,
			more: ReadonlyArray<ExprDesc>
		): ResolvedSide => this.side(scopeOver(f.owner.name, more), terms, loc)
		const x = fold.step.kind === "value" ? fold.step.field : undefined
		const accumulators = fold.accumulators
		if (accumulators.kind === "named") {
			const index = accumulators.index
			const planes = mapNonEmpty(accumulators.planes, (p) => ({
				copy: [
					memberSide([...group, { kind: "pred", field: index.name }, fieldTermOf(p.before)], []),
					memberSide([...group, fieldTermOf(index), fieldTermOf(p.after)], [])
				] as const,
				last: [
					ownerSide([...keys, { kind: "pred", field: f.count.name }, fieldTermOf(p.end)], []),
					memberSide([...group, fieldTermOf(index), fieldTermOf(p.after)], [])
				] as const,
				before: p.before,
				end: p.end,
				identity: p.identity
			}))
			const combined = combine<ExprDesc>(
				monoidSpecs[fold.monoid],
				mapNonEmpty(accumulators.planes, (p) => based(p.before)),
				x === undefined ? { kind: "one" } : { kind: "value", expr: based(x) },
				{
					one: { kind: "literal", value: 1n },
					apply: (fn: CombineFn, left, right) => ({ kind: "compute", fn, args: [left, right] })
				}
			)
			const stepped = connectiveExpr(
				"and",
				accumulators.planes.map((p, i): ExprDesc => ({
					kind: "compare",
					op: "eq",
					left: based(p.after),
					right: defined(combined[i], "a monoid's combine gives one value per plane")
				}))
			)
			const kept = connectiveExpr(
				"and",
				accumulators.planes.map((p): ExprDesc => ({
					kind: "compare",
					op: "eq",
					left: based(p.after),
					right: based(p.before)
				}))
			)
			const selects = connectiveExpr("and", fold.where)
			return {
				kind: "visible",
				planes,
				index,
				combine:
					fold.where.length === 0
						? stepped
						: connectiveExpr("or", [
								connectiveExpr("and", [selects, stepped]),
								connectiveExpr("and", [{ kind: "not", arg: selects }, kept])
							])
			}
		}
		const stepping = memberSide(group, fold.where)
		const { aggregate } = accumulations[headNonEmpty(monoidSpecs[fold.monoid].planes).fn]
		switch (aggregate) {
			case "sum":
			case "max": {
				const p = headNonEmpty(accumulators.planes)
				return {
					kind: "aggregate",
					aggregate,
					members: stepping,
					owner: ownerSide([...keys, fieldTermOf(p.end)], []),
					step: fold.step,
					identity: p.identity
				}
			}
			case "bit_or": {
				const roster =
					x === undefined
						? undefined
						: ((): ReadonlyArray<string> | undefined => {
								const base = baseOf(x.type)
								return base.carrier === "bits" ? base.roster.handles : undefined
							})()
				if (x === undefined || roster === undefined || !isNonEmpty(roster)) {
					defect(`foldRule admits ${fold.monoid} over a set's carrier`)
				}
				return {
					kind: "handles",
					handles: mapNonEmpty(roster, (h) => ({
						members: memberSide(group, [...fold.where, holds(x, h)]),
						ends: mapNonEmpty(accumulators.planes, (p) => ownerSide(keys, [holds(p.end, h)]))
					}))
				}
			}
			case "string_agg":
				defect("foldRule admits a concat fold only with its (before, after) pair named")
		}
	}
}

export class Normalizer {
	readonly env: NormalizeEnv
	readonly #primaryKeys: Array<PrimaryKeyKept> = []
	readonly #laws: Array<KeptLaw> = []
	/** Each kept law by its identity's canonical text, so an equivalent draft merges into it. */
	readonly #byIdentity = new Map<string, KeptLaw>()
	/** Every family and tree by its key (ir/law.ts familyKey), in statement order: the axes a containment may ride. */
	readonly #families = new Map<FamilyKey, FamilyEntry>()
	/** Which statement names each drawn and accumulated field. */
	readonly #namings = new Namings()
	/** The families `resolve` has lowered the folds of, by key: none before it runs. */
	#resolved: ReadonlyMap<FamilyKey, Family> = new Map()

	/** The sides this normalization resolves its laws' sides by. */
	readonly #sides: LawSides

	constructor(env: NormalizeEnv) {
		this.env = env
		this.#sides = new LawSides(env)
	}

	/** Each ordinary relation's primary-key law, in the order the relations were kept. */
	get primaryKeys(): ReadonlyArray<PrimaryKeyKept> {
		return this.#primaryKeys
	}

	/** Every law kept but the primary keys', in the order its first draft was pushed. */
	get laws(): ReadonlyArray<KeptLaw> {
		return this.#laws
	}

	/**
	 * Keeps a draft, tracked at `tracked`: a new law, or the statements of an equivalent draft (one law identity, such
	 * as one statement repeated at two levels states) merged into the law kept first. `onNew` sees a new law once.
	 */
	#push(draft: StatedDraft, tracked: SourceLoc): KeptLaw {
		return this.#pushing(draft, tracked, () => undefined)
	}

	/** Keeps a draft as `#push` does, `onNew` seeing a new law once, after it joins the laws. */
	#pushing(draft: StatedDraft, tracked: SourceLoc, onNew: (kept: KeptLaw) => void): KeptLaw {
		return this.#keep(lawDraft(draft), tracked, (kept) => {
			this.#laws.push(kept)
			onNew(kept)
		})
	}

	/** Keeps a draft as `#push` does, a new law among the theory's laws. */
	#kept(draft: LawDraft, tracked: SourceLoc): KeptLaw {
		return this.#keep(draft, tracked, (kept) => this.#laws.push(kept))
	}

	/** Keeps a draft as `#push` does, a new law handed to `keepNew`. */
	#keep(draft: LawDraft, tracked: SourceLoc, keepNew: (kept: KeptLaw) => void): KeptLaw {
		const named = this.env.named({
			...draft.identity,
			statements: draft.sources.map((s) => s.index)
		})
		const prior = this.#byIdentity.get(named.canonical)
		if (prior !== undefined) {
			prior.merge(draft.sources)
			return prior
		}
		const kept = new KeptLaw(named, draft, tracked)
		this.#byIdentity.set(named.canonical, kept)
		keepNew(kept)
		return kept
	}

	/** The law of the primary key of the ordinary relation `r`, the `index`-th stored relation, kept with `r`. */
	primaryKey(r: RelationInfo, index: number): void {
		this.#keep(
			lawDraft(keyDraft(r, r.primary, { statement: index, kind: "relation" }, [])),
			r.loc,
			(kept) => this.#primaryKeys.push({ relation: r, kept })
		)
	}

	/**
	 * Whether a containment with a side over `relation` is a rule over a query, never a foreign key: a live derived
	 * relation's, whose rows no table holds, and a stored derived relation's, whose rows only the judge's phase A writes
	 * at COMMIT, after every statement a foreign key would be checked at (d11-design §3.2), so the rule reads its table
	 * in phase B.
	 */
	#readByRule(relation: string): boolean {
		return (
			this.env.definition(relation) !== undefined ||
			this.env.relations.get(relation)?.kind === "stored"
		)
	}

	/**
	 * The key a key statement states over `r`, as the checked schema minted it: a candidate key, which ownership owns over
	 * an authored or closed relation alone, a key over a derived relation being projected.
	 */
	#statedKey(r: TheoryRelation, key: OwnedKey, loc: SourceLoc): OrdinaryKey {
		const named =
			r.kind === "relation"
				? relationKeys(r).find((k) => identifierOf(k.named) === key.constraint)
				: undefined
		return named ?? refuseAnalysis(loc, { kind: "keyOwnership", relation: r.name })
	}

	/** The domain `owned`, the `index`-th in name order, with every column and range endpoint that stores its values. */
	domain(
		owned: OwnedDeclaredDomain,
		index: number,
		uses: ReadonlyArray<DeclaredDomainUse>,
		loc: SourceLoc
	): void {
		const name = owned.name
		this.#push(
			{
				identity: {
					shape: "domain",
					source: { statement: index, kind: "domain" },
					reads: new Set(uses.map((u) => u.relation)),
					detail: { kind: "domain", domain: name, owned, uses }
				},
				sources: []
			},
			loc
		)
	}

	/**
	 * Every family and tree statement's shape, before any law is normalized, so a containment knows the axes it may
	 * ride wherever it stands among the statements: one count counts one family, a relation is a member of at most one
	 * sequence (an ordered family or a tree) and of any number of counted families, each with its own axes and law
	 * columns, and each family names its drawn fields.
	 */
	families(statements: ReadonlyArray<StatedStatement>): void {
		/** Each member relation's sequence, an ordered family or a tree: the caller nests a sequence's members, so one
		 * relation's rows are nested under at most one. */
		const sequences = new Map<string, FamilyShape>()
		for (const { statement: s } of statements) {
			if (s.kind !== "family" && s.kind !== "tree") {
				continue
			}
			const shape =
				s.kind === "family" ? familyShape(s, this.env.relations) : treeShape(s, this.env.relations)
			const key = familyKey(shape.id)
			const known = this.#families.get(key)
			if (known !== undefined) {
				refuseAnalysis(s.loc, {
					kind: "countTwice",
					slots: slotsText(shape.id),
					families: [familyText(known.shape), familyText(shape)]
				})
			}
			if (shape.shape.index.kind === "field") {
				const sequence = sequences.get(shape.member.name)
				if (sequence !== undefined) {
					refuseAnalysis(s.loc, {
						kind: "orderedTwice",
						member: shape.member.name,
						families: [familyText(sequence), familyText(shape)]
					})
				}
				sequences.set(shape.member.name, shape)
			}
			this.#families.set(key, new FamilyEntry(shape, s.loc))
			for (const d of drawnNamed(shape)) {
				this.#namings.name(d.relation, d.field, familyText(shape))
			}
		}
	}

	/** One statement's laws. */
	statement(s: OwnedStatement, index: number): void {
		const loc = s.loc
		const sources = [{ index, loc }]
		switch (s.kind) {
			case "key":
				this.#key(s, index, sources)
				return
			case "check": {
				const definition = this.env.definition(s.relation)
				if (definition !== undefined) {
					this.#queryRule(
						{
							kind: "check",
							name: s.name,
							predicate: s.predicate,
							side: this.#declared(
								{
									scope: { relation: s.relation, selection: everyFact },
									terms: mapNonEmpty(headingOf(s.relation, definition, loc), (f): TermDesc => ({
										kind: "field",
										field: f
									})),
									prefix: "side."
								},
								loc
							)
						},
						() => byTriggers,
						"check",
						{ statement: index, kind: "check" },
						sources,
						loc
					)
					return
				}
				const r = this.#sides.relation(s.relation, loc)
				const stated: StatedCheck = {
					kind: "check",
					relation: s.relation,
					rel: r,
					name: s.name,
					predicate: s.predicate,
					named: s.check.named
				}
				this.#push(
					{
						identity: {
							shape: "check",
							source: { statement: index, kind: "check" },
							reads: new Set([s.relation]),
							detail: stated
						},
						sources
					},
					loc
				)
				return
			}
			case "contained":
				if (this.#readByRule(s.left.relation) || this.#readByRule(s.right.relation)) {
					this.#queryContainment(s.left, s.right, s.pairs, index, sources, loc)
					return
				}
				this.containment(
					s.left,
					s.right,
					leftToRight(s.pairs),
					{ statement: index, kind: "contained" },
					loc
				)
				return
			case "family":
				this.#family(s, index)
				return
			case "tree":
				this.#tree(s, index)
				return
			case "fold":
				this.#fold(s, index)
				return
			case "series": {
				const c = expandSeries(s)
				this.containment(
					scopeOf(c.left),
					scopeOf(c.right),
					[seriesPair(s)],
					{ statement: index, kind: "series" },
					loc
				)
				return
			}
			case "transition":
				this.#transition(s.law, index, sources, loc)
				return
			case "mutable":
			case "race":
			case "unit":
				return
		}
	}

	/**
	 * A law over a transition (schema/own.ts OwnedTransitionLaw): none for empty(name, exited(R)), which no write that
	 * could remove a row of R compiles (write/frontend/compile.ts), so it emits nothing; any other a rule the judge holds
	 * at COMMIT (query.ts TransitionRule), its violation the law's over each transition it reads as the primary key
	 * partition of its relation's netted deltas (query.ts transitionRows), empty(name, T) a check no row keeps, and a
	 * relation target read as the call leaves it, live where it is a derived relation's. Its identity is its statement's.
	 */
	#transition(
		law: OwnedTransitionLaw,
		index: number,
		sources: ReadonlyArray<StatementSource>,
		loc: SourceLoc
	): void {
		if (keptBy(law).length > 0) {
			return
		}
		const relationOf = (t: TransitionDesc): TransitionRelation => {
			const r = this.#sides.relation(t.relation, loc)
			if (r.kind !== "relation") {
				defect(`${t.relation}, a transition's relation, which ownership admits ordinary`)
			}
			const key = mapNonEmpty(r.primary.fields, (f) => f.name)
			return {
				name: r.name,
				key,
				others: r.heading.flatMap((f) => (key.includes(f.name) ? [] : [f.name]))
			}
		}
		/** A side over the transition `t` reading `terms` under `selection`, its rows the transition's (transitionRows). */
		const transitionSide = (
			t: TransitionDesc,
			terms: (heading: NonEmptyReadonlyArray<string>) => NonEmptyReadonlyArray<TermDesc>,
			selection: SelectionDesc
		): TransitionLawSide => {
			const r = relationOf(t)
			const heading = transitionHeadingOf(t.kind, r)
			return {
				terms: terms(heading),
				selection,
				heading,
				source: { kind: "query", query: transitionRows(t.kind, r, loc), bind: {} },
				origin: { kind: "transition" }
			}
		}
		/** Every row of the transition `t`, each field of its heading a term: a check's and an empty's side. */
		const wholeSide = (t: TransitionDesc): TransitionLawSide =>
			transitionSide(
				t,
				(heading) => mapNonEmpty(heading, (field): TermDesc => ({ kind: "field", field })),
				everyFact
			)
		const stated = ((): RuleLaw<TransitionLawSide> => {
			switch (law.kind) {
				case "empty":
					return {
						kind: "check",
						name: law.name,
						predicate: connectiveExpr("or", []),
						side: wholeSide(law.source)
					}
				case "check":
					return {
						kind: "check",
						name: law.name,
						predicate: law.predicate,
						side: wholeSide(law.source)
					}
				case "key":
					return {
						kind: "key",
						side: transitionSide(law.side.source, () => law.side.terms, law.side.selection)
					}
				case "contained": {
					const from = transitionSide(
						law.left.source,
						() => mapNonEmpty(law.pairs, (p) => p.left),
						law.left.selection
					)
					const terms = mapNonEmpty(law.pairs, (p) => p.right)
					const target = law.right
					switch (target.kind) {
						case "transition":
							return {
								kind: "contained",
								from,
								to: transitionSide(target.scope.source, () => terms, target.scope.selection)
							}
						case "relation": {
							const declared = this.#lawSide({ scope: target.scope, terms, prefix: "side." }, loc)
							return {
								kind: "contained",
								from,
								to: {
									...declared,
									source: this.env.live.relation(declared.relation),
									origin: { kind: "relation", relation: declared.relation }
								}
							}
						}
					}
				}
			}
		})()
		const relations = ownedTransitionRelations(law)
		const rule: TransitionRule = {
			kind: "transition",
			law,
			relations,
			reads: [
				headNonEmpty(relations),
				...[...relations.slice(1), ...ownedTargetRelations(law)].filter(
					(name) => name !== headNonEmpty(relations)
				)
			],
			sides: flatMapNonEmpty(relations, (name): NonEmptyReadonlyArray<RegionSide> => {
				const r = relationOf({ kind: "entered", relation: name })
				const columns: NonEmptyReadonlyArray<string> = [...r.key, ...r.others]
				return [
					{ relation: name, side: "added", columns },
					{ relation: name, side: "removed", columns }
				]
			}),
			judged: violationOver(stated, (side) => side, loc)
		}
		this.#kept(
			{
				identity: {
					shape: transitionShapes[law.kind],
					source: { statement: index, kind: transitionShapes[law.kind] },
					reads: new Set(rule.reads),
					detail: { kind: "rule", rule }
				},
				sources,
				write: {
					kind: "query",
					violation: rule.judged,
					detail: { kind: "rule", rule, lowering: byTriggers }
				}
			},
			loc
		)
	}

	/**
	 * A side of a rule over a query as its statement declares it (analysis/theory/query.ts LawSide): its relation, its
	 * terms, each a field of a stored relation's or of a derived relation's heading, its selection, and its relation's
	 * heading, a derived relation's its definition's.
	 */
	#declared(side: SideInput, loc: SourceLoc): WrittenSide {
		return { input: side, declared: this.#lawSide(side, loc) }
	}

	/** A side's declaration (query.ts LawSide), read off the statement's scope and terms (`#declared`). */
	#lawSide(side: SideInput, loc: SourceLoc): LawSide {
		const scope = side.scope
		const definition = this.env.definition(scope.relation)
		const heading = ((): NonEmptyReadonlyArray<string> => {
			if (definition !== undefined) {
				return headingOf(scope.relation, definition, loc)
			}
			const r = this.#sides.relation(scope.relation, loc)
			for (const t of side.terms) {
				this.#sides.term(r, t, loc)
			}
			return mapNonEmpty(r.heading, (f) => f.name)
		})()
		return {
			relation: scope.relation,
			terms: side.terms,
			selection: scope.selection,
			heading
		}
	}

	/**
	 * A side of a probed rule (analysis/theory/query.ts RuleSide): its declaration, and its arms, a derived relation's
	 * live arms (query.ts liveArms), or the one arm of a stored or closed relation, its prefix keeping its variables apart
	 * from the rule's other side's; or the refusal of a definition the probes cannot read.
	 */
	#ruleSide(
		declared: LawSide,
		side: SideInput,
		loc: SourceLoc
	): Result.Result<RuleSide, CompileError> {
		const definition = this.env.definition(declared.relation)
		if (definition === undefined) {
			return Result.ok({
				...declared,
				arms: [
					storedSideArm(declared.relation, declared.terms, declared.selection, side.prefix, loc)
				]
			})
		}
		return Result.map(
			catchRefusal(() => {
				const arms = liveArms(declared.relation, definition, {
					definition: this.env.definition,
					columnType: this.env.columnType,
					live: this.env.live,
					loc
				})
				refuseAggregatesAcrossUnits(
					declared.relation,
					declared.terms,
					arms,
					(relation) => this.env.regionFacts.members.get(relation)?.fields ?? [],
					loc
				)
				return arms
			}),
			(arms) => ({
				...declared,
				arms: derivedSideArms(arms, declared.terms, declared.selection, loc)
			})
		)
	}

	/**
	 * Whether `whole`'s units accrue: its unit a declared one no transaction seals, every relation it reads closed, so
	 * each write of a unit adds rows to those earlier transactions left and none removes any, and a unit's rows grow with
	 * every write of it, without bound (a key's history, every change of it). Its violation read whole at a unit a
	 * transaction wrote reads every row of it; its probes read what the rows the transaction wrote reach by keys.
	 */
	#accrues(whole: WholeRule): boolean {
		return (
			whole.declared.kind === "unit" &&
			!this.env.sealed(whole.declared.unit) &&
			whole.reads.every((read) => {
				const r = this.env.relations.get(read.relation)
				return r?.kind !== "relation" || !r.mutable
			})
		)
	}

	/** A containment one of whose sides reads a derived relation: a rule over a query (`#queryRule`). */
	#queryContainment(
		left: SideScope,
		right: SideScope,
		pairs: NonEmptyReadonlyArray<SidePair>,
		index: number,
		sources: ReadonlyArray<StatementSource>,
		loc: SourceLoc
	): void {
		this.#queryRule(
			{
				kind: "contained",
				from: this.#declared(
					{ scope: left, terms: mapNonEmpty(pairs, (p) => p.left), prefix: "from." },
					loc
				),
				to: this.#declared(
					{ scope: right, terms: mapNonEmpty(pairs, (p) => p.right), prefix: "to." },
					loc
				)
			},
			(law) => {
				if (law.kind !== "contained") {
					return byTriggers
				}
				const to = this.#ruleSide(law.to.declared, law.to.input, loc)
				return to.ok ? this.#lowering(left, pairs, to.value, loc) : byTriggers
			},
			"contained",
			{ statement: index, kind: "contained" },
			sources,
			loc
		)
	}

	/**
	 * How a containment of `left`'s side over `pairs` into `to`, a side of a derived relation, is discharged
	 * (`RuleLowering`). It lowers to one deferred foreign key per match of the definition (`LoweredPart`) when its source
	 * is an ordinary stored relation at a level no relation the definition matches is above, no pair reads a range field,
	 * and its target's definition, read live (query.ts liveArms), is:
	 *
	 * 1. one arm, negating nothing, every match of an ordinary stored relation;
	 * 2. every term of the side a variable a match binds, no two terms one variable;
	 * 3. every condition `variable = literal`, besides a field a match binds to a literal, each literal one a selection
	 *    states (`selectable`) and the type of the field it fixes holds (`LawSides.selector`), fixing a field no term
	 *    reads;
	 * 4. every variable no term reads bound once, by one match, so the matches meet at the side's terms alone;
	 * 5. every match binding a variable a term reads;
	 * 6. no match binding one term's variable at two fields;
	 * 7. each match's fields at the terms and at the constants holding a declared scalar key of its relation, and, where
	 *    they are no declared key's exactly, a UNIQUE over them whose B-tree entry is proved (`entryHolds`).
	 *
	 * The definition's facts are then the tuples each match holds at its terms, the existential fields of one match
	 * apart from every other's, so a source tuple is a fact exactly when each match holds it: the conjunction of one
	 * containment per match into its relation selected by its constants, each keyed by condition 7, so its witness is
	 * unique and the foreign key's check on a deleted or updated target row is the rule's. Any other target keeps its
	 * triggers.
	 */
	#lowering(
		left: SideScope,
		pairs: NonEmptyReadonlyArray<SidePair>,
		to: RuleSide,
		loc: SourceLoc
	): RuleLowering {
		const source = this.env.relations.get(left.relation)
		const [arm, ...more] = to.arms
		if (
			source?.kind !== "relation" ||
			this.env.definition(left.relation) !== undefined ||
			more.length > 0 ||
			arm.negated.length > 0
		) {
			return byTriggers
		}
		const headVars = arm.terms.flatMap((t) => (t.kind === "var" ? [t.var] : []))
		if (headVars.length !== arm.terms.length || new Set(headVars).size !== headVars.length) {
			return byTriggers
		}
		const constants = new Map<string, LiteralOperand>()
		for (const w of arm.where) {
			const fixed = variableFixing(w)
			if (fixed === undefined || constants.has(fixed.var) || headVars.includes(fixed.var)) {
				return byTriggers
			}
			constants.set(fixed.var, fixed.literal)
		}
		const existentials = new Map<string, number>()
		for (const m of arm.matches) {
			for (const e of Object.values(m.bindings)) {
				if (e.kind === "var" && !headVars.includes(e.var) && !constants.has(e.var)) {
					existentials.set(e.var, (existentials.get(e.var) ?? 0) + 1)
				} else if (e.kind !== "var" && selectable(e) === undefined) {
					return byTriggers
				}
			}
		}
		if ([...existentials.values()].some((n) => n > 1)) {
			return byTriggers
		}
		const held = new Set<string>()
		const parts: Array<LoweredPart> = []
		for (const m of arm.matches) {
			if (m.kind !== "stored") {
				return byTriggers
			}
			const target = this.env.relations.get(m.relation)
			if (
				target?.kind !== "relation" ||
				!levelWithin(this.env.levels, target.level, source.level)
			) {
				return byTriggers
			}
			const fields = Object.entries(m.bindings)
			const at = headVars.flatMap((v, pair) =>
				fields.flatMap(([field, e]) =>
					e.kind === "var" && e.var === v ? [{ field, pair, v }] : []
				)
			)
			const fixed = fields.flatMap(([field, e]) => {
				const literal = e.kind === "var" ? constants.get(e.var) : selectable(e)
				return literal === undefined ? [] : [{ field, literal }]
			})
			if (fixed.some((f) => this.#sides.selector(target, f.field, f.literal, loc) === undefined)) {
				return byTriggers
			}
			const [first, ...rest] = at
			if (
				first === undefined ||
				new Set(at.map((a) => a.pair)).size !== at.length ||
				!keyedWithin(
					target,
					at.map((a) => a.field),
					fixed.map((f) => f.field)
				)
			) {
				return byTriggers
			}
			for (const a of at) {
				held.add(a.v)
			}
			const part: LoweredPart = {
				from: this.#sides.side(
					left,
					mapNonEmpty([first, ...rest], (a) => pairAt(pairs, a.pair).left),
					loc
				),
				to: this.#sides.side(
					scopeOver(
						m.relation,
						fixed.map((f) => fieldIs(f.field, f.literal))
					),
					mapNonEmpty([first, ...rest], (a): TermDesc => ({ kind: "field", field: a.field })),
					loc
				)
			}
			if (
				[...part.from.terms, ...part.to.terms].some((t) => isRangeField(t.column)) ||
				ridesOf(this.#families.values(), part.from, part.to, partPairs(part)) !== undefined
			) {
				return byTriggers
			}
			parts.push(part)
		}
		const [one, ...others] = parts
		return one !== undefined && headVars.every((v) => held.has(v))
			? { kind: "foreignKeys", parts: [one, ...others] }
			: byTriggers
	}

	/**
	 * A rule over a query, kept with its violation query (query.ts violationQuery) as a description the checker reads,
	 * which the migration that adds it runs, and discharged by the one strategy decided here, once, in order: a
	 * containment whose target lowers to foreign keys (`#lowering`) by them; a unit-local rule (unit.ts wholeRule) whose
	 * units do not accrue (`#accrues`) whole, its violation judged over the units a transaction wrote; a unit-local rule
	 * whose units accrue by its probes where they read it, each reading what a row the transaction wrote reaches by keys,
	 * so its judge costs what the write wrote whatever the rows earlier writes left at its unit, and whole where they
	 * cannot (a recursion, read per unit); any other by its probes, its sides read as arms, a definition the probes cannot
	 * read refused (query.ts liveArms). Read whole at a unit that accrues, the judge of one write read every row its unit
	 * ever gained: qti-pie's Change step checks re-read a Timeback key's whole history at each PUT, so a key LearnWith
	 * re-PUTs at every run cost more at every run (lane WRITE-COST, 2026-12-12). Its identity is the rule as its statement
	 * states it, whichever strategy discharges it.
	 */
	#queryRule(
		law: RuleLaw<WrittenSide>,
		lowered: (law: RuleLaw<WrittenSide>) => RuleLowering,
		shape: LawShape,
		source: LawSource,
		sources: ReadonlyArray<StatementSource>,
		loc: SourceLoc
	): void {
		const stated = lawSides(law)
		const violation = violationQuery(stated, this.env.live, loc)
		const lowering = lowered(law)
		const whole =
			lowering.kind === "foreignKeys"
				? undefined
				: wholeRule(stated, violation, this.env.relations, this.env.regionFacts, loc)
		const probed = () => lawSidesOf(law, (side) => this.#ruleSide(side.declared, side.input, loc))
		const discharged: QueryRule = ((): QueryRule => {
			if (whole === undefined) {
				return unwrap(probed())
			}
			if (!this.#accrues(whole)) {
				return whole
			}
			const read = probed()
			return read.ok ? read.value : whole
		})()
		this.#kept(
			{
				identity: {
					shape,
					source,
					reads: ruleReads(discharged),
					detail: { kind: "rule", rule: discharged }
				},
				sources,
				write: {
					kind: "query",
					violation,
					detail: { kind: "rule", rule: discharged, lowering }
				}
			},
			loc
		)
	}

	/**
	 * A key statement: a candidate key as the checked schema minted it, a key over a projected side, a rule over a
	 * query where that side reads a live derived relation, or none for a key over a derived relation, live or stored,
	 * whose fields hold a key its definition proves, its whole heading's or an aggregate's groups', which holds of every
	 * database (analysis/derived/analyze.ts provesKey).
	 */
	#key(s: KeyStatement, index: number, sources: ReadonlyArray<StatementSource>): void {
		const loc = s.loc
		switch (s.key.kind) {
			case "candidate": {
				const r = this.#sides.relation(s.side.relation, loc)
				this.#push(
					keyDraft(
						r,
						this.#statedKey(r, s.key.key, loc),
						{ statement: index, kind: "key" },
						sources
					),
					loc
				)
				return
			}
			case "projected": {
				const read = this.env.derivedRead(s.side.relation)
				const fields = fieldTermsOf(s.side.terms)
				if (
					read !== undefined &&
					fields !== undefined &&
					provesKey(
						read,
						fields.map((t) => t.field)
					)
				) {
					return
				}
				if (this.env.definition(s.side.relation) !== undefined) {
					this.#queryRule(
						{
							kind: "key",
							side: this.#declared({ scope: s.side, terms: s.side.terms, prefix: "side." }, loc)
						},
						() => byTriggers,
						"key",
						{ statement: index, kind: "key" },
						sources,
						loc
					)
					return
				}
				const side = this.#sides.side(s.side, s.side.terms, loc)
				this.#push(
					{
						identity: {
							shape: "key",
							source: { statement: index, kind: "key" },
							reads: new Set([side.relation]),
							detail: projectedKeyDetail(side, loc)
						},
						sources
					},
					loc
				)
				return
			}
		}
	}

	/** The family `id` counts, refused when no family or tree statement states one. */
	#entry(id: FamilyName, loc: SourceLoc): FamilyEntry {
		return (
			this.#families.get(familyKey(id)) ??
			refuseAnalysis(loc, { kind: "foldFamily", slots: slotsText(id) })
		)
	}

	/** The family `id` resolved: its axes and folds complete, which only `resolve` makes. */
	#resolvedFamily(id: FamilyName): Family {
		const family = this.#resolved.get(familyKey(id))
		if (family === undefined) {
			defect("a family law's violation is written after the theory resolves its families")
		}
		return family
	}

	/** The family law `f`'s statement states, at `source`, reading its member and its owner. */
	#familyIdentity(f: FamilyShape, source: LawSource): Omit<LawIdentity, "statements" | "detail"> {
		return {
			shape: source.kind === "tree" ? "tree" : "family",
			source,
			reads: new Set([f.member.name, f.owner.name])
		}
	}

	/** An ordered or counted family's law: its lemmas, read over its fields. */
	#family(s: FamilyStatement, index: number): void {
		const loc = s.loc
		const f = this.#entry(s.slots, loc).shape
		this.#kept(
			{
				identity: {
					...this.#familyIdentity(f, { statement: index, kind: "family" }),
					detail: { kind: "family", family: f }
				},
				sources: [{ index, loc }],
				write: {
					kind: "built",
					detail: () => ({ kind: "family", family: this.#resolvedFamily(f.id) })
				}
			},
			loc
		)
	}

	/**
	 * A tree's law: its family's lemmas over its members, every row but its roots, and T2 to T6 with the root pin. Its
	 * owner axis's key is its group, (r…, parent) into its primary key (r…, start), so a member's root fields are its
	 * parent's and its parent is its parent's start by the family's own lemma, with no pair of their own; its copies
	 * are its other axes' pairs: start → end on the predecessor (T4), end → end on the last (T5).
	 */
	#tree(s: TreeStatement, index: number): void {
		const loc = s.loc
		const entry = this.#entry(s.slots, loc)
		const f = entry.shape
		if (!isTree(f)) {
			defect("a tree statement's family is a tree")
		}
		const t = f.shape
		this.#keep(
			{
				identity: {
					...this.#familyIdentity(f, { statement: index, kind: "tree" }),
					detail: { kind: "tree", family: f }
				},
				sources: [{ index, loc }],
				write: {
					kind: "built",
					detail: () => {
						const resolved = this.#resolvedFamily(f.id)
						if (resolved.shape.kind !== "tree") {
							defect("a tree's resolved family keeps its tree members")
						}
						return { kind: "tree", family: { ...resolved, shape: resolved.shape } }
					}
				}
			},
			loc,
			(kept) => {
				this.#laws.push(kept)
				const law = identifierOf(kept.named)
				entry.carry(
					"predecessor",
					{ kind: "field", field: t.start },
					{ kind: "field", field: t.end },
					formerRank(0),
					law
				)
				entry.carry(
					"last",
					{ kind: "field", field: t.end },
					{ kind: "field", field: t.end },
					formerRank(0),
					law
				)
			}
		)
	}

	/**
	 * A fold over a family: resolved by families.ts foldEntry, which refuses what check/fold.ts foldRule
	 * refuses, and its proving CHECK typed by combineRule. Its copies are its family's axes' pairs, before ← after on the
	 * predecessor axis and end ← after on the last, and it names its accumulators and ends.
	 */
	#fold(s: FoldStatement, index: number): void {
		const loc = s.loc
		const entry = this.#entry(s.family, loc)
		const f = entry.shape
		const number = entry.folds.length
		const step = this.#sides.side(s.step, s.step.terms, loc)
		const end = this.#sides.side(s.end, s.end.terms, loc)
		const detail: Extract<LawDetail, { readonly kind: "fold" }> = {
			kind: "fold",
			family: f.id,
			fold: number,
			monoid: s.monoid,
			step,
			end
		}
		const identity = {
			shape: "fold" as const,
			source: { statement: index, kind: "fold" as const },
			reads: new Set([step.relation, end.relation]),
			detail
		}
		/** The fold's law, which names its hidden accumulators: its identity is no position among the family's folds, so
		 * removing another fold renames none of them. */
		const law = this.env.named({ ...identity, statements: [index] })
		const fold = foldEntry(s, f, law)
		const monoid = monoidSpecs[s.monoid]
		const plane =
			fold.step.kind === "value"
				? fold.step.field.type
				: headNonEmpty(foldPlanes(fold.accumulators)).end.type
		const unproved = combineRule(monoid, plane, this.env.lowerEnv.patterns)
		if (unproved !== undefined) {
			refuse("MalformedDescription", loc, unproved)
		}
		this.#pushing(
			{
				identity,
				sources: [{ index, loc }]
			},
			loc,
			(kept) => {
				entry.fold(fold, identifierOf(kept.named))
				for (const named of fold.named) {
					this.#namings.name(
						named.relation,
						named.field,
						`the ${s.monoid} fold over ${slotsText(f.id)}`
					)
				}
			}
		)
	}

	/**
	 * The containment `statement` states from `from` into `to`, each source term paired with the target term it meets,
	 * declared by `source`, tracked at `tracked`. A containment of a family axis's shape rides it (families.ts ridesOf):
	 * its pairs beyond the axis's key join the axis's, each accumulated source column among them filled by it and pinned
	 * at the axis's base, which its law then states too. One of a range pair is coverage, a PERIOD foreign key of its own.
	 */
	containment(
		from: SideScope,
		to: SideScope,
		pairs: NonEmptyReadonlyArray<ContainmentPair>,
		source: LawSource,
		tracked: SourceLoc
	): KeptLaw {
		const loc = tracked
		const fromRel = this.#sides.relation(from.relation, loc)
		const toRel = this.#sides.relation(to.relation, loc)
		const resolved = mapNonEmpty(pairs, (p): ResolvedPair => ({
			from: this.#sides.term(fromRel, p.from, loc),
			to: this.#sides.term(toRel, p.to, loc)
		}))
		const fromSide = this.#sides.sideOver(
			from,
			fromRel,
			mapNonEmpty(resolved, (p) => p.from),
			loc
		)
		const toSide = this.#sides.sideOver(
			to,
			toRel,
			mapNonEmpty(resolved, (p) => p.to),
			loc
		)
		/**
		 * The pairing is decided here, once: sides with no range field pair term by term, and sides with one are a
		 * coverage law.
		 */
		const [first, ...more] = resolved.filter((p) => isRangeField(p.from.column))
		if (more.length > 0) {
			return refuseWith({
				_tag: "UnsupportedLawFamily",
				at: loc,
				capability: { kind: "coverageRanges", ranges: more.length + 1 }
			})
		}
		/** A source range paired with a target field of another identity is no coverage: the field classes refuse it. */
		const range =
			first?.from.kind === "field" &&
			first.to.kind === "field" &&
			isRangeTerm(first.from) &&
			isRangeTerm(first.to)
				? { pair: first, from: first.from, to: first.to }
				: undefined
		const ride: Ride | undefined =
			range === undefined ? ridesOf(this.#families.values(), fromSide, toSide, resolved) : undefined
		const entry = ride === undefined ? undefined : this.#entry(ride.family, loc)
		return this.#pushing(
			{
				identity: {
					shape: containmentShape(
						range === undefined ? { kind: "scalar" } : { kind: "range", ...range }
					),
					source,
					reads: new Set([fromSide.relation, toSide.relation]),
					detail: {
						kind: "containment",
						from: fromSide,
						to: toSide,
						pairs: resolved,
						pairing: range === undefined ? { kind: "scalar" } : { kind: "range", ...range },
						lowers:
							ride === undefined
								? { kind: "own" }
								: { kind: "rides", family: ride.family, axis: ride.axis }
					}
				},
				sources: [{ index: source.statement, loc }]
			},
			tracked,
			(kept) => {
				const display = `the containment ${kept.named.display}`
				if (ride === undefined || entry === undefined) {
					for (const p of resolved) {
						if (p.from.kind === "field" && p.from.column.writing.kind === "accumulated") {
							this.#namings.unridden(fromRel.name, p.from.column.name, display)
						}
					}
					return
				}
				const law = identifierOf(kept.named)
				for (const p of ride.carried) {
					entry.carry(
						ride.axis,
						{ kind: "field", field: p.from.column },
						{ kind: "field", field: p.to.column },
						carriedRank(p.from.column, p.to.column),
						law
					)
					if (p.from.column.writing.kind === "accumulated" && fromRel.kind === "relation") {
						this.#namings.name(fromRel, p.from.column, display)
					}
				}
			}
		)
	}

	/**
	 * Refuses a drawn or accumulated field of a relation no statement names, or two do: called once every statement of
	 * the schema is normalized, over every relation.
	 */
	finish(): void {
		this.#namings.refuseMisnamed([...this.env.relations.values()])
	}

	/**
	 * Every family resolved, in statement order: its axes' pairs complete, and each fold's step selection lowered into
	 * the theory's DAG over a scan of the member's row, as a row check's predicate is, each nonempty selection with its
	 * scan. Called once, after `finish` and before any law's detail or violation is written, which read the resolved
	 * families.
	 */
	resolve(b: ViolationBuilder): ResolvedFamilies {
		const selections: Array<FoldSelection> = []
		const entries = [...this.#families.values()]
		const families = entries.map((entry): Family => {
			const shape = entry.shape
			const folds = entry.folds.map((f): FamilyFold => {
				const region = b.scan(shape.member, shape.member.fields, [])
				const where = f.where.map((c) =>
					lowerTotal(b, this.env, c, f.loc, rowLeaf(shape.member, region))
				)
				if (isNonEmpty(where)) {
					selections.push({ region, where })
				}
				return Object.freeze({
					law: f.law,
					monoid: f.monoid,
					where: Object.freeze(where),
					step: f.step,
					planes: Object.freeze(mapNonEmpty(foldPlanes(f.accumulators), (p) => Object.freeze(p)))
				})
			})
			const axes = entry.axes()
			return Object.freeze({
				...shape,
				axes,
				folds: Object.freeze(folds)
			})
		})
		this.#resolved = new Map(families.map((f) => [familyKey(f.id), f] as const))
		return { families: Object.freeze(families), selections }
	}

	/**
	 * The fields each family statement pairs, beside its containments' pairs: each member group field with its owner key
	 * field, a fold's step value with its accumulators and ends, and a tree's start with its end (T4, T5), so the field
	 * classes hold every pairing a family's laws compare.
	 */
	familyPairings(): ReadonlyArray<{
		readonly a: string
		readonly f: LawField
		readonly b: string
		readonly g: LawField
		readonly loc: SourceLoc
		readonly refusal: Refused
	}> {
		return [...this.#families.values()].flatMap((entry) => {
			const shape = entry.shape
			const loc = entry.loc
			const side = familySides[shape.shape.kind]
			const group = shape.group.map((p) => ({
				a: shape.member.name,
				f: p.member,
				b: shape.owner.name,
				g: p.owner,
				loc,
				refusal: side
			}))
			const tree =
				shape.shape.kind === "tree"
					? [
							{
								a: shape.member.name,
								f: shape.shape.start,
								b: shape.member.name,
								g: shape.shape.end,
								loc,
								refusal: familySides.tree
							}
						]
					: []
			const folds = entry.folds.flatMap((fold) => {
				const x = fold.step.kind === "value" ? fold.step.field : undefined
				return fold.named.flatMap((n) =>
					x === undefined
						? []
						: [
								{
									a: shape.member.name,
									f: x,
									b: n.relation.name,
									g: n.field,
									loc: fold.loc,
									refusal: foldPlane
								}
							]
				)
			})
			return [...group, ...tree, ...folds]
		})
	}
}

/**
 * A law's violation query written in `b` from what its theory law carries: its detail and its location, its sides
 * resolved by `sides`, a family's, a tree's and a fold's shape read off the theory's `families`, a fold's step and
 * accumulators off its statement among the owned schema's `statements`. A rule over a query's violation query is the
 * one its detail carries checked, which no builder writes.
 */
export const lawViolation = (
	b: ViolationBuilder,
	sides: LawSides,
	families: ReadonlyArray<Family>,
	statements: ReadonlyArray<StatedStatement>,
	law: TheoryLaw,
	d: Exclude<LawDetail, { readonly kind: "rule" }>
): RelNode => {
	const env = sides.env
	const loc = law.loc
	switch (d.kind) {
		case "key":
			return keyViolation(b, d.rel, d.key)
		case "check":
			return checkViolation(b, env, d.rel, d.predicate, loc)
		case "domain":
			return domainViolation(
				b,
				env,
				d.domain,
				d.owned,
				d.uses,
				() => sides.type(d.owned.desc.base, d.owned.loc),
				loc
			)
		case "projectedKey":
		case "storedKey":
			return projectedKeyViolation(b, env, d.side, loc)
		case "containment":
			return d.pairing.kind === "range"
				? coverageViolation(b, env, d.from, d.to, d.pairs, d.pairing, loc)
				: scalarContainmentViolation(b, env, families, d, loc)
		case "family":
			return b.union(familyArms(b, env, sides.familySides(d.family, loc), loc))
		case "tree": {
			const tree = sides.treeSides(d.family, loc)
			return b.union([
				...familyArms(b, env, tree.sides, loc),
				...treeArms(b, env, tree.sides.witness, d.family.member, tree.tree, loc)
			])
		}
		case "fold": {
			const f = familyOf(families, d.family)
			const s = statements[law.source.statement]?.statement
			if (s?.kind !== "fold") {
				defect("a fold law's source is its fold statement")
			}
			return b.union(
				foldArms(
					b,
					env,
					familyWitness(f),
					f,
					sides.foldSides(f, foldEntry(s, f, law.named), loc),
					loc
				)
			)
		}
	}
}

/** The family `id` counts among the theory's `families`, which state every family a law names. */
const familyOf = (families: ReadonlyArray<Family>, id: FamilyName): Family =>
	defined(
		families.find((f) => familyKey(f.id) === familyKey(id)),
		"a law's family is one of the theory's families"
	)

/**
 * A scalar containment's violation query: a source projection with no matching target fact; and, where it rides a
 * family axis (families.ts ridesOf) and carries an accumulated column, a base row of the axis whose copy is not its
 * start, each arm naming the axis's group.
 */
const scalarContainmentViolation = (
	b: ViolationBuilder,
	env: SidesEnv,
	families: ReadonlyArray<Family>,
	d: Extract<LawDetail, { readonly kind: "containment" }>,
	loc: SourceLoc
): RelNode => {
	const own = containmentViolation(b, env, d.from, d.to, d.pairs, loc)
	if (d.lowers.kind === "own") {
		return own
	}
	const ride = defined(
		ridesOf(families.map(riddenFamily), d.from, d.to, d.pairs),
		"a containment that rides a family axis rides it whenever its sides are read"
	)
	const pins = ridingPins(familyOf(families, ride.family), ride)
	const [lead, ...rest] = own.heading.slice(0, d.pairs.length - ride.carried.length)
	if (!isNonEmpty(pins) || lead === undefined) {
		return own
	}
	/** A pinned copy's law names its axis's group: the key a base row and a source tuple both hold. */
	const witness: NonEmptyReadonlyArray<HeadingColumn> = [lead, ...rest]
	const group = mapNonEmpty(
		witness,
		(_, j) =>
			defined(d.pairs[j], "a containment's witness reads its pairs' first columns").from.column
	)
	return b.union([
		witnessed(b, own, witness),
		...mapNonEmpty(pins, (pin) => pinViolation(b, pin, group, witness))
	])
}

/** A family law's witness: its owner's key, each column at the type the member's group field and it meet as. */
const familyWitness = (f: FamilyShape): NonEmptyReadonlyArray<HeadingColumn> =>
	mapNonEmpty(f.group, (p) => ({ name: p.owner.name, type: meetType(p.member.type, p.owner.type) }))

/**
 * The pins of a riding containment's accumulated carried columns, at its axis's base, a tree's root on its owner axis
 * among them: the copy's start there.
 */
const ridingPins = (f: FamilyShape, ride: Ride): ReadonlyArray<Pin> => {
	const base = axisBase(f, ride.axis)
	return base === undefined
		? []
		: ride.carried.flatMap((p): ReadonlyArray<Pin> => {
				const w = p.from.column.writing
				return w.kind === "accumulated"
					? [{ relation: base.relation, at: base.at, field: p.from.column, start: w.start }]
					: []
			})
}

/** A rule over a query its triggers discharge (`RuleLowering`). */
const byTriggers: RuleLowering = { kind: "triggers" }

/**
 * The shape of a law over a transition, its statement's kind's: an empty's a check's, a law no row of its transition
 * keeps, raised under a check's condition.
 */
const transitionShapes = {
	empty: "check",
	check: "check",
	key: "key",
	contained: "contained"
} as const satisfies Record<OwnedTransitionLaw["kind"], LawShape & LawSource["kind"]>

/** A side of a law over a transition (`#transition`): what its violation reads (query.ts ViolationSide) and where. */
type TransitionLawSide = ViolationSide & SideSource

/** The fields of the heading of the transition `kind` of `r` (ir/desc.ts transitionFields), in its order. */
const transitionHeadingOf = (
	kind: TransitionKind,
	r: TransitionRelation
): NonEmptyReadonlyArray<string> => {
	const fields: NonEmptyReadonlyArray<string> = [...r.key, ...r.others]
	const [first, ...rest] = Object.keys(
		transitionFields(kind, r.key, Object.fromEntries(fields.map((f) => [f, f] as const)))
	)
	return [defined(first, "a transition's heading holds its key"), ...rest]
}

/**
 * A literal as a side's selection states it: bare, or at a declared field's descriptor. A literal at a computed numeric,
 * a derived relation's head literal read where its column stands, is none: a selector reads its value at the selected
 * field's own type (`ResolvedSelector`), which rounds or refuses a value the definition compares exactly, so a rule that
 * fixes a field to one keeps its triggers, as it does for a declared one the field's type does not hold
 * (`LawSides.selector`).
 */
const selectable = (e: InferredExpr): LiteralOperand | undefined => {
	if (e.kind !== "literal") {
		return undefined
	}
	const { value, type } = e
	if (type === undefined) {
		return { kind: "literal", value }
	}
	return type.kind === "computedNumeric" ? undefined : { kind: "literal", value, type }
}

/**
 * The variable a condition of an arm fixes and the literal it fixes it to: a variable compared equal with a literal a
 * selection states (`selectable`), on either side.
 */
const variableFixing = (
	e: InferredExpr
): { readonly var: string; readonly literal: LiteralOperand } | undefined => {
	if (e.kind !== "compare" || e.op !== "eq") {
		return undefined
	}
	const fixing = (
		v: InferredExpr,
		l: InferredExpr
	): { readonly var: string; readonly literal: LiteralOperand } | undefined => {
		const literal = selectable(l)
		return v.kind === "var" && literal !== undefined ? { var: v.var, literal } : undefined
	}
	return fixing(e.left, e.right) ?? fixing(e.right, e.left)
}

/** `field = literal`, a conjunct of a side's selection a selector reads (`fieldEquality`). */
const fieldIs = (field: string, literal: ExprDesc): ExprDesc => ({
	kind: "compare",
	op: "eq",
	left: { kind: "field", field },
	right: literal
})

/** The statement's pair at `at`, which a lowered part's term names. */
const pairAt = (pairs: NonEmptyReadonlyArray<SidePair>, at: number): SidePair =>
	defined(pairs[at], "a lowered part's term names a pair of its statement")

/** A lowered part's pairs, term by term, as the riding rule reads them (families.ts ridesOf). */
const partPairs = (part: LoweredPart): NonEmptyReadonlyArray<RidingPair> =>
	mapNonEmpty(part.from.terms, (from, i) => ({
		from,
		to: defined(part.to.terms[i], "a lowered part's sides are of one width")
	}))

/**
 * The most bytes a field's datum takes in an index entry (schema/representability.ts datumBound): a set's at its
 * roster's handles, the fewest codes the roster can have, and none for text of no bound. What the law model's planned
 * entries read (laws/model/plan.ts plannedDatum), and what a lowered rule's UNIQUE is proved by (`entryHolds`).
 */
export const fieldDatum = (field: LawField): DatumBound | undefined => {
	const base = baseOf(field.type)
	return base.carrier === "bits"
		? setDatumBound(base.roster.handles.length)
		: datumBound(field.desc)
}

/** Whether a UNIQUE over `fields`, in order, each NOT NULL, has a proved B-tree entry: each of a bounded datum, at most
 * INDEX_MAX_KEYS columns, the whole within BTMaxItemSize (schema/representability.ts btreeEntry, laws/model/plan.ts
 * plannedEntry). */
const entryHolds = (fields: ReadonlyArray<LawField>): boolean => {
	const entry: Array<EntryColumn> = []
	for (const f of fields) {
		const datum = fieldDatum(f)
		if (datum === undefined) {
			return false
		}
		entry.push({ name: f.name, datum, nullable: false })
	}
	return btreeEntry(entry).ok
}

/**
 * Whether one match of a lowered rule references `target` at fields it holds apart: `at`, the fields its terms are
 * bound at, and `fixed`, the fields its constants fix, contain a declared scalar key of the relation, and their UNIQUE,
 * its columns in the order a fixed target references them (laws/model/plan.ts #fixedTarget), is that key's own or a
 * generated one whose entry holds.
 */
const keyedWithin = (
	target: RelationInfo,
	at: ReadonlyArray<string>,
	fixed: ReadonlyArray<string>
): boolean => {
	const fieldsOf = (names: ReadonlyArray<string>): ReadonlyArray<LawField> =>
		names.flatMap((name) => target.fields.filter((f) => f.name === name))
	const atFields = fieldsOf(at)
	const fixedFields = fieldsOf(fixed).toSorted((a, b) => a.position - b.position)
	const fields = [...atFields, ...fixedFields]
	const keys = relationKeys(target).flatMap((k) => (k.kind === "scalar" ? [k.fields] : []))
	return (
		fields.length === at.length + fixed.length &&
		keys.some((k) => k.every((f) => fields.includes(f))) &&
		(keys.some((k) => sameMembers(k, fields)) || entryHolds(fields))
	)
}

/** A literal operand of a side's selection, its value and the type it states, if any. */
type LiteralOperand = Extract<ExprDesc, { readonly kind: "literal" }>

/**
 * The field a predicate compares equal with a literal on either side, and that literal as written, with the type it
 * states: whether it fixes the field is the field's type's to say (`LawSides.selector`).
 */
const fieldEquality = (
	e: ExprDesc
): { readonly field: string; readonly literal: LiteralOperand } | undefined => {
	if (e.kind !== "compare" || e.op !== "eq") {
		return undefined
	}
	if (e.left.kind === "field" && e.right.kind === "literal") {
		return { field: e.left.field, literal: e.right }
	}
	if (e.left.kind === "literal" && e.right.kind === "field") {
		return { field: e.right.field, literal: e.left }
	}
	return undefined
}

/** Whether a row check's predicate reads `field`. */
export const mentions = (e: ExprDesc, field: string): boolean =>
	e.kind === "field" ? e.field === field : exprChildren(e).some((c) => mentions(c.term, field))

/**
 * Two facts of R agreeing on the key and differing elsewhere; for a key with range fields, two different
 * facts agreeing on its scalar fields whose ranges share a point. The witness is the key, in key order.
 */
const keyViolation = (b: ViolationBuilder, r: TheoryRelation, key: OrdinaryKey): RelNode => {
	const { fields } = key
	const ranges = key.kind === "range" ? [key.range] : []
	const shared = new Set<LawField>(key.kind === "range" ? key.scalars : fields)
	const join = b.selfJoin(r, shared)
	const overlaps = ranges.map((s) => {
		const pair = join.pair(s)
		return b.rangeOp(
			"range_overlaps",
			s.type.carrier,
			b.col(join.node, pair.left),
			b.col(join.node, pair.right)
		)
	})
	const pred = b.connective("and", [
		...overlaps,
		b.connective("or", differsElsewhere(b, r, join, shared))
	])
	const filtered = b.filter(join.node, pred)
	const witness = mapNonEmpty(fields, (field) => ({ field, pair: join.pair(field) }))
	return b.project(
		filtered,
		witness.map((k) => [k.field.name, b.col(filtered, k.pair.left)] as const)
	)
}

/** That the two rows of a self-join of `r` on `shared` differ in a field outside it: one inequality per such field. */
const differsElsewhere = (
	b: ViolationBuilder,
	r: TheoryRelation,
	join: SelfJoin,
	shared: ReadonlySet<LawField>
): ReadonlyArray<ScalarExpr> =>
	r.fields
		.filter((f) => !shared.has(f))
		.map((f) => {
			const pair = join.pair(f)
			return b.op("ne", [b.col(join.node, pair.left), b.col(join.node, pair.right)])
		})

/** A row check's predicate, lowered total over a scan of R's row. */
const checkPredicate = (
	b: ViolationBuilder,
	env: SidesEnv,
	r: TheoryRelation,
	predicate: ExprDesc,
	loc: SourceLoc
): CheckPredicate => {
	const region = b.scan(r, r.fields, [])
	return { region, predicate: lowerTotal(b, env, predicate, loc, rowLeaf(r, region)) }
}

/** A row of R whose predicate is false; the witness is R's primary key. */
const checkViolation = (
	b: ViolationBuilder,
	env: SidesEnv,
	r: TheoryRelation,
	predicate: ExprDesc,
	loc: SourceLoc
): RelNode => {
	const lowered = checkPredicate(b, env, r, predicate, loc)
	const filtered = b.filter(lowered.region, b.not(lowered.predicate))
	return b.project(
		filtered,
		mapNonEmpty(r.primary.fields, (f) => [f.name, b.col(filtered, f)] as const)
	)
}

/** The lowering of a row expression, total, into the builder's DAG, each leaf read by `leaf`. */
const totalEnv = (
	b: ViolationBuilder,
	env: SidesEnv,
	loc: SourceLoc,
	leaf: LowerEnv["leaf"]
): LowerEnv => ({
	...env.lowerEnv,
	mode: "check",
	loc,
	emit: (spec) => b.expr(spec),
	leaf,
	params: noParams
})

/** A row expression lowered by `lower`, total, into the builder's DAG, each leaf read by `leaf` (`totalEnv`). */
const totalBy =
	(lower: (desc: ExprDesc, env: LowerEnv) => Result.Result<Lowered, CompileError>) =>
	(
		b: ViolationBuilder,
		env: SidesEnv,
		desc: ExprDesc,
		loc: SourceLoc,
		leaf: LowerEnv["leaf"]
	): ScalarExpr =>
		unwrap(Result.map(lower(desc, totalEnv(b, env, loc, leaf)), (l) => l.expr))

/** Lowers a total predicate (a row check or a domain predicate) into the builder's DAG. */
const lowerTotal = totalBy(lowerPredicate)

/**
 * A stored value of the domain whose predicate is false. Every column of the domain and both
 * endpoints of every range over it contribute one arm; the witness is the value alone, because a domain violation
 * reports no key. A domain without a predicate admits every value of its base, and one no relation
 * stores has no stored value, so their violation queries are the empty relation.
 */
const domainViolation = (
	b: ViolationBuilder,
	env: SidesEnv,
	name: string,
	owned: OwnedDeclaredDomain,
	uses: ReadonlyArray<DeclaredDomainUse>,
	base: () => ScalarType,
	loc: SourceLoc
): RelNode => {
	const { predicate } = owned.desc
	const arms = uses.map((use) => {
		const region = b.scan(use.rel, [use.field], [])
		const columnType = use.field.type
		const declared = use.at === "column" ? columnType : rangeOf(columnType)?.range.endpoint
		const info =
			declared === undefined ? undefined : domainChain(declared).find((c) => c.name === name)
		if (info === undefined) {
			return refuseAnalysis(loc, {
				kind: "domainUse",
				relation: use.relation,
				field: use.field.name,
				domain: name
			})
		}
		/**
		 * The stored value at the domain's base type, over the node that supplies the row: the stored column bare,
		 * which its base subsumes (ir/scalar.ts subsumes), the predicate reading it at the base (typing.ts LeafRead).
		 */
		const valueOver = (node: RelNode) => {
			const column = b.col(node, use.field)
			return b.as(use.at === "column" ? column : b.op(use.at, [column]), info.base)
		}
		const value = valueOver(region)
		const pred =
			predicate === undefined
				? b.bool(true)
				: lowerTotal(b, env, predicate, childLoc(loc, "predicate"), (desc, at) =>
						desc.kind === "value"
							? Result.ok({ kind: "subsumed", spec: value, type: info.base })
							: refuseAnalysis(at, { kind: "domainLeaf", leaf: desc.kind })
					)
		const refused = b.filter(region, b.not(pred))
		return b.project(refused, [["value", valueOver(refused)]])
	})
	if (isNonEmpty(arms)) {
		return b.union(arms)
	}
	return b.node({
		kind: "Closed",
		closed: name,
		rows: [],
		heading: [{ name: grizzleFieldName("value"), type: base() }],
		loc: undefined,
		meta: conservativeMeta
	})
}

/** The leaf reader of a row expression of `r`: each field of `r` the column `column` reads it at. */
const fieldLeaf =
	(r: TheoryRelation, column: (field: LawField) => ExprSpec): LowerEnv["leaf"] =>
	(desc, at) => {
		const field = desc.kind === "field" ? r.fields.find((f) => f.name === desc.field) : undefined
		if (field === undefined) {
			return refuseAnalysis(at, { kind: "fieldLeaf", relation: r.name, leaf: desc.kind })
		}
		return Result.ok(column(field))
	}

/** The leaf reader of a row expression of `r` over the row `node` binds: each field of `r` its column there. */
const rowLeaf = (r: TheoryRelation, node: RelNode): LowerEnv["leaf"] =>
	fieldLeaf(r, (field) => storedColumn(node.id, field.name, field.type))

/** A term of a row expression lowered, total, into the builder's DAG: a law side's term, a field or pred's difference. */
const lowerTermTotal = totalBy(lowerTerm)

/**
 * The rows of a law side's partial projection, with each of `terms`' values over them: the rows its selection holds on,
 * a fixed conjunct fixing its field in the scan and any other filtering it, where every term is defined (each term's
 * guard, scalar/natural.ts guardedTerm: pred(x) above zero).
 */
const sideRows = (
	b: ViolationBuilder,
	env: SidesEnv,
	side: ResolvedSide,
	terms: NonEmptyReadonlyArray<ResolvedTerm>,
	loc: SourceLoc
): { readonly rows: RelNode; readonly values: NonEmptyReadonlyArray<ScalarExpr> } => {
	const r = side.rel
	const conjuncts = side.selection.conjuncts
	const general = conjuncts.flatMap((c) => (c.kind === "general" ? [c] : []))
	const region = b.scan(
		r,
		[...terms.map((t) => t.column), ...general.flatMap((c) => c.reads)],
		conjuncts.flatMap((c) => (c.kind === "fixed" ? [c.selector] : []))
	)
	const guarded = mapNonEmpty(terms, (t) => guardedTerm(t, t.column.type))
	const leaf = rowLeaf(r, region)
	const guards = [
		...general.map((c) => lowerTotal(b, env, c.predicate, loc, leaf)),
		...guarded.flatMap((t) => t.guard.map((g) => lowerTotal(b, env, g, loc, leaf)))
	]
	const rows = isNonEmpty(guards) ? b.filter(region, b.connective("and", guards)) : region
	return {
		rows,
		values: mapNonEmpty(guarded, (t) => lowerTermTotal(b, env, t.term, loc, rowLeaf(r, rows)))
	}
}

/**
 * Each pair's met column, its source term naming its left column and `right` its target's, at the type its two terms'
 * values meet as: a field's own, pred's difference the scalar lowering's.
 */
const pairsMet = (
	pairs: NonEmptyReadonlyArray<ResolvedPair>,
	from: NonEmptyReadonlyArray<ScalarExpr>,
	to: NonEmptyReadonlyArray<ScalarExpr>,
	right: (pair: ResolvedPair) => string
): NonEmptyReadonlyArray<Met> =>
	mapNonEmpty(pairs, (pair, i) => {
		const left = defined(from[i], "a side's rows hold one value per pair")
		const target = defined(to[i], "a side's rows hold one value per pair")
		return metColumn(meetType(left.type, target.type), termText(pair.from), right(pair))
	})

/** Rows projected onto columns, each value read at its column's type. */
const projected = (
	b: ViolationBuilder,
	rows: RelNode,
	values: NonEmptyReadonlyArray<ScalarExpr>,
	columns: NonEmptyReadonlyArray<HeadingColumn>
): RelNode =>
	b.project(
		rows,
		columns.map(
			(c, i) =>
				[
					c.name,
					b.as(defined(values[i], "a projection's values pair with its columns"), c.type)
				] as const
		)
	)

/** The rows of a law's two sides, each with the values of its terms of `pairs` (`sideRows`): the source's, then the target's. */
const pairedRows = (
	b: ViolationBuilder,
	env: SidesEnv,
	from: ResolvedSide,
	to: ResolvedSide,
	pairs: NonEmptyReadonlyArray<ResolvedPair>,
	loc: SourceLoc
): {
	readonly source: ReturnType<typeof sideRows>
	readonly target: ReturnType<typeof sideRows>
} => ({
	source: sideRows(
		b,
		env,
		from,
		mapNonEmpty(pairs, (p) => p.from),
		loc
	),
	target: sideRows(
		b,
		env,
		to,
		mapNonEmpty(pairs, (p) => p.to),
		loc
	)
})

/** A source projection with no matching target fact; the witness is the source projection. */
const containmentViolation = (
	b: ViolationBuilder,
	env: SidesEnv,
	from: ResolvedSide,
	to: ResolvedSide,
	pairs: NonEmptyReadonlyArray<ResolvedPair>,
	loc: SourceLoc
): RelNode => {
	const { source, target } = pairedRows(b, env, from, to, pairs, loc)
	const met = pairsMet(pairs, source.values, target.values, (p) => `target#${termText(p.to)}`)
	return b.anti(
		projected(
			b,
			source.rows,
			source.values,
			mapNonEmpty(met, (m) => m.left)
		),
		projected(
			b,
			target.rows,
			target.values,
			mapNonEmpty(met, (m) => m.right)
		),
		met
	)
}

/**
 * A source fact a point of whose range no target fact of its scalar group covers. The target ranges of
 * each scalar group are packed into maximal covered segments, so a source range is covered exactly when one segment
 * contains it; the violation is every source projection minus the covered ones. Both projections name each column by
 * its source term.
 */
const coverageViolation = (
	b: ViolationBuilder,
	env: SidesEnv,
	from: ResolvedSide,
	to: ResolvedSide,
	pairs: NonEmptyReadonlyArray<ResolvedPair>,
	rangePair: RangePair,
	loc: SourceLoc
): RelNode => {
	const { source, target } = pairedRows(b, env, from, to, pairs, loc)
	const met = pairsMet(pairs, source.values, target.values, (p) => termText(p.from))
	const paired = mapNonEmpty(pairs, (pair, i) => ({
		pair,
		met: defined(met[i], "a coverage law meets each of its pairs")
	}))
	const range = defined(
		paired.find((m) => m.pair === rangePair.pair),
		"a coverage law's range pair is one of its pairs"
	).met
	const sources = projected(
		b,
		source.rows,
		source.values,
		mapNonEmpty(met, (m) => m.left)
	)
	const targets = projected(
		b,
		target.rows,
		target.values,
		mapNonEmpty(met, (m) => m.right)
	)
	const scalar = paired.filter((m) => m.pair !== rangePair.pair)
	const packed = b.pack(
		targets,
		range.right,
		scalar.map((m) => m.met.right),
		`${termText(rangePair.pair.from)}#cover`
	)
	const region = b.join(
		sources,
		paired.map((m): JoinColumn =>
			m.pair === rangePair.pair ? { kind: "own", column: m.met.left } : { kind: "met", met: m.met }
		),
		packed.node,
		[packed.out]
	)
	const covered = b.filter(
		region,
		b.rangeOp(
			"range_contains",
			rangePair.from.column.type.carrier,
			b.col(region, packed.out),
			b.col(region, range.left)
		)
	)
	const coveredSources = b.project(
		covered,
		paired.map((m) => [m.met.left.name, b.col(covered, m.met.left)] as const)
	)
	return b.difference(sources, coveredSources)
}

/**
 * The pairs of rows of a projected key's side that agree on its terms and differ elsewhere: both selected, each term
 * defined. pred is injective where defined, so a pred term agrees exactly where its field does.
 */
const clashes = (
	b: ViolationBuilder,
	env: SidesEnv,
	side: ResolvedSide,
	loc: SourceLoc
): { readonly filtered: RelNode; readonly join: SelfJoin } => {
	const r = side.rel
	const shared = new Set<LawField>(side.terms.map((t) => t.column))
	const join = b.selfJoin(r, shared)
	/** A row expression over one of the two rows, each field read as that row's column of it. */
	const over = (row: "left" | "right"): LowerEnv["leaf"] =>
		fieldLeaf(r, (field) => {
			const c = join.pair(field)[row]
			return storedColumn(join.node.id, c.name, c.type)
		})
	const guarded = mapNonEmpty(side.terms, (t) => guardedTerm(t, t.column.type))
	const holdsAt = (row: "left" | "right"): ReadonlyArray<ScalarExpr> => [
		...side.selection.conjuncts.map((c) => lowerTotal(b, env, c.predicate, loc, over(row))),
		...guarded.flatMap((t) => t.guard.map((g) => lowerTotal(b, env, g, loc, over(row))))
	]
	const pred = b.connective("and", [
		...holdsAt("left"),
		...holdsAt("right"),
		b.connective("or", differsElsewhere(b, r, join, shared))
	])
	return { filtered: b.filter(join.node, pred), join }
}

/**
 * Two rows of a projected key's side that agree on its terms and differ elsewhere (`clashes`). The witness is the
 * terms' values, in term order.
 */
const projectedKeyViolation = (
	b: ViolationBuilder,
	env: SidesEnv,
	side: ResolvedSide,
	loc: SourceLoc
): RelNode => {
	const r = side.rel
	const { filtered } = clashes(b, env, side, loc)
	return b.project(
		filtered,
		mapNonEmpty(side.terms, (t) => {
			const term = guardedTerm(t, t.column.type).term
			return [termText(t), lowerTermTotal(b, env, term, loc, rowLeaf(r, filtered))] as const
		})
	)
}

/**
 * `node`'s rows as a family law's witness: its first columns, in order, each read at the witness column's type. Every
 * arm of a family's, a tree's or a fold's violation names the owner whose family breaks, so the arms are one heading.
 */
const witnessed = (
	b: ViolationBuilder,
	node: RelNode,
	witness: NonEmptyReadonlyArray<HeadingColumn>
): RelNode =>
	b.project(
		node,
		witness.map((w, j) => {
			const column = node.heading[j]
			if (column === undefined) {
				defect("a family law's arm leads with its witness columns")
			}
			return [w.name, b.as(b.col(node, column), w.type)] as const
		})
	)

/** Two sides' terms paired by position: a lemma's sides are of one width. */
const zipped = (from: ResolvedSide, to: ResolvedSide): NonEmptyReadonlyArray<ResolvedPair> =>
	mapNonEmpty(from.terms, (t, j): ResolvedPair => ({
		from: t,
		to: defined(to.terms[j], "a lemma's sides are of one width")
	}))

/** A lemma containment's violation between two resolved sides of one width. */
const lemma = (
	b: ViolationBuilder,
	env: SidesEnv,
	sides: readonly [ResolvedSide, ResolvedSide],
	loc: SourceLoc
): RelNode => containmentViolation(b, env, sides[0], sides[1], zipped(sides[0], sides[1]), loc)

/** The zero of a natural, the base every axis's pin and every family's emptiness reads. */
const zeroLiteral: TypedLiteral = Object.freeze({ kind: "int", value: 0n })

/**
 * The rows of `pin.relation` at its axis's base, `at` zero, whose `field` is not its start, projected onto the fields
 * `group` as `witness`: an accumulated copy, or a fold's accumulator, off its start where the axis has no row to copy.
 */
const pinViolation = (
	b: ViolationBuilder,
	pin: Pin,
	group: NonEmptyReadonlyArray<LawField>,
	witness: NonEmptyReadonlyArray<HeadingColumn>
): RelNode => {
	const region = b.scan(pin.relation, [pin.at, pin.field, ...group], [])
	const off = b.filter(
		region,
		b.connective("and", [
			b.op("eq", [b.col(region, pin.at), b.typed(zeroLiteral, pin.at.type)]),
			b.op("ne", [b.col(region, pin.field), b.typed(pin.start, pin.field.type)])
		])
	)
	return witnessAt(b, off, group, witness, "a pin's group pairs with its witness")
}

/** The rows of `node` projected onto `witness`, each column read from the field of `fields` at its position. */
const witnessAt = (
	b: ViolationBuilder,
	node: RelNode,
	fields: NonEmptyReadonlyArray<LawField>,
	witness: NonEmptyReadonlyArray<HeadingColumn>,
	pairing: string
): RelNode =>
	b.project(
		node,
		mapNonEmpty(
			witness,
			(w, j) => [w.name, b.as(b.col(node, defined(fields[j], pairing)), w.type)] as const
		)
	)

/** A row of `r` whose predicate is false, named by `witness`, each read from the field of `fields` at its position. */
const rowViolation = (
	b: ViolationBuilder,
	env: SidesEnv,
	r: TheoryRelation,
	predicate: ExprDesc,
	fields: NonEmptyReadonlyArray<LawField>,
	witness: NonEmptyReadonlyArray<HeadingColumn>,
	loc: SourceLoc
): RelNode => {
	const lowered = checkPredicate(b, env, r, predicate, loc)
	const refused = b.filter(lowered.region, b.not(lowered.predicate))
	return witnessAt(b, refused, fields, witness, "a row law's fields pair with its witness")
}

/**
 * The facts of a side's relation its selection holds on, every field bound so that two facts agreeing on some fields are
 * two rows: what a group counts or sums.
 */
const sideFacts = (
	b: ViolationBuilder,
	env: SidesEnv,
	side: ResolvedSide,
	loc: SourceLoc
): RelNode => {
	const r = side.rel
	const conjuncts = side.selection.conjuncts
	const region = b.scan(
		r,
		r.fields,
		conjuncts.flatMap((c) => (c.kind === "fixed" ? [c.selector] : []))
	)
	const general = conjuncts.flatMap((c) => (c.kind === "general" ? [c] : []))
	return isNonEmpty(general)
		? b.filter(
				region,
				b.connective(
					"and",
					general.map((c) => lowerTotal(b, env, c.predicate, loc, rowLeaf(r, region)))
				)
			)
		: region
}

/** Whether two values differ, compared in their common carrier, or in numeric when their carriers differ (a sum). */
const differ = (b: ViolationBuilder, left: ScalarExpr, right: ScalarExpr): ScalarExpr =>
	baseOf(left.type).carrier === baseOf(right.type).carrier
		? b.op("ne", [left, right])
		: b.op("ne", [b.toCarrier(left, "numeric"), b.toCarrier(right, "numeric")])

/**
 * An owner whose end is not the aggregate of its members' values: the members of `members` (over the group, the
 * selection what the aggregate steps over) grouped by their group, `aggregate` over each group, against `owner`'s end
 * (over the key, then the end); and an owner of no member whose end is not `identity`, the aggregate of none.
 */
const aggregateArms = (
	b: ViolationBuilder,
	env: SidesEnv,
	members: ResolvedSide,
	owner: ResolvedSide,
	aggregate: "count" | "sum" | "max",
	step: FamilyFold["step"],
	identityLiteral: TypedLiteral,
	loc: SourceLoc
): readonly [RelNode, RelNode] => {
	const facts = sideFacts(b, env, members, loc)
	const groupFields = mapNonEmpty(members.terms, (t) => t.column)
	const overload =
		aggregate === "count" || step.kind === "one"
			? countOverload()
			: unwrap(unaryOverload(aggregate, step.field.type, loc))
	const value: HeadingColumn = { name: grizzleFieldName("aggregate#"), type: overload.result }
	const grouped = b.group(facts, members.rel.fields, groupFields, [
		{
			column: value,
			call:
				overload.fn === "count" || step.kind === "one"
					? { fn: "count", args: [], counted: countedEvery }
					: { fn: overload.fn, args: [b.col(facts, step.field)] },
			op: OpId(overload.op)
		}
	])
	const keyFields = owner.terms.slice(0, groupFields.length)
	const met = mapNonEmpty(groupFields, (g, j) => {
		const k = defined(keyFields[j], "an aggregate's owner side holds a key term per group field")
		return metColumn(meetType(k.column.type, g.type), `key#${j}`, `key#${j}`)
	})
	const groups = b.project(grouped, [
		...met.map(
			(m, j) =>
				[
					m.right.name,
					b.as(
						b.col(grouped, defined(groupFields[j], "an aggregate meets each of its group fields")),
						m.right.type
					)
				] as const
		),
		[value.name, b.col(grouped, value)] as const
	])
	const ownerRows = sideRows(b, env, owner, owner.terms, loc)
	const endValue = ownerRows.values[groupFields.length]
	if (endValue === undefined) {
		defect("an aggregate's owner side holds its key, then its end")
	}
	const end: HeadingColumn = { name: grizzleFieldName("end#"), type: endValue.type }
	const owners = b.project(ownerRows.rows, [
		...met.map(
			(m, j) =>
				[
					m.left.name,
					b.as(defined(ownerRows.values[j], "an aggregate's owner side holds its key"), m.left.type)
				] as const
		),
		[end.name, endValue] as const
	])
	const joined = b.join(
		owners,
		[...met.map((m): JoinColumn => ({ kind: "met", met: m })), { kind: "own", column: end }],
		groups,
		[value]
	)
	const unequal = b.filter(joined, differ(b, b.col(joined, end), b.col(joined, value)))
	const empty = b.anti(owners, groups, met)
	const off = b.filter(empty, b.op("ne", [b.col(empty, end), b.typed(identityLiteral, end.type)]))
	return [unequal, off]
}

/** The invariant a family's slot sides hold: both lead with the group, member and owner side alike. */
const slotGroup = "a family's slot sides lead with one group"

/**
 * A member whose index is past its owner's count: the members over (g…, i) joined with the owners over (k…, n) on the
 * group, where i ≥ n.
 */
const pastCount = (
	b: ViolationBuilder,
	env: SidesEnv,
	at: ResolvedSide,
	counted: ResolvedSide,
	loc: SourceLoc
): RelNode => {
	const members = sideRows(b, env, at, at.terms, loc)
	const owners = sideRows(b, env, counted, counted.terms, loc)
	const width = at.terms.length - 1
	const index = members.values[width]
	const count = owners.values[width]
	if (index === undefined || count === undefined) {
		defect("a family's slot sides end with its index and its count")
	}
	const met = members.values
		.slice(0, width)
		.map((v, j) =>
			metColumn(meetType(v.type, defined(owners.values[j], slotGroup).type), `key#${j}`, `key#${j}`)
		)
	const i: HeadingColumn = { name: grizzleFieldName("index#"), type: index.type }
	const n: HeadingColumn = { name: grizzleFieldName("count#"), type: count.type }
	const left = b.project(members.rows, [
		...met.map(
			(m, j) => [m.left.name, b.as(defined(members.values[j], slotGroup), m.left.type)] as const
		),
		[i.name, index] as const
	])
	const right = b.project(owners.rows, [
		...met.map(
			(m, j) => [m.right.name, b.as(defined(owners.values[j], slotGroup), m.right.type)] as const
		),
		[n.name, count] as const
	])
	const joined = b.join(
		left,
		[...met.map((m): JoinColumn => ({ kind: "met", met: m })), { kind: "own", column: i }],
		right,
		[n]
	)
	return b.filter(joined, b.op("ge", [b.col(joined, i), b.col(joined, n)]))
}

/**
 * A family's lemmas over its fields, each arm naming the owner whose family breaks:
 *
 * - every member has an owner: F[g] ⊆ O[k];
 * - ordered: no two members share a slot, every slot is below its owner's count, the downward closure F(g, pred(i)) ⊆
 *   F(g, i), and the last slot O(k, pred(n)) ⊆ F(g, i), so each owner's slots are exactly 0 … n − 1;
 * - counted: each owner's count is its number of members, 0 for an owner of none.
 */
const familyArms = (
	b: ViolationBuilder,
	env: SidesEnv,
	s: FamilySides,
	loc: SourceLoc
): NonEmptyReadonlyArray<RelNode> => {
	const w = (node: RelNode): RelNode => witnessed(b, node, s.witness)
	const orphan = w(lemma(b, env, [s.group, s.owner], loc))
	if (s.slots.kind === "unordered") {
		const [unequal, off] = aggregateArms(
			b,
			env,
			s.group,
			s.counted,
			"count",
			{ kind: "one" },
			zeroLiteral,
			loc
		)
		return [orphan, w(unequal), w(off)]
	}
	return [
		orphan,
		w(projectedKeyViolation(b, env, s.slots.at, loc)),
		w(pastCount(b, env, s.slots.at, s.counted, loc)),
		w(lemma(b, env, [s.slots.before, s.slots.at], loc)),
		w(lemma(b, env, [s.slots.last, s.slots.at], loc))
	]
}

/**
 * A tree's own laws beside its family's, T2 to T6, each arm naming a row of the tree: T2, the root pin, T3 and T6, row
 * checks; T4, each later child's start its predecessor's end; T5, each parent's end its last child's end.
 */
const treeArms = (
	b: ViolationBuilder,
	env: SidesEnv,
	witness: NonEmptyReadonlyArray<HeadingColumn>,
	t: RelationInfo,
	s: TreeSides,
	loc: SourceLoc
): ReadonlyArray<RelNode> => {
	const w = (node: RelNode): RelNode => witnessed(b, node, witness)
	const key = mapNonEmpty(witness, (_, j) =>
		defined(t.primary.fields[j], "a tree's witness is its primary key")
	)
	return [
		...s.checks.map((c) => rowViolation(b, env, t, c, key, witness, loc)),
		w(lemma(b, env, s.next, loc)),
		w(lemma(b, env, s.close, loc))
	]
}

/**
 * A fold's law, each arm naming the owner whose fold breaks:
 *
 * - accumulators named by its step side: each plane's before is its predecessor's after, and its identity at the first
 *   slot; each member's after is combine(before, x) where the step selects it and its before elsewhere; each owner's
 *   end is its last member's after, and its identity for an empty family;
 * - hidden accumulators: each owner's end is the monoid's aggregate of its selected members' step values, its identity
 *   for none: their count, their exact sum, or their greatest value; for or, each handle in the end exactly when a
 *   selected member holds it; for twos, besides, each handle in the twos plane exactly when two selected members do.
 */
const foldArms = (
	b: ViolationBuilder,
	env: SidesEnv,
	witness: NonEmptyReadonlyArray<HeadingColumn>,
	f: FamilyShape,
	s: FoldSides,
	loc: SourceLoc
): NonEmptyReadonlyArray<RelNode> => {
	const w = (node: RelNode): RelNode => witnessed(b, node, witness)
	const group = mapNonEmpty(f.group, (p) => p.member)
	const keys = mapNonEmpty(f.group, (p) => p.owner)
	switch (s.kind) {
		case "visible": {
			const member = f.member
			const owner = f.owner
			const arms = s.planes.flatMap((p) => [
				w(lemma(b, env, p.copy, loc)),
				pinViolation(
					b,
					{
						relation: member,
						at: s.index,
						field: p.before,
						start: p.identity
					},
					group,
					witness
				),
				w(lemma(b, env, p.last, loc)),
				pinViolation(
					b,
					{
						relation: owner,
						at: f.count,
						field: p.end,
						start: p.identity
					},
					keys,
					witness
				)
			])
			return [rowViolation(b, env, f.member, s.combine, group, witness, loc), ...arms]
		}
		case "aggregate": {
			const [unequal, off] = aggregateArms(
				b,
				env,
				s.members,
				s.owner,
				s.aggregate,
				s.step,
				s.identity,
				loc
			)
			return [w(unequal), w(off)]
		}
		case "handles": {
			const arms = s.handles.flatMap((h) => {
				const [ones, twos] = h.ends
				const held = [
					w(lemma(b, env, [h.members, ones], loc)),
					w(lemma(b, env, [ones, h.members], loc))
				]
				return twos === undefined
					? held
					: [...held, ...twoMembers(b, env, h.members, twos, witness, loc)]
			})
			if (!isNonEmpty(arms)) {
				defect("a set's roster holds a handle")
			}
			return arms
		}
	}
}

/**
 * twos' second plane at one handle: an owner holding the handle in it with fewer than two members holding it, and an
 * owner with two members holding it whose plane lacks it. Two members agree on the group and differ elsewhere.
 */
const twoMembers = (
	b: ViolationBuilder,
	env: SidesEnv,
	members: ResolvedSide,
	ends: ResolvedSide,
	witness: NonEmptyReadonlyArray<HeadingColumn>,
	loc: SourceLoc
): readonly [RelNode, RelNode] => {
	const pairs = projectedKeyViolation(b, env, members, loc)
	const owners = sideRows(b, env, ends, ends.terms, loc)
	const met = mapNonEmpty(witness, (wc) => metColumn(wc.type, wc.name, `pair#${wc.name}`))
	const held = b.project(
		owners.rows,
		mapNonEmpty(
			met,
			(m, j) =>
				[
					m.left.name,
					b.as(defined(owners.values[j], "a plane's owners pair with its witness"), m.left.type)
				] as const
		)
	)
	const twice = b.project(
		pairs,
		mapNonEmpty(met, (m, j) => {
			const column = defined(
				pairs.heading[j],
				"a key's clashing pairs lead with its witness columns"
			)
			return [m.right.name, b.as(b.col(pairs, column), m.right.type)] as const
		})
	)
	const lacking = b.anti(
		twice,
		held,
		mapNonEmpty(met, (m) => metColumn(m.left.type, m.right.name, m.left.name))
	)
	return [witnessed(b, b.anti(held, twice, met), witness), witnessed(b, lacking, witness)]
}
