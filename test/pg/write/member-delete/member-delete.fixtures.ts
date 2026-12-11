/** What member-delete.test.ts reads: a counted family whose owner and members carry a payload, and a plain relation. */
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { drawn, int4, natural } from "#compiler/public/fields.ts"
import { counted, fin, mutable, on, relation, schema, unit } from "#compiler/public/schema.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { fullWorldTemplate } from "#test/support/installed.ts"

/** An owner, its payload `label` and its family's count `n`. */
export const Own = relation("Own", { owner: int4, label: int4, n: drawn(natural) }, ["owner"])
/** A member of Own's counted family, its payload `note`. */
export const Item = relation("Item", { owner: int4, k: int4, note: int4 }, ["owner", "k"])
/** A relation in no family, its payload `note`. */
export const Plain = relation("Plain", { owner: int4, note: int4 }, ["owner"])

export const declaredSchema = (name: string) =>
	schema(
		name,
		[Own, Item, Plain],
		[
			counted(on(Item, "owner"), fin(Own, "n")),
			mutable(Own),
			mutable(Item),
			mutable(Plain),
			unit("Held", { owner: int4 }, "keyed")
		]
	)

export const memberDeleteTemplate = fullWorldTemplate({
	declaredIn: import.meta,
	name: "memberdelete",
	fixture: declaredSchema("MemberDelete"),
	programs: {},
	contexts: [],
	label: "memberdelete",
	ambient: ordinarySession
})

/** The relation a case deletes from: a family's member, its owner, or a relation in no family. */
type Target = "member" | "owner" | "plain"
/** The deleted fact: the stored row itself, or its key with a payload no stored row holds. */
type Named = "stored" | "stale"

export interface Sketch {
	readonly target: Target
	readonly named: Named
	/** The member's key `k` a member's delete names. */
	readonly k: 1 | 2 | 3
}

export type Feature = `${Target} ${Named}`
export const features: ReadonlyArray<Feature> = [
	"member stored",
	"member stale",
	"owner stored",
	"owner stale",
	"plain stored",
	"plain stale"
]
export const featureOf = (s: Sketch): Feature => `${s.target} ${s.named}`

export const sketchGen: Gen<Sketch> = (s) => ({
	target: s.draw(element(["member", "owner", "plain"] as const)),
	named: s.draw(element(["stored", "stale"] as const)),
	k: s.draw(element([1, 2, 3] as const))
})

/** The seed every case starts from: one owner, three members and a plain row, every payload 0. */
export const seeded = {
	Own: [{ owner: 1, label: 0 }],
	Item: [
		{ owner: 1, k: 1, note: 0 },
		{ owner: 1, k: 2, note: 0 },
		{ owner: 1, k: 3, note: 0 }
	],
	Plain: [{ owner: 1, note: 0 }]
} as const

/** The payload a case's fact holds: the stored row's 0, or a stale 9. */
const payload = (named: Named): number => (named === "stored" ? 0 : 9)

/** The delete a case makes, by relation. */
export const deleted = (s: Sketch) => {
	switch (s.target) {
		case "member":
			return { Item: [{ owner: 1, k: s.k, note: payload(s.named) }] }
		case "owner":
			return { Own: [{ owner: 1, label: payload(s.named) }] }
		case "plain":
			return { Plain: [{ owner: 1, note: payload(s.named) }] }
	}
}

/** The state a case leaves, by the specification: a deletion is exact fact identity, so a stale fact deletes nothing;
 * a stored member's delete recounts its owner, and a stored owner's removes its unit, every member of it. */
export const expected = (s: Sketch) => {
	const seed = {
		Own: [{ owner: 1, label: 0, n: 3n }],
		Item: seeded.Item,
		Plain: seeded.Plain
	}
	if (s.named === "stale") {
		return { outcome: "unchanged", state: seed } as const
	}
	switch (s.target) {
		case "member":
			return {
				outcome: "accepted",
				state: {
					...seed,
					Own: [{ owner: 1, label: 0, n: 2n }],
					Item: Arr.filter(seeded.Item, (i) => i.k !== s.k)
				}
			} as const
		case "owner":
			return { outcome: "accepted", state: { ...seed, Own: [], Item: [] } } as const
		case "plain":
			return { outcome: "accepted", state: { ...seed, Plain: [] } } as const
	}
}
