/**
 * A stored derived relation whose upkeep only inserts is changed by no call (analysis/theory/unit.ts StoredUpkeep
 * `withdrawing`, none for it; program/isolation/borrows.ts installedBorrows): its upkeep a delta form whose loss is
 * closed, its definition monotone (no negation, no fold) over closed holders, which no role updates or deletes, so no
 * write withdraws a fact of it and a
 * row of it at a key, once committed, stands there in every later committed state, as a closed relation's does; or a
 * founded form, which inserts at the founding write alone. Such a relation is an insert-only lookup target, so a read
 * of a unit's rows contained in it learns the unit's key from its row at the key the read binds (analysis/isolation/
 * borrows.ts determinedSite). Before, every stored relation but a founded one was changed, its rows deleted and
 * inserted again by the judge whatever its form, and metis's sitting facts, each contained in SittingTest(child,
 * stage), read at `stage` alone, faulted `key` at Learner though SittingTest, its stage its assignment's number, is
 * the closed AssignmentForm's rows cast and keyed by stage (lane MAT-NODE-3).
 *
 * The box: Assignment(child, number) keyed (number), closed; Form(child, number, path) keyed (child, number),
 * contained in Assignment at (child, number), closed, or mutable and updated by a role; Withdrawn(child, number) and
 * Note(child, number, text), closed, keyed (child, number); S, stored, delivering each Form row's child and number and
 * its stage, the number cast into Stage under its key, as metis's SittingTest does: every Form row (a join, monotone),
 * each Form row Withdrawn holds no row at (a negation), or each Form row with its count of Notes (a fold); Session(child,
 * stage), contained in S at (child, stage); Seen, a copy of S's rows a level up, a reader besides the containment, so a
 * table serves S (analysis/derived/storage.ts DerivedReaders); all under Learner at child. One member reads Session at `stage = :stage`
 * alone, and its statement stashes, so it decides. Two axes: 3 × 2 = 6 cases.
 *
 * Oracle: the specification. S only gains rows exactly where its definition is the join and Form is closed: there no
 * call changes S, and the read is held under Learner shared at S's row at :stage, its child; in every other case S is
 * changed, and the read faults `key` at Learner, its child missing, binding stage.
 */

import { assert } from "@bjornpagen/testing/assert"
import { boolean, element, finite, type Gen } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { memberBorrows } from "#compiler/analysis/isolation/borrows.ts"
import type { MemberFacts } from "#compiler/analysis/isolation/facts.ts"
import type { Borrow, BorrowFault, InstalledWrite } from "#compiler/core/certificate.ts"
import { borrowFacts, installedBorrows } from "#compiler/program/isolation/borrows.ts"
import { Logic, Type } from "#compiler/public/compute.ts"
import { domain, int4, int8, natural } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { contained, derived, mutable, on, relation, schema, unit } from "#compiler/public/schema.ts"
import { succeeded } from "#test/support/assert.ts"
import { testArtifacts, testCompile } from "#test/support/compile.ts"

type Definition = "a join" | "a negation" | "a fold"

interface Case {
	readonly definition: Definition
	readonly updated: boolean
}

const caseGen: Gen<Case> = (s) => ({
	definition: s.draw(element(["a join", "a negation", "a fold"] as const)),
	updated: s.draw(boolean)
})

const stageKey = Symbol("Stage")
/** A sitting's stage, a domain over int8, as qti-pie's SittingKey is. */
const Stage = domain(stageKey, "Stage", int8, (s) => Logic.ge(s, 0n))

const Assignment = relation("Assignment", { child: int4, number: natural }, ["number"])
const Form = relation("Form", { child: int4, number: natural, path: int4 }, ["child", "number"])
const Withdrawn = relation("Withdrawn", { child: int4, number: natural }, ["child", "number"])
const Note = relation("Note", { child: int4, number: natural, text: int4 }, [
	"child",
	"number",
	"text"
])
const Session = relation("Session", { child: int4, stage: Stage }, ["child", "stage"])

const schemaOf = (c: Case) => {
	const base = schema(
		"gaining_stored",
		[Assignment, Form, Withdrawn, Note, Session],
		[
			unit("Learner", { child: int4 }, "keyed"),
			contained(on(Form, "child", "number"), on(Assignment, "child", "number")),
			...(c.updated ? [mutable(Form)] : [])
		]
	)
	switch (c.definition) {
		case "a join": {
			const S = derived(
				"S",
				query(base).rule((r) => {
					const { child, number } = v(Form, "form")
					return r.match(Form, { child, number }).find({
						child,
						number,
						stage: Type.cast(Type.base(number), Session.fields.stage, stageKey)
					})
				})
			)
			const level = schema.extend(
				[base],
				"gaining_stored_1",
				[S],
				[contained(on(Session, "child", "stage"), on(S, "child", "stage"))]
			)
			/** S's rows as they are, a reader of S besides the containment, so a table serves S
			 * (analysis/derived/storage.ts DerivedReaders), live itself as a copy of them. */
			const Seen = derived(
				"Seen",
				query(level).rule((r) => {
					const { child, number, stage } = v(S, "s")
					return r.match(S, { child, number, stage }).find({ child, number, stage })
				})
			)
			return schema.extend([level], "gaining_stored_2", [Seen], [])
		}
		case "a negation": {
			const S = derived(
				"S",
				query(base).rule((r) => {
					const { child, number } = v(Form, "form")
					return r
						.match(Form, { child, number })
						.where(r.not(Withdrawn, { child, number }))
						.find({
							child,
							number,
							stage: Type.cast(Type.base(number), Session.fields.stage, stageKey)
						})
				})
			)
			const level = schema.extend(
				[base],
				"gaining_stored_1",
				[S],
				[contained(on(Session, "child", "stage"), on(S, "child", "stage"))]
			)
			/** S's rows as they are, a reader of S besides the containment, so a table serves S
			 * (analysis/derived/storage.ts DerivedReaders), live itself as a copy of them. */
			const Seen = derived(
				"Seen",
				query(level).rule((r) => {
					const { child, number, stage } = v(S, "s")
					return r.match(S, { child, number, stage }).find({ child, number, stage })
				})
			)
			return schema.extend([level], "gaining_stored_2", [Seen], [])
		}
		case "a fold": {
			const S = derived(
				"S",
				query(base).rule((r) => {
					const { child, number } = v(Form, "form")
					const { text } = v(Note, "note")
					return r
						.match(Form, { child, number })
						.match(Note, { child, number, text })
						.find({
							child,
							number,
							stage: Type.cast(Type.base(number), Session.fields.stage, stageKey),
							notes: r.count()
						})
				})
			)
			const level = schema.extend(
				[base],
				"gaining_stored_1",
				[S],
				[contained(on(Session, "child", "stage"), on(S, "child", "stage"))]
			)
			/** S's rows as they are, a reader of S besides the containment, so a table serves S
			 * (analysis/derived/storage.ts DerivedReaders), live itself as a copy of them. */
			const Seen = derived(
				"Seen",
				query(level).rule((r) => {
					const { child, number, stage, notes } = v(S, "s")
					return r.match(S, { child, number, stage, notes }).find({ child, number, stage, notes })
				})
			)
			return schema.extend([level], "gaining_stored_2", [Seen], [])
		}
	}
}

/** What the installation's roles write through their ChangeSets: every relation inserted, Form updated too where the
 * case updates it. */
const writesOf = (c: Case): ReadonlyArray<InstalledWrite> =>
	Arr.map(["Assignment", "Form", "Withdrawn", "Note", "Session"], (relation) => {
		const updates = relation === "Form" && c.updated
		return {
			relation,
			privileges: updates ? ["INSERT", "UPDATE"] : ["INSERT"],
			by: { inserts: true, updates, deletes: [], grouped: [] }
		}
	})

/** The member: one statement reading Session at `stage = :stage` alone, stashing what it read. */
const member: MemberFacts = {
	name: "sitting",
	statements: [
		{
			writes: [],
			reads: [
				{
					relation: "Session",
					mode: "positive",
					base: "positive",
					probes: [],
					columns: [],
					bound: [{ field: "stage", by: { kind: "param", name: "stage" } }]
				}
			],
			probes: [],
			cores: [],
			uses: [],
			ctes: [],
			fills: [],
			stashes: true
		}
	]
}

/** Learner borrowed shared at the child of S's row at :stage. */
const atS: ReadonlyArray<Borrow> = [
	{
		lock: { kind: "unit", unit: "Learner" },
		mode: "shared",
		at: "flight",
		keys: [
			{
				kind: "learned",
				relation: "S",
				keys: [[{ field: "stage", source: { kind: "param", name: "stage" } }]],
				columns: ["child"]
			}
		]
	}
]

const unkeyed: ReadonlyArray<BorrowFault> = [
	{
		kind: "key",
		statement: 0,
		relation: "Session",
		unit: "Learner",
		missing: ["child"],
		binds: ["stage"]
	}
]

export const aStoredRelationThatOnlyGainsRowsIsChangedByNoCall = property.exhaust(finite(caseGen), {
	box: "S stored over Form, contained in Assignment keyed by number: every Form row, those Withdrawn lacks, or each with its count of Notes, its stage the number cast; Form closed, or mutable and updated; Session contained in S at (child, stage), read at :stage alone",
	needs: {},
	situations: [],
	check: () => (c: Case) =>
		Effect.sync(() => {
			const label = `${c.definition}, Form ${c.updated ? "updated" : "closed"}`
			const artifacts = succeeded(testArtifacts(schemaOf(c), testCompile), label)
			const installation = installedBorrows(borrowFacts(artifacts), writesOf(c))
			const gains = c.definition === "a join" && !c.updated
			assert.equal(installation.changed.has("S"), !gains, `${label}: S changed`)
			const proof = memberBorrows(member, installation)
			assert.deepEqual(proof.borrows, gains ? atS : [], `${label}: the borrows`)
			assert.deepEqual(proof.faults, gains ? [] : unkeyed, `${label}: the faults`)
		}),
	oracle: {
		kind: "specification",
		name: "S unchanged and the read held at S's row at :stage exactly where S is the join of a closed Form; else S changed and the read a key fault at child, binding stage"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/analysis/theory/upkeep.ts",
			original: "\t\twithdrawing: lossSides(lostSides),\n",
			replacement: "\t\twithdrawing: lossSides([...gained.touched, ...lostSides]),\n",
			why: "A delta form read as withdrawing by the sides it gains facts by, as every delta form replaced rows before MAT-NODE-3: the join over a closed Form, whose inserts only add facts, is changed, its read faults, and the property fails."
		},
		{
			file: "packages/engine/src/analysis/theory/upkeep.ts",
			original: "\t\twithdrawing: lossSides(lostSides),\n",
			replacement: "\t\twithdrawing: [],\n",
			why: "A delta form withdraws by no side whatever its loss: the negation, whose facts a row Withdrawn gains withdraws, and the join over an updated Form, whose facts an update moves, are unchanged and held; the property fails."
		},
		{
			file: "packages/engine/src/analysis/theory/unit.ts",
			original: '\t\twithdrawing: kind === "unit" ? withdrawing : [],\n',
			replacement: "\t\twithdrawing: [],\n",
			why: "A unit form withdraws by no side: the fold, whose counts a Note moves, is unchanged and held; the property fails."
		},
		{
			file: "packages/engine/src/analysis/theory/upkeep.ts",
			original:
				"const closedIn = (u: DeltaInput, relation: string): boolean =>\n\tisClosedRelation((name) => u.known.get(name), relation)\n",
			replacement: "const closedIn = (_u: DeltaInput, _relation: string): boolean => true\n",
			why: "Every holder is closed: the join over an updated Form keeps a closed loss, its rows an update of Form moves unchanged, and is held; the property fails."
		}
	]
})
