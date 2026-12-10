/**
 * An installed fixture's role writes exactly the relations its programs write (bench/query/support/kit.ts
 * installFixture): the relations its installation grants the role a privilege that writes (INSERT, UPDATE or DELETE)
 * are the relations the ChangeSets of its login's workload write, by the compiler's own account of those writes, each
 * member's and each family write it implies (program/isolation/borrows.ts installationWrites, ServedWrites). A relation
 * no program writes is then one no call changes, so a read of it is sealed (analysis/isolation/seals.ts ReadSeal
 * `unwritten`), where a role writing every relation (worlds.ts fullWorld) left every read of one racing a write no call
 * makes.
 *
 * Each case serves a set of programs over Shop: a sequence's owner inserted with its members nested under it, a
 * counted family's member inserted, the counted family's owner put, the sequence's owner deleted as a unit's root with
 * the members below it, an open relation deleted, a closed relation inserted into, and a read of it; each, or none of
 * them. The installation is drafted as `grizzle generate` drafts the version installFixture installs (kit.ts
 * fixtureVersion, its role writing fixtureWrites), with no database (test/support/compiled-served.ts
 * compiledInstallation), and its writes are read off its InstalledBorrows.
 *
 * Oracle: second implementation, the compiler's ServedWrites, which reads the served ChangeSets over the law model's
 * families: every relation the role holds a writing privilege on is written by a served ChangeSet (WrittenBy `served`,
 * stating an insert, an update or a deletion), none `direct`, the privilege of a role no ChangeSet of which writes; and
 * every relation a member names is granted, which the compile refuses otherwise (OutsideRole). The box is exhausted:
 * every subset of the programs.
 *
 * Features: each program served, and a set serving no ChangeSet.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { boolean, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Record as Rec, String as Str } from "effect"
import { builtLogin } from "#adapter/served/login.ts"
import { fixtureVersion, fixtureWrites } from "#bench/query/support/kit.ts"
import { firstCodebook } from "#compiler/ir/codes.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { drawn, int4, natural } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import {
	counted,
	fin,
	mutable,
	on,
	ordered,
	relation,
	schema,
	unit
} from "#compiler/public/schema.ts"
import { rostersOf } from "#compiler/schema/own.ts"
import { changeSetDesc } from "#compiler/write/changeset/value.ts"
import { succeeded } from "#test/support/assert.ts"
import { compiledInstallation } from "#test/support/compiled-served.ts"

const Owner = relation("Owner", { id: int4, members: drawn(natural) }, ["id"])
const Item = relation("Item", { owner: int4, at: drawn(natural), payload: int4 }, ["owner", "at"])
const Group = relation("Group", { id: int4, size: drawn(natural) }, ["id"])
const Tag = relation("Tag", { grp: int4, id: int4, payload: int4 }, ["grp", "id"])
const Mark = relation("Mark", { id: int4, v: int4 }, ["id"])
const Log = relation("Log", { id: int4 }, ["id"])

/** A shop: a sequence of Items under each Owner, a counted family of Tags in each Group, both open in a unit, Mark open
 * in one, and Log closed. */
const Shop = schema(
	"Shop",
	[Owner, Item, Group, Tag, Mark, Log],
	[
		ordered(on(Item, "owner", "at"), fin(Owner, "members")),
		counted(on(Tag, "grp"), fin(Group, "size")),
		unit("Id", { id: int4 }, "keyed"),
		unit("Owner", { owner: int4 }, "keyed"),
		unit("Grp", { grp: int4 }, "keyed"),
		mutable(Owner),
		mutable(Item),
		mutable(Group),
		mutable(Tag),
		mutable(Mark)
	]
)

/** The programs a case may serve, by name. */
const programs = {
	"a sequence's owner inserted": ChangeSet.empty(Shop).insert(Owner, [
		{ id: 1, members: [{ payload: 1 }] }
	]),
	"a counted member inserted": ChangeSet.empty(Shop).insert(Tag, [{ id: 1, grp: 1, payload: 1 }]),
	"a counted owner put": ChangeSet.empty(Shop).put(Group, [{ id: 1 }]),
	"a unit's root deleted": ChangeSet.empty(Shop).delete(Owner, [{ id: 1 }]),
	"an open relation deleted": ChangeSet.empty(Shop).delete(Mark, [{ id: 1, v: 1 }]),
	"a closed relation inserted": ChangeSet.empty(Shop).insert(Log, [{ id: 1 }]),
	"a read": query(Shop).rule((r) => {
		const { id } = v(Log, "log")
		return r.match(Log, { id }).find({ id })
	})
} as const

type Program = keyof typeof programs

const names: ReadonlyArray<Program> = [
	"a sequence's owner inserted",
	"a counted member inserted",
	"a counted owner put",
	"a unit's root deleted",
	"an open relation deleted",
	"a closed relation inserted",
	"a read"
]

type WritesFeature = Program | "no ChangeSet"

/** A case: whether it serves each program. */
const servedGen: Gen<ReadonlyArray<Program>> = (source) =>
	Arr.filter(names, () => source.draw(boolean))

/** The relations a ChangeSet's members name. */
const membersOf = (program: unknown): ReadonlyArray<string> =>
	Arr.flatMap(changeSetDesc(program)?.strata ?? [], (s) => Arr.map(s.members, (m) => m.relation))

/** An installed fixture's role writes exactly the relations its programs write. */
export const anInstalledFixturesRoleWritesExactlyTheRelationsItsProgramsWrite = property.exhaust(
	finite(servedGen),
	{
		needs: {},
		box: "every subset of seven programs over Shop: a sequence's owner inserted, a counted member inserted, a counted owner put, a unit's root deleted, an open relation deleted, a closed relation inserted, a read",
		situations: [...names, "no ChangeSet"] satisfies ReadonlyArray<Reached<WritesFeature>>,
		check: (_, c: Case<WritesFeature>) => (drawn) =>
			Effect.sync(() => {
				for (const name of drawn) {
					c.note(name)
				}
				const served = Rec.fromEntries(Arr.map(drawn, (name) => [name, programs[name]] as const))
				if (Arr.every(Rec.values(served), (p) => changeSetDesc(p) === undefined)) {
					c.note("no ChangeSet")
				}
				const version = fixtureVersion(Shop, served, fixtureWrites(Shop, served, {}), () => [])(
					"Shop"
				)
				const built = defined(builtLogin(version.logins[0]), "the fixture's login")
				const owned = succeeded(built.base.content.owned(), "the fixture's base")
				const { installation } = Effect.runSync(
					compiledInstallation(built, owned, firstCodebook(rostersOf(owned)))
				)
				const writes = installation.borrows.writes
				const granted = Arr.map(writes, (w) => w.relation)
				const written = Arr.filter(writes, (w) =>
					w.by.kind === "served" ? w.by.inserts || w.by.updates || w.by.deletes.length > 0 : false
				)
				assert.deepEqual(
					granted,
					Arr.map(written, (w) => w.relation),
					"the role holds a writing privilege only on what its ChangeSets write"
				)
				const named = Arr.sort(Arr.dedupe(Arr.flatMap(Rec.values(served), membersOf)), Str.Order)
				assert.deepEqual(
					Arr.filter(named, (r) => !granted.includes(r)),
					[],
					"every relation a member writes is granted"
				)
			}),
		oracle: {
			kind: "second-implementation",
			name: "the compiler's ServedWrites: every granted relation a served ChangeSet writes, none direct"
		},
		kept: [],
		kills: [
			{
				file: "bench/query/support/kit.ts",
				original: "): RoleWrites => mergedWrites(programWrites(schema, programs), stated)\n",
				replacement:
					'): RoleWrites => mergedWrites(programWrites(schema, programs), { ...stated, Log: "insert" })\n',
				why: "A fixture's role granted an insert into Log beside its programs' writes, as a full world grants every relation, holds a privilege no program writes by."
			},
			{
				file: "test/support/worlds.ts",
				original:
					'\t\tArr.flatMap(written, (m) => (m.op === "insert" ? reached(m.relation, (f) => f.ordered) : [])),\n',
				replacement: '\t\tArr.flatMap(written, (m) => (m.op === "insert" ? [m.relation] : [])),\n',
				why: "An insert of a sequence's owner writes the members nested under it: a role leaving them out is refused (OutsideRole)."
			},
			{
				file: "test/support/worlds.ts",
				original: "\t\t\t\t\t\t? reached(m.relation, () => true)\n",
				replacement: "\t\t\t\t\t\t? [m.relation]\n",
				why: "A delete of a unit's root deletes every row nested below it: a role leaving the members out is refused (OutsideRole)."
			}
		]
	}
)
