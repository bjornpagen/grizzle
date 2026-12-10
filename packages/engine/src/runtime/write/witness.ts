import { appendAll, sameOrder } from "@bjornpagen/grizzle-text/base/array"
import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	concatNonEmpty,
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import { carrierSpecOf } from "#compiler/codec/scalar.ts"
import type {
	ColumnIdent,
	ConstraintName,
	DomainName,
	EntryName,
	ParamId,
	RelationIdent,
	StoredRelationName
} from "#compiler/core/ids.ts"
import type { Split } from "#compiler/ir/cells.ts"
import type { Codebook } from "#compiler/ir/codes.ts"
import type { ExprTable, TypedLiteral } from "#compiler/ir/expr.ts"
import { type ColumnKey, fieldColumnKey } from "#compiler/ir/law.ts"
import type { ClosedTable, HeadingColumn } from "#compiler/ir/rel.ts"
import { baseOf, type RangeCarrier, type ScalarType } from "#compiler/ir/scalar.ts"
import type { ActionAt, StratumAt } from "#compiler/ir/stratum.ts"
import type { ConstraintLawOf, DomainUse } from "#compiler/laws/model/model.ts"
import { namedLaw } from "#compiler/runtime/law-entry.ts"
import {
	closedLeaf,
	closedNamed,
	type Evaluation,
	type KeyHeld,
	keyHostOf,
	wholeKey
} from "#compiler/runtime/write/fill.ts"
import { onceByLaw } from "#compiler/runtime/write/laws.ts"
import type { GroupData, InputData, SlotData } from "#compiler/runtime/write/normalize.ts"
import { drawnWitness, keyWitness } from "#compiler/runtime/write/outcome.ts"
import type { Fact } from "#compiler/runtime/write/rows.ts"
import {
	comparisonHolds,
	type EvalLeaves,
	noParamLeaf,
	noValueLeaf,
	type EvalStop,
	compiledExpr,
	levelMember,
	type SqlResult,
	type SqlValue,
	sqlNull,
	valueMember
} from "#compiler/scalar/compute/evaluate.ts"
import { hostOfLiteral } from "#compiler/scalar/compute/literal.ts"
import type { PatternReads } from "#compiler/scalar/regex/matcher.ts"
import {
	admitted,
	admittedText,
	evaluatedValue,
	heldRead,
	type HostValue,
	hostOf
} from "#compiler/scalar/values/identity.ts"
import type {
	DrawnBy,
	KeyHost,
	RefusedLaw,
	RefusingObject,
	StatedLaw,
	Witness
} from "#compiler/types/changeset/changeset.ts"

/**
 * A column of a stated row beyond the fields the ChangeSet states, as the host holds it: `filled`, the value the write
 * fills it at, as its stratum's plan draws it (a count or an end it recounts, a stored value its read found, a member's
 * index, copy or hidden accumulator), a nesting's walk fills it, or an owner its stratum inserts holds with its family
 * empty, one the reads found no stored row of or, in an `ifFresh` row, one they did not look up; or `unfilled`, a value
 * the host does not hold: a count or an end a stored owner keeps, which no read found, a query entry's row, a row whose
 * key PostgreSQL draws, or any column before the plan.
 */
export type FilledColumn =
	| { readonly kind: "filled"; readonly value: unknown }
	| { readonly kind: "unfilled" }

/**
 * A row a refused statement writes that the ChangeSet states, as the host judges it (runtime/write/bind.ts): the
 * fields the ChangeSet states, by name, its key and its caller's fields, or a query entry's head, never a
 * count, an end or a copy; and every other column of its relation, a drawn or an accumulated field by its field key, a
 * law column by its own, as the write fills it. Its kind is what the host knows of the row the write leaves at its key:
 * - known: the row is as `filled` gives it, a column the host does not hold unfilled;
 * - ifFresh: an owner its action's INSERT inserts, which proposes only owners no stored row holds the key of
 *   (insert/statement.ts Proposal `unstored`), whose key no read of the write looked up: the INSERT writes it as
 *   `filled` gives it where no stored row holds its key, and nothing of it where one does, an exact repeat or the key
 *   law's refusal.
 */
export interface JudgedRow {
	readonly kind: "known" | "ifFresh"
	readonly stated: Fact
	readonly filled: (column: ColumnKey) => FilledColumn
	/** Each field the row's call computes by a term the host does not evaluate, which the database supplies, by what
	 * supplies it (runtime/write/binding.ts ComputedFields `source`). */
	readonly drawn: ReadonlyMap<string, DrawnBy>
}

/**
 * One application's stated rows as its write fills them (runtime/write/bind.ts BoundWrite): the facts of one member
 * slot of a slot group's enumerated input, and a stratum's nested rows of a relation.
 */
export interface StatedRows {
	readonly slot: (group: GroupData, input: InputData, slot: SlotData) => ReadonlyArray<JudgedRow>
	readonly nested: (stratum: StratumAt, relation: StoredRelationName) => ReadonlyArray<JudgedRow>
}

/** A field of a written relation as the witness reads it: its name, its installed column, its type, and how it is
 * written, a generated field and a key generation with their generation expression's table (`judgedGeneration`). */
export interface WitnessField {
	readonly name: string
	readonly column: ColumnIdent
	readonly type: ScalarType
	readonly writing:
		| { readonly kind: "caller" | "drawn" | "accumulated" | "instant" | "place" }
		| { readonly kind: "generated" | "keyGenerated"; readonly expr: ExprTable }
}

/**
 * A field's generation as the judge computes it over a row: a generated field's, which PostgreSQL computes, and a key
 * generation's, which grizzle writes as that expression's value and its key's CHECK proves, so the judge's value of it is
 * the one PostgreSQL holds whoever states the row; none for a field written any other way.
 */
export const judgedGeneration = (field: Pick<WitnessField, "writing">): ExprTable | undefined => {
	switch (field.writing.kind) {
		case "generated":
		case "keyGenerated":
			return field.writing.expr
		case "caller":
		case "drawn":
		case "accumulated":
		case "instant":
		case "place":
			return undefined
	}
}

/**
 * How a CHECK of a table that states laws judges a row: its row predicate (`CHECK ((p) IS TRUE)`); its containment into
 * a closed relation, its guard's conjuncts and its pairs, each a field of the row with the field of the closed side it
 * meets, with the side's key and payload fields and rows, unless one reads a law column, which the host leaves
 * unjudged; or a range field's endpoint at a domain's level. Each reads the row's fields through the row's one reading
 * (RowReading), a generated field at the value PostgreSQL generates from the row.
 */
export type CheckTest =
	| { readonly kind: "row"; readonly predicate: ExprTable }
	| {
			readonly kind: "closed"
			readonly guard: ReadonlyArray<ExprTable>
			readonly pairs:
				| {
						readonly kind: "fields"
						readonly pairs: NonEmptyReadonlyArray<{
							readonly source: HeadingColumn
							readonly target: HeadingColumn
						}>
						readonly side: {
							readonly key: NonEmptyReadonlyArray<string>
							readonly payload: ReadonlyArray<string>
							readonly rows: ReadonlyArray<Split<TypedLiteral>>
						}
				  }
				| { readonly kind: "law" }
	  }
	| {
			readonly kind: "endpoint"
			readonly field: string
			readonly range: RangeCarrier
			readonly level: ScalarType
	  }

/** A CHECK of a table that states laws, as data: its installed name, the laws it states, and how it judges a row. */
export interface LawCheckData {
	readonly name: ConstraintName
	readonly laws: NonEmptyReadonlyArray<ConstraintLawOf>
	readonly test: CheckTest
}

/** A unique or exclusion object of a written relation, as the witness reads it: its installed constraint's name and the
 * fields a conflict at it names, its compared fields then its range (laws/model/uniques.ts witnessFields), by name. */
export interface WitnessUnique {
	readonly name: ConstraintName
	readonly fields: NonEmptyReadonlyArray<string>
}

/**
 * A relation the ChangeSet writes, as the witness judges its rows: its name and installed table, its fields, its declared
 * keys by their fields' names, the primary key first, its unique and exclusion objects, the law columns its families
 * draw on it by key with their types, and every CHECK of its table that states laws, the law model's and its ranges'
 * endpoint CHECKs.
 */
export interface WitnessTable {
	readonly name: StoredRelationName
	readonly ident: RelationIdent
	readonly fields: ReadonlyArray<WitnessField>
	readonly keys: ReadonlyArray<NonEmptyReadonlyArray<string>>
	readonly uniques: ReadonlyArray<WitnessUnique>
	readonly lawColumns: ReadonlyMap<ColumnKey, ScalarType>
	readonly checks: ReadonlyArray<LawCheckData>
}

/**
 * A query entry's key in its own words (write/frontend/entry.ts entryKeyOf): its name, and each head field to the target
 * field it writes. A served role's refusals hold it of every entry the role writes through (served/forms.ts
 * ServedRefusals), and a slot group's facts of the entry they are stated in (`WitnessEntry`).
 */
export interface EntryKey {
	readonly entry: EntryName
	readonly head: ReadonlyMap<string, string>
}

/** A query entry a slot group writes through, as the witness reads it: its key (`EntryKey`), and each literal-fixed
 * target field with its literal. */
export interface WitnessEntry extends EntryKey {
	readonly fixed: ReadonlyArray<{
		readonly field: string
		readonly type: ScalarType
		readonly literal: TypedLiteral
	}>
}

/**
 * The rows of an action the host holds (write/frontend/compile.ts ActionInfo `stated`): the facts its member slot
 * states (`slot`), an enumerated or streamed member's, its relation's own, or a query entry's whose fill reads its slot
 * alone, the entry's facts in its words (its slot group's `facts.stated`); or none (`described`), a described member's,
 * whose rows only PostgreSQL computes.
 */
export type JudgedSource =
	| { readonly kind: "described" }
	| { readonly kind: "slot"; readonly slot: ParamId }

/** An action of a stratum as the witness reads it: the relation it writes, and the rows of it the host holds. */
export interface WitnessAction {
	readonly relation: StoredRelationName
	readonly source: JudgedSource
}

/**
 * What the host judges a refused statement's stated rows by, decided when the write compiled
 * (write/program/decide.ts): each written relation, each stratum's actions in order, and what the judge's evaluator
 * reads. A query entry a slot group writes through is its group's own (write/frontend/compile.ts StatedIn). The order a
 * refusal names its laws in is no judgment of the host's: every refusal leaves in the one canonical order
 * (adapter/witness/classify.ts canonicalRefusal).
 */
export interface WitnessData {
	readonly tables: ReadonlyArray<WitnessTable>
	readonly actions: ReadonlyArray<ReadonlyArray<WitnessAction>>
	readonly evaluation: Evaluation
}

/** A stated row's field as the host holds it: a field the ChangeSet states, a key generation its write fills before
 * any key is compared (runtime/write/normalize.ts filledFacts, a nesting's walk), or one its write fills; none for a
 * generated field, an instant, which its statement stamps
 * or reads, a place, which its insert stamps, or a column the host does not hold. */
const hostField = (row: JudgedRow, field: Pick<WitnessField, "name" | "writing">): unknown => {
	switch (field.writing.kind) {
		case "caller":
		case "keyGenerated":
			return row.stated[field.name]
		case "drawn":
		case "accumulated": {
			const column = row.filled(fieldColumnKey(field))
			return column.kind === "filled" ? column.value : undefined
		}
		case "generated":
		case "instant":
		case "place":
			return undefined
	}
}

/**
 * What refused a statement, as PostgreSQL reported it on an object of the installation's own levels: a table's CHECK, or
 * its key's or exclusion's object, by its owner and name, the kind its installation records of it (ir/products.ts
 * TableConstraintKind), a foreign key, a seal or a rule's trigger being judged on no row; a domain's CHECK by the domain and the constraint's name, and the columns it types in the
 * tables the statement writes, each with the law its field states of it (DomainUse), none where the statement writes
 * none of them, since PostgreSQL names the domain and never the column. A CHECK a level above installs on a table is none of these: the host judges the statement's rows against its own CHECKs there
 * (aboveJudgement).
 */
export type Refuser =
	| { readonly kind: "check"; readonly owner: RelationIdent; readonly name: ConstraintName }
	| { readonly kind: "unique"; readonly owner: RelationIdent; readonly name: ConstraintName }
	| {
			readonly kind: "domain"
			readonly domain: DomainName
			readonly name: ConstraintName
			readonly uses: ReadonlyArray<DomainUse>
	  }

/**
 * What a refused statement states, as the host reads it: the statement of a stratum's actions (ir.strata[stratum]
 * .actions), a write step's one or a single statement's parts', which writes exactly the facts their sources state, an
 * enumerated or streamed member's, which the host holds, or a described one's, which it does not; another write of
 * stored relations, by declared name, at its stratum, a family's statement or the fill of an action's member's carrier,
 * which casts the facts the action writes into the relation's types (steps.ts CarrierScope), stating every fact the
 * ChangeSet adds or puts into them there; a query entry's precheck, which casts the entry's own stated facts into its
 * target's types before any statement writes them; or a statement that states no fact the ChangeSet states: another
 * carrier's, a read-back or the COMMIT.
 */
export type StatementAt =
	| {
			readonly kind: "actions"
			readonly stratum: StratumAt
			readonly actions: ReadonlyArray<ActionAt>
	  }
	| {
			readonly kind: "write"
			readonly stratum: StratumAt
			readonly relations: ReadonlyArray<StoredRelationName>
	  }
	| { readonly kind: "precheck"; readonly stratum: StratumAt; readonly entry: EntryName }
	| { readonly kind: "unstated" }

/**
 * Which laws a refusal names, as the host decides them (docs/errors-and-concurrency.md "Errors and outcomes"):
 * - every: a table CHECK's refusal of a row the ChangeSet states, every one of whose table's law-stating CHECKs the host
 *   judges: every law of them the row breaks, each once, whichever of them PostgreSQL tried first; or a domain's
 *   refusal of a row the ChangeSet states, every one of whose columns the domain types the host judges: the law of
 *   each of them whose value it refuses; each law with its identity and the object that refused it, the law-stating
 *   CHECK of the row's table that states it, or the refusing domain's CHECK; a refusal names them in the canonical
 *   order, by their identities (adapter/witness/classify.ts canonicalRefusal);
 * - first: a table CHECK's refusal where no stated row breaks it, or where the row that breaks it has a law CHECK the
 *   host leaves unjudged, which the row may break too: the laws of the CHECK PostgreSQL tried first, which it orders
 *   by the CHECKs' installed names, an order no version keeps;
 * - some: a domain's refusal of a row the ChangeSet states that breaks it, one of whose columns the domain types the
 *   host leaves unjudged, which the row may break too: the laws of the domain's uses on the row's table, each once, at
 *   least one of which the row breaks, `every` where they are one;
 * - object: any other refusal, a unique object's and a domain's where no stated row breaks it: the laws its one object
 *   discharges that the statement can break, which the classifier names, decided where there is one and `some` where
 *   there are several.
 */
export type RefusedLaws =
	| { readonly kind: "every"; readonly laws: NonEmptyReadonlyArray<RefusedLaw> }
	| { readonly kind: "first" }
	| {
			readonly kind: "some"
			readonly laws: readonly [RefusedLaw, RefusedLaw, ...Array<RefusedLaw>]
	  }
	| { readonly kind: "object" }

const refusedFirst: RefusedLaws = Object.freeze({ kind: "first" })
const refusedByObject: RefusedLaws = Object.freeze({ kind: "object" })

/**
 * What the host makes of a refused statement: the witness of a fact it states that breaks what refused it, or
 * `unreported`, and which laws the refusal names (RefusedLaws); see hostJudgement.
 */
export interface HostJudgement {
	readonly witness: Witness
	readonly laws: RefusedLaws
}

/** One row a statement states, as the host judges it: its written relation, its row as the write fills it, and its
 * witness in its caller's words. */
interface StatedFact {
	readonly relation: WitnessTable
	readonly row: JudgedRow
	readonly witness: Witness
}

/**
 * The facts a refused statement states, in the order the host judges them, and which of the rows it writes they are:
 * `every` one, an `ifFresh` one written only where no stored row holds its key, as the statement of a stratum's
 * enumerated and streamed actions writes exactly their facts; or `some`, beside rows the ChangeSet does not state, a
 * described action's, a family's re-placed members, counts and refills, which the host does not hold.
 */
interface StatementFacts {
	readonly rows: "every" | "some"
	readonly facts: ReadonlyArray<StatedFact>
}

/** How the host judges one stated fact against what refused its statement. */
type Verdict = "breaks" | "holds" | "unjudged"

/** The unreported witness: no fact the ChangeSet states is one the host finds breaking the law. */
const unreported: Witness = Object.freeze({ kind: "unreported" })

/**
 * A refusal by a unique or exclusion object of `relation`, which no single row breaks: the object's laws, which the
 * classifier names, and as witness the value its statement states at the object's fields where that is one value, every
 * row the statement writes of `relation` being a stated fact whose value there the host holds and all of them holding
 * the same one there, as a Start or a save states one fact; else unreported, since the value PostgreSQL met is only in
 * its message's DETAIL, which grizzle never parses.
 *
 * Every insert probes each unique object it does not arbitrate in its own statement (write/insert/unique.ts buildProbe),
 * a family's members' and a tree's nodes' included (write/family/statements.ts candidateGate), so a stated row meeting
 * one is refused by the statement with its key there, never here, and an occupant the statement's snapshot did not see
 * there is an unseen occupant, a TransientFailure (write/insert/statement.ts InsertResult `unseen`). What reaches this
 * judgement is a 23505 or 23P01 at an object no probe gates: an object over a law column the statement draws, which no
 * field names, and a family removals statement's re-placing INSERT and its UPDATEs in place.
 */
const uniqueJudgement = (
	w: Witnessing,
	rows: StatementFacts["rows"],
	facts: ReadonlyArray<StatedFact>,
	relation: WitnessTable,
	unique: WitnessUnique
): HostJudgement => {
	const none: HostJudgement = { witness: unreported, laws: refusedByObject }
	if (rows !== "every") {
		return none
	}
	let found:
		| { readonly values: Record<string, KeyHost>; readonly texts: ReadonlyArray<string> }
		| undefined
	for (const fact of facts) {
		if (fact.relation.ident !== relation.ident) {
			continue
		}
		if (fact.row.kind !== "known") {
			return none
		}
		const values: Record<string, KeyHost> = {}
		const texts: Array<string> = []
		for (const name of unique.fields) {
			const f = fieldOf(relation, name)
			const raw = hostField(fact.row, f)
			const spec = carrierSpecOf(f.type, w.codes)
			if (raw === undefined) {
				return none
			}
			const value = keyHostOf(admitted(spec, raw))
			values[name] = value
			texts.push(admittedText(spec, raw))
		}
		if (found === undefined) {
			found = { values, texts }
		} else if (!sameOrder(found.texts, texts)) {
			return none
		}
	}
	return found === undefined
		? none
		: { witness: keyWitness(relation.name, found.values), laws: refusedByObject }
}

/**
 * What the witness reads, prepared once from its data under the installation's codes (`WitnessData`): its judge, its
 * written relations by name, its slot groups, and each member slot with its group and input.
 */
export interface Witnessing {
	readonly data: WitnessData
	readonly codes: Codebook
	readonly judge: Judge
	readonly tables: ReadonlyMap<StoredRelationName, WitnessTable>
	readonly groups: ReadonlyArray<GroupData>
	readonly slots: ReadonlyMap<
		ParamId,
		{ readonly group: GroupData; readonly input: InputData; readonly slot: SlotData }
	>
}

/** A written relation's field by its name, which its data holds. */
const fieldOf = (relation: WitnessTable, name: string): WitnessField =>
	defined(
		relation.fields.find((f) => f.name === name),
		`the field ${relation.name}.${name}`
	)

/**
 * The key a fact of `relation` states, its first declared key whose every field it carries, the primary key first;
 * none where it carries none whole (fill.ts KeyHeld).
 */
const statedKey = (relation: WitnessTable, row: JudgedRow, codes: Codebook): KeyHeld =>
	wholeKey(relation.keys, (name) => {
		const f = fieldOf(relation, name)
		const raw = hostField(row, f)
		return raw === undefined ? undefined : keyHostOf(admitted(carrierSpecOf(f.type, codes), raw))
	})

/** What draws a key field the host holds no value of where the database draws it as its statement writes the row
 * (Witness `drawn`): an instant its clock stamps, a place its insert stamps; none for a field written any other way. */
export const drawnBy = (field: WitnessField): DrawnBy | undefined => {
	switch (field.writing.kind) {
		case "instant":
			return "clock"
		case "place":
			return "place"
		case "caller":
		case "keyGenerated":
		case "drawn":
		case "accumulated":
		case "generated":
			return undefined
	}
}

/**
 * The witness of a fact of `relation` the ChangeSet states (Witness): its first declared key, the primary key first,
 * whose every field the host holds, by those values, a field the call computes and one grizzle draws among them; else its
 * first whose every field the host holds or the database supplies as the statement writes the row, each such field
 * named by what supplies it (`drawn`): an instant its clock stamps, a place its insert stamps, a field the call computes
 * by a term the host does not evaluate (JudgedRow `drawn`); else unreported, a key field the host holds no value of and
 * the database does not supply.
 */
const statedWitness = (relation: WitnessTable, row: JudgedRow, codes: Codebook): Witness => {
	const key = statedKey(relation, row, codes)
	if (key.kind === "whole") {
		return keyWitness(relation.name, key.values)
	}
	for (const fields of relation.keys) {
		const values: Record<string, KeyHost> = {}
		const drawn: Record<string, DrawnBy> = {}
		let named = true
		for (const name of fields) {
			const f = fieldOf(relation, name)
			const raw = hostField(row, f)
			const value =
				raw === undefined ? undefined : keyHostOf(admitted(carrierSpecOf(f.type, codes), raw))
			const by = row.drawn.get(name) ?? drawnBy(f)
			if (value !== undefined) {
				values[name] = value
			} else if (raw === undefined && by !== undefined) {
				drawn[name] = by
			} else {
				named = false
				break
			}
		}
		if (named) {
			return drawnWitness(relation.name, values, drawn)
		}
	}
	return unreported
}

/** A query entry's fact as a fact of its target: each head field under the target field it writes, a literal-fixed
 * field at its literal; a context-fixed field, whose value the claims hold, left out. The witness reads a stated row so,
 * and a fresh owner's fill its row (runtime/write/bind.ts freshOwners). */
export const targetFact = (entry: WitnessEntry, fact: Fact): Fact => {
	const out: Record<string, unknown> = {}
	for (const [head, field] of entry.head) {
		if (Object.hasOwn(fact, head)) {
			out[field] = fact[head]
		}
	}
	for (const fixed of entry.fixed) {
		out[fixed.field] = hostOfLiteral(fixed.type.carrier, fixed.literal)
	}
	return out
}

/**
 * A key of the target written through a query entry in the entry's own words: each head field's value, by the target
 * field it writes, a fixed field, which the entry does not expose, left out. A program over a role never sees the
 * target's name or a field the entry hides, so every witness of a write through the entry names the entry: the host's
 * (`slotFacts`) and a refusal's the layer decodes (packages/grizzle adapter/witness/index.ts statedWitness).
 */
export const entryKey = <V>(
	entry: EntryKey,
	values: Readonly<Record<string, V>>
): Readonly<Record<string, V>> => {
	const out: Record<string, V> = {}
	for (const [head, field] of entry.head) {
		const value = values[field]
		if (value !== undefined) {
			out[head] = value
		}
	}
	return Object.freeze(out)
}

/** A written relation by its name, which the witness's data holds. */
const tableOf = (w: Witnessing, name: StoredRelationName): WitnessTable =>
	defined(w.tables.get(name), `the written relation ${name}`)

/**
 * The facts one member slot of a slot group's input states that its statement adds or puts into `relation`, its
 * written relation: its normal facts, a query entry's as facts of its target, each with its witness, the key it was
 * stated at in the words it was stated in.
 */
const slotFacts = (
	w: Witnessing,
	stated: StatedRows,
	group: GroupData,
	input: InputData,
	slot: SlotData,
	relation: WitnessTable
): ReadonlyArray<StatedFact> => {
	const codes = w.codes
	const rows = stated.slot(group, input, slot)
	const facts = group.facts.stated
	switch (facts.kind) {
		case "relation":
			return rows.map((row): StatedFact => ({
				relation,
				row,
				witness: statedWitness(relation, row, codes)
			}))
		case "entry": {
			const entry = facts.entry
			return rows.map((written): StatedFact => {
				const row: JudgedRow = {
					kind: written.kind,
					stated: targetFact(entry, written.stated),
					filled: written.filled,
					drawn: written.drawn
				}
				const key = statedKey(relation, row, codes)
				return {
					relation,
					row,
					witness:
						key.kind === "none" ? unreported : keyWitness(entry.entry, entryKey(entry, key.values))
				}
			})
		}
	}
}

/** The facts one slot group of the ChangeSet states for `relation` (slotFacts): each insert's and put's, none of a
 * deletion's, which writes no row a CHECK judges. */
const groupFacts = (
	w: Witnessing,
	stated: StatedRows,
	group: GroupData,
	relation: WitnessTable
): ReadonlyArray<StatedFact> =>
	group.inputs.flatMap((input) =>
		input.kind === "single" && input.act.op === "delete"
			? []
			: slotFacts(w, stated, group, input, input.slot, relation)
	)

/**
 * The facts the ChangeSet states for `relation` at `stratum` that a write adds or puts: every slot group's of it
 * (groupFacts), and each nested row the stratum inserts into it, each with its witness.
 */
const writtenFacts = (
	w: Witnessing,
	stated: StatedRows,
	stratum: StratumAt,
	relation: WitnessTable
): ReadonlyArray<StatedFact> => {
	const out: Array<StatedFact> = []
	for (const group of w.groups) {
		if (group.stratum === stratum && group.relation === relation.name) {
			appendAll(out, groupFacts(w, stated, group, relation))
		}
	}
	for (const row of stated.nested(stratum, relation.name)) {
		out.push({ relation, row, witness: statedWitness(relation, row, w.codes) })
	}
	return out
}

/** The facts the ChangeSet states for each of `relations` at `stratum` (writtenFacts), relation by relation. */
const relationsFacts = (
	w: Witnessing,
	stated: StatedRows,
	stratum: StratumAt,
	relations: ReadonlyArray<StoredRelationName>
): ReadonlyArray<StatedFact> =>
	relations.flatMap((name) => {
		const relation = w.tables.get(name)
		return relation === undefined ? [] : writtenFacts(w, stated, stratum, relation)
	})

/** The actions of `stratum` a statement writes, by their indices among the stratum's. */
const actionsAt = (
	w: Witnessing,
	at: Extract<StatementAt, { readonly kind: "actions" }>
): ReadonlyArray<WitnessAction> =>
	at.actions.map((index) =>
		defined(
			w.data.actions[at.stratum]?.[index],
			`action ${index} of stratum ${at.stratum}, whose statement was refused`
		)
	)

/**
 * What the host holds of the rows an action of `stratum` writes from the member slot it reads (StatementFacts): the
 * facts its slot states (slotFacts), none of a deletion's, which writes no row a CHECK judges; `every` row it writes
 * where they are its relation's own facts, and `some` where they are a query entry's, of which the entry's fill makes
 * its rows, each named in the entry's words.
 */
const actionSlotFacts = (
	w: Witnessing,
	stated: StatedRows,
	stratum: StratumAt,
	slot: ParamId
): StatementFacts => {
	const at = w.slots.get(slot)
	if (at === undefined || at.group.stratum !== stratum) {
		defect(`the slot group of the member slot ${slot} an action of stratum ${stratum} reads`)
	}
	return {
		rows: at.group.facts.stated.kind === "relation" ? "every" : "some",
		facts:
			at.input.kind === "single" && at.input.act.op === "delete"
				? []
				: slotFacts(w, stated, at.group, at.input, at.slot, tableOf(w, at.group.relation))
	}
}

/** What the host holds of a described action's rows: none, which only PostgreSQL computes. */
const describedFacts: StatementFacts = Object.freeze({ rows: "some", facts: [] })

/**
 * The facts the statement of a stratum's actions states (StatementFacts): each action's by its judged source
 * (JudgedSource), its member slot's where it reads an enumerated or a streamed member or writes a query entry's
 * (actionSlotFacts), and none where it reads a described one (describedFacts); `every` row it writes where each action's
 * are its relation's own facts, and `some` where one is described or an entry's. No action reads another statement's
 * facts, which that statement writes.
 */
const actionsFacts = (
	w: Witnessing,
	stated: StatedRows,
	at: Extract<StatementAt, { readonly kind: "actions" }>
): StatementFacts => {
	const held = actionsAt(w, at).map((action): StatementFacts => {
		switch (action.source.kind) {
			case "described":
				return describedFacts
			case "slot":
				return actionSlotFacts(w, stated, at.stratum, action.source.slot)
		}
	})
	return {
		rows: held.every((h) => h.rows === "every") ? "every" : "some",
		facts: held.flatMap((h) => h.facts)
	}
}

/** The slot groups of a query entry's precheck: the entry's own at its stratum. */
const precheckGroups = (
	w: Witnessing,
	at: Extract<StatementAt, { readonly kind: "precheck" }>
): ReadonlyArray<GroupData> =>
	w.groups.filter(
		(group) =>
			group.stratum === at.stratum &&
			group.facts.stated.kind === "entry" &&
			group.facts.stated.entry.entry === at.entry
	)

/**
 * The stored relations a refused statement writes or casts its facts into, by declared name: its actions', a write's
 * own, a query entry's precheck's target, whose types the precheck casts the entry's facts into, and none of a
 * statement that states no fact.
 */
export const statementRelations = (
	w: Witnessing,
	at: StatementAt
): ReadonlyArray<StoredRelationName> => {
	switch (at.kind) {
		case "actions":
			return [...new Set(actionsAt(w, at).map((action) => action.relation))]
		case "write":
			return at.relations
		case "precheck":
			return [...new Set(precheckGroups(w, at).map((group) => group.relation))]
		case "unstated":
			return []
	}
}

/**
 * The facts a refused statement states, in the order the host judges them (StatementFacts): its actions'
 * (actionsFacts); a write's, relation by relation in its order (writtenFacts); a query entry's precheck's, the entry's
 * own slot groups' at its stratum (groupFacts).
 */
const statedFacts = (w: Witnessing, stated: StatedRows, at: StatementAt): StatementFacts => {
	switch (at.kind) {
		case "actions":
			return actionsFacts(w, stated, at)
		case "write":
			return { rows: "some", facts: relationsFacts(w, stated, at.stratum, at.relations) }
		case "precheck":
			return {
				rows: "some",
				facts: precheckGroups(w, at).flatMap((group) =>
					groupFacts(w, stated, group, tableOf(w, group.relation))
				)
			}
		case "unstated":
			return { rows: "some", facts: [] }
	}
}

/**
 * What an expression is over one row, as PostgreSQL computes it by its three-valued logic (scalar/compute/evaluate.ts
 * sqlNull): a value, NULL, or unknown to the host, with why the evaluator has none (EvalStop).
 */
export type Evaluated =
	| { readonly kind: "value"; readonly value: HostValue }
	| { readonly kind: "null" }
	| { readonly kind: "unknown"; readonly stop: EvalStop }

/** A field as the judge reads it over a row: its name, its type, and how it is written (WitnessField). */
export type JudgedField = Pick<WitnessField, "name" | "type" | "writing">

/**
 * A relation as the judge reads its rows: its fields, and the law columns its write fills, by key (WitnessTable). A
 * written relation's witness table is one, and so is any relation a row is evaluated as a row of (program/evaluate.ts).
 */
export interface JudgedTable {
	readonly fields: ReadonlyArray<JudgedField>
	readonly lawColumns: ReadonlyMap<ColumnKey, ScalarType>
}

/**
 * A row as the judge reads it over its relation (Judge.reading): each column an expression over it reads, read where it
 * is first read and kept, a generated field's value evaluated once over the row, so every expression over the row, a
 * source's selection, a check or a generated field, reads one value of each column, however many read it.
 */
export interface RowReading {
	/** What `expr` is over the row, its columns the row's kept values. */
	readonly evaluate: (expr: ExprTable) => Evaluated
	/**
	 * What the row's declared field `field` holds: a field the row states or its write fills, a generated field's
	 * value as PostgreSQL generates it from the row, NULL included; unknown where the host holds none.
	 */
	readonly field: (field: string) => Evaluated
	/** What PostgreSQL generates of the row's generated field `field`, NULL included, evaluated once and kept. */
	readonly generated: (field: string) => Evaluated
}

/**
 * The judge of one installation's rows on the host: a row read over its relation (RowReading), whose expressions it
 * evaluates, and whether a value is a member of a type. A row's values are their codecs' host values, which are the
 * evaluator's own. The one host judge of a row, a refused write's witness's and a public row evaluation's
 * (program/evaluate.ts rowEvaluator).
 */
export interface Judge {
	readonly reading: (relation: JudgedTable, row: JudgedRow) => RowReading
	readonly member: (value: HostValue, type: ScalarType) => boolean | undefined
	/** Whether a value meets one level's own refinement alone, apart from the levels below it
	 * (scalar/compute/evaluate.ts levelMember). */
	readonly levelMember: (value: HostValue, level: ScalarType) => boolean | undefined
}

/** An evaluation's result as the judge states it (Evaluated): its value, NULL, or the evaluator's stop. */
const evaluatedOf = (value: SqlResult): Evaluated =>
	!value.ok
		? { kind: "unknown", stop: value.error }
		: value.value === sqlNull
			? nullEvaluated
			: { kind: "value", value: value.value }

/** NULL, as the judge states it: one value, as it carries nothing. */
const nullEvaluated: Evaluated = Object.freeze({ kind: "null" })

/** A generated field's value as a column an expression reads: its value, NULL, or none where the host has none. */
const columnOfEvaluated = (e: Evaluated): SqlValue | undefined =>
	e.kind === "value" ? e.value : e.kind === "null" ? sqlNull : undefined

/** The judge of rows over the closed relations `table` holds, its patterns read from `patterns`. */
export const judgeOf = (table: ClosedTable, patterns: PatternReads): Judge => {
	const closed = closedLeaf(table)
	/** Each relation's fields by name, read once a relation: the relation's state, so a column's read finds its field. */
	const fieldsByName = new WeakMap<JudgedTable, ReadonlyMap<string, JudgedField>>()
	const fieldsOf = (relation: JudgedTable): ReadonlyMap<string, JudgedField> => {
		const known = fieldsByName.get(relation)
		if (known !== undefined) {
			return known
		}
		const made = new Map(relation.fields.map((f) => [f.name, f] as const))
		fieldsByName.set(relation, made)
		return made
	}
	const reading = (relation: JudgedTable, row: JudgedRow): RowReading => {
		const fields = fieldsOf(relation)
		const columns = new Map<string, SqlValue | undefined>()
		const generatedValues = new Map<string, Evaluated>()
		const generated = (name: string): Evaluated => {
			const known = generatedValues.get(name)
			if (known !== undefined) {
				return known
			}
			const expr = judgedGeneration(
				defined(fields.get(name), `a field ${name} of the relation the row is read over`)
			)
			if (expr === undefined) {
				defect(`a generated field ${name} of the relation the row is read over`)
			}
			const made = evaluate(expr)
			generatedValues.set(name, made)
			return made
		}
		/**
		 * A column's value: a field the row states or its write fills, a generated field's as PostgreSQL generates it
		 * from the row, NULL included, or a law column its write fills; none where the host does not hold it.
		 */
		const columnValue = (name: string): SqlValue | undefined => {
			const declared = fields.get(name)
			if (declared === undefined) {
				const key = fieldColumnKey({ name })
				const type = relation.lawColumns.get(key)
				const column = row.filled(key)
				return type === undefined || column.kind === "unfilled"
					? undefined
					: evaluatedValue(type, column.value)
			}
			if (judgedGeneration(declared) !== undefined) {
				return columnOfEvaluated(generated(name))
			}
			const value = hostField(row, declared)
			return value === undefined ? undefined : evaluatedValue(declared.type, value)
		}
		const column = (name: string): SqlValue | undefined => {
			const known = columns.get(name)
			if (known !== undefined || columns.has(name)) {
				return known
			}
			const value = columnValue(name)
			columns.set(name, value)
			return value
		}
		const leaves: EvalLeaves = {
			value: noValueLeaf,
			column: (ref) => column(ref.name),
			closed,
			param: noParamLeaf
		}
		const evaluate = (expr: ExprTable): Evaluated =>
			evaluatedOf(compiledExpr(expr)(leaves, patterns))
		const field = (name: string): Evaluated => {
			const value = column(name)
			return value === undefined
				? { kind: "unknown", stop: { kind: "unsupported", what: `the field ${name}` } }
				: value === sqlNull
					? nullEvaluated
					: { kind: "value", value }
		}
		return { evaluate, field, generated }
	}
	return {
		reading,
		member: (value, type) => valueMember(value, type, patterns),
		levelMember: (value, level) => levelMember(value, level, patterns)
	}
}

/**
 * The witness of a write, prepared once from its data and its slot groups under the installation's codes and closed
 * table (`Witnessing`): where the write compiles, and where a served login loads it.
 */
export const prepareWitness = (
	data: WitnessData,
	groups: ReadonlyArray<GroupData>,
	codes: Codebook,
	closed: ClosedTable,
	patterns: PatternReads
): Witnessing => {
	const slots = new Map<
		ParamId,
		{ readonly group: GroupData; readonly input: InputData; readonly slot: SlotData }
	>()
	for (const group of groups) {
		for (const input of group.inputs) {
			slots.set(input.slot.slot, { group, input, slot: input.slot })
		}
	}
	return Object.freeze({
		data,
		codes,
		judge: judgeOf(closedNamed(data.evaluation.closed, closed), patterns),
		tables: new Map(data.tables.map((t) => [t.name, t] as const)),
		groups,
		slots
	})
}

/** A row CHECK's verdict, as `CHECK ((p) IS TRUE)` judges it: FALSE and NULL break it. */
const checked = (e: Evaluated): Verdict => {
	switch (e.kind) {
		case "value":
			return e.value === false ? "breaks" : e.value === true ? "holds" : "unjudged"
		case "null":
			return "breaks"
		case "unknown":
			return "unjudged"
	}
}

/** A verdict's word of one level's own refinement, decided or not (Judge levelMember). */
const ownVerdict = (member: boolean | undefined): Verdict =>
	member === undefined ? "unjudged" : member ? "holds" : "breaks"

/**
 * How a value meets one level of its type, the level `at`, as that level's domain CHECK meets it, which PostgreSQL tests
 * only of a value inside every level below `at`: `precluded`, the value is outside a lower level, whose own CHECK refuses
 * it first, so `at`'s never meets it; else `at`'s own refinement's verdict (ownVerdict).
 */
const breaksLevel = (judge: Judge, value: HostValue, at: ScalarType): Verdict | "precluded" => {
	const below = at.domain?.base
	const inner = below === undefined ? true : judge.member(value, below)
	return inner === undefined
		? "unjudged"
		: !inner
			? "precluded"
			: ownVerdict(judge.levelMember(value, at))
}

/** The levels of a type, outermost first: the type, then each domain's base. */
const levels = (t: ScalarType): ReadonlyArray<ScalarType> => {
	const base = t.domain?.base
	return base === undefined ? [t] : [t, ...levels(base)]
}

/** A containment into a closed relation, as its CHECK judges a row: held when its guard holds and no row of the
 * target's side meets the row at every pair. */
const closedContainment = (
	test: Extract<CheckTest, { readonly kind: "closed" }>,
	reading: RowReading
): Verdict => {
	for (const g of test.guard) {
		const guard = checked(reading.evaluate(g))
		if (guard !== "holds") {
			return guard === "breaks" ? "holds" : "unjudged"
		}
	}
	if (test.pairs.kind === "law") {
		return "unjudged"
	}
	const { side } = test.pairs
	const sources: Array<{ readonly value: HostValue; readonly target: HeadingColumn }> = []
	for (const pair of test.pairs.pairs) {
		const source = reading.field(pair.source.name)
		if (source.kind !== "value") {
			return "unjudged"
		}
		sources.push({ value: source.value, target: pair.target })
	}
	const cellAt = (name: string, cells: Split<TypedLiteral>): TypedLiteral | undefined => {
		const k = side.key.indexOf(name)
		return k >= 0 ? cells.key[k] : cells.payload[side.payload.indexOf(name)]
	}
	for (const cells of side.rows) {
		const meets = sources.every(({ value, target }) => {
			const cell = cellAt(target.name, cells)
			return (
				cell !== undefined &&
				comparisonHolds("eq", [value, hostOfLiteral(target.type.carrier, cell)], target.type)
			)
		})
		if (meets) {
			return "holds"
		}
	}
	return "breaks"
}

/** The endpoints of a range field's value, read as its range carrier's host value. */
const endpointsOf = (range: RangeCarrier, value: HostValue): readonly [HostValue, HostValue] => {
	const { start, end } = hostOf(range, value)
	return [start, end]
}

/** The verdict of the first of `verdicts` that decides: a break, else a hold, else unjudged. */
const firstBreak = (verdicts: ReadonlyArray<Verdict>): Verdict =>
	verdicts.includes("breaks")
		? "breaks"
		: verdicts.length > 0 && verdicts.every((v) => v === "holds")
			? "holds"
			: "unjudged"

/**
 * A CHECK of a table that states laws, as the host judges it: its installed name, the laws it states, each with its
 * description, and its verdict on one stated row of its table.
 */
interface LawCheck {
	readonly name: ConstraintName
	readonly laws: NonEmptyReadonlyArray<ConstraintLawOf>
	readonly verdict: (reading: RowReading) => Verdict
}

/**
 * Every CHECK of `relation`'s table that states laws, as the host judges it (`LawCheckData`): its row CHECKs, its
 * containments into closed relations, and its ranges' endpoint CHECKs of a domain. Its range shape, width and date range
 * CHECKs state none: the codec refuses what they would before any SQL.
 */
const lawChecks = (judge: Judge, relation: WitnessTable): ReadonlyArray<LawCheck> =>
	relation.checks.map(({ name, laws, test }): LawCheck => ({
		name,
		laws,
		verdict: verdictOf(judge, test)
	}))

/** How a law CHECK of a table judges one of its stated rows, read once (`CheckTest`). */
const verdictOf = (judge: Judge, test: CheckTest): ((reading: RowReading) => Verdict) => {
	switch (test.kind) {
		case "row":
			return (reading) => checked(reading.evaluate(test.predicate))
		case "closed":
			return (reading) => closedContainment(test, reading)
		case "endpoint":
			return (reading) => {
				const value = reading.field(test.field)
				return value.kind === "value"
					? firstBreak(
							endpointsOf(test.range, value.value).map((endpoint) =>
								ownVerdict(judge.levelMember(endpoint, test.level))
							)
						)
					: "unjudged"
			}
	}
}

/**
 * The laws a refused row names, `refusing` the CHECK PostgreSQL reported among its table's law CHECKs `checks`:
 * `every` law of those CHECKs the row breaks, each once, so the order PostgreSQL tries CHECKs in decides nothing but
 * which of them a law is refused by, where the host judges every one of them, the refusal naming them in the canonical
 * order (adapter/witness/classify.ts canonicalRefusal); `first`, the CHECK PostgreSQL reported, where it leaves one
 * unjudged, which the row may break too.
 */
const refusedLaws = (
	relation: WitnessTable,
	refusing: LawCheck,
	checks: ReadonlyArray<LawCheck>,
	reading: RowReading
): RefusedLaws => {
	const judged = checks.map((check) => ({ check, verdict: check.verdict(reading) }))
	return judged.some((j) => j.verdict === "unjudged")
		? refusedFirst
		: {
				kind: "every",
				laws: brokenLaws(
					relation,
					refusing,
					judged.flatMap((j) => (j.verdict === "breaks" ? [j.check] : []))
				)
			}
}

/** A law a law CHECK states, with the CHECK's installed name. */
interface CheckedLaw {
	readonly law: ConstraintLawOf
	readonly check: ConstraintName
}

/** The laws `check` states, each with its name. */
const statedLaws = (check: LawCheck): NonEmptyReadonlyArray<CheckedLaw> =>
	mapNonEmpty(check.laws, (law) => ({ law, check: check.name }))

/**
 * The laws of `broken`, a row's broken law CHECKs of `relation`'s table, and of `refusing`, each once, each refused by
 * the first of those CHECKs that states it; the refusal names them in the canonical order, by their identities
 * (adapter/witness/classify.ts canonicalRefusal).
 */
const brokenLaws = (
	relation: WitnessTable,
	refusing: LawCheck,
	broken: ReadonlyArray<LawCheck>
): NonEmptyReadonlyArray<RefusedLaw> => {
	const once = onceByLaw(
		concatNonEmpty(broken.flatMap(statedLaws), statedLaws(refusing)),
		(l) => l.law.law
	)
	return mapNonEmpty(once, ({ law, check }) => ({
		law: namedLaw(law.described),
		id: law.law,
		by: { kind: "constraint", table: relation.ident, name: check }
	}))
}

/**
 * Whether one level of a type is the one a domain's law states of a column it types: a domain's level its domain's
 * law, the column's structural text level, which no domain wraps, its field's pattern law, and a variant column's
 * one level, which no domain wraps, its field's variant law, whichever domain raised it, the variant's own or an arm
 * field's, each of which a member of the variant is a member of (scalar/compute/evaluate.ts variantMembership). No
 * other law is a type level's.
 */
const levelStates = (level: ScalarType, law: StatedLaw): boolean => {
	switch (law.kind) {
		case "domain":
			return level.domain?.name === law.domain
		case "pattern":
		case "variant":
			return level.domain === undefined
		case "primaryKey":
		case "key":
		case "check":
		case "contained":
		case "coverage":
		case "family":
		case "tree":
		case "fold":
		case "sealed":
			return false
	}
}

/** How the host judges one stated row against what refused its statement: it breaks it, and the refusal names the laws
 * `laws` says; it holds it, so it is not the row refused; or the host leaves it unjudged. */
type RowJudgement =
	| { readonly kind: "breaks"; readonly laws: RefusedLaws }
	| { readonly kind: "holds" }
	| { readonly kind: "unjudged" }

const holds: RowJudgement = Object.freeze({ kind: "holds" })
const unjudged: RowJudgement = Object.freeze({ kind: "unjudged" })

/** A verdict's judgement of a row it does not break: holding, or unjudged. */
const unbroken = (verdict: Exclude<Verdict, "breaks">): RowJudgement =>
	verdict === "holds" ? holds : unjudged

/**
 * How the host judges each stated row against one refuser (`row`), and the laws the refusal names where no stated row
 * breaks it (`none`).
 */
interface RefuserJudge {
	readonly row: (relation: WitnessTable, reading: RowReading) => RowJudgement
	readonly none: RefusedLaws
}

/**
 * How the host judges a stated row of `relation` against a refusing domain, `refuser`, whose uses are the columns it
 * types in the tables the statement writes: each of the row's columns among them at the level of its type its law states (levelStates), a
 * generated field at the value PostgreSQL generates into its domain from the row (RowReading field). The row breaks the
 * domain where one of them breaks. Where the host judges every one of them, the refusal names `every` law of those
 * that break, each once, in the domain's order of its uses, each refused by the domain's CHECK; where it leaves one unjudged, which the row may break too,
 * the laws of the one object, which the classifier names.
 */
const domainRow = (
	judge: Judge,
	relation: WitnessTable,
	refuser: Extract<Refuser, { readonly kind: "domain" }>,
	reading: RowReading
): RowJudgement => {
	const typed = new Map(
		refuser.uses.flatMap((use, order) =>
			use.table === relation.ident ? [[use.column, { use, order }] as const] : []
		)
	)
	const judged = relation.fields.flatMap((field) => {
		const at = typed.get(field.column)
		if (at === undefined) {
			return []
		}
		return levels(field.type).flatMap((level) => {
			if (!levelStates(level, at.use.law.described)) {
				return []
			}
			const value = reading.field(field.name)
			const met = value.kind === "value" ? breaksLevel(judge, value.value, level) : undefined
			const verdict: Verdict =
				met === "precluded" || value.kind === "null" ? "holds" : (met ?? "unjudged")
			return [{ ...at, verdict }]
		})
	})
	const broken = judged
		.filter((j) => j.verdict === "breaks")
		.toSorted((a, b) => a.order - b.order)
		.map((j) => j.use.law)
	if (!isNonEmpty(broken)) {
		return judged.some((j) => j.verdict === "unjudged") ? unjudged : holds
	}
	const by: RefusingObject = { kind: "domain", domain: refuser.domain, name: refuser.name }
	const refused = (
		laws: NonEmptyReadonlyArray<ConstraintLawOf>
	): NonEmptyReadonlyArray<RefusedLaw> =>
		mapNonEmpty(
			onceByLaw(laws, (l) => l.law),
			(l) => ({ law: namedLaw(l.described), id: l.law, by })
		)
	if (judged.some((j) => j.verdict === "unjudged")) {
		const [first, second, ...more] = refused([
			broken[0],
			...broken.slice(1),
			...judged.map((j) => j.use.law)
		])
		return {
			kind: "breaks",
			laws:
				second === undefined
					? { kind: "every", laws: [first] }
					: { kind: "some", laws: [first, second, ...more] }
		}
	}
	return { kind: "breaks", laws: { kind: "every", laws: refused(broken) } }
}

/** How the host judges stated rows against `refuser` (RefuserJudge). */
const refuserJudge = (
	w: Witnessing,
	refuser: Exclude<Refuser, { readonly kind: "unique" }>
): RefuserJudge => {
	const judge = w.judge
	switch (refuser.kind) {
		case "domain":
			return {
				row: (relation, reading) => domainRow(judge, relation, refuser, reading),
				none: refusedByObject
			}
		case "check": {
			const table = w.data.tables.find((r) => r.ident === refuser.owner)
			if (table === undefined) {
				return { row: () => holds, none: refusedByObject }
			}
			const checks = lawChecks(judge, table)
			const refusing = defined(
				checks.find((c) => c.name === refuser.name),
				`the CHECK ${refuser.name} of ${table.name}, a law CHECK its witness table lists`
			)
			const [only, ...others] = checks
			return {
				row: (relation, reading) => {
					if (relation.ident !== refuser.owner) {
						return holds
					}
					const verdict = refusing.verdict(reading)
					return verdict === "breaks"
						? {
								kind: "breaks",
								laws: refusedLaws(relation, refusing, checks, reading)
							}
						: unbroken(verdict)
				},
				none:
					only === refusing && !isNonEmpty(others)
						? { kind: "every", laws: brokenLaws(table, refusing, []) }
						: refusedFirst
			}
		}
	}
}

/**
 * Witnessing a native refusal on the host.
 *
 * PostgreSQL states the row a CHECK or a domain's CHECK refused only in its message's prose, which grizzle never reads. The host holds what the refused statement wrote wherever the ChangeSet states it:
 * an enumerated insert's or put's facts, a query entry's as facts of its target, and a nesting's rows, each as its
 * write fills it (`StatedRows`): its counts, ends, indexes and copies at the values its stratum's plan draws, never at
 * the starts its slot carries, and a value the host does not hold unfilled. So it judges each of them, by the one host
 * evaluation of a check's expression (scalar/compute/evaluate.ts) over the row's fields, the generated fields
 * PostgreSQL computes from them and the law columns its write fills, against what PostgreSQL reported:
 *
 * - a row CHECK, `CHECK ((p) IS TRUE)`: a fact at which p is FALSE, or NULL by SQL's three-valued logic;
 * - a containment into a closed relation, a table CHECK: a fact its guard is true of, never one it leaves unknown, that
 *   no row of the target's side meets at every pair;
 * - a range's endpoint CHECK of a domain: a fact whose range has an endpoint inside every level below the domain
 *   and outside the domain;
 * - a domain's CHECK, a domain's, a pattern's or a variant's: a fact one of whose columns the domain types in the
 *   statement's tables holds a value inside every level below its law's and outside its law's own, a variant column's
 *   value outside its variant, each field of its arm judged by its own type and the arm's check, whichever of the
 *   domains its CHECK casts to raised, a generated field the value PostgreSQL generates into its domain from the row
 *   (domainRow).
 *
 * The host never decides whether a write is refused: PostgreSQL has refused it. The host only names a row that breaks
 * what refused it, its witness the key it was stated at, in the words it was stated in (a query entry's, through
 * `entryKey`), and the laws it breaks where it judges every law CHECK of its table (`refusedLaws`) or every column of
 * its the domain types (`domainRow`):
 *
 * - the first `known` row the statement states that breaks it (statedFacts: its actions' in their order, a write's in
 *   its relations' order, a query entry's precheck's in its own), whose row is as the write fills it;
 * - else an `ifFresh` row, an owner no read looked up, which its INSERT writes only where no stored row holds its key,
 *   only where the statement writes `every` row the host judges and the host finds that row the one not holding it:
 *   PostgreSQL refused a row the statement wrote, so the INSERT wrote it, no stored row held its key, and it is as the
 *   host fills it. Where several such rows may be the one refused, as a stored owner inserted again beside a new one,
 *   the host names none of them.
 *
 * Where the host finds none (a row only PostgreSQL computes, a query's, a row whose law reads a value the host does not
 * hold or cannot evaluate, one stated with no whole key, or one of several
 * owners no read looked up), the witness is `unreported`.
 */
export const hostJudgement = (
	w: Witnessing,
	stated: StatedRows,
	at: StatementAt,
	refuser: Refuser
): HostJudgement => {
	const { rows, facts } = statedFacts(w, stated, at)
	if (refuser.kind === "unique") {
		const table = w.data.tables.find((r) => r.ident === refuser.owner)
		return table === undefined
			? { witness: unreported, laws: refusedByObject }
			: uniqueJudgement(
					w,
					rows,
					facts,
					table,
					defined(
						table.uniques.find((u) => u.name === refuser.name),
						`the unique object ${refuser.name} of ${table.name}, which its witness table lists`
					)
				)
	}
	const judging = refuserJudge(w, refuser)
	const judged = facts.map((fact) => ({
		fact,
		judged: judging.row(fact.relation, w.judge.reading(fact.relation, fact.row))
	}))
	for (const { fact, judged: j } of judged) {
		if (fact.row.kind === "known" && j.kind === "breaks") {
			return { witness: fact.witness, laws: j.laws }
		}
	}
	const [only, ...others] = judged.filter((j) => j.judged.kind !== "holds")
	return rows === "every" && only?.judged.kind === "breaks" && !isNonEmpty(others)
		? { witness: only.fact.witness, laws: only.judged.laws }
		: { witness: unreported, laws: judging.none }
}

/**
 * What the host finds of its own levels' CHECKs on `owner`'s table when PostgreSQL refused a statement by a CHECK a
 * level above installs there, which the host holds no predicate of (types/changeset BrokenLaws `above`): `every`, every law
 * of the CHECKs the first stated row of the table that breaks one breaks, each once, with that row's witness, exactly
 * the refusal one of them would name were the level's CHECK not installed; `none`, every row the statement writes is a
 * stated one and holds each of them; `unjudged`, the host says nothing of them.
 */
export type OwnJudgement =
	| {
			readonly own: "every"
			readonly laws: NonEmptyReadonlyArray<RefusedLaw>
			readonly witness: Witness
	  }
	| { readonly own: "none" | "unjudged" }

/**
 * What the host makes of a statement PostgreSQL refused by a CHECK a level above installs on `owner`'s table: what it
 * finds of its own CHECKs there (`own`), and the witness of the row the level's CHECK refused (`witness`), the one fact of
 * the table the statement states where it writes `every` row of its stated facts alone, which is then the only row of the
 * table PostgreSQL could have refused, whether the host holds it whole or it is an owner written only where no stored row
 * holds its key; else unreported, since the host holds no predicate of the level's CHECK to tell several rows apart.
 */
export interface AboveJudgement {
	readonly own: OwnJudgement
	readonly witness: Witness
}

const ownNone: OwnJudgement = Object.freeze({ own: "none" })
const ownUnjudged: OwnJudgement = Object.freeze({ own: "unjudged" })

/**
 * The host's judgement of its own CHECKs on `owner`'s table over the rows a statement PostgreSQL refused by a CHECK a
 * level above installs there states (`OwnJudgement`), in the order the statement states them: a row that holds every
 * own CHECK passes; the first that does not decides, `every` where it is a row the statement surely writes and the host
 * judges every CHECK on it, and `unjudged` where a CHECK reads what the host does not hold there or the row may not be
 * written; where every row passes, `none` exactly when the statement writes no row the ChangeSet does not state.
 */
const ownJudgement = (
	w: Witnessing,
	rows: StatementFacts["rows"],
	facts: ReadonlyArray<StatedFact>,
	table: WitnessTable
): OwnJudgement => {
	const checks = lawChecks(w.judge, table)
	for (const fact of facts) {
		const reading = w.judge.reading(fact.relation, fact.row)
		const verdicts = checks.map((check) => ({
			check,
			verdict: check.verdict(reading)
		}))
		if (verdicts.every((v) => v.verdict === "holds")) {
			continue
		}
		const [first, ...rest] = verdicts.flatMap((v) => (v.verdict === "breaks" ? [v.check] : []))
		if (
			first === undefined ||
			fact.row.kind !== "known" ||
			verdicts.some((v) => v.verdict === "unjudged")
		) {
			return ownUnjudged
		}
		return {
			own: "every",
			laws: brokenLaws(fact.relation, first, rest),
			witness: fact.witness
		}
	}
	return rows === "every" ? ownNone : ownUnjudged
}

/**
 * The host's judgement of a statement PostgreSQL refused by a CHECK a level above installs on `owner`'s table
 * (`AboveJudgement`): of its own CHECKs there (ownJudgement), and of the row the level's CHECK refused, a written table's
 * one stated fact where the statement writes `every` row the host judges.
 */
export const aboveJudgement = (
	w: Witnessing,
	stated: StatedRows,
	at: StatementAt,
	owner: RelationIdent
): AboveJudgement => {
	const { rows, facts } = statedFacts(w, stated, at)
	const table = w.data.tables.find((r) => r.ident === owner)
	if (table === undefined) {
		return { own: rows === "every" ? ownNone : ownUnjudged, witness: unreported }
	}
	const owned = facts.filter((fact) => fact.relation.ident === owner)
	const [sole, ...others] = owned
	return {
		own: ownJudgement(w, rows, owned, table),
		witness:
			rows === "every" && sole !== undefined && !isNonEmpty(others) ? sole.witness : unreported
	}
}

/**
 * The first field of `judged` whose value is outside its domain, its domain and its patterns or its variant's, as
 * PostgreSQL holds each value before it computes anything of it: the one judgment of a value's domain on the host,
 * every admission's, an evaluated row's (program/evaluate.ts admission), a decoded row's (program/decode.ts) and a parsed domain value's (domain/parser.ts), each value read by
 * `held`, the value its field's type admitted. None when every value is inside its domain. The judge evaluates every
 * domain, pattern and arm check a schema's types state, so one it does not is a defect.
 */
export const outsideDomain = <F extends JudgedField>(
	judge: Judge,
	judged: ReadonlyArray<F>,
	held: (field: string) => unknown
): F["name"] | undefined => {
	for (const field of judged) {
		const member = judge.member(
			evaluatedValue(field.type, heldRead(baseOf(field.type).carrier, held(field.name))),
			field.type
		)
		if (member === undefined) {
			defect(`the domain of ${field.name}, a domain and a pattern the host evaluates`)
		}
		if (!member) {
			return field.name
		}
	}
	return undefined
}
