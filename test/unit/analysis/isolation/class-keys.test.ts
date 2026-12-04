/**
 * A column whose equality class holds no value the call holds is bound to every stored column the class holds, each a
 * field of a row another read finds (program/isolation/extract.ts bindingsOf, facts.ts ReadBinding `stored` `at`, the
 * class's anchor first), and a unit key read at it is held where any of them is a lookup the borrow rules prove
 * (analysis/isolation/borrows.ts keyOf, keyValue, onceAt), never only at the anchor. Before, a class was anchored on its
 * first stored column alone: metis delivery's ownOpenSitting, Session -> ClerkAccount{clerk, person: child} ->
 * Open/Assignment{child, number}, anchored the child on Open.child, whose own read binds no child, though
 * ClerkAccount.person in the same class is a lookup at its whole key: about 1,000 `key` faults at Learner over metis's
 * student acts (metis G3, lane GREEN4).
 *
 * The box: Account(clerk, person), which no role writes, keyed by clerk; Open and Assignment (child, number) under unit
 * Learner(child); one member reading Open at number = :number and Account at clerk = :clerk, and deleting the
 * Assignment it reads at number = :number and the child the class of Open.child and Account.person holds, the class
 * anchored on either: 2 cases.
 *
 * Oracle: the specification: Account at its whole key is a learned lookup, so the Assignment delete borrows Learner
 * exclusively at the person it finds, whichever column anchors the class; Open, which binds no child, faults `key`.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { boolean, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case as PropertyCase, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { borrowInstallation, memberBorrows } from "#compiler/analysis/isolation/borrows.ts"
import type { MemberFacts, RelationFacts, StoredField } from "#compiler/analysis/isolation/facts.ts"
import type { Borrow } from "#compiler/core/certificate.ts"
import type { TablePrivilege } from "#compiler/core/privilege.ts"

/** The column the class is anchored on: Open's child, whose read binds none, or Account's person, a lookup. */
type Anchor = "anchored on Open.child" | "anchored on Account.person"

/** The anchor a drawn bit picks: Open's child where it is set, else Account's person. */
const anchorGen: Gen<Anchor> = (source) =>
	source.draw(boolean) ? "anchored on Open.child" : "anchored on Account.person"

const facts = (keys: ReadonlyArray<ReadonlyArray<string>>): RelationFacts => ({
	triggerLaws: [],
	keys,
	primary: keys[0] ?? [],
	exclusions: [],
	generated: [],
	countedGroups: [],
	families: [],
	references: [],
	inserts: { kind: "repeatable" },
	containments: [],
	upkept: []
})

const learner = { unit: "Learner", fields: [{ key: "child", field: "child" }] } as const

const installation = borrowInstallation(
	new Map([
		["Account", facts([["clerk"]])],
		["Open", facts([["child", "number"]])],
		["Assignment", facts([["child", "number"]])]
	]),
	[
		new Map<string, ReadonlySet<TablePrivilege>>([
			["Account", new Set(["SELECT"])],
			["Open", new Set(["SELECT", "INSERT", "UPDATE", "DELETE"])],
			["Assignment", new Set(["SELECT", "INSERT", "UPDATE", "DELETE"])]
		])
	],
	new Map([
		["Open", learner],
		["Assignment", learner]
	]),
	new Map(),
	new Set(),
	new Set(),
	new Map(),
	new Map()
)

const openChild: StoredField = { uses: [], read: 0, field: "child" }
const accountPerson: StoredField = { uses: [], read: 1, field: "person" }

const memberOf = (anchor: Anchor): MemberFacts => ({
	name: "claimSession",
	statements: [
		{
			writes: [
				{
					relation: "Assignment",
					op: "delete",
					keyedBy: "reads",
					carriers: [],
					sets: [],
					certain: false,
					from: [{ cte: undefined, read: 2 }]
				}
			],
			reads: [
				{
					relation: "Open",
					mode: "positive",
					base: "positive",
					probes: [],
					own: false,
					columns: [],
					group: { bound: [{ field: "number", by: { kind: "param", name: "number" } }] }
				},
				{
					relation: "Account",
					mode: "positive",
					base: "positive",
					probes: [],
					own: false,
					columns: [],
					group: { bound: [{ field: "clerk", by: { kind: "param", name: "clerk" } }] }
				},
				{
					relation: "Assignment",
					mode: "positive",
					base: "positive",
					probes: [],
					own: false,
					columns: [],
					group: {
						bound: [
							{
								field: "child",
								by: {
									kind: "stored",
									at:
										anchor === "anchored on Open.child"
											? [openChild, accountPerson]
											: [accountPerson, openChild]
								}
							},
							{ field: "number", by: { kind: "param", name: "number" } }
						]
					}
				}
			],
			probes: [],
			cores: [],
			uses: [],
			ctes: [],
			stashes: false,
			fills: []
		}
	]
})

/** A borrow as the comparison reads it: its unit, its mode and each site's kind. */
const borrowText = (b: Borrow): string =>
	`${b.lock.kind === "unit" ? b.lock.unit : b.lock.relation} ${b.mode} ${Arr.join(
		Arr.map(b.keys, (k) => k.kind),
		";"
	)}`

/** A unit key read at a class holding a learned lookup is held at what the lookup finds, whichever column anchors it. */
export const aUnitKeyReadAtAClassHoldingALearnedLookupIsHeldThereWhicheverColumnAnchorsIt =
	property.exhaust(finite(anchorGen), {
		box: "Account(clerk, person) no role writes, Open and Assignment (child, number) under Learner(child); Assignment read at the class of Open.child and Account.person, anchored on either",
		needs: {},
		situations: ["anchored on Open.child", "anchored on Account.person"] satisfies ReadonlyArray<
			Reached<Anchor>
		>,
		check: (_, k: PropertyCase<Anchor>) => (anchor: Anchor) =>
			Effect.sync(() => {
				k.note(anchor)
				const proof = memberBorrows(memberOf(anchor), installation)
				assert.deepEqual(
					Arr.map(proof.faults, (f) => `${f.kind} ${f.kind === "key" ? f.relation : ""}`),
					["key Open"],
					`${anchor}: only Open, which binds no child, faults`
				)
				assert.deepEqual(
					Arr.map(proof.borrows, borrowText),
					["Learner exclusive learned"],
					`${anchor}: Assignment's delete borrows Learner exclusively at the person Account's learned lookup finds`
				)
			}),
		oracle: {
			kind: "specification",
			name: "every column of an equality class holds its value, so a key read at it is held where any one is a proven lookup"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t\tfor (const stored of at) {\n",
				replacement: "\t\tfor (const stored of at.slice(0, 1)) {\n",
				why: "A unit key follows the class's anchor alone, as before GREEN4: anchored on Open.child, whose read binds no child, Assignment faults `key` at Learner; the property fails."
			}
		]
	})
