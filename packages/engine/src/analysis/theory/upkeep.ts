/**
 * How grizzle keeps a stored derived relation equal to its definition at COMMIT (the judge's phase A,
 * physical/ddl/rules.ts upkeepBlock), its upkeep's form, chosen when the schema compiles from what its definition is
 * (`classOf`), one form for each class:
 *
 * - `founded`: its declared unit sealed (analysis/theory/frozen.ts foundedAt), so the one transaction that founds a key
 *   writes every row of every holder there and no other write changes them: its upkeep is the founded form
 *   (analysis/theory/unit.ts FoundedForm), the definition read at the units a run touched and inserted, each fact
 *   derived once, the optimum for a write whose delta is its unit, nothing removed and run only where the run's deltas
 *   meet what its rules need, where every one of those units is fresh, founded by the run's transaction and read by no
 *   earlier run of it (physical/ddl/seal.ts FoundingProbes); else, a run after an earlier one in the transaction (SET
 *   CONSTRAINTS ALL IMMEDIATE) or a data step's, the unit form over the same units, its rows replacing the stored
 *   rows there; and no other transaction's write withdraws a row of it;
 * - `checked`: every arm a join of relations, each negation of one relation, and each rule's every match reached from
 *   its head by a key, so a fact's every derivation is read at the fact by one probe of each relation's key (the rule's
 *   closure from its head, analysis/theory/unit.ts ruleClosures). Its upkeep is its delta program, both ways: the facts
 *   a write withdraws (`lost`, analysis/theory/query.ts lostFacts), the candidates a containment's lost probe reads of
 *   its target, each a whole fact checked at the fact against the definition as it stands at COMMIT, deleted from the
 *   table, by its heading, where no rule derives it any longer; then the facts a write gains, read from the rows it added and
 *   from the rows a negation no longer finds, outward (`gained`, query.ts gainedFacts), inserted where the table lacks
 *   them. No write reads the unit a fact lies in: an open holder's update costs the rows it wrote, as a served insert
 *   does, and a closed holder's removed rows are read by none, a data step's bracket refilling the table instead
 *   (physical/ddl/recheck.ts);
 * - `monotone`: every arm a join of relations read positively, none negated, but some rule not reached from its head
 *   by keys alone, so a fact lost cannot be checked at the fact by probes. A write makes it lose a fact only by removing
 *   a row one of its derivations read: its upkeep is the facts each write gains, as the checked form's, and the units
 *   the rows a transaction removed touch, re-derived as a unit form re-derives them (analysis/theory/unit.ts unitForm
 *   over the removed sides). A closed holder loses a row only to a migration's data step, the one writer that removes a
 *   closed fact (physical/ddl/immutable.ts), whose bracket refills the table (physical/ddl/recheck.ts), so over closed
 *   holders alone the upkeep reads what a write gains and nothing of the unit it lies in (ClosedLoss);
 * - `counted`: a count per group of one relation's rows, grouped at its unit, beside, where the definition states one,
 *   the arm of zero at each group of another relation that the counted relation holds no row at (`countedOf`): each row
 *   a write adds or removes moves one group's count by one, so its upkeep moves each group's stored count by the rows
 *   the write added and removed there, inserting the group where it held none and dropping it where its count falls to
 *   zero, inserts each group the zero arm gains at zero, a group a removal left at zero among them, and deletes each
 *   group at zero the zero arm loses (CountedForm): one probe of the stored relation's key and one write of it for each
 *   group a write's net change touched, and one probe of the zero arm's relation's key for each group a removal
 *   touched, never a recount of a group, the optimum a write's delta bounds;
 * - `other`: any other definition, the units a transaction wrote and the definition read at them, which replaces the
 *   stored rows there (analysis/theory/unit.ts restrictToUnits): a sealed unit's founding write, whose delta is the whole
 *   unit, and every definition no delta form keeps yet, an aggregate's, a negation's not reached from its head, a
 *   recursion's.
 *
 * A delta form is exact for every write: a fact the definition lost lost each of its derivations, each of which read a
 * row the transaction removed, or meets a row a negation reads that it added, which a lost rule of that occurrence
 * reads as a candidate and the check deletes, or, for a monotone form, a removed row at the fact's own unit, which it
 * re-derives; a fact it gained derives from a row the transaction added or a row a negation no longer finds, which a
 * gained rule of that occurrence reads; and a fact a gained rule inserts is one the definition derives as the
 * transaction leaves its holders, inserted by the table's key, one the definition proves.
 */
import { appendAll } from "@bjornpagen/grizzle-text/base/array"
import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import { isNonEmpty, type NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import { TupleSet } from "@bjornpagen/grizzle-text/base/tuple-map"
import { varsOf } from "#compiler/analysis/theory/leaves.ts"
import {
	type CoverFacts,
	gainedFacts,
	isClosedRelation,
	type LiveArm,
	type LiveEnv,
	liveArms,
	lostFacts,
	lostQuery,
	type ProbeSide,
	type Proofs,
	queryOf,
	type RegionSide,
	sharedCalls,
	type StoredAt
} from "#compiler/analysis/theory/query.ts"
import {
	type Admitted,
	type HolderSide,
	holderReads,
	type RegionFacts,
	type RegionRead,
	type RuleClosure,
	ruleClosures,
	solvedConjuncts,
	type StoredUpkeep,
	storedUpkeep,
	type UnitForm,
	unitForm
} from "#compiler/analysis/theory/unit.ts"
import { catchRefusal } from "#compiler/core/canonical.ts"
import type { UncheckedDelta, UnreachedRule } from "#compiler/core/causes.ts"
import type { SourceLoc } from "#compiler/core/loc.ts"
import { compareStrings } from "#compiler/core/order.ts"
import {
	type FieldDesc,
	type InferredExpr,
	type InferredHead,
	type InferredQuery,
	type InferredRule,
	type InferredStage,
	readsRelation
} from "#compiler/ir/desc.ts"
import {
	relationKeyNames,
	type StoredDerivedRelation,
	type TheoryRelation
} from "#compiler/ir/law.ts"

/**
 * A stored relation's delta form (see the header): the facts each write gains, one query of a rule for each occurrence of
 * each holder in each arm on each side of its writes, over the rows the transaction wrote there, delivering the
 * definition's heading; and how it loses facts (`lost`): a checked form's lost rules (`CheckedLoss`), or a monotone
 * form's units the rows a transaction removed touch, re-derived (a unit form over the removed sides alone).
 */
export interface DeltaForm {
	readonly kind: "delta"
	readonly gained: InferredQuery
	readonly lost: CheckedLoss | UnitForm | ClosedLoss
}

/**
 * The loss of a delta form whose every holder is closed and none negated where a row it gains could withdraw a fact:
 * no served write removes a row any derivation of its facts reads, so no write makes it lose one, and its upkeep reads
 * no side of what a write removes. A migration's data step, which drops the guards, makes the stored relation its
 * definition's rows again in its own transaction (physical/ddl/recheck.ts).
 */
export interface ClosedLoss {
	readonly kind: "closed"
}

/**
 * The facts a checked form's write withdraws (analysis/theory/query.ts lostFacts): one query of a rule for each
 * candidate, each delivering a fact its definition no longer derives, which the upkeep deletes from the table.
 */
export interface CheckedLoss {
	readonly kind: "checked"
	readonly query: InferredQuery
}

/**
 * What a definition is to its upkeep (see the header): founded, its declared unit sealed; checked, with its live arms and
 * its lost rules; monotone, with its live arms; or anything else, which a delta form does not keep.
 */
type UpkeepClass =
	| { readonly kind: "founded" }
	| {
			readonly kind: "checked"
			readonly arms: NonEmptyReadonlyArray<LiveArm>
			readonly lost: DeltaRules
	  }
	| { readonly kind: "monotone"; readonly arms: NonEmptyReadonlyArray<LiveArm> }
	| { readonly kind: "other" }

/**
 * A definition's delta class, read live under its environment (see the header): `checked`, with its live arms and its
 * lost rules; `unchecked`, its arms matching tables alone but no checked form, and why (`UncheckedDelta`); or `unread`,
 * no arms a delta form reads, and why. The one decision both the storage admission (analysis/derived/storage.ts) and
 * the upkeep (`classOf`) read.
 */
type DeltaClass =
	| {
			readonly kind: "checked"
			readonly arms: NonEmptyReadonlyArray<LiveArm>
			readonly lost: DeltaRules
	  }
	| {
			readonly kind: "unchecked"
			readonly arms: NonEmptyReadonlyArray<LiveArm>
			readonly why: UncheckedDelta
	  }
	| { readonly kind: "unread"; readonly why: UncheckedDelta }

/** What a definition's delta class is decided over (`deltaClassOf`). */
export interface DeltaInput {
	/** The stored relation's name. */
	readonly name: string
	/** The query its table holds, read live, admitted at its stored unit, walked once (unit.ts Admitted). */
	readonly admitted: Admitted
	/** The fields of its heading, each a column of its table. */
	readonly heading: NonEmptyReadonlyArray<string>
	/** Where its lost facts are read at the fields a candidate binds (query.ts StoredAt): its table, where a derived
	 * relation of the schema names it, at its unit's fields. */
	readonly table: StoredAt
	/** The ordinary and closed relations of the schema and the stored derived relations of the levels below its own. */
	readonly known: ReadonlyMap<string, TheoryRelation>
	readonly env: LiveEnv
	/**
	 * What its delta rules prove a cover by (analysis/theory/query.ts Proofs), given the relations a probe of its reads
	 * (CoverFacts `probed`), its holders (`proofsIn`), so a rule reads no occurrence a sibling of its arm covers (a closed
	 * parent's rows beside the children that pin it), every fact through it one the sibling's rule reads: the schema's
	 * containments and keys at its upkeep (analysis/theory/theory.ts); none at its admission (analysis/schema.ts), which
	 * reads no region facts, so a definition only a cover keeps checked is admitted by its unit, never by its delta form.
	 */
	readonly proofs: (probed: CoverFacts["probed"]) => Proofs
	readonly loc: SourceLoc
}

/**
 * How a stored relation's upkeep's cost is bounded, as its admission decides it (analysis/derived/storage.ts boundOf):
 * `unit`, by its unit, its unit's key, a root, a key at every read, or a founding write; `counted`, by its count's form
 * (`countedOf`), each written row moving one group's count by one; or `delta`, by its delta form, checked or monotone
 * over closed relations (`deltaBoundOf`), whatever its unit's width, which its upkeep then takes.
 */
export type UpkeepBound = "unit" | "counted" | "delta"

/** What a stored relation's upkeep is built from (`upkeepOf`). */
export interface UpkeepInput extends DeltaInput {
	/** The stored relation, as admission stores it. */
	readonly relation: StoredDerivedRelation
	/** Whether its declared unit is founded (analysis/theory/frozen.ts foundedAt): sealed, every row of it written by the
	 * one transaction that founds it. */
	readonly founded: boolean
	/** How its admission bounds its upkeep (`UpkeepBound`): by its unit's key; by its count's form (`countedOf`), which
	 * its definition must then be; or by its delta form (`deltaBoundOf`), checked or monotone over closed relations, which
	 * its class must then be. */
	readonly bound: UpkeepBound
	/** That query with each bare literal its heads deliver typed at its table's column (leaves.ts typedHeads), admitted
	 * at the same stored unit and walked once (unit.ts Admitted). */
	readonly typed: Admitted
	readonly facts: RegionFacts
}

/** Both sides of a holder's writes, each of which a checked form reads: what a write adds and what it removes. */
const bothSides: NonEmptyReadonlyArray<ProbeSide> = ["added", "removed"]

/** The upkeep of a stored relation (see the header), its form its class's (`classOf`). */
export const upkeepOf = (u: UpkeepInput): StoredUpkeep => {
	if (u.bound === "counted") {
		const shape = countedOf(u.typed.definition, u.known, relationKeyNames(u.relation))
		if (shape === undefined) {
			defect(`stored relation ${u.name}, admitted for its count's form, a count`)
		}
		return countedUpkeep(u, shape)
	}
	const c = classOf(u)
	if (u.bound === "delta" && c.kind !== "checked" && c.kind !== "monotone") {
		defect(`stored relation ${u.name}, admitted for its delta form, a delta class`)
	}
	switch (c.kind) {
		case "founded":
			return storedUpkeep(u.name, u.typed, u.facts, u.loc, "founded")
		case "other":
			return storedUpkeep(u.name, u.typed, u.facts, u.loc, "unit")
		case "checked": {
			const gained = gainedQuery(u, c.arms, bothSides)
			const [first, ...rest] = c.lost.rules
			return first === undefined
				? deltaUpkeep(u, gained, { kind: "closed" }, [])
				: deltaUpkeep(
						u,
						gained,
						{ kind: "checked", query: lostQuery(c.arms, u.heading, [first, ...rest], u.loc) },
						c.lost.touched
					)
		}
		case "monotone": {
			const gained = gainedQuery(u, c.arms, ["added"])
			if (heldBy(u, c.arms).every((r) => closedIn(u, r))) {
				return deltaUpkeep(u, gained, { kind: "closed" }, [])
			}
			const removed = unitForm(u.typed, u.facts, u.loc, "negative")
			return deltaUpkeep(u, gained, removed.form, removed.sides)
		}
	}
}

/**
 * Whether a served write changes rows of `relation` the stored relation reads, one of `known`: an ordinary relation's,
 * or a stored derived relation's its upkeep keeps at each COMMIT; never a closed relation's, nor a stored relation's
 * frozen at the installation (ir/unit.ts FrozenUnit), whose rows no COMMIT changes, nor a relation's it reads by
 * reference (ir/unit.ts StoredUnit `references`), whose rows at the keys its units name no write changes once a unit
 * names them. No delta rule reads the writes of a relation no write changes.
 */
const holderIn = (u: DeltaInput, relation: string): boolean => {
	if (u.admitted.stored.references.includes(relation)) {
		return false
	}
	const r = defined(
		u.known.get(relation),
		`a relation stored relation ${u.name} reads, ${relation}, known`
	)
	switch (r.kind) {
		case "relation":
			return true
		case "closed":
			return false
		case "stored":
			switch (r.unit.kind) {
				case "unit":
					return true
				case "installation":
					return false
			}
	}
}

/**
 * What the upkeep's delta rules prove a cover by (DeltaInput `proofs`): a sibling covers only where a rule of the upkeep
 * reads its writes, a holder (`holderIn`), so a relation it reads by reference covers no holder, whose gains then no
 * rule would read (metis's blueprint level: a compile's picked rows read by reference covering the compile).
 */
const proofsIn = (u: DeltaInput): Proofs => u.proofs((relation) => holderIn(u, relation))

/** The field `field` of `relation` is, one of `known`, which types each computed equality a delta rule states solved. */
const fieldIn =
	(u: DeltaInput) =>
	(relation: string, field: string): FieldDesc | undefined =>
		u.known.get(relation)?.fields.find((f) => f.name === field)?.desc

/**
 * Whether `relation` is a closed holder of the stored relation's definition (query.ts isClosedRelation), whose rows no
 * served write removes, so no rule of its upkeep reads its side of what a write removes.
 */
const closedIn = (u: DeltaInput, relation: string): boolean =>
	isClosedRelation((name) => u.known.get(name), relation)

/** The sides of `relation`'s writes the upkeep's rules read: what a write adds, and, where it is mutable, what it removes. */
const sidesOf = (
	u: DeltaInput,
	relation: string,
	sides: NonEmptyReadonlyArray<ProbeSide>
): ReadonlyArray<ProbeSide> => sides.filter((side) => side === "added" || !closedIn(u, relation))

/**
 * The rules of one part of a delta form, each over a holder's side, and the sides they read (`touched`), each with the
 * fields its rules' region binds of the holder.
 */
interface DeltaRules {
	readonly rules: ReadonlyArray<InferredRule>
	readonly touched: ReadonlyArray<RegionSide>
}

/** The gained part of a delta form (`gainedQuery`): its one query, and the sides its rules read (DeltaRules `touched`). */
interface GainedRules {
	readonly query: InferredQuery
	readonly touched: ReadonlyArray<RegionSide>
}

/**
 * The upkeep of a stored relation by its delta form, `gained` and `lost`, its reads every holder's at both polarities,
 * and the sides of each holder its rules read (`touched`, and a unit form's lost region's), each with the columns every
 * read of the holder binds.
 */
const deltaUpkeep = (
	u: UpkeepInput,
	gained: GainedRules,
	lost: CheckedLoss | UnitForm | ClosedLoss,
	lostSides: ReadonlyArray<RegionSide>
): StoredUpkeep => {
	const { reads, sides, lineage } = capturedSides(u, [...gained.touched, ...lostSides])
	return Object.freeze({
		relation: u.name,
		stored: u.admitted.stored,
		reads,
		withdrawing: lossSides(lostSides),
		lineage,
		sides,
		form: Object.freeze({ kind: "delta", gained: gained.query, lost }),
		loc: u.loc
	})
}

/**
 * The sides of its holders' writes a delta form withdraws facts by (StoredUpkeep `withdrawing`), each once: its loss's
 * own, a checked form's lost rules' sides (`lostRules`, each where its lost facts are some), a monotone form's removed
 * rows of its mutable holders (unit.ts unitForm, its region's sides), none for a closed loss (ClosedLoss), whose
 * definition no served write makes lose a fact.
 */
const lossSides = (lost: ReadonlyArray<RegionSide>): ReadonlyArray<HolderSide> => {
	const seen = new TupleSet<readonly [string, ProbeSide]>()
	return lost.flatMap((s): ReadonlyArray<HolderSide> => {
		if (seen.has([s.relation, s.side])) {
			return []
		}
		seen.add([s.relation, s.side])
		return [{ relation: s.relation, side: s.side }]
	})
}

/**
 * The reads of a stored relation's holders at both polarities (unit.ts holderReads), the sides of its holders' writes
 * that can withdraw a row of it at each read's own polarity (unit.ts withdrawingOf), what a counted form's moved count
 * withdraws by, the sides `touched` of them its upkeep's rules read, each once, with the columns every read of its
 * holder binds (StoredUpkeep `sides`), and its holders' fields that hold its own (StoredUpkeep `lineage`).
 */
const capturedSides = (
	u: UpkeepInput,
	touched: ReadonlyArray<RegionSide>
): Pick<StoredUpkeep, "reads" | "withdrawing" | "lineage" | "sides"> => {
	const { reads, withdrawing, lineage } = holderReads(u.typed)
	const columnsOf = (relation: string): ReadonlyArray<string> =>
		[...new Set(reads.flatMap((r) => (r.relation === relation ? r.columns : [])))].toSorted(
			compareStrings
		)
	const seen = new TupleSet<ReadonlyArray<string>>()
	const sides: Array<RegionSide> = []
	for (const t of touched) {
		if (seen.has([t.relation, t.side])) {
			continue
		}
		seen.add([t.relation, t.side])
		const [first, ...rest] = columnsOf(t.relation)
		sides.push({
			relation: t.relation,
			side: t.side,
			columns: first === undefined ? t.columns : [first, ...rest]
		})
	}
	return { reads, withdrawing, lineage, sides }
}

/**
 * The class of a stored relation's definition (see the header), read live under its environment: founded where its
 * declared unit is sealed, whose founding write's delta is the whole unit, which a unit form derives once where a delta
 * form would derive each fact again from each occurrence's rows; else checked where its delta class is
 * (`deltaClassOf`); monotone where its arms match relations alone and negate none; any other where an arm folds or reads
 * a definition of several rules, or where the probes cannot read it as arms at all (a recursion, an attachment, an order
 * and take), which liveArms refuses.
 */
const classOf = (u: UpkeepInput): UpkeepClass => {
	if (u.founded) {
		return { kind: "founded" }
	}
	const c = deltaClassOf(u)
	switch (c.kind) {
		case "checked":
			return c
		case "unchecked":
			return c.arms.every((arm) => arm.negated.length === 0)
				? { kind: "monotone", arms: c.arms }
				: { kind: "other" }
		case "unread":
			return { kind: "other" }
	}
}

/**
 * The delta class of `d`'s definition (DeltaClass): checked where its live arms (query.ts liveArms) match relations
 * alone and negate relations alone, every rule of its definition is reached from its head by keys or seeks
 * (`unreachedRule`), and every candidate of a fact it loses binds the fact's whole heading or is read from its table at
 * more than its unit's fields (query.ts lostFacts); the first condition it lacks otherwise. A checked form's upkeep costs
 * what its delta does at any width of its unit: it reads each fact a write gains from the rows the write wrote outward
 * and checks each fact it may withdraw at the fact, one probe of a key or one seek of each relation, and never reads the
 * rest of the unit.
 */
const deltaClassOf = (d: DeltaInput): DeltaClass => {
	const read = catchRefusal(() => liveArms(d.name, d.admitted.definition, d.env))
	if (!read.ok) {
		return { kind: "unread", why: { reason: "arms", refusal: read.error.reason } }
	}
	const arms = read.value
	const query = arms.flatMap((arm) => arm.matches.flatMap((m) => (m.kind === "stored" ? [] : [m])))
	if (query.length > 0) {
		return {
			kind: "unread",
			why: { reason: "match" }
		}
	}
	const negatedQuery = arms.some((arm) => arm.negated.some((n) => n.source.kind !== "relation"))
	if (negatedQuery) {
		return {
			kind: "unchecked",
			arms,
			why: { reason: "negation" }
		}
	}
	const unreached = unreachedRule(d)
	if (unreached !== undefined) {
		return { kind: "unchecked", arms, why: { reason: "unreached", unreached } }
	}
	const lost = lostRules(d, arms)
	return lost === undefined
		? {
				kind: "unchecked",
				arms,
				why: { reason: "loss" }
			}
		: { kind: "checked", arms, lost }
}

/**
 * How a definition's delta form bounds its upkeep where its unit bounds none (analysis/derived/storage.ts boundOf):
 * `checked`, its delta class checked (`deltaClassOf`), each fact a write gains read from the rows it wrote outward and
 * each fact it may withdraw checked at the fact, by probes of keys; `monotone`, its arms joining relations alone and
 * negating none, every relation they hold an ordinary one no served write updates or deletes, closed, so a served write
 * gains facts alone, each read from the rows it wrote outward, and only a migration's data step removes a row, whose
 * bracket makes the table its definition's rows again (physical/ddl/recheck.ts, the form's loss ClosedLoss); or
 * `unbounded`, with why its delta form is no checked one. Either bound costs what a served write's delta does at any
 * width of its unit: ledger's TestSnapshot, each response snapshot of a sitting's item session at the learner, whose
 * sittings and item sessions are keyed apart, is checked, a removed snapshot's stage read from its table at the
 * snapshot; each snapshot of an enrolled learner, the enrolment matched first, whose removal's candidate is the learner
 * alone, is monotone over closed relations.
 */
export type DeltaBound =
	| { readonly kind: "checked" }
	| { readonly kind: "monotone" }
	| { readonly kind: "unbounded"; readonly why: UncheckedDelta }

/** How `d`'s delta form bounds its upkeep (`DeltaBound`). */
export const deltaBoundOf = (d: DeltaInput): DeltaBound => {
	const c = deltaClassOf(d)
	switch (c.kind) {
		case "checked":
			return { kind: "checked" }
		case "unchecked": {
			if (c.arms.some((arm) => arm.negated.length > 0)) {
				return { kind: "unbounded", why: c.why }
			}
			const open = heldBy(d, c.arms).find((r) => {
				const held = d.known.get(r)
				return held?.kind !== "relation" || held.mutable
			})
			return open === undefined
				? { kind: "monotone" }
				: {
						kind: "unbounded",
						why: { reason: "open", relation: open }
					}
		}
		case "unread":
			return { kind: "unbounded", why: c.why }
	}
}

/**
 * Why some rule of the stored relation's definition is not reached from its head by keys, none where every one is: each
 * rule an outermost rule of it whose every occurrence of a holder its closure from its head's variables reaches by a key
 * (analysis/theory/unit.ts ruleClosures, StepBy `key`): one probe of a key of each, its fields bound by the head, by a
 * constant or by an occurrence reached before it, so the definition read at one fact reads at most one row of each
 * occurrence; or by a seek, an existence test of one occurrence at the fields the closure binds, one descent of an index
 * of them (StepBy `seek`), whose rows' changes name the facts they move by a key read of their own: the closure from the
 * seek's bound fields alone binds every variable of the head by keys, so each changed row of it moves the one fact its
 * fields name (`movedByKey`). A step by a successor or a probe reads more than one row's index entry for some fact, and an
 * occurrence the closure does not reach is read across a part of its key. The index each key and seek reads is the index
 * engine's to infer, a missing one an internal compiler error (physical/ddl/rules.ts programRequests).
 */
const unreachedRule = (d: DeltaInput): UnreachedRule | undefined => {
	const outermost = new Set(outermostRules(d.admitted.definition.stage))
	for (const { rule, close } of ruleClosures(d.admitted)) {
		if (!outermost.has(rule)) {
			return { kind: "imported" }
		}
		const head = Object.values(rule.head).flatMap((h) => (h.kind === "var" ? [h.var] : []))
		const closure = close(new Set(head))
		const [left] = closure.unreached
		if (left !== undefined) {
			return { kind: "unkeyed", relation: left.relation }
		}
		for (const step of closure.steps) {
			switch (step.by) {
				case "key":
					break
				case "seek": {
					const moved = movedByKey(step.read, closure.keyed, head, close)
					if (moved !== undefined) {
						return moved
					}
					break
				}
				case "successor":
				case "probe":
					return { kind: "step", relation: step.read.relation, by: step.by }
			}
		}
	}
	return undefined
}

/**
 * Why a change of the rows a seek reads, `read` at the fields `keyed` binds, moves no one fact its fields name, none
 * where it does (`unreachedRule`): the closure from those fields alone, the rule's `close`, binds every variable of the
 * rule's `head` by keys, so a changed row of it names its one fact by a key read; where it binds some head variable by
 * no key, a changed row moves every fact of the rows that variable ranges over.
 */
const movedByKey = (
	read: RegionRead,
	keyed: ReadonlySet<string>,
	head: ReadonlyArray<string>,
	close: (start: ReadonlySet<string>) => RuleClosure
): UnreachedRule | undefined => {
	const at = Object.entries(read.bound).filter(([, v]) => keyed.has(v))
	const back = close(new Set(at.map(([, v]) => v)))
	const missing = head.find((v) => !back.keyed.has(v))
	return missing === undefined
		? undefined
		: { kind: "seek", relation: read.relation, at: at.map(([f]) => f), variable: missing }
}

/** The rules of a query's outermost stages: its rules, a union's input's and arms, a name's input's. */
const outermostRules = (stage: InferredStage): ReadonlyArray<InferredRule> => {
	switch (stage.kind) {
		case "rules":
			return stage.arms
		case "union":
			return [...outermostRules(stage.input), ...stage.arms]
		case "named":
			return outermostRules(stage.input)
		case "recursive":
		case "attach":
		case "order":
		case "take":
		case "approx":
			return []
	}
}

/**
 * The lost rules of a checked form (CheckedLoss): for each holder its arms read, a positive match's or a negation's, and
 * each side of its writes, a closed holder's added rows alone (`sidesOf`), the facts that write withdraws (query.ts
 * lostFacts), each computed equality stated solved (`withSolved`); undefined where a candidate leaves a field of the
 * heading free. None where every holder is closed and none is negated, the loss a closed form's (ClosedLoss).
 */
const lostRules = (u: DeltaInput, arms: NonEmptyReadonlyArray<LiveArm>): DeltaRules | undefined => {
	const heading = u.heading
	const proofs = proofsIn(u)
	const rules: Array<InferredRule> = []
	const touched: Array<RegionSide> = []
	for (const r of heldBy(u, arms)) {
		for (const side of sidesOf(u, r, bothSides)) {
			const lost = lostFacts(arms, r, side, heading, u.table, u.loc, proofs)
			if (lost === undefined) {
				return undefined
			}
			if (isNonEmpty(lost)) {
				touched.push({ relation: r, side, columns: heading })
			}
			appendAll(
				rules,
				lost.map((rule) => withSolved(rule, u))
			)
		}
	}
	return { rules, touched }
}

/**
 * The facts a delta form gains (DeltaForm `gained`): for each holder its arms read and each of `sides` its writes have,
 * a closed holder's added rows alone (`sidesOf`), the facts that write gains (query.ts gainedFacts), no occurrence a
 * sibling covers among them, each computed equality stated solved (`withSolved`). A monotone form's are the added
 * side's alone, a removal gaining none of its facts.
 */
const gainedQuery = (
	u: UpkeepInput,
	arms: NonEmptyReadonlyArray<LiveArm>,
	sides: NonEmptyReadonlyArray<ProbeSide>
): GainedRules => {
	const touched: Array<RegionSide> = []
	const proofs = proofsIn(u)
	const rules = heldBy(u, arms).flatMap((r) =>
		sidesOf(u, r, sides).flatMap((side) => {
			const gained = gainedFacts(arms, r, side, u.loc, proofs)
			if (isNonEmpty(gained)) {
				touched.push({ relation: r, side, columns: u.heading })
			}
			return gained.map((rule) => withSolved(rule, u))
		})
	)
	const [first, ...rest] = rules
	if (first === undefined) {
		defect(`the gained rules of stored relation ${u.name}, one for each holder no sibling covers`)
	}
	return { touched, query: sharedCalls([first, ...rest], u.loc) }
}

/** The holders `arms` read (`holderIn`), a match's relation or a negated one's, each once, in name order. */
const heldBy = (u: DeltaInput, arms: NonEmptyReadonlyArray<LiveArm>): ReadonlyArray<string> =>
	[
		...new Set(
			arms.flatMap((arm) => [
				...arm.matches.flatMap((m) => (m.kind === "stored" ? [m.relation] : [])),
				...arm.negated.flatMap((n) => (n.source.kind === "relation" ? [n.source.name] : []))
			])
		)
	]
		.filter((r) => holderIn(u, r))
		.toSorted(compareStrings)

/**
 * `rule`, a delta rule over the rows a write wrote, with each computed equality of its conditions stated solved for the
 * variable those rows leave free where the equality is injective in it (analysis/theory/unit.ts solvedConjuncts), in that
 * variable's own type, its field's by its origin (`fieldIn`): `k = next.k - 1` beside `next.k = k + 1`, so navigation
 * reads k's relation by the key k completes, one probe, where the equality alone left the relation read across the unit
 * and filtered (SittingOrder's suspension of a candidate session, from the next session's visit). The rows its first
 * match, the delta's, binds are bound, and each relation of `u`'s known ones it matches reached by a key binds its
 * variables beside the equalities, one closure (solvedConjuncts), so an equality over a variable a key binds is solved
 * too.
 */
const withSolved = (rule: InferredRule, u: DeltaInput): InferredRule => {
	const fieldOf = fieldIn(u)
	const [delta] = rule.matches
	const bound = new Set(
		Object.values(delta?.bindings ?? {}).flatMap((e) => (e.kind === "var" ? [e.var] : []))
	)
	const origins = new Map(rule.vars.map((v) => [v.id, v.origin] as const))
	const fieldOfVar = (x: string): FieldDesc | undefined => {
		const origin = origins.get(x)
		return origin === undefined ? undefined : fieldOf(origin.relation, origin.field)
	}
	return { ...rule, where: [...rule.where, ...solvedConjuncts(rule, bound, fieldOfVar, u.known)] }
}

/**
 * A stored count (see the header's `counted`), as its definition states it (`countedOf`): each group of `holder`'s rows,
 * its count at `count`; and, where the definition states one, the arm of zero at each group of another relation's rows
 * that `holder` holds no row at (`ZeroArm`). Its arms partition its groups: the count's arm derives a group exactly
 * where `holder` holds a row of it, the zero arm exactly where it holds none, so each fact is, at its group, the number
 * of `holder`'s rows there, zero included, and each row a write adds or removes is one fact of the count's body, at one
 * group, which it moves by one.
 */
export interface CountedShape {
	/** The head field its count stands at. */
	readonly count: string
	/** The head fields of its groups, in head order, each a field of `holder` the count's rule binds to a variable of
	 * its own. */
	readonly groups: NonEmptyReadonlyArray<string>
	/** The count's rule: one match of `holder`, every field it binds bound to a variable no other binds, no condition
	 * stated, its head its groups' variables and the count. */
	readonly counting: InferredRule
	readonly holder: string
	/** The arm that derives each group of none of the holder's rows at zero (ZeroArm), or `nonzero` where none does, so
	 * the count derives its nonzero groups alone. */
	readonly zero: ZeroArm | "nonzero"
}

/**
 * The arm of a count's zero (CountedShape `zero`), qti-pie's `Pull where not PullTest at (store, source)`: one match of
 * `relation` binding each group's variable once, at fields that hold a key of it, so a group holds at most one of its
 * rows, and each other field it binds to a variable no other binds; one condition, that the count's holder holds no row
 * at the group, at exactly the fields the count's rule groups by, which negates the count's body there; and its head
 * its groups' variables and the count's literal zero, `count`. So it derives the groups the count derives none of.
 */
export interface ZeroArm {
	readonly rule: InferredRule
	readonly relation: string
	readonly count: Extract<InferredHead, { readonly kind: "literal" }>
}

/** The variable `e` is, none where it is any other term. */
const varOf = (e: InferredExpr | InferredHead): string | undefined =>
	e.kind === "var" ? e.var : undefined

/** The variable the term at `field` of `terms` is (varOf), none where it holds no term there or another. */
const varAt = (
	terms: Readonly<Record<string, InferredExpr | InferredHead>>,
	field: string
): string | undefined => {
	const term = terms[field]
	return term?.kind === "var" ? term.var : undefined
}

/**
 * Whether `h`, a head term, reads no variable and folds nothing: a literal or a term of literals and parameters, one
 * value for every fact, a group the head fixes.
 */
const fixedTerm = (h: InferredHead): boolean =>
	h.kind !== "aggregate" && h.kind !== "producer" && varsOf(h, new Set()).size === 0

/** Whether `terms` are each a variable (varOf), each one no other is. */
const distinctVars = (terms: ReadonlyArray<InferredExpr | InferredHead>): boolean =>
	new Set(terms.flatMap((t) => (t.kind === "var" ? [t.var] : []))).size === terms.length

/** Whether `relation` is one whose rows a write changes, an ordinary relation or a stored one, its deltas captured. */
const heldRelation = (known: ReadonlyMap<string, TheoryRelation>, relation: string): boolean => {
	const r = known.get(relation)
	return r?.kind === "relation" || r?.kind === "stored"
}

/**
 * The count `definition` states (CountedShape), none where it states another: one rules stage of the count's rule and
 * at most one other, its zero arm (`zeroOf`). The count's rule matches one relation whose rows a write changes, binding
 * its fields to any terms, a constant or a variable twice a filter of the rows it counts, and its conditions read no
 * relation, so a row's being counted is a fact of the row alone, which a delta rule reads at the row: its head the
 * count and, for each other field, a variable a field of the match binds, or a term of no variable, a group every fact
 * holds alike; and its groups hold one of `keys`, the keys its rows are proven to have
 * (analysis/derived/analyze.ts DerivedDefinition `read`; a zero arm's by the separation of its arms, ir/keys.ts
 * AbsentSeparation), so each group is one fact. So each of its body's facts is one row of that relation, its group the
 * row's fields at the head's variables, and a row a write adds or removes moves its group's count by one, at the one
 * fact of its group.
 */
export const countedOf = (
	definition: InferredQuery,
	known: ReadonlyMap<string, TheoryRelation>,
	keys: ReadonlyArray<ReadonlyArray<string>>
): CountedShape | undefined => {
	const stage = definition.stage
	if (stage.kind !== "rules" || stage.arms.length > 2) {
		return undefined
	}
	const [rule, ...counted] = stage.arms.filter((r) =>
		Object.values(r.head).some((h) => h.kind === "aggregate")
	)
	const [match, ...matches] = rule?.matches ?? []
	if (
		rule === undefined ||
		counted.length > 0 ||
		match?.source.kind !== "relation" ||
		!heldRelation(known, match.source.name) ||
		matches.length > 0 ||
		rule.where.some(readsRelation) ||
		rule.interiors.length > 0 ||
		rule.attach.length > 0
	) {
		return undefined
	}
	const head = Object.entries(rule.head)
	const counts = head.flatMap(([f, h]) => (h.kind === "aggregate" && h.fn === "count" ? [f] : []))
	const [count, ...more] = counts
	const groups = head.flatMap(([f, h]) => (h.kind === "aggregate" ? [] : [f]))
	/** Each group's variable, none for a group the head fixes to a term of no variable, a literal. */
	const groupVars = head.flatMap(([, h]) => {
		const x = varOf(h)
		return x === undefined ? [] : [x]
	})
	const fixed = head.filter(([, h]) => h.kind !== "aggregate" && h.kind !== "var" && fixedTerm(h))
	const bound = Object.values(match.bindings).flatMap((e) => {
		const x = varOf(e)
		return x === undefined ? [] : [x]
	})
	if (
		count === undefined ||
		more.length > 0 ||
		counts.length + groups.length !== head.length ||
		groupVars.length + fixed.length !== groups.length ||
		!isNonEmpty(groups) ||
		new Set(groupVars).size !== groupVars.length ||
		!groupVars.every((x) => bound.includes(x)) ||
		!keys.some((k) => k.every((f) => groups.includes(f)))
	) {
		return undefined
	}
	const shape = { count, groups, counting: rule, holder: match.source.name }
	const [other] = stage.arms.filter((r) => r !== rule)
	if (other === undefined) {
		return { ...shape, zero: "nonzero" }
	}
	const zero = zeroOf(other, shape, known)
	return zero === undefined ? undefined : { ...shape, zero }
}

/**
 * The zero arm `rule` is beside the count `shape` (ZeroArm), none where it is any other: its negation the count's body
 * exactly, so the count's rule binds each field to a variable no other binds and states no condition.
 */
const zeroOf = (
	rule: InferredRule,
	shape: Omit<CountedShape, "zero">,
	known: ReadonlyMap<string, TheoryRelation>
): ZeroArm | undefined => {
	const [match, ...matches] = rule.matches
	const [negation, ...conditions] = rule.where
	const zero = rule.head[shape.count]
	const r = match?.source.kind === "relation" ? known.get(match.source.name) : undefined
	if (
		match?.source.kind !== "relation" ||
		r === undefined ||
		!heldRelation(known, match.source.name) ||
		matches.length > 0 ||
		rule.interiors.length > 0 ||
		rule.attach.length > 0 ||
		negation?.kind !== "absent" ||
		negation.source.kind !== "relation" ||
		negation.source.name !== shape.holder ||
		conditions.length > 0 ||
		zero?.kind !== "literal" ||
		(zero.value !== 0n && zero.value !== 0) ||
		Object.keys(rule.head).length !== shape.groups.length + 1
	) {
		return undefined
	}
	/** Each group's variable in the zero arm, by the group's field. */
	const zeroVar = new Map(shape.groups.map((g) => [g, varAt(rule.head, g)] as const))
	const bound = Object.entries(match.bindings).map(([f, e]) => [f, varOf(e)] as const)
	const zeroVars = new Set(zeroVar.values())
	const atGroups = new Set(bound.flatMap(([f, x]) => (zeroVars.has(x) ? [f] : [])))
	/** The count's body at the group: each field of the holder the count's rule binds to a group's variable, at the zero
	 * arm's variable of that group, and no other field. */
	const countingAt = new Map(
		Object.entries(shape.counting.matches[0]?.bindings ?? {}).flatMap(([f, e]) => {
			const g = shape.groups.find((h) => varAt(shape.counting.head, h) === varOf(e))
			return g === undefined ? [] : [[f, zeroVar.get(g)] as const]
		})
	)
	const negated = Object.entries(negation.bindings).map(([f, e]) => [f, varOf(e)] as const)
	return shape.counting.where.length > 0 ||
		!distinctVars(Object.values(shape.counting.matches[0]?.bindings ?? {})) ||
		!distinctVars(Object.entries(rule.head).flatMap(([f, h]) => (zeroVar.has(f) ? [h] : []))) ||
		!shape.groups.every((g) => Object.hasOwn(rule.head, g)) ||
		!distinctVars(Object.values(match.bindings)) ||
		![...zeroVars].every((x) => bound.some(([, y]) => y === x)) ||
		!relationKeyNames(r).some((key) => key.every((f) => atGroups.has(f))) ||
		negated.length !== countingAt.size ||
		!negated.every(([f, x]) => x !== undefined && countingAt.get(f) === x)
		? undefined
		: { rule, relation: match.source.name, count: zero }
}

/**
 * The form of a stored count's upkeep (see the header's `counted`), each query a rule over a side of what a
 * transaction wrote, read from those rows outward:
 *
 * - `added`, each group's count of the counted relation's rows a write added there, by the count's own rule over the
 *   added rows; `removed`, each group's count of the rows it removed, the same rule over the removed rows, `closed` where
 *   the relation is closed, whose rows no served write removes. The upkeep moves each group's stored count by the
 *   difference, drops each group the difference leaves at zero, and inserts each group it held none of at it;
 * - `zeros`, each group the zero arm gains, at zero: a group of a row its relation's write added, or of a row the
 *   counted relation's write removed where the zero arm's relation holds a row at it, which the removal may have left
 *   at zero; which the upkeep inserts where no group stands, one that stands there holding the counted relation's rows
 *   still: `nonzero` without a zero arm;
 * - `emptied`, each group the zero arm loses, a group of a row its relation's write removed where that relation holds
 *   no row at it as the transaction leaves it, whose stored row the upkeep deletes where its count is zero: `nonzero` without
 *   a zero arm, `closed` where no write removes a row of its relation. A group the count's removal leaves at zero is never one
 *   the upkeep finds here: its count moved, it is dropped, and put back at zero by `zeros` alone.
 *
 * The counts are its fields `count` and `groups`, which hold a key of its rows.
 */
export interface CountedForm {
	readonly kind: "counted"
	readonly count: string
	readonly groups: NonEmptyReadonlyArray<string>
	readonly added: InferredQuery
	readonly removed: InferredQuery | "closed"
	readonly zeros: InferredQuery | "nonzero"
	readonly emptied: InferredQuery | "nonzero" | "closed"
}

/**
 * `rule`, whose one match reads `relation` of fields `fields`, over the rows a write wrote of it on `side`, each field
 * the match leaves unbound bound to a variable of its own (`delta.<field>`): a delta's rows are keyed by their whole
 * heading, so a count over them reads each by every field, one row of `relation` each.
 */
const overSide = (
	rule: InferredRule,
	relation: string,
	fields: ReadonlyArray<string>,
	side: ProbeSide
): InferredRule => {
	const [match] = rule.matches
	const free = fields.filter((f) => match?.bindings[f] === undefined)
	return {
		...rule,
		vars: [
			...rule.vars,
			...free.map((f) => ({ id: `delta.${f}`, origin: { relation, field: f }, loc: rule.loc }))
		],
		matches: rule.matches.map((m) => ({
			...m,
			source: { kind: "delta", side, relation },
			bindings: {
				...m.bindings,
				...Object.fromEntries(free.map((f) => [f, { kind: "var", var: `delta.${f}` }] as const))
			}
		}))
	}
}

/** `rule` with its head its groups' fields alone, and its conditions `where`. */
const atGroupsOf = (
	rule: InferredRule,
	groups: NonEmptyReadonlyArray<string>,
	where: ReadonlyArray<InferredExpr>
): InferredRule => ({
	...rule,
	head: Object.fromEntries(
		groups.flatMap((g) => {
			const h = rule.head[g]
			return h === undefined ? [] : [[g, h] as const]
		})
	),
	where
})

/**
 * The upkeep of a stored count of shape `shape` (CountedForm), its sides each side of the counted relation and of the
 * zero arm's relation its queries read, at every field: what a write adds of each, and what it removes of each that
 * is not closed. The judge reads a removed side beside its added one as the rows the transaction found and left absent
 * (physical/ddl/deltas.ts nettedRemoved), every field of each side read, so a row it put and removed again, or removed
 * and put back, moves no count.
 */
const countedUpkeep = (u: UpkeepInput, shape: CountedShape): StoredUpkeep => {
	const { counting, holder, zero, groups } = shape
	/** The fields of `relation`, every one its rules over its sides bind. */
	const fieldsOf = (relation: string): NonEmptyReadonlyArray<string> => {
		const [first, ...rest] = (u.known.get(relation)?.fields ?? []).map((f) => f.name)
		if (first === undefined) {
			defect(`the fields of ${relation}, which stored count ${u.name} reads`)
		}
		return [first, ...rest]
	}
	const removes = (relation: string): boolean => !closedIn(u, relation)
	const over = (rule: InferredRule, relation: string, side: ProbeSide): InferredRule =>
		overSide(rule, relation, fieldsOf(relation), side)
	/** The zero arm's relation holding a row at the group the count's rule's head names, in that rule's variables. */
	const zeroHeld = (z: ZeroArm): InferredExpr => {
		const groupOf = new Map(
			groups.map((g) => [varAt(z.rule.head, g), varAt(counting.head, g)] as const)
		)
		return {
			kind: "exists",
			source: { kind: "relation", name: z.relation },
			bindings: Object.fromEntries(
				Object.entries(z.rule.matches[0]?.bindings ?? {}).flatMap(([f, e]) => {
					const x = groupOf.get(varOf(e))
					return x === undefined ? [] : [[f, { kind: "var", var: x }] as const]
				})
			)
		}
	}
	/** The zero arm's gains: each group of a row its relation's write added, and, where the counted relation is open,
	 * each group of a row its write removed where the zero arm's relation holds a row, at zero. */
	const gained = (z: ZeroArm): NonEmptyReadonlyArray<InferredRule> => [
		{ ...over(z.rule, z.relation, "added"), where: [] },
		...(removes(holder)
			? [
					{
						...over(counting, holder, "removed"),
						head: { ...counting.head, [shape.count]: z.count },
						where: [zeroHeld(z)]
					}
				]
			: [])
	]
	/** The zero arm's losses: each group of a row its relation's write removed where it holds no row as the transaction
	 * leaves it. */
	const lost = (z: ZeroArm): InferredRule =>
		atGroupsOf(over(z.rule, z.relation, "removed"), groups, [
			{
				kind: "absent",
				source: { kind: "relation", name: z.relation },
				bindings: z.rule.matches[0]?.bindings ?? {}
			}
		])
	const writtenSides = (relation: string): ReadonlyArray<RegionSide> => [
		{ relation, side: "added", columns: fieldsOf(relation) },
		...(removes(relation)
			? [{ relation, side: "removed", columns: fieldsOf(relation) } as const]
			: [])
	]
	const { reads, withdrawing, lineage, sides } = capturedSides(u, [
		...writtenSides(holder),
		...(zero === "nonzero" ? [] : writtenSides(zero.relation))
	])
	const form: CountedForm = Object.freeze({
		kind: "counted",
		count: shape.count,
		groups,
		added: queryOf([over(counting, holder, "added")], u.loc),
		removed: removes(holder) ? queryOf([over(counting, holder, "removed")], u.loc) : "closed",
		zeros: zero === "nonzero" ? zero : queryOf(gained(zero), u.loc),
		emptied:
			zero === "nonzero" ? zero : removes(zero.relation) ? queryOf([lost(zero)], u.loc) : "closed"
	})
	return Object.freeze({
		relation: u.name,
		stored: u.admitted.stored,
		reads,
		withdrawing,
		lineage,
		sides,
		form,
		loc: u.loc
	})
}

/**
 * The stratum of each stored relation's upkeep at COMMIT (physical/ddl/rules.ts, the judge's phase A), by its name, of
 * `upkeeps` in the order the theory admits them, each read before its readers: 0 where it reads no stored relation, else
 * one past the stratum of each stored relation it reads, a holder or one it reads by reference (ir/unit.ts StoredUnit
 * `references`), so it runs after theirs and reads their tables as the COMMIT leaves them. A definition reads only the
 * levels below its own, so no stratum waits on itself. The judge runs its strata in this order and the lock order ranks
 * the counts' locks by it (analysis/isolation/borrows.ts installationOrder), so every transaction takes them in one order.
 */
export const upkeepStrata = (
	upkeeps: ReadonlyArray<{
		readonly relation: string
		readonly reads: ReadonlyArray<{ readonly relation: string }>
		readonly stored: { readonly references: ReadonlyArray<string> }
	}>
): ReadonlyMap<string, number> => {
	const stratumOf = new Map<string, number>()
	for (const u of upkeeps) {
		const below = [...u.reads.map((r) => r.relation), ...u.stored.references].flatMap((relation) => {
			const at = stratumOf.get(relation)
			return at === undefined ? [] : [at + 1]
		})
		stratumOf.set(
			u.relation,
			below.reduce((most, at) => Math.max(most, at), 0)
		)
	}
	return stratumOf
}
