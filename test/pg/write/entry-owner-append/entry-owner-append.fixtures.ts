/** What the property of entry-owner-append.test.ts reads: its schema, its box and each case's call and model. */
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { drawn, int4, natural } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import {
	counted,
	fin,
	login,
	on,
	ordered,
	relation,
	role,
	schema
} from "#compiler/public/schema.ts"
import { workload } from "#compiler/public/workload.ts"
import { migratedOnceTemplate } from "#test/support/installed.ts"
import { noDeclarations } from "#test/support/migrate/kit.ts"

/** How the writer inserts Owner: whole, through the query entry MyOwner of its fields, or through Renamed, which names
 * them `key` and `author`. */
type OwnerPath = "whole" | "entry" | "renamed"

/** What the call appends to the owner's families in its stratum: Members inserted whole, or Lines nested under a Sheet. */
type Appended = "members" | "nested lines"

/** Where the call's owner and Members come from: arrays of its facts, or queries over its relation parameters `owners`
 * and `members`, so the family statement draws the owner's count from rows no host holds. */
type Source = "arrays" | "queries"

export interface AppendCase {
	readonly owner: OwnerPath
	readonly appended: Appended
	readonly source: Source
}

const cases: Arr.NonEmptyReadonlyArray<AppendCase> = Arr.flatMap(
	["whole", "entry", "renamed"] as const,
	(owner) => [
		...Arr.map(["members", "nested lines"] as const, (appended) => ({
			owner,
			appended,
			source: "arrays" as const
		})),
		{ owner, appended: "members" as const, source: "queries" as const }
	]
)

export const appendGen: Gen<AppendCase> = (source) => source.draw(element(cases))

/**
 * The schema under `name`: the immutable Owner(o, by) owns two counted families, of Member by `o` at `members` and of
 * Line by `o` at `lines`; Sheet owns the ordered family of Line by `sheet` at `count`, so an insert of a Sheet nests
 * Lines, each appended to its Owner's family as a Member's own insert appends it. Three writers insert them, `whole`
 * holding Owner whole, `entry` writing it through MyOwner, a query entry of its fields, and `renamed` through Renamed,
 * which names them `key` and `author`, each one stratum inserting an owner beside the rows it appends to it.
 */
export const appendsAt = (name: string) => {
	const Owner = relation(
		"Owner",
		{ o: int4, by: int4, members: drawn(natural), lines: drawn(natural) },
		["o"]
	)
	const Member = relation("Member", { id: int4, o: int4 }, ["id"])
	const Sheet = relation("Sheet", { id: int4, count: drawn(natural) }, ["id"])
	const Line = relation("Line", { id: int4, sheet: int4, at: drawn(natural), o: int4 }, ["id"])
	const base = schema(
		name,
		[Owner, Member, Sheet, Line],
		[
			counted(on(Member, "o"), fin(Owner, "members")),
			counted(on(Line, "o"), fin(Owner, "lines")),
			ordered(on(Line, "sheet", "at"), fin(Sheet, "count"))
		]
	)
	const myOwners = query(base).rule((r) => {
		const { o, by } = v(Owner, "mine")
		return r.match(Owner, { o, by }).find({ o, by })
	})
	const renamed = query(base).rule((r) => {
		const { o, by } = v(Owner, "named")
		return r.match(Owner, { o, by }).find({ key: o, author: by })
	})
	const entries = { Owner, Member, Sheet, Line, MyOwner: myOwners, Renamed: renamed }
	const members = { Member: "insert", Sheet: "insert", Line: "insert" } as const
	const whole = role(base, "whole", entries, {
		writes: { Owner: "insert", ...members },
		contexts: [],
		scope: {}
	})
	const entry = role(base, "entry", entries, {
		writes: { MyOwner: "insert", ...members },
		contexts: [],
		scope: {}
	})
	const named = role(base, "renamed", entries, {
		writes: { Renamed: "insert", ...members },
		contexts: [],
		scope: {}
	})
	const wholeOwner = ChangeSet.empty(whole).insert(whole.relations.Owner, [])
	const entryOwner = ChangeSet.empty(entry).insert(entry.relations.MyOwner, [])
	const namedOwner = ChangeSet.empty(named).insert(named.relations.Renamed, [])
	/** The call's owners and Members as queries over its relation parameters `owners` (o, by) and `members` (id, o). */
	const givenMembers = query(base).rule((r) => {
		const given = r.relation("members", { id: Member.fields.id, o: Member.fields.o })
		const { id, o } = v(given, "m")
		return r.match(given, { id, o }).find({ id, o })
	})
	const givenOwners = query(base).rule((r) => {
		const given = r.relation("owners", { o: Owner.fields.o, by: Owner.fields.by })
		const { o, by } = v(given, "g")
		return r.match(given, { o, by }).find({ o, by })
	})
	const givenRenamed = query(base).rule((r) => {
		const given = r.relation("owners", { o: Owner.fields.o, by: Owner.fields.by })
		const { o, by } = v(given, "g")
		return r.match(given, { o, by }).find({ key: o, author: by })
	})
	return {
		Owner,
		Member,
		Line,
		base,
		login: login(base, "append_app", [whole, entry, named], {
			connections: 1000,
			sla: { millis: 600_000 },
			workload: [
				workload(whole, {
					wholeMembers: wholeOwner.insert(whole.relations.Member, []),
					wholeLines: wholeOwner.insert(whole.relations.Sheet, []),
					wholeQueried: ChangeSet.empty(whole)
						.insert(whole.relations.Owner, givenOwners)
						.insert(whole.relations.Member, givenMembers)
				}),
				workload(entry, {
					entryMembers: entryOwner.insert(entry.relations.Member, []),
					entryLines: entryOwner.insert(entry.relations.Sheet, []),
					entryQueried: ChangeSet.empty(entry)
						.insert(entry.relations.MyOwner, givenOwners)
						.insert(entry.relations.Member, givenMembers)
				}),
				workload(named, {
					renamedMembers: namedOwner.insert(named.relations.Member, []),
					renamedLines: namedOwner.insert(named.relations.Sheet, []),
					renamedQueried: ChangeSet.empty(named)
						.insert(named.relations.Renamed, givenRenamed)
						.insert(named.relations.Member, givenMembers)
				})
			]
		})
	}
}

/** The schema installed once per member through its generated migration, each case's clone of it. */
export const appendsTemplate = migratedOnceTemplate({
	declaredIn: import.meta,
	name: "entry owner append",
	options: {
		label: "appends",
		first: (name) => {
			const appends = appendsAt(name)
			return { schema: appends.base, logins: [appends.login] }
		},
		later: [],
		apply: { kind: "noPlaceholders" },
		declared: () => noDeclarations
	}
})

/** The owner every case inserts and the two rows it appends to it. */
export const owner = { o: 1, by: 1 } as const
export const appendedIds = [1, 2] as const
