/** What the property of moved-lookups.test.ts reads: its schema, its space and its helpers. */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Order } from "effect"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { login, mutable, relation, role, schema, unit } from "#compiler/public/schema.ts"
import { workload } from "#compiler/public/workload.ts"
import { rigTemplate } from "#test/support/schedules/rig.ts"

/** A clerk's account, keyed by its clerk, the unit Desk it sits under, open, and the person the clerk serves. */
export const Account = relation("Account", { clerk: int4, person: int4, shift: int4 }, ["clerk"])

/** A person's needs, keyed by the person, the unit Person they sit under, and a number, inserted alone. */
export const Need = relation("Need", { person: int4, n: int4 }, ["person", "n"])

/** The relation W's held call inserts last, which the owner's SHARE lock holds it at. */
export const Gate = relation("Gate", { n: int4 }, ["n"])

/** The relation B's held call inserts last, which the latch's SHARE lock holds it at. */
export const Latch = relation("Latch", { n: int4 }, ["n"])

/**
 * The schema, Account mutable under the unit Desk at its clerk and Need under the unit Person at its person, and the
 * role `writer`, which writes Account and inserts Need, Gate and Latch. Its login `server` serves `bump`, inserting a
 * Need :n at the person Account(:clerk) serves where that person holds no Need: its read of Need's absence and its
 * insert are held by Person's lock at a key it looks up in Account, a row held under Desk, which every writer of
 * Account borrows exclusively; `move`, a put of the Accounts its facts state; and each again as `held…`, `heldMove`
 * followed in a later stratum by an insert of a Gate row, `heldBump` by one of a Latch row.
 */
export const movedLookups = (name: string) => {
	const base = schema(
		name,
		[Account, Need, Gate, Latch],
		[unit("Desk", { clerk: int4 }), unit("Person", { person: int4 }), mutable(Account)]
	)
	const writer = role(
		base,
		"writer",
		{ Account, Need, Gate, Latch },
		{ insert: ["Need", "Gate", "Latch"], write: ["Account"] }
	)
	const direct = role(base, "direct", { Account, Need, Gate, Latch })
	const mine = writer.relations
	const bump = ChangeSet.empty(writer).insert(
		mine.Need,
		query(writer).rule((r) => {
			const { person } = v(mine.Account, "account")
			return r
				.match(mine.Account, { clerk: r.param("clerk", int4), person })
				.where(r.not(mine.Need, { person }))
				.find({ person, n: r.param("n", int4) })
		})
	)
	const move = ChangeSet.empty(writer).put(mine.Account, [])
	return {
		schema: base,
		writer,
		direct,
		server: login(base, "server", [writer], {
			workload: [
				workload(writer, {
					bump,
					move,
					heldMove: ChangeSet.sequence(move, ChangeSet.empty(writer).insert(mine.Gate, [])),
					heldBump: ChangeSet.sequence(bump, ChangeSet.empty(writer).insert(mine.Latch, []))
				})
			]
		}),
		psql: login(base, "psql", [direct])
	}
}

/** A's clerk, serving A's person; B's, serving B's; and another, serving a third person. */
export const aClerk = 1

export const bClerk = 2

export const otherClerk = 3

/** The Need A's and B's bumps insert. */
export const aN = 10

export const bN = 20

/** An account as the property reads it. */
export interface AccountRow {
	readonly clerk: number
	readonly person: number
	readonly shift: number
}

/** The accounts seeded: each clerk serving the person of its own number, at shift 0. */
export const seededAccounts: ReadonlyArray<AccountRow> = Arr.map(
	[aClerk, bClerk, otherClerk],
	(clerk) => ({
		clerk,
		person: clerk,
		shift: 0
	})
)

/** W's put: A's clerk moved to B's person, A's clerk's row changed at its person, or another clerk moved to B's. */
export type WPut = "moved" | "kept" | "elsewhere"

/** One case of the box: W's put, and whether B bumps B's person while A runs. */
export interface Race {
	readonly w: WPut
	readonly b: boolean
}

export const raceGen: Gen<Race> = (s) => ({
	w: s.draw(element(["moved", "kept", "elsewhere"] as const)),
	b: s.draw(element([false, true] as const))
})

export type RaceFeature =
	| "W moves A's clerk to B's person"
	| "W changes A's clerk's row, its person kept"
	| "W moves another clerk"
	| "B bumps B's person while A runs"
	| "B absent"
	| "A refused once, its lookup moved"
	| "A answers on its first call"
	| "A bumps its person"
	| "A unchanged, its person in need already"

/** The row W's put states. */
export const wPut = (w: WPut): AccountRow =>
	w === "moved"
		? { clerk: aClerk, person: bClerk, shift: 0 }
		: w === "kept"
			? { clerk: aClerk, person: aClerk, shift: 1 }
			: { clerk: otherClerk, person: bClerk, shift: 0 }

/** Whether W's put writes A's clerk's row, which A's lookup reads. */
export const atAClerk = (w: WPut): boolean => wPut(w).clerk === aClerk

/**
 * The serial order W, then B, then A, over the seeded accounts and no Need: the accounts and the Needs after it, as
 * `clerk,person,shift` and `person,n` texts, and whether A's bump inserts.
 */
export const serialWBA = (
	c: Race
): {
	readonly accounts: ReadonlyArray<string>
	readonly needs: ReadonlyArray<string>
	readonly aBumped: boolean
} => {
	const put = wPut(c.w)
	const accounts = Arr.map(seededAccounts, (a) => (a.clerk === put.clerk ? put : a))
	const personOf = (clerk: number) => Arr.findFirst(accounts, (a) => a.clerk === clerk)
	const bump = (
		needs: ReadonlyArray<{ readonly person: number; readonly n: number }>,
		clerk: number,
		n: number
	) => {
		const at = personOf(clerk)
		return at._tag === "Some" && !Arr.some(needs, (need) => need.person === at.value.person)
			? [...needs, { person: at.value.person, n }]
			: needs
	}
	const afterB = c.b ? bump([], bClerk, bN) : []
	const afterA = bump(afterB, aClerk, aN)
	return {
		accounts: Arr.sort(
			Arr.map(accounts, (a) => `${a.clerk},${a.person},${a.shift}`),
			Order.String
		),
		needs: Arr.sort(
			Arr.map(afterA, (need) => `${need.person},${need.n}`),
			Order.String
		),
		aBumped: afterA.length > afterB.length
	}
}

/** The schedule's installation made once per member (support/schedules/rig.ts rigTemplate). */
export const movedRig = rigTemplate(import.meta, "moved lookups", movedLookups)
