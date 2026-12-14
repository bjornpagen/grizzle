import { assert } from "@bjornpagen/testing/assert"
import {
	characterOf,
	constant,
	element,
	type Gen,
	int,
	string,
	weighted
} from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { regex } from "arkregex"
import { Effect, Option, Result, String as Str } from "effect"
import { parseArgs } from "#cli/args.ts"
import { maxRolePrefixBytes } from "#compiler/core/identity.ts"

/** A drawn `grizzle migrate` or `grizzle plan` line: the command, and the `--former-role-prefix` it gives, or none. */
export interface FormerLine {
	readonly command: "migrate" | "plan"
	readonly prefix: Option.Option<string>
}

/** What the line states the former roles' space as: unstated, stated, or refused at the flag. */
export type FormerFeature = "unstated" | "stated" | "refused" | "a plan line stated"

/**
 * A prefix's text: short, of lowercase letters, digits, `_`, an uppercase letter and the letters of `pg`; or one letter
 * repeated to within a byte of maxRolePrefixBytes either way.
 */
const prefixGen: Gen<string> = weighted([
	[4, string(characterOf(["a", "b", "p", "g", "0", "1", "_", "A"]), { min: 1, max: 6 })],
	[1, (source) => Str.repeat(source.draw(int(maxRolePrefixBytes - 1, maxRolePrefixBytes + 1)))("a")]
])

/** The commands that take `--former-role-prefix`, each binding a crossing's former roles. */
const commandGen = element(["migrate", "plan"] as const)

/** A migrate or plan line with or without `--former-role-prefix`. */
export const formerLineGen: Gen<FormerLine> = (source) => ({
	command: source.draw(commandGen),
	prefix: source.draw(
		weighted<Option.Option<string>>([
			[1, constant(Option.none())],
			[3, (inner) => Option.some(inner.draw(prefixGen))]
		])
	)
})

/**
 * The role prefix rule as the specification states it, sharing no code with the parser: words of lowercase ASCII
 * letters and digits joined by single `_`s, a letter first, not `pg` nor led by `pg_`, at most maxRolePrefixBytes.
 */
const rolePrefixPattern = regex("^[a-z][a-z0-9]*(_[a-z0-9]+)*$")

const isRolePrefix = (text: string): boolean =>
	rolePrefixPattern.test(text) &&
	text !== "pg" &&
	!Str.startsWith("pg_")(text) &&
	text.length <= maxRolePrefixBytes

/**
 * The line's parse: no flag states nothing (`unstated`, never a default space); a prefix the rule admits states its
 * prefixed space; any other is refused at the flag, ArgumentsRefused `badFormerRolePrefix`, naming the value.
 */
export const formerLineCase = (line: FormerLine, c: Case<FormerFeature>) =>
	Effect.sync(() => {
		const argv = [
			line.command,
			"grizzle.config.ts",
			...(line.command === "migrate" ? ["--lock-wait", "5"] : []),
			...Option.match(line.prefix, {
				onNone: () => [],
				onSome: (p) => ["--former-role-prefix", p]
			})
		]
		const parsed = parseArgs(argv)
		/** The space the parsed line states, read as data. */
		const stated: unknown =
			Result.isSuccess(parsed) &&
			parsed.success.kind === "deploy" &&
			parsed.success.command.kind === line.command &&
			(parsed.success.command.kind === "migrate" || parsed.success.command.kind === "plan")
				? parsed.success.command.formerRoles
				: undefined
		Option.match(line.prefix, {
			onNone: () => {
				assert.ok(Result.isSuccess(parsed), `a ${line.command} line without the flag parses`)
				assert.deepEqual(stated, { kind: "unstated" })
				c.note("unstated")
			},
			onSome: (prefix) => {
				if (isRolePrefix(prefix)) {
					assert.ok(Result.isSuccess(parsed), `--former-role-prefix ${prefix} parses`)
					assert.deepEqual(stated, { kind: "stated", space: { kind: "prefixed", prefix } })
					c.note("stated")
					if (line.command === "plan") {
						c.note("a plan line stated")
					}
				} else {
					assert.ok(Result.isFailure(parsed), `--former-role-prefix ${prefix} is refused`)
					const refusal = parsed.failure.reason
					assert.ok(
						refusal._tag === "ArgumentsRefused" &&
							refusal.fault.kind === "badFormerRolePrefix" &&
							refusal.fault.value === prefix,
						`--former-role-prefix ${prefix} is refused at the flag, naming it`
					)
					c.note("refused")
				}
			}
		})
	})
