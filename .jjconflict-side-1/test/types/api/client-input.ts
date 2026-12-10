import { Array as Arr, Effect } from "effect"
import { preludeAt, preludeFrom, preludeModule } from "#test/support/prelude.ts"
import { batchOwned, caseOwned, type Entry, type Program } from "#test/support/types/batch/batch.ts"

/**
 * The client-input program: what a typed client (@bjornpagen/grizzle/client) sends for each field its program's input
 * holds, the field's host type as the browser can build it (live/program.ts ClientInput). A domain's value is its
 * base's, which the server's door and PostgreSQL judge, since the browser holds no domain's mint; a set over a roster is
 * a plain set of the roster's handles, since it holds no roster.
 *
 * The box is every kind of field a client's input holds (a domain over an integer, over a pattern and over a range,
 * and a set over a roster) at every position its input holds one (a query's parameter, a field of a variant's arm a
 * parameter holds, a field of a fact of a ChangeSet's array member, and a key read's key field), by every kind of value:
 * a domain's base's value, its mint's and a value of another type; a set of its roster's handles, an array of them, and
 * a set of a text no handle is. Each cell declares its own relation, schema, program and client, then calls the
 * client's once with its value at its position, under the directive its refusal raises where the oracle refuses it.
 *
 * The oracle: a client takes a field's host type with every identity the browser cannot make stripped, a domain's base
 * and a roster's plain handles, and refuses any other shape, a specification.
 */

/** The kinds of field a client's input holds, each its declaration and its values, each admitted or refused. */
const fields = {
	"a domain over an integer": {
		declare: "Cents",
		values: [
			["its base's value", "5n", true],
			["its mint's value", "toCents(5n)", true],
			["a value of another type", '"5"', false]
		]
	},
	"a domain over a pattern": {
		declare: "Slug",
		values: [
			["its base's value", '"abc"', true],
			["its mint's value", 'toSlug("abc")', true],
			["a value of another type", "5", false]
		]
	},
	"a domain over a range": {
		declare: "Stretch",
		values: [
			["its base's value", "{ start: 1, end: 2 }", true],
			["its mint's value", "toStretch({ start: 1, end: 2 })", true],
			["a value of another type", '{ start: "1", end: 2 }', false]
		]
	},
	"a set over a roster": {
		declare: "bit(Kind)",
		values: [
			["a set of its handles", 'new Set(["low"] as const)', true],
			["an array of its handles", '["low"] as const', false],
			["a set of another text", 'new Set(["none"] as const)', false]
		]
	}
} as const

type FieldKind = keyof typeof fields

/** The positions a client's input holds a field at. */
type Position = "a parameter" | "a variant's arm" | "a fact" | "a key"

/** The positions a client's input holds a field of a kind at: a key's but a set's, which no key is over. */
const positionsOf = (field: FieldKind): Arr.NonEmptyReadonlyArray<Position> =>
	field === "a set over a roster"
		? ["a parameter", "a variant's arm", "a fact"]
		: ["a parameter", "a variant's arm", "a fact", "a key"]

/**
 * A cell of the box: a kind of field, at a position, holding a value of its kind's, its label, its text and whether
 * the oracle admits it.
 */
interface ClientInputCell {
	readonly field: FieldKind
	readonly position: Position
	readonly value: string
	readonly text: string
	readonly admitted: boolean
}

/** The cells of clientInputBox, every field by every position by every value, minted as a dictionary in its door. */
export const clientInputBoxItems: Arr.NonEmptyReadonlyArray<ClientInputCell> = Arr.flatMap(
	[
		"a domain over an integer",
		"a domain over a pattern",
		"a domain over a range",
		"a set over a roster"
	] as const,
	(field) =>
		Arr.flatMap(positionsOf(field), (position) =>
			Arr.map(fields[field].values, ([value, text, admitted]): ClientInputCell => ({
				field,
				position,
				value,
				text,
				admitted
			}))
		)
)

/** The programs' prelude (test/support/programs/client-input.ts). */
const prelude = await Effect.runPromise(preludeAt("test/support/programs/client-input.ts"))

/** What every cell reads: the two rosters, and the domains with their mints. */
const header: ReadonlyArray<string> = [
	'export const Kind = closed.ordered("Kind", ["low", "high"])',
	'export const Arm = closed.unordered("Arm", ["a", "b"])',
	'export const centsKey = Symbol("Cents")',
	'export const Cents = domain(centsKey, "Cents", int8)',
	"export const toCents = mintOf(centsKey)",
	'export const slugKey = Symbol("Slug")',
	'export const Slug = domain(slugKey, "Slug", str.regex("^[a-z]{1,8}$"))',
	"export const toSlug = mintOf(slugKey)",
	'export const stretchKey = Symbol("Stretch")',
	'export const Stretch = domain(stretchKey, "Stretch", range(int4))',
	"export const toStretch = mintOf(stretchKey)",
	""
]

/** The refusal a fact's row of another shape meets, as a Db handle's facts do (FactsCheck). */
const factRefusal = "a member fact is not a fact of the relation"

/** A cell's declarations and its call: its program, of the field at its position, and its client's once of the value. */
const cellLines = (cell: ClientInputCell, at: number): ReadonlyArray<string> => {
	const value = cell.text
	const field = `export const F${at} = ${fields[cell.field].declare}`
	const relation = `export const R${at} = relation("R${at}", { id: int4, value: F${at} }, ["id"])`
	const client = `export declare const c${at}: ProgramClient<typeof p${at}, never>`
	const declarations = ((): readonly [ReadonlyArray<string>, string] => {
		switch (cell.position) {
			case "a parameter":
				return [
					[
						field,
						relation,
						`export const S${at} = schema("S${at}", [Kind, Arm, R${at}], [])`,
						`export const p${at} = query(S${at}).rule((r) => { const { id } = v(R${at}, "r"); return r.match(R${at}, { id }).find({ id, x: r.param("x", F${at}) }) })`
					],
					`{ params: { x: ${value} }, facts: {} }`
				]
			case "a variant's arm":
				return [
					[
						field,
						relation,
						`export const V${at} = variant("V${at}", Arm, { a: { x: F${at} }, b: {} })`,
						`export const S${at} = schema("S${at}", [Kind, Arm, V${at}, R${at}], [])`,
						`export const p${at} = query(S${at}).rule((r) => { const { id } = v(R${at}, "r"); return r.match(R${at}, { id }).find({ id, w: r.param("w", V${at}) }) })`
					],
					`{ params: { w: { tag: "a", x: ${value} } }, facts: {} }`
				]
			case "a fact":
				return [
					[
						field,
						relation,
						`export const S${at} = schema("S${at}", [Kind, Arm, R${at}], [])`,
						`export const p${at} = ChangeSet.empty(S${at}).insert(R${at}, [])`
					],
					`{ params: {}, facts: { insert: { R${at}: [{ id: 1, value: ${value} }] } } }`
				]
			case "a key":
				return [
					[
						field,
						`export const p${at} = relation("K${at}", { value: F${at}, n: int4 }, ["value"])`,
						`export const S${at} = schema("S${at}", [Kind, Arm, p${at}], [])`
					],
					`{ params: { value: ${value} }, facts: {} }`
				]
		}
	})()
	const [lines, input] = declarations
	return [
		`// ${cell.field} at ${cell.position}: ${cell.value}`,
		...lines,
		client,
		...(cell.admitted
			? []
			: [
					cell.position === "a fact"
						? `// @ts-expect-error -- refusal: ${factRefusal}`
						: "// @ts-expect-error -- refused: a client's input holds a field's base host value, a set over a roster a set of its handles"
				]),
		`export const call${at} = c${at}.once(${input})`,
		""
	]
}

/** The program over a batch of the box's cells, its imports read through its prelude as `entry` reaches it. */
export const clientInputProgram = (
	cells: Arr.NonEmptyReadonlyArray<ClientInputCell>,
	entry: Entry
): Program => [
	preludeModule(
		"index.ts",
		"// Generated by test/types/api/client-input.ts: a client takes each field's base host value.",
		preludeFrom(prelude, entry),
		[
			{ owner: batchOwned, lines: header },
			...Arr.map(cells, (cell, at) => ({ owner: caseOwned(at), lines: cellLines(cell, at) }))
		]
	)
]
