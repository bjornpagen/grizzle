import { defined } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect, String as Str } from "effect"
import { preludeAt, preludeFrom, preludeModule } from "#test/support/prelude.ts"
import { batchOwned, caseOwned, type Entry, type Program } from "#test/support/types/batch/batch.ts"

/**
 * The pattern-param program: every way a read meets Text.patternParam(name, flags), a pattern its call states, under the
 * directive the type-test batch disarms exactly where the rule refuses it. The rule, the oracle: the parameter is
 * Text.matches' pattern alone (scalar/compute/builders.ts matches, check/checker.ts paramType refusing any other use
 * as patternParam), its call's value a string, its flags one of a match's; so a read over it needs { name: string },
 * and the parameter given to any other operator, flags that are none of "u", "su", "iu" and "isu", or a call that states
 * no string, is refused. Each statement is a cell of the box.
 */

/** A cell: what it states, its statement, and the rule's verdict, admitted or refused by the types. */
interface PatternParamCase {
	readonly what: string
	readonly statement: string
	readonly verdict:
		| { readonly kind: "admitted" }
		| { readonly kind: "refused"; readonly why: string }
}

const admitted = { kind: "admitted" } as const

/** A read of the documents whose title holds a match of `pattern`, a term over the title. */
const readOver = (pattern: string): string =>
	`query(Docs).rule((r) => { const { id, title } = v(Doc, "d"); return r.match(Doc, { id, title }).where(Text.matches(title, ${pattern})).find({ id }) })`

const boxCases: ReadonlyArray<PatternParamCase> = [
	{
		what: "a read over a pattern its call states, whose params are the source alone",
		statement: `((q: ParamArg<ParamsOf<typeof read>>): { readonly q: string } => q)`,
		verdict: admitted
	},
	{
		what: "a call that states the source as a string",
		statement: `((): ParamArg<ParamsOf<typeof read>> => ({ q: "^[a-z]+$" }))`,
		verdict: admitted
	},
	{
		what: "a call that states the source as no string",
		statement: `((): ParamArg<ParamsOf<typeof read>> => ({ q: 1 }))`,
		verdict: { kind: "refused", why: "a pattern parameter's value is its source, a string" }
	},
	{
		what: "a call that states no source",
		statement: `((): ParamArg<ParamsOf<typeof read>> => ({}))`,
		verdict: {
			kind: "refused",
			why: "a pattern parameter's source is required, as a scalar parameter's is"
		}
	},
	{
		what: "flags of no match",
		statement: `Text.patternParam("p", "i")`,
		verdict: { kind: "refused", why: 'a match\'s flags are "u", "su", "iu" or "isu"' }
	},
	{
		what: "a pattern parameter compared as a text",
		statement: `query(Docs).rule((r) => { const { id, title } = v(Doc, "d"); return r.match(Doc, { id, title }).where(Logic.eq(title, Text.patternParam("p", "u"))).find({ id }) })`,
		verdict: {
			kind: "refused",
			why: "a pattern parameter is no term: only Text.matches' pattern takes it"
		}
	},
	{
		what: "a bind that passes the pattern parameter through under its flags",
		statement: `read.bind({ q: Text.patternParam("q", "isu") })`,
		verdict: admitted
	},
	{
		what: "a bind that passes a pattern parameter of other flags",
		statement: `read.bind({ q: Text.patternParam("q", "iu") })`,
		verdict: {
			kind: "refused",
			why: "a pattern parameter binds a pattern parameter of its own flags"
		}
	},
	{
		what: "a bind of a pattern parameter to a string",
		statement: `read.bind({ q: "^a" })`,
		verdict: {
			kind: "refused",
			why: "a pattern parameter binds a pattern parameter, never a literal"
		}
	},
	{
		what: "a call that states a relation parameter of patterns, each row's source a string",
		statement: `((): ParamArg<ParamsOf<typeof readSet>> => ({ filters: [{ pattern: "^a" }, { pattern: "b$" }] }))`,
		verdict: admitted
	},
	{
		what: "a call that states an empty relation parameter of patterns",
		statement: `((): ParamArg<ParamsOf<typeof readSet>> => ({ filters: [] }))`,
		verdict: admitted
	},
	{
		what: "a call that states a row of a relation parameter of patterns whose source is no string",
		statement: `((): ParamArg<ParamsOf<typeof readSet>> => ({ filters: [{ pattern: 1 }] }))`,
		verdict: { kind: "refused", why: "a pattern column's value is its source, a string" }
	},
	{
		what: "a pattern column of flags of no match",
		statement: `Text.patternColumn("i")`,
		verdict: { kind: "refused", why: 'a pattern column\'s flags are "u", "su", "iu" or "isu"' }
	},
	{
		what: "a read over a pattern of each flags",
		statement: readOver(`Text.patternParam("p", "isu")`),
		verdict: admitted
	}
]

/** The cells of patternParamBox, minted as a dictionary in its door (test/types/compute/pattern-param.dictionary.ts). */
export const patternParamBoxItems: Arr.NonEmptyReadonlyArray<PatternParamCase> = [
	defined(boxCases[0], "a case of the pattern-param box"),
	...Arr.drop(boxCases, 1)
]

/** A cell's directive, where the rule refuses it. */
const directiveOf = (c: PatternParamCase): ReadonlyArray<string> =>
	c.verdict.kind === "admitted" ? [] : [`// @ts-expect-error -- refused: ${c.verdict.why}`]

const caseBlock = (c: PatternParamCase, index: number): ReadonlyArray<string> => [
	`// ${c.what}`,
	...directiveOf(c),
	`export const c${index} = ${c.statement}`,
	""
]

/** The program's prelude (test/support/programs/pattern-param.ts). */
const prelude = await Effect.runPromise(preludeAt("test/support/programs/pattern-param.ts"))

/** Doc(id, title), keyed by id, and the reads every params cell reads: one over a pattern parameter, one over a relation parameter of patterns. */
const patternParamHeader = `export const Doc = relation("Doc", { id: Id, title: str.bytes(64) }, ["id"])
export const Docs = schema("Docs", [Doc], [])
export const read = ${readOver('Text.patternParam("q", "isu")')}
export const readSet = query(Docs).rule((r) => { const filters = r.relation("filters", { pattern: Text.patternColumn("isu") }); const { id, title } = v(Doc, "d"); const { pattern } = v(filters, "f"); return r.match(Doc, { id, title }).match(filters, { pattern }).where(Text.matches(title, pattern)).find({ id }) })
`

/** The program over a batch's cells, its imports read through its prelude as `entry` reaches it. */
export const patternParamProgram = (
	cells: Arr.NonEmptyReadonlyArray<PatternParamCase>,
	entry: Entry
): Program => [
	preludeModule(
		"index.ts",
		"// Generated by test/types/compute/pattern-param.ts: every way a read meets a pattern its call states.",
		preludeFrom(prelude, entry),
		[
			{ owner: batchOwned, lines: Str.split(patternParamHeader, "\n") },
			...Arr.map(cells, (c, at) => ({ owner: caseOwned(at), lines: caseBlock(c, at) }))
		]
	)
]
