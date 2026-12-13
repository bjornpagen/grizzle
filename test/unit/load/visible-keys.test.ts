/**
 * A load's map keys a relation's change by the image of each key column's value under its type's equality
 * (load/visible.ts canonicalKey), the image a borrow keys a unit by (write/borrow/lock.ts lockKey), for every key a
 * served write takes: a numeric's at its least scale (trim_scale), so 1.0 and 1.00 key one row, a float's canonical
 * form's bits, a date's or a money's sent bytes, an integer's, a uuid's or a text's text. No key type is refused.
 *
 * Oracle: the specification, L2's ruling on the map's key fidelity: a map's key text is the value's lock key image.
 */
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, String as Str } from "effect"
import { emptyCodebook } from "#compiler/ir/codes.ts"
import { capabilitiesOf, type ScalarType, wildcardText } from "#compiler/ir/scalar.ts"
import { canonicalKey } from "#compiler/physical/ddl/measure.ts"
import { standsAt, type Visible } from "#compiler/load/visible.ts"
import { plainType } from "#compiler/scalar/native.ts"
import { numericOwnLimits } from "#compiler/scalar/registry.ts"
import { col, objectName, types } from "#compiler/sql/build.ts"
import { printExpr } from "#compiler/sql/print.ts"
import { lockKey } from "#compiler/write/borrow/lock.ts"
import { throwsDefect } from "#test/support/assert.ts"

/** The key types a case keys by: each carrier a served write's key may hold, by its scalar type. */
const keyTypes = {
	int4: plainType("int4"),
	int8: plainType("int8"),
	numeric: numericOwnLimits,
	float8: plainType("float8"),
	money: plainType("money"),
	date: plainType("date"),
	uuid: Object.freeze({ carrier: "uuid", caps: capabilitiesOf("uuid"), domain: undefined }),
	text: wildcardText
} as const satisfies Readonly<Record<string, ScalarType>>

type KeyType = keyof typeof keyTypes

const keyTypeNames = ["int4", "int8", "numeric", "float8", "money", "date", "uuid", "text"] as const satisfies ReadonlyArray<KeyType>

/** A key column of every type is a load's, its image its lock key's. */
export const aLoadsMapKeysEveryKeyColumnByItsImageUnderEquality = property.exhaust(
	finite((source) => source.draw(element(keyTypeNames))),
	{
		needs: {},
		situations: keyTypeNames,
		check: (_, c: Case<KeyType>) => (keyType) =>
			Effect.sync(() => {
				c.note(keyType)
				const type = keyTypes[keyType]
				const key = canonicalKey("f", type, emptyCodebook)
				const value = col("r", "f")
				assert.equal(key.column, "f", "a key column keeps its column")
				assert.equal(
					printExpr(key.image(value)),
					printExpr(lockKey(value, type, emptyCodebook).image),
					`a ${keyType} key's map text is its image under equality, its lock key's`
				)
				if (keyType === "numeric") {
					assert.ok(
						Str.includes("trim_scale")(printExpr(key.image(value))),
						"a numeric key's image is at its least scale, so 1.0 and 1.00 key one row"
					)
				}
			}),
		oracle: {
			kind: "specification",
			name: "L2's ruling: a load's map keys by each value's image under its type's equality, the lock key's"
		},
		box: "a key column of each type a served write keys by",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/measure.ts",
				original: "\timage: (value) => lockKey(value, type, codes).image\n",
				replacement: "\timage: (value) => cast(value, types.text)\n",
				why: "A key's map text its value's text: a numeric 1.0 and 1.00 key two rows, a float's -0 and 0 two, where SQL equality holds one."
			}
		]
	}
)

/** A key wider than jsonb_build_array's arguments is an internal compiler error naming its relation, at any read of it. */
export const aKeyWiderThanAFunctionsArgumentsHasNoMap = property.exhaust(
	finite((source) => source.draw(element(["100 columns", "101 columns"] as const))),
	{
		needs: {},
		situations: ["100 columns", "101 columns"] as const,
		check: (_, c: Case<"100 columns" | "101 columns">) => (situation) =>
			Effect.sync(() => {
				c.note(situation)
				const width = situation === "100 columns" ? 100 : 101
				const w: Visible = {
					kind: "inserted",
					relation: "R",
					table: objectName("app", "r"),
					key: [
						canonicalKey("c0", plainType("int4"), emptyCodebook),
						...Array.from({ length: width - 1 }, (_, i) =>
							canonicalKey(`c${i + 1}`, plainType("int4"), emptyCodebook)
						)
					],
					heading: [{ column: "c0", type: types.integer }],
					twin: objectName("pg_temp", "twin")
				}
				const read = () => standsAt(w, "t", { alias: "p", column: "load_document" })
				if (width === 100) {
					assert.ok(read().kind === "not", "a key of 100 columns has a map")
					return
				}
				const [met] = throwsDefect(read, "a key of 101 columns")
				assert.ok(
					Str.includes("the key of R has 101 columns")(met.what),
					`the refusal names the relation and the width: ${met.what}`
				)
			}),
		oracle: {
			kind: "specification",
			name: "L2's ruling: a key wider than FUNC_MAX_ARGS is an internal compiler error"
		},
		box: "keys of 100 and 101 columns",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/measure.ts",
				original: "\tat.length > keyTextColumns\n",
				replacement: "\tat.length > keyTextColumns + 1\n",
				why: "A key of 101 columns rendered: PostgreSQL refuses the statement (54023) where it is installed."
			}
		]
	}
)
