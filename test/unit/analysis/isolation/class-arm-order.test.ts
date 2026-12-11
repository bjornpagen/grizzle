/**
 * A field whose class holds two UNIONs' columns holds every value either member holds, each member being equal to it in
 * every row, whichever member comes first (analysis/isolation/borrows.ts heldUnder): a read keyed through the sites its
 * bound fields determine (determinedSites) is keyed at each member's value, the same sites in either member order, so a
 * row at both members' parameter arms lies at a site whichever parameter is the lesser.
 *
 * The box: R(u, f, g) under the unit U at u, insert-only, keyed (g) and then (f); one statement reads R binding f to a
 * class of two UNIONs' columns, `own`'s (its own rows, arms `:x` and an own column) and `shared`'s (arms `:y` and an
 * own column), and g to `shared`'s other column (arms an own column and `:c`), so each row is at one arm of `shared` in
 * f and g alike. Two axes: the class's member order (`own` first, or `shared` first) and which of `:x` and `:y` is the
 * lesser parameter: 4 cases.
 *
 * Oracle: the specification. Under `shared`'s second arm g holds `:c`, keyed (g); under its first g holds no value
 * the call holds, and f holds `:y` there whatever `own` takes, so f is held at every such row, keyed (f) at each value
 * either member holds, `:x` and `:y`. So U is borrowed shared at R's learned sites g = :c, f = :x and f = :y in all
 * four cases.
 *
 * Features: the member orders, the lesser parameter either way.
 */

import { assert } from "@bjornpagen/testing/assert"
import { boolean, finite, type Gen } from "@bjornpagen/testing/gen"
import { assertThat, setOf } from "@bjornpagen/testing/matcher"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { borrowInstallation, memberBorrows } from "#compiler/analysis/isolation/borrows.ts"
import type {
	MemberFacts,
	ReadBinding,
	RelationFacts,
	UnionRows
} from "#compiler/analysis/isolation/facts.ts"
import type { Borrow } from "#compiler/core/certificate.ts"
import type { TablePrivilege } from "#compiler/core/privilege.ts"

interface Case {
	readonly ownFirst: boolean
	readonly xLesser: boolean
}

const caseGen: Gen<Case> = (s) => ({ ownFirst: s.draw(boolean), xLesser: s.draw(boolean) })

const OWN: UnionRows = { uses: [], union: 1 }
const SHARED: UnionRows = { uses: [], union: 0 }

const param = (name: string): ReadBinding => ({ kind: "param", name })

const column = (name: string): ReadBinding => ({
	kind: "own",
	alias: "s",
	column: name,
	rows: "many"
})

/** The parameters `:x` and `:y` are named, the lesser by its text first. */
const namesOf = (c: Case) => (c.xLesser ? { x: "a", y: "b" } : { x: "b", y: "a" })

const installation = borrowInstallation(
	new Map<string, RelationFacts>([
		[
			"R",
			{
				triggerLaws: [],
				keys: [["g"], ["f"]],
				primary: ["g"],
				exclusions: [],
				generated: [],
				countedGroups: [],
				families: [],
				references: [],
				containments: [],
				inserts: { kind: "repeatable" },
				upkept: []
			}
		]
	]),
	[new Map<string, ReadonlySet<TablePrivilege>>([["R", new Set(["SELECT", "INSERT"])]])],
	new Map([["R", { unit: "U", fields: [{ key: "u", field: "u" }] }]]),
	new Map(),
	new Set(),
	new Set(),
	new Map(),
	new Map()
)

/** The member: one statement reading R with f bound to the class of both UNIONs' columns and g to `shared`'s other. */
const memberOf = (c: Case): MemberFacts => {
	const { x, y } = namesOf(c)
	const own = { kind: "union", rows: OWN, arms: [param(x), column("o")] } as const
	const shared = { kind: "union", rows: SHARED, arms: [param(y), column("p")] } as const
	return {
		name: "read",
		statements: [
			{
				writes: [],
				reads: [
					{
						relation: "R",
						mode: "positive",
						base: "positive",
						probes: [],
						columns: [],
						bound: [
							{
								field: "f",
								by: { kind: "class", members: c.ownFirst ? [own, shared] : [shared, own] }
							},
							{
								field: "g",
								by: { kind: "union", rows: SHARED, arms: [column("q"), param("c")] }
							}
						]
					}
				],
				probes: [],
				cores: [],
				uses: [],
				ctes: [],
				fills: [],
				stashes: true
			}
		]
	}
}

/** U's learned sites, each as `field=:param`. */
const sitesOf = (borrows: ReadonlyArray<Borrow>): ReadonlyArray<string> =>
	Arr.flatMap(borrows, (b) =>
		b.lock.kind === "unit" && b.lock.unit === "U"
			? Arr.flatMap(b.keys, (k) =>
					k.kind === "learned"
						? Arr.map(k.keys, (key) =>
								Arr.join(
									Arr.map(key, (f) =>
										f.source.kind === "param" ? `${f.field}=:${f.source.name}` : f.field
									),
									","
								)
							)
						: [k.kind]
				)
			: []
	)

export const aClassOfTwoUnionsColumnsIsKeyedAtEachMembersValueWhicheverMemberComesFirst =
	property.exhaust(finite(caseGen), {
		box: "R(u, f, g) under U at u, insert-only, keyed (g) then (f); one read binding f to a class of own's column (:x or an own column) and shared's (:y or an own column), and g to shared's other column (an own column or :c); own or shared first in the class, :x or :y the lesser",
		needs: {},
		situations: [],
		check: () => (c: Case) =>
			Effect.sync(() => {
				const { x, y } = namesOf(c)
				const label = `${c.ownFirst ? "own" : "shared"} first, :${x} and :${y}`
				const proof = memberBorrows(memberOf(c), installation)
				assert.deepEqual(proof.faults, [], `${label}: no fault`)
				const expected = ["g=:c", `f=:${x}`, `f=:${y}`]
				assertThat(
					sitesOf(proof.borrows),
					setOf(expected),
					`${label}: U at R's learned sites, f at each member's value`
				)
			}),
		oracle: {
			kind: "specification",
			name: "g = :c under shared's second arm; f at :x and :y, each member's value, under its first"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t\t\tconst members = by.members.map(at)\n",
				replacement: "\t\t\tconst members = by.members.slice(0, 1).map(at)\n",
				why: "A class read at its first member alone: with shared first f holds :y alone and the site f = :x is never taken; with own first f may hold no value under shared's first arm and the read is refused."
			}
		]
	})
