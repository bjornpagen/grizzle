import { identity } from "#compiler/core/identity.ts"
import { byteaRefinementOf, type ScalarType } from "#compiler/ir/scalar.ts"
import type { ValueCheck } from "#compiler/physical/ddl/value-check.ts"
import { utf8HexPattern } from "#compiler/scalar/values/utf8.ts"
import type { Expr } from "#compiler/sql/ast.ts"
import { binary, call, le, lit, types } from "#compiler/sql/build.ts"

/** A value's octet_length within `octets`: `octet_length(v) <= octets`. */
const withinOctets = (value: Expr, octets: number): Expr =>
	le(call("octet_length", [value]), lit.int(octets, types.integer))

/**
 * A refined bytea's check, a storage form (physical/ddl/value-check.ts StorageForm).
 *
 * bytea.within(n) holds its bytes to n, `octet_length(v) <= n`. bytea.utf8(n) holds them to n and to text of PostgreSQL's
 * UTF8 encoding, read as encode's hex, two lowercase digits a byte, by the pattern of its characters
 * (scalar/values/utf8.ts utf8HexPattern), which the bound guards by CASE, so encode and `~` read a value only within n
 * bytes, where neither allocates past MaxAllocSize (core/errors.ts utf8ByteaMaxBytes): the check is a boolean of every
 * bytea, never an error, and IMMUTABLE as encode and textregexeq are.
 *
 *     CONSTRAINT "__document_bytea_<digest>" CHECK ((CASE WHEN (octet_length("bytes") <= 10485760)
 *       THEN (encode("bytes", 'hex') ~ '^(?:...)*$') ELSE false END) IS TRUE)
 *
 * PostgreSQL 19 states no boolean test of a bytea's encoding (convert_from, length(bytea, name) and convert raise
 * 22021 on bytes of none, pg_verify_mbstr's noError false), so the pattern is the total one. The codec's host boundary
 * admits a value of the refinement alone (scalar/values/identity.ts), by the same characters, so it refuses only a direct
 * writer. Its name is the naming door's hashed byteaCheck. A plain bytea carries none: every bytea is within the most
 * one holds.
 */
export const byteaRefinement = (type: ScalarType): ReadonlyArray<ValueCheck> => {
	if (type.carrier !== "bytes") {
		return []
	}
	const refinement = byteaRefinementOf(type)
	switch (refinement.kind) {
		case "every":
			return []
		case "within":
			return [
				{
					generationProves: false,
					named: identity.byteaCheck,
					predicate: (value: Expr): Expr => withinOctets(value, refinement.octets),
					reason: {
						kind: "type",
						of: (relation: string, field: string): string =>
							`the byte bound of ${relation}.${field}: at most ${refinement.octets} bytes`
					}
				}
			]
		case "utf8":
			return [
				{
					generationProves: false,
					named: identity.byteaCheck,
					predicate: (value: Expr): Expr => ({
						kind: "case",
						whens: [
							{
								when: withinOctets(value, refinement.octets),
								result: binary(
									"~",
									call("encode", [value, lit.text("hex", types.text)]),
									lit.text(utf8HexPattern, types.text)
								)
							}
						],
						else: lit.bool(false)
					}),
					reason: {
						kind: "type",
						of: (relation: string, field: string): string =>
							`the UTF-8 of ${relation}.${field}: text of PostgreSQL's UTF8 encoding, at most ${refinement.octets} bytes`
					}
				}
			]
	}
}
