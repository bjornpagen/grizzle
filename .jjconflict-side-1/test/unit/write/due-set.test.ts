/**
 * What a flight does with each rule part (write/schedule/due.ts dueSet): nothing where no write of it changes a row a
 * part reads, on the side and at the fields it reads it (a law over a transition, where the flight makes no row of
 * it); decided by a statement where the one write that makes it due is the flight's one write of every relation the
 * part reads and a statement of it decides it; judged at COMMIT otherwise.
 *
 * The box: Sitting (child | n), counting its Marks (child, at), and Sign (child, at | last, late), all mutable in the unit
 * Learner; three containments in Mark of derived relations, SignAt (Sign's child and at beside Sitting's child) and
 * SignLast (Sign's child where the late its last generates holds, beside it, held in Sitting), each stored and kept by its upkeep, and Counted (Sitting's child and n),
 * live; Mark's family axis into Sitting (Owner); a sign never turning late or back over its steps (Steady), a sign
 * entering never late (Fresh), at most one sign entering a child (Once) and a Mark entering only past place 0 (Placed).
 * Each write of the transition-reach box's, under no decider, under one that decides every part it is asked of by the
 * write's first statement, and under the compile's (write/schedule/due.ts rowLocal), which decides a law one row of its
 * transition breaks, Steady and Fresh, by a put whose one statement returns that transition's rows. The oracle is the rule restated over the box
 * (due-set.fixtures.ts expectedOf): an update of Sign changes last alone, so SignAt, which reads Sign at its key, is not
 * due; an insert of Mark recounts Sitting's n, so Counted is due and SignAt is not.
 *
 * Features: each disposition of each part.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Order } from "effect"
import type { RuleTrigger } from "#compiler/laws/model/model.ts"
import { prepareWrite } from "#compiler/write/program/compile.ts"
import {
	type Decide,
	type DuePart,
	dueSet,
	judgedAtCommit,
	rowLocal
} from "#compiler/write/schedule/due.ts"
import type { FlightWrite } from "#compiler/write/transition/reach.ts"
import { succeeded } from "#test/support/assert.ts"
import { testArtifacts, testCompile, writeOver } from "#test/support/compile.ts"
import { checking } from "#test/support/policy.ts"
import { descOf } from "#test/support/unit/write/changeset/fixtures.ts"
import {
	Box,
	caseGen,
	changeSetOf,
	type Decision,
	type Expected,
	expectedOf,
	type RuleName,
	rules,
	type Writer
} from "#test/unit/write/due-set.fixtures.ts"

/** The part a rule of the box is: a law over a transition by its kind; a containment of a stored relation by its
 * table (SignAt, SignLast), of Counted by its reading Sitting's added rows, and Mark's family axis by its reading Mark's
 * added rows. */
const nameOf = (rule: RuleTrigger): RuleName => {
	const names: ReadonlyArray<string> = Arr.map(rule.tables, (t) => t.relation.name)
	if (rule.rule.kind === "transition") {
		const law = rule.rule.law
		switch (law.kind) {
			case "check":
				return law.source.kind === "step"
					? "Steady"
					: law.source.relation === "Sign"
						? "Fresh"
						: "Placed"
			case "key":
				return "Once"
			case "empty":
			case "contained":
				throw new Error(`a law of the box over ${law.kind}`)
		}
	}
	return Arr.contains(names, "SignAt")
		? "SignAt"
		: Arr.contains(names, "SignLast")
			? "SignLast"
			: Arr.some(rule.tables, (t) => t.relation.name === "Mark" && t.touches.kind === "added")
				? "Owner"
				: "Counted"
}

/** Every case's decider: none decides, the first statement of the write asked of decides, or the compile's. */
const deciderOf = (decision: Decision): Decide => {
	switch (decision) {
		case "never":
			return judgedAtCommit
		case "first":
			return (_, __, statements) => ({ kind: "decided", statement: statements[0] })
		case "rowLocal":
			return rowLocal
	}
}

/** A situation: a part's disposition; SignAt and SignLast, which read stored relations the judge's upkeep changes at
 * COMMIT, are never decided. */
type Situation =
	| `${RuleName} ${Expected["kind"]}`
	| `compiled ${"Steady" | "Fresh" | "Once"} ${"decided" | "judged"}`

/** A flight's due set gives each rule part none, decided by one statement, or judged at COMMIT, as the box's rule says. */
export const aFlightsDueSetLeavesDecidesOrJudgesEachRulePartAsItsWritesChangeWhatThePartReads =
	property.exhaust(finite(caseGen), {
		needs: {},
		situations: Arr.flatMap(rules, (r): ReadonlyArray<Situation> => [
			`${r} none`,
			`${r} judged`,
			...(r === "SignAt" || r === "SignLast" ? [] : [`${r} decided` as const])
		]).concat([
			"compiled Steady decided",
			"compiled Fresh decided",
			"compiled Fresh judged",
			"compiled Once judged"
		]) satisfies ReadonlyArray<Reached<Situation>>,
		check: (_, k: Case<Situation>) => (c) =>
			Effect.sync(() => {
				const artifacts = succeeded(testArtifacts(Box, testCompile), "the box")
				const options = writeOver(artifacts)
				const prepared = succeeded(
					prepareWrite(checking(Box), descOf(changeSetOf(c.write)), options),
					"the write"
				)
				const compiled = succeeded(prepared.compile(options.locks, "call"), "the compiled write")
				const due =
					c.decision === "rowLocal"
						? compiled.due
						: dueSet(options.laws, compiled.plan, deciderOf(c.decision))
				const writerOf = (w: FlightWrite): Writer =>
					w.kind === "action" ? "action" : w.family.node.kind
				const part: DuePart = Option.getOrThrowWith(
					Arr.findFirst(due, (p) => nameOf(p.rule) === c.rule),
					() => new Error(`the part ${c.rule}`)
				)
				const disposition = part.disposition
				const actual: Expected =
					disposition.kind === "none"
						? { kind: "none" }
						: disposition.kind === "decided"
							? { kind: "decided", by: writerOf(disposition.by) }
							: {
									kind: "judged",
									by: Arr.sort(Arr.dedupe(Arr.map(disposition.by, writerOf)), Order.String)
								}
				const expected = expectedOf(c)
				assert.deepEqual(
					actual,
					expected.kind === "judged"
						? { kind: "judged", by: Arr.sort(Arr.dedupe(expected.by), Order.String) }
						: expected,
					`${c.write}, ${c.rule}, decided ${c.decision}`
				)
				if (disposition.kind === "decided") {
					assert.ok(
						compiled.plan.steps[disposition.statement.at] === disposition.statement.step,
						`${c.write}, ${c.rule}: the deciding statement is a step of the plan`
					)
				}
				k.note(`${c.rule} ${disposition.kind}`)
				if (
					c.decision === "rowLocal" &&
					(c.rule === "Steady" || c.rule === "Fresh" || c.rule === "Once") &&
					disposition.kind !== "none"
				) {
					k.note(`compiled ${c.rule} ${disposition.kind}`)
				}
			}),
		oracle: {
			kind: "specification",
			name: "a rule part is due where a write changes a row it reads, on the side and at the fields it reads it, a law over a transition where a write may make a row of it; decided by a statement where its one writer is the flight's one writer of what it reads; judged at COMMIT otherwise"
		},
		box: "an insert, a put and an update of Sign (child, at | last, late), kept, late generated from last; a put, an update and a delete of Sitting (child | n); an insert, a put, an update and a delete of Mark (child, at), Sitting's counted member; containments in Mark of two stored relations read at Sign's key and at Sign's last and of a live one at Sitting's n, Mark's axis into Sitting, a check over Sign's steps, a check and a key over Sign's entries and a check over Mark's entries; no decider, one deciding by the first statement, or the compile's, deciding a law one row breaks by a put whose one statement returns its transition's rows",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/schedule/due.ts",
				original: '\t\t\treturn ["entered", "step"]\n',
				replacement: '\t\t\treturn ["step"]\n',
				why: "An ON CONFLICT DO UPDATE returns no entry: a put of Sign leaves Fresh, a check over the signs it enters, judged at COMMIT, though the put's one statement returns every row it inserts."
			},
			{
				file: "packages/engine/src/write/schedule/due.ts",
				original: '\t\tcase "key":\n\t\tcase "contained":\n\t\t\treturn []\n',
				replacement:
					'\t\tcase "key":\n\t\t\treturn [law.side.source]\n\t\tcase "contained":\n\t\t\treturn []\n',
				why: "A key over a transition decided row by row: a put of Sign has Once, at most one sign entering a child, decided by its statement, whose rows one at a time never show two entries of one child."
			},
			{
				file: "packages/engine/src/write/schedule/due.ts",
				original: "\t\t\treturn step.fields.some((f) => columns.includes(f))\n",
				replacement: "\t\t\treturn true\n",
				why: "A change of a row in place meets every read of its relation, whatever fields it reads: an update of Sign's last makes SignAt, which reads Sign at its key alone, due on every such call, a capture and a judge for a part the write cannot break."
			},
			{
				file: "packages/engine/src/write/schedule/due.ts",
				original: "\t\t\tif (upkept.length > held.length) {\n",
				replacement: "\t\t\tif (upkept.length < 0) {\n",
				why: "A stored relation's rows never change with the holders its upkeep reads: an insert of Sign, which the upkeep of SignAt adds a row of, leaves the containment of SignAt in Mark due nowhere, and a row outside Mark is committed unjudged."
			},
			{
				file: "packages/engine/src/write/schedule/due.ts",
				original: '\t(["added", "removed"] as const).some((side) => {\n',
				replacement: '\t(["added"] as const).some((side) => {\n',
				why: "A rule's reads of a relation's removed rows meet no write: a delete of Sitting, which removes the owner its Marks are held in, leaves Mark's axis into Sitting due nowhere."
			},
			{
				file: "packages/engine/src/write/schedule/due.ts",
				original: "\t\t\twriters.length === 1 &&\n",
				replacement: "\t\t\twriters.length > 0 &&\n",
				why: "A part two writes make due decided by one statement of the first: a put of Mark, its removals and its additions, has Mark's axis into Sitting decided by the removals' statement alone, which sees no row the additions place."
			},
			{
				file: "packages/engine/src/write/schedule/due.ts",
				original: '\t\t\tchanges.every((c) => c.by === "statement")\n',
				replacement: "\t\t\tchanges.every(() => true)\n",
				why: "A part over a stored relation decided by a statement: an insert of Sign has the containment of SignAt in Mark decided by the insert, which returns Sign's rows, never the row of SignAt the judge's upkeep adds at COMMIT."
			},
			{
				file: "packages/engine/src/write/schedule/due.ts",
				original: "reachOver(changing(subject.relation), subject.kind)",
				replacement: 'reachOver(changing(subject.relation), "step")',
				why: "A law over a transition reached as its relation's steps, whatever its transition: an insert of Mark, which enters a row and changes none, leaves the law over entered(Mark) due nowhere."
			},
			{
				file: "packages/engine/src/write/transition/reach.ts",
				original: "f.writing.reads.some((r) => names.has(r.name))",
				replacement: "f.writing.reads.some(() => false)",
				why: "A put's change in place leaves its generated fields as they were: an update of Sign's last, which PostgreSQL generates late from, leaves SignLast, which reads late, due nowhere."
			},
			{
				file: "packages/engine/src/write/transition/reach.ts",
				original:
					'\treturn isNonEmpty(columns) ? [inPlace({ kind: "fields", fields: columns })] : []\n',
				replacement: "\treturn []\n",
				why: "A family statement's recount of its owner changes no row of it: an insert of Mark, which recounts Sitting's n, leaves Counted, which reads n, due nowhere."
			}
		]
	})
