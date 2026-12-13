/**
 * A field whose class holds two UNIONs' columns holds, at each choice of their arms, the least binding the call holds
 * by itself among both chosen arms (facts.ts equalValues), whichever UNION was chosen first (analysis/isolation/borrows.ts
 * resolvedAt): a choice is resolved at every arm at once, so a class never settles on the first held arm it met while
 * another member's arm, chosen after, holds a lesser one. A read keyed through the sites its bound fields determine
 * (determinedSites) is so keyed at each choice's least value, never at a value of the first UNION split that a lesser
 * one stands beside in the same rows.
 *
 * The box: R(u, f, g) under the unit U at u, insert-only, keyed (g) and then (f); one statement reads R binding f to a
 * class of two UNIONs' columns, `own`'s (its own rows, arms `:x` and an own column) and `shared`'s (arms `:y` and an
 * own column), and g to `shared`'s other column (arms an own column and `:c`), so each row is at one arm of `shared` in
 * f and g alike. Two axes: the class's member order (`own` first, or `shared` first) and which of `:x` and `:y` is the
 * lesser parameter: 4 cases.
 *
 * Oracle: the specification. The rows at `shared`'s second arm hold g at `:c`, keyed (g); those at its first hold g at
 * no value the call holds, and f at the least of `:x` and `:y` where `own` is at its first arm, else at `:y`, keyed (f).
 * So U is borrowed shared at R's learned sites g = :c, f = :y and, where `:x` is the lesser, f = :x; never f = :x where
 * `:y` is the lesser, which a class settled at `own`'s first arm before `shared` was chosen held.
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

export const aClassOfTwoUnionsColumnsHoldsItsLeastBindingAtEveryChoiceWhicheverUnionIsChosenFirst =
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
				const expected = ["g=:c", `f=:${y}`, ...(c.xLesser ? [`f=:${x}`] : [])]
				assertThat(
					sitesOf(proof.borrows),
					setOf(expected),
					`${label}: U at R's learned sites, f at each choice's least value`
				)
			}),
		oracle: {
			kind: "specification",
			name: "g = :c at shared's second arm; at its first, f at the least of :x and :y where own is at its first arm, else :y"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t\t\tconst members = mapArms(by.members, (m) => resolvedAt(m, picked))\n",
				replacement:
					'\t\t\tconst members = mapArms(by.members, (m) => resolvedAt(m, picked))\n\t\t\tconst first = members.find((m) => m.kind === "param")\n\t\t\tif (first !== undefined) {\n\t\t\t\treturn first\n\t\t\t}\n',
				why: "A class settles at the first member's held arm, as a class split UNION by UNION did when its first UNION's arm held a parameter: where own is first and :y the lesser, the rows at both first arms are keyed f = :x, a site the least value never takes, and the property fails."
			}
		]
	})
