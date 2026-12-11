/**
 * What unit-key.test.ts reads: a stored relation whose unit no proven key of it holds, so its table's primary key is the
 * unit's fields and then its narrowest key, a superkey of it (analysis/derived/analyze.ts StoredPrimaryKey `superkey`).
 * R sits in the unit of its shelf, a text of `unitBytes` bytes leading its primary key (shelf, z), and is keyed by y
 * alone too, a text of `keyBytes` bytes; Shelved is each of R's rows of n at least 0 by its shelf and its y (no copy of
 * R, a selection of its rows), whose one proven key is y, which no key holds the shelf beside.
 */

import { int } from "@bjornpagen/testing/gen"
import type { Gen } from "@bjornpagen/testing/gen"
import { Logic, Text } from "#compiler/public/compute.ts"
import { domain, int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { derived, key, on, relation, schema, unit } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { btreeMaxItemSize } from "#compiler/schema/representability.ts"

/** A case: the most UTF-8 bytes of the shelf's text and of y's. */
interface UnitKeyCase {
	readonly unitBytes: number
	readonly keyBytes: number
}

/** A text's widths, in steps of 300 bytes from 300 to 2,100: each alone, and the shelf beside a 4-byte z, fits an
 * entry; two of them past 1,300 do not. */
const widthGen: Gen<number> = (s) => s.draw(int(1, 7)) * 300

/** A case of the property. */
export const unitKeyCaseGen: Gen<UnitKeyCase> = (s) => ({
	unitBytes: s.draw(widthGen),
	keyBytes: s.draw(widthGen)
})

/** The stored relation's name. */
export const shelvedName = "Shelved"

const shelfTextKey = Symbol("ShelfText")
const yTextKey = Symbol("YText")

/** The case's schema: R and its unit at the base, Shelved above it. */
export const unitKeySchemaOf = (c: UnitKeyCase) => {
	const ShelfText = domain(shelfTextKey, "ShelfText", str.regex("^.*$", "su"), (x) =>
		Logic.le(Text.octetLength(x), c.unitBytes)
	)
	const YText = domain(yTextKey, "YText", str.regex("^.*$", "su"), (x) =>
		Logic.le(Text.octetLength(x), c.keyBytes)
	)
	const R = relation("R", { shelf: ShelfText, z: int4, y: YText, n: int4 }, ["shelf", "z"])
	const base = schema(
		"unit_key",
		[R],
		[unit("Shelf", { shelf: ShelfText }, "keyed"), key(on(R, "y"))]
	)
	const Shelved = derived(
		shelvedName,
		query(base).rule((r) => {
			const { shelf, y, n } = v(R, "r")
			return r.match(R, { shelf, y, n }).where(Logic.ge(n, 0)).find({ shelf, y })
		})
	)
	return schema.extend([base], "unit_key_top", [Shelved], [])
}

/**
 * The most bytes a B-tree entry over two texts of these widths reaches in any order (PostgreSQL's index_form_tuple): the
 * 8-byte tuple header, then each text at its longest, a 4-byte varlena header after at most 3 bytes of padding to its
 * alignment, the whole MAXALIGNed to 8.
 */
const superkeyEntryBytes = (c: UnitKeyCase): number =>
	Math.ceil((8 + 3 + 4 + c.unitBytes + 3 + 4 + c.keyBytes) / 8) * 8

/** Whether the superkey's unique index entry fits PostgreSQL's BTMaxItemSize. */
export const superkeyFits = (c: UnitKeyCase): boolean => superkeyEntryBytes(c) <= btreeMaxItemSize
