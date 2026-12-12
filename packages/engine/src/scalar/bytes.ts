import { builder } from "#compiler/core/builder.ts"
import { bytesColumn } from "#compiler/core/decoder.ts"
import { malformedDescription, utf8ByteaMaxBytes } from "#compiler/core/errors.ts"
import { captureLoc, SourceLoc } from "#compiler/core/loc.ts"
import type { ByteaRefinement } from "#compiler/ir/scalar.ts"
import { bareEnv, carrierSql, defineField } from "#compiler/scalar/registry.ts"
import { byteaMaxLength } from "#compiler/scalar/values/fault.ts"

/**
 * A refined bytea's descriptor (ir/scalar.ts ByteaRefinement), made by `path` of a byte bound from 0 to `most`: bytea of
 * the refinement, its column bytes' own, so its host value is a Uint8Array as a plain bytea's is; a value outside it is
 * refused by the host's admission (scalar/values/identity.ts) and by its column's CHECK (physical/bytes/storage.ts
 * byteaRefinement). Any other bound, or a second argument, is MalformedDescription, thrown.
 */
const refinedBytea = (
	path: string,
	most: number,
	octets: number,
	extra: ReadonlyArray<unknown>,
	refinement: (octets: number) => ByteaRefinement
) => {
	if (extra.length > 0 || !Number.isSafeInteger(octets) || octets < 0 || octets > most) {
		throw malformedDescription(
			captureLoc(path, []),
			`${path}(n): its byte bound alone, an integer from 0 to ${most}`
		)
	}
	return defineField(
		{},
		carrierSql.bytes,
		{ kind: "refinedBytea", refinement: Object.freeze(refinement(octets)) },
		{ column: bytesColumn },
		SourceLoc(`${path}(${octets})`, []),
		bareEnv
	)
}

/**
 * bytea.within(n): bytea of at most n bytes, n below byteaMaxLength, the most one bytea holds, at which it would be
 * bytea itself in a second spelling; its column's CHECK `octet_length(v) <= n`. It is stored only, as bytea is.
 */
const byteaWithin = builder("bytea.within", [1, 1], (octets: number, ...extra: readonly []) =>
	refinedBytea("bytea.within", byteaMaxLength - 1, octets, extra, (n) => ({
		kind: "within",
		octets: n
	}))
)

/**
 * bytea.utf8(n): bytes that are text of PostgreSQL's UTF8 encoding (scalar/values/utf8.ts utf8Characters), at most n of
 * them, n at most utf8ByteaMaxBytes, the bound within which its column's CHECK, `encode(v, 'hex')` matched by the
 * characters' pattern, never raises. Its bound is always stated: the text Bytes.utf8Text reads of it is within n bytes,
 * which a match reads by `~` with no guard. It is stored only, as bytea is, but for Bytes.utf8Text.
 */
const byteaUtf8 = builder("bytea.utf8", [1, 1], (octets: number, ...extra: readonly []) =>
	refinedBytea("bytea.utf8", utf8ByteaMaxBytes, octets, extra, (n) => ({
		kind: "utf8",
		octets: n
	}))
)

/**
 * bytes: PostgreSQL's bytea, its host value a Uint8Array over an ArrayBuffer of its own (scalar/values/bytes.ts). A value
 * is written and read back whole, and that is all: its one capability is storage, so no key, unique or containment
 * holds a bytes field, and no rule, selection, filter, computation, parameter, generated field, fold or check reads one
 * but Crypto.sha256, and Bytes.utf8Text a UTF-8 one's.
 * It is written in binary and delivered in chunks, which the statement's delivery assembles into the value
 * (codec/delivery.ts); a write returns only its SHA-256 digest, its identity (scalar/values/bytes.ts BytesDigest). A
 * value is at most byteaMaxLength bytes, the longest bytea, so its column needs no CHECK. Its members are its
 * refinements: `within(n)`, at most n bytes, and `utf8(n)`, UTF-8 of at most n bytes.
 */
export const bytesDescriptor = defineField(
	{},
	carrierSql.bytes,
	{ kind: "bytea" },
	{ column: bytesColumn, within: byteaWithin, utf8: byteaUtf8 },
	SourceLoc("bytes", []),
	bareEnv
)
