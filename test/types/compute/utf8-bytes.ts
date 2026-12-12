import { defined } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect, String as Str } from "effect"
import { preludeAt, preludeFrom, preludeModule } from "#test/support/prelude.ts"
import { batchOwned, caseOwned, type Entry, type Program } from "#test/support/types/batch/batch.ts"

/**
 * The utf8-bytes program: every way a read meets Bytes.utf8Text and the bytes it reads, and Bytes.fromBase64 the text
 * it reads, under the directive the type-test
 * batch disarms exactly where the rule refuses it. The rule, the oracle: Bytes.utf8Text reads a term of a bytea.utf8(n)
 * field alone, whose domain is Utf8Bytes (types/fields/field.ts Utf8ByteaField), and yields text, which Text.matches
 * takes; a plain bytea's term, or a bytea.within(n)'s, is no UTF-8 and is refused, and no bytes term is a match's
 * subject. Crypto.sha256 reads every bytes term, UTF-8 ones among them. Each statement is a cell of the box.
 */

/** A cell: what it states, its statement, and the rule's verdict, admitted or refused by the types. */
interface Utf8BytesCase {
	readonly what: string
	readonly statement: string
	readonly verdict:
		| { readonly kind: "admitted" }
		| { readonly kind: "refused"; readonly why: string }
		| { readonly kind: "refusal"; readonly message: string }
}

const admitted = { kind: "admitted" } as const

/** The refusal the types name for a bytes term where an operation reads it (types/fields/field.ts NotStoredOnly). */
const storedOnly = {
	kind: "refusal",
	message:
		"bytea is stored only, written and read back whole: no key, rule, computation, parameter or filter reads them"
} as const

/** A read of the documents for which `where`, a predicate over the row's fields, holds. */
const readWhere = (where: string): string =>
	`query(Docs).rule((r) => { const { id, body, raw, capped } = v(Doc, "d"); return r.match(Doc, { id, body, raw, capped }).where(${where}).find({ id }) })`

const boxCases: ReadonlyArray<Utf8BytesCase> = [
	{
		what: "a match of the text a UTF-8 field's bytes spell, by a pattern its call states",
		statement: readWhere(`Text.matches(Bytes.utf8Text(body), Text.patternParam("q", "isu"))`),
		verdict: admitted
	},
	{
		what: "the text of a plain bytea's bytes",
		statement: readWhere(`Text.matches(Bytes.utf8Text(raw), Text.patternParam("q", "isu"))`),
		verdict: {
			kind: "refused",
			why: "a plain bytea is no UTF-8: Bytes.utf8Text reads Utf8Bytes alone"
		}
	},
	{
		what: "the text of a bytea.within(n)'s bytes",
		statement: readWhere(`Text.matches(Bytes.utf8Text(capped), Text.patternParam("q", "isu"))`),
		verdict: {
			kind: "refused",
			why: "a bounded bytea is no UTF-8: Bytes.utf8Text reads Utf8Bytes alone"
		}
	},
	{
		what: "a match whose subject is a plain bytea",
		statement: readWhere(`Text.matches(raw, Text.patternParam("q", "isu"))`),
		verdict: storedOnly
	},
	{
		what: "a match whose subject is a UTF-8 field's bytes, not their text",
		statement: readWhere(`Text.matches(body, Text.patternParam("q", "isu"))`),
		verdict: storedOnly
	},
	{
		what: "the digest of a UTF-8 field's bytes",
		statement: readWhere(`Logic.eq(Crypto.sha256(body), Crypto.sha256(raw))`),
		verdict: admitted
	},
	{
		what: "the digest of the bytes a base64 parameter names",
		statement: `Crypto.sha256(Bytes.fromBase64(param("sent", str.matches(base64Text))))`,
		verdict: admitted
	},
	{
		what: "the bytes of an integer parameter as base64",
		statement: `Bytes.fromBase64(param("n", int4))`,
		verdict: { kind: "refused", why: "base64 is a text: Bytes.fromBase64 reads a text term" }
	},
	{
		what: "a match whose subject is the bytes a base64 parameter names",
		statement: `Text.matches(Bytes.fromBase64(param("sent", str.matches(base64Text))), Text.pattern("^a$"))`,
		verdict: storedOnly
	}
]

/** The cells of utf8BytesBox, minted as a dictionary in its door (test/types/compute/utf8-bytes.dictionary.ts). */
export const utf8BytesBoxItems: Arr.NonEmptyReadonlyArray<Utf8BytesCase> = [
	defined(boxCases[0], "a case of the utf8-bytes box"),
	...Arr.drop(boxCases, 1)
]

/** A cell's directive, where the rule refuses it: by the refusal the types name, or by its reason. */
const directiveOf = (c: Utf8BytesCase): ReadonlyArray<string> => {
	switch (c.verdict.kind) {
		case "admitted":
			return []
		case "refused":
			return [`// @ts-expect-error -- refused: ${c.verdict.why}`]
		case "refusal":
			return [`// @ts-expect-error -- refusal: ${c.verdict.message}`]
	}
}

const caseBlock = (c: Utf8BytesCase, index: number): ReadonlyArray<string> => [
	`// ${c.what}`,
	...directiveOf(c),
	`export const c${index} = ${c.statement}`,
	""
]

/** The program's prelude (test/support/programs/utf8-bytes.ts). */
const prelude = await Effect.runPromise(preludeAt("test/support/programs/utf8-bytes.ts"))

/** Doc(id, body, raw, capped), keyed by id: UTF-8 bytes, a plain bytea and a bounded one. */
const utf8BytesHeader = `export const Doc = relation("Doc", { id: Id, body: bytea.utf8(1024), raw: bytea, capped: bytea.within(64) }, ["id"])
export const Docs = schema("Docs", [Doc], [])
`

/** The program over a batch's cells, its imports read through its prelude as `entry` reaches it. */
export const utf8BytesProgram = (
	cells: Arr.NonEmptyReadonlyArray<Utf8BytesCase>,
	entry: Entry
): Program => [
	preludeModule(
		"index.ts",
		"// Generated by test/types/compute/utf8-bytes.ts: every way a read meets Bytes.utf8Text.",
		preludeFrom(prelude, entry),
		[
			{ owner: batchOwned, lines: Str.split(utf8BytesHeader, "\n") },
			...Arr.map(cells, (c, at) => ({ owner: caseOwned(at), lines: caseBlock(c, at) }))
		]
	)
]
