/** What the property of shadowed-count.test.ts reads: its schema, its box and each case's call. */
import { element, type Gen } from "@bjornpagen/testing/gen"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { drawn, int4, natural } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import {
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

/** What the call inserts beside the owner: nothing, or a Member of its family. */
export type Beside = "alone" | "with a member"

export const shadowGen: Gen<Beside> = (source) =>
	source.draw(element(["alone", "with a member"] as const))

/**
 * The schema under `name`: the mutable Owner(o, by), inside the unit Owners, owns the counted family of Member by `o`
 * at `members`; the writer inserts it through Shadow, which names `o` `members`, the name of Owner's count, beside the
 * Members of its family.
 */
export const shadowAt = (name: string) => {
	const Owner = relation("Owner", { o: int4, by: int4, members: drawn(natural) }, ["o"])
	const Member = relation("Member", { id: int4, o: int4 }, ["id"])
	const base = schema(
		name,
		[Owner, Member],
		[counted(on(Member, "o"), fin(Owner, "members")), unit("Owners", { o: int4 }), mutable(Owner)]
	)
	const shadow = query(base).rule((r) => {
		const { o, by } = v(Owner, "shadow")
		return r.match(Owner, { o, by }).find({ members: o, by })
	})
	const writer = role(
		base,
		"writer",
		{ Owner, Member, Shadow: shadow },
		{ writes: { Shadow: "insert", Member: "insert" }, contexts: [], scope: {} }
	)
	const owners = ChangeSet.empty(writer).insert(writer.relations.Shadow, [])
	return {
		Owner,
		Member,
		base,
		login: login(base, "shadow_app", [writer], {
			connections: 1000,
			sla: { millis: 600_000 },
			workload: [
				workload(writer, {
					alone: owners,
					withMember: owners.insert(writer.relations.Member, [])
				})
			]
		})
	}
}

/** The schema installed once per member through its generated migration, each case's clone of it. */
export const shadowTemplate = migratedOnceTemplate({
	declaredIn: import.meta,
	name: "entry shadowed count",
	stored: [],
	live: [],
	options: {
		label: "shadow",
		first: (name) => {
			const at = shadowAt(name)
			return { schema: at.base, logins: [at.login] }
		},
		later: [],
		apply: { kind: "noPlaceholders" },
		declared: () => noDeclarations
	}
})

/** The owner every case inserts through Shadow, its `o` stated as `members`. */
export const stated = { members: 7, by: 1 } as const
