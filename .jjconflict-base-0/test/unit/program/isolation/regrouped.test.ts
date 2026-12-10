/**
 * The installation's grouped foreign keys are a pre-pass's fact (program/isolation/borrows.ts regroupedChanges,
 * groupedWrites): every member compiles once over the installation of the roles' writes; where their reads read a
 * group nothing else holds (MemberBorrows `groups`), the writes are regrouped, and only the members the groups name
 * compile again: a member that reads such a group, writes a relation the regrouping groups, or reads an immutable fact
 * of one (MemberBorrows `facts`), which the gate judged and the group's lock now holds. Every other keeps its first
 * compile.
 *
 * Its budget, held exactly: compiles = members + stale, where stale counts the members that read a group, or write or
 * read a fact of a newly grouped relation, and a second pass runs only where some group is new to the writes. The
 * pre-pass's own cost is linear: one read of each member's groups and one regrouping of the writes, each relation's
 * groups by a map.
 *
 * The box: three members of one login's role, each reading the group Seat(team) -> Team(team), an immutable fact of
 * Seat, or neither, and writing Seat or Badge; the writes grouped at Seat already (a snapshot's) or not:
 * 6³ × 2 = 432 cases.
 *
 * Oracle: the specification restated: the regrouped writes group Seat exactly where some member reads its group or
 * they did already; a second compile runs exactly where that grouping is new; and it compiles exactly the stale
 * members, keeping every other member's first entry, the very same value.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { array, element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case as PropertyCase, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { borrowInstallation } from "#compiler/analysis/isolation/borrows.ts"
import type { GroupRead, InstalledWrite } from "#compiler/core/certificate.ts"
import { decoderOf } from "#compiler/core/decoder.ts"
import { LoginName, RoleName } from "#compiler/core/ids.ts"
import { regroupedChanges } from "#compiler/program/isolation/borrows.ts"
import type { ChangeForm } from "#compiler/program/workload/change.ts"
import type { Variants } from "#compiler/served/variants.ts"
import type { LockProof } from "#compiler/write/program/compile.ts"

interface Member {
	/** What it reads of Seat: its group (MemberBorrows `groups`), an immutable fact of it (`facts`), or nothing. */
	readonly reads: "group" | "fact" | "none"
	readonly writes: "Seat" | "Badge"
}

interface Case {
	readonly members: ReadonlyArray<Member>
	readonly recorded: boolean
}

type Feature =
	| "a member reads Seat's group"
	| "a member reads a fact of Seat"
	| "Seat grouped already"
	| "a member writes Seat"

const caseGen: Gen<Case> = (s) => ({
	members: s.draw(
		array(
			(t) => ({
				reads: t.draw(element(["none", "group", "fact"] as const)),
				writes: t.draw(element(["Seat", "Badge"] as const))
			}),
			{ min: 3, max: 3 }
		)
	),
	recorded: s.draw(element([false, true] as const))
})

const seatGroup: GroupRead = {
	child: "Seat",
	relation: "Team",
	fields: ["team"],
	columns: ["team"]
}

const writesOf = (c: Case): ReadonlyArray<InstalledWrite> =>
	Arr.map(["Badge", "Seat"] as const, (relation) => ({
		relation,
		privileges: ["INSERT"],
		by: {
			kind: "served",
			inserts: true,
			updates: false,
			deletes: [],
			grouped:
				relation === "Seat" && c.recorded
					? [{ relation: "Team", fields: ["team"], columns: ["team"] }]
					: []
		}
	}))

interface Entry {
	readonly compiled: { readonly locks: LockProof }
	readonly pass: number
}

const decoder = decoderOf<unknown>({ kind: "record", fields: [] })

const emptyInstallation = borrowInstallation(
	new Map(),
	[],
	new Map(),
	new Map(),
	new Set(),
	new Set(),
	new Map(),
	new Map()
)

/** One run of the pre-pass over a case: every compile call's compiled members, and its result. */
const runOf = (c: Case) => {
	const compiled: Array<ReadonlyArray<string>> = []
	const result = regroupedChanges<
		Entry,
		{ readonly members: ReadonlyMap<string, Variants<ChangeForm<Entry>>> },
		never
	>(
		writesOf(c),
		() => emptyInstallation,
		(_, kept) => {
			const pass = compiled.length
			const made: Array<string> = []
			const members = new Map(
				Arr.map(c.members, (m, i) => {
					const name = `m${i}`
					const earlier = kept(LoginName("login"), RoleName("role"), name)
					if (earlier !== undefined) {
						return [name, earlier] as const
					}
					made.push(name)
					const entry: Entry = {
						pass,
						compiled: {
							locks: {
								borrows: [],
								faults: [],
								groups: m.reads === "group" ? [seatGroup] : [],
								facts: m.reads === "fact" ? ["Seat"] : [],
								sweeps: [],
								founds: [],
								reads: m.reads === "none" ? [] : ["Seat"],
								written: [m.writes]
							}
						}
					}
					return [name, { kind: "change", change: { entry, decoder } } as const] as const
				})
			)
			compiled.push(made)
			return {
				ok: true,
				value: new Map([[LoginName("login"), new Map([[RoleName("role"), { members }]])]])
			}
		}
	)
	return { compiled, result }
}

/** The pre-pass recompiles only the members its groups name, and only where a group is new to the writes. */
export const theGroupPrePassRecompilesExactlyTheMembersItsGroupsNameAndOnlyWhereAGroupIsNew =
	property.exhaust(finite(caseGen), {
		box: "three members of one role, each reading Seat(team) -> Team(team), an immutable fact of Seat or neither, and writing Seat or Badge; the writes grouped at Seat already or not",
		needs: {},
		situations: [
			"a member reads Seat's group",
			"a member reads a fact of Seat",
			"Seat grouped already",
			"a member writes Seat"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, k: PropertyCase<Feature>) => (c: Case) =>
			Effect.sync(() => {
				const reads = Arr.some(c.members, (m) => m.reads === "group")
				if (reads) {
					k.note("a member reads Seat's group")
				}
				if (Arr.some(c.members, (m) => m.reads === "fact")) {
					k.note("a member reads a fact of Seat")
				}
				if (c.recorded) {
					k.note("Seat grouped already")
				}
				if (Arr.some(c.members, (m) => m.writes === "Seat")) {
					k.note("a member writes Seat")
				}
				const { compiled, result } = runOf(c)
				if (!result.ok) {
					assert.fail("the fake compile never refuses")
				}
				const seat = Arr.findFirst(result.value.writes, (w) => w.relation === "Seat")
				const grouped =
					seat._tag === "Some" && seat.value.by.kind === "served"
						? seat.value.by.grouped.length
						: -1
				assert.deepEqual(
					grouped,
					reads || c.recorded ? 1 : 0,
					"Seat's groups in the regrouped writes"
				)
				const fresh = reads && !c.recorded
				const staleMember = (m: Member): boolean =>
					fresh && (m.reads !== "none" || m.writes === "Seat")
				const stale = Arr.flatMap(c.members, (m, i) => (staleMember(m) ? [`m${i}`] : []))
				assert.deepEqual(
					compiled,
					fresh ? [["m0", "m1", "m2"], stale] : [["m0", "m1", "m2"]],
					"each pass's compiled members: every member once, then exactly the stale ones"
				)
				const role = result.value.changes.get(LoginName("login"))?.get(RoleName("role"))
				const passes = Arr.map(c.members, (_, i) => {
					const v = role?.members.get(`m${i}`)
					return v?.kind === "change" ? v.change.entry.pass : -1
				})
				assert.deepEqual(
					passes,
					Arr.map(c.members, (m) => (staleMember(m) ? 1 : 0)),
					"each member's entry: its first compile's where it is not stale"
				)
			}),
		oracle: {
			kind: "specification",
			name: "compiles = members + stale, a second pass only where a group is new, every unstale member's first entry kept"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/isolation/borrows.ts",
				original:
					"\t\t\t\treturn variants === undefined || stale(variants) ? undefined : variants\n",
				replacement: "\t\t\t\treturn undefined\n",
				why: "A regrouping that recompiles every member doubles generate's compile wherever any member reads a group, though only the members the groups name change their proof."
			},
			{
				file: "packages/engine/src/program/isolation/borrows.ts",
				original:
					'\t\t\t\tw.by.kind === "served" && w.by.grouped.length > (before.get(w.relation) ?? 0)\n',
				replacement: '\t\t\t\tw.by.kind === "served" && w.by.grouped.length > 0\n',
				why: "A served compile from a snapshot whose writes are grouped already compiles every reader of the group twice, though no group is new to them."
			},
			{
				file: "packages/engine/src/program/isolation/borrows.ts",
				original:
					"\t\t\t\t\te.compiled.locks.written.some((r) => grouped.has(r)) ||\n\t\t\t\t\te.compiled.locks.facts.some((r) => grouped.has(r))\n",
				replacement: "\t\t\t\t\te.compiled.locks.written.some((r) => grouped.has(r))\n",
				why: "A member whose only read of a newly grouped relation is an immutable fact keeps its first proof, the gate's judgement of the fact, where the group's lock now holds it: generate refuses or borrows what a compile over the regrouped writes, a snapshot's, proves otherwise."
			}
		]
	})
