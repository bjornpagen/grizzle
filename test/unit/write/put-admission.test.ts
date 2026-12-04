/**
 * A put through a query entry that writes in several statements is admitted once, after its prechecks and before its
 * writes (write/schedule/plan.ts putOps): one statement fills the facts inside every check into a carrier, joined with
 * every row a check reads to judge them, which each write of the put reads in the input's place (PlanStep `admit`,
 * write/entry/precheck.ts buildEntryAdmission). Before, nothing stood there: the displacing pair's DELETE was the first
 * statement to read the entry's filter's fact, through the row policy it deletes under, and its insert read the input
 * from a carrier filled before the DELETE, joined with no row the call holds, so the gate refused the insert `unowned`
 * (analysis/isolation/borrows.ts gateFaults), the precheck between them deciding no row either way (the worlds model's
 * isolation-writes at rotating seed 0xb9e9919e, case 476: alpha's put of View0, whose filter reads Visit at no 0; main's
 * ruling: never loosen the gate, one admission for every put form of several writes, lane G-PUT).
 *
 * The admission refuses nothing and drops no fact its prechecks passed, since a flight generate accepts reads in it
 * only what no call changes between them, or an immutable fact, which only gains rows (buildEntryAdmission): it fills a
 * carrier, so it decides, and every borrow rule judges its reads as a write's (analysis/isolation/borrows.ts decides),
 * where a precheck, which fills nothing, decides no row. A membership over a row another call may change or delete, at
 * no key the call borrows, is refused at the admission, the first statement to decide by it (core/certificate.ts
 * BorrowFault `key`); a single write's precheck reads it too, and its insert, checked by a policy that joins nothing,
 * reads it nowhere, so that put is served, a check refusing it or not by the row as it found it.
 *
 * The box: Visit(no, seq), insert-only and in no unit, which another role inserts, and Flag(flag, on), open in unit
 * Board, which another role updates and deletes; Note (a payload), Tag (a pure set) and Shelf (the owner of a counted
 * family of Items), each open in unit Doc and written through an entry of its own over its facts at visit 0, or while
 * some flag is on, Flag read at no key of Board. A case puts one of the three through its entry, an array of facts or a
 * query of its own, its filter reading the visit or the flags: 12 cases.
 *
 * Oracle: the specification. Each put is prechecked first, once, its entry's membership its one check, as before. A put
 * of several writes, Note's pair and Shelf's owner's put, is then admitted once, before every write of it, and every
 * write of it reads the carrier its admission fills. Tag's put, one insert, is admitted nowhere, its precheck before it
 * as before. Over the visit, no borrow fault of any, the gate's among them; over the flags, a put of several writes is
 * refused its read of Flag at its admission, `key`, no statement before it refused, and a single write is served.
 *
 * Features: a displacing pair admitted, an owner's put admitted, a single write prechecked; each from an array and
 * from a query; over the flags, a put of several writes refused at its admission, and a single write served.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	acrossGen,
	acrossOf,
	type AcrossOrder,
	admitted,
	compiledOf,
	countedGen,
	type Drawn,
	drawnGen,
	readsName
} from "#test/unit/write/put-admission.fixtures.ts"

type Feature =
	| "a put of several writes refused at its admission over the flags"
	| "a single write served over the flags"
	| "a displacing pair admitted from an array"
	| "a displacing pair admitted from a query"
	| "an owner's put admitted from an array"
	| "an owner's put admitted from a query"
	| "a single write prechecked from an array"
	| "a single write prechecked from a query"

const featureOf = (c: Drawn): Feature => {
	if (c.reads === "flag") {
		return admitted(c.form)
			? "a put of several writes refused at its admission over the flags"
			: "a single write served over the flags"
	}
	const from = c.input === "enumerated" ? "from an array" : "from a query"
	switch (c.form) {
		case "displacing":
			return `a displacing pair admitted ${from}`
		case "owner":
			return `an owner's put admitted ${from}`
		case "pure set":
			return `a single write prechecked ${from}`
	}
}

export const aPutOfSeveralWritesThroughAQueryEntryIsAdmittedOnceAndEachOfItsWritesReadsTheFactsItAdmits =
	property.exhaust(finite(drawnGen), {
		box: "a put of Note (a payload), Tag (a pure set) or Shelf (a family's owner), each open in unit Doc, through an entry over its facts at visit 0 or while some flag is on, from an array or a query; Visit insert-only and in no unit, Flag open in unit Board, updated and deleted by another role, read at no key of Board",
		needs: {},
		situations: [
			"a put of several writes refused at its admission over the flags",
			"a single write served over the flags",
			"a displacing pair admitted from an array",
			"a displacing pair admitted from a query",
			"an owner's put admitted from an array",
			"an owner's put admitted from a query",
			"a single write prechecked from an array",
			"a single write prechecked from a query"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, run: Case<Feature>) => (c: Drawn) =>
			Effect.sync(() => {
				run.note(featureOf(c))
				const { steps, faults, faultsAt } = compiledOf(c)
				const at = `${c.form} from ${c.input} over the ${c.reads === "visit" ? "visit" : "flags"} (${Arr.join(
					Arr.map(steps, (s) =>
						s.kind === "write" ? `${s.kind} ${s.op} of ${s.input.kind}` : s.kind
					),
					", "
				)})`
				const kinds = Arr.map(steps, (s) => s.kind)
				const prechecks = Arr.filter(steps, (s) => s.kind === "check")
				const writes = Arr.flatMap(steps, (s) => (s.kind === "write" ? [s] : []))
				const lastPrecheck = kinds.lastIndexOf("check")
				const firstWrite = kinds.indexOf("write")
				assert.equal(prechecks.length, 1, `${at}: the put's prechecks, its membership's`)
				assert.ok(lastPrecheck < firstWrite, `${at}: the put's precheck, before its writes`)
				if (admitted(c.form)) {
					const admissions = Arr.flatMap(steps, (s) => (s.kind === "admit" ? [s] : []))
					assert.equal(admissions.length, 1, `${at}: the put's admissions`)
					const admission = kinds.indexOf("admit")
					assert.ok(
						lastPrecheck < admission && admission < firstWrite,
						`${at}: the put's admission, after its precheck and before its writes`
					)
					assert.ok(writes.length >= 2, `${at}: the put's writes, several`)
					const carrier = defined(admissions[0], "the put's admission").carrier.name
					assert.deepEqual(
						Arr.map(writes, (w) =>
							w.input.kind === "carrier" ? w.input.carrier.name : w.input.kind
						),
						Arr.map(writes, () => carrier),
						`${at}: what each write of the put reads, the admitted facts' carrier each`
					)
				} else {
					assert.ok(!kinds.includes("admit"), `${at}: the single write's admissions, none`)
					assert.equal(writes.length, 1, `${at}: the single write's writes`)
				}
				if (c.reads === "visit" || !admitted(c.form)) {
					assert.deepEqual(faults, [], `${at}: the put's borrow faults`)
				} else {
					const admission = kinds.indexOf("admit")
					assert.ok(
						faults.includes(`Flag|key@${admission}`) &&
							Arr.every(faultsAt, (statement) => statement >= admission),
						`${at}: the put's borrow faults, ${Arr.join(faults, ", ")}, refusing its read of Flag at its admission, statement ${admission}, and none before it`
					)
				}
			}),
		oracle: {
			kind: "specification",
			name: "each put prechecked once before its writes; a put of several writes then admitted once before its writes, each reading the admitted carrier; a single write admitted nowhere; over the visit no borrow fault; over the flags a key fault at a put of several writes' admission, none before it, and a single write served"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/schedule/plan.ts",
				original:
					'\t\tisNonEmpty(checks) && (reads.kind === "described" || !isNonEmpty(reads.slot.input.family))\n',
				replacement: "\t\tfalse\n",
				why: "A put of several writes is admitted nowhere, as before: the pair's DELETE is the first statement to read the entry's filter's fact, through the row policy it deletes under, and its insert reads the input from a carrier filled before the DELETE, joined with no row the call holds, so the gate refuses the insert `unowned`, the worlds model's View0 put; its precheck, between them, decides no row."
			},
			{
				file: "packages/engine/src/write/schedule/plan.ts",
				original:
					"\t\t\t\t...draft.steps.slice(at + 1).map((step) => statementStep(draft, step, admitted, except))\n",
				replacement:
					"\t\t\t\t...draft.steps.slice(at + 1).map((step) => statementStep(draft, step, placed.input, except))\n",
				why: "The writes of an admitted put read the input's own carrier, filled before the admission: no write reads the facts the admission judged, so the pair's insert, after the admission first read the entry's filter's fact, reads a carrier joined with no row the call holds, and the gate refuses it `unowned`."
			},
			{
				file: "packages/engine/src/write/entry/precheck.ts",
				original: "\t\t\t\t\tand(mapNonEmpty(checks, (check) => membershipOf(w, check, typed)))\n",
				replacement: "\t\t\t\t\tundefined\n",
				why: "The admission fills every fact of the input, judged by no check: it reads no fact, so the pair's DELETE is again the first statement to read the entry's filter's fact, and the insert after it reads a carrier filled before it, joined with no row the call holds: the gate refuses the insert `unowned`."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original:
					"const decides = (s: StatementFacts): boolean => s.writes.length > 0 || s.stashes\n",
				replacement: "const decides = (s: StatementFacts): boolean => s.writes.length > 0\n",
				why: "A statement that only fills a carrier decides nothing, its reads judged by no borrow rule: the admission's membership over the flags, at no key the call borrows Board at, passes unrefused, a row another call may update or delete between the precheck that found it and the admission, which could then drop a fact its precheck passed, the put writing nothing of it and refusing nothing."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original:
					'\t\t\t\t\tfault({ ...site, kind: "key", missing: key.fields, binds: key.binds })\n',
				replacement: "\t\t\t\t\tvoid site\n",
				why: "A read of a unit's rows at no key the call borrows the unit at, held by nothing, passes unrefused: the admission's membership over the flags, whose row another call may update or delete between the precheck that found it and the admission, which could then drop a fact its precheck passed, the put writing nothing of it and refusing nothing."
			}
		]
	})

type CountedFeature =
	| "a count read alone refused by the gate at the pair's writes"
	| "a count held by the visit's rows lock at the owner's put"
	| "the visit's absence held by its rows lock"

/**
 * A count of the visit at its whole key in an entry's filter tells only its presence, whatever it is compared with, and
 * joins no write (analysis/isolation/borrows.ts immutableFact): a fold of no group field yields no row over no input,
 * so no count is 0 (lower/conservative/group groupingOf), and a whole key holds one row at most, so the count is 1 once
 * the visit is committed and no row before; a counted read feeds no write's `from` (program/isolation/extract.ts
 * joinedOf). So the gate refuses Note's pair, whose filter reads the visit only counted, at its writes after its
 * admission, which reads the visit first: the DELETE `unjoined`, and `unowned` too, joined only with Note's rows, which
 * the call holds at the doc it borrows but which may have been committed before it (held-rows.test.ts); and the insert,
 * which reads the carrier the admission filled joined with no fact, `unowned`; a refusal a positive read of the visit
 * spares, and never a race. Shelf's owner's put reads the visit negated at its insert of each shelf no row holds, so
 * the visit's rows lock, which every insert of the visit borrows exclusively, holds every read of it there, borrowed
 * shared before the call's first statement, and the put is served. The visit's absence, the zero no fold yields, is a
 * negated read that lock holds likewise, in both forms.
 *
 * The box: put-admission.fixtures.ts's, Note's pair and Shelf's owner's put from an array, their entry's filter the
 * visit's count at no 0 at most, exactly or at least 0, 1 or 2, or the visit's absence: 20 cases.
 *
 * Oracle: the specification (main's ruling, lane G-PUT: a count over a closed relation outside every unit is monotone
 * at least, not at most nor exactly, unless no count is 0 and every whole-key count is 1): every comparison of the count
 * is judged alike; Note's pair is refused by the gate alone at its DELETE and its insert, the two statements after its
 * admission, the visit under no lock; Shelf's put is served under the visit's rows lock, borrowed shared; and the
 * absence is served under that lock in both.
 *
 * Features: a count read alone refused by the gate at the pair's writes; a count held by the visit's rows lock at the
 * owner's put; the visit's absence held by its rows lock.
 */
export const aWholeKeyCountInAnEntrysFilterJoinsNoWriteWhateverItIsComparedWithAndIsServedWhereItsRowsLockHoldsItAsItsAbsenceIs =
	property.exhaust(finite(countedGen), {
		box: "put-admission's box: Note's pair and Shelf's owner's put from an array, through an entry over their facts where the visit's count at no 0 is at most, exactly or at least 0, 1 or 2, or where the visit is absent",
		needs: {},
		situations: [
			"a count read alone refused by the gate at the pair's writes",
			"a count held by the visit's rows lock at the owner's put",
			"the visit's absence held by its rows lock"
		] satisfies ReadonlyArray<Reached<CountedFeature>>,
		check: (_, run: Case<CountedFeature>) => (c: Drawn) =>
			Effect.sync(() => {
				const { steps, faults, borrows } = compiledOf(c)
				const admission = Arr.map(steps, (s) => s.kind).indexOf("admit")
				const at = `${c.form} over ${readsName(c.reads)}, admitted at statement ${admission}`
				assert.ok(admission >= 0, `${at}: the put's admission`)
				const held = borrows.includes("rows Visit|shared")
				const lock = `${at}: the put's borrows, ${Arr.join(borrows, ", ")}`
				if (c.reads === "absent") {
					run.note("the visit's absence held by its rows lock")
					assert.deepEqual(faults, [], `${at}: the put's borrow faults, none`)
					assert.ok(held, `${lock}, the visit's rows lock shared among them`)
					return
				}
				if (c.form === "displacing") {
					run.note("a count read alone refused by the gate at the pair's writes")
					assert.deepEqual(
						faults,
						[
							`Note|gate|unjoined@${admission + 1}`,
							`Note|gate|unowned@${admission + 1}`,
							`Note|gate|unowned@${admission + 2}`
						],
						`${at}: the put's borrow faults, the gate's at the DELETE and the insert after its admission`
					)
					assert.ok(!held, `${lock}, the visit's rows lock not among them`)
					return
				}
				run.note("a count held by the visit's rows lock at the owner's put")
				assert.deepEqual(faults, [], `${at}: the put's borrow faults, none`)
				assert.ok(held, `${lock}, the visit's rows lock shared among them`)
			}),
		oracle: {
			kind: "specification",
			name: "a whole-key count of an immutable fact, compared at most, exactly or at least with any k, judged alike: read alone by Note's pair, refused by the gate at its DELETE and insert after its admission, under no lock of the visit; read by Shelf's put, whose insert reads the visit negated, served under the visit's rows lock; the visit's absence served under that lock in both"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: '\t\t? p.mode === "positive" || p.mode === "counted"\n',
				replacement: '\t\t? p.mode === "positive"\n',
				why: "A whole-key count is no immutable fact, the gate judging none of it: the visit's rows lock holds it, borrowed shared, as it holds the absence, so Note's pair is served under the lock where the gate refused it."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original:
					'\t\t\tr.read.mode === "positive" && fedAt(r.feeds, arrival).includes(write) ? [{ cte, read }] : []\n',
				replacement:
					'\t\t\t(r.read.mode === "positive" || r.read.mode === "counted") && fedAt(r.feeds, arrival).includes(write) ? [{ cte, read }] : []\n',
				why: "A counted read joins the write it feeds, as a positive read does: the gate holds Note's pair by the count alone, its DELETE joined and the admission's carrier gated, and the pair is served with no fault and no lock of the visit."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t\tconst owner = family ?? grouped()\n",
				replacement: "\t\tconst owner = family\n",
				why: "A read outside every unit that the gate does not judge takes no rows lock: the visit's absence is refused `absence` at the admission, the first statement to read it, and Shelf's insert's negated read likewise, its counts left to the gate alone."
			}
		]
	})

type AcrossFeature = "the put stated first" | "the insert stated first"

/**
 * One change of two entries' writes, Note's put through its entry at visit 0 and Tag's insert through its entry at visit
 * 1, is refused by the gate at Tag's insert, whichever it states first (analysis/isolation/borrows.ts gateFaults). The
 * gate chains every write after a statement that first reads a fact to a carrier filled where every fact its statement
 * read was found (`unowned`): Note's admission, the change's first statement to read the visit, fills Note's carrier
 * alone, and Tag's insert, a single write prechecked alone (write/schedule/plan.ts putOps), reads its input's carrier,
 * filled at the change's first statement, before any fact was read (`early`). Under the gate as it stands a carrier is
 * joined with a fact only through a positive read of it (program/isolation/extract.ts joinedOf), so the lowering that
 * admits Tag's facts beside Note's, joined with Note's membership, reads that membership over Note's facts, which an
 * array of no note leaves empty: Tag's facts, its precheck passed, would be dropped, and the call would succeed writing
 * none of them, which no order of the change and another call's does; a refusal, not a silent drop (main's ruling, lane
 * G-PUT). The lowering that serves it is its own item: each admission's carrier filled where, beside its own
 * membership, every action's input is a member, `NOT EXISTS (SELECT FROM <input> y WHERE NOT member(y))`, whose read
 * of the membership is under two negations, so positive, and joined. The refusal is conservative and never a race: no
 * role but the admin writes Visit, which only gains rows, and Tag's insert is checked by its entry's policy at the
 * visit it reads.
 *
 * The box: put-admission.fixtures.ts's, one change of Note's put and Tag's insert, each from an array, Note's entry at
 * visit 0 and Tag's at visit 1, a fact group of its own (borrows.ts factGroup): 2 cases, one for each order.
 *
 * Oracle: the specification: in either order, Note's put is admitted once and each of its writes reads its admission's
 * carrier; Tag's insert, after that admission, reads a carrier no admission filled; and the change's one borrow fault is
 * the gate's `unowned` at Tag's insert.
 *
 * Features: the put stated first; the insert stated first.
 */
export const aChangeOfAnEntrysPutAndAnotherEntrysInsertIsRefusedByTheGateAtTheInsertAfterThePutsAdmissionInEitherOrder =
	property.exhaust(finite(acrossGen), {
		box: "put-admission's box: one change of Note's put through its entry at visit 0 and Tag's insert through its entry at visit 1, each from an array, stated in either order",
		needs: {},
		situations: ["the put stated first", "the insert stated first"] satisfies ReadonlyArray<
			Reached<AcrossFeature>
		>,
		check: (_, run: Case<AcrossFeature>) => (order: AcrossOrder) =>
			Effect.sync(() => {
				run.note(order === "the put first" ? "the put stated first" : "the insert stated first")
				const { steps, faults } = acrossOf(order)
				const admissions = Arr.flatMap(steps, (s, at) => (s.kind === "admit" ? [{ s, at }] : []))
				const writes = Arr.flatMap(steps, (s, at) => (s.kind === "write" ? [{ s, at }] : []))
				const at = `${order} (${Arr.join(
					Arr.map(steps, (s) => (s.kind === "write" ? `${s.op} ${s.relation.name}` : s.kind)),
					", "
				)})`
				assert.equal(admissions.length, 1, `${at}: the change's admissions, Note's alone`)
				const admission = defined(admissions[0], "the change's admission")
				const carried = (w: (typeof writes)[number]): string | undefined =>
					w.s.input.kind === "carrier" ? w.s.input.carrier.name : undefined
				const notes = Arr.filter(writes, (w) => w.s.relation.name === "Note")
				const tags = Arr.filter(writes, (w) => w.s.relation.name === "Tag")
				assert.ok(notes.length >= 2, `${at}: Note's writes, several`)
				assert.ok(
					Arr.every(notes, (w) => w.at > admission.at && carried(w) === admission.s.carrier.name),
					`${at}: each of Note's writes, after its admission and reading the carrier it filled`
				)
				assert.equal(tags.length, 1, `${at}: Tag's writes, its insert alone`)
				const tag = defined(tags[0], "Tag's insert")
				assert.ok(
					tag.at > admission.at && carried(tag) !== admission.s.carrier.name,
					`${at}: Tag's insert, after Note's admission and reading a carrier no admission filled`
				)
				assert.deepEqual(
					faults,
					[`Tag|gate|unowned@${tag.at}`],
					`${at}: the change's borrow faults, the gate's at Tag's insert`
				)
			}),
		oracle: {
			kind: "specification",
			name: "in either order Note's put admitted once, each of its writes reading the admission's carrier; Tag's insert after it reading a carrier no admission filled; the one borrow fault the gate's `unowned` at Tag's insert"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t\t\tgated.set(fill.carrier, gateOf(statement, fill.fed).length === 0)\n",
				replacement:
					'\t\t\tgated.set(fill.carrier, !gateOf(statement, fill.fed).includes("unjoined"))\n',
				why: "A carrier filled before any fact was read, `early`, is taken as the call's own rows: Tag's input carrier, filled at the change's first statement, gates Tag's insert after Note's admission first read the visit, and the change is served though no fact the admission found joins Tag's facts."
			}
		]
	})
