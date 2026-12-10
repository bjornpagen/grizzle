import { defect } from "@bjornpagen/grizzle-text/base/invariant"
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
