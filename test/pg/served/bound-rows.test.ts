/**
 * A lower level's relation parameter bound to a query of a higher level reads the query's rows inside the lower level's
 * write, with no read before it, evaluated once, and writes what today's form writes when fed those rows.
 *
 * - **Property:** a case draws Delivery's visits, suspensions, ends and awaiting items, the app's stages and admins, the
 *   child it acts for, the operator its token names and a score. The open visits read through the import's bind of the
 *   app's guard (`openBound`) are the ledger's `openVisit` fed the rows the guard returns (`openFed`). The
 *   ChangeSet-level bind of the ledger's `suspendTest` to the guard (`suspendBound`, the program's one parameter
 *   `child`) explains as one statement after the borrow of the child's unit every write here sends first, both members
 *   and the guard they share in it (one node of the write's DAG: test/unit/write/bound-rows); applied, it writes a
 *   moment and a suspension of each open visit of the child's own sittings, exactly what the fed form writes. The
 *   scorers' write bound to the admitted operator, a context's read, across its sequence (`evaluate`), both of whose
 *   strata read the scorers, its grade of the items they scored, explains as the guard's one evaluation into a carrier
 *   and its two strata's two statements, each reading the carrier, and writes the child's awaiting items scored by the
 *   operator where Admin holds them, and grades them. The app's decision of a stage sequenced before the ledger's take
 *   bound to the guard (`decideTake`, `child` one parameter of the app's member and of the guard's) is two statements,
 *   the take reading the guard after the decision, a part of its own statement, its one reader: a visit of each of the
 *   child's sittings, the decided one among them (docs/reads-and-writes.md "Writes": a relation parameter bound to a
 *   query is evaluated once before the first stratum of the part it is bound on).
 * - **Refusal:** the scorers' write whose grade grades every scored item of the child whoever scored it, by a rule
 *   reading no `scorers`, its one or one beside a rule grading the items the scorers scored (`unconditionedOf`), is
 *   refused at its grade (BorrowFault `gate`, `unowned`): no serial order of two calls admits it, however the guard is
 *   evaluated.
 * - **Oracle:** second implementation: today's form, the ledger's own programs fed the guard's rows, and its writes as
 *   their specification states them (`suspendedOf`, `evaluatedOf`); the refusal's, the gate's specification.
 * - **Features:** a child with open visits, a child none of whose sittings is open, an admitted operator, an operator
 *   Admin does not hold.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Option, Result } from "effect"
import { memberCalls, memberWriteExplain } from "#adapter/db/handles.ts"
import type { Plan } from "#adapter/types/db.ts"
import {
	type BoundCase,
	type BoundFeature,
	boundCaseGen,
	boundRowsTemplate,
	factsOf,
	type GuardSpelling,
	guardSpellingGen,
	sittingsOfCase,
	textsOf,
	type UnconditionedGrade,
	unconditionedGradeGen,
	unconditionedOf,
	worldOf,
	writtenOf
} from "#test/pg/served/bound-rows.fixtures.ts"
import { readOnce, writeOnce } from "#test/support/calls.ts"
import { changeLogin, membersOrRefused } from "#test/support/change-login.ts"
import { bounded } from "#test/support/deadline.ts"
import { loadMigrated } from "#test/support/install-migrate.ts"
import { member, withServedDb } from "#test/support/served-db.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** The statement each write here sends before its first read: its borrow of the child's unit, Learner, which every
 * relation it reads and writes sits under (write/borrow/statement.ts). */
const borrowStatements = 1

/** Whether a node of `plan` reads `relation`, whole or by an index. A carrier's fill is run as EXPLAIN plans the rest
 * (adapter/served/explain.ts), so no plan is of a fill. */
const readsRelation = (plan: Plan, relation: string): boolean =>
	((plan.on.kind === "relation" || plan.on.kind === "index") && plan.on.relation === relation) ||
	Arr.some(plan.children, (child) => readsRelation(child, relation))

/** The open visits of the child's own sittings: no suspension of the visit and no end of its sitting holds. */
const openOf = (c: BoundCase) =>
	Arr.filter(
		c.visits,
		(x) =>
			Arr.some(sittingsOfCase(c), (s) => s.child === x.child && s.stage === x.stage) &&
			!Arr.some(c.suspended, (s) => s.child === x.child && s.stage === x.stage && s.k === x.k) &&
			!Arr.some(c.ended, (e) => e.child === x.child && e.stage === x.stage)
	)

/** What suspendTest writes, fed the child's own sittings: a moment of each open sitting, a suspension of each visit. */
const suspendedOf = (c: BoundCase) => ({
	moments: Arr.dedupe(textsOf(["child", "stage"], openOf(c))),
	suspensions: textsOf(["child", "stage", "k"], [...c.suspended, ...openOf(c)])
})

/** What recordValue writes for the operator: the child's awaiting items scored where Admin holds them, and graded. */
const evaluatedOf = (c: BoundCase) => {
	const scored = Arr.contains(c.admins, c.operator)
		? Arr.filter(c.awaiting, (a) => a.child === c.child)
		: []
	return {
		scored: textsOf(
			["child", "n", "scorer", "score"],
			Arr.map(scored, (a) => ({ ...a, scorer: c.operator, score: c.score }))
		),
		graded: textsOf(["child", "n"], scored)
	}
}

/** What the app's decision and the ledger's take leave: the decided stage the child's, and a visit of each of its
 * sittings, the decided one among them, beside the visits the case held: the take's `taken` is bound on the take, the
 * guard read once before the take's stratum, after the decision (docs/reads-and-writes.md "Writes"). */
const tookOf = (c: BoundCase) => {
	const stages = Arr.dedupeWith(
		[...c.stages, { child: c.child, key: c.decided }],
		(a, b) => a.child === b.child && a.key === b.key
	)
	const taken = Arr.map(
		Arr.filter(stages, (s) => s.child === c.child),
		(s) => ({ child: s.child, stage: s.key, k: 1 })
	)
	return {
		stages: textsOf(["child", "key"], stages),
		visits: Arr.dedupe(textsOf(["child", "stage", "k"], [...c.visits, ...taken]))
	}
}

/**
 * A relation parameter bound to a higher level's query reads its rows in the lower level's one statement.
 *
 * Its budget:
 *
 * @limitKind derived
 * @derivation runs 16, the rotating stream's exploration as it stood, which no claim reads
 */
export const aRelationParameterBoundToAHigherLevelsQueryReadsItsRowsInTheLowerLevelsOneStatement =
	property.explore(boundCaseGen, {
		needs: Substrate.oneOf({ bound: boundRowsTemplate }, Substrate.fresh),
		budget: { floor: 4 },
		check: (templates, notes: Case<BoundFeature>) => (c) =>
			Effect.scoped(
				Effect.gen(function* () {
					notes.note(
						openOf(c).length > 0
							? "a child with open visits"
							: "a child none of whose sittings is open"
					)
					notes.note(
						Arr.contains(c.admins, c.operator)
							? "an admitted operator"
							: "an operator Admin does not hold"
					)
					const taken = yield* templates.bound
					yield* Effect.provideService(
						Effect.gen(function* () {
							const substrate = yield* Substrate
							const installed = taken.value.installed
							yield* loadMigrated(installed, factsOf(c))
							const world = worldOf(installed.declared)
							yield* withServedDb(
								installed,
								world.server.roles.app,
								{ sub: c.operator },
								({ ctx: db, writer, loadWithTables }) =>
									Effect.gen(function* () {
										const loaded = yield* loadWithTables(world.programs)
										const call = (name: string) => memberCalls(db, member(loaded.members, name))
										const sittings = yield* readOnce(call("sittingsOf"))({
											params: { child: c.child },
											facts: {}
										})
										const bound = yield* readOnce(call("openBound"))({
											params: { child: c.child },
											facts: {}
										})
										const fed = yield* readOnce(call("openFed"))({
											params: { sittings },
											facts: {}
										})
										const visit = ["child", "stage", "k"] as const
										assert.deepEqual(
											textsOf(visit, bound),
											textsOf(visit, fed),
											"the import's bind of the guard reads what openVisit fed its rows reads"
										)
										const input = { params: { child: c.child }, facts: {} }
										const explains = memberWriteExplain(
											writer,
											loaded.tables,
											member(loaded.members, "suspendBound")
										)
										if (explains.kind !== "change") {
											return assert.fail("a ChangeSet explains as a change")
										}
										const plans = yield* explains.explain(input)
										assert.equal(
											plans.length,
											borrowStatements + 1,
											"the bound ChangeSet is one statement after its borrow"
										)
										const suspended = yield* Effect.result(writeOnce(call("suspendBound"))(input))
										if (Result.isFailure(suspended)) {
											return assert.fail(
												`suspendBound applies: ${Formatter.format(suspended.failure)}`
											)
										}
										const evaluation = { params: { child: c.child, score: c.score }, facts: {} }
										const evaluates = memberWriteExplain(
											writer,
											loaded.tables,
											member(loaded.members, "evaluate")
										)
										if (evaluates.kind !== "change") {
											return assert.fail("a ChangeSet explains as a change")
										}
										const strata = yield* evaluates.explain(evaluation)
										assert.equal(
											strata.length,
											borrowStatements + 2,
											"the bound sequence is its two strata's statements after its borrow, no read before"
										)
										assert.ok(
											Arr.every(strata, (s) => !readsRelation(s.plan, "Admin")),
											"no planned statement reads Admin: the guard's one evaluation is its carrier's fill, run before the strata, which read the carrier"
										)
										const evaluated = yield* Effect.result(writeOnce(call("evaluate"))(evaluation))
										if (Result.isFailure(evaluated)) {
											return assert.fail(`evaluate applies: ${Formatter.format(evaluated.failure)}`)
										}
										const decision = { params: { child: c.child, decided: c.decided }, facts: {} }
										const takes = memberWriteExplain(
											writer,
											loaded.tables,
											member(loaded.members, "decideTake")
										)
										if (takes.kind !== "change") {
											return assert.fail("a ChangeSet explains as a change")
										}
										const took = yield* takes.explain(decision)
										assert.equal(
											took.length,
											borrowStatements + 2,
											"the decision and the bound take are two statements after their borrow, no read between"
										)
										const decided = yield* Effect.result(writeOnce(call("decideTake"))(decision))
										if (Result.isFailure(decided)) {
											return assert.fail(`decideTake applies: ${Formatter.format(decided.failure)}`)
										}
										const written = yield* writtenOf(substrate.admin, installed.schema)
										assert.deepEqual(
											written,
											{ ...suspendedOf(c), ...evaluatedOf(c), ...tookOf(c) },
											"the bound programs write what the ledger fed the guard's rows writes"
										)
									})
							)
						}),
						Substrate,
						taken.substrate
					)
				})
			).pipe(bounded),
		oracle: {
			kind: "second-implementation",
			name: "today's form, the ledger's programs fed the rows the app's guard returns, and its writes as stated"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/check/checker.ts",
				original: "\t\t\t\treturn this.#boundRows(src.cell.name, heading, resolved, loc)\n",
				replacement:
					'\t\t\t\treturn this.node({ kind: "InputSet", input: { kind: "declared", param: src.cell.relationUse(heading, loc) }, heading }, loc)\n',
				why: "A relation parameter bound to a query reads the caller's rows of its name anyway, which no caller gives: the bound programs read and write nothing of the child's sittings, or are refused for the rows they lack."
			},
			{
				file: "packages/engine/src/write/frontend/compile.ts",
				original: "\t\t\treturn inline ? [] : [name]",
				replacement: "\t\t\treturn []",
				why: "Every binding a part of each reader's query, as the rule before left one whose readers' states agree on what it reads, here the guard over OperatorToken and Admin, which no stratum writes: both strata of `evaluate` evaluate the guard, each statement in a snapshot of its own, the grade's after the score's read of Admin and joined with no row the call wrote, and generate refuses it (BorrowRefused, gate `unowned` at Graded)."
			}
		]
	})

/** The scorers' write whose grade grades every scored item of the child whoever scored it, by a rule reading no
 * `scorers`, its one or one beside a rule grading the items the scorers scored, is refused at its grade however its
 * guard is spelled: no serial order of two calls admits it (bound-rows.fixtures.ts unconditionedOf). */
export const aGradeOfEveryScoredItemOfTheChildAfterTheGuardsReadIsRefused = property.exhaust(
	finite((source) => ({
		spelling: source.draw(guardSpellingGen),
		grade: source.draw(unconditionedGradeGen)
	})),
	{
		box: "the one grade of every scored item of the child, by its one rule or by a rule beside one grading the items the scorers scored, sequenced after the scores the admitted operator's guard gates, the guard a part of the score's statement or carried",
		needs: {},
		situations: [
			"a part of the score",
			"carried",
			"its one rule",
			"a rule beside the scorers' grade"
		] satisfies ReadonlyArray<GuardSpelling | UnconditionedGrade>,
		check:
			(_, k: Case<GuardSpelling | UnconditionedGrade>) =>
			({ spelling, grade }) =>
				Effect.sync(() => {
					k.note(spelling)
					k.note(grade)
					const compiled = membersOrRefused(
						changeLogin(unconditionedOf("BoundRowsAll", spelling, grade))
					)
					if (!compiled.ok) {
						return assert.fail(
							`the login compiles, its member's faults stated: ${Formatter.format(compiled.error)}`
						)
					}
					const evaluate = defined(
						Option.getOrUndefined(Arr.findFirst(compiled.value, (m) => m.member === "evaluate")),
						"the member evaluate"
					)
					const carried = [...evaluate.entry.compiled.plan.bound.keys()]
					/** Whether more than one statement reads the guard: the call reads it back, or both strata read it. */
					const readers = spelling === "carried" || grade === "a rule beside the scorers' grade"
					assert.ok(
						readers ? carried.length === 1 && carried[0] === "scorers" : carried.length === 0,
						`the guard carried where another statement reads it too, a part of the score's statement where not: ${Formatter.format(carried)}`
					)
					assert.deepEqual(
						evaluate.entry.compiled.locks.faults,
						[
							{
								statement: readers ? 2 : 1,
								relation: "Graded",
								kind: "gate",
								why: "unowned"
							}
						],
						"the grade, after the statement that read Admin, is joined with no row its call wrote"
					)
				}),
		oracle: {
			kind: "specification",
			name: "the gate: a write after a statement that read an immutable fact outside every unit is joined with a row its call wrote (analysis/isolation/borrows.ts gateFaults)"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original:
					"\t\t...(statement > firstFact && ![...fed.carriers].some((c) => gated.get(c) === true)",
				replacement: "\t\t...(false && ![...fed.carriers].some((c) => gated.get(c) === true)",
				why: "A write after a statement that read an immutable fact is never unowned: the grade of every scored item of the child, which a call that missed the operator's admission lands, is admitted."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original:
					'\t\t\t\t\tconst d = this.disjunction(c.at, "branch")\n\t\t\t\t\treturn () => this.#branched(c, d)\n',
				replacement: "\t\t\t\t\treturn () => c\n",
				why: "A UNION's arms each stand where the UNION does, as before GATE-DISJUNCTION, so every row is joined with every arm's reads: the grade's second rule, whose rows read no `scorers`, is taken as joined with the guard's evaluation the first rule matches, and the grade by a rule beside the scorers' is admitted."
			}
		]
	}
)
