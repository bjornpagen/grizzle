/**
 * The surface's one guard at describe's boundary: every function `g` exports, called by a JavaScript caller with fewer
 * arguments than its declaration states, or with one of them `undefined`, is refused where it is called, with a typed
 * refusal naming the function and each missing parameter, before its body reads a member the missing value lacks (a
 * TypeError inside describe). The table is each function's own declaration: its parameter count (`length`; the
 * surface states no optional parameter) and its parameters' names, read from its source, so a constructor added to
 * `g` is guarded as it is declared, never by a list kept beside it.
 */

import { regex } from "arkregex"
import { recordAs } from "#schema/claim.ts"
import { callSpan, type SourceSpan } from "#schema/span.ts"

/** A call the guard refused: its code, where it was called, and what it lacked. */
export class SurfaceRefusal extends Error {
	readonly code = "GZ0103"
	readonly span: SourceSpan
	constructor(span: SourceSpan, message: string) {
		super(message)
		this.name = "SurfaceRefusal"
		this.span = span
	}
}

/** A function's parameters' names as its source declares them, at the top level of its parameter list. */
export const parameterNames = (f: (...args: never) => unknown): ReadonlyArray<string> => {
	const source = Function.prototype.toString.call(f)
	const open = source.indexOf("(")
	const names: Array<string> = []
	let depth = 0
	let current = ""
	for (let i = open + 1; i < source.length; i += 1) {
		const c = source[i] ?? ""
		if (depth === 0 && c === ")") {
			names.push(current.trim())
			break
		}
		if (c === "(" || c === "[" || c === "{" || c === "<") {
			depth += 1
		}
		if (c === ")" || c === "]" || c === "}" || c === ">") {
			depth -= 1
		}
		if (depth === 0 && c === ",") {
			names.push(current.trim())
			current = ""
		} else {
			current += c
		}
	}
	return names.filter((n) => n.length > 0).map((n) => n.replace(regex("[=:].*$", "s"), "").trim())
}

/** `f` guarded: a call lacking any of its declared parameters throws a SurfaceRefusal at its caller's line. */
export const guarded = <F extends (...args: never) => unknown>(name: string, f: F): F => {
	const arity = f.length
	const names = parameterNames(f)
	const call = (...args: ReadonlyArray<unknown>): unknown => {
		const missing: Array<string> = []
		for (let i = 0; i < arity; i += 1) {
			if (args[i] === undefined) {
				missing.push(names[i] ?? `argument ${i + 1}`)
			}
		}
		if (missing.length > 0) {
			throw new SurfaceRefusal(
				callSpan(),
				`g.${name} takes ${arity} argument${arity === 1 ? "" : "s"} (${names.join(", ")}): ${missing.join(", ")} ${missing.length === 1 ? "is" : "are"} missing`
			)
		}
		return Reflect.apply(f, undefined, args)
	}
	return recordAs<F>(Object.defineProperty(Object.assign(call, f), "length", { value: arity }))
}

/**
 * Every function of a module namespace guarded (guarded), every other export as it is: what a schema module's import of
 * the surface reads under describe.
 */
export const surfaced = (namespace: object): Readonly<Record<string, unknown>> =>
	Object.fromEntries(
		Object.entries(namespace).map(([name, value]: [string, unknown]): readonly [string, unknown] =>
			typeof value === "function" &&
			value.length > 0 &&
			!isClass(recordAs<(...args: never) => unknown>(value))
				? [name, guarded(name, recordAs<(...args: never) => unknown>(value))]
				: [name, value]
		)
	)

/** A class (Decimal's namespace is an object, but a class's statics are its own): called with `new`, never guarded. */
const isClass = (value: (...args: never) => unknown): boolean =>
	regex("^class[\\s{]").test(Function.prototype.toString.call(value))
