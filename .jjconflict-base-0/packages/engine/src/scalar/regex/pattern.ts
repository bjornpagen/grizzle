import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import type { MatchFlags } from "@bjornpagen/grizzle-text/regex/parse"
import { builtMark, type Made } from "#compiler/core/phantom.ts"
import type { PatternTyping } from "#compiler/ir/desc.ts"
import { admitSpelling, type PatternValue } from "#compiler/ir/pattern.ts"
import { type TextBytes, unboundedBytes } from "#compiler/ir/scalar.ts"
import { formBytes, formSource, type LexicalTarget } from "#compiler/scalar/lexical.ts"
import type { MatchAdmission } from "#compiler/scalar/regex/admit.ts"

/**
 * A Text.matches pattern: its source, in grizzle's pattern grammar under the flags "u", admitted where the pattern
 * was made, inside PostgreSQL's regex compile space (admit.ts admitMatch), the empty language among them, its pattern
 * value, its language's key beside that source, which a description holds as the match's literal, and the byte bound
 * its members lie within beside the language: unbounded for a pattern Text.pattern or Xml.pattern makes, and a lexical
 * form's own (scalar/lexical.ts formBytes), so a match of numericText is a decimal text within its bytes, as a field of
 * it, str.matches(numericText), is. Its doors are its admission (Pattern.admitted, which Text.pattern opens) and grizzle's
 * own lexical forms (Pattern.ofForm), so a Text.matches over a Pattern reads its value and admits nothing again.
 */
export class Pattern<S extends string = string> {
	readonly source: S
	readonly value: PatternValue
	readonly bytes: TextBytes

	private constructor(source: S, value: PatternValue, bytes: TextBytes) {
		this.source = source
		this.value = value
		this.bytes = bytes
	}

	/** Whether `value` is a Pattern: one of its doors made it. */
	static is(value: unknown): value is Pattern {
		return value instanceof Pattern
	}

	/** The pattern its admission admitted. */
	static admitted<S extends string>(
		admission: Extract<MatchAdmission<S>, { readonly kind: "admitted" }>
	): Pattern<S> {
		return Object.freeze(new Pattern(admission.source, admission.value, unboundedBytes))
	}

	/**
	 * The pattern of a lexical form (scalar/lexical.ts formSource) within its byte bound (formBytes), grizzle's own, which
	 * the lexical forms' admission suite holds to the admission, so a refusal here is a defect: its pattern value is its
	 * source's (admitSpelling).
	 */
	static ofForm(target: LexicalTarget): Pattern {
		const source = formSource(target)
		const value = admitSpelling(source)
		if (!value.ok) {
			defect(`a lexical form's pattern its admission admits: /${source}/u`)
		}
		return Object.freeze(new Pattern(source, value.value, formBytes(target)))
	}
}

/**
 * A Text.matches pattern a call states (Text.patternParam): the parameter `name`, whose source the call gives, read
 * under `flags`, which a read admits where its parameters are read (scalar/regex/admit.ts AdmittedCallPattern) and binds
 * as the ARE of its IR. It is no term: no scalar operator reads it, and Text.matches reads it as its pattern alone, as
 * a parameter of the read (ir/desc.ts PatternTyping), so its language is the call's and refines no subject. Its one door
 * is patternParamOf, so a value is one exactly when that door made it (madePatternParams), never by its shape.
 */
export type PatternParam = Made & {
	readonly name: string
	readonly flags: MatchFlags
}

/** Every pattern parameter patternParamOf made. A WeakSet holds nothing alive. */
const madePatternParams = new WeakSet<object>()

/** The pattern parameter `name` under `flags`. */
export const patternParamOf = (name: string, flags: MatchFlags): PatternParam => {
	const made: PatternParam = Object.freeze({ ...builtMark, name, flags })
	madePatternParams.add(made)
	return made
}

/** Whether `value` is a pattern parameter: patternParamOf made it. */
export const isPatternParam = (value: unknown): value is PatternParam =>
	typeof value === "object" && value !== null && madePatternParams.has(value)

/** A pattern parameter's type as its reference states it. */
export const patternParamTyping = (p: PatternParam): PatternTyping => ({
	kind: "patternParam",
	flags: p.flags
})
