/**
 * The measure of a stored relation's change (core/wire.ts derivedMapMaxBytes): the bytes each changed row of it takes in
 * a map of its side, keyed by its key's text, the images of its key's values under equality (`imagedKeyText`, `canonicalKey`).
 * A served write's upkeep sums it over the rows each of its statements deletes or inserts (physical/ddl/rules.ts
 * DerivedMeasure) and refuses a write past the bound by it, as InputTooLarge `derived`; a load's apply sums it over its
 * refill's delta (load/derive.ts). The key a map holds and the key the measure counts are one expression (`imagedKeyText`), so
 * no type's image can be longer in the map than in its measure.
 *
 * @module
 */
import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import { utf8Length } from "@bjornpagen/grizzle-text/utf8"
import type { Codebook } from "#compiler/ir/codes.ts"
import type { ScalarType } from "#compiler/ir/scalar.ts"
import type { Expr } from "#compiler/sql/ast.ts"
import { binary, call, cast, lit, types } from "#compiler/sql/build.ts"
import { lockKey } from "#compiler/write/borrow/lock.ts"

/**
 * A key column of a relation a write changes (`canonicalKey`): its column's name, and the image of a value of it under
 * equality, as a map's key text holds it (`imagedKeyText`).
 */
export interface KeyImage {
	readonly column: string
	readonly image: (value: Expr) => Expr
}

/**
 * The key column `column`, of the scalar type `type`, as a change's maps and its measure read it: each value's image
 * under its type's equality (write/borrow/lock.ts lockKey, the one image a borrow keys a unit by too), a text that reads
 * no session setting, equal exactly where SQL equality holds of two values: an integer's, a boolean's, a uuid's, a
 * text's or a range's text, a numeric's at its least scale (trim_scale, so 1.0 and 1.00 are one key), a float's
 * canonical form's bits (-0 and 0, every NaN, one), a date's, a money's and a byte string's sent bytes in hex, a closed
 * id's code, a variant's arms' images.
 */
export const canonicalKey = (column: string, type: ScalarType, codes: Codebook): KeyImage => ({
	column,
	image: (value) => lockKey(value, type, codes).image
})

/**
 * The most arguments a PostgreSQL function takes (FUNC_MAX_ARGS), so the most columns a key text's jsonb_build_array
 * renders.
 */
const keyTextColumns = 100

/**
 * The text of the key columns `at` of `relation` that `column` reads: `jsonb_build_array(<image>, …)::text` of each
 * column's value's image (KeyImage `image`), the key a map of its change holds and the key its measure counts
 * (`entryBytes`). More columns than a function takes is an internal compiler error naming the relation (a key that wide
 * passes the B-tree's entry width long before).
 */
export const imagedKeyText = (
	relation: string,
	at: NonEmptyReadonlyArray<KeyImage>,
	column: (name: string) => Expr
): Expr =>
	at.length > keyTextColumns
		? defect(
				`the key of ${relation} has ${at.length} columns, more than the ${keyTextColumns} arguments jsonb_build_array takes, so no map of its change is read`
			)
		: cast(
				call(
					"jsonb_build_array",
					at.map((k) => k.image(column(k.column)))
				),
				types.text
			)

/** A map's bytes past its members' own, of each row it holds (`entryBytes`): its pair's two JEntries and its key's
 * alignment, its array's header and its element's JEntry, and its entry object's header, two pairs, their keys `d` and
 * `row`, the document's numeric at its widest, each value's alignment and its row object's header. */
const entryOverheadBytes = 64

/** A row object's bytes of each member past its key's and its value's text: its pair's two JEntries (`entryBytes`). */
const memberOverheadBytes = 8

/** A relation's change as its maps' measure reads it (`entryBytes`): the relation, its key's columns and its heading's. */
export interface Measured {
	readonly relation: string
	readonly key: NonEmptyReadonlyArray<KeyImage>
	readonly heading: NonEmptyReadonlyArray<{ readonly column: string }>
}

/**
 * The most bytes the changed row of `m`, each column `c` read as `read(c)`, takes in any map of its side, whatever key
 * columns the map is keyed by: its whole key's text (`imagedKeyText`, the images a map's key holds, never fewer bytes than
 * the key of any map of its change, each a prefix of its columns), each column's name and its value's text, and a fixed
 * overhead an entry and each member pay (`entryOverheadBytes`, `memberOverheadBytes`), jsonb storing a string's bytes
 * as they are and a member's key and value by two 4-byte JEntries (src/include/utils/jsonb.h):
 *
 *   octet_length(<key text>) + Σ (8 + octet_length('<c>') + octet_length(<read c>::text)) + 64
 *
 * Summed over a side's rows it bounds each map of that side.
 */
export const entryBytes = (m: Measured, read: (column: string) => Expr): Expr =>
	m.heading.reduce<Expr>(
		(sum, c) =>
			binary(
				"+",
				sum,
				binary(
					"+",
					lit.int(memberOverheadBytes + utf8Length(c.column), types.bigint),
					cast(call("octet_length", [cast(read(c.column), types.text)]), types.bigint)
				)
			),
		binary(
			"+",
			cast(call("octet_length", [imagedKeyText(m.relation, m.key, read)]), types.bigint),
			lit.int(entryOverheadBytes, types.bigint)
		)
	)
