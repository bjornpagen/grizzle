/**
 * A law that joins a written row to a group of another relation's rows referencing it, a containment the judge checks at
 * COMMIT among them, gathers that group (analysis/isolation/borrows.ts borrowedAt, referencedGroups), so every served
 * write of the referencing relation borrows the referenced row's place exclusively at the group of each row it makes,
 * and the member, compiled again over the installation so regrouped, holds the group's rows the law reads under the unit
 * it writes at the written row (witnessAt's sameUnit over writtenPlaces).
 *
 * The box, races' Item and Ref (test/support/schedules/write/support.ts): Item(id, label) and Ref(id, item), each under
 * the unit Id at its id, Item mutable, Ref closed, and Ref ⊆ Item at item → id, a law the judge checks at COMMIT, since
 * Item is mutable and no foreign key installs it. The role `app` puts and deletes Items; Ref's rows are inserted by a
 * served member of `app` (`addRef`), by no member though `app` may insert them, or by a second role `direct` with no
 * member, whose writes take no borrow. The judged member puts or deletes an Item: 3 × 2 = 6 cases.
 *
 * Oracle: the specification. A put of an Item keeps its id and sets only its label, a field the law does not read, so
 * it makes no Item absent under a Ref and breaks no witness, wherever the Refs come from (analysis/isolation/borrows.ts
 * updateMoves). Where a served member inserts Refs, a delete of an Item holds its law: it borrows Id exclusively at its
 * Item's id, and, compiled again over the installation its gathered group regroups, reads no group unheld; where no
 * served write makes a Ref present, no occurrence is exposed and it holds the law too; where `direct` inserts them, no
 * lock holds the Refs at the Item: it faults on the law at Ref, joined at Item(id) = Ref(item), its group gathered
 * still.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case as PropertyCase, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { int4 } from "#compiler/public/fields.ts"
import {
	contained,
	login,
	mutable,
	on,
	relation,
	role,
	schema,
	unit
} from "#compiler/public/schema.ts"
import { workload } from "#compiler/public/workload.ts"
import { changeLogin, compiledMembers } from "#test/support/change-login.ts"

interface Case {
	readonly judged: "putItem" | "deleteItem"
	readonly refs: "served" | "unwritten" | "direct"
}

type Feature =
	| "putItem judged"
	| "deleteItem judged"
	| "Refs inserted by a served member"
	| "Refs inserted by no member"
	| "Refs inserted by a direct role"

const caseGen: Gen<Case> = (s) => ({
	judged: s.draw(element(["putItem", "deleteItem"] as const)),
	refs: s.draw(element(["served", "unwritten", "direct"] as const))
})

const Item = relation("Item", { id: int4, label: int4 }, ["id"])
const Ref = relation("Ref", { id: int4, item: int4 }, ["id"])

/** The login of a case: `app`'s members, and `direct` beside it where Refs are a direct role's. */
const loginOf = (c: Case) => {
	const base = schema(
		"LawGroups",
		[Item, Ref],
		[unit("Id", { id: int4 }, "keyed"), mutable(Item), contained(on(Ref, "item"), on(Item, "id"))]
	)
	const app = role(
		base,
		"app",
		{ Item, Ref },
		{ writes: { Item: "write", Ref: "insert" }, contexts: [], scope: {} }
	)
	const direct = role(
		base,
		"direct",
		{ Item, Ref },
		{ writes: { Ref: "insert" }, contexts: [], scope: {} }
	)
	return login(base, "server", c.refs === "direct" ? [app, direct] : [app], {
		connections: 1000,
		sla: { millis: 600_000 },
		workload: [
			workload(app, {
				putItem: ChangeSet.empty(app).put(app.relations.Item, []),
				deleteItem: ChangeSet.empty(app).delete(app.relations.Item, []),
				addRef:
					c.refs === "served"
						? ChangeSet.empty(app).insert(app.relations.Ref, [])
						: ChangeSet.empty(app)
			})
		]
	})
}

/** A law over the Refs at a written Item is held by Item's unit exactly where every write of a Ref borrows it there. */
export const aLawOverTheRowsReferencingTheWrittenRowIsHeldExactlyWhereEveryWriteOfThemBorrowsItsPlace =
	property.exhaust(finite(caseGen), {
		box: "races' Item and Ref under unit Id, Ref ⊆ Item judged at COMMIT; Refs inserted by a served member, by no member, or by a direct role; a put or a delete of an Item judged",
		needs: {},
		situations: [
			"putItem judged",
			"deleteItem judged",
			"Refs inserted by a served member",
			"Refs inserted by no member",
			"Refs inserted by a direct role"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, k: PropertyCase<Feature>) => (c: Case) =>
			Effect.sync(() => {
				k.note(`${c.judged} judged`)
				k.note(
					c.refs === "served"
						? "Refs inserted by a served member"
						: c.refs === "unwritten"
							? "Refs inserted by no member"
							: "Refs inserted by a direct role"
				)
				const members = compiledMembers(changeLogin(loginOf(c)))
				const judged = Arr.filter(members, (m) => m.member === c.judged)
				const faults = Arr.flatMap(judged, (m) =>
					Arr.map(m.entry.compiled.locks.faults, (f) =>
						f.kind === "law"
							? `law ${f.occurrence} ${Arr.join(
									Arr.map(f.joined, (j) => `${j.field}=${j.occurrence}`),
									","
								)}`
							: f.kind
					)
				)
				const unheld = c.judged === "deleteItem" && c.refs === "direct"
				assert.deepEqual(
					faults,
					unheld ? ["law Ref id=item"] : [],
					`${c.judged} with Refs ${c.refs}: held unless it deletes an Item a direct role's Refs may reference`
				)
				const borrows = Arr.flatMap(judged, (m) =>
					Arr.map(
						m.entry.compiled.locks.borrows,
						(b) => `${b.lock.kind === "unit" ? b.lock.unit : b.lock.relation} ${b.mode}`
					)
				)
				assert.deepEqual(
					borrows,
					["Id exclusive"],
					"the judged member borrows Item's unit at its id"
				)
				const refGroups = Arr.flatMap(judged, (m) =>
					Arr.map(
						m.entry.compiled.locks.groups,
						(g) =>
							`${g.child}(${Arr.join(g.fields, ",")}) -> ${g.relation}(${Arr.join(g.columns, ",")})`
					)
				)
				assert.deepEqual(
					Arr.dedupe(refGroups),
					unheld ? ["Ref(item) -> Item(id)"] : [],
					"the judged member, compiled over the installation its groups regroup, reads the Refs' group unheld exactly where it deletes an Item and a direct role inserts Refs"
				)
			}),
		oracle: {
			kind: "specification",
			name: "a law over the rows referencing the written row is held where every write of them borrows the referenced row's place at their group"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t\t\t\tgroups.set(groupReadText(group), group)\n",
				replacement: "",
				why: "A law over a group the installation never gathers: no write of a Ref borrows Item's unit at its item, so a delete of an Item faults on Ref ⊆ Item for good."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original:
					"\t\t...(facts?.containments ?? []).map((c) => ({ relation: c.to, pairs: c.pairs }))\n",
				replacement:
					"\t\t...(facts?.containments ?? []).slice(0, 0).map((c) => ({ relation: c.to, pairs: c.pairs }))\n",
				why: "A containment the judge checks at COMMIT read as no reference: Refs at an Item, which no foreign key installs, are no group, so a delete of an Item faults on Ref ⊆ Item."
			}
		]
	})
