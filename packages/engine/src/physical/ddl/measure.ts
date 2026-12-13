/**
 * The measure of a stored relation's change: the bytes each changed row of it takes in a map of its side, which a
 * served write's upkeep sums over the rows each of its statements deletes or inserts (physical/ddl/rules.ts
 * DerivedMeasure) and refuses a write past core/wire.ts derivedMapMaxBytes by, as InputTooLarge `derived`.
 *
 * @module
 */
import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import { utf8Length } from "@bjornpagen/grizzle-text/utf8"
import type { Expr } from "#compiler/sql/ast.ts"
import { binary, call, cast, lit, types } from "#compiler/sql/build.ts"

/** A map's bytes past its members' own, of each row it holds (`entryBytes`): its pair's two JEntries and its key's
 * alignment, its array's header and its element's JEntry, and its entry object's header, two pairs, their keys `d` and
 * `row`, the document's numeric at its widest, each value's alignment and its row object's header. */
const entryOverheadBytes = 64

/** A row object's bytes of each member past its key's and its value's text: its pair's two JEntries (`entryBytes`). */
const memberOverheadBytes = 8

/** A relation's change as its maps' measure reads it (`entryBytes`): its key's columns and its heading's. */
export interface Measured {
	readonly key: NonEmptyReadonlyArray<{ readonly column: string }>
	readonly heading: NonEmptyReadonlyArray<{ readonly column: string }>
}

/**
 * The most bytes the changed row of `m`, each column `c` read as `read(c)`, takes in any map of its side, whatever key
 * columns the map is keyed by: its whole key's columns' jsonb text as each is (a byte string's `"\\x…"` against its
 * hex, every other carrier's alike), each column's name and its value's text, and a fixed overhead an entry and each
 * member pay (`entryOverheadBytes`, `memberOverheadBytes`), jsonb storing a string's bytes as they are and a member's
 * key and value by two 4-byte JEntries (src/include/utils/jsonb.h):
 *
 *   octet_length(jsonb_build_array(<read k>, …)::text) + Σ (8 + octet_length('<c>') + octet_length(<read c>::text)) + 64
 *
 * It reads no carrier, so a served write's upkeep measures a stored relation of any key by it. Summed over a side's
 * rows it bounds each map of that side.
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
			cast(
				call("octet_length", [
					cast(
						call(
							"jsonb_build_array",
							m.key.map((k) => read(k.column))
						),
						types.text
					)
				]),
				types.bigint
			),
			lit.int(entryOverheadBytes, types.bigint)
		)
	)
