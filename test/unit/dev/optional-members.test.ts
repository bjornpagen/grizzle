/**
 * No field, parameter, record member or type alias of a package's source states a value that may be absent, in any
 * spelling: an Option, `| undefined`, or a `?` mark (optional-members.fixtures.ts). Nothing of grizzle means "maybe a
 * value" (AGENTS.md, "No optional"). An absence is a sum type whose arms name its states, or the reader reads the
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
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { optionalMembersOf } from "#test/unit/dev/optional-members.fixtures.ts"

export const noPackageSourceHoldsAnOptionTypedMember = property.exhaust(
	finite(() => "packages"),
	{
		box: "every package with a source, each module of it read whole",
		needs: { checkout: Checkout.dir },
		situations: [],
		check: (resources) => () =>
			Effect.gen(function* () {
				const checkout = yield* resources.checkout
				const members = yield* optionalMembersOf(checkout)
				assert.ok(
					members.length === 0,
					`packages/ holds ${members.length} members that may be absent:\n${Arr.join(members, "\n")}`
				)
			}),
		oracle: {
			kind: "specification",
			name: "the optional ban, each member of a package's source that may be absent by its module and line, zero allowed"
		},
		show: (name) => name,
		kept: [],
		kills: [
			{
				file: "packages/text/src/codepoints.ts",
				original: "export type CodePointSet = ReadonlyArray<Interval>",
				replacement:
					"export type CodePointSet = ReadonlyArray<Interval>\nexport type Presented = string | undefined",
				why: "A type alias names a value that may be absent (`| undefined`), so any field typed by it holds one under another name."
			},
			{
				file: "packages/text/src/codepoints.ts",
				original: "export type CodePointSet = ReadonlyArray<Interval>",
				replacement:
					"export type CodePointSet = ReadonlyArray<Interval>\nexport interface Presented {\n\treadonly token?: string\n}",
				why: "A field a caller may leave out (`?`): a reader branches on a maybe the domain names no state for."
			},
			{
				file: "packages/text/src/codepoints.ts",
				original: "export type CodePointSet = ReadonlyArray<Interval>",
				replacement:
					'export type CodePointSet = ReadonlyArray<Interval>\nexport const presented = (token: import("effect").Option.Option<string>): boolean => token._tag === "Some"',
				why: "A parameter takes an Option: its caller hands on a maybe instead of the sum type of what it holds."
			},
			{
				file: "packages/edge/src/oauth/resource.ts",
				original: 'export type ChallengeError = "none" | "invalid_token" | "insufficient_scope"',
				replacement:
					'export type ChallengeError = "none" | "invalid_token" | "insufficient_scope"\nexport type Presented = string | undefined',
				why: "A module in a directory under a package's source names a value that may be absent: the ban reads a package's source at every depth, never its top directory alone."
			}
		]
	}
)
