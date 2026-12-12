/**
 * Where a derived relation's rows live, inferred by the installation from the schema's dependency structure and never
 * declared by its author: in a table of its own, which grizzle keeps equal to its definition at every COMMIT (the
 * judge's phase A, physical/ddl/rules.ts), or in its definition alone, which every reader reads in its place.
 *
 * A derived relation is stored exactly where the installation can keep it incrementally, its upkeep at a unit a
 * transaction wrote reading only rows that transaction's borrow covers:
 *
 * - its definition is unit-local within one declared unit (analysis/theory/unit.ts storedUnit): every relation it reads
 *   sits in that unit and is joined on its key, every negation correlated at it, every aggregate grouped by it, every
 *   recursion carrying it, so a fact of it is derived from the rows of one unit alone, which every writer of them holds
 *   exclusively, a closed relation's inserts and an open one's updates and deletes alike, and its upkeep there is exact
 *   at READ COMMITTED;
 * - every declared function it calls is immutable throughout, so no change of its rows escapes its unit's writes;
 * - its upkeep costs what the delta that runs it bounds (`deltaBounded`): its unit narrower than its declared unit, its
 *   key wider than the declared unit's, so a write re-derives the stored rows at the keys it touched alone, never the
 *   rest of the unit it borrows, and its definition rooted there (analysis/theory/unit.ts unitRooted), one holder's rows
 *   at the key binding a declared key of every other holder it reads, so the re-derivation reads the root's rows at the
 *   key and one row of each other holder for each, where a holder read at a prefix of the key beside another's rows
 *   would be read whole for each of them at every write (ledger's presentedRanges, each presentation's moments of the
 *   sitting, 180 to 244 pages a call); or its unit's key holding a declared key of every holder it reads, so it reads one
 *   row of each at a key; or its declared unit is
 *   sealed (schema/own.ts OwnedUnit `sealed`), so every row of every holder at a key is written by the one transaction
 *   that founds the key (analysis/theory/frozen.ts foundedAt), and the upkeep runs at that founding write alone, whose
 *   delta is the whole unit; or it counts one relation's rows at its unit, its groups a key of its rows
 *   (analysis/theory/upkeep.ts countedOf, `UpkeepBound` `counted`), so each row a write adds or removes moves one
 *   group's count by one, its upkeep one probe and one write of the stored relation's key at each group a write
 *   touched, where re-deriving the group would count every row of it again (qti-pie's TestTally, each pull's count of
 *   its tests, at every close and late page); or, its unit bounding none of these, its upkeep is a delta form that
 *   bounds it
 *   (analysis/theory/upkeep.ts deltaBoundOf, `UpkeepBound` `delta`): checked, its arms joining and negating relations
 *   alone, every rule reached from its head by keys, so a write reads each fact it gains from the rows it wrote outward
 *   and checks each fact it may withdraw at the fact, by probes of keys; or monotone over closed relations, so a
 *   served write only gains facts, read from the rows it wrote, and a data step's removal re-derives the units it
 *   touched; either whatever the width of its unit, as ledger's TestSnapshot, each response snapshot of a sitting's
 *   item session, stands at the learner, its sittings and item sessions keyed apart;
 * - its table can hold its rows: derived analysis admits its heading and its keys (analysis/derived/analyze.ts);
 * - its rows are no relation's own, projected onto a key of it (`copiedRelation`): such a table would copy the
 *   relation, which every reader reads as cheaply by its key index, its upkeep costing every write for no gain;
 * - and a program the installation serves reaches it (schema/reach.ts ServedReach): a query, a ChangeSet's query, read-back
 *   or bound rows, or a query entry a ChangeSet writes through reads it, or a derived relation one of them reaches reads
 *   it, at any depth (DerivedReaders `served`). A table serves reads; a law over a derived relation is judged on its
 *   definition at the keys a write touched (analysis/theory/query.ts), the keys an upkeep would re-derive it at, so a
 *   table no served read reaches would cost every write its upkeep, its lost facts checked, its rows written and
 *   captured, for a check the judge makes from the definition with none of them (qti-pie's clock relations,
 *   FirstWindow, UnclockedOpen and ten more at every beacon, each kept at 1.4 to 3.6 ms of upkeep against 0.3 to 0.4 ms
 *   for a check judged on its definition). Where laws alone reach it (DerivedReaders `laws`), a table still serves
 *   where its upkeep runs at fewer writes than a law judged on its definition would, or where that law could not be
 *   judged: over a founded or frozen unit, content, whose upkeep runs at the founding write alone, where a law would
 *   derive content again at every served write; a count (UpkeepBound `counted`), whose upkeep moves a group's count by
 *   each row a write adds or removes, where a law would count the group again (qti-pie's CnCount, whose containment
 *   over its aggregate no judge reads inside one unit); and over a relation it reads by reference (ir/unit.ts
 *   StoredUnit `references`), whose writes, a sealed unit's founding, run no upkeep of it, where a law judged on its
 *   definition would be judged there too, joining the reference's rows to rows of units no borrow of that write holds
 *   (qti-pie's StageAtPartEnd, each content node's stage beside a learner's part end). A relation neither reaches is
 *   live with no other reason sought, and an installation that serves no program stores only what its laws need so
 *   (analysis/schema.ts CheckedSchema decides who reaches it before any condition above, `unservedHolding`).
 *
 * A head that hides its unit, which every rule of the definition binds, is no obstacle where the head determines it:
 * each rule matches one relation, the same in every rule, binding the unit at a field of it and one of its keys at
 * fields the head delivers (analysis/theory/unit.ts HiddenUnit), so no two of its facts at one head lie in two units.
 * Its table then holds the definition with its head extended by the unit's fields (unit.ts withUnitHeads), unit-local
 * at them, which its upkeep deletes and writes its rows at, and every reader reads the head's columns alone, each fact
 * once (metis's DashboardEntry, each sitting's number a learner's by Assignment's key on it).
 *
 * Whether the relations it reads are closed decides nothing alone: a definition over closed relations alone that joins
 * rows of two units could lose a fact two writers inserted into the two at once, each blind to the other's, so it is
 * live; one over an open relation inside its unit is kept under the borrow its judge takes; and one whose upkeep
 * re-derives its whole declared unit at every write of it, a learner's whole history at each answer, its delta form no
 * checked one, is live, its readers reading its definition at the keys they bind, with why its delta form is none
 * (core/causes.ts UncheckedDelta). Every other derived relation is live (`LiveReason`). One rule decides it, once, where the checked schema reads its derived relations level by
 * level (analysis/schema.ts CheckedSchema), so a stored relation is one of the relations the levels above it read, and
 * every reader, a query, a rule, an upkeep and a role, reads the one decision.
 */
import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import { mapNonEmpty, type NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import type * as Result from "@bjornpagen/grizzle-text/base/result"
import type { DerivedRelationAnalysis, DerivedSubject } from "#compiler/analysis/derived/analyze.ts"
import { foundedAt, frozenAt } from "#compiler/analysis/theory/frozen.ts"
import { renamedColumns } from "#compiler/analysis/theory/leaves.ts"
import {
	type Admitted,
	countedAdmission,
	type HiddenUnit,
	storedUnit,
	type UnitFacts,
	unitKeyed,
	unitRooted
} from "#compiler/analysis/theory/unit.ts"
import { countedOf, type DeltaBound, type UpkeepBound } from "#compiler/analysis/theory/upkeep.ts"
import type { CallUnfit, LawsNeed, LiveReason, StoredFor } from "#compiler/core/causes.ts"
import type { CompileError } from "#compiler/core/errors.ts"
import type { FieldName } from "#compiler/core/field-name.ts"
import { identifierOf, identity } from "#compiler/core/identity.ts"
import { StoredRelationName } from "#compiler/core/ids.ts"
import { compareStrings } from "#compiler/core/order.ts"
import {
	type InferredQuery,
	type InferredRule,
	leadsWithHeading,
	type QueryDesc
} from "#compiler/ir/desc.ts"
import { lineageDigests } from "#compiler/ir/digest-lineage.ts"
import {
	noDigests,
	relationKeys,
	type LawField,
	type StoredDerivedRelation,
	type TheoryRelation
} from "#compiler/ir/law.ts"
import type { FrozenUnit, StoredHolding } from "#compiler/ir/unit.ts"
import { type Owned, type OwnedStatement, ownedTargetRelations } from "#compiler/schema/own.ts"

/**
 * Where a derived relation's rows live (see the header): `stored`, in its table, with its analysis, the heading and keys
 * a Base over the table reads, and the relation as the theory and every reader above it read it (ir/law.ts
 * StoredDerivedRelation); or `live`, in its definition alone, and why (`LiveReason`).
 */
export type DerivedHolding =
	| {
			readonly kind: "stored"
			readonly analysis: DerivedRelationAnalysis
			readonly relation: StoredDerivedRelation
			/** The query whose rows its table holds, which its fill and upkeep compute: its definition, or that definition
			 * with its head extended by the unit's fields where the head hides them and determines them (see the header). */
			readonly rows: QueryDesc
			/** How its upkeep's cost is bounded (`UpkeepBound`). */
			readonly bound: UpkeepBound
			/** Why it is stored (StoredFor): a served read reaches it, or its laws alone need its table. */
			readonly reason: StoredFor
	  }
	| { readonly kind: "live"; readonly why: LiveReason }

/**
 * Who reaches a derived relation the installation may store (see the header): `served`, a program the installation
 * serves, or a relation the installation recorded stored where a compile of one login reads it from the snapshot; or
 * `laws`, its schema's laws alone, its checks, keys and containments, directly or through derived relations they reach
 * (`lawReached`). One neither reaches is live (`unservedHolding`).
 */
export type DerivedReaders = "served" | "laws"

/** The relations a law of `s` reads as a side: a check's relation, a key's side's and a containment's two sides'; a law
 * over a transition reads a transition of a stored relation, never a derived one, and a containment's target where it
 * is a relation's side. */
const lawSides = (s: OwnedStatement): ReadonlyArray<string> => {
	switch (s.kind) {
		case "check":
			return [s.relation]
		case "key":
			return [s.side.relation]
		case "contained":
			return [s.left.relation, s.right.relation]
		case "family":
		case "tree":
		case "fold":
			return []
		case "transition":
			return ownedTargetRelations(s.law)
		case "unit":
		case "series":
		case "mutable":
		case "race":
			return []
	}
}

/** Every relation of `owned` its laws reach (DerivedReaders `laws`): each a law reads as a side, and each a derived
 * relation they reach reads, at any depth. */
export const lawReached = (owned: Owned): ReadonlySet<string> => {
	const out = new Set(owned.statements.flatMap(({ statement }) => lawSides(statement)))
	for (const name of out) {
		const r = owned.relations[name]
		for (const read of r?.kind === "derived" ? r.reads : []) {
			out.add(read)
		}
	}
	return out
}

/** What a canonical relation's holding is decided over (`derivedHolding`). */
export interface HoldingInput {
	readonly owned: Owned
	readonly subject: DerivedSubject
	/** Who reaches it (DerivedReaders): one laws alone reach is stored only where a law judged on its definition would cost
	 * more or could not be judged. */
	readonly readers: DerivedReaders
	/** Its definition read live: every live derived relation it names read through its definition, every stored one by
	 * its table (analysis/theory/query.ts liveReading). */
	readonly definition: InferredQuery
	/** The ordinary and closed relations of the schema and the stored derived relations of the levels below its own. */
	readonly known: ReadonlyMap<string, TheoryRelation>
	/** The declared unit a relation's rows sit under, an ordinary relation's by the schema's unit statements and a stored
	 * derived relation's by its admission (ir/unit.ts StoredUnit `declared`), which units are sealed, and the containments
	 * the schema states, which a read by reference stands on (analysis/theory/unit.ts UnitFacts). */
	readonly units: UnitFacts
	/** The keys its definition's rows are proven to have (analysis/derived/analyze.ts DerivedDefinition `read`), each
	 * by its fields, which every reader reads it by, stored or live. */
	readonly keys: ReadonlyArray<ReadonlyArray<string>>
	/** Its derived analysis at the fields its head delivers its unit at, none for a relation frozen at the
	 * installation, run only where it is stored otherwise. */
	readonly analyze: (
		unit: ReadonlyArray<FieldName>
	) => Result.Result<DerivedRelationAnalysis, CompileError>
	/** How the delta form of a definition, read live, stored at a unit, bounds its upkeep (analysis/theory/upkeep.ts
	 * deltaBoundOf), over the one delta class its upkeep reads too: read only where its unit bounds no upkeep. */
	readonly deltaBound: (admitted: Admitted) => DeltaBound
	/** Its definition with its head extended by `fields`, each rule of its outermost stages binding them to the variables
	 * of `vars` (analysis/theory/unit.ts withUnitHeads), where its head hides its unit. */
	readonly extended: (
		fields: NonEmptyReadonlyArray<string>,
		vars: ReadonlyArray<NonEmptyReadonlyArray<string>>
	) => ExtendedDefinition
}

/** A definition with its head extended by the unit it hides (HoldingInput `extended`): the extension, read live, and
 * its derived analysis, run only where it is stored otherwise. */
export interface ExtendedDefinition {
	readonly query: QueryDesc
	readonly definition: InferredQuery
	readonly analyze: (
		unit: ReadonlyArray<FieldName>
	) => Result.Result<DerivedRelationAnalysis, CompileError>
}

/** A derived relation read live, for `why`. */
const live = (why: LiveReason): DerivedHolding => Object.freeze({ kind: "live", why })

/** The holding of a derived relation no program the installation serves reaches and no law needs a table of (see the
 * header): live. */
export const unservedHolding: DerivedHolding = live({ kind: "unserved" })

/**
 * Where a derived relation's rows live (see the header), each condition tried in turn, the first it lacks its reason:
 * its definition is unit-local within one declared unit, and its table holds its rows.
 */
export const derivedHolding = (input: HoldingInput): DerivedHolding => {
	const { owned, subject } = input
	const copied = copiedRelation(input.definition, input.known)
	if (copied !== undefined) {
		return live({ kind: "copy", relation: copied })
	}
	const unit = storedUnit(
		input.definition,
		input.known,
		unfitCall(owned),
		input.units,
		frozenAt(owned, subject.reads)
	)
	if ("condition" in unit) {
		const counted = unit.condition === "aggregate" ? groupCount(input) : undefined
		return counted === undefined
			? live({ kind: "notUnitLocal", lacks: unit })
			: keptHolding(input, counted, input.keys, subject.query, input.analyze)
	}
	if (unit.kind === "hidden") {
		return determinedHolding(input, unit)
	}
	return keptHolding(input, unit, input.keys, subject.query, input.analyze)
}

/**
 * A count whose groups lie in another declared unit than the rows it counts (qti-pie's ItemFacet, each item's count of
 * the references the live tests' versions make to it), admitted at that unit (analysis/theory/unit.ts
 * countedAdmission), where its definition refuses unit-locality for its aggregate alone: a count of one relation's rows
 * (analysis/theory/upkeep.ts countedOf) whose group head holds, by name and type, the heading of exactly one declared
 * unit, the count's unit, its key the fields of the counted rows the count's rule binds to those head fields. Each row a
 * write adds or removes then moves one group's count by one, at a key of that unit, which its own lock holds (ir/unit.ts
 * DeclaredHolding `counted`); none where no unit's heading, or two units', are its head's, or where its unit is sealed,
 * whose rows at a key its founding writes once (analysis/theory/frozen.ts foundedAt), as no count moved later is.
 */
const groupCount = (input: HoldingInput): Admitted | undefined => {
	const shape = countedOf(input.definition, input.known, input.keys)
	const holder = shape === undefined ? undefined : input.known.get(shape.holder)
	if (shape === undefined || holder === undefined) {
		return undefined
	}
	/** The field of the counted relation the count's rule binds to the group head field `field`, with its type. */
	const atField = (field: string) => {
		const h = shape.counting.head[field]
		const bound =
			h?.kind === "var"
				? Object.entries(shape.counting.matches[0]?.bindings ?? {}).find(
						([, e]) => e.kind === "var" && e.var === h.var
					)
				: undefined
		return bound === undefined ? undefined : holder.fields.find((f) => f.name === bound[0])
	}
	const [unit, ...more] = [...input.owned.units.values()].filter(
		(u) =>
			!u.sealed &&
			leadsWithHeading(
				u.heading,
				u.heading.map((f) => f.field),
				(field) => (shape.groups.includes(field) ? atField(field)?.desc : undefined)
			)
	)
	if (unit === undefined || more.length > 0) {
		return undefined
	}
	const at = mapNonEmpty(unit.heading, (f) => defined(atField(f.field), "a counted field at the unit's key"))
	return countedAdmission(
		input.definition,
		Object.freeze({
			key: mapNonEmpty(at, (f) => f.type),
			holders: [Object.freeze({ relation: shape.holder, fields: mapNonEmpty(at, (f) => f.name) })]
		}),
		{ unit: unit.name, counted: shape.holder },
		input.known
	)
}

/**
 * The relation `definition` copies, where it copies one (LiveReason `copy`): one rule of one rules stage that matches one
 * relation R with a table, an ordinary relation or a stored derived one, binding each field it binds to a variable of
 * its own, and states no condition, interior or attachment, its head each a variable of the match, the fields of some
 * key of R among those it delivers. Its rows are R's own, one for each row of R, projected: a table of them would be a
 * second copy of R's rows, which no reader reads more cheaply than R's key index, and its upkeep would cost every write
 * of R for no reader's gain (edullm's ledger canonical e2506d21e151aaaa, item_session's key, 74 pages of upkeep at every
 * take on the helper's sd6 row). A closed relation, which no table holds, is no such R: a table of its rows is the one a
 * reader reads by key.
 */
const copiedRelation = (
	definition: InferredQuery,
	known: ReadonlyMap<string, TheoryRelation>
): string | undefined => {
	const stage = definition.stage
	if (stage.kind !== "rules" || stage.arms.length !== 1) {
		return undefined
	}
	const [rule] = stage.arms
	const [match, ...more] = rule.matches
	if (
		match?.source.kind !== "relation" ||
		more.length > 0 ||
		rule.where.length > 0 ||
		rule.interiors.length > 0 ||
		rule.attach.length > 0
	) {
		return undefined
	}
	const relation = match.source.name
	const r = known.get(relation)
	const renamed = renamedColumns(match.bindings, rule.head)
	if (renamed === undefined) {
		return undefined
	}
	const delivered = new Set(renamed.values())
	return r !== undefined &&
		r.kind !== "closed" &&
		relationKeys(r).some((key) => key.fields.every((f) => delivered.has(f.name)))
		? relation
		: undefined
}

/**
 * The holding of a definition whose head hides its unit `hidden` and determines it (see the header): its extension's,
 * stored where the extension is unit-local with the unit's fields delivered, live for the condition it lacks, its
 * borrow's among them, or for the hidden unit where it delivers another.
 */
const determinedHolding = (input: HoldingInput, hidden: HiddenUnit): DerivedHolding => {
	const extension = input.extended(hidden.fields, hidden.vars)
	const unit = storedUnit(
		extension.definition,
		input.known,
		unfitCall(input.owned),
		input.units,
		undefined
	)
	if ("condition" in unit) {
		return live({ kind: "notUnitLocal", lacks: unit })
	}
	return unit.kind !== "admitted" || !hidden.fields.every((f) => unit.stored.fields.includes(f))
		? live({ kind: "notUnitLocal", lacks: hidden.lacks })
		: keptHolding(input, unit, [], extension.query, extension.analyze)
}

/**
 * The holding of a definition admitted unit-local at its unit (unit.ts Admitted, read live) or frozen at the installation,
 * whose table holds the rows of `rows`, its rows proven to have `keys` (none known of an extension's before its
 * analysis), analyzed by `analyze`: stored where its upkeep costs what its delta bounds and its table holds its rows,
 * live for the first it lacks.
 */
const keptHolding = (
	input: HoldingInput,
	held: Admitted | FrozenUnit,
	keys: ReadonlyArray<ReadonlyArray<string>>,
	rows: QueryDesc,
	analyze: (unit: ReadonlyArray<FieldName>) => Result.Result<DerivedRelationAnalysis, CompileError>
): DerivedHolding => {
	const { owned, subject } = input
	const unit: StoredHolding = held.kind === "admitted" ? held.stored : held
	const upkept = held.kind === "admitted" && !foundedAt(owned, held.stored.declared.unit)
	if (upkept && recursive(held.definition)) {
		return live({
			kind: "recursion",
			unit: held.stored.declared.unit,
			fields: held.stored.fields
		})
	}
	const bound = boundOf(input, held, keys)
	if (bound.kind === "unbounded") {
		return live(bound.why)
	}
	const reason = storedFor(input, held, bound.kind)
	if (reason === undefined) {
		return unservedHolding
	}
	const analyzed = analyze(unit.kind === "unit" ? unit.fields : [])
	if (!analyzed.ok) {
		return live({ kind: "unrepresentable", refusal: analyzed.error.reason })
	}
	return Object.freeze({
		kind: "stored",
		analysis: analyzed.value,
		relation: storedRelationOf(analyzed.value, subject.level, unit, (relation) => {
			const known = input.known.get(relation)
			return known === undefined ? noDigests : known.digests
		}),
		rows,
		bound: bound.kind,
		reason
	})
}

/** Which class of need keeps a table of a relation its laws alone reach (LawsNeed, see the header), none where a law
 * judged on its definition costs what its upkeep would. */
const lawsNeed = (
	input: HoldingInput,
	held: Admitted | FrozenUnit,
	bound: UpkeepBound
): LawsNeed | undefined => {
	switch (held.kind) {
		case "installation":
			return "frozen"
		case "admitted":
			return foundedAt(input.owned, held.stored.declared.unit)
				? "founded"
				: bound === "counted"
					? "counted"
					: held.stored.references.length > 0
						? "reference"
						: undefined
	}
}

/**
 * Why a relation admitted at its unit (`held`) under the upkeep bound `bound` is stored (StoredFor), none where it is
 * not: a served read reaches it; or its laws alone reach it and need its table (LawsNeed, see the header): its rows
 * frozen at the installation, its unit founded, a count, or a read by reference, in that order; none where a law judged
 * on its definition costs what its upkeep would.
 */
const storedFor = (
	input: HoldingInput,
	held: Admitted | FrozenUnit,
	bound: UpkeepBound
): StoredFor | undefined => {
	switch (input.readers) {
		case "served":
			return { kind: "served" }
		case "laws": {
			const need = lawsNeed(input, held, bound)
			return need === undefined ? undefined : { kind: "laws", need }
		}
	}
}

/**
 * How the upkeep of a relation admitted at its unit (`held`) is bounded (`UpkeepBound`): by its unit where it is
 * frozen, having no upkeep, or founded, its one founding write writing every row at a key; else by its count's form
 * where it is a count of one relation's rows at the unit, its groups holding a key `keys` proves (analysis/theory/upkeep.ts
 * countedOf), each written row moving
 * one group's count by one, where a unit's upkeep would count each group a write touched again; else by its unit where
 * its reads bound it there (`deltaBounded`); else by its delta form where it bounds it (upkeep.ts deltaBoundOf); else
 * unbounded, its upkeep re-deriving its whole declared unit at every write of it, with why its delta form is no checked
 * one.
 */
const boundOf = (
	input: HoldingInput,
	held: Admitted | FrozenUnit,
	keys: ReadonlyArray<ReadonlyArray<string>>
): { readonly kind: UpkeepBound } | { readonly kind: "unbounded"; readonly why: LiveReason } => {
	if (held.kind !== "admitted" || foundedAt(input.owned, held.stored.declared.unit)) {
		return { kind: "unit" }
	}
	const { definition, stored: unit } = held
	if (countedOf(definition, input.known, keys) !== undefined) {
		return { kind: "counted" }
	}
	if (deltaBounded(held)) {
		return { kind: "unit" }
	}
	const c = input.deltaBound(held)
	switch (c.kind) {
		case "checked":
		case "monotone":
			return { kind: "delta" }
		case "unbounded":
			return {
				kind: "unbounded",
				why: {
					kind: "unboundedUpkeep",
					unit: unit.declared.unit,
					fields: unit.fields,
					delta: c.why
				}
			}
	}
}

/**
 * Whether the upkeep of a stored relation admitted at `unit` over `definition` costs what its delta bounds (see the
 * header), its region (analysis/theory/unit.ts StoredUpkeep) the keys a write touched at the unit's width: its unit's
 * key wider than its declared unit's and its definition rooted at it (unit.ts unitRooted), so it reads the root's rows at
 * each and one row of every other holder for each; or every read of a holder at a declared key of it, a primary key or
 * any other, that the unit's variables bind (unit.ts unitKeyed), so it reads at most one row of each.
 */
const deltaBounded = (admitted: Admitted): boolean => {
	const { fields, declared } = admitted.stored
	return (fields.length > declared.fields.length && unitRooted(admitted)) || unitKeyed(admitted)
}

/**
 * Whether `definition` recurses, in its own stages or a query it imports at any depth: a recursion over a unit no
 * founding write writes whole has no delta rule its upkeep can run (lane DELTAUP's dispatch), so it is live, its
 * readers reading its definition at the keys they bind; under a founded unit its upkeep runs at the founding write.
 */
const recursive = (definition: InferredQuery): boolean => {
	const seen = new Set<InferredQuery>()
	const visit = (q: InferredQuery): boolean => {
		if (seen.has(q)) {
			return false
		}
		seen.add(q)
		return stageRecursive(q.stage)
	}
	const stageRecursive = (stage: InferredQuery["stage"]): boolean => {
		switch (stage.kind) {
			case "recursive":
				return true
			case "rules":
				return stage.arms.some(armRecursive)
			case "union":
				return stageRecursive(stage.input) || stage.arms.some(armRecursive)
			case "attach":
			case "named":
			case "order":
			case "take":
			case "approx":
				return stageRecursive(stage.input)
		}
	}
	const armRecursive = (arm: InferredRule): boolean =>
		arm.matches.some((m) => m.source.kind === "query" && visit(m.source.query))
	return visit(definition)
}

/**
 * The ordinary relations a definition reading `reads` reads at any depth, in name order: each it matches or filters by,
 * and each a derived relation it names reads in turn, its holders.
 */
export const holdersOf = (owned: Owned, reads: ReadonlyArray<string>): ReadonlyArray<string> => {
	const seen = new Set<string>()
	const holders: Array<string> = []
	const visit = (name: string): void => {
		if (seen.has(name)) {
			return
		}
		seen.add(name)
		const r = owned.relations[name]
		if (r?.kind === "derived") {
			r.reads.forEach(visit)
		} else if (r?.kind === "relation") {
			holders.push(name)
		}
	}
	reads.forEach(visit)
	return holders.toSorted(compareStrings)
}

/**
 * Why a call of the declared function `fn` is no fit for a stored relation's definition, none where it is one: it, or a
 * function its body calls at any depth, is not immutable. grizzle never reads a body, so a function's declared volatility
 * and its declared calls are the author's promise, as PostgreSQL's IMMUTABLE is.
 */
const unfitCall =
	(owned: Owned) =>
	(fn: string): CallUnfit | undefined => {
		const seen = new Set<string>()
		const pending = [fn]
		for (let at = pending.pop(); at !== undefined; at = pending.pop()) {
			if (seen.has(at)) {
				continue
			}
			seen.add(at)
			const desc = owned.functions[at]?.desc
			if (desc === undefined) {
				return { kind: "undeclared" }
			}
			if (desc.volatility !== "immutable") {
				return at === fn
					? { kind: "volatile", volatility: desc.volatility }
					: { kind: "calls", callee: at, volatility: desc.volatility }
			}
			for (const called of desc.calls) {
				pending.push(called)
			}
		}
		return undefined
	}

/** The proven keys of a stored relation's analysis `a` that each keep a unique index of their own: all but its
 * primary key's (analysis/derived/analyze.ts StoredPrimaryKey). */
export const storedSecondaryKeys = (a: DerivedRelationAnalysis): DerivedRelationAnalysis["keys"] =>
	a.keys.filter((k) => a.primary.kind !== "proven" || k !== a.primary.key)

/**
 * A stored derived relation as the theory reads it (ir/law.ts StoredDerivedRelation): its analysis `a`'s heading as its
 * fields, each named as its table's column (physical/ddl/names.ts viewColumn) and written by its upkeep alone; its
 * primary key led by its unit (analysis/derived/analyze.ts StoredPrimaryKey), and every other proven key, each named by its index; its table
 * its table's identifier, its level and its admitted unit; and the digests its definition's head carries by lineage from the relations
 * it reads, each relation's by `relationDigests` (ir/law.ts StoredRelationOf `digests`), a text of its heading with its digest field.
 */
const storedRelationOf = (
	a: DerivedRelationAnalysis,
	level: number,
	unit: StoredHolding,
	relationDigests: (relation: string) => ReadonlyMap<FieldName, FieldName>
): StoredDerivedRelation => {
	const fields = mapNonEmpty(a.heading, (c, position): LawField => ({
		name: c.name,
		type: c.type,
		desc: c.desc,
		column: identifierOf(identity.column(c.name)),
		position,
		writing: { kind: "caller" }
	}))
	const field = (name: string): LawField =>
		defined(
			fields.find((f) => f.name === name),
			`the field ${name} of stored relation ${a.name}`
		)
	const { primary } = a
	const secondary = storedSecondaryKeys(a)
	const primaryKey = primary.fields
	const heading = new Set(fields.map((f) => f.name))
	const digests = new Map(
		[
			...lineageDigests(
				defined(a.query.dag.root, `the root of ${a.name}'s definition`),
				(base) => relationDigests(base.relation),
				new Map()
			)
		].filter(([text, digest]) => heading.has(text) && heading.has(digest))
	)
	return Object.freeze({
		kind: "stored",
		name: StoredRelationName(a.name),
		ident: identifierOf(a.table),
		fields,
		heading: fields,
		digests,
		primary: {
			kind: "scalar" as const,
			fields: mapNonEmpty(primaryKey, field),
			named: identity.derivedKey(a.name, a.table, primary.named)
		},
		candidates: secondary.map((k) => ({
			kind: "scalar" as const,
			fields: mapNonEmpty(k.fields, field),
			named: identity.derivedKey(a.name, a.table, k.fields)
		})),
		level,
		loc: a.loc,
		unit,
		read: a.read
	})
}
