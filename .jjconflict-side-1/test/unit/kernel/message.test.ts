/**
 * What a failure report says of the error a property ended with (test/support/message.ts): a CompileError by its
 * reason, location and sentence, a collision's other location and an artifact's path, wherever it was found; a tagged failure or defect by its tag and every field, down
 * the chain of its causes and through its fields; and an end that is no Error, or an Error of no message, by what it
 * is.
 *
 * Oracle: the specification of a report, each fact it must state, checked as text the report contains: the drawn
 * words are four to ten lowercase letters, which no fixed text of a report holds in that form by chance alone.
 *
 * Features: a prose refusal, a collision and a malformed artifact, found within a value; a cause that is tagged,
 * fieldless, a plain Error or none, in the chain or in a field; an end that is undefined, a text, an object or an Error
 * of no message.
 */

import { containsText } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import { compileReasonText, within } from "#compiler/core/errors.ts"
import { formatLoc, formatPath } from "#compiler/core/loc.ts"
import { refusalLoc } from "#test/support/assert.ts"
import { messageOf } from "#test/support/message.ts"
import {
	type CompileErrorFeature,
	compileErrorOf,
	compileErrorSpace,
	type EndFeature,
	endSituations,
	endSpace,
	innerOf,
	innerStated,
	Statement,
	type TaggedFeature,
	taggedSpace
} from "#test/unit/kernel/message.fixtures.ts"

/**
 * A failure's message states a CompileError by its reason, location and sentence, a collision's other location and an
 * artifact's path.
 *
 * @limitKind derived
 * @derivation floor 20, a quarter of 80, its suite's count before the conversion (unit/kernel/compile-error-message,
 *   Vitest at grizzle 4ca3036a)
 */
export const aFailuresMessageStatesACompileErrorByItsReasonLocationAndSentenceACollisionsOtherLocationAndAnArtifactsPath =
	property.explore(compileErrorSpace, {
		needs: {},
		check: (_, c: Case<CompileErrorFeature>) => (k) =>
			Effect.sync(() => {
				c.note(k.kind)
				const made = compileErrorOf(k)
				const error = Arr.isReadonlyArrayNonEmpty(k.within) ? within(made, k.within) : made
				if (Arr.isReadonlyArrayNonEmpty(k.within)) {
					c.note("found within a value")
				}
				const stated = messageOf(error)
				const reason = error.reason
				containsText(stated, reason._tag, "the message states the reason")
				containsText(stated, compileReasonText(reason), "the message states the sentence")
				if (reason._tag === "MalformedArtifact") {
					containsText(stated, reason.artifact, "the message states the artifact")
					if (Arr.isReadonlyArrayNonEmpty(reason.at)) {
						containsText(stated, formatPath(reason.at), "the message states the path")
					}
					return
				}
				containsText(stated, formatLoc(refusalLoc(error)), "the message states the location")
				if (reason._tag === "IdentifierCollision") {
					containsText(stated, formatLoc(reason.other), "the message states the other location")
				}
			}),
		oracle: {
			kind: "specification",
			name: "the reason's tag, its location formatted, its sentence (compileReasonText) and a collision's other location, each in the report"
		},
		budget: { floor: 20 },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/core/errors.ts",
				original: `\t\t\treturn \`\${reason._tag} in the \${at.reason.artifact}\${at.reason.at.length === 0 ? "" : \` at \${formatPath(at.reason.at)}\`}: \${compileReasonText(reason)}\``,
				replacement: `\t\t\treturn \`\${reason._tag} in the \${at.reason.artifact}\${at.reason.at.length === 0 ? \` at \${formatPath(at.reason.at)}\` : ""}: \${compileReasonText(reason)}\``,
				why: `Operator mutant (arm-swap) at packages/engine/src/core/errors.ts in compileErrorMessage: \`reason.at.length === 0 ? "" : \` at \${formatPath(reason.at)}\`\` becomes \`reason.at.length === 0 ? \` at \${formatPath(reason.at)}\` : ""\`; the property fails (lane CATCH, grizzle 0baff5d6).`
			}
		]
	})

/**
 * A failure's message states a tagged failure by its tag and every field, down the chain of its causes and through its
 * fields.
 *
 * @limitKind derived
 * @derivation floor 20, a quarter of 80, its suite's count before the conversion (unit/kernel/tagged-message, Vitest at
 *   grizzle 4ca3036a)
 */
export const aFailuresMessageStatesATaggedFailureByItsTagAndEveryFieldDownTheChainOfItsCausesAndThroughItsFields =
	property.explore(taggedSpace, {
		needs: {},
		check: (_, c: Case<TaggedFeature>) => (k) =>
			Effect.sync(() => {
				const inner = innerOf(k.inner)
				const failure = new Statement({
					stage: k.stage,
					file: k.file,
					line: k.line,
					cause: k.at === "the chain" ? inner : undefined,
					raised: { cause: k.at === "a field" ? inner : undefined }
				})
				c.note(`caused: ${k.inner.kind}`)
				if (inner !== undefined) {
					c.note(`inner in ${k.at}`)
				}
				const stated = messageOf(failure)
				containsText(stated, "Statement", "the message states the tag")
				containsText(stated, k.stage, "the message states the stage")
				containsText(stated, k.file, "the message states the file")
				containsText(stated, `${k.line}`, "the message states the line")
				for (const text of innerStated(k.inner)) {
					containsText(stated, text, `the message states ${text}`)
				}
			}),
		oracle: {
			kind: "specification",
			name: "the tag, every field and every cause's facts, each in the report"
		},
		budget: { floor: 20 },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/core/errors.ts",
				original: "\tvalue instanceof CompileError",
				replacement: "\tError.isError(value)",
				why: "Operator mutant (widening) in isCompileError: `value instanceof CompileError` becomes `Error.isError(value)`, any Error taken for a CompileError; the property fails."
			}
		]
	})

/**
 * A failure's message states an end that is no Error, or an Error of no message, by what it is: an Error that forges
 * CompileError's tag among them, which isCompileError does not take for one (neon-r2 repr-errors#8).
 *
 * @limitKind derived
 * @owner test/unit/kernel/message.test.ts's property, its search
 * @unit cases: the floor stream's and the steered phase's most; the rotating stream runs to its bound
 * @scope one run of the property, on any run seed: its floor, its steered phase and its rotating stream
 * @derivation floor 15, a quarter of 60, its suite's count before the conversion (unit/kernel/no-error-message, Vitest
 *   at grizzle 4ca3036a); steered, one case per situation: each steered case reaches the situation its turn aims at by
 *   construction (message.fixtures.ts endSpace, an end of the kind), and the runner's turns aim a window's cases at
 *   distinct pending situations (the toolchain's features.ts Turns), so no situation is pending after as many steered
 *   cases as there are situations
 */
export const aFailuresMessageStatesAnEndThatIsNoErrorOrAnErrorOfNoMessageByWhatItIs =
	property.explore(endSpace, {
		needs: {},
		situations: endSituations satisfies ReadonlyArray<Reached<EndFeature>>,
		check: (_, c: Case<EndFeature>) => (end) =>
			Effect.sync(() => {
				c.note(`ended with ${end.kind}`)
				switch (end.kind) {
					case "undefined":
						containsText(messageOf(undefined), "undefined")
						return
					case "text":
					case "object":
						containsText(messageOf(end.value), Formatter.format(end.value))
						return
					case "empty Error":
						containsText(messageOf(Object.assign(new Error(), { code: end.code })), end.code)
						return
					case "forged CompileError":
						containsText(
							messageOf(Object.assign(new Error(), { _tag: "CompileError", code: end.code })),
							end.code,
							"an Error that only forges CompileError's tag is stated by its fields, as the Error it is"
						)
						return
				}
			}),
		oracle: { kind: "specification", name: "the end's own formatting, in the report" },
		budget: { floor: 15, steered: endSituations.length },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/core/errors.ts",
				original: "\tvalue instanceof CompileError",
				replacement: '\tError.isError(value) && "_tag" in value && value._tag === "CompileError"',
				why: "isCompileError tells a CompileError by its tag again, so an Error that forges the tag with no reason narrows to one, and its report states an empty message where its fields are (neon-r2 repr-errors#8)."
			},
			{
				file: "packages/engine/src/core/errors.ts",
				original: "\tvalue instanceof CompileError",
				replacement: "\ttrue",
				why: "Operator mutant (boolean-return) in isCompileError: `value instanceof CompileError` becomes `true`; the property fails."
			}
		]
	})
