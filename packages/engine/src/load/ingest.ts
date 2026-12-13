/**
 * A load's ingest (lane BULK-A, load/types.ts): each document bound on the host as its call would be (`bindDocument`,
 * runtime/write/bind.ts documentStages: its facts admitted and normalized alone, its key generations' digests filled,
 * its rows of every stage encoded, none written), then a batch of bound documents copied, each stage's rows of every
 * document in one binary COPY (`copyStages`, codec/binary.ts encodedCopyRows), document after document, each row its
 * document's ordinal (load/types.ts DocOrdinal), the caller's index of it in the load. A document its binding refuses
 * before any SQL, a same-key conflict among its own facts or a value its types refuse, binds nothing and is refused.
 */
import * as Result from "@bjornpagen/grizzle-text/base/result"
import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import { nominal } from "#compiler/core/brand.ts"
import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import {
	type EncodedRows,
	encodedCopyRows,
	encodedRows,
	type StagedDocument
} from "#compiler/codec/binary.ts"
import type { EncodingFailure } from "#compiler/core/errors.ts"
import type { FactsBound, StageBound } from "#compiler/ir/products.ts"
import type { CutKeyRead } from "#compiler/load/compile.ts"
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
 * The most bytes of data one jsonb object holds: the summed bytes of its keys' and values' data, which
 * convertJsonbObject refuses past ("total size of jsonb object elements exceeds the maximum"), each JEntry's offset field
 * being 28 bits. An apply's credit map of a relation (load/visible.ts changeMap, one jsonb object of each key the apply
 * wrote to its least document) must stay within it, so a document's keys (`mapBytes`) are held to it, alone at ingest
 * and summed by an apply's cut.
 *
 * @limitKind published
 * @owner PostgreSQL 19.0
 * @unit bytes
 * @scope one jsonb object's keys' and values' data
 * @source src/include/utils/jsonb.h JENTRY_OFFLENMASK 0x0FFFFFFF; src/backend/utils/adt/jsonb_util.c convertJsonbObject
 */
export const creditMapMostBytes = 2 ** 28 - 1

declare const cutKeyBrand: unique symbol

/**
 * One key of a mutable or upkeep unit a document writes, spelled canonically (`documentCutKeys`, its one minter): the unit's
 * name, a NUL, then each field of its key as its stage's binary COPY holds it, its length and its bytes in hex. A
 * stage holds a unit key's field at its pg_catalog base whichever stage it is, so one key read from any stage of any
 * document is one CutKey, and two documents writing one key of a unit hold equal ones (the load's cut, which an apply's
 * documents after a refused one are skipped by where they write a key it wrote).
 */
export type CutKey = string & { readonly [cutKeyBrand]: true }

/** A CutKey of its canonical spelling, which documentCutKeys alone spells. */
const cutKey = nominal<string, CutKey>()

/** The count of the ordinal columns a stage's row holds before its input's own (codec/binary.ts copyRows). */
const ordinalFields = 2

/**
 * The cut keys of `rows`, one document's rows of one stage written (EncodedRows), each read of `reads` one key a row
 * (CutKey, its canonical spelling), each once.
 */
export const documentCutKeys = (rows: EncodedRows, reads: ReadonlyArray<CutKeyRead>): ReadonlyArray<CutKey> => {
	if (reads.length === 0) {
		return []
	}
	const view = new DataView(rows.bytes.buffer, rows.bytes.byteOffset, rows.bytes.byteLength)
	const keys = new Set<CutKey>()
	for (let row = 0, offset = 0; row < rows.count; row += 1) {
		const fields = view.getInt16(offset)
		offset += 2
		const spans: Array<{ readonly at: number; readonly length: number }> = []
		for (let f = 0; f < fields; f += 1) {
			const length = view.getInt32(offset)
			spans.push({ at: offset + 4, length })
			offset += 4 + Math.max(length, 0)
		}
		for (const read of reads) {
			let key = `${read.unit}\u0000`
			for (const column of read.columns) {
				const span = defined(spans[ordinalFields + column], "a cut key's stage column")
				const value = span.length < 0 ? "" : rows.bytes.subarray(span.at, span.at + span.length).toHex()
				const field = [String(span.length), value]
				key += `${field.join(":")};`
			}
			keys.add(cutKey(key))
		}
	}
	return [...keys]
}

/** The most bytes of an int4 as a jsonb numeric: a 4-byte varlena header, a 2-byte short numeric header and at most
 * three base-10000 digits of 2 bytes (2147483647), padded to int alignment first by at most 3 (jsonb_util.c
 * convertJsonbScalar padBufferToInt; numeric.c make_result, NUMERIC_SHORT). */
const int4Numeric = 4 + 2 + 3 * 2 + 3

/**
 * The most bytes an entry of a map a load's statement builds over a stage's rows spends beside its columns, the
 * greater of its two maps' (load/visible.ts): a credit map's, its key text's brackets and its value, the key's
 * document, an int4 numeric (`int4Numeric`); and a least-row map's (load/stage.ts leastOf), its key text's brackets,
 * the padding before its value, and its value `[d, o, [traced…]]`, an array's 4-byte header and three 4-byte JEntries,
 * two int4 numerics, the padding before the nested array and its 4-byte header. The least-row map's is the greater.
 *
 * @limitKind derived
 * @owner PostgreSQL 19.0 jsonb's layout
 * @unit bytes
 * @scope one entry of a map a load's statement builds over a stage's rows
 * @derivation 2 brackets + 3 padding + (4 + 3 × 4) array + 2 × int4Numeric + 3 padding + 4 nested header, against the
 * credit entry's 2 + int4Numeric (jsonb_util.c convertJsonbArray, convertJsonbScalar)
 */
const entryBytes = 2 + 3 + (4 + 3 * 4) + 2 * int4Numeric + 3 + 4

/**
 * The most bytes a key column spends in its credit map's key text beyond 6 bytes a byte of its stage value: its
 * string's two quotes and its separator, `, `. Each byte of a key's column spells at most 6 in it: a text's byte as
 * escape_json spells it, \u00XX the longest; an integer's decimal digits (int2 6 of 2 bytes, int4 11 of 4, int8 20 of 8);
 * a boolean's `false` of 1; a uuid's 36 of 16; a bytes value's or a digest's hex, 2 a byte.
 *
 * @limitKind derived
 * @owner PostgreSQL 19.0 json_build_array's text (json.c escape_json, add_json)
 * @unit bytes
 * @scope one column of one credit map key
 * @derivation 2 quotes + 2 separator bytes
 */
const columnBytes = 4

/**
 * The most bytes a column of a least-row map's image (load/stage.ts leastOf) spends beyond 6 bytes a byte of its stage
 * value: its 4-byte JEntry, at most 3 bytes of alignment padding, and 2 a bytes value's jsonb string spends past 2 a
 * byte (its `\\x`, an empty one's past its none). A value's jsonb takes at most 6 bytes a byte of its stage value: a
 * text's raw bytes, an integer's numeric (int2's 10 of 2 bytes, int4's 12 of 4, int8's 16 of 8), a float's shortest
 * decimal numeric, a time's or a uuid's text, a boolean none.
 *
 * @limitKind derived
 * @owner PostgreSQL 19.0 jsonb's layout (jsonb_util.c convertJsonbArray, convertJsonbScalar)
 * @unit bytes
 * @scope one column of one least-row map entry's image
 * @derivation 4 JEntry + 3 padding + 2 a bytes value's prefix
 */
const imageColumnBytes = 4 + 3 + 2

/** How a map's entry reads one column of a stage row: the stage column it is (`column`, its index among the stage's
 * columns), or its fixed bytes, a fixed-size type's or a digest's, which no stage column holds (`fixed`). */
export type ColumnRead =
	| { readonly kind: "column"; readonly column: number }
	| { readonly kind: "fixed"; readonly bytes: number }

/**
 * How one insert reads a stage row into the maps its statement builds (KeyRead): its key, each column of the relation's
 * key it writes (`key`), and its image, each column its row lineage traces (`image`, load/stage.ts leastOf), each a
 * ColumnRead.
 */
export interface KeyRead {
	readonly key: NonEmptyReadonlyArray<ColumnRead>
	readonly image: NonEmptyReadonlyArray<ColumnRead>
}

/**
 * The most bytes the rows `rows`, a document's rows of one stage, add to any one map their statement builds, each
 * insert that reads the stage (`reads`) one entry a row: the entry's own bytes (`entryBytes`), each column of its key 6
 * bytes a byte of its value and its spelling's own (`columnBytes`), and each column of its image 6 bytes a byte and its
 * own (`imageColumnBytes`), the least-row map's entry, which is greater than the credit map's over the same key. A sum
 * over documents bounds each map of an apply holding them.
 */
export const mapBytesOf = (rows: StagedDocument, reads: ReadonlyArray<KeyRead>): number => {
	let bytes = 0
	const valueAt = (c: ColumnRead, at: number): number =>
		c.kind === "fixed"
			? c.bytes
			: Math.max(defined(rows.columns[c.column], "a map's stage column").length(at), 0)
	for (const read of reads) {
		for (let at = 0; at < rows.count; at += 1) {
			bytes += entryBytes
			for (const c of read.key) {
				bytes += 6 * valueAt(c, at) + columnBytes
			}
			for (const c of read.image) {
				bytes += 6 * valueAt(c, at) + imageColumnBytes
			}
		}
	}
	return bytes
}

/**
 * A document bound on the host (`bindDocument`): its rows of each stage of the flight that holds any, by the stage's
 * name, written as their COPY streams them (codec/binary.ts EncodedRows), the bytes they take (`bytes`), which a load
 * sizes its applies by, and the most bytes its keys add to its apply's credit maps (`mapBytes`, mapBytesOf), which an
 * apply's cut sums within creditMapMostBytes. Plain data and byte arrays alone, so a worker thread that bound it hands
 * it back by transfer.
 */
export interface BoundDocument {
	readonly document: DocOrdinal
	readonly stages: ReadonlyMap<string, EncodedRows>
	readonly bytes: number
	readonly mapBytes: number
	/** Each key of a mutable or upkeep unit it writes (CutKey), once: a later document of its load writing one is
	 * skipped where it is refused. */
	readonly cutKeys: ReadonlyArray<CutKey>
}

/** How a stage's rows are read for their keys (load/served.ts ServedLoadStage `keys`, `cutKeys`). */
export interface StageKeys {
	readonly keys: ReadonlyArray<KeyRead>
	readonly cutKeys: ReadonlyArray<CutKeyRead>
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
	document: DocOrdinal,
	keys: (stage: string) => StageKeys
): Result.Result<BoundDocument, BindRefusal> =>
	Result.flatMap(
		Result.flatMap(admittedCall(flight, inputs.members), (admission) =>
			documentStages(flight, { calls: [admission], params: inputs.params }, document)
		),
		(bound): Result.Result<BoundDocument, BindRefusal> => {
			if (bound.kind !== "staged") {
				return Result.err(bound)
			}
			const stages = new Map<string, EncodedRows>()
			let bytes = 0
			let mapBytes = 0
			const cutKeys = new Set<CutKey>()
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
				const read = keys(name)
				mapBytes += mapBytesOf(rows, read.keys)
				for (const key of documentCutKeys(encoded.value, read.cutKeys)) {
					cutKeys.add(key)
				}
			}
			return Result.ok({ document, stages, bytes, mapBytes, cutKeys: [...cutKeys] })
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
