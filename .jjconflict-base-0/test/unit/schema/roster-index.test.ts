/**
 * A closed relation's admission finds each handle its rows hold by its roster's positions, which a roster indexes once,
 * where they are first read (ir/scalar.ts Roster `rank` and `has`): a closed id's literal is held to its roster
 * twice, as its caller wrote it (scalar/literal.ts hostLiteral) and as a value of its type (ir/expr.ts literalProblem),
 * each one lookup, so rows of m cells over a roster of n handles are read in m lookups, never m × n comparisons
 * (pantry's Qti schema: 120,331 cells of 88 closed relations, 35 ms of their 60 ms in two linear scans of their rosters'
 * handles).
 *
 * The box is exhausted: 1, 8 or 64 rows, each keyed by its own handle of a roster of as many, their payload a handle of
 * the key's roster or of another roster's, written into one or three closed relations over the same rosters, the last
 * row of the last of them with a payload its roster holds or one it lacks.
 *
 * Oracle: the counted calls of a roster's index (handlePositions), one for each roster the rows read, whatever their
 * count; and closed.relation's JSDoc: the rows admitted as written, and a row naming no handle of its roster refused.
 */
import { assert } from "@bjornpagen/testing/assert"
import { callCounting } from "@bjornpagen/testing/calls"
import { element, finite } from "@bjornpagen/testing/gen"
import { assertThat, multisetOf } from "@bjornpagen/testing/matcher"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { closed as dynamicClosed } from "#compiler/public/dynamic.ts"
import { closedId } from "#compiler/public/fields.ts"
import { closed } from "#compiler/public/schema.ts"
import { throwsRefused } from "#test/support/assert.ts"
import { callCounts } from "#test/support/kernel/calls.ts"
import type { CountedFunction } from "#test/support/kernel/coverage.ts"

/** A case: how many rows each relation holds, how many relations, whose handles their payload holds, and the last row's. */
interface IndexCase {
	readonly rows: number
	readonly relations: number
	readonly payload: "the key's roster" | "another roster"
	readonly last: "a handle" | "no handle"
}

const indexCases = finite<IndexCase>((source) => ({
	rows: source.draw(element([1, 8, 64])),
	relations: source.draw(element([1, 3])),
	payload: source.draw(element(["the key's roster", "another roster"] as const)),
	last: source.draw(element(["a handle", "no handle"] as const))
}))

/** The index of a roster's handles by their positions, built once for each roster whose positions are read. */
const indexing = Object.freeze({
	positions: {
		file: "packages/engine/src/ir/scalar.ts",
		name: "handlePositions"
	} satisfies CountedFunction
})

/** A row of a case's relations: its key's handle and its payload's. */
type Row = Readonly<Record<"key" | "value", string>>

/**
 * The rosters and closed relations of a case, built from nothing, with the rows each was written and what each
 * admitted: its rows, or the refusal of the row that names no handle. The relations are built through the dynamic door
 * (public/dynamic.ts), as many as the case writes under names known only at run time, by the root's one builder.
 */
const built = (c: IndexCase) => {
	const keys = Array.from({ length: c.rows }, (_, at) => `k${String(at)}`)
	const others = ["o0", "o1", "o2"] as const
	const Key = closed.ordered("Key", keys)
	const Other = closed.ordered("Other", others)
	return Array.from({ length: c.relations }, (_, r) => {
		const written: ReadonlyArray<Row> = Arr.map(keys, (key, at) => ({
			key,
			value:
				c.last === "no handle" && r === c.relations - 1 && at === keys.length - 1
					? "none"
					: c.payload === "the key's roster"
						? (keys[(at + 1) % keys.length] ?? key)
						: (others[at % others.length] ?? "o0")
		}))
		const fields = {
			key: closedId(Key),
			value: c.payload === "the key's roster" ? closedId(Key) : closedId(Other)
		}
		const admit = () => dynamicClosed.relation(`R${String(r)}`, fields, ["key"], written)
		return Arr.some(written, (row) => row.value === "none")
			? {
					written,
					admitted: "refused" as const,
					refusal: throwsRefused(admit, "MalformedDescription")
				}
			: { written, admitted: admit().rows }
	})
}

/**
 * Admitting a closed relation's rows indexes each roster they read once, whatever their count or the relations over the
 * roster: its rows admitted as written, a row naming no handle of its roster refused.
 *
 * Budget: one index for each roster the rows read, one where the payload is a handle of the key's roster, two where it
 * is another roster's, for 1, 8 or 64 rows in one or three relations.
 */
export const aClosedRelationsRowsReadEachRostersIndexOnceWhateverTheirCount = property.exhaust(
	indexCases,
	{
		box: "1, 8 or 64 rows keyed by a roster of as many handles, their payload a handle of that roster or another's, in one or three closed relations, the last row's payload a handle or none",
		needs: { calls: callCounting },
		situations: [],
		check: () => (c) =>
			Effect.map(
				callCounts(
					Effect.sync(() => built(c)),
					indexing
				),
				([relations, counts]) => {
					assert.equal(
						counts.positions,
						c.payload === "the key's roster" ? 1 : 2,
						"each roster the rows read indexed once"
					)
					for (const [at, relation] of relations.entries()) {
						if (relation.admitted === "refused") {
							assert.ok(
								c.last === "no handle" && at === relations.length - 1,
								"only the row naming no handle is refused"
							)
							continue
						}
						assertThat(
							relation.admitted,
							multisetOf<unknown>(relation.written),
							`relation ${String(at)}: its rows admitted as written`
						)
					}
				}
			),
		oracle: {
			kind: "specification",
			name: "one index per roster read (Roster rank); closed.relation's rows admitted as written, a row naming no handle refused"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/ir/scalar.ts",
				original: "\treadonly #rank = once(() => handlePositions(this.handles))\n",
				replacement: "\treadonly #rank = () => handlePositions(this.handles)\n",
				why: "A roster indexes its handles again at every lookup, as a linear scan of them read every one: a roster read by m cells is indexed 2m times."
			},
			{
				file: "packages/engine/src/ir/scalar.ts",
				original: '\t\treturn typeof handle === "string" && this.#rank().has(handle)\n',
				replacement: '\t\treturn typeof handle === "string"\n',
				why: "Every text is a handle of every roster: the row whose payload is none is admitted."
			}
		]
	}
)
