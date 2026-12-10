/**
 * The records agreement (test/types/schema/records.ts): over drawn queries of Shelves, each with its books attached as
 * an array and each book with a drawn subset of its blurb, spine, paper, digital and chapters, each chapter with its
 * remark (test/support/agreement/records.ts), at depths one to three and every delivery, the types of records(...)
 * name, key and field each relation exactly as the engine builds it, each attachment's relation named by its path,
 * where its name repeats in the tree or holds an underscore, and an array's place moved past a column or attachment
 * named `at`; an owner key listing a field twice is refused;
 * a level over Shelves lists their relations and laws as schema.extend takes them; their read (recordsQuery) delivers
 * the query's own records under either reading, HeadOf and ImmediateHeadOf; each relation's facts, but its key and its
 * arrays' counts, are the query's records at its level, but their attachments and head literals: a domain's brand, a
 * closed id's handles and each column's host type kept; and insertAll over the level takes their insert (recordsFacts).
 * A batch's cases are one program, checked disarmed. Oracle: the engine's records of each drawn query.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Option, String as Str } from "effect"
import type { RecordsShape } from "#test/support/agreement/records.ts"
import { shapeGen } from "#test/support/agreement/records.ts"
import { agreement } from "#test/support/types/batch/agreement.ts"
import { recordsProgram } from "#test/types/schema/records.ts"

/** What a shape reaches: each delivery below the books, a third level, a repeated name, a moved place. */
type RecordsFeature =
	| "one child"
	| "a nested array"
	| "a third level"
	| "a repeated name"
	| "an underscore in a name"
	| "a moved place"

/** An attachment of a shape, as its notes read it: its name and delivery. */
interface Drawn {
	readonly name: string
	readonly delivery: string
}

/** The attachments of a shape, at every depth. */
const drawnOf = (shape: RecordsShape): ReadonlyArray<Drawn> => {
	const b = shape.books
	const below: ReadonlyArray<Option.Option<Drawn>> = [
		b.blurb,
		b.spine,
		Option.flatMap(b.spine, (s) => s.ink),
		b.paper,
		b.digital,
		Option.map(b.chapters, (c) => ({ name: c.name, delivery: "array" })),
		Option.flatMap(b.chapters, (c) => c.remark)
	]
	return [{ name: b.name, delivery: "array" }, ...Arr.getSomes(below)]
}

/** The features a shape reaches. */
const notes = (shape: RecordsShape): ReadonlyArray<RecordsFeature> => {
	const b = shape.books
	const drawn = drawnOf(shape)
	const names = Arr.map(drawn, (d) => d.name)
	const delivered = (delivery: string): boolean => Arr.some(drawn, (d) => d.delivery === delivery)
	const repeated =
		Arr.some(names, (n, i) => Arr.some(Arr.take(names, i), (m) => m === n)) ||
		Arr.some(names, (n) => n === "row")
	const third =
		Option.exists(b.chapters, (c) => Option.isSome(c.remark)) ||
		Option.exists(b.spine, (s) => Option.isSome(s.ink))
	const moved = b.at || Arr.some(names, (n) => n === "at") || Option.isSome(b.chapters)
	const feature = (holds: boolean, f: RecordsFeature): ReadonlyArray<RecordsFeature> =>
		holds ? [f] : []
	return [
		...feature(delivered("one"), "one child"),
		...feature(Option.isSome(b.chapters), "a nested array"),
		...feature(third, "a third level"),
		...feature(repeated, "a repeated name"),
		...feature(Arr.some(names, Str.includes("_")), "an underscore in a name"),
		...feature(moved, "a moved place")
	]
}

/** The types of records(...) agree with the engine's records of each drawn query, its level, read and insert. */
export const recordsAgree = agreement(
	shapeGen,
	{
		situations: [
			"one child",
			"a nested array",
			"a third level",
			"a repeated name",
			"an underscore in a name",
			"a moved place"
		] satisfies ReadonlyArray<Reached<RecordsFeature>>,
		notes,
		program: recordsProgram,
		oracle: { kind: "second-implementation", name: "the engine's records of each drawn query" },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/types/schema/world.ts",
				original:
					"export type WrittenAs<N extends string, M extends WriteMode> = { readonly [K in N]: M }\n",
				replacement:
					"export type WrittenAs<N extends string, M extends WriteMode> = { readonly [K in N | string]: M }\n",
				why: "writesUnder types its record by no name, an index signature, so a role writing a records value's relations by it writes no name its ChangeSets' types know: the records' insert over the writer is refused (a ChangeSet writes only relations its role's write list names); the program fails."
			},
			{
				file: "test/support/programs/records.ts",
				original: 'export { int4 } from "#compiler/public/fields.ts"\n',
				replacement: "",
				why: "The prelude exports no int4, which the run owner's key field types (agreement/records.ts ownerText), so the generated program names int4 bare and fails as TS2304 where the engine builds the records."
			},
			{
				file: "packages/engine/src/public/schema.ts",
				original: "\townerKey: Key & DistinctFields<Key>,\n",
				replacement: "\townerKey: Key,\n",
				why: "An owner key that lists a field twice is taken by the types, where the engine refuses the root's key; the twice line compiles."
			},
			{
				file: "packages/engine/src/types/schema/records.ts",
				original:
					"\tC extends Carrier<infer A, infer S, infer D, infer F, infer L> ? Field<A, S, D, F, L> : never",
				replacement:
					"\tC extends Carrier<infer A, infer S, infer D, infer F, infer L> ? Field<unknown, S, D, F, L> : never",
				why: "A stored field forgets its column's host type (types/schema/records.ts StoredField), so every relation's facts hold unknown where the query's records hold the column's value; the stored columns disagree."
			},
			{
				file: "packages/engine/src/types/schema/records.ts",
				original:
					"\treadonly [K in keyof Hc as IsHeadLiteral<Hc[K]> extends true ? never : K]: StoredField<Hc[K]>",
				replacement: "\treadonly [K in keyof Hc]: StoredField<Hc[K]>",
				why: "A head literal is typed as a stored field (types/schema/records.ts StoredFieldsOf), so a books relation heading its literal types a field the engine stores nowhere; its fields disagree."
			},
			{
				file: "packages/engine/src/types/schema/records.ts",
				original:
					"\tPhantomOf<C> extends { readonly origin: LiteralOrigin } ? IsOneValue<ValueOfTerm<C>> : false",
				replacement:
					"\tPhantomOf<C> extends { readonly origin: LiteralOrigin } ? IsOneValue<C extends Carrier<infer A> ? A : ValueOfTerm<C>> : false",
				why: "A head literal's values are read off its carrier whole (types/schema/records.ts IsHeadLiteral), as at 02a9bfab4: `Carrier<infer A>` reads A from the column, the domain and the language at once, so a books relation's `source: \"shelf\"` delivers string, no one value, and is typed as a stored field the engine stores nowhere; its fields disagree."
			},
			{
				file: "packages/engine/src/types/schema/records.ts",
				original:
					"\t? C extends Taken\n\t\t? Fresh<B, Taken, readonly [...Count, unknown]>\n\t\t: C",
				replacement: "\t? C",
				why: "A carried key field or a place is named as its base whatever the child's columns and attachments take (types/schema/records.ts Fresh), so a books relation heading `at` types its place `at`, where the engine moves it to `at2`; its key and fields disagree."
			},
			{
				file: "packages/engine/src/types/schema/records.ts",
				original: `type PathName<Pn extends string, N extends string> = \`\${Pn}\${Capitalize<N>}\``,
				replacement: `type PathName<Pn extends string, N extends string> = \`\${Pn}\${N}\``,
				why: "An attachment's name is not capitalized in its relation's type (types/schema/records.ts PathName), so the books' relation is typed `Keptnotes` where the engine names it `KeptNotes`; the names disagree."
			},
			{
				file: "packages/engine/src/types/schema/records.ts",
				original:
					'\t? { [N in keyof At & string]: DeliveryOf<At[N]> extends "array" ? N : never }[keyof At & string]',
				replacement: "\t? { [N in keyof At & string]: never }[keyof At & string]",
				why: "An array attachment's count is no field of its parent (types/schema/records.ts ArrayNames), so the parent's fields disagree with the engine's and the ordered family's fin names no field."
			},
			{
				file: "packages/engine/src/types/schema/records.ts",
				original:
					'\t? Carried extends ReadonlyArray<AnyKeyField>\n\t\t? readonly [...Carried, KeyField<Fresh<"at", Taken | NamesIn<Carried>>, DrawnField>]\n\t\t: never',
				replacement: "\t? Carried",
				why: "An array child's key is its carried key alone, its place left out (types/schema/records.ts KeyOfChild), so every array relation's key and fields disagree with the engine's, and its children carry no place."
			}
		]
	},
	property.batched
)
