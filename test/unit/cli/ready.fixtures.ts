import { assert } from "@bjornpagen/testing/assert"
import { characterOf, constant, element, type Gen, string, weighted } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Effect, Option, Result, String as Str } from "effect"
import { parseArgs } from "#cli/args.ts"

/** A drawn `grizzle migrate` line's `--ready` value, or none. */
export interface ReadyLine {
	readonly value: Option.Option<string>
}

/** What the line states: the run goes at once, at a line, at a file, or the value is refused. */
export type ReadyFeature = "immediate" | "line" | "file" | "refused"

/** A path's text: letters, `/`, `.`, `:` and a space, empty or short. */
const pathGen: Gen<string> = string(characterOf(["a", "/", ".", ":", " ", "é"]), { min: 0, max: 5 })

/** A `--ready` value: `line`, `file:` and a path, or a near miss of either. */
const valueGen: Gen<string> = weighted([
	[2, constant("line")],
	[3, (source) => `file:${source.draw(pathGen)}`],
	[
		2,
		(source) =>
			`${source.draw(element(["Line", "lines", "file", "files:", "FILE:", "immediate", "ln"] as const))}${source.draw(pathGen)}`
	]
])

/** A migrate line with or without `--ready`. */
export const readyLineGen: Gen<ReadyLine> = weighted([
	[1, constant<ReadyLine>({ value: Option.none() })],
	[4, (source) => ({ value: Option.some(source.draw(valueGen)) })]
])

/**
 * The specification, sharing no code with the parser: no flag goes at once; `line` goes at a line; `file:` before a
 * path not empty goes at that file, the path as given; any other value is refused at the flag.
 */
type Expected =
	| { readonly kind: "immediate" }
	| { readonly kind: "line" }
	| { readonly kind: "file"; readonly path: string }
	| { readonly kind: "refused" }

const expected = (value: Option.Option<string>): Expected =>
	Option.match(value, {
		onNone: () => ({ kind: "immediate" }),
		onSome: (v) => {
			if (v === "line") {
				return { kind: "line" }
			}
			const head = Str.slice(0, 5)(v)
			const path = Str.slice(5)(v)
			return head === "file:" && Str.isNonEmpty(path) ? { kind: "file", path } : { kind: "refused" }
		}
	})

/** The line's parse against the specification (expected). */
export const readyLineCase = (line: ReadyLine, c: Case<ReadyFeature>) =>
	Effect.sync(() => {
		const argv = [
			"migrate",
			"grizzle.config.ts",
			"--lock-wait",
			"5",
			...Option.match(line.value, { onNone: () => [], onSome: (v) => ["--ready", v] })
		]
		const parsed = parseArgs(argv)
		const want = expected(line.value)
		if (want.kind === "refused") {
			assert.ok(
				Result.isFailure(parsed),
				`--ready ${Option.getOrElse(line.value, () => "")} is refused`
			)
			const refusal = parsed.failure.reason
			assert.ok(
				refusal._tag === "ArgumentsRefused" && refusal.fault.kind === "badReady",
				"refused at the flag, naming it"
			)
			c.note("refused")
			return
		}
		assert.ok(Result.isSuccess(parsed), "the line parses")
		const got: unknown =
			parsed.success.kind === "deploy" && parsed.success.command.kind === "migrate"
				? parsed.success.command.ready
				: undefined
		assert.deepEqual(got, want)
		c.note(want.kind)
	})
