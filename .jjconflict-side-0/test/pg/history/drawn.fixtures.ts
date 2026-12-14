/**
 * The history invariant's world over planned-queries.fixtures.ts's drawn schemas (`historyWorldOf`): a unit Doc and one
 * to three of its members keyed by (doc, k0), each mutable or closed, a later one a child of the first or not, their
 * join stored or live and checked or not. Doc 1 is the unit history grows, doc 2 the probe beside it and doc 3 the
 * unit each call is made at first. Each holds a baseline of three facts of each member, at k0 1 to 3, past a paged
 * read's window of two, so the window reads a next page at both histories; the grown installation's doc 1
 * then takes inserts of every member at k0 past 1,000, each a real write of the unit, and, where a member is mutable,
 * a put of the first mutable member's fact each insert wrote, leaving a dead version of it, until it is
 * grown enough (test/support/history-invariant.ts). The calls judged: each member's and the join's read by its doc, a whole-unit
 * read at the probe; member 0's page of two from the start; an insert of every member at a k0 past every other; where a
 * check holds the join, the same past its bound, refused; and a put and a delete of each mutable member at k0 1 and 2,
 * every one bounded, at doc 1.
 */
import { Array as Arr, Option, Record as Rec } from "effect"
import { builtPlan, type PlanSketch } from "#test/pg/plan-bounds/planned-queries.fixtures.ts"
import type { HistoryCall, HistoryWorld } from "#test/support/history-invariant.ts"

const memberName = (at: number): string => `M${String(at)}`

/** A fact of `s`'s member at `(doc, k0)`, each value field `v`. */
const factOf = (s: PlanSketch, doc: bigint, k0: bigint, v: bigint) => ({
	doc,
	k0,
	...Rec.fromEntries(Array.from({ length: s.width }, (_, at) => [`v${String(at)}`, v] as const))
})

/** The insert of every member of `s` at `doc`, one fact of each at every k0 of `keys`, each value `v`. */
const insertAt = (s: PlanSketch, keys: ReadonlyArray<bigint>, v: bigint): HistoryCall<bigint> => ({
	program: "insertAll",
	kind: "write",
	scope: "bounded",
	input: (doc) => ({
		params: {},
		facts: {
			insert: Rec.fromEntries(
				Arr.map(
					s.members,
					(_, at) => [memberName(at), Arr.map(keys, (k0) => factOf(s, doc, k0, v))] as const
				)
			)
		}
	})
})

/** The value a lawful fact holds, and the check's bound (planned-queries.fixtures.ts `lawful`, `bound`). */
const lawful = 1n
const bound = 1000n

/** The k0 past every key the baseline and the grow write, where a judged insert lands. */
const judgedKey = 1_000_000_000n

/** The history world of drawn case `s` (see the header). */
export const historyWorldOf = (s: PlanSketch): HistoryWorld<bigint> => {
	const checked = s.join.kind === "join" && s.join.checked
	const read = (program: string): HistoryCall<bigint> => ({
		program,
		kind: "read",
		scope: "wholeUnit",
		input: (doc) => ({ params: { doc }, facts: {} })
	})
	const keyed = (
		program: string,
		verb: "put" | "delete",
		at: number,
		k0: bigint
	): HistoryCall<bigint> => ({
		program,
		kind: "write",
		scope: "bounded",
		input: (doc) => ({
			params: {},
			facts: { [verb]: { [memberName(at)]: [factOf(s, doc, k0, lawful + 1n)] } }
		})
	})
	return {
		built: (name) => {
			const b = builtPlan(s, name)
			return { schema: b.schema, login: b.world.server, programs: b.programs }
		},
		payload: {},
		units: { grown: 1n, probe: 2n, warm: 3n },
		founding: [],
		baseline: () => [insertAt(s, [1n, 2n, 3n], lawful)],
		grow: (_, at) =>
			Option.match(
				Arr.findFirstIndex(s.members, (m) => m.mutable),
				{
					onNone: () => insertAt(s, [1000n + BigInt(at)], lawful),
					onSome: (member) =>
						at % 2 === 0
							? insertAt(s, [1000n + BigInt(at)], lawful)
							: keyed(`put${String(member)}`, "put", member, 1000n + BigInt(at - 1))
				}
			),
		calls: [
			...Arr.map(s.members, (_, at) => read(`read${String(at)}`)),
			...(s.join.kind === "join" ? [read("readJoin")] : []),
			{
				program: "page0",
				kind: "read",
				scope: "bounded",
				input: (doc) => ({
					params: { doc },
					facts: {},
					window: { anchor: { kind: "start" }, size: 2 }
				})
			},
			insertAt(s, [judgedKey], lawful),
			...(checked ? [insertAt(s, [judgedKey + 1n], bound + 1n)] : []),
			...Arr.flatMap(s.members, (m, at) =>
				m.mutable
					? [
							keyed(`put${String(at)}`, "put", at, 1n),
							keyed(`delete${String(at)}`, "delete", at, 2n)
						]
					: []
			)
		]
	}
}
