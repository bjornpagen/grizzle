/** What lock-order.test.ts reads: its drawn members' borrows, and the lock order restated over them by brute force. */

import { boolean, element, type Gen, int } from "@bjornpagen/testing/gen"
import { Array as Arr, Order, String as Str } from "effect"
import { lockName } from "#compiler/analysis/isolation/borrows.ts"
import type {
	Borrow,
	BorrowLock,
	KeySite,
	MemberAt,
	OrderEdge
} from "#compiler/core/certificate.ts"

/** The box's locks: three units and one relation's series lock. */
const LOCKS: Arr.NonEmptyReadonlyArray<BorrowLock> = [
	{ kind: "unit", unit: "A" },
	{ kind: "unit", unit: "B" },
	{ kind: "unit", unit: "C" },
	{ kind: "series", relation: "R" }
]

/** A held lookup of L under one of the box's locks, at the call's parameter. */
const heldGen: Gen<HeldSite> = (s) => ({
	kind: "held",
	relation: "L",
	key: [{ field: "k", source: { kind: "param", name: "k" } }],
	columns: ["k"],
	under: s.draw(element(LOCKS))
})

type HeldSite = Extract<KeySite, { readonly kind: "held" }>

/**
 * A site a drawn borrow keys: bound to the call's parameter, or held under one of the box's locks, at the parameter or
 * at the column of the row another held lookup finds (FoundKey), a chain of two lookups.
 */
const siteGen: Gen<KeySite> = (s) => {
	if (s.draw(boolean)) {
		return { kind: "bound", fields: [{ field: "k", source: { kind: "param", name: "k" } }] }
	}
	const held = s.draw(heldGen)
	return s.draw(boolean)
		? held
		: {
				...held,
				key: [{ field: "k", source: { kind: "found", site: s.draw(heldGen), column: "k" } }]
			}
}

/** The held lookups a site reads: itself where it is one, and each its key's found columns are read from, in turn. */
const heldWithin = (site: KeySite): ReadonlyArray<HeldSite> => {
	const key = site.kind === "bound" ? site.fields : site.kind === "delta" ? [] : site.key
	return [
		...(site.kind === "held" ? [site] : []),
		...Arr.flatMap(key, (k) => (k.source.kind === "found" ? heldWithin(k.source.site) : []))
	]
}

/** The locks a borrow takes: the box's, and the derived unit of S (BorrowLock `rows`), under which no site is held. */
const BORROWED: Arr.NonEmptyReadonlyArray<BorrowLock> = [...LOCKS, { kind: "rows", relation: "S" }]

const borrowGen: Gen<Borrow> = (s) => ({
	lock: s.draw(element(BORROWED)),
	mode: s.draw(element(["shared", "exclusive"] as const)),
	at: s.draw(element(["flight", "judge"] as const)),
	keys: Array.from({ length: s.draw(int(0, 2)) }, () => s.draw(siteGen))
})

/** A case: up to three members of one login and role, each with up to three borrows. */
export type Drawn = ReadonlyArray<{
	readonly at: MemberAt
	readonly borrows: ReadonlyArray<Borrow>
}>

/**
 * A case's members, each borrowing a derived unit in flight alone and then no lock at the judge, as memberBorrows
 * borrows: a judge borrow after a tuple lock would need it ranked before an advisory lock.
 */
export const drawnGen: Gen<Drawn> = (s) =>
	Array.from({ length: s.draw(int(1, 3)) }, (_, i) => {
		const borrows = Array.from({ length: s.draw(int(0, 3)) }, () => s.draw(borrowGen))
		const rows = Arr.some(borrows, (b) => b.lock.kind === "rows")
		return {
			at: { login: "l", role: "r", member: `m${i}` },
			borrows: Arr.map(borrows, (b): Borrow => (rows ? { ...b, at: "flight" } : b))
		}
	})

/** What a case reaches, as the oracle reads it off the drawn borrows. */
export type OrderFeature =
	| "an order with no edge"
	| "a flight lock before a judge lock"
	| "a held site's lock before the lock it keys"
	| "a found key's lookup's lock before the lock it keys"
	| "a tie broken by name"
	| "a lock only a held site names"
	| "a cycle of one"
	| "a cycle of several locks"
	| "a derived unit after every other lock"

/** One edge as the oracle states it: the names of its two locks, and the member that first needs it. */
export interface StatedEdge {
	readonly from: string
	readonly to: string
	readonly by: string
}

/** The lock order restated over a case (the oracle): its locks, its edges, and the least order by name, if any. */
export interface Expected {
	readonly edges: ReadonlyArray<StatedEdge>
	readonly order: ReadonlyArray<string> | undefined
	readonly features: ReadonlySet<OrderFeature>
}

/** Every order of `names`. */
const permutations = (names: ReadonlyArray<string>): ReadonlyArray<ReadonlyArray<string>> =>
	names.length === 0
		? [[]]
		: Arr.flatMap(names, (name, i) =>
				Arr.map(permutations([...names.slice(0, i), ...names.slice(i + 1)]), (rest) => [
					name,
					...rest
				])
			)

/** Two orders by their names, place by place. */
const byNames = Order.mapInput(Order.String, (order: ReadonlyArray<string>) =>
	Arr.join(order, "\u0000")
)

/**
 * The lock order over the drawn borrows, apart from the code (analysis/isolation/borrows.ts lockOrder's doc): every lock
 * a member borrows or holds a site under; an edge from each lock a member borrows in flight to each it borrows at the
 * judge, and from the lock of each held lookup a site reads, the site's own and each a key of it is found by in turn,
 * to the lock its borrow takes, each stated by the first member that needs it;
 * and, among every order of the locks that puts each edge's first lock before its second (none for an edge from a lock
 * to itself) and every derived unit's lock after every other lock, the least by name, place by place, found by trying
 * them all.
 */
export const expectedOf = (d: Drawn): Expected => {
	const features = new Set<OrderFeature>()
	const names = new Set<string>()
	const edges = new Map<string, StatedEdge>()
	for (const { at, borrows } of d) {
		for (const b of borrows) {
			names.add(lockName(b.lock))
		}
		for (const first of borrows) {
			for (const then of borrows) {
				if (first.at !== "flight" || then.at !== "judge") {
					continue
				}
				features.add("a flight lock before a judge lock")
				const e = { from: lockName(first.lock), to: lockName(then.lock), by: at.member }
				edges.getOrInsert(`${e.from}|${e.to}`, e)
			}
		}
		for (const b of borrows) {
			for (const held of Arr.flatMap(b.keys, (site) =>
				Arr.map(heldWithin(site), (lookup) => ({ lookup, found: lookup !== site }))
			)) {
				features.add(
					held.found
						? "a found key's lookup's lock before the lock it keys"
						: "a held site's lock before the lock it keys"
				)
				const e = { from: lockName(held.lookup.under), to: lockName(b.lock), by: at.member }
				edges.getOrInsert(`${e.from}|${e.to}`, e)
				if (!Arr.some(d, (m) => Arr.some(m.borrows, (o) => lockName(o.lock) === e.from))) {
					features.add("a lock only a held site names")
				}
				names.add(e.from)
			}
		}
	}
	if (edges.size === 0) {
		features.add("an order with no edge")
	}
	/** Whether an order puts every derived unit's lock (BorrowLock `rows`) after every other lock. */
	const rowsLast = (order: ReadonlyArray<string>): boolean => {
		const rows = Arr.filter(order, (n) => Str.startsWith("rows ")(n))
		return Arr.every(rows, (r) =>
			Arr.every(order, (n) => Str.startsWith("rows ")(n) || order.indexOf(n) < order.indexOf(r))
		)
	}
	if (Arr.some([...names], (n) => Str.startsWith("rows ")(n)) && names.size > 1) {
		features.add("a derived unit after every other lock")
	}
	const valid = Arr.filter(
		permutations([...names]),
		(order) =>
			rowsLast(order) &&
			Arr.every([...edges.values()], (e) => order.indexOf(e.from) < order.indexOf(e.to))
	)
	const order = Arr.isReadonlyArrayNonEmpty(valid) ? Arr.min(valid, byNames) : undefined
	if (order !== undefined && edges.size > 0 && valid.length > 1) {
		features.add("a tie broken by name")
	}
	if (order === undefined) {
		features.add(
			Arr.some([...edges.values()], (e) => e.from === e.to)
				? "a cycle of one"
				: "a cycle of several locks"
		)
	}
	return { edges: [...edges.values()], order, features }
}

/** An edge the code returns as the oracle states it. */
export const statedOf = (e: OrderEdge): StatedEdge => ({
	from: lockName(e.from),
	to: lockName(e.to),
	by: e.by.member
})
