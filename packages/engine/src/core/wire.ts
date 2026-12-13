import { isNonEmpty, type NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import type * as Result from "@bjornpagen/grizzle-text/base/result"
import { type EncodingFailure, maxAllocSize } from "#compiler/core/errors.ts"
import { int4Max } from "#compiler/core/integers.ts"

/**
 * The longest message a PostgreSQL backend reads from a client, as the message's Int32 length counts it, itself
 * included: a Query or Parse message holding a statement, or a Bind message carrying one execution's parameters, each
 * read under it by SocketBackend (src/backend/tcop/postgres.c). A longer one is "invalid message length"
 * (src/backend/libpq/pqcomm.c pq_getmessage), after which the backend ends the connection without an ErrorResponse,
 * so a statement whose text is longer, in UTF-8 bytes, is refused as ResourceBound (statementBytes) when it is printed,
 * and a statement whose Parse message, its text with its name and fields, or whose Bind message would be longer is
 * refused on the host as InputTooLarge before its flight is sent (the shell's wire/batch.ts).
 *
 * @limitKind derived
 * @owner PostgreSQL 19.0's frontend/backend protocol
 * @unit bytes
 * @scope one message from client to server, as its Int32 length counts it, itself included
 * @derivation a protocol constant, PQ_LARGE_MESSAGE_LIMIT, which libpq.h defines as one less than MaxAllocSize:
 *   "#define PQ_LARGE_MESSAGE_LIMIT (MaxAllocSize - 1)"
 *   (https://github.com/postgres/postgres/blob/REL_19_0/src/include/libpq/libpq.h#L34, verified 2026-11-20)
 * @from {@link maxAllocSize}
 */
export const messageMaxBytes = maxAllocSize - 1

/**
 * The bytes of a Datum, the slot array_recv allocates for each element it reads (`palloc(nitems * sizeof(Datum))`).
 *
 * @limitKind published
 * @owner PostgreSQL 19.0
 * @unit bytes
 * @scope one Datum, on every platform PostgreSQL 19 builds on
 * @constraint compile-time constant
 * @source https://github.com/postgres/postgres/blob/REL_19_0/src/include/postgres.h#L76
 * @quote #define SIZEOF_DATUM 8
 * @verified 2026-12-10
 */
const datumBytes = 8

/**
 * The most elements of one array PostgreSQL 19 receives: array_recv reads the dimension, then ArrayGetNItems refuses a
 * count past MaxArraySize with 54000, "array size exceeds the maximum allowed", whatever the array's bytes, so an array
 * of short elements (a boolean's 5 bytes, an int2's 6) passes it under a message that fits. A column's array past it is
 * refused on the host as its LiteralBound `elements`, before a byte of it is read.
 *
 * @limitKind derived
 * @owner PostgreSQL 19.0
 * @unit array elements
 * @scope the elements of one array parameter, as array_recv reads its dimension
 * @derivation MaxArraySize, "#define MaxArraySize ((Size) (MaxAllocSize / sizeof(Datum)))"
 *   (https://github.com/postgres/postgres/blob/REL_19_0/src/include/utils/array.h#L82, verified 2026-12-10), which
 *   ArrayGetNItemsSafe refuses past, "if ((Size) ret > MaxArraySize)"
 *   (https://github.com/postgres/postgres/blob/REL_19_0/src/backend/utils/adt/arrayutils.c#L96, verified 2026-12-10),
 *   called by array_recv, "nitems = ArrayGetNItems(ndim, dim);"
 *   (https://github.com/postgres/postgres/blob/REL_19_0/src/backend/utils/adt/arrayfuncs.c#L1355, verified 2026-12-10)
 * @from {@link maxAllocSize}, {@link datumBytes}
 */
export const maxArrayElements = Math.floor(maxAllocSize / datumBytes)

/**
 * The most bytes of the array array_recv builds of one parameter: its header and every element as its receive function
 * holds it, aligned (Held). ReadArrayBinary sums each element's datum aligned to its type and refuses a sum past
 * MaxAllocSize with 54000, "array size exceeds the maximum allowed"; array_recv then adds the header and allocates the
 * whole, which palloc0 refuses past MaxAllocSize (XX000, "invalid memory alloc request size"). Both mid-flight, after the
 * call took its locks, so a column's array past it is refused on the host as its LiteralBound `memory` instead.
 *
 * @limitKind derived
 * @owner PostgreSQL 19.0
 * @unit bytes
 * @scope the array array_recv builds of one array parameter: its header (codec/binary.ts arrayOverheadBytes) and its elements' data
 * @derivation ReadArrayBinary, "totbytes = att_addlength_datum(totbytes, typlen, values[i]); totbytes =
 *   att_nominal_alignby(totbytes, typalignby);" and "if (!AllocSizeIsValid(totbytes))"
 *   (https://github.com/postgres/postgres/blob/REL_19_0/src/backend/utils/adt/arrayfuncs.c#L1532-L1535, verified
 *   2026-12-10), then array_recv, "nbytes += ARR_OVERHEAD_NONULLS(ndim); retval = (ArrayType *) palloc0(nbytes);"
 *   (arrayfuncs.c#L1415-L1417), each under "#define AllocSizeIsValid(size) ((Size) (size) <= MaxAllocSize)"
 *   (https://github.com/postgres/postgres/blob/REL_19_0/src/include/utils/memutils.h#L42): the header and the data
 *   together at most MaxAllocSize
 * @from {@link maxAllocSize}
 */
export const maxArrayHeldBytes = maxAllocSize

/**
 * The most bytes of one jsonb value's container: a jsonb object or array stores each entry's length or end offset in the
 * 28 bits of its JEntry, so a container whose data passes it is refused, "total size of jsonb object elements exceeds
 * the maximum" (54000). A load reads each relation it writes at a document through maps of its change (load/visible.ts),
 * each one jsonb object, so a write whose change's map would pass it is refused before anything of it is written, on a
 * load's path and on a served write's alike (`derivedFit`), as InputTooLarge `derived`.
 *
 * @limitKind published
 * @owner PostgreSQL 19.0
 * @unit bytes
 * @scope the data of one jsonb container, every entry's key and value together
 * @constraint compile-time constant
 * @source https://github.com/postgres/postgres/blob/REL_19_0/src/include/utils/jsonb.h
 * @quote #define JENTRY_OFFLENMASK		0x0FFFFFFF
 * @verified 2026-12-13
 */
export const derivedMapMaxBytes = 0x0fff_ffff

/** One map's measured bytes of one document's change (load/visible.ts entryBytes, summed over its rows). */
export interface DerivedBytes {
	readonly document: number
	readonly bytes: number
}

/**
 * What a write's change's maps decide (`derivedFit`): every map fits; or one passes its bound, though no document's
 * share of it does, so its apply is cut again before `at`, the least document at which a map's running sum in document
 * order passes it (a load's runner retakes the documents before it); or one document's own share of a map passes it,
 * which no cut makes fit, refused as InputTooLarge `derived`.
 */
export type DerivedFit =
	| { readonly kind: "fits" }
	| { readonly kind: "recut"; readonly at: number }
	| {
			readonly kind: "refused"
			readonly document: number
			readonly bytes: number
			readonly limit: number
	  }

/**
 * The one decision of a write's change against `derivedMapMaxBytes`, each of `maps` one map's measured bytes by
 * document: a served write, one document, and a load's apply, many, decide by it alike, so a document refused on one
 * path is refused on the other. The least document whose own share of a map passes the bound is refused, its share the
 * map's greatest; else an apply whose map passes it is cut again; else it fits.
 */
export const derivedFit = (maps: ReadonlyArray<ReadonlyArray<DerivedBytes>>): DerivedFit => {
	const over = maps
		.flatMap((map) => map.filter((d) => d.bytes > derivedMapMaxBytes))
		.reduce<DerivedBytes | "none">(
			(least, d) =>
				least === "none" ||
				d.document < least.document ||
				(d.document === least.document && d.bytes > least.bytes)
					? d
					: least,
			"none"
		)
	if (over !== "none") {
		return {
			kind: "refused",
			document: over.document,
			bytes: over.bytes,
			limit: derivedMapMaxBytes
		}
	}
	/** The document at which `map`'s running sum in document order first passes the bound, one pass over it. */
	const passedAt = (map: ReadonlyArray<DerivedBytes>): ReadonlyArray<number> => {
		let sum = 0
		for (const d of map.toSorted((x, y) => x.document - y.document)) {
			sum += d.bytes
			if (sum > derivedMapMaxBytes) {
				return [d.document]
			}
		}
		return []
	}
	const passing = maps.flatMap(passedAt)
	return isNonEmpty(passing)
		? { kind: "recut", at: passing.reduce((least, at) => Math.min(least, at)) }
		: { kind: "fits" }
}

/**
 * The most bytes one SSL_write takes, a C int's greatest value. Node's TLS socket hands each write it is given to one
 * SSL_write, a corked flight's chunks concatenated, and OpenSSL refuses a length past INT_MAX, which wraps negative, as
 * "bad length".
 *
 * @limitKind derived
 * @owner OpenSSL 4.1.0, as Node 26.13.0 bundles it
 * @unit bytes
 * @scope the plaintext of one SSL_write: one write Node's TLS socket is handed, a corked flight's chunks together
 * @derivation SSL_write takes its length as a C int and refuses a negative one, "int SSL_write(SSL *s, const void
 *   *buf, int num)" and "if (num < 0) {"
 *   (https://github.com/nodejs/node/blob/v26.13.0/deps/openssl/openssl/ssl/ssl_lib.c#L2647-L2653, verified
 *   2026-11-07), and Node's TLS socket passes it a write's chunks as one length, "written = SSL_write(ssl_.get(),
 *   bs->Data(), length);" (https://github.com/nodejs/node/blob/v26.13.0/src/crypto/crypto_tls.cc#L1181), so a write is
 *   at most INT_MAX bytes, the greatest integer
 * @from {@link int4Max}
 */
const sslWriteMaxBytes = int4Max

/**
 * The most bytes one send on a macOS socket carries: a write or a writev past INT_MAX is refused whole with EINVAL.
 * Node's TLS socket writes the ciphertext of one SSL_write to its socket in one call, so a flight's ciphertext is one
 * send.
 *
 * @limitKind derived
 * @owner macOS's kernel, XNU 12377.121.6
 * @unit bytes
 * @scope one write or writev to a socket on macOS: the ciphertext of one SSL_write, which Node's TLS socket writes in
 *   one call
 * @derivation sosend refuses "if (resid < 0 || resid > INT_MAX ||" with "error = EINVAL;"
 *   (https://github.com/apple-oss-distributions/xnu/blob/xnu-12377.121.6/bsd/kern/uipc_socket.c#L2122-L2124, verified
 *   2026-11-07); Node's TLS socket sizes one buffer for the whole ciphertext of a write, "allocate_hint_ = (size /
 *   kThreshold + 1) * (kThreshold + 5 + 32);"
 *   (https://github.com/nodejs/node/blob/v26.13.0/src/crypto/crypto_bio.h#L110), and hands what its buffers hold to
 *   its socket in one call, "StreamWriteResult res = underlying_stream()->Write(bufs, count);"
 *   (https://github.com/nodejs/node/blob/v26.13.0/src/crypto/crypto_tls.cc#L770). Linux refuses no length: "On Linux,
 *   write() (and similar system calls) will transfer at most 0x7ffff000 (2,147,479,552) bytes, returning the number of
 *   bytes actually transferred." (https://man7.org/linux/man-pages/man2/write.2.html, verified 2026-11-07), and libuv
 *   writes the rest
 * @from {@link int4Max}
 */
const socketSendMaxBytes = int4Max

/**
 * The most plaintext one TLS record carries. OpenSSL cuts a write into records of this many bytes but the last, its
 * max_send_fragment's default, which a peer lowers only when the client asks for max_fragment_length, and Node's TLS
 * socket asks for none.
 *
 * @limitKind published
 * @owner TLS 1.2 (RFC 5246), and TLS 1.3 alike (RFC 8446)
 * @unit bytes
 * @scope the plaintext fragment of one TLS record
 * @constraint protocol constant
 * @source https://www.rfc-editor.org/rfc/rfc5246#section-6.2.1
 * @quote The length MUST NOT exceed 2^14.
 * @verified 2026-11-07
 */
const tlsRecordPlaintextBytes = 2 ** 14

/**
 * The most bytes one TLS 1.2 record's protected fragment holds, its plaintext and all its cipher adds: a MAC, an
 * explicit IV, a nonce or padding. TLS 1.3's is 2^14 + 256 (RFC 8446 section 5.2), so a session of either version stays
 * within it.
 *
 * @limitKind published
 * @owner TLS 1.2 (RFC 5246)
 * @unit bytes
 * @scope the protected fragment of one TLS record, as TLSCiphertext.length counts it
 * @constraint protocol constant
 * @source https://www.rfc-editor.org/rfc/rfc5246#section-6.2.3
 * @quote The length MUST NOT exceed 2^14 + 2048.
 * @verified 2026-11-07
 */
const tlsRecordProtectedBytes = 2 ** 14 + 2048

/**
 * The header in front of every TLS record's fragment: its ContentType, an enum of one byte, its ProtocolVersion, two
 * uint8, and its uint16 length.
 *
 * @limitKind published
 * @owner TLS 1.2 (RFC 5246), and TLS 1.3 alike (RFC 8446)
 * @unit bytes
 * @scope the header of one TLS record, in front of its fragment
 * @constraint protocol constant
 * @source https://www.rfc-editor.org/rfc/rfc5246#section-6.2.3
 * @quote ContentType type; ProtocolVersion version; uint16 length;
 * @verified 2026-11-07
 */
const tlsRecordHeaderBytes = 1 + 2 + 2

/**
 * The most bytes one flight writes, every message pg writes for it corked into one write. Node's TLS socket hands that
 * write to one SSL_write and its ciphertext to one send on its socket, so a longer flight fails whole: OpenSSL's "bad
 * length" past INT_MAX, or the socket's EINVAL once TLS's records have grown it past INT_MAX. The connection ends with
 * the flight's end unsent, which a flight carrying COMMIT would report as CommitLost though nothing committed, so a
 * flight past this is refused on the host as InputTooLarge before any byte of it is written (the shell's wire/batch.ts).
 *
 * @limitKind derived
 * @owner the TLS every session runs over: OpenSSL's SSL_write, TLS 1.2's records and macOS's socket send
 * @unit bytes
 * @scope one flight: the Closes in front of it, BEGIN, the prologue, each statement's Parse, Bind, Describe, Execute
 *   and Sync, and the transaction's end, as pg writes them
 * @derivation a flight's plaintext must fit one SSL_write, and its ciphertext one send. TLS cuts the plaintext into
 *   records of tlsRecordPlaintextBytes each but the last, and sends each as its header and a protected fragment of at
 *   most tlsRecordProtectedBytes, TLS 1.2's bound, the larger of the two versions a session negotiates (Node's and
 *   PostgreSQL's least is TLS 1.2). So the flight is at most the whole records whose worst ciphertext fits one send,
 *   and at most what one SSL_write takes
 * @from {@link sslWriteMaxBytes}, {@link socketSendMaxBytes}, {@link tlsRecordPlaintextBytes}, {@link
 *   tlsRecordProtectedBytes}, {@link tlsRecordHeaderBytes}
 */
export const flightMaxBytes = Math.min(
	sslWriteMaxBytes,
	Math.floor(socketSendMaxBytes / (tlsRecordHeaderBytes + tlsRecordProtectedBytes)) *
		tlsRecordPlaintextBytes
)
/**
 * The two texts a value takes between grizzle and PostgreSQL, two types so that neither is ever read as the other:
 *
 * - `ParamText` is what grizzle sends: a parameter's text, which PostgreSQL's input function of the parameter's type
 *   reads. Only an encoder writes one (codec/scalar.ts, and codec/recordset.ts for an array of them), and only the wire
 *   sends one; nothing in grizzle reads one back. Every relation input's column array is sent in binary instead, a
 *   `ParamBinary` (codec/binary.ts), which PostgreSQL's receive functions read, whatever the column's type.
 * - `OutputText` is what PostgreSQL sends back: a result cell's text, its type's output function's. Only the wire
 *   receives one (packages/grizzle/src/adapter/wire/session.ts), and only a reader reads one (codec/read.ts). No
 *   column's text is a bytes value's: a bytes column travels in chunks, which its statement's delivery assembles into
 *   the value itself, a `Cell` (codec/delivery.ts).
 *
 * The two spell one value differently wherever PostgreSQL's input and output forms differ, a set's X and hex digits in
 * and its 0s and 1s out among them, so a reader fed the other form would read another value; no function takes a
 * plain string where either belongs, and neither is assignable to the other.
 */
declare const paramTextBrand: unique symbol
declare const outputTextBrand: unique symbol

/** A parameter's text, as an encoder writes it for PostgreSQL's input function. */
export type ParamText = string & { readonly [paramTextBrand]: true }

declare const paramBinaryBrand: unique symbol

/**
 * A parameter's binary value, as an encoder writes it for PostgreSQL's receive function, in the array binary format
 * (codec/binary.ts): a column's array, each element in its base type's binary format. The driver sends it with format
 * code 1, since it is a Uint8Array.
 */
export type ParamBinary = Uint8Array<ArrayBuffer> & { readonly [paramBinaryBrand]: true }

/** What one placeholder carries: a scalar's or a count's text, or a column's binary array. */
export type Param = ParamText | ParamBinary

/**
 * What a column's array in the array binary format takes, element by element (codec/binary.ts measuredArray): its
 * elements' `count`, their bytes in a Bind message past the array's header, each with its length (`elementBytes`), and
 * their bytes as array_recv holds them past the array's own (`elementHeld`). Each sums over the elements, so the measure
 * of an array of several arrays' elements is their measures added (codec/binary.ts addedMeasures), which a bulk
 * loader's packer sizes a call of several units by.
 */
export interface ArrayMeasure {
	readonly count: number
	readonly elementBytes: number
	readonly elementHeld: number
}

/**
 * A column's array measured (`measure`, codec/binary.ts measuredArray), which a call's transport reads against
 * PostgreSQL's three bounds (runtime/write/transport.ts), and not yet written: `write` writes it as one array once,
 * every later call answering the same bytes, so the placeholders that share one array share one copy of it; `staged`
 * writes its elements one at a time into a stage's COPY, where the call stages its inputs, a column each, or a
 * variant's attributes, a column each (codec/binary.ts StagedSends). A call is measured as it is bound and written once, before its flight, so a bulk loader's packer
 * sizes a unit by its measures and writes no unit it does not send.
 */
export interface MeasuredArray {
	readonly measure: ArrayMeasure
	readonly write: () => Result.Result<ParamBinary, EncodingFailure>
	readonly staged: NonEmptyReadonlyArray<StagedColumn>
}

/**
 * A binary writer, as every element's binary format writes into it (codec/binary.ts ElementSend): its bytes, its cursor,
 * and its writes of PostgreSQL's network-order integers, floats and raw bytes, each at the cursor, moving it.
 */
export interface WireOut {
	readonly bytes: Uint8Array<ArrayBuffer>
	at: number
	byte(n: number): void
	int16(n: number): void
	int32(n: number): void
	int64(n: bigint): void
	float32(n: number): void
	float64(n: number): void
	raw(bytes: Uint8Array): void
}

/**
 * A column's values as a stage's COPY carries them (codec/binary.ts copyRows), one per row, the same elements its
 * array holds (MeasuredArray), or one attribute of each of its variants: the length of the value at a row, from 0, -1
 * for NULL, and its write at `out`'s cursor, which writes nothing of a NULL and refuses only a bytes value its caller
 * changed since admission.
 */
export interface StagedColumn {
	readonly length: (at: number) => number
	readonly write: (at: number, out: WireOut) => Result.Result<void, EncodingFailure>
}

/** What one placeholder carries as its call is bound, before its flight is written: a text, or a measured array. */
export type BoundParam = ParamText | MeasuredArray

/** A result cell's text, as PostgreSQL's output function writes it. */
export type OutputText = string & { readonly [outputTextBrand]: true }

/** A statement's answer rows as PostgreSQL sent them: each row's cells, each its output text. */
export type OutputRows = ReadonlyArray<ReadonlyArray<OutputText>>

/**
 * One cell of a delivered row: a column's output text, or a bytes column's value, assembled from the chunks its
 * statement delivered into a fresh array over a buffer of its own (codec/delivery.ts). A text column's cell is never a
 * value and a bytes column's never a text.
 */
export type Cell = OutputText | Uint8Array<ArrayBuffer>

/** A statement's rows as its delivery assembles them: each row's cells, in its statement's output order. */
export type AssembledRows = ReadonlyArray<ReadonlyArray<Cell>>

/**
 * The one text bytes travel in from PostgreSQL to the host: RFC 4648's base64url alphabet, which PostgreSQL's
 * `encode(x, 'base64url')` writes (lower/delivery.ts bytesWireText) and the host's base64 decoder reads (`intoWire`,
 * `ofWire`), unpadded and with no line breaks. A bytes column's chunks and a digest's result text are both of it.
 *
 * @formatConstant PostgreSQL 19's encode format name and the TC39 base64 decoder's alphabet option, RFC 4648 §5
 */
export const bytesWireAlphabet = "base64url"

/** Writes the bytes a wire text spells (`bytesWireAlphabet`) into `into` from its start: a bytes value's chunk. */
export const intoWire = (into: Uint8Array, text: string): void => {
	into.setFromBase64(text, { alphabet: bytesWireAlphabet })
}

/** The bytes a wire text spells (`bytesWireAlphabet`), in a fresh array over its own buffer: a digest's result text. */
export const ofWire = (text: string): Uint8Array<ArrayBuffer> =>
	Uint8Array.fromBase64(text, { alphabet: bytesWireAlphabet })
