import { isQuotedByKill } from "@bjornpagen/testing/oxlint/kill-shape"
import { String as Str } from "effect"
import { problem } from "#oxlint/rule.ts"

const MESSAGE =
	"Template placeholders do not interpolate in a string literal: this text holds a dollar sign, a brace, a name and a closing brace as written. Write it as a template literal to interpolate, or keep the literal where the text means the characters."

/** Whether a text holds a placeholder's shape, `${` then at least one character other than `}` then `}`, ESLint's
 * no-template-curly-in-string pattern. */
const holdsPlaceholder = (text: string): boolean => {
	let from = 0
	for (;;) {
		const open = Str.indexOf("${")(Str.slice(from)(text))
		if (open._tag === "None") {
			return false
		}
		const start = from + open.value + 2
		const close = Str.indexOf("}")(Str.slice(start)(text))
		if (close._tag === "None") {
			return false
		}
		if (close.value > 0) {
			return true
		}
		from = start
	}
}

/**
 * ESLint's no-template-curly-in-string, which the core runs in place of oxlint's own: a string literal holding a
 * template placeholder's shape is most often a template literal written with quotes. A kill's original and replacement
 * are not judged: they quote the source the kill mutates, which no-stale-kill holds them to, so a `${` in them is that
 * source's (isQuotedByKill, the one definition of a kill's shape).
 */
export const noTemplateCurlyInString = problem((context) => ({
	Literal: (node) => {
		if (typeof node.value === "string" && holdsPlaceholder(node.value) && !isQuotedByKill(node)) {
			context.report({ node, message: MESSAGE })
		}
	}
}))
