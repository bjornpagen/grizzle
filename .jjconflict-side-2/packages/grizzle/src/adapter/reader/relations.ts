import * as Arr from "effect/Array"
import * as Predicate from "effect/Predicate"
import * as Result from "effect/Result"
import { factsBound, type InputTooLarge, literalBound } from "#adapter/errors/failures.ts"
import type { ExecutionInputs, HostParams } from "#adapter/reader/execution.ts"
import type {
	Codebook,
	Encoder,
	EncodingFailure,
	Param,
	CallerParamDecl,
	ParamId,
	RelationParamDecl,
	ScalarType
} from "#compiler/plan/common.ts"
import type {
	NormalFacts,
	ParameterNormalizer,
	RelationColumn,
	RelationSpec
} from "#compiler/plan/read.ts"
import {
	boundArray,
	defect,
	encodeFailure,
	normalArray,
	writtenParam,
	paramEncoder,
	patternEncoder,
	seekEncoder,
	parameterNormalizer,
	positionalColumns,
	slotPlace,
	FactTally
} from "#compiler/plan/runtime.ts"

/** The columns a statement's relation slot reads, in its arrays' order. */
type SlotColumns = ReadonlyArray<{ readonly name: string; readonly type: ScalarType }>

/** One relation input, normalized. */
interface RelationInput {
	readonly decl: CallerParamDecl
	readonly normalized: NormalFacts
	/**
	 * The array at `part` of the input over a statement's `columns`, the columns its placeholders in that statement
	 * share (codec/recordset.ts normalArray): its column's binary array, or, of no column, the count; each placeholder
	 * writes its own.
	 */
	readonly array: (
		columns: ReadonlyArray<RelationColumn>,
		part: number
	) => Result.Result<Param, InputTooLarge>
}

export type RelationInputs = ReadonlyMap<ParamId, RelationInput>

/**
 * The spec of a relation parameter's columns `columns`, in the order a statement's slot lists them, under the
 * installation's codes `codes`.
 */
const specOver = (
	decl: RelationParamDecl,
	columns: SlotColumns,
	codes: Codebook
): RelationSpec => ({
	relation: decl.name,
	slot: { kind: "slot", name: decl.name },
	columns: positionalColumns(columns),
	codes
})

/**
 * The normalizer of a relation input over `columns`: a relation parameter's, which parses each value exactly as its
 * column's base carrier; PostgreSQL checks a refined column's values as it binds the parameter.
 */
const normalizerOver = (
	decl: RelationParamDecl,
	columns: SlotColumns,
	codes: Codebook
): ParameterNormalizer => parameterNormalizer(specOver(decl, columns, codes))

type Normalizer = ReturnType<typeof normalizerOver>

/**
 * The codec of one declared parameter: a scalar parameter's encoder, by its declared type; a pattern parameter's two,
 * its admitted ARE's and its admission's seek's (lower/conservative/types.ts SeekParamSlot); a relation parameter's
 * normalizer, over its declared heading, with the installation's codes its normal facts are written again under in a
 * statement's own column order.
 */
export type ParamCodec =
	| {
			readonly kind: "scalar"
			readonly decl: Extract<CallerParamDecl, { readonly kind: "scalar" }>
			readonly encode: Encoder
	  }
	| {
			readonly kind: "pattern"
			readonly decl: Extract<CallerParamDecl, { readonly kind: "pattern" }>
	  }
	| {
			readonly kind: "relation"
			readonly decl: RelationParamDecl
			readonly normalize: Normalizer
			readonly codes: Codebook
	  }

/**
 * The codecs of a read's or write's declared parameters, in declaration order, built once where its template is
 * compiled or its served file is loaded: once per call for a direct read or apply, which compiles per call, and once
 * for a handle, whose every execution encodes with them.
 */
export type ParamCodecs = ReadonlyArray<ParamCodec>

export const paramCodecs = (
	declared: ReadonlyArray<CallerParamDecl>,
	codes: Codebook
): ParamCodecs =>
	Arr.map(declared, (decl): ParamCodec => {
		switch (decl.kind) {
			case "relation":
				return {
					kind: "relation",
					decl,
					normalize: normalizerOver(decl, decl.heading, codes),
					codes
				}
			case "scalar":
				return { kind: "scalar", decl, encode: paramEncoder(decl.type, decl.name, codes) }
			case "pattern":
				return { kind: "pattern", decl }
		}
	})

/**
 * Normalizes one relation input.
 *
 * The arrays encoder's own shape rule: an iterable object of facts (lower/template.ts).
 */
const prepareInput = (
	codec: Extract<ParamCodec, { readonly kind: "relation" }>,
	value: unknown
): Result.Result<RelationInput, EncodingFailure | InputTooLarge> => {
	const decl = codec.decl
	if (typeof value !== "object" || !Predicate.isIterable(value)) {
		return Result.fail(encodeFailure("factShape", slotPlace(decl.name)))
	}
	/** A relation parameter's facts are a map of their own, apart from every other input's: counted alone. */
	const normalized = codec.normalize(value, new FactTally())
	if (!normalized.ok) {
		return Result.fail(
			normalized.error._tag === "FactsBound" ? factsBound(normalized.error) : normalized.error
		)
	}
	const normal = normalized.value
	/**
	 * The input's array at `part` over a statement's column list, of the normal facts above (codec/recordset.ts
	 * normalArray), not the input: an iterator input is spent by then. A read binds its arrays whatever their size, so a
	 * column's array past a bound PostgreSQL receives arrays under is refused as its LiteralBound (codec/binary.ts
	 * boundArray). A relation parameter holds no bytes column, so no value of it is refused as it is written.
	 */
	const array = (
		columns: ReadonlyArray<RelationColumn>,
		part: number
	): Result.Result<Param, InputTooLarge> => {
		const param = normalArray(specOver(decl, columns, codec.codes))(normal, part)
		if (typeof param !== "string") {
			const bounded = boundArray(
				param,
				decl.name,
				columns[part]?.name ?? defect("a read array's column")
			)
			if (!bounded.ok) {
				return Result.fail(literalBound(bounded.error))
			}
		}
		const written = writtenParam(param)
		return written.ok
			? Result.succeed(written.value)
			: defect("a relation parameter's array refuses no value: no parameter is of bytes")
	}
	return Result.succeed({ decl, normalized: normal, array })
}

/**
 * The inputs of one execution, from one walk of the declared parameters' codecs: every relation parameter's input
 * normalized and every scalar parameter's text encoded by its declared type's codec, or the read's refusal before any
 * SQL at the first declaration refused. The statements bind their placeholders from nothing else.
 *
 * One walk of the read's declared parameters admits every one of them, whether or not the selected artifact's
 * statements bind it (an optimizer may prove a rule empty and drop the parameters only it read), and the statements
 * bind their placeholders from what this walk produced (execution.ts readBinding) and send only those, so a read's
 * refusal never depends on what the optimizer eliminated, and what is admitted is what is sent.
 *
 * Every relation input of the read is normalized once, before any of its SQL is sent (codec/recordset.ts: field
 * validation, the null ban, deduplication of complete facts, canonical order). So an input the codec refuses is the
 * codec's EncodingFailure (the parameter, `parameter.field` for a fact's field, and the fault), a read's ReadFailure
 * reason at stage encode and a write's own EncodingFailure, whatever statement would have read it first. A Stream
 * parameter arrives here collected (params.ts), so its distinct facts follow the same rule.
 *
 * Every relation input then travels as its arrays, whatever its size (lower/shapes/relparam): each of its placeholders
 * in a statement carries one array of its normal facts over the statement's columns, which that placeholder alone
 * writes (`RelationInput.array`), so the input's facts are encoded once in all. The execution's Bind messages are
 * bounded, not its rows: one longer than PostgreSQL reads is refused before the flight is sent (wire/batch.ts), as is a
 * column whose array is longer than one message holds, at its placeholder, each as InputTooLarge, a write's
 * ExecutionFailure reason and a read's ReadFailure reason at stage resource.
 */
export const executionInputs = (
	codecs: ParamCodecs,
	params: HostParams
): Result.Result<ExecutionInputs, EncodingFailure | InputTooLarge> => {
	const relations = new Map<ParamId, RelationInput>()
	const scalars = new Map<ParamId, Param>()
	const seeks = new Map<ParamId, Param>()
	/** The text `encode` makes of the parameter `decl`'s value, set at its id in `into`, or why it refuses it. */
	const encoded = (
		decl: { readonly id: ParamId; readonly name: string },
		encode: Encoder,
		into: Map<ParamId, Param>
	): Result.Result<undefined, EncodingFailure> => {
		const text = encode(params[decl.name])
		if (!text.ok) {
			return Result.fail(text.error)
		}
		into.set(decl.id, text.value)
		return Result.succeed(undefined)
	}
	for (const codec of codecs) {
		switch (codec.kind) {
			case "relation": {
				const input = prepareInput(codec, params[codec.decl.name])
				if (Result.isFailure(input)) {
					return Result.fail(input.failure)
				}
				relations.set(codec.decl.id, input.success)
				break
			}
			case "scalar": {
				const text = encoded(codec.decl, codec.encode, scalars)
				if (Result.isFailure(text)) {
					return Result.fail(text.failure)
				}
				break
			}
			case "pattern": {
				const text = encoded(codec.decl, patternEncoder, scalars)
				if (Result.isFailure(text)) {
					return Result.fail(text.failure)
				}
				const seek = encoded(codec.decl, seekEncoder, seeks)
				if (Result.isFailure(seek)) {
					return Result.fail(seek.failure)
				}
				break
			}
		}
	}
	return Result.succeed({ params, scalars, seeks, relations })
}
