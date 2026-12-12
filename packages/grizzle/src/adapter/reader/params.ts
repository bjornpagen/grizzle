import type { MatchFlags } from "@bjornpagen/grizzle-text/regex/parse"
import * as Arr from "effect/Array"
import * as Effect from "effect/Effect"
import * as Rec from "effect/Record"
import * as Result from "effect/Result"
import * as Stream from "effect/Stream"
import { readHost } from "#adapter/engine.ts"
import { ReadFailure } from "#adapter/errors/execution.ts"
import { CallInputRefused, PatternRefused } from "#adapter/errors/failures.ts"
import type { HostParams } from "#adapter/reader/execution.ts"
import type { CallerParamDecl, EncodingFailure, EncodingPlace } from "#compiler/plan/common.ts"
import {
	AdmittedCallPattern,
	callPatternFlags,
	encodeFailure,
	factPlace,
	hasProperties,
	isList,
	slotPlace
} from "#compiler/plan/runtime.ts"

/**
 * A read's parameter values as the statements' encoders take them.
 *
 * A relation parameter accepts an array of facts or a Stream of facts, and travels as its arrays (relations.ts): a
 * Stream is collected on the host before any statement runs, whole, and the statement's own encoder then deduplicates
 * the collected facts exactly as it does an array's; a Stream that fails is a read that could not encode its input, an
 * EncodingFailure naming the parameter (stage encode), as a write's is. A Stream parameter has no error or requirement
 * channel of its own (ParamsOf types it Stream.Stream<Fact>); a failure that arrives anyway is still the read's
 * encoding failure, never a defect.
 * Scalar parameters and arrays pass through unchanged.
 *
 * The parameters reach the runtime as a call's input holds them (db/input.ts), any value a caller passes: the map is
 * read once at the call's boundary, by the program's declared names (readParams), and each value stays opaque until its
 * own boundary reads it, a scalar by its codec's admitter, a relation's facts by the relation normalizer, a Stream by
 * relationStreams. Stream.isStream only tells a Stream from the other values; a failure the Stream raises is the
 * read's encoding failure.
 */

/**
 * Parameter values by name, one own entry for every name the boundary read, each a property's value off the caller's
 * map, opaque until its codec reads it, or undefined where the map holds no own property of that name: so every later
 * read by a declared name meets the entry the boundary read, never a member of Object.prototype (`constructor`,
 * `toString`), however the record is spread.
 */
export type ParamValues = Readonly<Record<string, unknown>>

/** Params that are no record of the program's parameters, or whose reading throws (CallInputRefused `params`). */
const unreadParams = new CallInputRefused({ fault: { kind: "params" } })

/**
 * The values of the parameters `declared` of the program `program`, as its workload serves it, off a JavaScript caller's
 * map of them, read once at the call's boundary (core/host.ts hostRead): each the value of the map's own property of
 * its name (ownValue), a data property's value or what its getter returns called once, never a value the map inherits,
 * and nothing else of the map, so every later read is of the copy, one own entry per declared name; a relation parameter the
 * map leaves out holds no facts, an empty array, as a fact array a call's facts leave out does (ParamArg types its key
 * optional), so every reader after it, a read's encoder and a write's binding alike, meets a relation parameter's facts
 * and never its absence, and a scalar one left out stays absent, which its codec refuses. An argument that is no
 * record (undefined, null, any other primitive, a function or an array, none of which ParamArg admits), or a map whose
 * reading throws (a refusing proxy), is refused as the input's `params`, whether or not the program declares a
 * parameter; a key of the map that names none of the program's parameters, which ParamArg refuses too, is refused as
 * itself (CallInputFault `undeclared`): a parameter the caller meant and misspelled, or one another program takes, fails closed
 * instead of binding nothing. Each value stays opaque here, to be read at its own boundary: a scalar by its codec's
 * admitter, a relation's facts by the relation normalizer, a Stream by relationStreams.
 */
export const readParams = (
	program: string,
	declared: ReadonlyArray<CallerParamDecl>,
	params: unknown
): Result.Result<ParamValues, CallInputRefused> =>
	readHost(unreadParams, () => {
		if (typeof params !== "object" || !hasProperties(params) || isList(params)) {
			return Result.fail(unreadParams)
		}
		const undeclared = Arr.findFirst(
			Rec.keys(params),
			(key) => !Arr.some(declared, (decl) => decl.name === key)
		)
		if (undeclared._tag === "Some") {
			return Result.fail(
				new CallInputRefused({
					fault: { kind: "undeclared", program, parameter: undeclared.value }
				})
			)
		}
		return Result.succeed(
			Rec.fromEntries(
				Arr.map(declared, (decl) => {
					const value = ownValue(params, decl.name)
					return [
						decl.name,
						value === undefined && decl.kind === "relation" ? noFacts : value
					] as const
				})
			)
		)
	})

/**
 * The value of `record`'s own property `name`, a data property's value or what its getter returns called once, or
 * undefined where it holds none: never a value it inherits, Object.prototype's members among them.
 */
const ownValue = (record: Readonly<Record<string, unknown>>, name: string): unknown =>
	Rec.has(record, name) ? record[name] : undefined

/** The facts of a relation parameter its call's map leaves out: none. */
const noFacts: ReadonlyArray<never> = Object.freeze([])

/**
 * A key's values off a JavaScript caller's record, read once at the boundary as readParams reads a map: the values at
 * the key's `fields` and nothing else of it, so a whole fact of the key's relation names its key. An argument that is
 * no record, or whose reading throws, is refused as the input's `params`.
 */
export const readKeyValues = (
	fields: ReadonlyArray<string>,
	values: unknown
): Result.Result<ParamValues, CallInputRefused> =>
	readHost(unreadParams, () =>
		typeof values !== "object" || !hasProperties(values) || isList(values)
			? Result.fail(unreadParams)
			: Result.succeed(valuesAt(fields, values))
	)

/** The values of a record at `names`, one own entry each, its own property's value (ownValue) or undefined. */
const valuesAt = (
	names: ReadonlyArray<string>,
	record: Readonly<Record<string, unknown>>
): ParamValues => Rec.fromEntries(Arr.map(names, (name) => [name, ownValue(record, name)] as const))

/**
 * The parameters with each pattern parameter's source admitted under its flags (Text.patternParam), its value the
 * admission (AdmittedCallPattern), the one value its placeholder's encoder takes, so no source reaches PostgreSQL
 * unadmitted: a source the admission refuses is the read's PatternRefused, before any SQL and before any Stream the call
 * holds is read; a value that is no string is the codec's refusal, textType, and one left out nullValue, as a text
 * parameter's are.
 */
const admittedParams = (
	declared: ReadonlyArray<CallerParamDecl>,
	params: ParamValues
): Result.Result<ParamValues, PatternRefused | EncodingFailure> => {
	const admitted: Array<readonly [string, unknown]> = []
	for (const decl of declared) {
		if (decl.kind !== "pattern") {
			continue
		}
		const pattern = admittedSource(decl.name, slotPlace(decl.name), decl.flags, params[decl.name])
		if (Result.isFailure(pattern)) {
			return Result.fail(pattern.failure)
		}
		admitted.push([decl.name, pattern.success])
	}
	return Result.succeed(
		admitted.length === 0 ? params : { ...params, ...Rec.fromEntries(admitted) }
	)
}

/**
 * The parameters with each relation parameter's pattern columns admitted (Text.patternColumn, patternFacts), once its
 * Streams are collected: each row's source under its column's flags, a refused row the read's PatternRefused naming it.
 */
const admittedColumns = (
	declared: ReadonlyArray<CallerParamDecl>,
	params: ParamValues
): Result.Result<ParamValues, PatternRefused | EncodingFailure> => {
	const admitted: Array<readonly [string, unknown]> = []
	for (const decl of declared) {
		if (decl.kind !== "relation") {
			continue
		}
		const columns = Arr.flatMap(decl.heading, (c) => {
			const flags = callPatternFlags(c.type)
			return flags === undefined ? [] : [{ name: c.name, flags }]
		})
		if (!Arr.isArrayNonEmpty(columns)) {
			continue
		}
		const facts = patternFacts(decl.name, columns, params[decl.name])
		if (Result.isFailure(facts)) {
			return Result.fail(facts.failure)
		}
		admitted.push([decl.name, facts.success])
	}
	return Result.succeed(
		admitted.length === 0 ? params : { ...params, ...Rec.fromEntries(admitted) }
	)
}

/**
 * A pattern's source admitted under `flags` where `param` names it: the admission (AdmittedCallPattern), the read's
 * PatternRefused where the admission refuses it, or the codec's refusal at `place` of a value that is no string,
 * textType, and of none, nullValue, as a text parameter's are.
 */
const admittedSource = (
	param: string,
	place: EncodingPlace,
	flags: MatchFlags,
	source: unknown
): Result.Result<AdmittedCallPattern, PatternRefused | EncodingFailure> => {
	if (typeof source !== "string") {
		return Result.fail(
			encodeFailure(source === undefined || source === null ? "nullValue" : "textType", place)
		)
	}
	const pattern = AdmittedCallPattern.admit(source, flags)
	return pattern.ok
		? Result.succeed(pattern.value)
		: Result.fail(new PatternRefused({ param, source, flags, refusal: pattern.error }))
}

/**
 * A relation parameter's facts with each pattern column's source admitted (Text.patternColumn), each row's value its
 * ARE, the text the column's array carries, so the array the statement binds holds no source the read did not admit;
 * a refused row fails the read, its place `<parameter>[<row>].<field>`, and a cell that is no string fails as any
 * column's cell of a relation parameter does, at `<parameter>.<field>` (codec/recordset.ts placeOf). A column's value is the row's own property (ownValue), never one it inherits. A value that is no list of
 * records is left to the relation's encoder, which refuses its shape.
 */
const patternFacts = (
	name: string,
	columns: Arr.NonEmptyReadonlyArray<{ readonly name: string; readonly flags: MatchFlags }>,
	facts: unknown
): Result.Result<unknown, PatternRefused | EncodingFailure> => {
	if (!isList(facts)) {
		return Result.succeed(facts)
	}
	const rows: Array<unknown> = []
	for (const [at, fact] of facts.entries()) {
		if (typeof fact !== "object" || fact === null || !hasProperties(fact)) {
			rows.push(fact)
			continue
		}
		const row: Record<string, unknown> = { ...fact }
		for (const column of columns) {
			const pattern = admittedSource(
				`${name}[${at}].${column.name}`,
				slotPlace(`${name}.${column.name}`),
				column.flags,
				ownValue(fact, column.name)
			)
			if (Result.isFailure(pattern)) {
				return Result.fail(pattern.failure)
			}
			row[column.name] = pattern.success.are
		}
		rows.push(row)
	}
	return Result.succeed(rows)
}

/** A declared relation parameter whose value is a Stream, with its Stream. */
interface RelationStream {
	readonly decl: CallerParamDecl
	readonly stream: Stream.Stream<unknown, unknown>
}

/**
 * The one site of the fact that a Stream a call's parameters hold has no requirement: the typed handle types a
 * relation parameter's Stream with none (live/program.ts InputOf, types/core ParamArg), and Stream.isStream reads the
 * rest, a Stream, which no runtime check can read the requirement channel of.
 */
const isParamStream = (value: unknown): value is Stream.Stream<unknown, unknown> =>
	Stream.isStream(value)

/** A parameter's value whose reading throws (relationStreams): an EncodingFailure naming no slot. */
const unreadValue = encodeFailure("factShape", factPlace)

/**
 * The declared relation parameters whose value is a Stream, each with its Stream, recognized at the boundary
 * (isParamStream, hostRead): a value whose reading throws is refused as factShape naming no slot. Its facts are checked
 * by the statement's encoder once collected, and a failure that arrives anyway is mapped to the read's encoding failure.
 */
export const relationStreams = (
	declared: ReadonlyArray<CallerParamDecl>,
	params: ParamValues
): Result.Result<ReadonlyArray<RelationStream>, EncodingFailure> =>
	readHost(unreadValue, () =>
		Result.succeed(
			Arr.flatMap(declared, (decl) => {
				const value = params[decl.name]
				return decl.kind === "relation" && value !== undefined && isParamStream(value)
					? [{ decl, stream: value }]
					: []
			})
		)
	)

/** Collects the Stream relation parameter `decl`, whole; a Stream that fails encodes nothing of the parameter. */
const collect = (
	decl: CallerParamDecl,
	stream: Stream.Stream<unknown, unknown>
): Effect.Effect<ReadonlyArray<unknown>, ReadFailure> =>
	stream.pipe(
		Stream.mapError(
			() => new ReadFailure({ reason: encodeFailure("factShape", slotPlace(decl.name)) })
		),
		Stream.runCollect
	)

/**
 * The parameters of the read `program`, as its workload serves it, read once (readParams), with every Stream relation
 * parameter collected.
 */
export const hostParams = (
	program: string,
	declared: ReadonlyArray<CallerParamDecl>,
	params: unknown
): Effect.Effect<HostParams, ReadFailure> =>
	Effect.suspend(() => {
		const stated = readParams(program, declared, params)
		if (Result.isFailure(stated)) {
			return Effect.fail(new ReadFailure({ reason: stated.failure }))
		}
		const given = admittedParams(declared, stated.success)
		if (Result.isFailure(given)) {
			return Effect.fail(new ReadFailure({ reason: given.failure }))
		}
		const found = relationStreams(declared, given.success)
		if (Result.isFailure(found)) {
			return Effect.fail(new ReadFailure({ reason: found.failure }))
		}
		const streams = found.success
		const collected: Effect.Effect<ParamValues, ReadFailure> =
			streams.length === 0
				? Effect.succeed(given.success)
				: Effect.map(
						Effect.forEach(streams, ({ decl, stream }) =>
							Effect.map(collect(decl, stream), (facts) => [decl.name, facts] as const)
						),
						(read) => ({ ...given.success, ...Rec.fromEntries(read) })
					)
		return Effect.flatMap(collected, (values) => {
			const admitted = admittedColumns(declared, values)
			return Result.isFailure(admitted)
				? Effect.fail(new ReadFailure({ reason: admitted.failure }))
				: Effect.succeed(admitted.success)
		})
	})
