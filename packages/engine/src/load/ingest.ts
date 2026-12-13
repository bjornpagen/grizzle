/**
 * A load's ingest (lane BULK-A, load/types.ts): each document bound on the host as its call would be (`bindDocument`,
 * runtime/write/bind.ts documentStages: its facts admitted and normalized alone, its key generations' digests filled,
 * its rows of every stage encoded, none written), then a batch of bound documents copied, each stage's rows of every
 * document in one binary COPY (`copyStages`, codec/binary.ts encodedCopyRows), document after document, each row its
 * document's ordinal (load/types.ts DocOrdinal), the caller's index of it in the load. A document its binding refuses
 * before any SQL, a same-key conflict among its own facts or a value its types refuse, binds nothing and is refused.
 */
import * as Result from "@bjornpagen/grizzle-text/base/result"
import { type EncodedRows, encodedCopyRows, encodedRows } from "#compiler/codec/binary.ts"
import type { EncodingFailure } from "#compiler/core/errors.ts"
import type { FactsBound, StageBound } from "#compiler/ir/products.ts"
import type { DocOrdinal } from "#compiler/load/types.ts"
import {
	admittedCall,
	type BindInputs,
	documentStages,
	type Rejected
} from "#compiler/runtime/write/bind.ts"
import type { FlightWrite, StageStep } from "#compiler/runtime/write/flight.ts"
import type { StageTexts } from "#compiler/sql/ast.ts"

/** Why a load's binding refused a document before any SQL: a same-key conflict among its facts (`Rejected`), or a value
 * its types refuse. */
export type BindRefusal = Rejected | EncodingFailure | FactsBound

/**
 * A document bound on the host (`bindDocument`): its rows of each stage of the flight that holds any, by the stage's
 * name, written as their COPY streams them (codec/binary.ts EncodedRows), and the bytes they take (`bytes`), which a load
 * sizes its applies by. Plain data and byte arrays alone, so a worker thread that bound it hands it back by transfer.
 */
export interface BoundDocument {
	readonly document: DocOrdinal
	readonly stages: ReadonlyMap<string, EncodedRows>
	readonly bytes: number
}

/**
 * One document of a load, `inputs` its call's, bound on the host as `document` (BoundDocument), or its refusal. Its rows
 * are copied by one stream at a time: copyStages numbers them over the batch it copies them in, rewriting their
 * ordinals in place, and its stream copies their bytes into its own frames, so a document copied again in a later
 * batch, after the last stream that read it, is numbered over that batch.
 */
export const bindDocument = (
	flight: FlightWrite,
	inputs: BindInputs,
	document: DocOrdinal
): Result.Result<BoundDocument, BindRefusal> =>
	Result.flatMap(
		Result.flatMap(admittedCall(flight, inputs.members), (admission) =>
			documentStages(
				flight,
				{ calls: [admission], params: inputs.params, transport: inputs.transport },
				document
			)
		),
		(bound): Result.Result<BoundDocument, BindRefusal> => {
			if (bound.kind !== "staged") {
				return Result.err(bound)
			}
			const stages = new Map<string, EncodedRows>()
			let bytes = 0
			for (const [name, rows] of bound.stages) {
				if (rows.count === 0) {
					continue
				}
				const encoded = encodedRows(rows)
				if (!encoded.ok) {
					return encoded
				}
				stages.set(name, encoded.value)
				bytes += encoded.value.bytes.length
			}
			return Result.ok({ document, stages, bytes })
		}
	)

/**
 * The COPYs of `documents`, bound (`bindDocument`), in their order: one a stage of `flight` any of them fills, under
 * its load texts (`texts`, by its name: a load's COPY admits every row, load/stage.ts LoadStage), or the StageBound of a
 * stage of more rows, or documents, than an int4 numbers.
 */
export const copyStages = (
	flight: FlightWrite,
	documents: ReadonlyArray<BoundDocument>,
	texts: (stage: string) => StageTexts
): Result.Result<ReadonlyArray<StageStep>, StageBound> =>
	Result.each(
		[...flight.stages].flatMap(([name, stage]) => {
			const rows = documents.flatMap((d) => {
				const staged = d.stages.get(name)
				return staged === undefined ? [] : [staged]
			})
			return rows.length === 0 ? [] : [{ name, input: stage.input, rows }]
		}),
		({ name, input, rows }) =>
			Result.map(encodedCopyRows(input, rows), (copied): StageStep => ({
				stage: texts(name),
				rows: copied
			}))
	)
