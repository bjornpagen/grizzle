/** What the property of crossed-name.test.ts reads: its schema, its box and each case's call. */
import { element, type Gen } from "@bjornpagen/testing/gen"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { Type } from "#compiler/public/compute.ts"
import { accumulated, drawn, generated, int4, int8, natural } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import {
	contained,
	counted,
	fin,
	login,
	mutable,
	on,
	relation,
	role,
	schema,
	unit
} from "#compiler/public/schema.ts"
import { workload } from "#compiler/public/workload.ts"
import { migratedOnceTemplate } from "#test/support/installed.ts"
import { noDeclarations } from "#test/support/migrate/kit.ts"

/** Which field of its target the entry's crossed field is named as: one a member copies, or one its family draws. */
export type Crossed = "a copied field" | "a drawn field"

export const crossedGen: Gen<Crossed> = (source) =>
	source.draw(element(["a copied field", "a drawn field"] as const))

/**
 * The schema under `name`, two owners each written through a query entry one of whose fields is named as another
 * field of its target than the one it binds:
 *
 * - the mutable Owner(o, tag, note), inside the unit Owners, owns the counted family of Member by `o` at `members`,
 *   each Member copying its owner's `tag`, which the family's additions statement reads off the owner's rows; the
 *   writer `copier` inserts it through Labelled, whose field `tag` binds Owner's `note` and `label` its `tag`.
 * - the immutable Holder(h, by) owns the counted family of Item by `h` at `items`, its generated `many` its count,
 *   which the host's fresh fill draws; the writer `drawer` inserts it through Tallied, whose field `many` binds
 *   Holder's `by` and `total` its `many`.
 *
 * Each writer inserts its owner beside its family's members in one stratum.
 */
export const crossedAt = (name: string) => {
	const Owner = relation("Owner", { o: int4, tag: int4, note: int4, members: drawn(natural) }, [
		"o"
	])
	const Member = relation("Member", { o: int4, id: int4, tag: accumulated(int4, 0) }, ["o", "id"])
	const Holder = relation.generated(
		"Holder",
		{ h: int4, by: int8, items: drawn(natural) },
		["h"],
		(r) => ({ many: generated(int8, Type.base(r.items)) })
	)
	const Item = relation("Item", { id: int4, h: int4 }, ["id"])
	const base = schema(
		name,
		[Owner, Member, Holder, Item],
		[
			counted(on(Member, "o"), fin(Owner, "members")),
			contained(on(Member, "o", "tag"), on(Owner, "o", "tag")),
			unit("Owners", { o: int4 }),
			mutable(Owner),
			mutable(Member),
			counted(on(Item, "h"), fin(Holder, "items"))
		]
	)
	const labelled = query(base).rule((r) => {
		const { o, tag, note } = v(Owner, "labelled")
		return r.match(Owner, { o, tag, note }).find({ o, tag: note, label: tag })
	})
	const tallied = query(base).rule((r) => {
		const { h, by, many } = v(Holder, "tallied")
		return r.match(Holder, { h, by, many }).find({ h, many: by, total: many })
	})
	const copier = role(
		base,
		"copier",
		{ Owner, Member, Labelled: labelled },
		{ writes: { Labelled: "insert", Member: "write" }, contexts: [], scope: {} }
	)
	const drawer = role(
		base,
		"drawer",
		{ Holder, Item, Tallied: tallied },
		{ writes: { Tallied: "insert", Item: "insert" }, contexts: [], scope: {} }
	)
	return {
		Owner,
		Member,
		Holder,
		base,
		login: login(base, "crossed_app", [copier, drawer], {
			connections: 1000,
			sla: { millis: 600_000 },
			workload: [
				workload(copier, {
					copied: ChangeSet.empty(copier)
						.insert(copier.relations.Labelled, [])
						.insert(copier.relations.Member, [])
				}),
				workload(drawer, {
					drawn: ChangeSet.empty(drawer)
						.insert(drawer.relations.Tallied, [])
						.insert(drawer.relations.Item, [])
				})
			]
		})
	}
}

/** The schema installed once per member through its generated migration, each case's clone of it. */
export const crossedTemplate = migratedOnceTemplate({
	declaredIn: import.meta,
	name: "entry crossed name",
	stored: [],
	live: [],
	options: {
		label: "crossed",
		first: (name) => {
			const at = crossedAt(name)
			return { schema: at.base, logins: [at.login] }
		},
		later: [],
		apply: { kind: "noPlaceholders" },
		declared: () => noDeclarations
	}
})

/** The Owner every copied case inserts through Labelled: its `note` 5 stated as `tag`, its `tag` 3 as `label`. */
export const labelledOwner = { o: 1, tag: 5, label: 3 } as const

/** The Holder every drawn case inserts through Tallied: its `by` 4 stated as `many`. */
export const talliedHolder = { h: 1, many: 4n } as const

/** The members every case appends to its owner. */
export const memberIds = [1, 2] as const
