/** What placed-reads.test.ts reads: its oracle's reading of a case's shared reads. */

import type { Gen } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { readModes } from "#compiler/analysis/isolation/certify.ts"
import type { CteFacts, StatementFacts } from "#compiler/analysis/isolation/facts.ts"
import { canonicalTextOf } from "#compiler/core/canonical.ts"
import {
	readFact,
	type SharedCase,
	sharedCaseGen,
	sharedInput
} from "#test/support/unit/analysis/isolation/certify.fixtures.ts"

/**
 * Whether some read of a query CTE of some member of the case takes one mode at two of its instances: the same read of
 * the same query, the same read fact by its canonical text, at two instances, as the certifier keys a placed read
 * (analysis/isolation/certify.ts readsUnder). Two instances of one query whose read at one place binds its group
 * otherwise read two facts, two reads of the statement.
 */
export const sharedRead = (c: Parameters<typeof sharedInput>[0]): boolean => {
	const input = sharedInput(c, (st) => st)
	return Arr.some(input.roles, (role) =>
		role.writes.kind !== "served"
			? false
			: Arr.some(role.writes.members, (member) => {
					const seen = new Map<string, number>()
					for (const r of readModes(input, member)) {
						if (r.at.cte === undefined) {
							continue
						}
						const cte = member.statements[r.statement]?.ctes[r.at.cte]
						const read = cte?.reads[r.at.read]
						const key = `${r.statement}|${cte?.query}|${r.at.read}|${canonicalTextOf(read)}|${r.mode}`
						const at = seen.get(key)
						if (at !== undefined && at !== r.at.cte) {
							return true
						}
						seen.set(key, r.at.cte)
					}
					return false
				})
	)
}

/** What placed-reads.test.ts's property notes of a case: whether it holds a shared read (sharedRead). */
export type Situation =
	| "a read of a query CTE taking one mode at two instances"
	| "a case of no such read"

/** An instance of query 0 whose one core is its one read, the first relation's positive read by no group. */
const twinInstance: CteFacts = {
	reads: [
		readFact({
			relation: 0,
			mode: "positive",
			own: false,
			group: undefined,
			binding: 0,
			split: false,
			rows: "one",
			probes: []
		})
	],
	probes: [],
	cores: [[{ kind: "read", read: 0 }]],
	uses: [],
	rows: [{ kind: "core", core: 0 }],
	query: 0
}

/**
 * A statement whose own body reads two instances of query 0 at one core beneath no probe: each instance's read takes
 * its base mode, so the statement reads one read fact of one query in one mode at two instances.
 */
const twinStatement: StatementFacts = {
	writes: [],
	reads: [],
	probes: [],
	cores: [
		[
			{ kind: "use", use: 0 },
			{ kind: "use", use: 1 }
		]
	],
	uses: [
		{ cte: 0, probes: [], core: 0, at: 0 },
		{ cte: 1, probes: [], core: 0, at: 0 }
	],
	ctes: [twinInstance, twinInstance]
}

/**
 * A case aimed at a situation by construction: a drawn case whose first role's members are the twin statement alone,
 * which holds a shared read; or a drawn case whose roles have no members, served or SERIALIZABLE, so no role reads a
 * query CTE at all (the direct member that stands for a role's unknown writes reads none).
 */
export const situationAim = (situation: Situation): Gen<SharedCase> => {
	switch (situation) {
		case "a read of a query CTE taking one mode at two instances":
			return (s) => {
				const drawn = s.draw(sharedCaseGen)
				return {
					...drawn,
					roles: Arr.map(drawn.roles, (role, i) =>
						i === 0 ? { ...role, members: [[twinStatement]] } : role
					)
				}
			}
		case "a case of no such read":
			return (s) => {
				const drawn = s.draw(sharedCaseGen)
				return {
					...drawn,
					roles: Arr.map(drawn.roles, (role) => ({ ...role, members: [], serializable: [] }))
				}
			}
	}
}
