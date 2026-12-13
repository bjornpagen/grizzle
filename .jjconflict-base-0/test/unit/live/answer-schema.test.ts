/**
 * One call's whole answer, a read's rows or a write's outcome, is admitted by its program's answer schema
 * (live/shape.ts answerSchema), the schema a tool's output is described by, and the same answer with any member beside
 * its own is refused.
 *
 * Property: over drawn answers of every shape (a live read's and an answered read's rows, none to three of an int4 key
 * and a text; a write's outcome, accepted with its relation's counts or unchanged, each reading back an id), each
 * encoded by the member's slot encoders (live/codec.ts slotEncoders), the ones its events are framed by, and read back
 * through its JSON text, the answer schema admits it under JSON Schema 2020-12, and refuses it with one member more.
 * Oracle: the slot encoders, a second implementation of every slot's spelling, judged by an outside JSON Schema
 * validator (test/support/openapi/validator.ts).
 *
 * Features: every shape, an empty read and an unchanged write.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import type { Shape } from "#compiler/live/events.ts"
import { schemaAdmits } from "#test/support/openapi/validator.ts"
import { answerCaseGen, caseSchema } from "#test/unit/live/answer-schema.fixtures.ts"

type AnswerFeature = Shape | "an empty read" | "an unchanged write"

/** Every shape's whole answer is admitted by its answer schema, and refused with a member beside its own. */
export const everyWholeAnswerIsAdmittedByItsAnswerSchemaAndRefusedWithAMemberMore =
	property.explore(answerCaseGen, {
		needs: {},
		situations: [
			"list",
			"answeredList",
			"write",
			"an empty read",
			"an unchanged write"
		] satisfies ReadonlyArray<Reached<AnswerFeature>>,
		check: (_, c: Case<AnswerFeature>) => (drawn) =>
			Effect.gen(function* () {
				const schema = caseSchema(drawn)
				assert.equal(schema["type"], "object", "the answer schema's root is an object")
				const admitted = yield* schemaAdmits(schema, drawn.answer, 0)
				assert.ok(admitted, "the answer schema admits the encoded answer")
				const widened = yield* schemaAdmits(schema, { ...drawn.answer, beside: null }, 0)
				assert.ok(!widened, "the answer schema refuses the answer with one member more")
				c.note(drawn.shape)
				if (drawn.drawn === "no rows") {
					c.note("an empty read")
				}
				if (drawn.drawn === "unchanged") {
					c.note("an unchanged write")
				}
			}),
		oracle: {
			kind: "second-implementation",
			name: "the member's slot encoders (live/codec.ts slotEncoders), judged by an outside JSON Schema validator"
		},
		budget: { floor: 100, steered: 0 },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/live/shape.ts",
				original:
					'\t\t\treturn closedObject([["rows", { type: "array", items: recordSchema(member.record, leaf) }]])',
				replacement: '\t\t\treturn closedObject([["rows", recordSchema(member.record, leaf)]])',
				why: "A read's answer schema states one row where the answer holds a list of them."
			},
			{
				file: "packages/engine/src/live/shape.ts",
				original: '\t\t\treturn closedObject([["outcome", outcomeSchema(member.outcome, leaf)]])',
				replacement:
					'\t\t\treturn closedObject([["outcome", recordSchema(member.outcome.reads, leaf)]])',
				why: "A write's answer schema states its read-backs alone, not the outcome that holds them."
			},
			{
				file: "packages/engine/src/live/shape.ts",
				original:
					"\trequired: properties.map(([name]) => name),\n\tadditionalProperties: false\n})",
				replacement: "\trequired: properties.map(([name]) => name)\n})",
				why: "An answer schema admits members beside its own."
			}
		]
	})
