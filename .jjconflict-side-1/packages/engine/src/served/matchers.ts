import type { PatternSource } from "@bjornpagen/grizzle-text/regex/parse"
import type { CallerParamDecl } from "#compiler/ir/products.ts"
import type { ServedMatchers } from "#compiler/scalar/regex/matcher.ts"
import { patternMatchers, typePatterns } from "#compiler/scalar/regex/patterns.ts"
import type { ServedMember, ServedRoleForm, ServedVariants } from "#compiler/served/forms.ts"
import { variantChanges } from "#compiler/served/variants.ts"

/**
 * The patterns a declared parameter's values are judged by: its type's, or each of its heading's column types'; none of a
 * pattern parameter, whose value is a source the read admits as it is called, never a text judged by a pattern.
 */
const paramPatterns = (decl: CallerParamDecl): ReadonlyArray<PatternSource> => {
	switch (decl.kind) {
		case "scalar":
			return typePatterns(decl.type)
		case "relation":
			return decl.heading.flatMap((c) => typePatterns(c.type))
		case "pattern":
			return []
	}
}

/**
 * The patterns a ChangeSet's variants read: each write's declared parameters', which its codecs and its read-backs'
 * judge, and the patterns its binding's evaluator and its witness's judge read (runtime/write/fill.ts Evaluation).
 */
const variantPatterns = (variants: ServedVariants): ReadonlyArray<PatternSource> =>
	variantChanges(variants).flatMap(({ program: { params, binding } }) => [
		...params.flatMap(paramPatterns),
		...binding.evaluation.patterns,
		...binding.witness.evaluation.patterns
	])

/**
 * The patterns a member's calls read: a read's, a key's and a page's parameters', and a ChangeSet's variants'.
 */
const memberPatterns = (member: ServedMember): ReadonlyArray<PatternSource> => {
	switch (member.kind) {
		case "read":
		case "key":
		case "paged":
			return member.read.params.flatMap(paramPatterns)
		case "change":
			return variantPatterns(member.variants)
	}
}

/**
 * Every pattern a served login's roles read, each with its automaton, parsed once here, at generate (served/forms.ts
 * ServedFile matchers): what its layer judges every refined value by, so a load parses none.
 */
export const servedMatchers = (roles: ReadonlyArray<ServedRoleForm>): ServedMatchers =>
	patternMatchers(roles.flatMap((role) => role.members.flatMap(memberPatterns))).served()
