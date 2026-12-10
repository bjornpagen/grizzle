/** What the property of put-recount.test.ts reads: its schema, its box of cases, and each case's seed, call and rows. */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { Logic, Type } from "#compiler/public/compute.ts"
import { accumulated, drawn, generated, int4, int8, natural } from "#compiler/public/fields.ts"
import {
	check,
	contained,
	counted,
	fin,
	mutable,
	on,
	ordered,
	relation,
	schema,
	unit
} from "#compiler/public/schema.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { fullWorldTemplate } from "#test/support/installed.ts"

/** The owners, each keyed by `owner`, `n` the count of its counted family of items, `v` the payload its put sets. */
export const Fall = relation("Fall", { owner: int4, v: int4, n: drawn(natural) }, ["owner"])
export const Rise = relation("Rise", { owner: int4, v: int4, n: drawn(natural) }, ["owner"])
export const Both = relation("Both", { owner: int4, v: int4, n: drawn(natural) }, ["owner"])

/**
 * An owner of a counted family of its items (`n`) and an ordered family of its marks (`m`), whose `g`, the greater of
 * `v` and its marks' count, its items copy: a copy the database draws (schedule.ts CopySource `drawn`), as it reads a
 * count.
 */
export const Copy = relation.generated(
	"Copy",
	{ owner: int4, v: int8, n: drawn(natural), m: drawn(natural) },
	["owner"],
	(r) => ({ g: generated(int8, Logic.greatest(r.v, Type.base(r.m))) })
)

/** Each owner's items, keyed by their owner and `k`. */
export const FallItem = relation("FallItem", { owner: int4, k: int4 }, ["owner", "k"])
export const RiseItem = relation("RiseItem", { owner: int4, k: int4 }, ["owner", "k"])
export const BothItem = relation("BothItem", { owner: int4, k: int4 }, ["owner", "k"])
/** Copy's items, each copying its owner's `g` as `c`, and its marks. */
export const CopyItem = relation("CopyItem", { owner: int4, k: int4, c: accumulated(int8, 0n) }, [
	"owner",
	"k"
])
const CopyMark = relation("CopyMark", { owner: int4, k: int4, i: drawn(natural) }, ["owner", "k"])

/**
 * The schema under `name`: each owner's counted family of its items and its check over its count and its `v`, every
 * relation mutable, each owner with its items in the unit Held at its key:
 * - Fall's `n < 3 or v >= 0`, which a put of v -1 breaks beside a count of 3, and holds beside one of 2;
 * - Rise's `n >= 3 or v >= 0`, which a put of v -1 breaks beside a count of 2, and holds beside one of 3;
 * - Both's `(n >= 3) = (v < 0)`, which holds at (2, 0) and at (3, -1), and breaks at (2, -1) and at (3, 0), so a
 *   write of the count alone or of the payload alone breaks it between the two;
 * - Copy's items, each holding its owner's `g` as `c` (contained on CopyItem's (owner, c) in Copy's (owner, g)), and its
 *   ordered marks, the count `g` reads.
 */
export const declaredSchema = (name: string) =>
	schema(
		name,
		[Fall, FallItem, Rise, RiseItem, Both, BothItem, Copy, CopyItem, CopyMark],
		[
			counted(on(FallItem, "owner"), fin(Fall, "n")),
			counted(on(RiseItem, "owner"), fin(Rise, "n")),
			counted(on(BothItem, "owner"), fin(Both, "n")),
			counted(on(CopyItem, "owner"), fin(Copy, "n")),
			ordered(on(CopyMark, "owner", "i"), fin(Copy, "m")),
			contained(on(CopyItem, "owner", "c"), on(Copy, "owner", "g")),
			check("FallHolds", Fall, (r) => Logic.or([Logic.lt(r.n, 3n), Logic.ge(r.v, 0)])),
			check("RiseHolds", Rise, (r) => Logic.or([Logic.ge(r.n, 3n), Logic.ge(r.v, 0)])),
			check("BothHolds", Both, (r) =>
				Logic.or([
					Logic.and([Logic.ge(r.n, 3n), Logic.lt(r.v, 0)]),
					Logic.and([Logic.lt(r.n, 3n), Logic.ge(r.v, 0)])
				])
			),
			mutable(Fall),
			mutable(FallItem),
			mutable(Rise),
			mutable(RiseItem),
			mutable(Both),
			mutable(BothItem),
			mutable(Copy),
			mutable(CopyItem),
			mutable(CopyMark),
			unit("Held", { owner: int4 }, "keyed")
		]
	)

const declared = declaredSchema("PutRecount")

/** The schema installed once per member with its full world's login (install-migrate.ts installedTemplate). */
export const putRecountTemplate = fullWorldTemplate({
	declaredIn: import.meta,
	name: "putrecount",
	fixture: declared,
	programs: {},
	contexts: [],
	label: "putrecount",
	ambient: ordinarySession
})

/**
 * A case: an owner's put of v -1 beside a delete of one of its three items (`fall`), or beside an insert of a third
 * item (`rise`, `both`), each from v 0; or `vanished`, a Rise owner holding no item put at v 5 beside an insert of its
 * first item, while a direct transaction holding the owner's row deletes it; or `copy`, a Copy owner at v 0 holding two
 * marks and no item put at v 5 beside an insert of its first item, which copies the owner's `g` as the put leaves it, 5 where the stored owner's is 2.
 */
type PutCase = "fall" | "rise" | "both" | "copy" | "vanished"

/** The box, exhausted: every case. */
export const putCaseGen: Gen<PutCase> = (s) =>
	s.draw(element(["fall", "rise", "both", "copy", "vanished"] as const))

export type PutFeature =
	| "a member's delete lowering the count a check reads beside the payload"
	| "a member's insert raising the count a check reads beside the payload"
	| "a check a write of the count or the payload alone breaks"
	| "a member's copy of a generated field over the payload and another family's count"
	| "a put whose stored row a concurrent transaction deletes"

/** What a case reaches. */
export const featureOf = (c: PutCase): PutFeature => {
	switch (c) {
		case "fall":
			return "a member's delete lowering the count a check reads beside the payload"
		case "rise":
			return "a member's insert raising the count a check reads beside the payload"
		case "both":
			return "a check a write of the count or the payload alone breaks"
		case "copy":
			return "a member's copy of a generated field over the payload and another family's count"
		case "vanished":
			return "a put whose stored row a concurrent transaction deletes"
	}
}

/** The owner every case writes. */
export const owner = 1

/** The items of `count`, 1 to `count`, under the owner. */
export const itemsOf = (
	count: number
): ReadonlyArray<{ readonly owner: number; readonly k: number }> =>
	Array.from({ length: count }, (_, i) => ({ owner, k: i + 1 }))
