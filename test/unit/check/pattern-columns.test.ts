/**
 * A pattern a call states is read only as a match's pattern (Text.patternColumn, Text.patternParam): a relation
 * parameter's pattern column bound to a variable another match binds (a join), compared with a text, projected in a
 * head, or declared as a stored relation's field is refused, and the column read as a match's pattern compiles, so its
 * admitted ARE never leaks as text and no join or comparison reads it.
 *
 * The box, exhausted: each use. Oracle: specification, a call pattern's one capability (ir/scalar.ts callPatternType:
 * patternMatch, no equality) and its leaf reads' refusal outside a match's pattern (scalar/compute/typing.ts
 * callPatternRefused). Kills: a stored relation's pattern column admitted (the schema compiles), and the refusal of its
 * leaf reads dropped (the comparison and the head compile). A join meets the column's type, a call pattern's, which no
 * title's type is and which has no equality.
 */

import * as Result from "@bjornpagen/grizzle-text/base/result"
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { catchCompileError } from "#compiler/core/canonical.ts"
import { Text } from "#compiler/public/compute.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { logicValue } from "#compiler/query/build/logic.ts"
import { queryOver, varsOver } from "#compiler/query/build/query.ts"
import type { RuleValue } from "#compiler/query/build/rule.ts"
import { computeCore } from "#compiler/scalar/compute/builders.ts"
import { compileTemplate, testCompile } from "#test/support/compile.ts"
import { Id } from "#test/support/ids.ts"

const Title = str.bytes(64)
const Doc = relation("Doc", { id: Id, title: Title }, ["id"])
const Docs = schema("Docs", [Doc], [])

/** Each use of a pattern column a case states, and whether it compiles. */
const uses = [
	"read as a match's pattern",
	"joined to a title",
	"joined to another row's pattern",
	"compared with a title",
	"projected in a head",
	"declared as a stored field"
] as const
type Use = (typeof uses)[number]

/** The query of a use; a stored field's is a schema that declares one, made where the case runs. */
const queryOf = (use: Exclude<Use, "declared as a stored field">) =>
	queryOver(Docs).rule((r: RuleValue) => {
		const filters = r.relation("filters", { key: Title, pattern: Text.patternColumn("isu") })
		const { id, title } = varsOver(Doc, "doc")
		const { pattern } = varsOver(filters, "filter")
		switch (use) {
			case "read as a match's pattern":
				return r
					.match(Doc, { id, title })
					.match(filters, { pattern })
					.where(computeCore.matches(title, pattern))
					.find({ id })
			case "joined to a title":
				return r.match(Doc, { id, title }).match(filters, { pattern: title }).find({ id })
			case "joined to another row's pattern": {
				const { key } = varsOver(filters, "other")
				return r
					.match(Doc, { id, title })
					.match(filters, { pattern })
					.match(filters, { key, pattern })
					.where(computeCore.matches(title, pattern))
					.find({ id, key })
			}
			case "compared with a title":
				return r
					.match(Doc, { id, title })
					.match(filters, { pattern })
					.where(logicValue.eq(title, pattern))
					.find({ id })
			case "projected in a head":
				return r.match(Doc, { id, title }).match(filters, { pattern }).find({ id, pattern })
		}
	})

/** A relation declaring a pattern column as a stored field, and its schema. */
const Held = relation("Held", { id: Id, pattern: Text.patternColumn("isu") }, ["id"])
const Stored = schema("Stored", [Held], [])

/** A read of the stored relation's key, compiled over its schema, which parsing refuses. */
const storedRead = queryOver(Stored).rule((r: RuleValue) => {
	const { id } = varsOver(Held, "held")
	return r.match(Held, { id }).find({ id })
})

/** Whether a use compiles: its program, or a read over the schema declaring it; a refusal building the read is its own. */
const compiles = (use: Use): boolean =>
	Result.flatMap(
		catchCompileError(() => (use === "declared as a stored field" ? storedRead : queryOf(use))),
		(query) =>
			compileTemplate(query, use === "declared as a stored field" ? Stored : Docs, testCompile)
	).ok

/** A pattern column compiles as a match's pattern alone. */
export const aPatternColumnCompilesAsAMatchsPatternAlone = property.exhaust(
	finite((source): Use => source.draw(element(uses))),
	{
		needs: {},
		situations: [...uses] satisfies ReadonlyArray<Reached<Use>>,
		check: (_, k: Case<Use>) => (use) =>
			Effect.sync(() => {
				k.note(use)
				assert.equal(compiles(use), use === "read as a match's pattern", use)
			}),
		oracle: {
			kind: "specification",
			name: "a call pattern's one capability, patternMatch, and its leaf reads refused outside a match's pattern"
		},
		box: "each use of a relation parameter's pattern column: a match's pattern, a join to a title and to another row's pattern, a comparison, a head, a stored field",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/ir/scalar.ts",
				original: 'const callPatternCapabilities: CapabilitySet = capabilitySet(["patternMatch"])',
				replacement:
					'const callPatternCapabilities: CapabilitySet = capabilitySet(["patternMatch", "equality"])',
				why: "A pattern column has equality, so two rows' patterns joined by one variable compile, comparing the AREs as text."
			},
			{
				file: "packages/engine/src/schema/own.ts",
				original:
					'\t\t\t\tif (d.kind === "callPattern") {\n\t\t\t\t\trefuseSchema(locOf(field), { kind: "patternColumnField" })\n',
				replacement:
					'\t\t\t\tif (d.kind === "callPattern" && false) {\n\t\t\t\t\trefuseSchema(locOf(field), { kind: "patternColumnField" })\n',
				why: "A stored relation declares a pattern column as a field, a column of call patterns no call states, which a write would store as text."
			},

			{
				file: "packages/engine/src/scalar/compute/typing.ts",
				original: "\tcallPatternFlags(leaf.nominal) === undefined\n\t\t? leaf\n",
				replacement: "\ttrue\n\t\t? leaf\n",
				why: "A pattern column's leaf is read anywhere, so a comparison with a title and a head projecting it compile, the ARE leaking as text."
			}
		]
	}
)
