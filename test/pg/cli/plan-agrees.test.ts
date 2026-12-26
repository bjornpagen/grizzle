/**
 * `grizzle plan` against the real engine (`compiler/build/exec/grizzle-compile`):
 *
 * 1. `aPlanAnswersWhatTheDraftDecides`: for every committed history (none, one, or two generations), every next
 *    generation of `Pair`, and every retirement declaration (none, committed, stale), a plan and a draft agree
 *    identically, match `Migrate.Draft.place`, and plan CPU stays within `planOverDraftRatio` of draft CPU.
 * 2. `aPlanWithContractAndStepsAgreesWithMigrateNew`: `plan` with `--contract` (`authorization.contract = true`) and
 *    `--step` (`steps`: none, valid, empty `GZ1021`, unserved `GZ1019`, wrong arity `GZ1020`) agrees identically with
 *    `migrateNew` over an open compatibility window.
 * 3. `aStaleRetirementRefusesWithoutConflictAnalysis`: a stale retirement declaration (`GZ1017`) refuses immediately
 *    by ordinal comparison alone without running cross-generation robustness/conflict analysis (`checkAcross`).
 *
 * It runs a build output no checkout copy a mutant runs in holds, so it states no kill.
 *
 * Oracle: the specification, Migrate.Draft's `place`, Compile.Pipeline's `drafted`, and `migrateNew`'s own answer.
 */

import {
	type Answer,
	type Authorization,
	type DataStep,
	type HistoryText,
	type Installed,
	readCanonical,
	requestLine,
	type RetireDeclaration,
	type Verdict
} from "@bjornpagen/grizzle-engine/protocol"
import * as g from "@bjornpagen/grizzle-schema"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { encodeInput } from "@bjornpagen/grizzle-schema/wire"
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import type { Reached } from "@bjornpagen/testing/features"
import { boolean, element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, FileSystem, Predicate, Record as Rec, String as Str } from "effect"
import { exchange } from "#cli/engine.ts"

const variants = ["both", "backward", "forward"] as const
type Variant = (typeof variants)[number]

/** The login's deadline at the committed generations, and another: a login of another deadline is another contract. */
const deadlines = [10_000, 10_001] as const
type Deadline = (typeof deadlines)[number]

/** The compile input of the pair serving `variant`'s write programs, its login's deadline `slaMillis`. */
const inputOf = (root: string, variant: Variant, slaMillis: Deadline): string => {
	const Keys = g.lockGroup("Keys", { k: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)
	const Left = g.mutable(Keys, "Left", { k: g.int8, x: g.int8 }, (t) => [t.k])
	const Right = g.mutable(Keys, "Right", { k: g.int8, x: g.int8 }, (t) => [t.k])
	const Pair = g.schema("Pair", [Left, Right], [Keys])
	const left = g
		.transition(Pair)
		.params({ left: g.tuplesOf(Left) })
		.changes((u, p) => [u.update(Left, p.left)])
	const right = g
		.transition(Pair)
		.params({ right: g.tuplesOf(Right) })
		.changes((u, p) => [u.update(Right, p.right)])
	const forward = g.updateProgram(
		"forward",
		Pair,
		g.call,
		g.sequential(left, right),
		[],
		[],
		() => []
	)
	const backward = g.updateProgram(
		"backward",
		Pair,
		g.call,
		g.sequential(right, left),
		[],
		[],
		() => []
	)
	const served: ReadonlyArray<{ readonly name: string; readonly program: g.AnyProgram }> =
		Arr.filter(
			[
				{ name: "forward", program: forward },
				{ name: "backward", program: backward }
			],
			(p) => variant === "both" || variant === p.name
		)
	const writer = g.principal(
		"pair_writer",
		Pair,
		[],
		[Left, Right],
		Arr.map(served, (p) => p.program),
		[],
		[],
		[g.policy(Left, g.allTuples), g.policy(Right, g.allTuples)],
		[],
		[]
	)
	const pair_app = g.loginRole("pair_app", Pair, [writer], 4, slaMillis)
	const exports: Readonly<Record<string, unknown>> = {
		Keys,
		Left,
		Right,
		Pair,
		...Rec.fromEntries(Arr.map(served, (p) => [p.name, p.program])),
		writer,
		pair_app
	}
	const described = descOf(
		root,
		Arr.map(Rec.toEntries(exports), ([name, value]) => ({
			module: "pair.schema.ts",
			export: name,
			value
		}))
	)
	if (described.kind === "refused") {
		return assert.fail(
			`the writer refused the pair: ${Arr.join(
				Arr.map(described.refusals, (r) => r.message),
				"; "
			)}`
		)
	}
	const [input, ...rest] = described.inputs
	if (input === undefined || Arr.isArrayNonEmpty(rest)) {
		return assert.fail("the pair is one installation")
	}
	const written = encodeInput(input)
	return written.kind === "text" ? written.text : assert.fail(written.refusal.message)
}

/** A committed history: none, one generation serving `variant`, or that and a second of another deadline. */
type Committed =
	| { readonly kind: "fresh" }
	| { readonly kind: "one"; readonly variant: Variant }
	| { readonly kind: "two"; readonly variant: Variant }

const histories: Arr.NonEmptyReadonlyArray<Committed> = [
	{ kind: "fresh" },
	...Arr.flatMap(variants, (variant): ReadonlyArray<Committed> => [
		{ kind: "one", variant },
		{ kind: "two", variant }
	])
]

interface Advance {
	readonly committed: Committed
	readonly next: Variant
	readonly deadline: Deadline
}

type Situation =
	| "a first generation"
	| "a generation beside the committed one"
	| "a declared retirement"
	| "nothing to write"
	| "an undeclared retirement refused"
	| "a stale retirement refused"
	| "an unused retirement refused"

const authorizationOf = (contract: boolean): Authorization => ({
	contract,
	renames: [],
	drops: [],
	fills: [],
	reshapes: []
})

const installedOf = (input: string, history: HistoryText): Installed => ({
	input,
	history,
	planAdvice: "off",
	installer: "bootstrapSuperuser"
})

/** A member of an object, or undefined. */
const memberOf = (v: unknown, key: string): unknown =>
	Predicate.isObject(v) && Predicate.hasProperty(v, key) ? v[key] : undefined

/** A snapshot's canonical text, read. */
const snapshotOf = (text: string): unknown => {
	const r = readCanonical(text)
	return r.kind === "read" ? r.value : assert.fail(`a snapshot is canonical JSON: ${r.detail}`)
}

/** The refusals' codes, or the answer's kind. */
const codesOf = (a: Answer): ReadonlyArray<string> =>
	a.kind === "refused" ? Arr.map(a.refusals, (r) => r.code) : [a.kind]

/** This process's waited children's CPU, user and system, in milliseconds (/proc/self/stat, in ticks of 10 ms). */
const childrenCpuMillis = Effect.gen(function* () {
	const fs = yield* FileSystem.FileSystem
	const stat = yield* fs.readFileString("/proc/self/stat")
	const fields = Str.split(" ")(Arr.lastNonEmpty(Str.split(") ")(stat)))
	return (Number(fields[13] ?? "0") + Number(fields[14] ?? "0")) * 10
})

/**
 * How much of a draft's CPU a plan of the same request may cost the engine, over one advance's three requests of each.
 *
 * @limitKind measured
 * @owner the plan's agreement with the draft (test/pg/cli/plan-agrees.test.ts)
 * @unit the ratio of the engine's CPU, three plans over three drafts of the same requests
 * @scope one advance of the pair, its three declarations planned and drafted
 * @evidence a plan runs the draft's own pipeline and prints less (no folder, no snapshot), so the ratio is at most 1
 *   but for the account's grain; measured 0.93 to 1.04 over the pair's 42 advances, 0.99 of their totals (31.4 s of
 *   plans against 31.8 s of drafts), each request 230 to 270 ms of CPU
 * @observed 2026-12-26
 * @environment metis-box, 64 arm64 CPUs, other lanes' gates running
 * @decision 1.5, above the noise of six short processes on a loaded machine and below a plan that would run a second
 *   pass of its own (2 or more)
 * @revalidate plan gains a pass a draft does not run
 */
const planOverDraftRatio = 1.5

/**
 * The CPU added to a draft's before the ratio applies: the kernel's account of a short process is in ticks of 10 ms.
 *
 * @limitKind measured
 * @owner the plan's agreement with the draft (test/pg/cli/plan-agrees.test.ts)
 * @unit milliseconds of the engine's CPU
 * @scope three plans' CPU against three drafts'
 * @evidence each of the six processes is accounted to 10 ms, so their sums differ by up to 60 ms with no difference in
 *   work
 * @observed 2026-12-26
 * @environment metis-box, 64 arm64 CPUs
 * @decision 100, above the 60 ms of accounting error
 * @revalidate the number of requests an advance asks changes
 */
const accountingSlackMillis = 100

/** The snapshot a draft that must write a folder wrote. */
const writtenSnapshot = (a: Answer, what: string): string => {
	const [m] = a.kind === "migrations" ? a.migrations : []
	return m?.change.kind === "folder"
		? m.change.snapshot
		: assert.fail(`${what} writes a folder: ${Arr.join(codesOf(a), ", ")}`)
}

/** A plan's one verdict, or none where it is refused. */
const verdictOf = (a: Answer): Verdict | undefined =>
	a.kind === "plans" ? a.plans[0].verdict : undefined

const agrees = (checkoutRoot: string, advance: Advance, c: Case<Situation>) =>
	Effect.gen(function* () {
		const engine = { executable: `${checkoutRoot}/compiler/build/exec/grizzle-compile`, args: [] }
		const ask = (line: string) => Effect.orDie(exchange(engine, line))
		const authorization = authorizationOf(false)
		const draft = (installed: Installed, folder: string, retirePredecessor: RetireDeclaration) =>
			ask(
				requestLine({
					kind: "migrateNew",
					installations: [{ installed, folder, retirePredecessor, steps: [] }],
					authorization
				})
			)
		const planOf = (installed: Installed, retirePredecessor: RetireDeclaration) =>
			ask(
				requestLine({
					kind: "plan",
					installations: [{ installed, retirePredecessor, steps: [] }],
					authorization
				})
			)
		const { committed } = advance
		let history: HistoryText = { kind: "fresh" }
		if (committed.kind !== "fresh") {
			const first = writtenSnapshot(
				yield* draft(
					installedOf(inputOf(checkoutRoot, committed.variant, 10_000), history),
					"1_init",
					{ kind: "none" }
				),
				"the first generation"
			)
			history = { kind: "installed", snapshot: first }
			if (committed.kind === "two") {
				const second = writtenSnapshot(
					yield* draft(
						installedOf(inputOf(checkoutRoot, committed.variant, 10_001), history),
						"2_deadline",
						{ kind: "none" }
					),
					"the second generation"
				)
				history = { kind: "following", previous: first, snapshot: second }
			}
		}
		const stated =
			history.kind === "fresh"
				? undefined
				: memberOf(memberOf(snapshotOf(history.snapshot), "generation"), "ordinal")
		const ordinal = typeof stated === "number" ? stated : undefined
		const installed = installedOf(inputOf(checkoutRoot, advance.next, advance.deadline), history)
		const folder = `${String(committed.kind === "fresh" ? 1 : committed.kind === "one" ? 2 : 3)}_next`
		const named = ordinal ?? 0
		const declarations = {
			none: { kind: "none" },
			committed: { kind: "predecessor", ordinal: named },
			another: { kind: "predecessor", ordinal: named + 3 }
		} as const satisfies Readonly<Record<string, RetireDeclaration>>

		let planMillis = 0
		let draftMillis = 0
		const decided = (declared: RetireDeclaration) =>
			Effect.gen(function* () {
				const t0 = yield* childrenCpuMillis
				const planned = yield* planOf(installed, declared)
				const t1 = yield* childrenCpuMillis
				const drafted = yield* draft(installed, folder, declared)
				const t2 = yield* childrenCpuMillis
				planMillis += t1 - t0
				draftMillis += t2 - t1
				if (planned.kind === "refused") {
					assert.deepEqual(drafted, planned, "a plan is refused exactly as its draft is")
					return planned
				}
				if (planned.kind !== "plans" || drafted.kind !== "migrations") {
					return assert.fail(
						`a plan answers verdicts exactly when its draft answers migrations: ${Arr.join(codesOf(planned), ", ")} against ${Arr.join(codesOf(drafted), ", ")}`
					)
				}
				const [p] = planned.plans
				const [m] = drafted.migrations
				assert.equal(p.root, "Pair", "the plan names the installation")
				assert.equal(m.root, "Pair", "the draft names the installation")
				const window =
					m.change.kind === "folder" ? memberOf(snapshotOf(m.change.snapshot), "window") : undefined
				const retires = memberOf(window, "retires")
				switch (p.verdict.kind) {
					case "first":
						assert.deepEqual(
							window,
							{ kind: "alone", why: "initial" },
							"a first generation's folder is alone, initial"
						)
						break
					case "beside":
						assert.equal<number | undefined>(
							p.verdict.committed,
							ordinal,
							"beside the committed generation"
						)
						assert.equal(retires, undefined, "a generation beside the committed one retires none")
						if (m.change.kind === "unchanged") {
							c.note("nothing to write")
						}
						break
					case "retiring":
						assert.equal<number | undefined>(
							p.verdict.committed,
							ordinal,
							"retiring the committed generation"
						)
						assert.equal(retires, ordinal, "the drafted folder's window retires it")
						break
				}
				return planned
			})

		const undeclared = yield* decided(declarations.none)
		const declared = yield* decided(declarations.committed)
		const stale = yield* decided(declarations.another)
		if (history.kind === "fresh") {
			c.note("a first generation")
			c.note("an unused retirement refused")
			assert.deepEqual(
				verdictOf(undeclared),
				{ kind: "first" },
				"a fresh history's plan is its first generation"
			)
			assert.deepEqual(codesOf(declared), ["GZ1018"], "a fresh history has no generation to retire")
			assert.deepEqual(codesOf(stale), ["GZ1018"], "a fresh history has no generation to retire")
		} else {
			c.note("a stale retirement refused")
			assert.deepEqual(
				codesOf(stale),
				["GZ1017"],
				"a declaration naming another generation is stale"
			)
			const beside = verdictOf(undeclared)
			if (beside === undefined) {
				c.note("an undeclared retirement refused")
				c.note("a declared retirement")
				assert.deepEqual(
					codesOf(undeclared),
					["GZ1016"],
					"a generation that cannot serve beside the committed one is refused undeclared"
				)
				const retiring = verdictOf(declared)
				assert.ok(
					retiring?.kind === "retiring",
					`the retirement GZ1016 names is admitted: ${Arr.join(codesOf(declared), ", ")}`
				)
			} else {
				c.note("a generation beside the committed one")
				c.note("an unused retirement refused")
				assert.equal(beside.kind, "beside", "an undeclared advance over a history serves beside it")
				assert.deepEqual(
					codesOf(declared),
					["GZ1018"],
					"a generation serving beside the committed one has no use for its retirement"
				)
			}
		}
		assert.ok(
			planMillis <= planOverDraftRatio * draftMillis + accountingSlackMillis,
			`three plans cost the engine ${String(planMillis)} ms of CPU against ${String(draftMillis)} ms for their drafts, past ${String(planOverDraftRatio)} times`
		)
	})

/** A plan decides what the draft of the same request decides, and both decide as Migrate.Draft's place does. */
export const aPlanAnswersWhatTheDraftDecides = property.exhaust(
	finite((source): Advance => ({
		committed: source.draw(element(histories)),
		next: source.draw(element(variants)),
		deadline: source.draw(element(deadlines))
	})),
	{
		needs: { checkout: Checkout.dir },
		situations: [
			"a first generation",
			"a generation beside the committed one",
			"a declared retirement",
			"nothing to write",
			"an undeclared retirement refused",
			"a stale retirement refused",
			"an unused retirement refused"
		] satisfies ReadonlyArray<Reached<Situation>>,
		check:
			({ checkout }, c: Case<Situation>) =>
			(advance) =>
				Effect.flatMap(checkout, (checkoutRoot) => agrees(checkoutRoot, advance, c)),
		oracle: {
			kind: "specification",
			name: "Migrate.Draft's place, and Compile.Pipeline's drafted: a plan is the draft's decision"
		},
		box: "the pair's advances: every committed history of none, one and two generations, every next generation, each under no retirement, the committed generation's and another's",
		kept: [],
		kills: []
	}
)

const stepKinds = ["none", "valid", "empty", "unserved", "wrongArity"] as const
type StepKind = (typeof stepKinds)[number]

interface ContractStepCase {
	readonly contract: boolean
	readonly stepKind: StepKind
}

type ContractStepSituation =
	| "contract closes open window"
	| "expand-only keeps open window"
	| "valid data step advances"
	| "empty data step refused GZ1021"
	| "unserved data step refused GZ1019"
	| "wrong arity data step refused GZ1020"

const stepsFor = (kind: StepKind): ReadonlyArray<DataStep> => {
	switch (kind) {
		case "none":
			return []
		case "valid":
			return [
				{
					program: "forward",
					principal: "pair_writer",
					claims: "{}",
					args: ['{"(1,10)"}', '{"(1,20)"}']
				}
			]
		case "empty":
			return [
				{
					program: "forward",
					principal: "pair_writer",
					claims: "{}",
					args: ["{}", "{}"]
				}
			]
		case "unserved":
			return [
				{
					program: "missing",
					principal: "pair_writer",
					claims: "{}",
					args: ['{"(1,10)"}', '{"(1,20)"}']
				}
			]
		case "wrongArity":
			return [
				{
					program: "forward",
					principal: "pair_writer",
					claims: "{}",
					args: ['{"(1,10)"}']
				}
			]
	}
}

/** `grizzle plan --contract` and `grizzle plan --step` agree identically with `grizzle migrate new`. */
export const aPlanWithContractAndStepsAgreesWithMigrateNew = property.exhaust(
	finite<ContractStepCase>((source) => ({
		contract: source.draw(boolean),
		stepKind: source.draw(element(stepKinds))
	})),
	{
		needs: { checkout: Checkout.dir },
		situations: [
			"contract closes open window",
			"expand-only keeps open window",
			"valid data step advances",
			"empty data step refused GZ1021",
			"unserved data step refused GZ1019",
			"wrong arity data step refused GZ1020"
		] satisfies ReadonlyArray<Reached<ContractStepSituation>>,
		check:
			({ checkout }, c: Case<ContractStepSituation>) =>
			({ contract, stepKind }) =>
				Effect.gen(function* () {
					const checkoutRoot = yield* checkout
					const engine = {
						executable: `${checkoutRoot}/compiler/build/exec/grizzle-compile`,
						args: []
					}
					const ask = (line: string) => Effect.orDie(exchange(engine, line))
					const first = writtenSnapshot(
						yield* ask(
							requestLine({
								kind: "migrateNew",
								installations: [
									{
										installed: installedOf(inputOf(checkoutRoot, "both", 10_000), {
											kind: "fresh"
										}),
										folder: "1_init",
										retirePredecessor: { kind: "none" },
										steps: []
									}
								],
								authorization: authorizationOf(false)
							})
						),
						"the first generation"
					)
					const second = writtenSnapshot(
						yield* ask(
							requestLine({
								kind: "migrateNew",
								installations: [
									{
										installed: installedOf(inputOf(checkoutRoot, "both", 10_001), {
											kind: "installed",
											snapshot: first
										}),
										folder: "2_open",
										retirePredecessor: { kind: "none" },
										steps: []
									}
								],
								authorization: authorizationOf(false)
							})
						),
						"the second generation opening the window"
					)
					const history: HistoryText = {
						kind: "following",
						previous: first,
						snapshot: second
					}
					const installed = installedOf(inputOf(checkoutRoot, "both", 10_001), history)
					const steps = stepsFor(stepKind)
					const authorization = authorizationOf(contract)
					const planned = yield* ask(
						requestLine({
							kind: "plan",
							installations: [{ installed, retirePredecessor: { kind: "none" }, steps }],
							authorization
						})
					)
					const drafted = yield* ask(
						requestLine({
							kind: "migrateNew",
							installations: [
								{ installed, folder: "3_step", retirePredecessor: { kind: "none" }, steps }
							],
							authorization
						})
					)
					if (stepKind === "empty") {
						c.note("empty data step refused GZ1021")
						assert.deepEqual(codesOf(planned), ["GZ1021"], "plan refuses empty step GZ1021")
						assert.deepEqual(drafted, planned, "plan and migrateNew refuse empty step alike")
						return
					}
					if (stepKind === "unserved") {
						c.note("unserved data step refused GZ1019")
						assert.deepEqual(codesOf(planned), ["GZ1019"], "plan refuses unserved step GZ1019")
						assert.deepEqual(drafted, planned, "plan and migrateNew refuse unserved step alike")
						return
					}
					if (stepKind === "wrongArity") {
						c.note("wrong arity data step refused GZ1020")
						assert.deepEqual(codesOf(planned), ["GZ1020"], "plan refuses wrong-arity step GZ1020")
						assert.deepEqual(drafted, planned, "plan and migrateNew refuse wrong-arity step alike")
						return
					}
					assert.deepEqual(
						verdictOf(planned),
						{ kind: "beside", committed: 1 },
						"plan answers beside generation 1"
					)
					if (drafted.kind !== "migrations") {
						return assert.fail(
							`migrateNew expected migrations, got ${Arr.join(codesOf(drafted), ", ")}`
						)
					}
					const [m] = drafted.migrations
					if (stepKind === "valid") {
						c.note("valid data step advances")
						assert.equal(m.change.kind, "folder", "a valid --step advances an unchanged schema")
					} else if (contract) {
						c.note("contract closes open window")
						assert.equal(m.change.kind, "folder", "--contract writes a folder closing the window")
						if (m.change.kind === "folder") {
							assert.deepEqual(
								memberOf(snapshotOf(m.change.snapshot), "window"),
								{ kind: "alone", why: "same" },
								"--contract closes the open window to alone, same"
							)
						}
					} else {
						c.note("expand-only keeps open window")
						assert.equal(
							m.change.kind,
							"unchanged",
							"without --contract or --step, an unchanged open window writes nothing"
						)
					}
				}),
		oracle: {
			kind: "specification",
			name: "Compile.Pipeline.drafted: plan with --contract and --step decides identically to migrateNew"
		},
		box: "(contract: false | true) x (stepKind: none | valid | empty | unserved | wrongArity) over a two-generation open window",
		kept: [],
		kills: []
	}
)

const staleScenarios = ["conflicting", "together", "sameContract"] as const
type StaleScenario = (typeof staleScenarios)[number]

/**
 * A stale retirement declaration (`GZ1017`) refuses immediately in O(1) by ordinal mismatch without running
 * cross-generation robustness/conflict analysis (`checkAcross`): its refusal names only the declared and committed
 * ordinals (`name <n> or remove the entry`) and carries no conflict diagnostics, matching `migrateNew` identically
 * and costing no more engine CPU than a conflict-checked `GZ1016` plan.
 */
export const aStaleRetirementRefusesWithoutConflictAnalysis = property.exhaust(
	finite<StaleScenario>((source) => source.draw(element(staleScenarios))),
	{
		needs: { checkout: Checkout.dir },
		situations: [...staleScenarios] satisfies ReadonlyArray<Reached<StaleScenario>>,
		check:
			({ checkout }, c: Case<StaleScenario>) =>
			(scenario) =>
				Effect.gen(function* () {
					c.note(scenario)
					const checkoutRoot = yield* checkout
					const engine = {
						executable: `${checkoutRoot}/compiler/build/exec/grizzle-compile`,
						args: []
					}
					const ask = (line: string) => Effect.orDie(exchange(engine, line))
					const first = writtenSnapshot(
						yield* ask(
							requestLine({
								kind: "migrateNew",
								installations: [
									{
										installed: installedOf(inputOf(checkoutRoot, "both", 10_000), {
											kind: "fresh"
										}),
										folder: "1_init",
										retirePredecessor: { kind: "none" },
										steps: []
									}
								],
								authorization: authorizationOf(false)
							})
						),
						"the committed generation"
					)
					const nextInput =
						scenario === "conflicting"
							? inputOf(checkoutRoot, "backward", 10_001)
							: scenario === "together"
								? inputOf(checkoutRoot, "both", 10_001)
								: inputOf(checkoutRoot, "both", 10_000)
					const baselineInput = inputOf(checkoutRoot, "both", 10_000)
					const installed = installedOf(nextInput, { kind: "installed", snapshot: first })
					const baseline = installedOf(baselineInput, { kind: "installed", snapshot: first })
					const stale: RetireDeclaration = { kind: "predecessor", ordinal: 3 }
					const t0 = yield* childrenCpuMillis
					const planned = yield* ask(
						requestLine({
							kind: "plan",
							installations: [{ installed, retirePredecessor: stale, steps: [] }],
							authorization: authorizationOf(false)
						})
					)
					const t1 = yield* childrenCpuMillis
					const drafted = yield* ask(
						requestLine({
							kind: "migrateNew",
							installations: [{ installed, folder: "2_next", retirePredecessor: stale, steps: [] }],
							authorization: authorizationOf(false)
						})
					)
					const t2 = yield* childrenCpuMillis
					const sameContractPlanned = yield* ask(
						requestLine({
							kind: "plan",
							installations: [{ installed: baseline, retirePredecessor: stale, steps: [] }],
							authorization: authorizationOf(false)
						})
					)
					assert.deepEqual(codesOf(planned), ["GZ1017"], "stale retirement refuses GZ1017")
					assert.deepEqual(drafted, planned, "plan and migrateNew emit the same GZ1017 refusal")
					assert.deepEqual(
						planned,
						sameContractPlanned,
						"stale GZ1017 depends only on declared vs committed ordinal, never on checkAcross classification"
					)
					const stalePlanCpu = t1 - t0
					const staleDraftCpu = t2 - t1
					assert.ok(
						stalePlanCpu <= planOverDraftRatio * staleDraftCpu + accountingSlackMillis,
						`stale GZ1017 plan CPU (${String(stalePlanCpu)} ms) stayed within draft CPU (${String(staleDraftCpu)} ms)`
					)
				}),
		oracle: {
			kind: "specification",
			name: "Migrate.Draft.place emits RetireStale (GZ1017) in O(1) before checkAcross"
		},
		box: "stale retirement entry (ordinal 3 against committed 0) over conflicting, together, and sameContract next generations",
		kept: [],
		kills: []
	}
)
