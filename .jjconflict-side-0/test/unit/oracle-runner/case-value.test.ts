/**
 * A case's literal parses to the value it binds (runner.ts caseValue) where the case's values enter a harness: every
 * literal kind but a pattern is the value itself, and a pattern, which only a match reads, is refused as PatternInCase
 * naming its spelling, so no value past the boundary is one and inputText has no pattern to refuse.
 *
 * The property explores literals of every kind the IR literal property draws (test/unit/ir/scalar.fixtures.ts
 * literalArms), a pattern among them. The oracle is the literal's kind: a pattern is refused with its spelling, every
 * other literal comes back as itself. Features: a value bound, a pattern refused.
 */
import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { oneOf } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Result } from "effect"
import { caseValue } from "#test/support/oracle/runner.ts"
import { drawnKinds, literalArms } from "#test/unit/ir/scalar.fixtures.ts"

/** What a literal parsed to: the value it binds, or a pattern's refusal. */
type Parsed = "a value bound" | "a pattern refused"

/** A case's literal parses to itself as the value it binds, and a pattern is refused naming its spelling. */
export const aCasesLiteralParsesToItselfAsTheValueItBindsAndAPatternIsRefusedNamingItsSpelling =
	property.explore(oneOf(Arr.map(drawnKinds, (kind) => literalArms[kind])), {
		needs: {},
		situations: ["a value bound", "a pattern refused"] satisfies ReadonlyArray<Reached<Parsed>>,
		check: (_, c: Case<Parsed>) => (literal) =>
			Effect.sync(() => {
				const parsed = caseValue(literal)
				if (literal.kind === "pattern") {
					c.note("a pattern refused")
					if (Result.isSuccess(parsed)) {
						return assert.fail("a pattern parsed as a case's value")
					}
					assert.equal(parsed.failure.pattern, literal.value.spelling)
					return
				}
				c.note("a value bound")
				if (Result.isFailure(parsed)) {
					return assert.fail(`a ${literal.kind} literal refused: ${parsed.failure.message}`)
				}
				assert.equal(parsed.success, literal)
			}),
		oracle: {
			kind: "specification",
			name: "the literal's kind: a pattern refused, any other the value itself"
		},
		kept: [],
		kills: [
			{
				file: "test/support/oracle/runner.ts",
				original: "\t\t? Result.fail(new PatternInCase({ pattern: literal.value.spelling }))\n",
				replacement: '\t\t? Result.succeed({ kind: "text", value: literal.value.spelling })\n',
				why: "A pattern parsed as a case's value, the text of its spelling, as every literal was before this property."
			}
		]
	})
