/**
 * An insert of a family's owner writes rows of the family's member exactly where the family is a sequence, whose
 * members travel nested in order under their owner's; a counted family's members never travel with their owner, its
 * count's upkeep writing the owner's own row. The installation's record of a served ChangeSet's writes
 * (program/isolation/borrows.ts installationWrites, ServedWrites) reads what an insert writes as the write compiler
 * does (ir/family.ts insertedBy), so an owner's insert records an insert of its counted members nowhere, and the runtime
 * compile, which reads each ChangeSet's writes through the same ServedWrites (recordedChanges), finds every write a
 * listed ChangeSet makes recorded.
 *
 * The box: Owner(owner) counting or ordering its Members(id, owner), each relation mutable and its own unit at its key;
 * role app inserts Owners (`add`, Owner's facts from an array, the ordered family's members nested, none) and deletes a
 * Member from an array (`drop`), so app holds a privilege on Member and the record names Member however its inserts are
 * read: 2 cases.
 *
 * Oracle: the specification. Member's record (core/certificate.ts WrittenBy `served`) inserts exactly where the family
 * is ordered: an ordered Owner's insert nests its members; a counted one's inserts none, and only drop writes Member,
 * deleting rows of it. Red at main 964a4ad0: the counted Owner's insert recorded an insert of Member, every family an
 * owner owns read as travelling with its insert.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case as PropertyCase, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { installationWrites } from "#compiler/program/isolation/borrows.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { drawn, int4, natural } from "#compiler/public/fields.ts"
import {
	counted,
	fin,
	login,
	mutable,
	on,
	ordered,
	relation,
	role,
	schema,
	unit
} from "#compiler/public/schema.ts"
import { workload } from "#compiler/public/workload.ts"
import { succeeded } from "#test/support/assert.ts"
import { changeLogin } from "#test/support/change-login.ts"

type Family = "counted" | "ordered"

type Feature = "Member counted by Owner" | "Member ordered by Owner"

const familyGen: Gen<Family> = (s) => s.draw(element(["counted", "ordered"] as const))

const Owner = relation("Owner", { owner: int4, n: drawn(natural) }, ["owner"])
const Counted = relation("Member", { id: int4, owner: int4 }, ["id"])
const Ordered = relation("Member", { id: int4, owner: int4, at: drawn(natural) }, ["id"])

/** The relations every case's schema declares beside its family. */
const statements = [
	mutable(Owner),
	unit("Owner", { owner: int4 }, "keyed"),
	unit("Member", { id: int4 }, "keyed")
] as const

/** The login of a case: app inserting Owners and deleting a Member from an array, over the family as drawn. */
const loginOf = (family: Family) => {
	switch (family) {
		case "counted": {
			const s = schema(
				"Served",
				[Owner, Counted],
				[counted(on(Counted, "owner"), fin(Owner, "n")), mutable(Counted), ...statements]
			)
			const app = role(
				s,
				"app",
				{ Owner, Member: Counted },
				{ writes: { Owner: "write", Member: "write" }, contexts: [], scope: {} }
			)
			return login(s, "server", [app], {
				connections: 1000,
				sla: { millis: 600_000 },
				workload: [
					workload(app, {
						add: ChangeSet.empty(app).insert(app.relations.Owner, [{ owner: 1 }]),
						drop: ChangeSet.empty(app).delete(app.relations.Member, [{ id: 1, owner: 1 }])
					})
				]
			})
		}
		case "ordered": {
			const s = schema(
				"Served",
				[Owner, Ordered],
				[ordered(on(Ordered, "owner", "at"), fin(Owner, "n")), mutable(Ordered), ...statements]
			)
			const app = role(
				s,
				"app",
				{ Owner, Member: Ordered },
				{ writes: { Owner: "write", Member: "write" }, contexts: [], scope: {} }
			)
			return login(s, "server", [app], {
				connections: 1000,
				sla: { millis: 600_000 },
				workload: [
					workload(app, {
						add: ChangeSet.empty(app).insert(app.relations.Owner, [{ owner: 1, n: [] }]),
						drop: ChangeSet.empty(app).delete(app.relations.Member, [{ id: 1, owner: 1 }])
					})
				]
			})
		}
	}
}

/** An owner's insert records an insert of its family's members exactly where the family is a sequence. */
export const anOwnersInsertRecordsAnInsertOfItsFamilysMembersExactlyWhereTheFamilyIsASequence =
	property.exhaust(finite(familyGen), {
		box: "Owner counting or ordering its Members, each mutable and its own unit; app inserting Owners from an array and deleting a Member from an array",
		needs: {},
		situations: ["Member counted by Owner", "Member ordered by Owner"] satisfies ReadonlyArray<
			Reached<Feature>
		>,
		check: (_, k: PropertyCase<Feature>) => (family: Family) =>
			Effect.sync(() => {
				k.note(family === "counted" ? "Member counted by Owner" : "Member ordered by Owner")
				const served = changeLogin(loginOf(family))
				const writes = succeeded(
					installationWrites(served.artifacts, [served]),
					"the installation's writes"
				)
				assert.deepEqual(
					Arr.map(
						Arr.filter(writes, (w) => w.relation === "Member"),
						(w) => (w.by.kind === "served" ? w.by.inserts : "direct")
					),
					[family === "ordered"],
					`Member ${family} by Owner: the record inserts Member exactly where Owner's insert nests it`
				)
			}),
		oracle: {
			kind: "specification",
			name: "an insert writes its own row and the members of every sequence its nesting reaches, never a counted family's, whose count's upkeep writes the owner's own row"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/isolation/borrows.ts",
				original: "\t\t\t\t\tfor (const r of insertedBy(this.#families, relation)) {\n",
				replacement: "\t\t\t\t\tfor (const r of [relation, ...members]) {\n",
				why: "An owner's insert recorded as inserting the members of every family it owns, a counted family's among them: the record holds an insert no call makes, which every proof over the member reads as another call's, and generate and a runtime compile that bound the record to the granted relations disagreed on it."
			}
		]
	})
