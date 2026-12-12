import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import { mapNonEmpty, type NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import { compareCodePoints } from "@bjornpagen/grizzle-text/text"
import { bytesSend, measuredArray } from "#compiler/codec/binary.ts"
import {
	besides,
	columnOf,
	concatenated,
	factOrder,
	spelledTextsOf,
	without,
	writtenColumn
} from "#compiler/codec/facts.ts"
import { encodeFailure, factPlace, slotPlace } from "#compiler/codec/fault.ts"
import {
	positionalColumns,
	type RelationNormalizer,
	relationNormalizer
} from "#compiler/codec/recordset.ts"
import { carrierSpecOf } from "#compiler/codec/scalar.ts"
import { nominal } from "#compiler/core/brand.ts"
import type { FamilyName } from "#compiler/core/causes.ts"
import type { EncodingFailure } from "#compiler/core/errors.ts"
import type { LawId, ParamId, RoleRelationName, StoredRelationName } from "#compiler/core/ids.ts"
import { sortInPlace, sortPlaces } from "#compiler/core/order.ts"
import { compareTextLists, FactTally } from "#compiler/core/text.ts"
import type { MeasuredArray } from "#compiler/core/wire.ts"
import type { Codebook } from "#compiler/ir/codes.ts"
import { type CalendarDate, dayNumber } from "#compiler/ir/date.ts"
import type { ExprTable, TypedLiteral } from "#compiler/ir/expr.ts"
import { fieldColumnKey, type RangeType } from "#compiler/ir/law.ts"
import {
	type ValuesColumn,
	type FactsColumn,
	type FactsBound,
	factsBoundAt,
	type KeyedFacts,
	type KeyNormalized,
	type LiteralBound,
	type MessageBound,
	type NormalFacts
} from "#compiler/ir/products.ts"
import type { Heading } from "#compiler/ir/rel.ts"
import { type ScalarType, type RangeCarrier, rangeOf } from "#compiler/ir/scalar.ts"
import type { StratumAt } from "#compiler/ir/stratum.ts"
import {
	levelOrder,
	type NestedReading,
	type NestedShape
} from "#compiler/runtime/write/addition.ts"
import { type Columns, textAt } from "#compiler/runtime/write/cells.ts"
import { keptReads } from "#compiler/runtime/write/decoded.ts"
import {
	type EvaluatedRelation,
	evaluatedRelation,
	filledEach,
	fillRefusal,
	type Generation,
	generation,
	type HostEvaluator,
	keyHostOf,
	type StatementFills
} from "#compiler/runtime/write/fill.ts"
import {
	heldRoots,
	nestedConflict,
	type NestedRow,
	nestedRowsOf,
	type NestedSet,
	nestedSet,
	type NestedWalk,
	type NestingData,
	statementFills,
	type Level,
	type Walked,
	walkedRoots
} from "#compiler/runtime/write/nesting.ts"
import { type KeyWitness, keyWitness } from "#compiler/runtime/write/outcome.ts"
import type { Fact } from "#compiler/runtime/write/rows.ts"
import type { Transport } from "#compiler/runtime/write/transport.ts"
import { hostOfLiteral } from "#compiler/scalar/compute/literal.ts"
import { DigestBook } from "#compiler/scalar/values/bytes.ts"
import {
	admitted,
	type CarrierSpec,
	hostOf,
	keyOrder,
	keyText,
	type TextOrder
} from "#compiler/scalar/values/identity.ts"
import type { RangeValue } from "#compiler/scalar/values/range.ts"
import type { KeyHost } from "#compiler/types/changeset/changeset.ts"
import type { SingleAct, SlotFacts } from "#compiler/write/frontend/compile.ts"

/** A slot's normal facts (ir/products.ts NormalFacts): the distinct admitted facts, in canonical order of their
 * identities, which every placeholder of the slot encodes without normalizing them again. */
export type NormalizedSlot = KeyNormalized & {
	readonly slot: SlotData
	readonly count: number
}

/** The one mint of KeyNormalized: a slot's normal facts after normalization's same-key checks. */
const keyNormalized = nominal<KeyedFacts, KeyNormalized>()

/**
 * A slot's normal facts with the binary array of each of its bytes columns (ir/products.ts KeyedFacts), each measured
 * once from its facts' values, in their canonical order (codec/binary.ts measuredArray, bytesSend), and written once
 * before its flight: the one copy the write makes of a member's bytes, which every placeholder of the column carries. An
 * array no message carries is its LiteralBound before any SQL is sent, and a value its caller changed since admission
 * its EncodingFailure as the array is written.
 */
const keyedFacts = (
	slot: SlotData,
	relation: RoleRelationName,
	normal: NormalFacts
): Result.Result<KeyedFacts, LiteralBound> => {
	const binary = new Map<string, MeasuredArray>()
	for (const field of slot.heading) {
		if (field.type.carrier !== "bytes") {
			continue
		}
		const array = measuredArray(
			bytesSend,
			relation,
			field.name,
			((column) => ({
				length: column.length,
				at: (row: number) => hostOf("bytes", column.at(row))
			}))(columnOf(normal, field.name))
		)
		if (!array.ok) {
			return array
		}
		binary.set(field.name, array.value)
	}
	return Result.ok({ ...normal, binary })
}

/**
 * A slot's normal facts with `columns` beside their own, each a field no identity of theirs holds, the facts and their
 * order kept: the facts of an owner the stratum inserts with its counts and ends its members' appends draw
 * (runtime/write/bind.ts freshOwners). The brand's claim, that no two facts share a key, still holds: bind refills only
 * fields no key of the owner reads, so every key value is the one the same-key checks judged.
 */
export const refilledSlot = (
	slot: NormalizedSlot,
	columns: ReadonlyMap<string, ValuesColumn>
): NormalizedSlot => {
	const normal = besides(slot, columns)
	return Object.freeze({
		...keyNormalized({ ...normal, binary: slot.binary }),
		slot: slot.slot,
		count: normal.count
	})
}

/**
 * A same-key conflict between two additions, or two deletions, of one stratum: invariant-rejected with the key law and
 * its description, refused by the key's constraint on the table of `relation`, the stored relation the facts write;
 * its witness is the key values the host holds, in the words the facts were stated in: a query entry's head fields under
 * the entry's name, where the facts are written through one; and `called`, the key's fields the facts leave out and the
 * call computes, one value for every row of the call at `stratum` (HostKey `called`), which the bind completes the
 * witness with (runtime/write/bind.ts), so it names the whole key a write stating them names.
 */
interface KeyRefusal extends KeyConflict {
	readonly stratum: StratumAt
}

/** A same-key conflict as one stratum's checks find it (`KeyRefusal`), before its stratum is named. */
interface KeyConflict {
	readonly kind: "keyConflict"
	readonly relation: StoredRelationName
	readonly law: LawId
	readonly witness: KeyWitness
	/** The name the witness names the relation by, the one the facts are stated in (CheckedFacts `stated`). */
	readonly stated: RoleRelationName
	readonly called: ReadonlyArray<KeySpec>
}

export interface Normalized {
	readonly kind: "normalized"
	readonly slots: ReadonlyMap<ParamId, NormalizedSlot>
	/** Each stratum's nested rows, by reached member relation, one at each key (nesting.ts NestedSet), in the order they
	 * are inserted. */
	readonly nested: ReadonlyMap<StratumAt, ReadonlyMap<StoredRelationName, ReadonlyArray<NestedRow>>>
}

export type Normalization = Normalized | KeyRefusal

/** The facts each member slot of the ChangeSet value supplies: its array's. */
export type MemberFacts = ReadonlyMap<string, Iterable<unknown>>

/** A member slot as normalization reads it (frontend/compile.ts MemberSlot): its parameter, and the fields its facts
 * carry, in heading order. */
export interface SlotData {
	readonly slot: ParamId
	readonly heading: Heading
}

/** A count or an end an owner's slot carries beyond its facts, at its start: a count at 0, an end at its accumulated
 * field's start. */
export interface StartData {
	readonly name: string
	readonly start:
		| { readonly kind: "zero" }
		| { readonly kind: "literal"; readonly type: ScalarType; readonly literal: TypedLiteral }
}

/**
 * An enumerated input as a binding holds it (frontend/compile.ts EnumeratedInput): its members by name, and what admits
 * their facts: a single input's `admitted`, and a nested input's its nesting's own row, its slot's heading.
 */
export type InputData =
	| {
			readonly kind: "single"
			readonly act: SingleAct
			readonly slot: SlotData
			readonly members: NonEmptyReadonlyArray<string>
			readonly admitted: Heading
			readonly starts: ReadonlyArray<StartData>
	  }
	| {
			readonly kind: "nested"
			readonly act: Extract<SingleAct, { readonly op: "insert" }>
			readonly slot: SlotData
			readonly nesting: NestingData
			readonly reached: ReadonlyMap<StoredRelationName, HostChecks>
			readonly members: NonEmptyReadonlyArray<string>
	  }

/** A slot group as a binding holds it (frontend/compile.ts SlotGroup): its stratum, its written relation by name, its
 * facts as the host checks them, and its inputs. */
export interface GroupData {
	readonly stratum: StratumAt
	readonly relation: StoredRelationName
	readonly facts: SlotFacts
	readonly inputs: NonEmptyReadonlyArray<InputData>
}

/** A member an enumerated input reads, by its member slot's name, with what admits its facts, whose faults name it. */
interface InputMember<N> {
	readonly name: string
	readonly normalize: N
}

/** An enumerated input as normalization runs it (`InputData`), each member with the normalizer that admits its facts,
 * and a single input with the key generations its slot's heading lists, which its facts are filled with
 * (`SlotFill`). */
type BindInput =
	| {
			readonly kind: "single"
			readonly act: SingleAct
			readonly slot: SlotData
			readonly members: NonEmptyReadonlyArray<InputMember<RelationNormalizer>>
			readonly starts: ReadonlyArray<{ readonly name: string; readonly value: unknown }>
			readonly fill: SlotFill
	  }
	| {
			readonly kind: "nested"
			readonly act: Extract<SingleAct, { readonly op: "insert" }>
			readonly slot: SlotData
			readonly nesting: NestingData
			/** The columns its walk leaves to its family statement (nesting.ts statementFills). */
			readonly fills: StatementFills
			readonly reached: ReadonlyMap<StoredRelationName, CheckedFacts>
			readonly members: NonEmptyReadonlyArray<InputMember<RelationNormalizer>>
	  }

/** A slot group as normalization runs it (`GroupData`), under the installation's codes: its written relation is its
 * facts' (`CheckedFacts`). */
export interface BindGroup {
	readonly stratum: StratumAt
	readonly facts: CheckedFacts
	readonly inputs: NonEmptyReadonlyArray<BindInput>
}

/**
 * What a single input's facts are filled with before any is judged (`filledFacts`): the fields its admission heading
 * states, as the evaluator reads them (fill.ts EvaluatedRelation), and each key generation its slot's heading lists, by
 * its field, the column its statement writes and PostgreSQL's CHECK proves again (ir/law.ts FieldWriting
 * `keyGenerated`). A slot of none fills nothing.
 */
interface SlotFill {
	readonly stated: EvaluatedRelation
	readonly generations: ReadonlyArray<{ readonly field: string; readonly generation: Generation }>
}

/**
 * The single input's facts `stated`, member `member`'s, with each key generation's column filled beside them
 * (`SlotFill`), each fact's value the generation over its fields, its identity the one admission gave it, since a key
 * generation is a function of the fields it reads; or their refusal, as every fill of many rows refuses (fill.ts
 * filledEach): an expression the host cannot evaluate over a fact is an encoding failure at the member slot (fill.ts
 * fillRefusal).
 */
const filledFacts = (
	fill: SlotFill,
	evaluate: HostEvaluator,
	member: string,
	stated: NormalFacts
): Result.Result<NormalFacts, EncodingFailure> => {
	if (fill.generations.length === 0) {
		return Result.ok(stated)
	}
	const generated = fill.generations.map(({ field, generation: g }) => ({
		field,
		g,
		filled: writtenColumn(g.type, stated.count)
	}))
	for (let row = 0; row < stated.count; row += 1) {
		const read = (field: string): unknown => stated.columns.get(field)?.at(row)
		for (const { g, filled } of generated) {
			const value = generation(evaluate, fill.stated, g, read)
			if (!value.ok) {
				return Result.err(fillRefusal(value.error, slotPlace(member)))
			}
			filled.set(row, value.value)
		}
	}
	return Result.ok(
		besides(
			stated,
			new Map(generated.map((g) => [g.field, g.filled.column(stated.count)] as const))
		)
	)
}

/** The member slots a compiled ChangeSet reads, each once, in the order its slot groups name them: the slots whose
 * facts `MemberFacts` must hold. */
export const memberSlots = (groups: ReadonlyArray<GroupData>): ReadonlyArray<string> => [
	...new Set(groups.flatMap((g) => g.inputs.flatMap((i) => i.members)))
]

/**
 * How the same-key checks read one kind of entry: their canonical order, the order they are judged in; the order of two
 * entries' keys at some fields, field by field by their key texts (identity.ts keyOrder: a float's -0 and +0 one key, as
 * PostgreSQL's equality holds them), two entries one key exactly where it holds them equal; and an entry's value of a
 * field, which a range's overlap and a refusal's witness read; each reader built once for its fields and read per entry.
 * A slot's admitted facts are read at their place among the stratum's additions, off their columns (`factReading`), a
 * nested row at its cells' positions, its texts the ones its write holds (`rowReading`), so no entry is read through a
 * record of its fields.
 */
interface EntryReading<E> {
	readonly order: (a: E, b: E) => number
	readonly key: (fields: ReadonlyArray<KeySpec>) => (a: E, b: E) => number
	readonly value: (field: string) => (entry: E) => unknown
}

/** The order of entries `a` and `b` field by field, each field's by `orders`' order of its value as `values` reads it. */
const fieldsOrder =
	<E>(
		fields: ReadonlyArray<{ readonly value: (entry: E) => unknown; readonly order: TextOrder }>
	) =>
	(a: E, b: E): number => {
		for (const field of fields) {
			const order = field.order(field.value(a), field.value(b))
			if (order !== 0) {
				return order
			}
		}
		return 0
	}

/**
 * A stratum's admitted additions of one relation as the checks read them (`EntryReading`), each by its place among them:
 * `inputs`' facts in their order, a put's before an insert's, each fact's fields read off its input's columns, in their
 * identities' canonical order (codec/facts.ts factOrder), its key by its values' key texts' order (identity.ts
 * keyOrder), the key's fields in name order, the order of their identity, so a key whose fields lead it is in order
 * wherever the facts are.
 */
const factReading = (inputs: ReadonlyArray<NormalFacts>): EntryReading<number> => {
	const starts = inputs.map((_, k) => inputs.slice(0, k).reduce((n, facts) => n + facts.count, 0))
	/** The input `place` is of: the last whose start it is at or past. */
	const sideOf = (place: number): number => {
		let side = inputs.length - 1
		while (side > 0 && place < defined(starts[side], "an input's start")) {
			side -= 1
		}
		return side
	}
	const rowOf = (place: number, side: number): number =>
		place - defined(starts[side], "an input's start")
	const orders = inputs.map((a) => inputs.map((b) => factOrder(a, b)))
	/**
	 * A key field as the check reads it: a `spelled` identity field by the texts its admission worked out, its key text
	 * of each (identity.ts keyText), any other by its values in their key order (identity.ts keyOrder).
	 */
	const keyField = (field: string, spec: CarrierSpec) => {
		const texts = inputs.flatMap((input) => {
			const own = spelledTextsOf(input, field)
			return own === undefined ? [] : [own]
		})
		if (inputs.length === 0 || texts.length < inputs.length) {
			return { value: value(field), order: keyOrder(spec) }
		}
		return {
			value: (place: number): unknown => {
				const side = sideOf(place)
				return keyText(spec, defined(texts[side], "an input's texts").at(rowOf(place, side)))
			},
			order: (x: unknown, y: unknown) => compareCodePoints(String(x), String(y))
		}
	}
	const value = (field: string) => {
		const columns = inputs.map((input) => input.columns.get(field))
		return (place: number): unknown => {
			const side = sideOf(place)
			return columns[side]?.at(rowOf(place, side))
		}
	}
	return {
		order: (a, b) => {
			const x = sideOf(a)
			const y = sideOf(b)
			return defined(defined(orders[x], "an input's orders")[y], "an input's order")(
				rowOf(a, x),
				rowOf(b, y)
			)
		},
		key: (fields) =>
			fieldsOrder(
				fields
					.toSorted((x, y) => compareCodePoints(x.field, y.field))
					.map(({ field, spec }) => keyField(field, spec))
			),
		value
	}
}

/** A nested row's reading (`EntryReading`), a relation's of `columns`: in its identities' canonical order, an admitted
 * fact's, each field read at its column's position among the relation's, its key by the key texts of the texts its
 * write holds (cells.ts textAt, identity.ts keyText). */
const rowReading = (columns: Columns): EntryReading<NestedRow> => ({
	order: (a, b) => compareTextLists(a.identity, b.identity),
	key: (fields) =>
		fieldsOrder(
			fields.map(({ field, spec }) => {
				const at = columns.at(fieldColumnKey({ name: field }))
				return {
					value: (row: NestedRow) => keyText(spec, textAt(row.values, row.texts, at, spec)),
					order: (x: unknown, y: unknown) => compareCodePoints(String(x), String(y))
				}
			})
		),
	value: (field) => {
		const at = columns.at(fieldColumnKey({ name: field }))
		return (row) => row.values[at]
	}
})

/**
 * The admitted facts of `facts`, member `member`'s, against a slot's heading, by its member's normalizer, refused with
 * the codec's fault at the member slot. The codec checks no key: normalization refuses a same-key pair itself (step 3).
 * Its facts are read first, none of their bytes read (codec/recordset.ts ReadRelation), or, where `facts` is an array
 * decode admitted, its facts read under an equal heading, taken as decode read them (runtime/write/decoded.ts
 * keptReads); then an input whose arrays no Bind message of `transport` carries, with the statement's own fields and
 * its placeholders, is refused as its MessageBound before any is: before a digest is worked out or a copy made.
 *
 * The codec's identities are factIdentity's over the slot heading, the identity this module keys facts by.
 */
const admit = (
	normalize: RelationNormalizer,
	member: string,
	facts: Iterable<unknown>,
	book: DigestBook,
	transport: Transport,
	stated: FactTally
): Result.Result<NormalFacts, EncodingFailure | MessageBound | FactsBound> => {
	const kept = keptReads(facts, normalize.plan)
	const read = kept === undefined ? normalize.read(facts, stated) : normalize.kept(kept, stated)
	if (!read.ok) {
		return read
	}
	const bytes =
		transport.frame.statement + normalize.columns * transport.frame.parameter + read.value.together
	if (bytes > transport.messageBytes) {
		return Result.err({
			_tag: "MessageBound",
			input: member,
			bytes,
			limit: transport.messageBytes
		})
	}
	return normalize.admit(read.value, book)
}

/** A key field of a fact, by the name the fact holds it under, and its type: a field the fact states, or a key
 * generation, which the host fills before any key is compared (`KeyGeneration`, `filledFacts`). */
export interface HostKeyField {
	readonly field: string
	readonly type: ScalarType
}

/**
 * A key generation of a written relation (ir/law.ts FieldWriting `keyGenerated`): its field, its type and the table of
 * the expression it is generated by, which the host fills every stated fact's value of by its one generation (fill.ts
 * generation) before any key is compared or any row is sent (`filledFacts`), whichever keys the host checks.
 */
export interface KeyGeneration {
	readonly field: string
	readonly type: ScalarType
	readonly generation: ExprTable
}

/** The host's same-key checks of one written relation's additions (see `normalizeChangeSet`, step 3), decided with the
 * relation: each declared key's law and fields, primary key first, but a key over a generated field PostgreSQL computes,
 * which the host never holds, so the statement that writes the facts compares them there (insert/unique.ts
 * `hostHeld`), a key generation being one the host fills; and each range key whose pairs are the host's, the primary
 * key's and each candidate key's the probe leaves to it (write/normalize/normalize.ts hostPaired), its law, its compared
 * fields and its range field. A conflict at a range key names its compared fields, then its range field. Each compares
 * every addition, or the ones it names (`AdditionOp`). */
export interface HostChecks {
	readonly keys: ReadonlyArray<HostKey>
	readonly ranges: ReadonlyArray<HostRangeKey>
}

/** A declared key the host compares a relation's additions at: its law, its fields, and whose additions it compares
 * (`KeyCompares`). */
export interface HostKey {
	readonly law: LawId
	readonly fields: ReadonlyArray<HostKeyField>
	/** The key's fields its facts leave out and the call computes, one value for every row of the call (ir/instant.ts
	 * Stamp `call`), which the host compares no fact at and names in a conflict's witness from the call (`KeyRefusal`). */
	readonly called: ReadonlyArray<HostKeyField>
	readonly compares: KeyCompares
}

/** A range key the host compares a relation's additions at (`HostChecks`), and whose additions it compares
 * (`KeyCompares`). */
export interface HostRangeKey {
	readonly law: LawId
	readonly equal: ReadonlyArray<HostKeyField>
	readonly range: { readonly field: string; readonly type: RangeType }
	/** The compared fields its facts leave out and the call computes (HostKey `called`). */
	readonly called: ReadonlyArray<HostKeyField>
	readonly compares: KeyCompares
}

/**
 * The operation whose additions of a stratum's one relation a key or range key over a field the stratum's insert or put
 * computes compares: every row of the call holds the call's one value of that field (ir/instant.ts Stamp `call`),
 * which only the statement that writes the rows computes, so the key compares the computing op's additions alone at its
 * other fields, which tell two rows of one call apart, and the other op's alone at all of its fields. A put and an
 * inserted fact meet at such a key in their statements, the insert after the put (write/frontend/schedule.ts), whose
 * arbiter or probe meets the put's fact as a stored one. Every other key compares every addition.
 */
type AdditionOp = "put" | "insert"

/** Whose additions a checked key compares: every addition's, or one kind's (`AdditionOp`). */
export type KeyCompares = "every" | AdditionOp

/** A key field as the host compares facts at it: its name, and its carrier's spec under the installation's codes. */
interface KeySpec {
	readonly field: string
	readonly spec: CarrierSpec
}

/** A declared key as the host compares facts at it (`HostKey`), each field by its spec. */
interface CheckedKey {
	readonly law: LawId
	readonly fields: ReadonlyArray<KeySpec>
	readonly called: ReadonlyArray<KeySpec>
	readonly compares: KeyCompares
}

/** The host's same-key checks under the installation's codes (`HostChecks`): each key's fields by their specs, and each
 * range key's compared fields, its range field's range spec and the fields a conflict at it names. */
interface CheckedKeys {
	readonly keys: ReadonlyArray<CheckedKey>
	readonly ranges: ReadonlyArray<{
		readonly law: LawId
		readonly equal: ReadonlyArray<KeySpec>
		readonly range: {
			readonly field: string
			readonly spec: Extract<CarrierSpec, { readonly carrier: RangeCarrier }>
		}
		readonly witness: ReadonlyArray<KeySpec>
		readonly called: ReadonlyArray<KeySpec>
		readonly compares: KeyCompares
	}>
}

/**
 * A slot group's facts as the host checks them under the installation's codes (`SlotFacts`): `stated`, the name of the
 * relation they are stated in, which a fault and a refusal's witness name them by, the stored relation's own or a
 * query entry's; `relation`, the stored relation they write, a query entry's target, whose declared keys the checks
 * compare and whose table's constraints refuse a pair at one; and the checks.
 */
interface CheckedFacts {
	readonly stated: RoleRelationName
	readonly relation: StoredRelationName
	readonly host: CheckedKeys
}

/** The host checks `host` of facts of the stored relation `relation`, stated in `stated`, under the installation's
 * codes, built once (`CheckedFacts`). */
const checkedFacts = (
	stated: RoleRelationName,
	relation: StoredRelationName,
	host: HostChecks,
	codes: Codebook
): CheckedFacts => {
	const specOf = (f: HostKeyField): KeySpec => ({
		field: f.field,
		spec: carrierSpecOf(f.type, codes)
	})
	return Object.freeze({
		stated,
		relation,
		host: Object.freeze({
			keys: host.keys.map((k) => ({
				law: k.law,
				fields: k.fields.map(specOf),
				called: k.called.map(specOf),
				compares: k.compares
			})),
			ranges: host.ranges.map((check) => {
				const equal = check.equal.map(specOf)
				const range = {
					field: check.range.field,
					spec: {
						carrier: check.range.type.carrier,
						width: defined(rangeOf(check.range.type), "a range field's range").range.width
					}
				}
				return {
					law: check.law,
					equal,
					range,
					witness: [...equal, { field: range.field, spec: range.spec }],
					called: check.called.map(specOf),
					compares: check.compares
				}
			})
		})
	})
}

/** The name of the relation a slot group's facts are stated in: its written relation's own, or its query entry's. */
const statedName = (group: GroupData): RoleRelationName => {
	const stated = group.facts.stated
	switch (stated.kind) {
		case "relation":
			return group.relation
		case "entry":
			return stated.entry.entry
	}
}

/**
 * A slot group as normalization runs it (`BindGroup`), built once from its data under the installation's codes: each
 * member's normalizer over the heading its facts are admitted by, the name a refusal locates being the relation its
 * facts are stated in (the stored relation's own, or a query entry's), each single input's starts as their host
 * values, and its facts' checks by their specs.
 */
export const bindGroup = (group: GroupData, codes: Codebook): BindGroup => {
	const stated = statedName(group)
	const facts = checkedFacts(stated, group.relation, group.facts.host, codes)
	const normalizer =
		(heading: Heading) =>
		(member: string): RelationNormalizer =>
			relationNormalizer({
				relation: stated,
				columns: positionalColumns(heading),
				slot: { kind: "slot", name: member },
				codes
			})
	const startOf = (st: StartData): unknown =>
		st.start.kind === "zero" ? 0n : hostOfLiteral(st.start.type.carrier, st.start.literal)
	/** Each key generation of the group's written relation, by its field, as the host fills it (fill.ts Generation). */
	const generations = new Map(
		group.facts.generations.map((g) => [g.field, { expr: g.generation, type: g.type }])
	)
	/** A single input's fill (`SlotFill`): each key generation its slot's heading lists, every one its statement writes,
	 * whichever keys the host checks, so the checks the facts meet and the rows the statement sends hold exactly the
	 * values PostgreSQL's CHECK proves. */
	const fillOf = (input: Extract<InputData, { readonly kind: "single" }>): SlotFill => ({
		stated: evaluatedRelation(input.admitted),
		generations: input.slot.heading.flatMap((column) => {
			const generated = generations.get(column.name)
			return generated === undefined ? [] : [{ field: column.name, generation: generated }]
		})
	})
	const inputOf = (input: InputData): BindInput => {
		switch (input.kind) {
			case "single": {
				const admitBy = normalizer(input.admitted)
				return {
					kind: "single",
					act: input.act,
					slot: input.slot,
					members: mapNonEmpty(input.members, (name) => ({ name, normalize: admitBy(name) })),
					starts: input.starts.map((st) => ({ name: st.name, value: startOf(st) })),
					fill: fillOf(input)
				}
			}
			case "nested": {
				const admitBy = normalizer(input.slot.heading)
				return {
					kind: "nested",
					act: input.act,
					slot: input.slot,
					nesting: input.nesting,
					fills: statementFills(input.nesting),
					reached: new Map(
						[...input.reached].map(
							([name, host]) => [name, checkedFacts(name, name, host, codes)] as const
						)
					),
					members: mapNonEmpty(input.members, (name) => ({ name, normalize: admitBy(name) }))
				}
			}
		}
	}
	return Object.freeze({
		stratum: group.stratum,
		facts,
		inputs: mapNonEmpty(group.inputs, inputOf)
	})
}

/** Entries in their canonical order. */
const sorted = <E>(reading: EntryReading<E>, entries: FactsColumn<E>): FactsColumn<E> => {
	const list: Array<E> = []
	for (let k = 0; k < entries.length; k += 1) {
		list.push(entries.at(k))
	}
	const inOrder = sortInPlace(list, reading.order)
	return { length: inOrder.length, at: (k) => defined(inOrder[k], "an entry") }
}

/** An admitted range: a nonempty half-open interval of integers, bigints or dates. */
type HostRange = RangeValue<number> | RangeValue<bigint> | RangeValue<CalendarDate>

/** A range endpoint's position on its line: an integer itself, a date its day number. */
const position = (endpoint: HostRange["start"]): bigint =>
	typeof endpoint === "string" ? BigInt(dayNumber(endpoint)) : BigInt(endpoint)

/** RangeValue starts by position. */
const rangeStartOrder = (a: HostRange["start"], b: HostRange["start"]): number => {
	const x = position(a)
	const y = position(b)
	return x < y ? -1 : x > y ? 1 : 0
}

/** A refused entry's values at a key's fields, read by `value` (`EntryReading`), each narrowed by its field's carrier
 * (`admitted`). */
const keyValues = <E>(
	value: EntryReading<E>["value"],
	entry: E,
	fields: ReadonlyArray<KeySpec>
): Readonly<Record<string, KeyHost>> =>
	Object.freeze(
		Object.fromEntries(
			fields.map(({ field, spec }) => [field, keyHostOf(admitted(spec, value(field)(entry)))])
		)
	)

/** The refusal of two additions or two deletions of `facts`'s relation at one key, `entry` the later, read by `value`:
 * the key's constraint on the stored relation's table, its witness `entry`'s key in the words the facts are stated in. */
const conflictOf = <E>(
	facts: CheckedFacts,
	value: EntryReading<E>["value"],
	entry: E,
	key: { readonly law: LawId; readonly called: ReadonlyArray<KeySpec> },
	fields: ReadonlyArray<KeySpec>
): KeyConflict => ({
	kind: "keyConflict",
	relation: facts.relation,
	law: key.law,
	witness: keyWitness(facts.stated, keyValues(value, entry, fields)),
	stated: facts.stated,
	called: key.called
})

/** A nested fact's field, by its name. */
const byName =
	(field: string) =>
	(fact: Fact): unknown =>
		fact[field]

/** The refusal of two nested facts or rows of `facts`'s relation at its primary key, the key a nested set holds them
 * by, `entry` the later, read by `value`. */
const primaryConflict = <E>(
	facts: CheckedFacts,
	value: EntryReading<E>["value"],
	entry: E
): KeyConflict => {
	const [primary] = facts.host.keys
	if (primary === undefined) {
		defect(`the primary key of ${facts.relation}, which a nested write keys its rows by`)
	}
	return conflictOf(facts, value, entry, primary, primary.fields)
}

/** A stratum's additions of one relation, its puts' and its inserted facts' apart, which a key over a field its insert
 * computes compares each alone (`KeyCompares`). */
interface Additions<E> {
	readonly put: FactsColumn<E>
	readonly insert: FactsColumn<E>
}

/** Places `from` up to `to`, each its own value: a stratum's additions by their places among them, held in no array. */
const placesFrom = (from: number, to: number): FactsColumn<number> => ({
	length: to - from,
	at: (k) => from + k
})

/** The entries of `list` as a column. */
const listColumn = <E>(list: ReadonlyArray<E>): FactsColumn<E> => ({
	length: list.length,
	at: (k) => defined(list[k], "an entry")
})

/** The additions a key or range key compares (`KeyCompares`), in the order `additions` holds them: every one, the puts'
 * then the inserted facts', read through the two, or one kind's. */
const compared = <E>(compares: KeyCompares, additions: Additions<E>): FactsColumn<E> => {
	if (compares !== "every") {
		return additions[compares]
	}
	const { put, insert } = additions
	return {
		length: put.length + insert.length,
		at: (k) => (k < put.length ? put.at(k) : insert.at(k - put.length))
	}
}

/**
 * Each run of `entries` sharing a key under `byKey`, two or more long, as their places in `entries`, ascending: the
 * places sorted by key, ties by place, and cut where the key changes. None where `entries` stand strictly in key order,
 * which one scan finds, with no sort.
 */
const keyRuns = <E>(
	entries: FactsColumn<E>,
	byKey: (a: E, b: E) => number
): ReadonlyArray<Uint32Array> => {
	const at = (place: number): E => entries.at(place)
	let ordered = true
	for (let place = 1; place < entries.length; place += 1) {
		if (byKey(at(place - 1), at(place)) >= 0) {
			ordered = false
			break
		}
	}
	if (ordered) {
		return []
	}
	const places = Uint32Array.from({ length: entries.length }, (_, place) => place)
	sortPlaces(places, (i, j) => byKey(at(i), at(j)) || i - j)
	const runs: Array<Uint32Array> = []
	let start = 0
	for (let k = 1; k <= places.length; k += 1) {
		if (
			k === places.length ||
			byKey(at(defined(places[k - 1], "a place")), at(defined(places[k], "a place"))) !== 0
		) {
			if (k - start >= 2) {
				runs.push(places.subarray(start, k))
			}
			start = k
		}
	}
	return runs
}

/**
 * The first of one relation's facts, in canonical order, sharing a declared key's value with an earlier one of another
 * identity under `order`, the keys tried primary key first, each over the additions it compares, `inOrder`'s: of each run
 * of one key (`keyRuns`), the first entry whose identity differs from the one before it, and of those the first in
 * `inOrder`'s order, which is canonical order wherever the check names a refusal.
 */
const keyConflictIn = <E>(
	facts: CheckedFacts,
	reading: EntryReading<E>,
	inOrder: (compares: KeyCompares) => FactsColumn<E>
): KeyConflict | undefined => {
	for (const key of facts.host.keys) {
		const { fields } = key
		const entries = inOrder(key.compares)
		const at = (place: number): E => entries.at(place)
		let first: number | undefined
		for (const run of keyRuns(entries, reading.key(fields))) {
			const k = run.findIndex(
				(place, i) => i > 0 && reading.order(at(defined(run[i - 1], "a place")), at(place)) !== 0
			)
			const place = run[k]
			if (place !== undefined && (first === undefined || place < first)) {
				first = place
			}
		}
		if (first !== undefined) {
			return conflictOf(facts, reading.value, at(first), key, fields)
		}
	}
	return undefined
}

/**
 * Same-key refusal over one stratum's additions of one relation (`normalizeChangeSet`, step 3): the first addition, in
 * canonical order, sharing a declared key's value with an earlier one of another identity, the keys tried primary key
 * first; then the first whose range overlaps an earlier one's at equal scalar fields. Whether two additions of
 * different identities share a key's value depends on the set alone, since a key that holds two identities holds two
 * that stand next to each other in canonical order, so a relation of no range key is first asked in the order its
 * entries came in, with no sort: only a write it refuses is sorted, to name the refusal canonical order finds first.
 */
const sameKey = <E>(
	facts: CheckedFacts,
	reading: EntryReading<E>,
	additions: Additions<E>
): KeyConflict | undefined => {
	if (
		facts.host.ranges.length === 0 &&
		keyConflictIn(facts, reading, (compares) => compared(compares, additions)) === undefined
	) {
		return undefined
	}
	/** Each kind of addition's in canonical order, sorted once where a check first compares it. */
	const ordered = new Map<KeyCompares, FactsColumn<E>>()
	return firstConflict(facts, reading, (compares) =>
		ordered.getOrInsertComputed(compares, () => sorted(reading, compared(compares, additions)))
	)
}

/** `sameKey`'s refusal over additions in canonical order, each kind's `inOrder`'s. */
const firstConflict = <E>(
	facts: CheckedFacts,
	reading: EntryReading<E>,
	inOrder: (compares: KeyCompares) => FactsColumn<E>
): KeyConflict | undefined => {
	const keyed = keyConflictIn(facts, reading, inOrder)
	if (keyed !== undefined) {
		return keyed
	}
	for (const check of facts.host.ranges) {
		const { range, witness } = check
		const rangeValue = reading.value(range.field)
		const entries = inOrder(check.compares)
		/** The entries of one key at the range key's equal fields, by their first in `entries`, each in its order. */
		const groups = keyRuns(entries, reading.key(check.equal))
			.toSorted((x, y) => defined(x[0], "a run's first") - defined(y[0], "a run's first"))
			.map((run) =>
				Array.from(run, (place) => {
					const entry = entries.at(place)
					return { entry, range: admitted(range.spec, rangeValue(entry)) }
				})
			)
		for (const group of groups) {
			/** In start order, a range overlaps an earlier one of its group exactly when it starts before the latest
			 * end so far. */
			const ordered = group.toSorted((x, y) => {
				const byStart = rangeStartOrder(x.range.start, y.range.start)
				return byStart !== 0 ? byStart : reading.order(x.entry, y.entry)
			})
			let reach: bigint | undefined
			for (const { entry, range: value } of ordered) {
				if (reach !== undefined && position(value.start) < reach) {
					return conflictOf(facts, reading.value, entry, check, witness)
				}
				if (reach === undefined || position(value.end) > reach) {
					reach = position(value.end)
				}
			}
		}
	}
	return undefined
}

/** One slot group's admitted facts, by how its inputs write them: a deletion's of rows (`delete`) apart from a unit
 * delete's, whose facts name units (`units`). */
type GroupSets = Readonly<Record<"insert" | "put" | "delete" | "units", Array<NormalFacts>>>

/** The set a single input's facts join: its operation's, a unit delete's its own (frontend/compile.ts SingleAct). */
const setOf = (act: SingleAct): keyof GroupSets => {
	switch (act.op) {
		case "insert":
		case "put":
			return act.op
		case "delete":
			return act.names === "units" ? "units" : "delete"
	}
}

/**
 * A slot group once every input of the ChangeSet is admitted: its facts, by how its inputs write them, with the slot of
 * each, to be judged by the keys its relation declares.
 */
interface AdmittedGroup {
	readonly stratum: StratumAt
	readonly facts: CheckedFacts
	readonly sets: GroupSets
	readonly slotOf: ReadonlyMap<keyof GroupSets, SlotData>
}

/** Normalizes every enumerated slot of a compiled ChangeSet over the facts its member slots supply.
 *
 * A fact both an insert and a put request is the put's.
 *
 * Overlapping additions under a range key, its primary key or a candidate key, which exact key values do not show:
 * the statement treats a violation of one as an occupant its snapshot did not see, so a pair within the input must
 * be refused here. A unique index's pairs are the statement's, which evaluates its predicate and compares its fields
 * (insert/unique.ts `Probed`).
 *
 * Additions win: a fact both added and deleted is neither deleted nor counted. A unit delete's facts name units, not
 * rows, so no addition nets them: the unit statement keeps each row of a unit the stratum adds again unchanged
 * (write/delete/unit.ts).
 *
 * Host normalization of a ChangeSet's enumerated members.
 *
 * An enumerated member is the query over a relation parameter its array binds, so the host owns its set
 * property and its null ban. For each stratum and each relation, over the write front end's slots
 * (`SlotGroup`), it does what follows, step 1 over every slot before any slot is judged: an input that does not admit
 * is its EncodingFailure whatever law the others break.
 *
 * 1. Admits every fact through its heading's exact carriers, each fact read once and refused by the first fault of
 *    that read (values/identity.ts readFact): the fact whole, NULL or of another shape than its heading's, then each
 *    field in name order, missing, NULL or a value its carrier's exact parse refuses (values/identity.ts admitValue),
 *    before fact identity is taken.
 * 2. Collapses equal facts: a ChangeSet's facts of one relation are a set by identity (rule 0), so a fact stated twice,
 *    in one array, across arrays or across inserts, is one fact. A nested insert's facts are one set across its stratum (nesting.ts NestedSet):
 *    a fact stated twice with every row it nests is one, and so is each member row it nests.
 * 3. Refuses conflicting additions before any SQL is sent: two facts that one stratum adds, by insert or by put, or
 *    nests under an insert, with one value of a declared key and different identities, are a key conflict, which is
 *    invariant-rejected with that key's law; two nested facts at one key that nest different rows are one too, on
 *    their relation's primary key. Additions win the transition S' = (S \ D) ∪ A, so both facts
 *    would be in the final state and break the key whatever was stored. Keys are tried primary
 *    key first, then in declaration order, and facts in canonical order, so the refusal is deterministic. A declared
 *    key over a generated field is no host key: PostgreSQL computes the field, so the statement that writes the facts
 *    compares them there (insert/unique.ts `hostHeld`, `Probed`), and a family's member rows meet it at its index. A range
 *    key, primary or candidate, also refuses two additions whose ranges overlap at equal scalar fields, the pair
 *    the statement would otherwise meet as a violation that aborts it. Deletions are judged at no key: a deletion is
 *    exact fact identity, so of two deleted facts at one key at most one is stored, the other's deletion changes
 *    nothing, and the state after them is lawful whichever is.
 * 4. Nets additions against deletions within the stratum: a fact both added and deleted stays and is neither deleted
 *    nor counted, so it leaves the deletions (D EXCEPT A); and a fact both an insert and a put request is
 *    the put's, so it leaves the insert. A unit delete's facts are no deletions of rows: each names a unit, its root's
 *    row and every row nested under it, which an addition of the root's fact alone does not add again, so none leaves
 *    them; the unit statement keeps a unit's rows the stratum adds again unchanged, row by row. Deleting an absent
 *    fact, or one a put displaces anyway, stays a request: the statement decides it against the stored state.
 *
 * A nested write's facts are filled by `walk`, the write's filler (nesting.ts NestedWalk), and a single input's key
 * generations by the one generation (fill.ts generation) over `evaluate`, the write's evaluator, each before any key of
 * it is compared (`filledFacts`): every key the host compares is the key its statement writes.
 *
 * The result is each slot's distinct admitted facts in canonical order, the facts the statements read, which the codec
 * encodes. A described member is not normalized here: its DISTINCT and same-key check are in the
 * statement that reads it. */
export const normalizeChangeSet = (
	groups: ReadonlyArray<BindGroup>,
	walk: NestedWalk,
	evaluate: HostEvaluator,
	inputs: MemberFacts,
	transport: Transport
): Result.Result<Normalization, EncodingFailure | MessageBound | LiteralBound | FactsBound> =>
	Result.flatMap(admittedFacts(groups, walk, evaluate, inputs, transport), (admission) =>
		settledFacts(groups, walk, transport, [admission])
	)

/**
 * One member of a single input as its call's admission leaves it (`admittedFacts`), a function of the member's facts
 * alone: its facts as admission read them (`stated`), the admitted values' columns, which a refusal's witness binds again
 * from (`admittedSnapshot`), each bytes value of its `bytes` fields owned there; and as the input holds them, their key
 * generations filled and their starts held beside them (`entries`), sharing every column of `stated`.
 */
interface AdmittedSingle {
	readonly member: string
	readonly bytes: ReadonlyArray<string>
	readonly stated: NormalFacts
	readonly entries: NormalFacts
}

/**
 * One member of a nested input as its call's admission leaves it (`admittedFacts`): its walk (nesting.ts Walked), its
 * roots, which its stratum's set holds as the facts are settled (`settledFacts`), and the readings it was walked from,
 * which a refusal's witness walks again (`admittedSnapshot`).
 */
interface AdmittedNested {
	readonly member: string
	readonly walked: Walked
}

/**
 * A call's facts admitted (step 1 of `normalizeChangeSet`), none judged against another yet: each single input's members
 * (AdmittedSingle) and each nested input's (AdmittedNested), each kind's inputs in the groups' and inputs' order, which
 * settling reads by each input's own kind; how many facts the call states (FactTally); and the bytes values it holds,
 * each the one value of its digest (scalar/values/bytes.ts DigestBook). A bulk loader's unit is admitted once, then
 * settled alone to size it and with the units of its call (`settledFacts`), so no fact of it is read twice.
 */
export interface AdmittedFacts {
	readonly singles: ReadonlyArray<ReadonlyArray<AdmittedSingle>>
	readonly nesteds: ReadonlyArray<ReadonlyArray<AdmittedNested>>
	readonly stated: number
	readonly book: DigestBook
}

/**
 * Step 1 of `normalizeChangeSet` over `inputs`: every member of every input admitted (AdmittedFacts), each fact read
 * once, a single input's with its key generations filled before any key of it is compared (`filledFacts`) and its
 * starts held, a nested input's walked (nesting.ts walkedRoots); the first input a fill refuses refusing the write
 * (fill.ts filledEach).
 */
export const admittedFacts = (
	groups: ReadonlyArray<BindGroup>,
	walk: NestedWalk,
	evaluate: HostEvaluator,
	inputs: MemberFacts,
	transport: Transport
): Result.Result<AdmittedFacts, EncodingFailure | MessageBound | FactsBound> => {
	/** The write's bytes values, each the one value of its digest (scalar/values/bytes.ts DigestBook). */
	const book = new DigestBook()
	/**
	 * The facts the call states, every input's read counted against what the host holds of one call: a nested input's
	 * rows as its walk reads them (nesting.ts walkedRoots), so the admission of its tops after counts them apart.
	 */
	const stated = new FactTally()
	/** The facts of an input's member, or their refusal: a member the ChangeSet gives no facts is no fact's shape. */
	const givenOf = (member: string): Result.Result<Iterable<unknown>, EncodingFailure> => {
		const given = inputs.get(member)
		return given === undefined
			? Result.err(encodeFailure("factShape", slotPlace(member)))
			: Result.ok(given)
	}
	const singles: Array<ReadonlyArray<AdmittedSingle>> = []
	const nesteds: Array<ReadonlyArray<AdmittedNested>> = []
	const admission = filledEach(groups, (group) =>
		filledEach(
			group.inputs,
			(input): Result.Result<void, EncodingFailure | MessageBound | FactsBound> => {
				switch (input.kind) {
					case "nested":
						return Result.map(
							filledEach(input.members, (member) =>
								Result.flatMap(givenOf(member.name), (given) =>
									Result.map(
										walkedRoots(
											input.nesting,
											input.fills,
											walk,
											member.name,
											given,
											book,
											transport,
											stated
										),
										(walked): AdmittedNested => ({ member: member.name, walked })
									)
								)
							),
							(members) => {
								nesteds.push(members)
							}
						)
					case "single":
						return Result.map(
							filledEach(input.members, (member) =>
								Result.flatMap(givenOf(member.name), (given) =>
									Result.flatMap(
										admit(member.normalize, member.name, given, book, transport, stated),
										(read) =>
											Result.map(
												filledFacts(input.fill, evaluate, member.name, read),
												(filled): AdmittedSingle => ({
													member: member.name,
													bytes: bytesFields(member.normalize),
													stated: read,
													entries: startedFacts(input.starts, filled)
												})
											)
									)
								)
							),
							(members) => {
								singles.push(members)
							}
						)
				}
			}
		)
	)
	return Result.map(admission, () => ({ singles, nesteds, stated: stated.count, book }))
}

/** The fields of a member's heading whose values are bytes, each a caller's array as admission reads it. */
const bytesFields = (normalize: RelationNormalizer): ReadonlyArray<string> =>
	normalize.plan.entries.filter((f) => f.spec.carrier === "bytes").map((f) => f.name)

/**
 * A call's facts as its admission read them (`admittedSnapshot`), what a refusal's witness binds the call again from
 * (run.ts writtenInputs): each member's facts, given where the witness binds them, built then of what the snapshot
 * holds alone, so nothing the caller holds is read again, whatever the caller did to its facts since the call's fit.
 */
export type CallSnapshot = () => MemberFacts

/**
 * A single member's admitted facts as a snapshot holds them (`singleSnapshot`): the admission's columns but its bytes
 * fields' (`columns`), the very columns admission left, which nothing changes, and every bytes value, fact by fact and
 * field by field in `bytes`' order, in one buffer of the snapshot's own (`buffer`), value `i` from `ends[i]` to
 * `ends[i + 1]`: a value's bytes and four of its end, and no record or array object of its own until the witness binds
 * the facts again (`singleFacts`).
 */
interface SingleSnapshot {
	readonly member: string
	readonly count: number
	readonly columns: ReadonlyMap<string, ValuesColumn>
	readonly bytes: ReadonlyArray<string>
	readonly buffer: Uint8Array
	readonly ends: Uint32Array
}

/** A nested member's facts as a snapshot holds them: each a tree of frozen records its readings rebuild (`readFacts`). */
interface NestedSnapshot {
	readonly member: string
	readonly records: ReadonlyArray<Fact>
}

/**
 * The snapshot of a call's admission (CallSnapshot): a single input's members' admitted records, their bytes values in a
 * buffer of the snapshot's own (`singleSnapshot`); a nested input's members' facts rebuilt of the readings its walk
 * made, each a tree of frozen records, members at their owners' count fields, each bytes value copied (`readFacts`).
 * Given, each member's facts are its records, a single member's with views of their bytes.
 */
export const admittedSnapshot = (admission: AdmittedFacts): CallSnapshot => {
	const singles = admission.singles.flatMap((members) => members.map(singleSnapshot))
	const nesteds = admission.nesteds.flatMap((members) =>
		members.map((one): NestedSnapshot => ({
			member: one.member,
			records: Object.freeze(
				one.walked.readings.map((reading) => readFact(reading, one.walked.counts))
			)
		}))
	)
	return () => {
		const out = new Map<string, ReadonlyArray<unknown>>()
		for (const one of singles) {
			out.getOrInsertComputed(one.member, () => singleFacts(one))
		}
		for (const one of nesteds) {
			out.getOrInsertComputed(one.member, () => one.records)
		}
		return out
	}
}

/** A single member's admitted facts as a snapshot holds them (SingleSnapshot). */
const singleSnapshot = (one: AdmittedSingle): SingleSnapshot => {
	const bytesColumns = one.bytes.map((field) => columnOf(one.stated, field))
	const values = Array.from({ length: one.stated.count }, (_, row) =>
		bytesColumns.map((column) => hostOf("bytes", column.at(row)).bytes)
	).flat()
	const ends = new Uint32Array(values.length + 1)
	const buffer = new Uint8Array(values.reduce((n, v) => n + v.length, 0))
	let at = 0
	for (const [i, value] of values.entries()) {
		buffer.set(value, at)
		at += value.length
		ends[i + 1] = at
	}
	return {
		member: one.member,
		count: one.stated.count,
		columns: new Map([...one.stated.columns].filter(([field]) => !one.bytes.includes(field))),
		bytes: one.bytes,
		buffer,
		ends
	}
}

/** The facts of a single member's snapshot as records, each with views of its bytes values in the snapshot's buffer. */
const singleFacts = (one: SingleSnapshot): ReadonlyArray<Fact> =>
	Object.freeze(
		Array.from({ length: one.count }, (_, r) => {
			const fact: Record<string, unknown> = {}
			Reflect.setPrototypeOf(fact, null)
			for (const [field, column] of one.columns) {
				fact[field] = column.at(r)
			}
			for (const [i, field] of one.bytes.entries()) {
				const at = r * one.bytes.length + i
				fact[field] = one.buffer.subarray(
					defined(one.ends[at], "a bytes value's start"),
					defined(one.ends[at + 1], "a bytes value's end")
				)
			}
			return Object.freeze(fact)
		})
	)

/**
 * A nested fact as its reading read it (addition.ts NestedReading): each node a frozen record of no prototype of the
 * values its level read, by its heading's names, each bytes value copied into an array of its own, and its members in
 * order at their family's count field (`counts`), built members first, as the reading reads them.
 */
const readFact = (reading: NestedReading<Level>, counts: ReadonlyMap<FamilyName, string>): Fact => {
	/** The reading's nodes in levelOrder's pre-order, each read at its order's mirror (addition.ts NestedReading). */
	const order = levelOrder(
		{ own: "", members: new Map([...counts].map(([family, count]) => [family, count] as const)) },
		reading.shape
	)
	const built = new Map<NestedShape, Fact>()
	for (const [at, { level, read }] of reading.reads.entries()) {
		const node = defined(order[order.length - 1 - at], "a node of each level read").node
		const record: Record<string, unknown> = {}
		Reflect.setPrototypeOf(record, null)
		for (const [i, field] of level.normalize.plan.entries.entries()) {
			const value = read.values[i]
			record[field.name] =
				field.spec.carrier === "bytes" && value instanceof Uint8Array
					? new Uint8Array(value)
					: value
		}
		for (const group of node.families) {
			record[defined(counts.get(group.family), "a family's count field")] = Object.freeze(
				group.members.map((m) => defined(built.get(m), "a member built before its owner"))
			)
		}
		built.set(node, Object.freeze(record))
	}
	return defined(built.get(reading.shape), "the reading's root")
}

/**
 * A single input's filled facts holding each field its slot carries beyond them at its start (frontend/compile.ts
 * EnumeratedInput "single"), beside them, each fact's the start's one value, so each identity its fact's.
 */
const startedFacts = (
	starts: ReadonlyArray<{ readonly name: string; readonly value: unknown }>,
	filled: NormalFacts
): NormalFacts =>
	starts.length === 0
		? filled
		: besides(
				filled,
				new Map(
					starts.map(
						(st) => [st.name, Array.from({ length: filled.count }, () => st.value)] as const
					)
				)
			)

/**
 * The facts of one kind of a slot group's inputs, each member's of each call (GroupSets), as one set: each identity
 * once, the first fact that states it (codec/facts.ts concatenated). None where no input of the kind is given, so a
 * kind of no input has no set, and one of an input has its one.
 */
const settledSet = (inputs: ReadonlyArray<NormalFacts>): ReadonlyArray<NormalFacts> => {
	const [first, ...rest] = inputs
	return first === undefined ? [] : [concatenated([first, ...rest])]
}

/** The admission of the `at`th input of one kind, `of`, of a call, member `member`'s: the binding's groups name it alike in every call. */
const admittedAt = <A>(of: ReadonlyArray<ReadonlyArray<A>>, at: number, member: number): A =>
	defined(
		defined(of[at], `admitted input ${at}`)[member],
		`member ${member} of admitted input ${at}`
	)

/**
 * Steps 2 to 4 of `normalizeChangeSet` over the facts of `calls`, each admitted once (`admittedFacts`), as one call's:
 * its facts counted and its bytes values held across every call, then each group's facts collected input by input,
 * member by member, call by call, which is the order one call of every call's facts concatenated admits them in, so the
 * sets, the nested sets with the order of their rows, and every refusal are the ones that call meets. A bulk loader's
 * run of units settles their admissions so, once each, and a unit alone settles its own. A member admitted by several
 * calls is not measured against the message again: the statement that carries its arrays is (its Bind, wire/batch.ts
 * framedFit), as `admit` assumes of every member it measures.
 */
export const settledFacts = (
	groups: ReadonlyArray<BindGroup>,
	walk: NestedWalk,
	transport: Transport,
	calls: NonEmptyReadonlyArray<AdmittedFacts>
): Result.Result<Normalization, EncodingFailure | MessageBound | LiteralBound | FactsBound> => {
	const out = new Map<ParamId, NormalizedSlot>()
	/**
	 * Each slot's normal facts, distinct by identity over its heading and in identity order, which its encoders take as
	 * they are: their binary arrays are measured once every input is judged (`keyedFacts`).
	 */
	const normals: Array<{
		readonly slot: SlotData
		readonly relation: RoleRelationName
		readonly normal: NormalFacts
	}> = []
	/** The write's bytes values, every call's, each the one value of its digest (scalar/values/bytes.ts DigestBook). */
	const book = new DigestBook()
	/** The facts every call states, counted against what the host holds of one call. */
	const stated = new FactTally()
	for (const call of calls) {
		if (!stated.add(call.stated)) {
			return Result.err(factsBoundAt(stated.count))
		}
		if (!book.absorbs(call.book)) {
			return Result.err(encodeFailure("byteaCollision", factPlace))
		}
	}
	/** Each stratum's nested writes, one set across its every nested input, and the relations their rows are of. */
	const nested = new Map<StratumAt, NestedSet>()
	const reached = new Map<StratumAt, Map<StoredRelationName, CheckedFacts>>()
	const admittedGroups: Array<AdmittedGroup> = []
	/** How many single and nested inputs the groups before have: the next of each kind's position in every call. */
	let singleAt = 0
	let nestedAt = 0
	for (const { stratum, facts, inputs: enumerated } of groups) {
		const sets: GroupSets = {
			insert: [],
			put: [],
			delete: [],
			units: []
		}
		const slotOf = new Map<keyof GroupSets, SlotData>()
		for (const input of enumerated) {
			switch (input.kind) {
				case "nested": {
					slotOf.set("insert", input.slot)
					const set = nested.getOrInsertComputed(stratum, () => nestedSet())
					const relations = reached.getOrInsertComputed(
						stratum,
						() => new Map<StoredRelationName, CheckedFacts>()
					)
					relations.set(input.nesting.relation, facts)
					for (const [name, reachedFacts] of input.reached) {
						relations.set(name, reachedFacts)
					}
					for (const [m, member] of input.members.entries()) {
						const tops = calls.flatMap((call) =>
							heldRoots(input.nesting, admittedAt(call.nesteds, nestedAt, m).walked.roots, set)
						)
						const own = admit(member.normalize, member.name, tops, book, transport, new FactTally())
						if (!own.ok) {
							return own
						}
						sets.insert.push(own.value)
					}
					nestedAt += 1
					break
				}
				case "single": {
					const category = setOf(input.act)
					slotOf.set(category, input.slot)
					for (const m of input.members.keys()) {
						for (const call of calls) {
							sets[category].push(admittedAt(call.singles, singleAt, m).entries)
						}
					}
					singleAt += 1
					break
				}
			}
		}
		admittedGroups.push({ stratum, facts, sets, slotOf })
	}
	for (const group of admittedGroups) {
		const { stratum, facts, sets, slotOf } = group
		const put = settledSet(sets.put)
		const insert = settledSet(sets.insert).map((set) => without(set, put))
		const additions = [...put, ...insert]
		const puts = put.reduce((n, set) => n + set.count, 0)
		const total = additions.reduce((n, set) => n + set.count, 0)
		const refused = sameKey(facts, factReading(additions), {
			put: placesFrom(0, puts),
			insert: placesFrom(puts, total)
		})
		if (refused !== undefined) {
			return Result.ok({ ...refused, stratum })
		}
		const settled: Readonly<Record<keyof GroupSets, ReadonlyArray<NormalFacts>>> = {
			put,
			insert,
			delete: settledSet(sets.delete).map((set) => without(set, additions)),
			units: settledSet(sets.units)
		}
		for (const [category, slot] of slotOf) {
			normals.push({
				slot,
				relation: facts.stated,
				normal: defined(settled[category][0], `the facts of the ${category} slot`)
			})
		}
	}
	/** Each stratum's nested rows by relation, judged as the stratum's additions of that relation (step 3): a row its
	 * set holds once at its key may still share another declared key with another row. */
	const rows = new Map<StratumAt, ReadonlyMap<StoredRelationName, ReadonlyArray<NestedRow>>>()
	for (const [stratum, set] of nested) {
		const factsOf = (name: StoredRelationName): CheckedFacts =>
			defined(
				reached.get(stratum)?.get(name),
				`the facts of ${name}, a relation a nested write writes`
			)
		const conflict = nestedConflict(set)
		if (conflict !== undefined) {
			const facts = factsOf(conflict.relation)
			return Result.ok({
				...(conflict.kind === "fact"
					? primaryConflict(facts, byName, conflict.fact)
					: primaryConflict(
							facts,
							rowReading(walk.columns(conflict.relation)).value,
							conflict.row
						)),
				stratum
			})
		}
		const held = nestedRowsOf(set)
		for (const [name, relationRows] of held) {
			const refused = sameKey(factsOf(name), rowReading(walk.columns(name)), {
				put: listColumn([]),
				insert: listColumn(relationRows)
			})
			if (refused !== undefined) {
				return Result.ok({ ...refused, stratum })
			}
		}
		rows.set(stratum, held)
	}
	for (const { slot, relation, normal } of normals) {
		const keyed = keyedFacts(slot, relation, normal)
		if (!keyed.ok) {
			return keyed
		}
		out.set(slot.slot, Object.freeze({ ...keyNormalized(keyed.value), slot, count: normal.count }))
	}
	return Result.ok({ kind: "normalized", slots: out, nested: rows })
}
