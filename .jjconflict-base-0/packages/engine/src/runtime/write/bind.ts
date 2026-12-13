/**
 * Binding one application of a write before any SQL is sent (`bindWrite`): its declared parameters admitted, its
 * members normalized, each statement's placeholder values encoded, and its statements' executions in its one flight,
 * from the write's loaded flight and binding alone.
 */
import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import { columnSend, copyRows, type StagedDocument } from "#compiler/codec/binary.ts"
import { factAt, factRecords, writtenColumn } from "#compiler/codec/facts.ts"
import { encodeFailure, slotPlace } from "#compiler/codec/fault.ts"
import { carrierSpecOf, paramOfText } from "#compiler/codec/scalar.ts"
import type { EncodingFailure } from "#compiler/core/errors.ts"
import type { LawId, ParamId, StoredRelationName } from "#compiler/core/ids.ts"
import { isIterable } from "#compiler/core/record.ts"
import { FactTally, type TextsId, TextsMap, textsId } from "#compiler/core/text.ts"
import type { BoundParam, MeasuredArray } from "#compiler/core/wire.ts"
import type { FillAt } from "#compiler/ir/fill.ts"
import { familyKey, type FamilyKey, type ColumnKey, fieldColumnKey } from "#compiler/ir/law.ts"
import type { NeededInput } from "#compiler/ir/needs.ts"
import {
	type DeclaredSlot,
	type FactsBound,
	type FilledRows,
	filledRowsKey,
	type StageBound,
	type NormalFacts,
	type ValuesColumn,
	type WriteSlot
} from "#compiler/ir/products.ts"
import type { ScalarType } from "#compiler/ir/scalar.ts"
import type { StratumAt } from "#compiler/ir/stratum.ts"
import type {
	AdmittedParam,
	Binding,
	ComputedFields,
	CountedFamily,
	FreshStratum,
	JudgedRelation,
	OwnedColumn
} from "#compiler/runtime/write/binding.ts"
import {
	type CellRow,
	type Cells,
	factCells,
	type Texts,
	textsWithout,
	textAt
} from "#compiler/runtime/write/cells.ts"
import {
	type Execution,
	type ExecutionPart,
	type NestedCells,
	type NestedSource,
	nestedSource
} from "#compiler/runtime/write/executions.ts"
import {
	type CallEvaluator,
	type FilledNode,
	type Filler,
	filledEach,
	fillRefusal,
	keyHostOf,
	nfcRefusal,
	storedComputed,
	type HostNode
} from "#compiler/runtime/write/fill.ts"
import type {
	FlightForm,
	FlightStatement,
	FlightWrite,
	NothingRecorded,
	StageStep
} from "#compiler/runtime/write/flight.ts"
import {
	factsSegment,
	familyGroups,
	type FreshMembers,
	freshKeeper,
	type GroupField,
	layoutPositions,
	type MemberTable,
	memberTable,
	noFreshMembers,
	rowsSegment
} from "#compiler/runtime/write/fresh.ts"
import type { FillContext } from "#compiler/runtime/write/keys.ts"
import {
	type LaidColumn,
	type LaidLayout,
	type NestedLayoutData,
	type NestedRow,
	type NestedWalk,
	cellsReader,
	sentLayout
} from "#compiler/runtime/write/nesting.ts"
import {
	type GroupData,
	type InputData,
	type AdmittedFacts,
	admittedFacts,
	type MemberFacts,
	type Normalization,
	type NormalizedSlot,
	refilledSlot,
	settledFacts,
	type SlotData
} from "#compiler/runtime/write/normalize.ts"
import { drawnWitness, keyWitness } from "#compiler/runtime/write/outcome.ts"
import type { Fact } from "#compiler/runtime/write/rows.ts"
import type { OwnStep } from "#compiler/runtime/write/steps.ts"
import { type Transport, transportOf } from "#compiler/runtime/write/transport.ts"
import {
	drawnBy,
	type FilledColumn,
	type JudgedRow,
	type StatedRows,
	targetFact,
	type WitnessField
} from "#compiler/runtime/write/witness.ts"
import { type SqlValue, sqlNull } from "#compiler/scalar/compute/evaluate.ts"
import { hostOfLiteral } from "#compiler/scalar/compute/literal.ts"
import {
	admitted,
	admitValue,
	evaluatedValue,
	heldRead,
	type HostValue,
	textOrder
} from "#compiler/scalar/values/identity.ts"
import type { InputTransport } from "#compiler/sql/ast.ts"
import type { DrawnBy, KeyHost, Witness } from "#compiler/types/changeset/changeset.ts"
import type { SingleAct, StatedIn } from "#compiler/write/frontend/compile.ts"

export interface BindInputs extends CallInputs {
	/** The facts each member slot of the ChangeSet value supplies (`collectInputs`). */
	readonly members: MemberFacts
}

/**
 * One application's inputs with its facts admitted (normalize.ts AdmittedFacts): one call's, or a bulk loader's run of
 * calls', each admitted once, settled as one call of their facts concatenated (`bindSettled`).
 */
export interface SettledInputs extends CallInputs {
	readonly calls: NonEmptyReadonlyArray<AdmittedFacts>
}

/** What an application binds besides its facts: its declared parameters and what one statement carries. */
interface CallInputs {
	/** The declared parameters' values, by name: the caller's, and the values ChangeSet.bind closed under the private
	 * names the Description lists. */
	readonly params: Readonly<Record<string, unknown>>
	/** What one statement carries, which bounds each statement's Bind (runtime/write/transport.ts inForce over the wire's
	 * Bind frame). */
	readonly transport: Transport
}

/**
 * A write's host half as an application binds its rows (`bindRows`): its declared parameters, its binding, the binding's
 * closures and the installation's codes, what a loaded write holds besides its statements (runtime/write/flight.ts
 * FlightWrite).
 */
export type HostBinding = Pick<FlightWrite, "binding" | "prepared" | "codes">

/** An application's rows bound on the host (`bindRows`), before any statement is written. */
export interface BoundRows {
	readonly kind: "bound"
	/** The rows the ChangeSet states as the write fills them (runtime/write/witness.ts StatedRows), which a refusal of
	 * one of its statements judges. */
	readonly stated: StatedRows
	/** The rows the write's statements insert, as this application filled them before any SQL, by stratum
	 * (`InsertedStratum`), each read where it is asked for. */
	readonly inserted: () => ReadonlyArray<InsertedStratum>
}

export interface BoundWrite extends BoundRows {
	/** How the call delivers its relation inputs (transport.ts transportOf), whose advice its prologue sets
	 * (FlightWrite `advice`). */
	readonly transport: InputTransport
	/**
	 * The statement setting every setting the flight's statements set for later ones to read to its text over nothing
	 * (flight.ts NothingRecorded), which a call that stages its inputs sends before its first COPY: the session plans
	 * each statement after that COPY there (the shell's wire/session.ts), before the statements that set what it reads
	 * run, so it plans each over nothing, as over its stages, empty then.
	 */
	readonly nothingRecorded: NothingRecorded
	/**
	 * The statements of the write's flight this application sends, in the flight's order (`BoundStatement`): every one
	 * but those whose rows need an input that holds no fact, or, of a single statement, whose every part's does
	 * (ir/needs.ts, runtime/write/parted.ts), which it sends nothing of and holds no form of.
	 */
	readonly sent: ReadonlyArray<BoundStatement>
}

/**
 * A statement of the write's flight an application sends: the statement, the form it sends of it, of the units its
 * inputs give rows for a single statement; that form's placeholder values, each a text or a bytes or text column's
 * binary array, none reading another statement's rows, a relation input's arrays written once per statement by the
 * encoder its placeholders share: its one execution (runtime/write/executions.ts Execution), its text over those
 * values. Every statement of a call is executed once, over every fact of the call, so no statement has a second
 * execution to build.
 */
export interface BoundStatement {
	readonly statement: FlightStatement
	readonly form: FlightForm
	readonly execution: () => Result.Result<Execution, EncodingFailure>
	/**
	 * The stages this statement is the first of its flight to read, in the order they are copied, each its rows measured
	 * and none written (codec/binary.ts copyRows), or the StageBound of an input of more rows than a stage numbers: the
	 * shell sends a COPY of each right before the statement (the shell's apply/run.ts). None while every input travels
	 * as Bind arrays.
	 */
	readonly stages: () => Result.Result<ReadonlyArray<StageStep>, StageBound | EncodingFailure>
}

/**
 * A row one stratum's statements insert, whole as the host filled it (BoundWrite `inserted`): `values`, every column
 * the host gives it, as cells of its relation's columns (cells.ts Cells), its caller's fields, the counts and ends the
 * stratum's appends draw on an owner, the fields a nesting's walk draws, each counted family's columns where a fresh
 * fill drew its group, and the law columns among them; and what the SQL gives it instead. `scanned` is each counted
 * family it is a member of whose group no fresh fill drew, the stratum inserting none of its owner or putting it, so the
 * family's statement draws its columns past the group's stored members (write/family/additions.ts). A row the host
 * filled whole has none. A group a fresh fill drew that holds stored members is the scan's as the statement runs
 * (additions.ts HostDrawn), so where no row is stored, as in a fresh installation, a row the host filled whole is the
 * row the write stores.
 */
export interface InsertedRow {
	readonly values: Cells
	readonly scanned: ReadonlyArray<CountedFamily>
}

/**
 * The rows one stratum's statements insert (BoundWrite `inserted`), by relation, each row once by its primary key: each
 * insert slot's facts stated in their relation's own words, an owner's with the counts and ends its fresh fill drew,
 * and its nested writes' rows, each as the write sends it (`WriteRows`), and on each counted member the columns of each
 * family a fresh fill drew its group of (`freshMembersOf`), a member of two such families holding both. A query
 * entry's facts, stated in the entry's words, are rows of its target only as the entry's statement maps them, and none
 * of these.
 */
export interface InsertedStratum {
	readonly stratum: StratumAt
	readonly rows: ReadonlyMap<StoredRelationName, ReadonlyArray<InsertedRow>>
}

/**
 * An application's rows of its member slots and nested writes: each member slot's facts, and a stratum's nested rows of
 * a relation, as normalization leaves them or as the write's statements send them.
 */
interface WriteRows {
	readonly slot: (slot: ParamId) => NormalizedSlot
	readonly nested: (stratum: StratumAt, relation: StoredRelationName) => ReadonlyArray<NestedRow>
}

/**
 * The rows an application's stated rows are judged at: `sent`, the rows its statements send, each owner slot's facts
 * and each nested owner's row with the counts and ends its stratum's appends draw into it (`freshOwners`), `drawn` the
 * slots whose facts those are; or `unplanned`, the rows as normalization leaves them, before they are drawn, when no
 * write statement is sent, none of whose columns beyond its stated fields is judged.
 */
type StatedFill =
	| {
			readonly kind: "sent"
			readonly rows: WriteRows
			readonly drawn: (slot: ParamId) => boolean
	  }
	| { readonly kind: "unplanned"; readonly rows: WriteRows }

/**
 * What a judged row's columns hold beyond the fields the ChangeSet states: nothing (`stated`), an owner its stratum
 * inserts holding its counts and ends at its empty families'; every column, as a nesting's walk filled it and its
 * stratum's appends drew a nested owner's counts and ends (`walk`); or the counts and ends the write draws into an
 * owner's insert (`drawn`).
 */
type ColumnsSource = "stated" | "walk" | "drawn"

const unfilled: FilledColumn = Object.freeze({ kind: "unfilled" })

/**
 * A binding's refusal before any SQL: a same-key conflict among its facts, by its key law, the stored relation whose
 * key's constraint refuses it (`relation`, a query entry's target) and its witness, in the words the facts were stated
 * in.
 */
export interface Rejected {
	readonly kind: "invariant-rejected"
	readonly relation: StoredRelationName
	readonly law: LawId
	readonly witness: Witness
}

/** What binding one application's rows on the host gives (`bindRows`): its bound rows, or its refusal. */
type RowsResult = BoundRows | Rejected

/** What binding one application gives (`bindWrite`): its bound write, or its refusal. */
export type BindResult = BoundWrite | Rejected

/** A counted family's fresh layout at a stratum, which `binding` decided for every family a stratum reaches. */
const freshLayoutAt = (binding: Binding, stratum: StratumAt, family: FamilyKey): LaidLayout =>
	defined(
		binding.fresh.find((f) => f.stratum === stratum)?.fresh.get(family),
		`the fresh layout of family ${family} in stratum ${stratum}`
	)

/** Where `relation` stands in a nested write of `stratum` that fills its rows (binding.ts NestedAt). */
const nestedAt = (
	binding: Binding,
	stratum: StratumAt,
	relation: StoredRelationName
): NestedLayoutData =>
	defined(
		binding.nested.find((n) => n.stratum === stratum)?.layouts.get(relation),
		`the nested layout of ${relation}, a relation a nested write of stratum ${stratum} fills`
	)

/**
 * How `inserted` tells the rows of one relation apart: `held`, by its primary key, every column of which the host fills;
 * or `stamped`, where the database stamps a field of its key, a clock or a place (ir/instant.ts), which no write knows
 * before its statement runs, by the fields the ChangeSet states of each row, so each fact it states is its own row, as
 * its insert sends it, its stamped field unknown until the write.
 */
type InsertedKey =
	| { readonly kind: "held"; readonly columns: NonEmptyReadonlyArray<LaidColumn> }
	| {
			readonly kind: "stamped"
			readonly stated: NonEmptyReadonlyArray<{ readonly key: ColumnKey; readonly type: ScalarType }>
	  }

/**
 * An application's rows bound on the host (`hostRows`), with what its statements' binding reads of them
 * (`boundStatements`): each relation parameter's normalized input, each member slot's
 * normal facts, the rows its statements send, and each counted family's fresh members.
 */
interface HostRows extends BoundRows {
	readonly relationInputs: ReadonlyMap<ParamId, NormalFacts>
	readonly factsOf: (slot: ParamId) => NormalizedSlot
	readonly sentRows: WriteRows
	readonly freshMembersOf: (stratum: StratumAt, family: FamilyKey) => FreshMembers
}

/**
 * The fields of a relation's rows a stratum's call computes (`computedValues`): each the host evaluates at its value, as
 * the field holds it, and each it does not by what supplies it, its term's source (binding.ts ComputedFields).
 */
interface CallFields {
	readonly values: ReadonlyMap<string, HostValue>
	readonly drawn: ReadonlyMap<string, DrawnBy>
}

/** The fields of a relation's rows a stratum computes none of. */
const noneComputed: CallFields = Object.freeze({ values: new Map(), drawn: new Map() })

/**
 * A same-key conflict's witness whole (normalize.ts KeyRefusal `called`): each key field its facts leave out at the
 * call's value of it, `calls`, the one every row of the call holds, or named as drawn where the database supplies it, so
 * it names the key a write stating those values names; as the host found it where the call computes none of the key.
 */
const calledWitness = (
	refusal: Extract<Normalization, { readonly kind: "keyConflict" }>,
	calls: CallFields
): Witness => {
	const { witness } = refusal
	if (refusal.called.length === 0) {
		return witness
	}
	const values: Record<string, KeyHost> = { ...witness.values }
	const drawn: Record<string, DrawnBy> = {}
	for (const { field, spec } of refusal.called) {
		const value = calls.values.get(field)
		if (value === undefined) {
			drawn[field] = defined(
				calls.drawn.get(field),
				`the call's value of ${field}, a key field it computes`
			)
		} else {
			values[field] = keyHostOf(admitted(spec, value))
		}
	}
	return Object.keys(drawn).length === 0
		? keyWitness(refusal.stated, values)
		: drawnWitness(refusal.stated, values, drawn)
}

/**
 * Each stratum's computed fields of each relation it inserts computing some (binding.ts ComputedFields), by stratum and
 * relation (CallFields): each field's term over the call's parameters as their admission holds them, `params`,
 * evaluated once a call, its value the one every row of the call holds there, which the statement that writes them
 * fills; and a term the host does not evaluate, one reading the call's clock among them, is the database's to supply,
 * named by its source. A term has a value at every call, as its typing proves every node of it holds one, so NULL is a
 * defect.
 */
const computedValues = (
	computed: ReadonlyArray<ComputedFields>,
	evaluate: CallEvaluator,
	params: (id: ParamId) => SqlValue | undefined
): Result.Result<
	ReadonlyMap<StratumAt, ReadonlyMap<StoredRelationName, CallFields>>,
	EncodingFailure
> => {
	const out = new Map<StratumAt, Map<StoredRelationName, CallFields>>()
	for (const { stratum, relation, fields } of computed) {
		const values = new Map<string, HostValue>()
		const drawn = new Map<string, DrawnBy>()
		for (const field of fields) {
			const value = evaluate(field.term, params)
			if (!value.ok) {
				drawn.set(field.name, field.source)
			} else if (value.value === sqlNull) {
				defect(`a value of the computed field ${field.name}'s term over its call`)
			} else {
				const stored = storedComputed({ relation, field: field.name }, field.type, value.value)
				if (!stored.ok) {
					return Result.err(nfcRefusal(stored.error))
				}
				values.set(field.name, stored.value)
			}
		}
		out.getOrInsertComputed(stratum, () => new Map()).set(relation, { values, drawn })
	}
	return Result.ok(out)
}

/**
 * Binds one application's rows on the host, before any statement is written: steps 1 and 2 of `bindWrite`, every
 * member's facts admitted and normalized, each counted family's fresh groups drawn and every row the write's statements
 * insert filled, from the write's host half alone (`HostBinding`), its statements unread.
 */
const hostRows = (
	host: HostBinding,
	inputs: SettledInputs
): Result.Result<HostRows | Rejected, EncodingFailure | FactsBound> => {
	const { binding, prepared, codes } = host
	/** Each relation parameter's input, normalized once for the application: the one set its count and every statement
	 * that binds it read. */
	const relationInputs = new Map<ParamId, NormalFacts>()
	/** Each scalar parameter by its id, which a computed field's term reads (`computedValues`). */
	const scalars = new Map<ParamId, Extract<AdmittedParam, { readonly kind: "scalar" }>>()
	const paramValue = (name: string): unknown => inputs.params[name]
	for (const param of prepared.params) {
		const value = paramValue(param.decl.name)
		switch (param.kind) {
			case "relation": {
				if (!isIterable(value)) {
					return Result.err(encodeFailure("factShape", slotPlace(param.decl.name)))
				}
				/** A relation parameter's facts are a map of their own, apart from every other input's: counted alone. */
				const normal = param.normalize(value, new FactTally())
				if (!normal.ok) {
					return Result.err(normal.error)
				}
				relationInputs.set(param.decl.id, normal.value)
				break
			}
			case "scalar": {
				const text = param.encode(value)
				if (!text.ok) {
					return Result.err(text.error)
				}
				scalars.set(param.decl.id, param)
				break
			}
		}
	}
	/** A scalar parameter's value as the call's admission holds it, as the evaluator computes with it, read where a
	 * computed field's term reads it; its encoder admitted it above. */
	const admittedParam = (id: ParamId): SqlValue | undefined => {
		const param = scalars.get(id)
		if (param === undefined) {
			return undefined
		}
		const read = admitValue(param.spec, paramValue(param.decl.name))
		if (!read.ok) {
			defect(`the value of parameter ${param.decl.name}, which its encoder admitted`)
		}
		return evaluatedValue(param.decl.type, heldRead(param.spec.carrier, read.value))
	}
	const computedFields = computedValues(binding.computed, prepared.evaluateCall, admittedParam)
	if (!computedFields.ok) {
		return computedFields
	}
	const computed = computedFields.value
	const normalization = settledFacts(prepared.groups, walkOf(host), inputs.calls)
	if (!normalization.ok) {
		return Result.err(normalization.error)
	}
	const normalized = normalization.value
	if (normalized.kind === "keyConflict") {
		return Result.ok({
			kind: "invariant-rejected",
			relation: normalized.relation,
			law: normalized.law,
			witness: calledWitness(
				normalized,
				computed.get(normalized.stratum)?.get(normalized.relation) ?? noneComputed
			)
		})
	}
	/** The normal facts of a member slot of the front end: the one site of the fact "normalizeChangeSet normalizes every
	 * slot of the front end", which each statement's member placeholder and skipped input name by id. A statement is
	 * compiled once and sent by every application, so it can hold only the slot's identity, and the facts exist only per
	 * application, in the table normalization builds over the front end's slots: joining the two is an environment
	 * lookup, a key fixed at compile time against a table built at run time, which no type makes total. */
	const factsOf = (slot: ParamId): NormalizedSlot =>
		defined(normalized.slots.get(slot), `the normal facts of member slot ${slot}`)
	/** A stratum's nested rows of a relation as normalization left them, each as the walk filled it. */
	const normalNestedRows = (
		stratum: StratumAt,
		relation: StoredRelationName
	): ReadonlyArray<NestedRow> => normalized.nested.get(stratum)?.get(relation) ?? []
	/** The write's rows as normalization leaves them: each slot's normal facts, each nested row as the walk filled it. */
	const normalRows: WriteRows = { slot: factsOf, nested: normalNestedRows }
	const ctx: FillContext = { codes, evaluate: prepared.evaluate, columns: prepared.columns }
	/** The fields of `relation`'s rows the call computes at `stratum`, each at its value (`computedValues`); none where
	 * the stratum computes none of them. */
	const computedAt = (stratum: StratumAt, relation: StoredRelationName): CallFields =>
		computed.get(stratum)?.get(relation) ?? noneComputed
	/** How `relation`'s stated rows are judged, which the binding decided when the write compiled. */
	const judgedOf = (relation: StoredRelationName): JudgedRelation =>
		defined(binding.judged.get(relation), `the judged relation ${relation}, a written one`)
	/** An owner's count or end while its family is empty: the count 0, each end at its start. */
	const emptyOf = (owned: OwnedColumn): FilledColumn =>
		owned.kind === "count"
			? { kind: "filled", value: 0n }
			: {
					kind: "filled",
					value: hostOfLiteral(owned.type.carrier, owned.start)
				}
	/**
	 * A row of `relation` the ChangeSet states, as its write fills it (witness.ts JudgedRow): `held` each of its columns as
	 * `source` gives it, its value, none where the row holds none, `op` how its statement writes it, `keyed` whether they
	 * hold its whole primary key. It states its caller's fields; every other column is as `source` gives it: a walked
	 * row's every column as it holds it, a drawn owner's counts and ends as its insert carries them, a stated row's counts
	 * and ends, for an insert, at its empty families'; and otherwise unfilled. An inserted owner whose counts and ends
	 * the host fills, stated or drawn, is `ifFresh`: they hold only where no stored owner holds its key, and a stored one
	 * there, an exact repeat its INSERT withholds, keeps its own. Every other row is `known`: each column the host fills is
	 * one its stated fields decide, so a row it finds breaking a CHECK equals no stored row, every one of which the CHECK
	 * held of, and its INSERT proposed it.
	 */
	const judgedRow = (
		fill: StatedFill,
		relation: StoredRelationName,
		held: (column: ColumnKey) => unknown,
		op: "insert" | "put" | "delete",
		keyed: boolean,
		source: ColumnsSource,
		calls: CallFields
	): JudgedRow => {
		const judged = judgedOf(relation)
		/** A field the row states: one the call computes, at the value its term took (`computedValues`), which no row the
		 * host holds holds, or one the row holds. */
		const stated = Object.freeze(
			Object.fromEntries(
				judged.stated.flatMap((name) => {
					const value = calls.values.get(name) ?? held(fieldColumnKey({ name }))
					return value === undefined ? [] : [[name, value] as const]
				})
			)
		)
		if (fill.kind === "unplanned" || !keyed) {
			return { kind: "known", stated, filled: () => unfilled, drawn: calls.drawn }
		}
		/** A column as the row holds it, unfilled where it holds none. */
		const heldColumn = (column: ColumnKey): FilledColumn => {
			const value = held(column)
			return value === undefined ? unfilled : { kind: "filled", value }
		}
		return {
			kind: op === "insert" && source !== "walk" && judged.owned.size > 0 ? "ifFresh" : "known",
			stated,
			drawn: calls.drawn,
			filled: (column): FilledColumn => {
				const owned = judged.owned.get(column)
				switch (source) {
					case "stated":
						return owned !== undefined && op === "insert" ? emptyOf(owned) : unfilled
					case "drawn":
						return owned === undefined ? unfilled : heldColumn(column)
					case "walk":
						return heldColumn(column)
				}
			}
		}
	}
	/**
	 * The rows the ChangeSet states as `fill` fills them (witness.ts StatedRows), each of its rows: a slot's facts, an
	 * owner slot's as its insert carries the counts and ends the write draws into it, a query entry's in its own words and
	 * none of its columns filled, since its fields are not its target's; and a stratum's nested rows, a nested owner's
	 * with the counts and ends its stratum's appends draw into it, which their family's statements propose every one of.
	 */
	const statedRowsOf = (fill: StatedFill): StatedRows => ({
		slot: (group: GroupData, input: InputData, slot: SlotData) => {
			switch (group.facts.stated.kind) {
				case "entry":
					return factRecords(fill.rows.slot(slot.slot)).map((fact): JudgedRow => ({
						kind: "known",
						stated: fact,
						filled: () => unfilled,
						drawn: noneComputed.drawn
					}))
				case "relation":
					return ownRows(fill, group, input, slot)
			}
		},
		nested: (stratum: StratumAt, relation: StoredRelationName) => {
			const columns = prepared.columns(relation)
			const calls = computedAt(stratum, relation)
			return fill.rows
				.nested(stratum, relation)
				.map((row) =>
					judgedRow(
						fill,
						relation,
						(column) => row.values[columns.at(column)],
						"insert",
						true,
						"walk",
						calls
					)
				)
		}
	})
	/**
	 * The rows of a slot stated in its written relation's own words, as `fill` fills them: its facts, an owner slot's as
	 * its insert carries the counts and ends the write draws into it, each as its statement writes it (`judgedRow`).
	 */
	const ownRows = (
		fill: StatedFill,
		group: GroupData,
		input: InputData,
		slot: SlotData
	): ReadonlyArray<JudgedRow> => {
		const relation = group.relation
		const facts = fill.rows.slot(slot.slot)
		const op = input.kind === "single" ? input.act.op : "insert"
		const source: ColumnsSource =
			input.kind === "nested"
				? "walk"
				: fill.kind === "sent" && fill.drawn(slot.slot)
					? "drawn"
					: "stated"
		const { primary } = judgedOf(relation)
		const calls = computedAt(group.stratum, relation)
		const keyed = primary.every((name) => facts.columns.has(name) || calls.values.has(name))
		return Array.from({ length: facts.count }, (_, row) =>
			judgedRow(
				fill,
				relation,
				(column) => facts.columns.get(column)?.at(row),
				op,
				keyed,
				source,
				calls
			)
		)
	}
	/**
	 * Each owner slot of a stratum whose family work is one additions statement (write/family/additions.ts), its facts'
	 * counts and ends of each counted family the stratum appends to as the stratum's own appends to the owner draw them,
	 * the owner fresh (`freshOwners`). An owner stored at the fact's key is the insert's exact repeat or its conflict,
	 * which the insert proposes nothing of (insert/statement.ts Proposal), so its stored families are the statement's to
	 * draw; a put's groups are always the statement's, its row perhaps a stored one.
	 */
	const freshlyCounted = freshOwners(
		ctx,
		prepared.fill,
		binding.fresh,
		normalRows,
		new Set(
			binding.groups.flatMap((g) =>
				g.inputs.flatMap((input) =>
					input.kind === "single" && input.act.op === "put" ? [input.slot.slot] : []
				)
			)
		),
		(stratum, relation) =>
			cellsReader(
				codes,
				prepared.columns(relation),
				sentLayout(nestedAt(binding, stratum, relation))
			)
	)
	if (!freshlyCounted.ok) {
		return Result.err(freshlyCounted.error)
	}
	const fresh = freshlyCounted.value.slots
	/** A counted family's fresh groups' members at a stratum, as its fresh fill drew them (`freshOwners`): none where the
	 * stratum inserts no owner of the family's appended members. */
	const freshMembersOf = (stratum: StratumAt, family: FamilyKey): FreshMembers =>
		freshlyCounted.value.members.get(stratum)?.get(family) ??
		noFreshMembers(
			((layout) => layout.key.length + layout.columns.length)(
				freshLayoutAt(binding, stratum, family)
			)
		)
	/**
	 * The write's rows as its statements send them, which its stated rows are judged at: a member slot's facts, an owner
	 * slot's with the counts and ends its fresh fill drew, any other's normal facts; and a stratum's nested rows of a
	 * relation, a nested owner's with the counts and ends its stratum's appends draw (`freshOwners`).
	 */
	const sentRows: WriteRows = {
		slot: (slot) => fresh.get(slot) ?? factsOf(slot),
		nested: (stratum, relation) =>
			freshlyCounted.value.nested.get(stratum)?.get(relation) ?? normalNestedRows(stratum, relation)
	}
	/**
	 * How `inserted` tells the rows of `relation` apart (InsertedKey), worked out once for the relation from the fields
	 * its witness reads it by (witness.ts WitnessField): by its primary key where the host fills every field of it; where
	 * the database stamps one, a clock or a place (ir/instant.ts), by the fields the ChangeSet states of it.
	 */
	const insertedKey = (relation: StoredRelationName): InsertedKey => {
		const judged = judgedOf(relation)
		const fields = defined(
			prepared.witness.tables.get(relation),
			`the witness table of ${relation}, a relation the write inserts`
		).fields
		const fieldOf = (name: string): WitnessField =>
			defined(
				fields.find((f) => f.name === name),
				`the field ${relation}.${name}, which the write inserts`
			)
		const stamps = judged.primary.some((name) => drawnBy(fieldOf(name)) !== undefined)
		if (!stamps) {
			return { kind: "held", columns: judged.layout.key }
		}
		const stated = judged.stated.map((name) => ({
			key: fieldColumnKey({ name }),
			type: fieldOf(name).type
		}))
		if (!isNonEmpty(stated)) {
			defect(
				`a field ${relation} states besides its key's stamped one, its clock's child or its place's group`
			)
		}
		return { kind: "stamped", stated }
	}
	/**
	 * The reader of a row's key texts in `relation` (`insertedKey`), keyed (core/text.ts TextsId), which its rows are a
	 * set by, as a nested row's key is (NestedRow `keyed`), from its cells and the texts the write holds of them (cells.ts
	 * textAt): each column's position and spec worked out once for the relation.
	 */
	const keyReader = (relation: StoredRelationName): ((values: Cells, texts: Texts) => TextsId) => {
		const columns = prepared.columns(relation)
		const read = insertedKey(relation)
		const key = mapNonEmpty(read.kind === "held" ? read.columns : read.stated, (c) => ({
			at: columns.at(c.key),
			spec: carrierSpecOf(c.type, codes)
		}))
		return (cells, texts) =>
			textsId(key.map((c) => paramOfText(c.spec, textAt(cells, texts, c.at, c.spec))))
	}
	/** Each stratum's inserted rows (`InsertedStratum`), from the sources its statements send. */
	const inserted = (): ReadonlyArray<InsertedStratum> =>
		[...new Set([...binding.groups.map((g) => g.stratum), ...binding.nested.map((n) => n.stratum)])]
			.toSorted((a, b) => a - b)
			.map((stratum): InsertedStratum => {
				/** Each relation's rows, by their key, which the host holds. */
				const keyed = new Map<StoredRelationName, TextsMap<KeyedRow>>()
				/** A row of `relation` at its key: its source's cells themselves, and where another source gave the key cells
				 * before, those cells with this one's over them (`overlaid`). */
				const add = (relation: StoredRelationName, key: TextsId, filled: Cells): void => {
					const of = keyed.getOrInsertComputed(relation, () => new TextsMap<KeyedRow>())
					const row = of.get(key)
					if (row === undefined) {
						of.set(key, { values: filled, scanned: [] })
						return
					}
					row.values = overlaid(row.values, filled)
				}
				const addFacts = (relation: StoredRelationName, slot: ParamId): void => {
					const columns = prepared.columns(relation)
					const keyOf = keyReader(relation)
					for (const fact of factRecords(sentRows.slot(slot))) {
						const filled = factCells(columns, fact)
						add(relation, keyOf(filled, []), filled)
					}
				}
				for (const group of binding.groups) {
					if (group.stratum !== stratum || group.facts.stated.kind !== "relation") {
						continue
					}
					for (const input of group.inputs) {
						switch (input.kind) {
							case "single":
								if (insertsRows(input.act)) {
									addFacts(group.relation, input.slot.slot)
								}
								break
							case "nested":
								addFacts(group.relation, input.slot.slot)
								break
						}
					}
				}
				for (const n of binding.nested) {
					if (n.stratum === stratum) {
						for (const relation of n.layouts.keys()) {
							for (const row of sentRows.nested(stratum, relation)) {
								add(relation, row.keyed, row.values)
							}
						}
					}
				}
				for (const s of binding.fresh) {
					if (s.stratum !== stratum) {
						continue
					}
					for (const f of s.counted) {
						/** The columns the family's statement takes of a member it drew, its fresh layout's beside its key: a
						 * member's own fields, its counts and ends among them where it owns a family, are its other sources'. */
						const memberColumns = prepared.columns(f.member)
						const taken = freshLayoutAt(binding, stratum, familyKey(f.id)).columns.map((c) =>
							memberColumns.at(c.key)
						)
						const keyOf = keyReader(f.member)
						const drawn = new TextsMap<Cells>()
						const members = freshMembersOf(stratum, familyKey(f.id))
						for (let member = 0; member < members.count; member += 1) {
							const cells = members.cells(member)
							drawn.set(keyOf(cells, members.texts(member)), cells)
						}
						for (const [key, row] of keyed.get(f.member) ?? []) {
							const member = drawn.get(key)
							if (member === undefined) {
								row.scanned.push(f)
								continue
							}
							const merged = row.values.slice()
							for (const at of taken) {
								merged[at] = member[at]
							}
							row.values = merged
						}
					}
				}
				return {
					stratum,
					rows: new Map(
						[...keyed].map(([relation, of]) => [
							relation,
							[...of.values()].map((row): InsertedRow => ({
								values: row.values,
								scanned: row.scanned
							}))
						])
					)
				}
			})
	return Result.ok({
		kind: "bound",
		stated: statedRowsOf({ kind: "sent", rows: sentRows, drawn: (slot) => fresh.has(slot) }),
		inserted,
		relationInputs,
		factsOf,
		sentRows,
		freshMembersOf
	})
}

/**
 * Binds one application's rows on the host (`hostRows`): its rows as the write's statements would insert them, or the
 * refusal its binding meets before any SQL, reading the write's host half alone, so a reader of the rows, an insertion
 * preview (program/preview.ts), binds a write it compiled no statement of.
 */
export const bindRows = (
	host: HostBinding,
	inputs: BindInputs
): Result.Result<RowsResult, EncodingFailure | FactsBound> =>
	Result.flatMap(admittedCall(host, inputs.members), (admission) =>
		hostRows(host, { calls: [admission], params: inputs.params, transport: inputs.transport })
	)

/** A write's nested walk (nesting.ts NestedWalk), over its host half's fill, codes and columns. */
const walkOf = (host: HostBinding): NestedWalk => ({
	fill: host.prepared.fill,
	codes: host.codes,
	columns: host.prepared.columns
})

/**
 * One call's facts admitted (normalize.ts admittedFacts, step 1 of `bindWrite`), each read once, none judged against
 * another yet: what a bulk loader's unit is bound by once, then settled alone to size it and with its call's units
 * (`bindSettled`).
 */
export const admittedCall = (
	host: HostBinding,
	members: MemberFacts
): Result.Result<AdmittedFacts, EncodingFailure | FactsBound> =>
	admittedFacts(host.prepared.groups, walkOf(host), host.prepared.evaluate, members)

/**
 * The statements' half of one application's binding (see `bindWrite`, step 3), over `host`, its rows bound on the host
 * (`hostRows`): the form each statement sends, its placeholder values and its executions.
 */
/**
 * One application's placeholder values, over `host`, its rows bound on the host (`hostRows`): whether an input a
 * statement's rows need holds a fact (`holdsFact`), and each placeholder's value, encoded and measured once however many
 * forms read it (`encoded`), no array written by encoding it.
 */
interface CallEncodings {
	readonly holdsFact: (input: NeededInput) => boolean
	readonly encoded: (slot: WriteSlot) => Result.Result<BoundParam, EncodingFailure>
}

/** The encodings of one application's placeholders (CallEncodings). */
const callEncodings = (flight: FlightWrite, inputs: CallInputs, host: HostRows): CallEncodings => {
	const { binding, codes } = flight
	const { relationInputs, factsOf, sentRows, freshMembersOf } = host
	/** Whether an input a statement's rows need holds a fact: a relation parameter by its normalized input's count, a
	 * member slot by its normal facts'. */
	const holdsFact = (input: NeededInput): boolean => {
		switch (input.kind) {
			case "declared":
				return (
					defined(
						relationInputs.get(input.param),
						`the normalized input of relation parameter ${input.param}`
					).count > 0
				)
			case "member":
				return factsOf(input.slot).count > 0
		}
	}
	/** A declared parameter's placeholder's text: its host value, by its declared name, or the array at its part of a
	 * relation parameter's normalized input, which its own encoder writes. */
	const encodeDeclared = (slot: DeclaredSlot): Result.Result<BoundParam, EncodingFailure> => {
		switch (slot.kind) {
			case "scalar":
				return slot.encode(inputs.params[slot.param])
			case "relation":
				return Result.ok(
					slot.encode(
						defined(
							relationInputs.get(slot.param),
							`the normalized input of relation parameter ${slot.param}`
						),
						slot.part
					)
				)
		}
	}
	/**
	 * A placeholder's text: a declared parameter's (`encodeDeclared`), and an admission's, the declared parameter's it
	 * admits; a lock kind's rank, written where its write was loaded; the array at its part of a member slot's facts in
	 * `rows`, which its own encoder writes; or the array of one column of a stratum's nested rows of a relation, in their
	 * sent layout, its source's as the write built it once (`sourceOf`).
	 */
	const encodeSlot = (
		slot: WriteSlot,
		rows: WriteRows
	): Result.Result<BoundParam, EncodingFailure> => {
		switch (slot.kind) {
			case "scalar":
			case "relation":
				return encodeDeclared(slot)
			case "admission":
				return encodeDeclared(slot.admits)
			case "lock":
				return Result.ok(slot.text)
			case "member":
				return Result.ok(slot.encode(rows.slot(slot.slot), slot.part))
			case "nestedRows":
				return Result.ok(
					defined(sourceOf(slot).columns[slot.part], `column ${slot.part + 1} of a nested source`)
				)
		}
	}
	/**
	 * A stratum's host-filled rows of `relation` (ir/products.ts FilledRows) as their placeholders carry them: their
	 * layout's column types, and each row's cells in its order (runtime/write/executions.ts NestedCells): the walk's nested
	 * rows (`nestedRows`) in their sent layout, or a counted family's fresh groups' members, as the stratum's fresh fill
	 * drew them (`freshOwners`), in the family's fresh layout.
	 */
	const filledCellsOf = (
		nestedRows: (stratum: StratumAt, relation: StoredRelationName) => ReadonlyArray<NestedRow>,
		stratum: StratumAt,
		relation: StoredRelationName,
		rows: FilledRows
	): NestedCells => {
		switch (rows.kind) {
			case "walked":
				return nestedCellsOf(nestedRows, stratum, relation)
			case "fresh": {
				const layout = freshLayoutAt(binding, stratum, rows.family)
				return {
					relation,
					sends: [...layout.key, ...layout.columns].map((c) => columnSend(c.type, codes)),
					columns: freshMembersOf(stratum, rows.family).columns
				}
			}
		}
	}
	/** A stratum's nested rows of `relation` as their placeholders carry them: their sent layout's column types, and each
	 * row's cells in its order (runtime/write/executions.ts NestedCells), as the row holds them. */
	const nestedCellsOf = (
		nestedRows: (stratum: StratumAt, relation: StoredRelationName) => ReadonlyArray<NestedRow>,
		stratum: StratumAt,
		relation: StoredRelationName
	): NestedCells => {
		const layout = sentLayout(nestedAt(binding, stratum, relation))
		const rows = nestedRows(stratum, relation)
		return {
			relation,
			sends: [...layout.key, ...layout.columns].map((c) => columnSend(c.type, codes)),
			columns: [...layout.key, ...layout.columns].map((_, part): ValuesColumn => ({
				length: rows.length,
				at: (row) => defined(rows[row], "a nested row").cells[part]
			}))
		}
	}
	/**
	 * Every stratum's nested rows of a relation a statement of the flight sends, by stratum and relation, as each
	 * statement that sends them reads them (executions.ts NestedSource): built once for the write, where a statement first
	 * sends them (`sourceOf`), so no statement builds, writes or measures the cells or a column another statement sends,
	 * and a binding none of whose statements is sent, an insertion preview's (program/preview.ts), encodes none.
	 */
	const sources = new TextsMap<NestedSource>()
	const sourceOf = (slot: Extract<WriteSlot, { readonly kind: "nestedRows" }>): NestedSource => {
		const key = filledRowsKey(slot.stratum, slot.relation, slot.rows)
		const built = sources.get(key)
		if (built !== undefined) {
			return built
		}
		const source = nestedSource(
			filledCellsOf(sentRows.nested, slot.stratum, slot.relation, slot.rows)
		)
		sources.set(key, source)
		return source
	}
	/** Each placeholder's value, encoded and measured once however many forms read it (`encodeSlot`), the member slots'
	 * facts and the strata's nested rows as the write sends them (`sentRows`): no array is written by encoding it. */
	const encodings = new Map<WriteSlot, Result.Result<BoundParam, EncodingFailure>>()
	const encoded = (slot: WriteSlot): Result.Result<BoundParam, EncodingFailure> =>
		encodings.getOrInsertComputed(slot, () => encodeSlot(slot, sentRows))
	return { holdsFact, encoded }
}

/**
 * The rows of the stage `stage` of `flight` one application fills (codec/binary.ts StagedDocument) as document
 * `document`: each column its fill's array (FlightStage `fills`), streamed element by element.
 */
const stagedDocument = (
	flight: FlightWrite,
	encoded: CallEncodings["encoded"],
	name: string,
	document: number
): Result.Result<StagedDocument, EncodingFailure> => {
	const stage = defined(flight.stages.get(name), `stage ${name} of the write`)
	const columnOf = (slot: WriteSlot): Result.Result<MeasuredArray, EncodingFailure> =>
		Result.map(encoded(slot), (value) =>
			typeof value === "string" ? defect(`a column of stage ${name} is an array`) : value
		)
	const [first, ...rest] = stage.fills
	return Result.flatMap(columnOf(first), (head) =>
		Result.map(Result.each(rest, columnOf), (tail) => ({
			document,
			count: head.measure.count,
			columns: [head, ...tail].flatMap((c) => c.staged)
		}))
	)
}

/**
 * One document of a load bound on the host (`hostRows`, its facts admitted once, `admittedCall`) as its call would be:
 * its rows of every stage of `flight` (`stagedDocument`), by the stage's name, or the refusal its binding meets before
 * any SQL, which refuses the document alone.
 */
export const documentStages = (
	flight: FlightWrite,
	inputs: SettledInputs,
	document: number
): Result.Result<
	{ readonly kind: "staged"; readonly stages: ReadonlyMap<string, StagedDocument> } | Rejected,
	EncodingFailure | FactsBound
> =>
	Result.flatMap(
		hostRows(flight, inputs),
		(
			rows
		): Result.Result<
			{ readonly kind: "staged"; readonly stages: ReadonlyMap<string, StagedDocument> } | Rejected,
			EncodingFailure
		> => {
			if (rows.kind !== "bound") {
				return Result.ok(rows)
			}
			const { encoded } = callEncodings(flight, inputs, rows)
			return Result.map(
				Result.each([...flight.stages.keys()], (name) =>
					Result.map(stagedDocument(flight, encoded, name, document), (d) => [name, d] as const)
				),
				(staged) => ({ kind: "staged" as const, stages: new Map(staged) })
			)
		}
	)

/**
 * The statements' half of one application's binding (see `bindWrite`, step 3), over `host`, its rows bound on the host
 * (`hostRows`): the form each statement sends, its placeholder values and its executions.
 */
const boundStatements = (
	flight: FlightWrite,
	inputs: CallInputs,
	host: HostRows
): Result.Result<BoundWrite, EncodingFailure> => {
	const { holdsFact, encoded } = callEncodings(flight, inputs, host)
	/** A form's placeholder values (`encoded`). */
	const valuesOf = (form: FlightForm): Result.Result<ReadonlyArray<BoundParam>, EncodingFailure> =>
		Result.each(form.paramSlots, encoded)
	/** The statements the call sends under `transport`, each with its form: its parts' whose needs the call's inputs hold
	 * (ir/needs.ts), a whole statement's one part where its step sends it (steps.ts sentWhere), assembled. */
	const formsUnder = (
		transport: InputTransport
	): ReadonlyArray<{ readonly statement: FlightStatement; readonly form: FlightForm }> =>
		flight.statements.flatMap((statement) => {
			const form = statement.form.sentFor(holdsFact, transport)
			return form === undefined ? [] : [{ statement, form }]
		})
	const bound = formsUnder("bound")
	/**
	 * The call's transport (transport.ts transportOf), from the values its statements' Bind forms bind, measured and none
	 * written; a value that fails to encode refuses the call here, before any statement is built.
	 */
	const measured = Result.each(bound, ({ form }) => valuesOf(form))
	if (!measured.ok) {
		return measured
	}
	const transport = transportOf(measured.value, inputs.transport)
	/**
	 * A stage's step (flight.ts StageStep): its texts, and the call's rows of its input, each column its fill's array
	 * (FlightStage `fills`) streamed element by element (codec/binary.ts copyRows), the call the load of one document;
	 * refused as StageBound past the rows its ordinal numbers.
	 */
	const stageStep = (name: string): Result.Result<StageStep, StageBound | EncodingFailure> => {
		const stage = defined(flight.stages.get(name), `stage ${name} of the write`)
		return Result.flatMap(stagedDocument(flight, encoded, name, 0), (d) =>
			Result.map(copyRows(stage.input, [d]), (rows): StageStep => ({ stage: stage.texts, rows }))
		)
	}
	/** Every stage a statement before the one being sent reads, which the flight copied already. */
	const copied = new Set<string>()
	/**
	 * The statements the call sends (`BoundStatement`), each with the form it sends under the call's transport
	 * (`formsUnder`); its one execution, each placeholder of nested rows sending its source as the write built it
	 * (`sourceOf`); and, under "staged", the stages it is the first of the flight to read, in the order its text reads
	 * them, each copied once a call.
	 */
	const sentForms = ((): ReadonlyArray<{
		readonly statement: FlightStatement
		readonly form: FlightForm
	}> => {
		switch (transport) {
			case "bound":
				return bound
			case "staged":
				return formsUnder("staged")
		}
	})()
	const sentStatements = sentForms.map(({ statement, form }): BoundStatement => {
		const first = form.stages.filter((stage) => !copied.has(stage))
		for (const stage of first) {
			copied.add(stage)
		}
		return {
			statement,
			form,
			execution: () =>
				Result.map(valuesOf(form), (params) => ({
					text: form.text,
					params,
					part: partOf(statement.step)
				})),
			stages: () => Result.each(first, stageStep)
		}
	})
	return Result.ok({
		kind: "bound",
		transport,
		nothingRecorded: flight.nothingRecorded,
		sent: sentStatements,
		stated: host.stated,
		inserted: host.inserted
	})
}

/** Binding one application's inputs to a WriteProgram, before any SQL is sent: its inputs normalized and encoded.
 *
 * 1. Admission of every declared parameter's value, a relation parameter's facts normalized: a value missing or outside
 *    its type is its EncodingFailure, whatever the members hold, so no law the members break answers for an
 *    application its caller did not complete.
 * 2. Host normalization of every enumerated member: admission through each column's exact carrier,
 *    collapse of equal facts, refusal of conflicting additions under a declared key, and netting of additions against
 *    deletions. A conflict is invariant-rejected with the key law before any SQL is sent, once every member is
 *    admitted. A commit is never split, whatever its members' sizes.
 * 3. Each statement's placeholder texts, through the statement's own encoders: a member slot's normalized facts as its
 *    arrays, and a declared parameter's value (a ChangeSet.bind value under its private name, or the caller's). A statement whose rows need an input that
 *    holds no fact writes and returns nothing, so it is not sent, nor, of a single statement, a part whose does: the
 *    statement is sent as the units of its other parts (runtime/write/parted.ts), and as none where no part is left.
 * 4. The call's transport, from its statements' Bind forms' values measured and none written (transport.ts
 *    transportOf): its inputs by their Bind arrays where every Bind fits, else by their stages, each statement then
 *    sent in its staged form after the copies of the stages it is the first to read. */
export const bindWrite = (
	flight: FlightWrite,
	inputs: BindInputs
): Result.Result<BindResult, EncodingFailure | FactsBound> =>
	Result.flatMap(admittedCall(flight, inputs.members), (admission) =>
		bindSettled(flight, { calls: [admission], params: inputs.params, transport: inputs.transport })
	)

/**
 * Steps 2 and 3 of `bindWrite` over calls each admitted once (`admittedCall`), settled as one call of their facts
 * concatenated (normalize.ts settledFacts): one call's binding, or a bulk loader's run of units', whose every fact is
 * admitted once whatever runs it is settled in.
 */
export const bindSettled = (
	flight: FlightWrite,
	inputs: SettledInputs
): Result.Result<BindResult, EncodingFailure | FactsBound> =>
	Result.flatMap(
		hostRows(flight, inputs),
		(rows): Result.Result<BindResult, EncodingFailure | FactsBound> =>
			rows.kind === "bound" ? boundStatements(flight, inputs, rows) : Result.ok(rows)
	)

/** A row `inserted` keys by its primary key, as it builds it: its cells so far, its first source's own until another adds
 * to them, and the families that scan it, still growing. */
interface KeyedRow {
	values: Cells
	readonly scanned: Array<CountedFamily>
}

/** The cells `under` with every cell `over` holds over them: a row of one relation two sources give, the second's
 * columns its own. */
const overlaid = (under: Cells, over: Cells): Cells => {
	const out = under.slice()
	for (const [at, value] of over.entries()) {
		if (value !== undefined) {
			out[at] = value
		}
	}
	return out
}

/** Whether a single input's act inserts rows: an insert, never a delete or a put. */
const insertsRows = (act: SingleAct): boolean => {
	switch (act.op) {
		case "insert":
			return true
		case "delete":
		case "put":
			return false
	}
}

/** What a statement of `step` does, as its executions are read (runtime/write/executions.ts ExecutionPart). */
const partOf = (step: OwnStep): ExecutionPart => {
	switch (step.kind) {
		case "carrier":
			return "fill"
		case "write":
		case "check":
		case "held":
		case "single":
		case "familyWrite":
		case "borrow":
			return "statement"
	}
}

/** A fact of a slot inserting a family's owner or appending its member (binding.ts OwnerSlot, FreshStratum `appended`)
 * as a fact of its relation: a query entry's in its target's words (witness.ts targetFact), which leaves out the counts
 * and ends it carries beside its head, the fill's to draw and the slot's family part to take back (OwnerSlot `family`),
 * and every field the entry fixes to a claim, which no fact the host holds states; one stated in the relation's own
 * words is its own. */
const slotFact = (stated: StatedIn, fact: Fact): Fact =>
	stated.kind === "entry" ? targetFact(stated.entry, fact) : fact

/** A part of a fresh fill filled, or its refusal (fill.ts filledEach). */
type FreshFill = Result.Result<unknown, EncodingFailure>

/**
 * What a fresh fill leaves (`freshOwners`): each owner slot's facts and, by stratum and relation, each nested owner's
 * rows, every one with the counts and ends of its counted families as its stratum's appends to it draw them; and, by
 * stratum and counted family, by its key, the members of its fresh groups as the fill drew them, each its fill's cells
 * and their texts (cells.ts CellRow), its own and every column the family draws on it (binding.ts FreshStratum
 * `fresh`), each group's in key order.
 */
interface FreshCounts {
	readonly slots: ReadonlyMap<ParamId, NormalizedSlot>
	readonly nested: ReadonlyMap<StratumAt, ReadonlyMap<StoredRelationName, ReadonlyArray<NestedRow>>>
	readonly members: ReadonlyMap<StratumAt, ReadonlyMap<FamilyKey, FreshMembers>>
}

/**
 * Each owner a stratum whose family statements run in the call's flight inserts (binding.ts FreshStratum), every row's
 * counts and ends drawn on the host by the filler from the stratum's own appended members naming it, its member slots'
 * facts and its nested rows as normalization leaves them (`normal`; runtime/write/fill.ts filler): an owner it inserts
 * is fresh, so those are its every member, and the filler reads no stored row. Its own insert carries them, so every CHECK over them and every member's axes meet its final values:
 * an owner slot's facts, filled as the ChangeSet's own rows, and a nested owner's rows, filled where the walk stands
 * them (nesting.ts NestedLayout position), whose other columns the walk filled, but each generated field over a count
 * or an end the fill draws, which the walk evaluated at the counts it drew and the fill evaluates again over its own
 * (binding.ts CountedFamily `drawn`).
 *
 * The fill draws each such group whole, its members with it, and its members are inserted as it drew them: the family's
 * additions statement takes them where the group holds no stored member, and its scan draws every other group
 * (write/family/additions.ts FreshGroups), so each group is drawn by one engine of the one rule (ir/fill.ts FillColumn).
 * A put's facts are filled as an insert's, the counts and ends its insert half carries where no row holds its key, but
 * none of its groups' members is offered (`puts`): its row may be a stored one, whose UPDATE keeps its stored counts
 * and ends, and a member's copy of one is the stored row's, which the fill never read, so the scan draws its groups
 * past the put, at the owner's row as it then stands, where the group holds no stored member as where it holds some.
 * A group's members are walked in key order, each key field by its carrier's order (scalar/values/identity.ts
 * compareValues), PostgreSQL's ORDER BY of the member key the scan's slots follow, so the slots, the successors and
 * the folds' planes the host draws are the scan's from slot 0 (test/pg/values/order.test.ts holds the order).
 *
 * A nested owner none of whose families the stratum appends to is filled already, and keeps its walked row: the walk
 * drew its counts and ends at its empty families' values, which no member changes. So the fill runs once for each owner
 * a member names, every family's group readers and key orders worked out once for the stratum.
 */
const freshOwners = (
	ctx: FillContext,
	fill: Filler,
	fresh: ReadonlyArray<FreshStratum>,
	normal: WriteRows,
	puts: ReadonlySet<ParamId>,
	cellsOf: (stratum: StratumAt, relation: StoredRelationName) => (values: Cells) => Cells
): Result.Result<FreshCounts, EncodingFailure> => {
	const slotsOut = new Map<ParamId, NormalizedSlot>()
	const nestedOut = new Map<StratumAt, Map<StoredRelationName, ReadonlyArray<NestedRow>>>()
	const membersOut = new Map<StratumAt, ReadonlyMap<FamilyKey, FreshMembers>>()
	const strata = filledEach(
		fresh,
		({ stratum: s, appended, counted: reached, fresh: layouts, owners, left }): FreshFill => {
			/** The columns of `relation`'s rows the stratum's fills leave to their statements (FreshStratum `left`). */
			const leftOf = (relation: StoredRelationName): ReadonlySet<ColumnKey> =>
				left.get(relation)?.pending ?? new Set()
			/** A counted family's group as the host matches a member to its owner by: every pair but those the call's one
			 * value fills on both sides, which every row of the call holds alike and none the host holds (FreshStratum
			 * `left`), each pair at its positions on both sides, by its values' text order. */
			const groupOf = (f: CountedFamily): ReadonlyArray<GroupField> => {
				const member = ctx.columns(f.member)
				const owner = ctx.columns(f.owner)
				return f.group
					.filter((g) => !leftOf(f.member).has(fieldColumnKey(g.member)))
					.map((g) => ({
						member: member.at(fieldColumnKey(g.member)),
						owner: owner.at(fieldColumnKey(g.owner)),
						order: textOrder(carrierSpecOf(g.member.type, ctx.codes))
					}))
			}
			/** A counted family's fresh layout, which the binding decided for every family the stratum reaches. */
			const layoutOf = (f: CountedFamily): LaidLayout =>
				defined(layouts.get(familyKey(f.id)), `the fresh layout of ${f.owner}.${f.count}`)
			/** A relation's appended members (fresh.ts MemberTable), its slots' facts', then its nested rows', each relation's
			 * read once. */
			const tables = new Map<StoredRelationName, MemberTable>()
			const tableOf = (relation: StoredRelationName): MemberTable =>
				tables.getOrInsertComputed(relation, () => {
					const columns = ctx.columns(relation)
					return memberTable([
						...appended.flatMap((a) =>
							a.relation === relation ? [factsSegment(a.stated, columns, normal.slot(a.slot))] : []
						),
						rowsSegment(normal.nested(s, relation))
					])
				})
			const counted = reached.filter((f) => tableOf(f.member).count > 0)
			/** Each counted family's appended members by the group they name, in its key order (fresh.ts FamilyGroups),
			 * and the members its fresh groups' fills drew, kept as the family's statement sends them. */
			const families = new Map(
				counted.map((f) => {
					const table = tableOf(f.member)
					const columns = ctx.columns(f.member)
					const layout = layoutOf(f)
					const groups = familyGroups(
						table,
						groupOf(f),
						layout.key.map((c) => ({
							at: columns.at(c.key),
							spec: carrierSpecOf(c.type, ctx.codes)
						}))
					)
					const kept = freshKeeper(
						table,
						groups.order,
						layoutPositions(columns, layout),
						[...layout.key, ...layout.columns].map((c) => c.type)
					)
					return [familyKey(f.id), { family: f, table, groups, kept }] as const
				})
			)
			const ownersFilled = filledEach(new Set(counted.map((f) => f.owner)), (owner): FreshFill => {
				const ownerColumns = ctx.columns(owner)
				const own = counted.filter((f) => f.owner === owner)
				/** Each column the fill draws on the owner (CountedFamily `drawn`: its families' counts and ends and each
				 * generated field over one), by key, at its position among the owner's columns: an earlier fill of the row drew
				 * none of them over these members, so the fill draws each of them again. */
				const drawnAt = new Map(
					own.flatMap((f) => f.drawn).map((key) => [key, ownerColumns.at(key)] as const)
				)
				const drawnPositions: ReadonlySet<number> = new Set(drawnAt.values())
				const grouped = own.map((f) =>
					defined(families.get(familyKey(f.id)), "a counted family's groups")
				)
				/** The members each family appends to the owner `row`: the run of its group's members in its key order. */
				const inputsOf = (row: CellRow) =>
					grouped.map((g) => ({ ...g, run: g.groups.of((at) => row.values[at]) }))
				/** An owner's cells with its counts and ends drawn from `inputs`, its appended members, where it stands, or the
				 * fill's refusal: the fill starts from its cells and their texts but those it draws, and each member from its
				 * cells in its family's table, made for this fill and kept by none. */
				const filledRow = (row: CellRow, position: FillAt, inputs: ReturnType<typeof inputsOf>) => {
					const values = row.values.slice()
					for (const at of drawnAt.values()) {
						values[at] = undefined
					}
					return Result.mapError(
						fill(
							{
								relation: owner,
								values,
								texts: textsWithout(row.texts, drawnPositions),
								families: inputs.map((g) => ({
									family: g.family.id,
									members: Array.from({ length: g.run.hi - g.run.lo }, (_, k): HostNode => {
										const member = defined(g.groups.order[g.run.lo + k], "a member's row")
										return {
											relation: g.family.member,
											values: g.table.cells(member),
											texts: g.table.texts(member),
											families: []
										}
									})
								}))
							},
							position,
							left
						),
						(stop) => fillRefusal(stop, slotPlace(owner))
					)
				}
				/** The members the fill of an owner drew, each family's group kept as the fill drew it. */
				const keepMembers = (filled: FilledNode, inputs: ReturnType<typeof inputsOf>): void => {
					for (const [place, g] of filled.families.entries()) {
						const input = defined(inputs[place], "the members a filled family was given")
						input.kept.keep(
							input.run.lo,
							input.run.hi,
							(k) => defined(g.members[k], "a member the fill drew").values
						)
					}
				}
				const { inserting, nested } = defined(owners.get(owner), `the fresh owner ${owner}`)
				const inserted = filledEach(inserting, ({ slot, stated, family }) => {
					const current = normal.slot(slot)
					/** The columns the fill draws among those the slot carries beside what its facts state (OwnerSlot
					 * `family`), in the owner's own words, each by its name and its position among the owner's columns: the
					 * only fields the fill writes back, so a field its facts state, by whatever name, keeps the value they
					 * state it at. */
					const carried = family.flatMap((c) => {
						const at = drawnAt.get(fieldColumnKey(c))
						return at === undefined ? [] : [[c.name, at, c.type] as const]
					})
					/** Each carried column's values, fact by fact, as the fill draws them (codec/facts.ts writtenColumn). */
					const drawnColumns = carried.map(
						([name, at, type]) => [name, at, writtenColumn(type, current.count)] as const
					)
					for (let place = 0; place < current.count; place += 1) {
						const row: CellRow = {
							values: factCells(ownerColumns, slotFact(stated, factAt(current, place))),
							texts: []
						}
						const inputs = inputsOf(row)
						const filled = filledRow(row, { kind: "top" }, inputs)
						if (!filled.ok) {
							return filled
						}
						if (!puts.has(slot)) {
							keepMembers(filled.value, inputs)
						}
						for (const [, at, values] of drawnColumns) {
							values.set(place, filled.value.values[at])
						}
					}
					slotsOut.set(
						slot,
						refilledSlot(
							current,
							new Map(
								drawnColumns.map(
									([name, , values]) => [name, values.column(current.count)] as const
								)
							)
						)
					)
					return Result.ok(undefined)
				})
				if (!inserted.ok || nested.kind === "none") {
					return inserted
				}
				const ownerCells = cellsOf(s, owner)
				const nestedFilled = filledEach(normal.nested(s, owner), (row) => {
					const inputs = inputsOf(row)
					return inputs.every((i) => i.run.hi === i.run.lo)
						? Result.ok(row)
						: Result.map(filledRow(row, nested.position, inputs), (filled) => {
								keepMembers(filled, inputs)
								const { values: drawn, texts } = filled
								return { ...row, values: drawn, texts, cells: ownerCells(drawn) }
							})
				})
				if (nestedFilled.ok) {
					const byRelation =
						nestedOut.get(s) ?? new Map<StoredRelationName, ReadonlyArray<NestedRow>>()
					byRelation.set(owner, nestedFilled.value)
					nestedOut.set(s, byRelation)
				}
				return nestedFilled
			})
			return Result.map(ownersFilled, () => {
				membersOut.set(
					s,
					new Map(Array.from(families, ([key, g]) => [key, g.kept.done()] as const))
				)
			})
		}
	)
	return Result.map(strata, () => ({ slots: slotsOut, nested: nestedOut, members: membersOut }))
}
