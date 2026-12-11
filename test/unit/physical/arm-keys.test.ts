/**
 * An index key reading a variant column's arm's field, `(said).<attribute>`, is sized by that column's own variant's
 * declaration of the field (ir/physical.ts variantAttributesOf), never by another column's: two variants of one roster
 * name their attributes alike, by arm code and field name, so the digest's attribute of Part's `a` and the text's of
 * its `b` share a name (arm-keys.fixtures.ts). A probe of `a`'s digest reads a B-tree whose key holds it, sized at the
 * digest's 36 bytes; a probe of `b`'s text, a text no pattern bounds, holds it in no B-tree key, which no entry fits
 * (docs/limits.md "Keys and indexes"). Sized by name alone, the text's attribute took the digest's size, a B-tree key of
 * a text of no byte bound.
 *
 * Oracle: the rule, over the CREATE INDEX statements the installation makes on Part.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
import { assert } from "@bjornpagen/testing/assert"
import { constant, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import { partIndexes } from "#test/unit/physical/arm-keys.fixtures.ts"

/** Whether a CREATE INDEX is a B-tree holding a key of the column `column`'s arm's field `x`. */
const btreeOfField = (column: string) => (index: string) =>
	Str.includes(" USING btree ")(index) && Str.includes(`(("${column}")."__a1_x_`)(index)

/** Each variant column's arm's field is sized by its own declaration: the digest's in a B-tree key, the text's in none. */
export const aVariantColumnsArmFieldIsSizedByItsOwnVariantNeverByAnotherColumnsAttributeOfTheSameName =
	property.exhaust(finite(constant(null)), {
		needs: {},
		situations: [],
		check: () => () =>
			Effect.sync(() => {
				const indexes = partIndexes()
				assert.ok(
					Arr.some(indexes, btreeOfField("a")),
					`a's digest is a B-tree key: ${Arr.join(indexes, "; ")}`
				)
				assert.ok(
					!Arr.some(indexes, btreeOfField("b")),
					`b's text of no byte bound is no B-tree key: ${Arr.join(indexes, "; ")}`
				)
			}),
		oracle: {
			kind: "specification",
			name: "docs/limits.md Keys and indexes: a key is sized by its own declaration, a text of no byte bound in no B-tree entry"
		},
		box: "one schema: two variant columns of one roster whose arm's field is a digest in one and an unbounded text in the other",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/requests.ts",
				original:
					'\t\t\treturn e.record.kind === "column" ? typing.attribute(e.record.column, e.attribute) : undefined\n',
				replacement: '\t\t\treturn typing.attribute("a", e.attribute)\n',
				why: "Every attribute is sized as column a's of its name, as a table-wide map by name sized it: b's text takes a's digest's 36 bytes, a B-tree key of a text of no byte bound."
			}
		]
	})
