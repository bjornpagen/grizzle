/**
 * The call of a flight function (write/program/flight-function.ts) as the adapter sends it: one statement, `SELECT
 * <schema>.<function>(ROW($1::T1, ...)::<schema>.<input type>)`, printed from its AST as every statement grizzle sends
 * is, its placeholders the function's input attributes in order, each filled by the host's encoder of the attribute's
 * slot, as each placeholder of the flight's statements was filled when the host sent them apart. A flight of no input
 * is called with no argument. The function returns each row of every statement whose rows the host reads as one record
 * text (runtime/write/record.ts), or nothing where it returns no rows; its rows are the call's rows, in the order the
 * function returned them.
 */
import { mapNonEmpty, type NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import type { TypeRef } from "#compiler/core/literal.ts"
import type { OutputRows, OutputText } from "#compiler/core/wire.ts"
import type { Codebook } from "#compiler/ir/codes.ts"
import type { WriteSlot } from "#compiler/ir/products.ts"
import { writeSlotOf } from "#compiler/runtime/lower/slots.ts"
import type { FlightCall, ServedWrite } from "#compiler/runtime/write/flight.ts"
import { recordCells } from "#compiler/runtime/write/record.ts"
import { type Prepared, prepared } from "#compiler/core/prepared.ts"
import type { EmittedText } from "#compiler/sql/ast.ts"
import { composite, param, provedSelect, qualifiedCall, targetAs } from "#compiler/sql/build.ts"
import { costChosen, emitText } from "#compiler/sql/emit.ts"
import { emptyNameMap } from "#compiler/sql/naming.ts"
import { flightTypes } from "#compiler/sql/type-schemas.ts"

/** One attribute of a flight's input as its call fills it: the type its placeholder is cast to, as the AST states it. */
export interface CallAttribute {
	readonly ref: TypeRef
}

/** What a flight's call is printed from: its schema, its function, and its input type with its attributes, or none. */
export interface CallShape {
	readonly schema: string
	readonly fn: string
	readonly input:
		| { readonly kind: "none" }
		| {
				readonly kind: "composite"
				readonly type: string
				readonly attributes: NonEmptyReadonlyArray<CallAttribute>
		  }
}

/**
 * The call of `shape` (see the header): one target, the function's call, under no proof of the rows a query delivers
 * but that they are the function's (`certified`), which the host reads in their order and never as a set.
 */
export const flightCallText = (shape: CallShape): Prepared<EmittedText> => {
	const fn = qualifiedCall(
		{ kind: "qualified", schema: shape.schema, name: shape.fn, volatility: "VOLATILE" },
		shape.input.kind === "none"
			? []
			: [
					composite(
						mapNonEmpty(shape.input.attributes, (a, at) => param(at + 1, a.ref)),
						{
							kind: "named",
							schema: flightTypes(shape.schema),
							name: shape.input.type,
							typmod: [],
							array: false
						}
					)
				]
	)
	const printed = emitText(provedSelect("certified", [targetAs(fn, "c1")], [], []), emptyNameMap, costChosen)
	return prepared({ text: printed.text, types: printed.types })
}

/** A line of a flight function's body a statement starts at, and its index (write/program/flight-function.ts). */
export interface CallLine {
	readonly line: number
	readonly statement: number
}

/**
 * The index of the statement of the flight function `fn` that a failure's CONTEXT names, or none where it names no
 * statement of it: the CONTEXT's outermost frame of the function, "PL/pgSQL function [<schema>.]<fn>(<args>) line <n> at
 * ...", its schema named where the caller's search_path does not reach it (format_procedure), its line looked up among the lines statements start at (`lines`). A failure inside a function the flight's
 * statement called is the statement's: its frame is the outermost of the flight's own, the last of the CONTEXT's lines
 * that names it. A failure of the call itself, before the body runs (a value the input type refuses), names no line of it.
 */
export const statementAt = (
	lines: ReadonlyArray<CallLine>,
	fn: string,
	context: string
): number | undefined => {
	const own = context
		.split("\n")
		.filter(
			(l) =>
				l.startsWith(`PL/pgSQL function ${fn}(`) ||
				(l.startsWith("PL/pgSQL function ") && l.includes(`.${fn}(`))
		)
	const last = own[own.length - 1]
	if (last === undefined) {
		return undefined
	}
	const marker = last.lastIndexOf(") line ")
	if (marker < 0) {
		return undefined
	}
	const digits = last.slice(marker + ") line ".length).split(" ")[0] ?? ""
	const line = Number(digits)
	return lines.find((l) => l.line === line)?.statement
}

/**
 * A flight's call as an application sends it (runtime/write/flight.ts FlightCall loaded): its named text, the encoder
 * of each input attribute's slot in placeholder order (runtime/lower/slots.ts writeSlotOf), its function's name, which
 * a failure's CONTEXT names it by, and the lines its statements start at.
 */
export interface LoadedCall {
	readonly text: Prepared<EmittedText>
	readonly slots: ReadonlyArray<WriteSlot>
	readonly fn: string
	readonly lines: ReadonlyArray<CallLine>
}

/**
 * The rows of each statement a flight's call returned, by its index among the flight's statements: each row of the
 * call one record text (runtime/write/record.ts), its first cell the statement's index, the rest the statement's row as
 * it would have delivered it sent alone. A statement no row names returned none.
 */
export const statementRows = (rows: OutputRows): ReadonlyMap<number, OutputRows> => {
	const by = new Map<number, Array<ReadonlyArray<OutputText>>>()
	for (const row of rows) {
		const [index, ...cells] = recordCells(row[0] ?? defect("a flight's call returns one text a row"))
		const at = Number(index ?? defect("a flight's row names its statement"))
		by.getOrInsert(at, []).push(cells)
	}
	return by
}

/** `call` as an application sends it under the installation's codes and its write's lock ranks and reserve (`LoadedCall`). */
export const loadCall = (
	call: FlightCall,
	codes: Codebook,
	served: Pick<ServedWrite, "ranks" | "reserve">
): LoadedCall => {
	const slotOf = writeSlotOf(codes, served.ranks, served.reserve)
	return Object.freeze({
		text: call.call,
		slots: Object.freeze(call.input.kind === "none" ? [] : call.input.attributes.map((a) => slotOf(a.slot))),
		fn: call.fn,
		lines: call.lines
	})
}
