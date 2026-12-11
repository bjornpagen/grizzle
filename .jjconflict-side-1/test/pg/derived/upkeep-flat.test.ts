/**
 * A one-row write's upkeep of a stored relation reads the rows its delta reaches, however many rows its stored unit
 * holds: the upkeep of a definition over holders a write only inserts into is its delta program (analysis/theory/
 * upkeep.ts), each rule of the definition read from the written row outward along the keys it binds, a computed key
 * among them, and its facts inserted by its table's primary key (physical/ddl/rules.ts upkeepBlock), never the sitting
 * it lies in re-derived. On PostgreSQL 19, over UpkeepFlat (upkeep-flat.fixtures.ts): a learner's sitting, its
 * candidate sessions, suspensions, presentations and end, closed, in the learner's unit; and Order, the ledger's
 * SittingOrder in the box's terms, stored at the sitting.
 *
 * Each case stores a sitting of a few candidate sessions, the last open, committed, and measures the judge's work at a
 * one-row write's COMMIT, explained with ANALYZE before the judge runs, in a transaction rolled back
 * (test/support/judge.ts judgeRun); then grows the sitting tenfold, committed, and measures the same write again, at the
 * new open session. No planner setting: the installation's declared statistics rank every lookup's index at any size.
 *
 * Oracle: invariance: each statement reads the same rows, of the holders, of Order and of the deltas, beside the few
 * sessions and beside ten times as many, the rows counted over every loop, never a clock; and no upkeep statement
 * anti-joins Order's table read past a probe of its key at each row it tests, whose rows its insert meets by its
 * primary key's index.
 *
 * The box, exhausted: a resumption, a suspension or a presentation; one or four sessions, then ten times as many; one or
 * three presentations a session.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type EndFeature,
	type ClockFeature,
	clockFirst,
	clockGen,
	endFlatTemplate,
	endGen,
	type FlatFeature,
	flatGen,
	type LostFeature,
	lostFlatTemplate,
	lostGen,
	runClock,
	runEnd,
	runFlat,
	runLost,
	stretchFirst,
	upkeepFlatTemplate
} from "#test/pg/derived/upkeep-flat.fixtures.ts"
import { ownerSession, Substrate } from "#test/support/substrate/substrate.ts"

/** A one-row write's upkeep of a stored relation over insert-only holders reads the same rows however long its sitting. */
export const aOneRowWritesUpkeepReadsTheSameRowsHoweverManyRowsItsStoredUnitHolds =
	property.exhaust(finite(flatGen), {
		needs: { flat: Substrate.fresh(upkeepFlatTemplate) },
		situations: [
			"the upkeep of Order ran at a visit",
			"the upkeep of Order ran at a suspension",
			"the upkeep of Order ran at a presentation"
		] satisfies ReadonlyArray<Reached<FlatFeature>>,
		check:
			({ flat }, c) =>
			(drawn) =>
				Effect.gen(function* () {
					const { substrate, value } = yield* flat
					const session = yield* substrate.session({ ...ownerSession(), label: "upkeep flat" })
					yield* runFlat(value, session, drawn, c)
				}).pipe(Effect.scoped),
		oracle: {
			kind: "universal",
			name: "invariance: each statement the judge runs at a one-row write's COMMIT reads the same rows beside a few sessions of its sitting and beside ten times as many, and no upkeep statement anti-joins its stored table"
		},
		box: "a resumption, a suspension or a presentation; one or four sessions, then ten times as many; one or three presentations a session",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/theory/upkeep.ts",
				original: "\tconst c = classOf(u)\n",
				replacement: '\tconst c: UpkeepClass = { kind: "other" }\n',
				why: "Every stored relation is kept by its unit form, its upkeep re-deriving the sitting a write touched: Order's DELETE and INSERT read every session of the sitting, ten times as many beside the second measure."
			},
			{
				file: "packages/engine/src/analysis/theory/upkeep.ts",
				original: "\t\t\treturn gained.map((rule) => withSolved(rule, u))",
				replacement: "\t\t\treturn gained",
				why: "A gained rule states no computed equality solved: a visit of session k + 1 reads the sitting's every suspension and keeps the one at k by `k + 1 = next.k`, where `k = next.k - 1` probes the suspension's key, so a resumption's upkeep reads ten times the suspensions beside ten times the sessions."
			}
		]
	})

/**
 * A one-row write's upkeep of a stored relation kept by its checked form reads the rows its delta reaches, however many
 * sessions its sitting holds, and each fact it withdraws is found and checked by index probes alone
 * (analysis/theory/upkeep.ts `checked`): the candidate read at the stored table's key, its definition read at the fact,
 * one probe of a key for each occurrence of each rule, the closure from its head. On PostgreSQL 19, over LostFlat
 * (upkeep-flat.fixtures.ts): a learner's sitting, its candidate sessions, suspensions, end and presentations, open, in
 * the learner's unit, beside the learner's cohort; Open, each visit no suspension ended of a sitting not ended,
 * AssignmentStatus's shape, kept by its checked form; Suspended, each suspended visit with its suspension's instant and
 * the learner's cohort, unit-local at the learner alone, kept by its checked form, whose removed visit or suspension
 * reads the facts it may withdraw from Suspended's own table at the session (analysis/theory/query.ts lostFacts); and
 * Waiting, the sittings with a session no suspension ended, which its head reaches at no key of the visit, kept by the
 * unit form.
 *
 * Each case stores a sitting of a few sessions, the last open, committed, and measures the judge's work at a one-row
 * write's COMMIT, explained with ANALYZE before the judge runs, in a transaction rolled back; then grows the sitting
 * tenfold, committed, and measures the same write again at the new open session. No planner setting.
 *
 * Oracle: invariance and the plan's shape: each statement of a checked form's upkeep reads the same rows beside the few
 * sessions and beside ten times as many, counted over every loop, never a clock; and its removal reads at most one row
 * a loop of every table, kept or filtered: one probe of the stored table's key for each candidate and one of a key for
 * each occurrence its check reads, Open's and Suspended's tables holding one fact at each of a thousand other sittings
 * for each session of the measured one.
 *
 * The box, exhausted: a suspension, a visit, a visit's delete, a suspension's delete or a visit's move; two or four
 * sessions, then ten times as many; one or three presentations a session. A sitting's end is no row of it: its lost
 * rule reads the sitting's visits (upkeep-flat.fixtures.ts lostWrites).
 */
export const aCheckedUpkeepReadsTheRowsItsWriteReachesAndChecksEachFactLostByProbesAlone =
	property.exhaust(finite(lostGen), {
		needs: { lost: Substrate.fresh(lostFlatTemplate) },
		situations: [
			"the checked upkeep of Open ran at a suspension",
			"the checked upkeep of Open ran at a visit",
			"the checked upkeep of Open ran at a visit's delete",
			"the checked upkeep of Open ran at a suspension's delete",
			"the checked upkeep of Open ran at a visit's move"
		] satisfies ReadonlyArray<Reached<LostFeature>>,
		check:
			({ lost }, c) =>
			(drawn) =>
				Effect.gen(function* () {
					const { substrate, value } = yield* lost
					const session = yield* substrate.session({ ...ownerSession(), label: "lost flat" })
					yield* runLost(value, session, drawn, c)
				}).pipe(Effect.scoped),
		oracle: {
			kind: "universal",
			name: "invariance and the plan's shape: each statement of a checked upkeep reads the same rows beside a few sessions and beside ten times as many, and its removal reads at most one row a loop of every table"
		},
		box: "a suspension, a visit, a visit's delete, a suspension's delete or a visit's move; two or four sessions, then ten times as many; one or three presentations a session",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/theory/upkeep.ts",
				original: "\tconst unreached = unreachedRule(d)\n",
				replacement: "\tconst unreached = undefined\n",
				why: "A definition its head reaches at no key of a match is kept by the checked form: Waiting's check of a sitting a suspension touched reads every visit of the sitting for one no suspension ended, ten times as many beside the second measure."
			},
			{
				file: "packages/engine/src/analysis/theory/query.ts",
				original:
					"\tconst fact = Object.fromEntries(\n\t\theading.map((f) => [f, free.includes(f) ? varRef(id(f)) : defined(derived[f], f)] as const)\n\t)\n\treturn {\n\t\tfact,\n\t\tvars: free.map((f) => ({ id: id(f), origin: { relation: stored.relation, field: f }, loc })),\n",
				replacement:
					"\tconst fact = Object.fromEntries(\n\t\theading.map((f) => [f, free.includes(f) || !stored.unit.includes(f) ? varRef(id(f)) : defined(derived[f], f)] as const)\n\t)\n\treturn {\n\t\tfact,\n\t\tvars: heading.filter((f) => free.includes(f) || !stored.unit.includes(f)).map((f) => ({ id: id(f), origin: { relation: stored.relation, field: f }, loc })),\n",
				why: "A lost candidate read from the stored table at the learner alone: a visit's or a suspension's delete reads every Suspended fact of the learner, each checked at the fact, where it reads the one at the session, ten times as many beside the second measure."
			}
		]
	})

/**
 * A sitting's end withdraws the one fact a stored relation holds at the sitting by index probes alone, however many
 * sessions the sitting holds: the candidate is the end's sitting, read once, where it was the sitting at each of its
 * sessions, each judged again (analysis/theory/query.ts relaxedOf, `reaching`); and the definition read at the fact
 * judges the end's row at the sitting's key once, before any session (analysis/theory/navigate.ts, a gate), where it
 * probed End at each session of the sitting, each blocked. On PostgreSQL 19, over EndFlat (upkeep-flat.fixtures.ts): a
 * learner's sitting, its sessions and its end, open, in the learner's unit; and Unended, the sittings that hold a session
 * and no end, qti-pie's ItemStageSession, kept by its checked form. Its takeSitting on qti-pie's drill sitting, a test
 * session's insert beside its 210 item sessions, read 46,068 pages in ItemStageSession's removal and withdrew no row
 * (LVC at grizzle 5a06b8b7).
 *
 * Each case stores a sitting of a few sessions beside the learner's other sittings, committed, and measures the judge's
 * work at the COMMIT of the sitting's end, explained with ANALYZE before the judge runs, in a transaction rolled back;
 * then grows the sitting and the other sittings tenfold, committed, and measures the end again. No planner setting.
 *
 * Oracle: invariance and the plan's shape: each statement of Unended's upkeep reads the same rows beside the few sessions
 * and beside ten times as many, counted over every loop, never a clock; and its removal reads at most one row a loop of
 * every table, kept or filtered.
 *
 * The box, exhausted: one, two or four sessions, then ten times as many.
 */
export const aSittingsEndWithdrawsItsFactByProbesAloneHoweverManySessionsTheSittingHolds =
	property.exhaust(finite(endGen), {
		needs: { end: Substrate.fresh(endFlatTemplate) },
		situations: [
			"the checked upkeep of Unended ran at a sitting's end",
			"a sitting of one session at first",
			"a sitting of several sessions at first"
		] satisfies ReadonlyArray<Reached<EndFeature>>,
		check:
			({ end }, c) =>
			(drawn) =>
				Effect.gen(function* () {
					const { substrate, value } = yield* end
					const session = yield* substrate.session({ ...ownerSession(), label: "end flat" })
					yield* runEnd(value, session, drawn, c)
				}).pipe(Effect.scoped),
		oracle: {
			kind: "universal",
			name: "invariance and the plan's shape: each statement of Unended's upkeep reads the same rows beside a few sessions and beside ten times as many, and its removal reads at most one row a loop of every table"
		},
		box: "one, two or four sessions, then ten times as many",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/theory/query.ts",
				original:
					"\t\t\treaching({ kept: arm.matches, dropped: [] }, seedsOf(arm), regionBound(touched, region))\n",
				replacement: "\t\t\t({ kept: arm.matches, dropped: [] })\n",
				why: "A candidate reads every match of its arm on its path, one its region binds every term of the head beside: the end's candidate reads the sitting at each of its sessions, ten times as many beside the second measure, each judged again."
			},
			{
				file: "packages/engine/src/analysis/theory/navigate.ts",
				original:
					"\t\t(interned.overSteps(read) || read.where.some(testsGroups) || read.where.some(gatedInside))\n",
				replacement: "\t\t(interned.overSteps(read) || read.where.some(testsGroups))\n",
				why: "A rule's filter is navigated only over steps or a query's groups: Unended's definition read at the fact, as written, probes End at each session of the sitting, each blocked, ten times as many beside the second measure."
			}
		]
	})

/**
 * A clock's step withdraws its Ahead fact by probes alone, however many parts its learner holds: on PostgreSQL 19, over
 * ClockFlat (upkeep-flat.fixtures.ts), ledger's ClockAhead, each part clock beside a stretch of its own place, a join of
 * the open clock and its closed stretch at the clock's key and place, kept by its checked form, its rule matching the
 * clock first or the stretch first. A clock's step loses the part's fact, checked at the fact by Ahead's definition, a
 * rule over the fact's one relation that negates the join, navigated (analysis/theory/navigate.ts joins); a stretch at
 * the clock's place gains it. Each case measures the write's COMMIT beside the learner's few parts and other learners'
 * parts, a thousand a part, then beside ten times as many, each in a transaction rolled back.
 *
 * Navigated or read as written, the step's check is two probes of keys whichever relation it reads first: navigated
 * reads them in the rule's order, and PostgreSQL the written join by its estimates; measured over this box, each read 4
 * rows in one order and 5 in the other, each form the other's opposite (lane N-FX). The negated join that reads past
 * the binding read as written is unit-free.test.ts's AwardDemanded.
 *
 * Oracle: invariance and the plan's shape: each statement of Ahead's upkeep reads the same rows beside the few parts and
 * beside ten times as many, counted over every loop, never a clock; and its removal reads at most one row a loop of
 * every table, kept or filtered.
 *
 * The box, exhausted: the clock first or the stretch first; a step or a stretch at the clock; one or four parts, then
 * ten times as many; one or three stretches before each part's place.
 */
export const aClocksStepWithdrawsItsAheadFactByProbesAloneHoweverManyPartsItsLearnerHolds =
	property.exhaust(finite(clockGen), {
		needs: {
			"clock first": Substrate.fresh(clockFirst),
			"stretch first": Substrate.fresh(stretchFirst)
		},
		situations: [
			"the checked upkeep of Ahead ran at a clock's step",
			"the checked upkeep of Ahead ran at a stretch at the clock",
			"Ahead's rule matching the clock first",
			"Ahead's rule matching the stretch first"
		] satisfies ReadonlyArray<Reached<ClockFeature>>,
		check: (templates, c) => (drawn) =>
			Effect.gen(function* () {
				const { substrate, value } = yield* templates[drawn.order]
				const session = yield* substrate.session({ ...ownerSession(), label: "clock flat" })
				yield* runClock(value, session, drawn, c)
			}).pipe(Effect.scoped),
		oracle: {
			kind: "universal",
			name: "invariance and the plan's shape: each statement of Ahead's upkeep reads the same rows beside a few parts and beside ten times as many, and its removal reads at most one row a loop of every table"
		},
		box: "the clock first or the stretch first; a step or a stretch at the clock; one or four parts, then ten times as many; one or three stretches before each place",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/theory/query.ts",
				original:
					'\t\t\treturn { kind: "absent", source: imported([armRule(a, a.head, loc)], loc), bindings: fact }\n',
				replacement:
					'\t\t\treturn { kind: "absent", source: imported([armRule(a, a.head, loc)], loc), bindings: Object.fromEntries(Object.entries(fact).slice(0, 1)) }\n',
				why: "A lost fact's check binds its definition at the fact's first field alone, the learner: the step's check reads the learner's every stretch and clock, more than a probe of one row a loop."
			}
		]
	})
