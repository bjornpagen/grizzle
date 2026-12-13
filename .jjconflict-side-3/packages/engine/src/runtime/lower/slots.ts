/**
 * What fills each placeholder of a statement under the installation's codes: a declared parameter's text codec or array
 * encoder, a write's member slot's array encoder, a stratum's nested rows' column, a lock kind's rank, or a page fill. A lowered statement
 * holds its placeholders as data (lower/conservative/types.ts ConservativeParamSlot); a template's spec and a loaded
 * write (runtime/write/flight.ts) hold them with these encoders.
 */
import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	memberArray,
	normalArray,
	positionalColumns,
	type RelationSpec
} from "#compiler/codec/recordset.ts"
import { int8Param, paramEncoder, patternEncoder, seekEncoder } from "#compiler/codec/scalar.ts"
import { sameLock } from "#compiler/core/certificate.ts"
import type { Codebook } from "#compiler/ir/codes.ts"
import type { DeclaredSlot, ParamSlot, WriteSlot } from "#compiler/ir/products.ts"
import type {
	ArrayPart,
	DeclaredValue,
	LockRank,
	MemberParamSlot,
	PageParamSlot,
	PageStatementSlot,
	PatternParamSlot,
	LockParamSlot,
	RelationParamSlot,
	SeekParamSlot,
	ServedSlot,
	SlotColumn,
	StageFill,
	WriteParamSlot
} from "#compiler/lower/conservative/types.ts"
import type { ValuePlaceholder } from "#compiler/sql/ast.ts"

/** The position of a placeholder's array among its input's arrays: its column's, or the count's, the only one. */
export const partIndex = (part: ArrayPart): number => (part.kind === "column" ? part.index : 0)

/** The spec of a relation input's placeholders over `columns` under the installation's codes, its refusals naming
 * `label`. */
const placeholderSpec = (
	label: string,
	columns: ReadonlyArray<SlotColumn>,
	codes: Codebook
): RelationSpec => ({
	relation: label,
	slot: { kind: "slot", name: label },
	columns: positionalColumns(columns),
	codes
})

/** What a pattern parameter's placeholder carries, its number aside: the parameter whose admitted ARE it binds. */
type PatternSlotValue = Omit<PatternParamSlot, keyof ValuePlaceholder>

/** What a pattern parameter's seek placeholder carries, its number aside: the parameter whose admission's seek it binds. */
type SeekSlotValue = Omit<SeekParamSlot, keyof ValuePlaceholder>

/**
 * What fills a declared parameter's placeholder under the installation's codes, with its encoder: a scalar's text
 * codec, a pattern parameter's admitted ARE (codec/scalar.ts patternEncoder) or its admission's seek (seekEncoder), a relation's array encoder over the placeholder's columns (codec/recordset.ts normalArray), which writes the
 * array at its part of the parameter's input, normalized once per execution.
 */
export const declaredSlotOf =
	(codes: Codebook) =>
	(slot: ServedSlot<DeclaredValue> | PatternSlotValue | SeekSlotValue): DeclaredSlot => {
		switch (slot.kind) {
			case "scalar":
				return {
					kind: "scalar",
					param: slot.param,
					encode: paramEncoder(slot.type, slot.param, codes)
				}
			case "pattern":
				return { kind: "scalar", param: slot.param, encode: patternEncoder }
			case "seek":
				return { kind: "scalar", param: slot.param, encode: seekEncoder }
			case "relation":
				return relationSlotOf(slot, codes)
		}
	}

/** What fills a relation parameter's array, with its array encoder over the array's columns (codec/recordset.ts
 * normalArray), which writes the array at its part of the parameter's input, normalized once per execution. */
const relationSlotOf = (
	slot: ServedSlot<Omit<RelationParamSlot, keyof ValuePlaceholder>>,
	codes: Codebook
): Extract<DeclaredSlot, { readonly kind: "relation" }> => ({
	kind: "relation",
	param: slot.param,
	part: partIndex(slot.part),
	encode: normalArray(placeholderSpec(slot.param, slot.columns, codes))
})

/**
 * What fills a member slot's placeholder, with its array encoder over the slot's normal facts: the host normalized them
 * already, so it writes the array at its part of their rows in its column order and refuses no same-key pair.
 */
const memberSlotOf = (
	slot: ServedSlot<Omit<MemberParamSlot, keyof ValuePlaceholder>>,
	codes: Codebook
): Extract<ParamSlot, { readonly kind: "member" }> => ({
	kind: "member",
	slot: slot.slot,
	part: partIndex(slot.part),
	encode: memberArray(placeholderSpec(slot.relation, slot.columns, codes))
})

/**
 * What fills a page placeholder: its fill, with no encoder, since the page runtime binds a window's size, a
 * `$n::bigint`, as a bigint's decimal digits, and a boundary as its anchor key's value its comparator's codec wrote
 * (adapter/page/execute.ts).
 */
const pageSlotOf = (slot: PageParamSlot): Extract<ParamSlot, { readonly kind: "page" }> => ({
	kind: "page",
	fill: slot.fill
})

/**
 * What fills a lock kind's placeholder: the fact it reads of the kind (lower/conservative/types.ts LockFact), as
 * `ranks` gives it, written once as an int8's text. Certification ranks every kind a write borrows, so a kind it does
 * not rank is a defect.
 */
const lockSlotOf = (
	slot: LockParamSlot,
	ranks: ReadonlyArray<LockRank>
): Extract<WriteSlot, { readonly kind: "lock" }> => {
	const lock = slot.lock
	const ranked = defined(
		ranks.find((r) => sameLock(r.lock, lock)),
		"the facts of every lock kind a write borrows"
	)
	return { kind: "lock", text: int8Param(ranked[slot.fact]) }
}

/** A stage's fill with its encoder (StageFill): a relation parameter's, a member slot's or a stratum's nested rows'. */
export type StageSlot = Extract<WriteSlot, { readonly kind: "relation" | "member" | "nestedRows" }>

/**
 * What fills a column of a write's input's stage under the installation's codes (lower/conservative/types.ts
 * StageFill): a relation parameter's array encoder, a member slot's, or a column of a stratum's nested rows, which the
 * binding encodes.
 */
export const stageSlotOf =
	(codes: Codebook) =>
	(fill: ServedSlot<StageFill>): StageSlot => {
		switch (fill.kind) {
			case "relation":
				return relationSlotOf(fill, codes)
			case "member":
				return memberSlotOf(fill, codes)
			case "nestedRows":
				return {
					kind: "nestedRows",
					stratum: fill.stratum,
					relation: fill.relation,
					rows: fill.rows,
					part: partIndex(fill.part)
				}
		}
	}

/** What fills a write statement's placeholder under the installation's codes and the write's lock facts: a declared
 * parameter's or a member slot's, with its encoder, a column of a stratum's nested rows, which the binding encodes, the
 * admission's, the declared parameter's it admits, a lock kind's fact, or the write's reserve, as int8 texts both. */
export const writeSlotOf =
	(codes: Codebook, ranks: ReadonlyArray<LockRank>, reserve: number) =>
	(slot: ServedSlot<WriteParamSlot>): WriteSlot => {
		switch (slot.kind) {
			case "lock":
				return lockSlotOf(slot, ranks)
			case "reserve":
				return { kind: "lock", text: int8Param(BigInt(reserve)) }
			case "member":
			case "nestedRows":
				return stageSlotOf(codes)(slot)
			case "admission":
				return { kind: "admission", admits: declaredSlotOf(codes)(slot.admits) }
			case "scalar":
			case "relation":
				return declaredSlotOf(codes)(slot)
			case "pattern":
			case "seek":
				return defect(
					"a pattern parameter's placeholder in a write, whose ChangeSet declares none (write/frontend/compile.ts merge)"
				)
		}
	}

/** What fills a page statement's placeholder under the installation's codes: a declared parameter's, with its
 * encoder, or a page fill. */
export const pageStatementSlotOf =
	(codes: Codebook) =>
	(slot: PageStatementSlot): ParamSlot =>
		slot.kind === "page" ? pageSlotOf(slot) : declaredSlotOf(codes)(slot)
