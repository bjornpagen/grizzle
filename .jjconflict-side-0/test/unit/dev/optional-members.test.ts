/**
 * No field, parameter, record member or type alias of a package's source states a value that may be absent, in any
 * spelling: an Option, `| undefined`, or a `?` mark (optional-members.fixtures.ts). Nothing of grizzle means "maybe a
 * value" (AGENTS.md, "No optional"). An absence is a variant whose arms name its states, or the reader reads the
 * relation that holds the fact; a function's Option result, a lookup its caller consumes at once, and a local's are no
 * member, and stand.
 *
 * The ban is a ratchet while the cutover lanes cut the sites the 2026-12-09 census found: each package holds at most
 * the members its bound in `remaining` states, so no new one can be added anywhere, and a landing that removes sites
 * lowers its package's bound in the same commit. A package absent from `remaining` holds none; at zero the entry goes.
 *
 * Oracle: the specification, the ban, read over each package's modules as the native parser reads them.
 */
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { sourcePackages } from "#test/unit/dev/optional-members.dictionary.ts"
import { optionalMembersOf } from "#test/unit/dev/optional-members.fixtures.ts"

/**
 * The members each package still holds, measured at main 9104e81b on 2026-12-11, which the cutover lanes cut to zero.
 * A bound only ever goes down.
 */
const remaining: ReadonlyMap<string, number> = new Map([
	["cli-generator", 79],
	["engine", 514],
	["grizzle", 1]
])

export const noPackageSourceHoldsAnOptionTypedMember = property.exhaust(sourcePackages, {
	box: "every package with a source, each module of it read whole",
	needs: { checkout: Checkout.dir },
	situations: [],
	check: (resources) => (name) =>
		Effect.gen(function* () {
			const checkout = yield* resources.checkout
			const members = yield* optionalMembersOf(checkout, name)
			const bound = remaining.get(name) ?? 0
			assert.ok(
				members.length <= bound,
				`${name} holds ${members.length} members that may be absent, past its bound of ${bound}:\n${Arr.join(members, "\n")}`
			)
		}),
	oracle: {
		kind: "specification",
		name: "the optional ban, each member of a package's source that may be absent by its module and line, at most its bound"
	},
	show: (name) => name,
	kept: [],
	kills: [
		{
			file: "packages/grizzle/src/adapter/db/token.ts",
			original: 'export const anonymous: Credential = Object.freeze({ kind: "anonymous" })',
			replacement:
				'export const anonymous: Credential = Object.freeze({ kind: "anonymous" })\nexport type Presented = Token | undefined',
			why: "A type alias names a value that may be absent (`| undefined`), so any field typed by it holds one under another name."
		},
		{
			file: "packages/grizzle/src/adapter/db/token.ts",
			original: 'export const anonymous: Credential = Object.freeze({ kind: "anonymous" })',
			replacement:
				'export const anonymous: Credential = Object.freeze({ kind: "anonymous" })\nexport interface Presented {\n\treadonly token?: Token\n}',
			why: "A field a caller may leave out (`?`): a reader branches on a maybe the domain names no state for."
		},
		{
			file: "packages/grizzle/src/adapter/db/token.ts",
			original: 'export const anonymous: Credential = Object.freeze({ kind: "anonymous" })',
			replacement:
				'export const anonymous: Credential = Object.freeze({ kind: "anonymous" })\nexport const presented = (token: import("effect").Option.Option<Token>): boolean => token._tag === "Some"',
			why: "A parameter takes an Option: its caller hands on a maybe instead of the variant of what it holds."
		}
	]
})
