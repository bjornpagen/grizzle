import { Array as Arr, Effect } from "effect"
import { catchCompileError } from "#compiler/core/canonical.ts"
import { lawsOf } from "#compiler/program/laws.ts"
import { int4, int8, Money, money, natural } from "#compiler/public/fields.ts"
import { Monoid } from "#compiler/public/schema.ts"
import { accumulatedField, drawnField, relationBuilder } from "#compiler/schema/relation.ts"
import { schemaBuilder } from "#compiler/schema/schema.ts"
import { countedBuilder, finBuilder, foldBuilder, onBuilder } from "#compiler/schema/statements.ts"
import type { FieldBase } from "#compiler/types/fields/field.ts"
import { preludeAt, preludeFrom, preludeModule } from "#test/support/prelude.ts"
import { batchOwned, caseOwned, type Entry, type Program } from "#test/support/types/batch/batch.ts"

/**
 * The fold-carriers programs: a counted family of parts under cells, each cell's end the fold of its parts' weights by
 * sum or max, each weight and end of int4, int8 or money. The oracle is the engine's compile of the same schema, built
 * here: the fold's types admit it exactly where the compile does, sum over the integers, max over the integers and
 * money, and refuse sum over money, which has no zero a CHECK proves (ir/monoid.ts stepCarriers).
 */

/** A step type a cell folds: two integer widths and money. */
type Carrier = "int4" | "int8" | "money"

/** A commutative monoid a counted family folds by, which reads a step value. */
type FoldMonoid = "sum" | "max"

/** A cell: the monoid and the step type. */
interface FoldCarriersCell {
	readonly monoid: FoldMonoid
	readonly carrier: Carrier
}

const carriers: Arr.NonEmptyReadonlyArray<Carrier> = ["int4", "int8", "money"]
const monoids: Arr.NonEmptyReadonlyArray<FoldMonoid> = ["sum", "max"]

/** The cells of foldCarriersBox, minted as a dictionary in its door (fold-carriers.dictionary.ts). */
export const foldCarriersBoxItems: Arr.NonEmptyReadonlyArray<FoldCarriersCell> = Arr.flatMap(
	monoids,
	(monoid) => Arr.map(carriers, (carrier): FoldCarriersCell => ({ monoid, carrier }))
)

/** Each step type and its accumulator's start, as the program writes them: the monoid's identity there. */
const typeText: { readonly [C in Carrier]: string } = { int4: "int4", int8: "int8", money: "money" }
const startText = (c: FoldCarriersCell): string => {
	switch (c.carrier) {
		case "int4":
			return c.monoid === "sum" ? "0" : "-2147483648"
		case "int8":
			return c.monoid === "sum" ? "0n" : "-9223372036854775808n"
		case "money":
			return c.monoid === "sum" ? "Money.of(0n)" : "Money.of(-9223372036854775808n)"
	}
}

/** Each step type's field and its accumulator's start, the monoid's identity there, as the engine's builders take them. */
const fieldOf: { readonly [C in Carrier]: FieldBase } = { int4, int8, money }
const startOf = (c: FoldCarriersCell): unknown => {
	switch (c.carrier) {
		case "int4":
			return c.monoid === "sum" ? 0 : -2147483648
		case "int8":
			return c.monoid === "sum" ? 0n : -9223372036854775808n
		case "money":
			return Money.of(c.monoid === "sum" ? 0n : -9223372036854775808n)
	}
}

/**
 * Whether the engine's compile admits a cell's fold: its schema built here by the builders behind the typed doors,
 * which the types would refuse to state, and its laws compiled.
 */
const compiles = (c: FoldCarriersCell): boolean =>
	catchCompileError(() => {
		const Cell = relationBuilder(
			"FoldCell",
			{
				id: int4,
				n: drawnField(natural, []),
				total: accumulatedField(fieldOf[c.carrier], startOf(c), [])
			},
			["id"],
			[]
		)
		const Part = relationBuilder(
			"FoldPart",
			{ cell: int4, at: int4, w: fieldOf[c.carrier] },
			["cell", "at"],
			[]
		)
		const parts = countedBuilder(onBuilder(Part, ["cell"]), finBuilder(Cell, "n", []), [])
		const total = foldBuilder(
			parts,
			Monoid[c.monoid],
			onBuilder(Part, ["cell", "w"]),
			onBuilder(Cell, ["id", "total"]),
			[]
		)
		return lawsOf(schemaBuilder("FoldCarriers", [Cell, Part], [parts, total], []))
	}).ok

/** A cell's lines: its owner, its parts and their family, and the fold, refused where the engine refuses it. */
const cellLines = (c: FoldCarriersCell, at: number): ReadonlyArray<string> => [
	`// ${c.monoid} over ${c.carrier}`,
	`export const Cell${at} = relation("Cell${at}", { id: int4, n: drawn(natural), total: accumulated(${typeText[c.carrier]}, ${startText(c)}) }, ["id"])`,
	`export const Part${at} = relation("Part${at}", { cell: int4, at: int4, w: ${typeText[c.carrier]} }, ["cell", "at"])`,
	`export const parts${at} = counted(on(Part${at}, "cell"), fin(Cell${at}, "n"))`,
	...(compiles(c)
		? []
		: [
				"// @ts-expect-error -- refusal: the monoid admits the step value's type: sum an exact number, or and twos a set, max an ordered value with a least one, concat a text"
			]),
	`export const total${at} = fold(parts${at}, Monoid.${c.monoid}, on(Part${at}, "cell", "w"), on(Cell${at}, "id", "total"))`,
	""
]

/** The program's prelude (test/support/programs/fold-carriers.ts). */
const prelude = await Effect.runPromise(preludeAt("test/support/programs/fold-carriers.ts"))

/** The program over a batch's cells, its imports read through its prelude as `entry` reaches it. */
export const foldCarriersProgram = (
	cells: Arr.NonEmptyReadonlyArray<FoldCarriersCell>,
	entry: Entry
): Program => [
	preludeModule(
		"index.ts",
		"// Generated by test/types/schema/fold-carriers.ts: a counted family's fold by each monoid over each step type.",
		preludeFrom(prelude, entry),
		[
			{ owner: batchOwned, lines: [] },
			...Arr.map(cells, (c, at) => ({ owner: caseOwned(at), lines: cellLines(c, at) }))
		]
	)
]
