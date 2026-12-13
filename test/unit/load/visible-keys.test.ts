/**
 * A load's map keys a relation's change by the jsonb text of its key (load/visible.ts canonicalKey), which agrees with
 * SQL equality only for some carriers: canonicalKey admits exactly the integers, a boolean, a uuid, a text, a byte
 * string, a digest and a closed id, and refuses every other carrier as an internal compiler error naming the relation
 * and the column (a numeric's text keeps its scale, a float's distinguishes -0, a range's or a time's is not its
 * value's one image).
 *
 * Oracle: the specification, L2's ruling on the map's key fidelity.
 */
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, String as Str } from "effect"
import { type Carrier, carriers } from "#compiler/ir/scalar.ts"
import { canonicalKey, standsAt, type Visible } from "#compiler/load/visible.ts"
import { objectName, types } from "#compiler/sql/build.ts"
import { throwsDefect } from "#test/support/assert.ts"

const canonical: ReadonlySet<Carrier> = new Set<Carrier>([
	"int2",
	"int4",
	"int8",
	"bool",
	"uuid",
	"text",
	"bytes",
	"sha256",
	"code"
])

/** A key column is admitted to a load's map exactly where its carrier's jsonb text is canonical. */
export const aLoadsMapKeysOnlyByACarrierWhoseJsonbTextIsCanonical = property.exhaust(
	finite((source) => source.draw(element(carriers))),
	{
		needs: {},
		situations: carriers,
		check: (_, c: Case<Carrier>) => (carrier) =>
			Effect.sync(() => {
				c.note(carrier)
				if (canonical.has(carrier)) {
					const admitted = canonicalKey("R", "f", carrier)
					assert.ok(
						admitted.column === "f" && admitted.carrier === carrier,
						"an admitted key column keeps its column and carrier"
					)
					return
				}
				const [met] = throwsDefect(() => canonicalKey("R", "f", carrier), `a key of ${carrier}`)
				assert.ok(
					Str.includes("the key column f of R")(met.what) && Str.includes(carrier)(met.what),
					`the refusal names the relation, the column and the carrier: ${met.what}`
				)
			}),
		oracle: {
			kind: "specification",
			name: "L2's ruling: a map keys only by a carrier whose jsonb text is canonical and injective"
		},
		box: "every carrier",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/load/visible.ts",
				original:
					"const isCanonical = (carrier: Carrier): carrier is CanonicalCarrier => carrier in canonicalBases\n",
				replacement:
					"const isCanonical = (carrier: Carrier): carrier is CanonicalCarrier => carrier.length > 0\n",
				why: "Every carrier admitted: a numeric or a float key's texts disagree with its equality, silently."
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
						canonicalKey("R", "c0", "int4"),
						...Array.from({ length: width - 1 }, (_, i) => canonicalKey("R", `c${i + 1}`, "int4"))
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
				file: "packages/engine/src/load/visible.ts",
				original: "\tw.key.length > keyTextColumns\n",
				replacement: "\tw.key.length > keyTextColumns + 1\n",
				why: "A key of 101 columns rendered: PostgreSQL refuses the statement (54023) where it is installed."
			}
		]
	}
)
