import * as Result from "@bjornpagen/grizzle-text/base/result"
import { Array as Arr, Effect, String as Str } from "effect"
import { catchCompileError } from "#compiler/core/canonical.ts"
import type { Refused } from "#compiler/core/refusals.ts"
import {
	bit,
	bytea,
	closedId,
	date,
	exactInteger,
	exactMoney,
	int4,
	int8,
	money,
	numeric,
	range,
	sha256,
	tsvector,
	uuid,
	vector
} from "#compiler/public/fields.ts"
import { closed, fn, relation } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { fnBuilder } from "#compiler/schema/function.ts"
import { own } from "#compiler/schema/own.ts"
import { schemaBuilder, schemaDescOf } from "#compiler/schema/schema.ts"
import type { FunctionType } from "#compiler/types/schema/function.ts"
import { preludeAt, preludeFrom, preludeModule } from "#test/support/prelude.ts"
import { batchOwned, caseOwned, type Entry, type Program } from "#test/support/types/batch/batch.ts"

/**
 * The signatures program: a declared function of one argument of each kind of descriptor, a value of a base type, a
 * typmod's numeric, a closed id, a digest, a text of a pattern, a computed numeric's bound, an exact value, money,
 * bytes, a range, a set, a vector and a search document, each a statement under the directive the type-test batch
 * disarms exactly where ownership refuses the signature. The oracle is ownership: each function built by the builder's
 * core, which takes its signature untyped as a JavaScript caller passes it, in a level of its own, and owned as the
 * runtime owns it
 * (schema/function-own.ts signatureType, over the roster ir/desc.ts unsignedKinds).
 */

/** A cell: an argument's descriptor, its source and its value. */
interface SignatureCell {
	readonly what: string
	readonly source: string
	readonly descriptor: () => FunctionType
}

const Kind = closed.unordered("Kind", ["a", "b"])

/** The cells of signaturesBox, minted as a dictionary in its door (test/types/schema/signatures.dictionary.ts). */
export const signaturesBoxItems: Arr.NonEmptyReadonlyArray<SignatureCell> = [
	{ what: "an integer", source: "int4", descriptor: () => int4 },
	{ what: "a bigint", source: "int8", descriptor: () => int8 },
	{ what: "numeric of no typmod", source: "numeric", descriptor: () => numeric },
	{ what: "numeric of a typmod", source: "numeric(10, 2)", descriptor: () => numeric(10, 2) },
	{ what: "a uuid", source: "uuid", descriptor: () => uuid },
	{ what: "a date", source: "date", descriptor: () => date },
	{ what: "a digest", source: "sha256", descriptor: () => sha256 },
	{ what: "a closed id", source: "closedId(Kind)", descriptor: () => closedId(Kind) },
	{
		what: "a text",
		source: 'str.regex("^[a-z]*$", "u")',
		descriptor: () => str.regex("^[a-z]*$", "u")
	},
	{ what: "a pattern's text", source: "str.pattern", descriptor: () => str.pattern },
	{
		what: "a computed numeric's bound",
		source: "numeric.within(5, 2)",
		descriptor: () => numeric.within(5, 2)
	},
	{ what: "an exact integer", source: "exactInteger", descriptor: () => exactInteger },
	{ what: "exact money", source: "exactMoney", descriptor: () => exactMoney },
	{ what: "money", source: "money", descriptor: () => money },
	{ what: "bytes", source: "bytea", descriptor: () => bytea },
	{ what: "a range", source: "range(int4)", descriptor: () => range(int4) },
	{ what: "a set", source: "bit(Kind)", descriptor: () => bit(Kind) },
	{ what: "a vector", source: "vector(3)", descriptor: () => vector(3) },
	{
		what: "a search document",
		source: 'tsvector("english")',
		descriptor: () => tsvector("english")
	}
]

const signaturesHeader = `export const Kind = closed.unordered("Kind", ["a", "b"])
`

/** How the types refuse a signature ownership refuses. */
const refusal: Refused =
	"a declared function takes and returns values of a base type, a closed id, a digest, a domain or a refined text over one, or a variant: no serial, money, exact value, numeric.within bound, pattern, bytes, set, range, vector or search document"

const T = relation("T", { id: int4 }, ["id"])

/** Ownership's verdict on a cell: the function of one argument of its descriptor owned, or refused. */
const ownershipAdmits = (cell: SignatureCell): boolean => {
	const owned = Result.flatMap(
		catchCompileError(() => {
			const f = fnBuilder(
				"sig",
				{
					calls: [],
					args: { x: cell.descriptor() },
					returns: int4,
					volatility: "immutable",
					nullInput: "called",
					language: "sql",
					body: fn.body`SELECT 1`
				},
				[]
			)
			return schemaDescOf(schemaBuilder("Signatures", [T, Kind, f], [], []))
		}),
		(desc) => (desc === undefined ? Result.err(undefined) : own(desc))
	)
	return owned.ok
}

const caseBlock = (cell: SignatureCell, index: number): ReadonlyArray<string> => [
	`// a function of ${cell.what}`,
	...(ownershipAdmits(cell) ? [] : [`// @ts-expect-error -- refusal: ${refusal}`]),
	`export const c${index} = fn("sig${index}", { calls: [], args: { x: ${cell.source} }, returns: int4, volatility: "immutable", nullInput: "called", language: "sql", body: fn.body\`SELECT 1\` })`,
	""
]

/** The program's prelude (test/support/programs/signatures.ts). */
const prelude = await Effect.runPromise(preludeAt("test/support/programs/signatures.ts"))

/** The program over a batch's cells, its imports read through its prelude as `entry` reaches it. */
export const signaturesProgram = (
	cells: Arr.NonEmptyReadonlyArray<SignatureCell>,
	entry: Entry
): Program => [
	preludeModule(
		"index.ts",
		"// Generated by test/types/schema/signatures.ts: a declared function of one argument of each kind of descriptor.",
		preludeFrom(prelude, entry),
		[
			{ owner: batchOwned, lines: Str.split(signaturesHeader, "\n") },
			...Arr.map(cells, (c, at) => ({ owner: caseOwned(at), lines: caseBlock(c, at) }))
		]
	)
]
