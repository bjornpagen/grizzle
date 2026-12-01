/**
 * A lowered statement as PostgreSQL receives it, read by its structure: what a test asks of the SQL grizzle sends, the
 * reads, fences, set operations and conditions of each level, it asks of this AST, never of the text's spelling.
 */

import { assert } from "@bjornpagen/testing/assert"
import { Array as Arr, String as Str } from "effect"
import type { SqlStatement } from "#compiler/sql/ast.ts"
import { costChosenStatement } from "#compiler/sql/bind.ts"
import { type Lexeme, lexemesOf } from "#compiler/sql/lexer.ts"
import { printStatement } from "#compiler/sql/print.ts"

/** Whether a quoted name is one a binding's scope mints: a relation's alias `r<n>` or a column's `c<n>`. */
const mintedByScope = (name: string): boolean => {
	const digits = Str.slice(1)(name)
	return (
		(Str.startsWith("r")(name) || Str.startsWith("c")(name)) &&
		digits.length > 0 &&
		Arr.every(Str.split("")(digits), (d) => d >= "0" && d <= "9")
	)
}

/** A lexeme as it reads, without where it stands in its text. */
const readOf = (l: Lexeme): string => {
	switch (l.kind) {
		case "string":
			return `string ${l.prefix ?? ""}'${l.text}'`
		case "dollar":
			return `dollar $${l.tag}$${l.body}$${l.tag}$`
		case "param":
			return `param ${l.index}`
		case "terminator":
			return "terminator"
		case "word":
		case "quotedIdent":
		case "number":
		case "operator":
		case "punct":
		case "refused":
			return `${l.kind} ${l.text}`
	}
}

/**
 * The lexemes of `text`, each as it reads, and each name a binding's scope mints renumbered by where it first stands:
 * two bindings of one statement whose scopes count from different places read alike under it.
 */
const scopeNamesRenumbered = (text: string): ReadonlyArray<string> => {
	const minted = new Map<string, number>()
	return Arr.map(lexemesOf(text).lexemes, (l): string => {
		if (l.kind === "quotedIdent" && mintedByScope(l.text)) {
			const at = minted.get(l.text) ?? minted.size
			minted.set(l.text, at)
			return `minted ${Str.slice(0, 1)(l.text)}${at}`
		}
		return readOf(l)
	})
}

/**
 * `ast`, a statement a lowering built, bound as emission binds it (sql/emit.ts emitText, sql/bind.ts
 * costChosenStatement): the AST whose print is `text`, the statement's text as sent, but for the names the binding's
 * scope mints, which an advised binding counts from elsewhere. A bound AST that prints another statement is the
 * harness's failure, reported as itself, never as the property's verdict.
 */
export const sentAst = (ast: SqlStatement, text: string): SqlStatement => {
	const bound = costChosenStatement(ast).statement
	assert.deepEqual(
		scopeNamesRenumbered(printStatement(bound)),
		scopeNamesRenumbered(text),
		"the bound AST read is the statement as it was sent, its scope's names aside"
	)
	return bound
}
