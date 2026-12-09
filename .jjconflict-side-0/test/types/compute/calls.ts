import { defined } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect, String as Str } from "effect"
import { preludeAt, preludeFrom, preludeModule } from "#test/support/prelude.ts"
import { batchOwned, caseOwned, type Entry, type Program } from "#test/support/types/batch/batch.ts"

/**
 * The declared-call program: the box of what a call of a declared function passes at an argument of a closed id, a
 * value argument of Kind's ids and a rows argument whose heading holds one, each argument form once, and the functions
 * a query calls none of, one that returns one row, one whose rows hold rows and one that takes one row, the value of a
 * function taking rows, which only another function's body calls, and the fields of a function's one row a query reads,
 * of rows of values alone and of an immutable or stable function, each typed by its heading; a function's declaration
 * by its null input, strict, called, unstated or of another spelling, read back as the null input its type carries,
 * and a strict function's value as a term; and a call's rows matched over a level of the rule's schema, over one above
 * it and over one beside it, and a call of rows arguments over a level and one above it and over levels beside one
 * another; exhausted and printed as one program the type batch checks.
 *
 * The oracle is the rule every term meets by: a closed id stands only where a value of its own roster does, as a term
 * of its roster's ids or as a name a handle of the roster has, so an argument of Kind's ids takes Kind's and no other
 * roster's, and a rows argument takes a query whose facts hold Kind's ids at the field; the rule of what a query calls:
 * a function of values and rows of values alone, since a query's sources and terms hold fields and no field holds a
 * composite or an array of them, its value by Fn.call of a function of values alone, a term being a function of its
 * operands' values (query/build/call.ts callTerm); the rule of a declaration: it states its null input, `called` or
 * `strict`, neither a default (schema/function.ts fn), which its type carries as it states it, so a declaration stating
 * none is refused, and a strict function's value is a term of its result's type as a called one's is; and the rule of
 * where a call is matched: over a schema of which the highest level its rows arguments are written over is a level
 * (query/build/state.ts callSourceValue), as a query is imported only over a level of its own, and of where it is built:
 * only of rows arguments over levels of which one is the highest.
 */

/** What an argument of Kind's ids is passed: a term, a handle, a name, a code, or rows of a query. */
const forms = [
	"a variable of its roster",
	"a variable of another roster",
	"a handle of its roster",
	"a handle of another roster",
	"a name of its roster's handles",
	"a name no handle of its roster has",
	"an integer code",
	"rows of its roster's ids",
	"rows of another roster's ids",
	"rows of a function of one row",
	"rows of a function whose rows hold rows",
	"a value of a function taking one row",
	"a value of a function taking rows",
	"a field of one row's of its roster's ids",
	"a field of one row's read where another roster's id is taken",
	"a field of one row of a value",
	"a field of one row of one row",
	"a field of one row of rows that hold rows",
	"the fields of a volatile function's one row",
	"the fields of a function of rows",
	"a strict function's value, a term of its result",
	"a declaration stating it strict",
	"a declaration stating it called",
	"a declaration stating no null input",
	"a declaration stating another null input",
	"rows over a level of the rule's schema",
	"rows over a level above the rule's schema",
	"rows over a level beside the rule's schema",
	"a field of one row over a level above the rule's schema",
	"rows of arguments over a level and one above it",
	"rows of arguments over levels beside one another",
	"a field of one row of arguments over levels beside one another"
] as const

type Form = (typeof forms)[number]

/** Whether the types admit the form: a value of Kind's own ids alone. */
const admitted: { readonly [F in Form]: boolean } = {
	"a variable of its roster": true,
	"a variable of another roster": false,
	"a handle of its roster": true,
	"a handle of another roster": false,
	"a name of its roster's handles": true,
	"a name no handle of its roster has": false,
	"an integer code": false,
	"rows of its roster's ids": true,
	"rows of another roster's ids": false,
	"rows of a function of one row": false,
	"rows of a function whose rows hold rows": false,
	"a value of a function taking one row": false,
	"a value of a function taking rows": false,
	"a field of one row's of its roster's ids": true,
	"a field of one row's read where another roster's id is taken": false,
	"a field of one row of a value": false,
	"a field of one row of one row": false,
	"a field of one row of rows that hold rows": false,
	"the fields of a volatile function's one row": false,
	"the fields of a function of rows": false,
	"a strict function's value, a term of its result": true,
	"a declaration stating it strict": true,
	"a declaration stating it called": true,
	"a declaration stating no null input": false,
	"a declaration stating another null input": false,
	"rows over a level of the rule's schema": true,
	"rows over a level above the rule's schema": false,
	"rows over a level beside the rule's schema": false,
	"a field of one row over a level above the rule's schema": false,
	"rows of arguments over a level and one above it": true,
	"rows of arguments over levels beside one another": false,
	"a field of one row of arguments over levels beside one another": false
}

/** The cells of callsBox, minted as a dictionary in its door (test/types/compute/calls.dictionary.ts). */
export const callsBoxItems: Arr.NonEmptyReadonlyArray<Form> = [
	defined(forms[0], "a form of the calls box"),
	...Arr.drop(forms, 1)
]

/** A value argument's cell: the call of `kindOf` at the form, in a query over Thing. */
const valueCell = (argument: string, index: number): string =>
	`export const c${index} = query(Root).rule((r) => r.match(Thing, { kind, other }).find({ called: Fn.call(kindOf, { k: ${argument} }) }))`

/**
 * A field read's cell: the rows of field `ks` of kindRow's one row, its variable `k` passed to `call`, kindOf of Kind's
 * ids or otherOf of Other's, in a query that matches them.
 */
const fieldCell = (call: "kindOf" | "otherOf", index: number): string =>
	`export const c${index} = query(Root).rule((r) => { const read = Fn.row(kindRow, {}).ks; const { k } = v(read, "read"); return r.match(read, { k }).find({ called: Fn.call(${call}, { ${call === "kindOf" ? "k" : "o"}: k }) }) })`

/**
 * A declaration's cell: a function of a Kind declared with the null input `stated`, read back as the null input its
 * type carries, which the cell holds to `expected`, the literal it states. A declaration stating none is its own cell,
 * the declaration alone, which compiles exactly where a declaration may leave its null input unstated.
 */
const declarationCell = (stated: string, expected: string, index: number): string =>
	`export const c${index}: ${expected} = fn("declared${index}", { calls: [], args: { k: closedId(Kind) }, returns: closedId(Kind), volatility: "immutable", nullInput: ${stated}, language: "sql", body: fn.body\`SELECT k\` }).nullInput`

/**
 * A level's cell: a rule over `over` matching `source`, a call whose rows argument is a query over Root, a level of
 * Upper and of Aside, or over Upper, neither Root's level nor Aside's.
 */
const levelCell = (over: "Root" | "Upper" | "Aside", source: string, index: number): string =>
	`export const c${index} = query(${over}).rule((r) => { const s = ${source}; const { k } = v(s, "s"); return r.match(s, { k }).find({ k }) })`

/** A rows argument's cell: the rows of `kindsOf` at a query of Thing's `field`. */
const rowsCell = (field: "kind" | "other", index: number): string =>
	`export const c${index} = Fn.rows(kindsOf, { ks: ${field === "kind" ? "kinds" : "others"} })`

const statementOf = (form: Form, index: number): string => {
	switch (form) {
		case "a variable of its roster":
			return valueCell("kind", index)
		case "a variable of another roster":
			return valueCell("other", index)
		case "a handle of its roster":
			return valueCell('Kind.handle("a")', index)
		case "a handle of another roster":
			return valueCell('Other.handle("x")', index)
		case "a name of its roster's handles":
			return valueCell('"b"', index)
		case "a name no handle of its roster has":
			return valueCell('"x"', index)
		case "an integer code":
			return valueCell("1", index)
		case "rows of its roster's ids":
			return rowsCell("kind", index)
		case "rows of another roster's ids":
			return rowsCell("other", index)
		case "rows of a function of one row":
			return `export const c${index} = Fn.rows(oneKind, {})`
		case "rows of a function whose rows hold rows":
			return `export const c${index} = Fn.rows(kindLists, {})`
		case "a value of a function taking one row":
			return `export const c${index} = query(Root).rule((r) => r.match(Thing, { kind, other }).find({ called: Fn.call(kindIn, { s: kind }) }))`
		case "a value of a function taking rows":
			return `export const c${index} = query(Root).rule((r) => r.match(Thing, { kind, other }).find({ called: Fn.call(firstKind, { ks: kinds }) }))`
		case "a field of one row's of its roster's ids":
			return fieldCell("kindOf", index)
		case "a field of one row's read where another roster's id is taken":
			return fieldCell("otherOf", index)
		case "a field of one row of a value":
			return `export const c${index} = Fn.row(kindRow, {}).k`
		case "a field of one row of one row":
			return `export const c${index} = Fn.row(kindRow, {}).one`
		case "a field of one row of rows that hold rows":
			return `export const c${index} = Fn.row(kindRow, {}).lists`
		case "the fields of a volatile function's one row":
			return `export const c${index} = Fn.row(kindRowVolatile, {})`
		case "the fields of a function of rows":
			return `export const c${index} = Fn.row(kindsOf, { ks: kinds })`
		case "a strict function's value, a term of its result":
			return `export const c${index} = query(Root).rule((r) => r.match(Thing, { kind, other }).find({ called: Fn.call(strictKindOf, { k: kind }) }))`
		case "a declaration stating it strict":
			return declarationCell('"strict"', '"strict"', index)
		case "a declaration stating it called":
			return declarationCell('"called"', '"called"', index)
		case "a declaration stating no null input":
			return `export const c${index} = fn("declared${index}", { calls: [], args: { k: closedId(Kind) }, returns: closedId(Kind), volatility: "immutable", language: "sql", body: fn.body\`SELECT k\` })`
		case "a declaration stating another null input":
			return declarationCell('"returnsNull"', '"called"', index)
		case "rows over a level of the rule's schema":
			return levelCell("Upper", "Fn.rows(kindsOf, { ks: kinds })", index)
		case "rows over a level above the rule's schema":
			return levelCell("Root", "Fn.rows(kindsOf, { ks: upperKinds })", index)
		case "rows over a level beside the rule's schema":
			return levelCell("Aside", "Fn.rows(kindsOf, { ks: upperKinds })", index)
		case "a field of one row over a level above the rule's schema":
			return levelCell("Root", "Fn.row(kindsRow, { ks: upperKinds }).ks", index)
		case "rows of arguments over a level and one above it":
			return levelCell("Upper", "Fn.rows(kindsBoth, { a: kinds, b: upperKinds })", index)
		case "rows of arguments over levels beside one another":
			return `export const c${index} = Fn.rows(kindsBoth, { a: upperKinds, b: asideKinds })`
		case "a field of one row of arguments over levels beside one another":
			return `export const c${index} = Fn.row(kindsPair, { a: upperKinds, b: asideKinds }).ks`
	}
}

/** Why the types refuse a form: another roster's value, a function a query calls none of, whose signature holds one
 * row or rows that hold rows, which only another function's body passes or reads, or a field of one row a query reads
 * none of. */
const refusedBecause = (form: Form): string => {
	switch (form) {
		case "rows of a function of one row":
		case "rows of a function whose rows hold rows":
			return "a query calls a function of values and rows of values alone"
		case "a value of a function taking one row":
		case "a value of a function taking rows":
			return "an argument a query passes: a value, or rows of values to a function that returns rows; any other only another function's body passes"
		case "a field of one row of a value":
		case "a field of one row of one row":
		case "a field of one row of rows that hold rows":
			return "a query reads the fields of one row that hold rows of values alone"
		case "the fields of a volatile function's one row":
		case "the fields of a function of rows":
			return "a query reads the fields of an immutable or stable function's one row alone"
		case "a field of one row's read where another roster's id is taken":
			return "a field's rows are of their heading's types, Kind's ids no other roster's"
		case "a declaration stating no null input":
		case "a declaration stating another null input":
			return "a declaration states its null input, called or strict, neither a default"
		case "rows over a level above the rule's schema":
		case "rows over a level beside the rule's schema":
		case "a field of one row over a level above the rule's schema":
			return "the query is not over a level of this query's schema"
		case "rows of arguments over levels beside one another":
		case "a field of one row of arguments over levels beside one another":
			return "rows arguments over levels of one schema, each a level of the highest of them"
		case "a strict function's value, a term of its result":
		case "a declaration stating it strict":
		case "a declaration stating it called":
			return "a declaration states its null input, and its type carries it"
		case "a variable of its roster":
		case "a variable of another roster":
		case "a handle of its roster":
		case "a handle of another roster":
		case "a name of its roster's handles":
		case "a name no handle of its roster has":
		case "an integer code":
		case "rows of its roster's ids":
		case "rows of another roster's ids":
		case "a field of one row's of its roster's ids":
		case "rows over a level of the rule's schema":
		case "rows of arguments over a level and one above it":
			return `an argument of Kind's ids takes ${form} of no other roster`
	}
}

/** The forms whose refusal is a named one (core/refusals.ts), its message the reason refusedBecause gives. */
const named: ReadonlySet<Form> = new Set<Form>([
	"a value of a function taking one row",
	"a value of a function taking rows",
	"rows over a level above the rule's schema",
	"rows over a level beside the rule's schema",
	"a field of one row over a level above the rule's schema",
	"rows of arguments over levels beside one another",
	"a field of one row of arguments over levels beside one another"
])

const caseBlock = (form: Form, index: number): ReadonlyArray<string> => [
	`// ${form}`,
	...(admitted[form]
		? []
		: [
				`// @ts-expect-error -- ${named.has(form) ? "refusal" : "refused"}: ${refusedBecause(form)}`
			]),
	...Str.split(statementOf(form, index), "\n"),
	""
]

/** The program's prelude (test/support/programs/calls.ts). */
const prelude = await Effect.runPromise(preludeAt("test/support/programs/calls.ts"))

/** Kind and Other, two rosters; Thing, of an id of each; kindOf of a Kind, kindsOf of rows of one; oneKind of one row
 * of one, kindLists of rows that hold rows of one, kindIn taking one row of one, firstKind of the first of rows of one;
 * otherOf of an Other; kindRow of one row
 * whose fields hold rows of Kinds, a Kind, one row of Kinds and rows that hold rows, and kindRowVolatile, the same
 * volatile, kindsRow of one row holding rows of Kinds, of rows of them, kindsBoth of rows of Kinds and kindsPair of one
 * row holding them, each of two rows of them; and their schema, Root, with Upper and Aside over it, neither a level of
 * the other, and upperKinds and asideKinds, Thing's kinds over Upper and over Aside. */
const callsHeader = `export const Kind = closed.ordered("Kind", ["a", "b"])
export const Other = closed.ordered("Other", ["x", "y"])
export const Thing = relation("Thing", { id: Id, kind: closedId(Kind), other: closedId(Other) }, ["id"])
export const kindOf = fn("kindOf", { calls: [], args: { k: closedId(Kind) }, returns: closedId(Kind), volatility: "immutable", nullInput: "called", language: "sql", body: fn.body\`SELECT k\` })
const Kinds = rows({ k: closedId(Kind) })
export const kindsOf = fn("kindsOf", { calls: [], args: { ks: Kinds }, returns: Kinds, volatility: "immutable", nullInput: "called", language: "sql", body: fn.body\`SELECT * FROM unnest(ks)\` })
export const oneKind = fn("oneKind", { calls: [], args: {}, returns: row(Kinds), volatility: "immutable", nullInput: "called", language: "sql", body: fn.body\`SELECT ROW(1)::\${Kinds}\` })
const KindLists = rows({ ks: Kinds })
export const kindLists = fn("kindLists", { calls: [], args: {}, returns: KindLists, volatility: "immutable", nullInput: "called", language: "sql", body: fn.body\`SELECT ARRAY[ROW(1)::\${Kinds}]\` })
export const kindIn = fn("kindIn", { calls: [], args: { s: row(Kinds) }, returns: closedId(Kind), volatility: "immutable", nullInput: "called", language: "sql", body: fn.body\`SELECT (s).k\` })
export const firstKind = fn("firstKind", { calls: [], args: { ks: Kinds }, returns: closedId(Kind), volatility: "immutable", nullInput: "called", language: "sql", body: fn.body\`SELECT k FROM unnest(ks) LIMIT 1\` })
export const strictKindOf = fn("strictKindOf", { calls: [], args: { k: closedId(Kind) }, returns: closedId(Kind), volatility: "immutable", nullInput: "strict", language: "sql", body: fn.body\`SELECT k\` })
export const otherOf = fn("otherOf", { calls: [], args: { o: closedId(Other) }, returns: closedId(Other), volatility: "immutable", nullInput: "called", language: "sql", body: fn.body\`SELECT o\` })
const KindOut = rows({ ks: Kinds, k: closedId(Kind), one: row(Kinds), lists: KindLists })
export const kindRow = fn("kindRow", { calls: [], args: {}, returns: row(KindOut), volatility: "immutable", nullInput: "called", language: "sql", body: fn.body\`SELECT NULL::\${KindOut}\` })
export const kindRowVolatile = fn("kindRowVolatile", { calls: [], args: {}, returns: row(KindOut), volatility: "volatile", nullInput: "called", language: "sql", body: fn.body\`SELECT NULL::\${KindOut}\` })
const KindsHeld = rows({ ks: Kinds })
export const kindsRow = fn("kindsRow", { calls: [], args: { ks: Kinds }, returns: row(KindsHeld), volatility: "immutable", nullInput: "called", language: "sql", body: fn.body\`SELECT ROW(ks)::\${KindsHeld}\` })
export const kindsBoth = fn("kindsBoth", { calls: [], args: { a: Kinds, b: Kinds }, returns: Kinds, volatility: "immutable", nullInput: "called", language: "sql", body: fn.body\`SELECT * FROM unnest(a) UNION SELECT * FROM unnest(b)\` })
export const kindsPair = fn("kindsPair", { calls: [], args: { a: Kinds, b: Kinds }, returns: row(KindsHeld), volatility: "immutable", nullInput: "called", language: "sql", body: fn.body\`SELECT ROW(a)::\${KindsHeld}\` })
export const Root = schema("Root", [Kind, Other, Thing, kindOf, strictKindOf, kindsOf, oneKind, kindLists, kindIn, firstKind, otherOf, kindRow, kindRowVolatile, kindsRow, kindsBoth, kindsPair], [])
export const Upper = schema.extend([Root], "Upper", [relation("Mark", { mark: Id }, ["mark"])], [])
export const Aside = schema.extend([Root], "Aside", [relation("Note", { note: Id }, ["note"])], [])
const { kind, other } = v(Thing, "thing")
export const kinds = query(Root).rule((r) => r.match(Thing, { kind }).find({ k: kind }))
export const upperKinds = query(Upper).rule((r) => r.match(Thing, { kind }).find({ k: kind }))
export const asideKinds = query(Aside).rule((r) => r.match(Thing, { kind }).find({ k: kind }))
export const others = query(Root).rule((r) => r.match(Thing, { other }).find({ k: other }))
`

/** The program over a batch's cells, its imports read through its prelude as `entry` reaches it. */
export const callsProgram = (cells: Arr.NonEmptyReadonlyArray<Form>, entry: Entry): Program => [
	preludeModule(
		"index.ts",
		"// Generated by test/types/compute/calls.ts: each argument form a call of a declared function passes a closed id by.",
		preludeFrom(prelude, entry),
		[
			{ owner: batchOwned, lines: Str.split(callsHeader, "\n") },
			...Arr.map(cells, (c, at) => ({ owner: caseOwned(at), lines: caseBlock(c, at) }))
		]
	)
]
