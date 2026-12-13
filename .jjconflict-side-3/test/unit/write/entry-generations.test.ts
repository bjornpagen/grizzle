/**
 * A query entry over a relation whose primary key holds a key generation (ir/law.ts FieldWriting keyGenerated), an
 * explicit SHA-256 digest of a text: the host fills the generation from a fact's fields before any key is compared
 * (write/frontend/entry.ts entryFacts), so an entry is declared exactly where its head holds the generation and every
 * field it reads, under any names the head gives them, and its insert then compiles with no PostgreSQL; an entry whose
 * head leaves the generation out, or leaves out a field it reads, fixing that field to a claim or a literal, is refused
 * when its role is declared, as `generationOutsideHead` naming the generation (schema/entry.ts).
 *
 * The box, exhausted: Draft(board, text, by) keyed (board, draft), draft = sha256(text), or note = sha256(by), keyed
 * (board, note), each entry fixing `by` to the session's subject or to a literal; its head holding the generation and
 * the text, renamed or not, or leaving the generation out.
 *
 * Oracle: the specification above, per case.
 *
 * Features: declared and compiled, under the target's names and renamed; refused for a generation outside the head,
 * and for one reading a field fixed to a claim and to a literal.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, Formatter, Result } from "effect"
import { CompileError } from "#compiler/core/errors.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { Crypto } from "#compiler/public/compute.ts"
import { generated, int4, sha256 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { context, login, relation, role, schema } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { workload } from "#compiler/public/workload.ts"
import { changeLoginOrRefused } from "#test/support/change-login.ts"

const Subject = str.regex("^u_[a-z]{1,8}$")
const Session = context.claims("Session", { sub: Subject })

/** A draft keyed by its board and its text's digest. */
const Draft = relation.generated(
	"Draft",
	{ board: int4, text: str.regex("[^ ]"), by: Subject },
	["board", "draft"],
	(row) => ({ draft: generated(sha256, Crypto.sha256(row.text)) })
)

/** A note keyed by its board and its writer's digest: a generation reading the field an entry fixes. */
const Note = relation.generated(
	"Note",
	{ board: int4, text: str.regex("[^ ]"), by: Subject },
	["board", "note"],
	(row) => ({ note: generated(sha256, Crypto.sha256(row.by)) })
)

const base = schema("entrygenerations", [Draft, Note], [])

/** An entry's shape: what its head holds, and what fixes `by`. */
type Shape =
	| "the generation and its reads"
	| "the generation and its reads, renamed"
	| "its reads, not the generation"
	| "the generation, its read fixed to a claim"
	| "the generation, its read fixed to a literal"

type Feature = `declared: ${Shape}` | `refused: ${Shape}`

const shapes = [
	"the generation and its reads",
	"the generation and its reads, renamed",
	"its reads, not the generation",
	"the generation, its read fixed to a claim",
	"the generation, its read fixed to a literal"
] as const satisfies ReadonlyArray<Shape>

/** The entry of `shape` over `base`. */
const entryOf = (shape: Shape) => {
	switch (shape) {
		case "the generation and its reads":
			return query(base).rule((r) => {
				const { board, draft, text, by } = v(Draft, "d")
				return r
					.match(Draft, { board, draft, text, by })
					.match(Session, { sub: by })
					.find({ board, draft, text })
			})
		case "the generation and its reads, renamed":
			return query(base).rule((r) => {
				const { board, draft, text, by } = v(Draft, "d")
				return r
					.match(Draft, { board, draft, text, by })
					.match(Session, { sub: by })
					.find({ shelf: board, digest: draft, words: text })
			})
		case "its reads, not the generation":
			return query(base).rule((r) => {
				const { board, draft, text, by } = v(Draft, "d")
				return r
					.match(Draft, { board, draft, text, by })
					.match(Session, { sub: by })
					.find({ board, text })
			})
		case "the generation, its read fixed to a claim":
			return query(base).rule((r) => {
				const { board, note, text, by } = v(Note, "n")
				return r
					.match(Note, { board, note, text, by })
					.match(Session, { sub: by })
					.find({ board, note, text })
			})
		case "the generation, its read fixed to a literal":
			return query(base).rule((r) => {
				const { board, note, text } = v(Note, "n")
				return r.match(Note, { board, note, text, by: "u_ann" }).find({ board, note, text })
			})
	}
}

/** The field a refused shape's reason names: the generation it leaves out or whose read it fixes. */
const refusedAt = (shape: Shape): string | undefined => {
	switch (shape) {
		case "the generation and its reads":
		case "the generation and its reads, renamed":
			return undefined
		case "its reads, not the generation":
			return "draft"
		case "the generation, its read fixed to a claim":
		case "the generation, its read fixed to a literal":
			return "note"
	}
}

/** A query entry writes a relation keyed by a key generation exactly where its head holds the generation and every field it reads, under any names. */
export const aQueryEntryWritesARelationKeyedByAKeyGenerationExactlyWhereItsHeadHoldsTheGenerationAndEveryFieldItReads =
	property.exhaust(
		finite((source) => source.draw(element(shapes))),
		{
			needs: {},
			situations: [
				"declared: the generation and its reads",
				"declared: the generation and its reads, renamed",
				"refused: its reads, not the generation",
				"refused: the generation, its read fixed to a claim",
				"refused: the generation, its read fixed to a literal"
			] satisfies ReadonlyArray<Reached<Feature>>,
			check: (_, c: Case<Feature>) => (shape) =>
				Effect.sync(() => {
					const declared = Result.try({
						try: () =>
							role(
								base,
								"author",
								{ Mine: entryOf(shape) },
								{ writes: { Mine: "insert" }, contexts: [Session], scope: {} }
							),
						catch: (e) => e
					})
					const field = refusedAt(shape)
					if (field !== undefined) {
						assert.ok(Result.isFailure(declared), `${shape} was declared`)
						const refusal = declared.failure
						assert.ok(refusal instanceof CompileError, `${shape}: ${String(refusal)}`)
						assert.deepEqual(
							refusal.reason._tag === "RoleRefused" ? refusal.reason.rule : refusal.reason,
							{
								kind: "writeUnwritable",
								entry: "Mine",
								why: { kind: "generationOutsideHead", field }
							},
							`${shape}: the refusal names the generation`
						)
						c.note(`refused: ${shape}`)
						return
					}
					assert.ok(
						Result.isSuccess(declared),
						`${shape} was refused: ${Formatter.format(declared)}`
					)
					const author = declared.success
					const planned = changeLoginOrRefused(
						login(base, "app", [author], {
							connections: 10,
							sla: { millis: 600_000 },
							workload: [
								workload(author, {
									add: ChangeSet.empty(author).insert(author.relations.Mine, [])
								})
							]
						})
					)
					assert.ok(planned.ok, `${shape}: its insert compiles`)
					c.note(`declared: ${shape}`)
				}),
			oracle: {
				kind: "specification",
				name: "an entry over a key generation is declared exactly where its head holds the generation and its reads"
			},
			box: "Draft keyed by sha256(text) and Note keyed by sha256(by), each entry fixing by to the session's subject or a literal, its head holding the generation and its reads, renamed or not, or leaving the generation out",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/schema/entry.ts",
					original: "\tif (unheldGeneration !== undefined) {\n",
					replacement: "\tif (false) {\n",
					why: "Every entry over a key generation is declared, so an entry leaving the generation out, or fixing a field it reads, is declared where the rule refuses it."
				}
			]
		}
	)
