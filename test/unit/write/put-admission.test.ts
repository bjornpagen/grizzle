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
import { assertThat, multisetOf } from "@bjornpagen/testing/matcher"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, String as Str } from "effect"
import {
	acrossGen,
	acrossOf,
	type AcrossOrder,
	admitted,
	compiledOf,
	countedGen,
	type Drawn,
	drawnGen,
	type OwnField,
	ownFieldGen,
	ownOf,
	readsName,
	selfReadOf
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
					const { admits } = defined(admissions[0], "the put's admission")
					assert.equal(
						admits.length,
						1,
						`${at}: the actions the put's admission admits, the put alone`
					)
					const carrier = admits[0].carrier.name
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
				original: "\t\t\t\t.map((step) => statementStep(p.draft, step, input, exceptOf(p)))\n",
				replacement: "\t\t\t\t.map((step) => statementStep(p.draft, step, p.input, exceptOf(p)))\n",
				why: "The writes of an admitted put read the input's own carrier, filled before the admission: no write reads the facts the admission judged, so the pair's insert, after the admission first read the entry's filter's fact, reads a carrier joined with no row the call holds, and the gate refuses it `unowned`."
			},
			{
				file: "packages/engine/src/write/entry/precheck.ts",
				original: "\t\t\tconst where = [...own.map((m) => m.holds), ...universals]\n",
				replacement: "\t\t\tconst where = universals\n",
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
 * 1, is admitted once and served, whichever it states first (write/schedule/plan.ts sequentialSteps). Note's put writes
 * in several statements, so its stratum is admitted at its first admitted action's turn: both prechecks, then one
 * admission filling a carrier of each action's facts, Note's and Tag's, then each action's writes, each reading its own
 * action's carrier (entry/precheck.ts buildEntryAdmission); Tag's precheck reads Tag and the visit, which no other
 * statement of the change writes, so it is admitted with Note's put. Each carrier is filled where its own facts are inside its
 * entry and every other action's facts are inside theirs, `NOT EXISTS (SELECT FROM <input> y WHERE NOT member(y))`,
 * whose read of the membership is under two negations, so positive, and joined (program/isolation/extract.ts joinedOf):
 * so each carrier is joined with both visits, the admission the change's first statement to read either, and every
 * write after it reads its facts through a carrier joined with every fact it read, as the gate asks
 * (analysis/isolation/borrows.ts gateFaults, `unowned`). An array of no note leaves Note's universal true, so Tag's
 * facts are kept, and a fact outside its entry was refused by its precheck before the admission, so no universal drops
 * one. Before, Tag's insert, a single write prechecked alone, read its input's carrier, filled at the change's first
 * statement before any fact was read (`early`), and the gate refused it `unowned`.
 *
 * The box: put-admission.fixtures.ts's, one change of Note's put and Tag's insert, each from an array, Note's entry at
 * visit 0 and Tag's at visit 1, a fact group of its own (borrows.ts factGroup): 2 cases, one for each order.
 *
 * Oracle: the specification: in either order, the change is admitted once, after every precheck of it, admitting Note's
 * put and Tag's insert; each of Note's writes, after the admission, reads Note's carrier, and Tag's insert, after it,
 * Tag's; and the change has no borrow fault.
 *
 * Features: the put stated first; the insert stated first.
 */
export const aChangeOfAnEntrysPutAndAnotherEntrysInsertIsAdmittedOnceEachWriteReadingItsOwnActionsAdmittedFactsAndServedInEitherOrder =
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
				assert.equal(admissions.length, 1, `${at}: the change's admissions, one`)
				const admission = defined(admissions[0], "the change's admission")
				assert.ok(
					Arr.every(
						Arr.flatMap(steps, (s, i) => (s.kind === "check" ? [i] : [])),
						(i) => i < admission.at
					),
					`${at}: every precheck of the change, before its admission`
				)
				const carrierOf = (relation: string): string | undefined =>
					Arr.findFirst(admission.s.admits, (a) => a.relation.name === relation).pipe(
						Option.map((a) => a.carrier.name),
						Option.getOrUndefined
					)
				assertThat(
					Arr.map(admission.s.admits, (a): string => a.relation.name),
					multisetOf(["Note", "Tag"]),
					`${at}: the actions the admission admits, Note's put and Tag's insert`
				)
				const carried = (w: (typeof writes)[number]): string | undefined =>
					w.s.input.kind === "carrier" ? w.s.input.carrier.name : undefined
				const readsOwn = (relation: string) => (w: (typeof writes)[number]) =>
					w.at > admission.at && carried(w) !== undefined && carried(w) === carrierOf(relation)
				const notes = Arr.filter(writes, (w) => w.s.relation.name === "Note")
				const tags = Arr.filter(writes, (w) => w.s.relation.name === "Tag")
				assert.ok(notes.length >= 2, `${at}: Note's writes, several`)
				assert.ok(
					Arr.every(notes, readsOwn("Note")),
					`${at}: each of Note's writes, after the admission and reading Note's carrier it filled`
				)
				assert.equal(tags.length, 1, `${at}: Tag's writes, its insert alone`)
				assert.ok(
					Arr.every(tags, readsOwn("Tag")),
					`${at}: Tag's insert, after the admission and reading Tag's carrier it filled`
				)
				assert.deepEqual(faults, [], `${at}: the change's borrow faults, none`)
			}),
		oracle: {
			kind: "specification",
			name: "in either order the change admitted once after every precheck, admitting Note's put and Tag's insert; each of Note's writes after it reading Note's carrier, Tag's insert reading Tag's; no borrow fault"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original:
					'\t\t\tr.read.mode === "positive" && fedAt(r.feeds, arrival).includes(write) ? [{ cte, read }] : []\n',
				replacement:
					'\t\t\tr.read.mode === "positive" && r.read.probes.length === 0 && fedAt(r.feeds, arrival).includes(write) ? [{ cte, read }] : []\n',
				why: "A read under two negations joins nothing: each carrier the admission fills is joined with its own action's visit alone, not the other's its universal reads, and the gate refuses the writes after it `unowned`, so the change is refused though every carrier is filled where every action's facts are inside."
			}
		]
	})

/**
 * A precheck reads the state the statements before its action's writes leave, as its write's row policy does, so an
 * action whose prechecks read a relation another statement of its stratum changes is not admitted with an earlier
 * action, whose admission comes before that statement, but opens an admission of its own at its turn
 * (write/schedule/plan.ts sequentialSteps). The front end refuses a write into an entry whose filter reads another
 * relation its stratum writes (write/frontend/compile.ts refuseMovedFilter), but not its own relation: one change of
 * Note's put through its entry at visit 0, and of a deletion and an insert of Tag's facts through an entry over the
 * tags of a doc that has a tag at no 0, which reads Tag, prechecks Tag's insert after the deletion's writes, whichever
 * it states first. Admitted with Note's put, the insert's precheck would read Tag before the deletion, finding a tag at
 * no 0 the deletion removes, where its row policy, after it, finds none.
 *
 * The box: put-admission.fixtures.ts's, one change of Note's put, Tag's deletion and Tag's insert, each from an array,
 * Note's entry at visit 0 and Tag's over the tags of a doc of a tag at no 0 (selfReadOf): 2 cases, the put stated first
 * or the insert.
 *
 * Oracle: the specification: in either order, Tag's insert is admitted alone, by the change's last admission, after
 * every write of Tag's deletion; each precheck of Tag's insert after every such write and before that admission; Tag's
 * insert after it, reading its carrier.
 *
 * Features: the put stated first; the insert stated first.
 */
export const anInsertWhosePrecheckReadsARelationItsStratumChangesIsPrecheckedAndAdmittedAtItsOwnTurnInEitherOrder =
	property.exhaust(finite(acrossGen), {
		box: "put-admission's box: one change of Note's put through its entry at visit 0, and a deletion and an insert of Tag's facts through its entry over the tags of a doc of a tag at no 0, each from an array, the put stated first or the insert",
		needs: {},
		situations: ["the put stated first", "the insert stated first"] satisfies ReadonlyArray<
			Reached<AcrossFeature>
		>,
		check: (_, run: Case<AcrossFeature>) => (order: AcrossOrder) =>
			Effect.sync(() => {
				run.note(order === "the put first" ? "the put stated first" : "the insert stated first")
				const { steps } = selfReadOf(order)
				const at = `${order} (${Arr.join(
					Arr.map(steps, (s) => (s.kind === "write" ? `${s.op} ${s.relation.name}` : s.kind)),
					", "
				)})`
				const inserts = Arr.flatMap(steps, (s, i) =>
					s.kind === "write" && s.relation.name === "Tag" && s.op === "insert" ? [{ s, i }] : []
				)
				assert.equal(inserts.length, 1, `${at}: Tag's insert, one statement`)
				const insert = defined(inserts[0], "Tag's insert")
				const deletes = Arr.flatMap(steps, (s, i) =>
					s.kind === "write" &&
					s.relation.name === "Tag" &&
					s.action.index !== insert.s.action.index
						? [i]
						: []
				)
				assert.ok(deletes.length >= 1, `${at}: Tag's deletion's writes`)
				const admissions = Arr.flatMap(steps, (s, i) => (s.kind === "admit" ? [{ s, i }] : []))
				const last = defined(admissions.at(-1), `${at}: the change's last admission`)
				assert.deepEqual(
					Arr.map(last.s.admits, (a) => a.action.index),
					[insert.s.action.index],
					`${at}: the change's last admission, of Tag's insert alone`
				)
				assert.ok(
					Arr.every(deletes, (i) => i < last.i),
					`${at}: Tag's insert's admission, after every write of Tag's deletion`
				)
				const checks = Arr.flatMap(steps, (s, i) =>
					s.kind === "check" && s.check.kind !== "outside" && s.check.relation.name === "Tag"
						? [i]
						: []
				)
				assert.ok(
					checks.length >= 1 &&
						Arr.every(checks, (i) => i < last.i && Arr.every(deletes, (d) => d < i)),
					`${at}: each precheck of Tag's insert, after every write of Tag's deletion and before its admission`
				)
				assert.ok(
					insert.i > last.i &&
						insert.s.input.kind === "carrier" &&
						insert.s.input.carrier.name === last.s.admits[0].carrier.name,
					`${at}: Tag's insert, after its admission and reading the carrier it filled`
				)
			}),
		oracle: {
			kind: "specification",
			name: "in either order Tag's insert admitted alone by the last admission, after Tag's deletion's writes, its prechecks between them, its insert after it reading its carrier"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/schedule/plan.ts",
				original:
					"\t\tif (last !== undefined && !prechecked(q.draft).some((r) => changed.has(r))) {\n",
				replacement: "\t\tif (last !== undefined) {\n",
				why: "Tag's insert is admitted with the earlier admission whatever its prechecks read: its precheck reads Tag before the deletion's writes, and the change's last admission admits more than it."
			}
		]
	})

type OwnFeature =
	| "a membership of the note's no admitted with its own universal"
	| "a membership of the note's doc admitted with its own universal"

/**
 * A put of Note's pair through an entry whose filter reads the visit at a field of the note's own key, a membership of
 * the row (write/entry/precheck.ts Membership `reads`, render.ts filterFields), is admitted with a universal over its own input
 * beside its membership (buildEntryAdmission): its carrier is filled where every fact of the put is inside, so a fact
 * whose visit the fill finds absent leaves it empty, where the membership alone, each fact's visit joined with that
 * fact's row only, would fill the rest. Its fill is joined with the visit twice, its own membership's read beneath no
 * probe and the universal's beneath its flips, positive (program/isolation/extract.ts joinedOf), and the put is served,
 * each of its writes reading the admitted carrier. A membership that reads no field of the row is one value at every
 * row, so it implies its own universal and admits as before (the properties above).
 *
 * The box: put-admission.fixtures.ts's, Note's put from an array through an entry over its facts whose visit at their
 * own no, or at their own doc, is recorded (ownFieldGen): 2 cases, one for each field of the note's key.
 *
 * Oracle: the specification: one admission, of Note's put alone; its fill joined with the visit positively beneath no
 * probe and beneath some; each write of the put after it, reading its carrier; no borrow fault.
 *
 * Features: a membership of the note's no admitted with its own universal; one of the note's doc.
 */
export const aPutThroughAnEntryWhoseFilterReadsTheRowIsAdmittedWhereEveryFactOfItIsInside =
	property.exhaust(finite(ownFieldGen), {
		box: "put-admission's box: Note's put from an array through an entry over its facts whose visit at their own no, or at their own doc, is recorded",
		needs: {},
		situations: [
			"a membership of the note's no admitted with its own universal",
			"a membership of the note's doc admitted with its own universal"
		] satisfies ReadonlyArray<Reached<OwnFeature>>,
		check: (_, run: Case<OwnFeature>) => (field: OwnField) =>
			Effect.sync(() => {
				const { steps, faults, filled } = ownOf(field)
				const at = `Note's put at its ${field} (${Arr.join(
					Arr.map(steps, (s) => (s.kind === "write" ? `${s.op} ${s.relation.name}` : s.kind)),
					", "
				)})`
				const admissions = Arr.flatMap(steps, (s, i) => (s.kind === "admit" ? [{ s, i }] : []))
				assert.equal(admissions.length, 1, `${at}: the put's admissions`)
				const admission = defined(admissions[0], "the put's admission")
				assert.deepEqual(
					Arr.map(admission.s.admits, (a): string => a.relation.name),
					["Note"],
					`${at}: the actions the admission admits, Note's put alone`
				)
				const carrier = admission.s.admits[0].carrier.name
				const reads = defined(filled.get(carrier), "the admission's fill of its carrier")
				const visits = Arr.filter(reads, (r) => Str.startsWith("Visit|positive|")(r))
				assert.ok(
					Arr.contains(visits, "Visit|positive|0") &&
						Arr.some(visits, (r) => r !== "Visit|positive|0"),
					`${at}: the reads the admission's fill is joined with, ${Arr.join(reads, ", ")}, the visit beneath no probe and beneath some`
				)
				run.note(
					field === "no"
						? "a membership of the note's no admitted with its own universal"
						: "a membership of the note's doc admitted with its own universal"
				)
				const writes = Arr.flatMap(steps, (s, i) => (s.kind === "write" ? [{ s, i }] : []))
				assert.ok(writes.length >= 2, `${at}: the put's writes, several`)
				assert.ok(
					Arr.every(
						writes,
						(w) =>
							w.i > admission.i &&
							w.s.input.kind === "carrier" &&
							w.s.input.carrier.name === carrier
					),
					`${at}: each write of the put, after its admission and reading the carrier it filled`
				)
				assert.deepEqual(faults, [], `${at}: the put's borrow faults, none`)
			}),
		oracle: {
			kind: "specification",
			name: "one admission, of Note's put alone; its fill joined with the visit positively beneath no probe and beneath some; each write after it reading its carrier; no borrow fault"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/entry/precheck.ts",
				original:
					"\t\t\t\treturn !isNonEmpty(checks) || (b === a && own.every((m) => !isNonEmpty(m.reads)))\n",
				replacement: "\t\t\t\treturn !isNonEmpty(checks) || b === a\n",
				why: "An action's fill leaves out the universal over its own input whatever its membership reads: a membership of the row is joined with each fact's visit for that fact's row only, so a fact whose visit the fill found absent leaves the rest filled, and no read of the visit beneath a probe joins the fill."
			}
		]
	})
