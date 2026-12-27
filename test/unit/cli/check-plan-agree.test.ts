/**
 * `grizzle check` first compiles and requires every generated file to be current (failing `Stale` or a compile refusal
 * before any migration check runs), then runs `verifyDrafted`, which asks the no-flag `grizzle plan` question through
 * the single shared request builder (`packages/cli/src/installations.ts` `preparedMigrationInstallations` /
 * `migrateNewRequestOf`).
 *
 * This suite runs `grizzle generate` first so every generated file is current and `check` reaches `verifyDrafted`,
 * against the real `grizzle-compile` engine (`ResidentEngine`, zero PostgreSQL). For every cell in both the
 * single-installation and two-installation bundle spaces it asserts TWO independent claims:
 *
 * 1. Absolute expected answer from a pure coordinate oracle (independent of `packages/cli`), so a defect in the shared
 *    builder that moves `plan` and `check` together fails an assertion immediately rather than hiding behind agreement.
 * 2. Agreement between `check` and no-flag `plan` mapped by the single table:
 *    - `plan` exits 0 and there is no folder to draft -> `check` exits 0 (including 2- and 3-contract open
 *      compatibility windows, since `--contract` is a drafting flag of `plan` and `migrate new`, never `check`);
 *    - `plan` exits 0 and a folder would be drafted (`first` or `beside` with an undrafted advance), or `plan` exits 1
 *      with `Breaking` (`GZ0913`, a breaking advance whose declared retirement matches) -> `check` exits 1 with
 *      `Undrafted` (`GZ0937`);
 *    - `plan` fails with any other refusal (`GZ1016` undeclared breaking advance, `GZ1017` stale older or future
 *      retirement, `GZ1018` unused retirement, `GZ0902` exit 2 stray retirement naming no installation) -> `check` fails
 *      with the exact same exit status, refusal codes, and diagnostic lines.
 *
 * Every cell represents a distinct situation with no silent duplicates:
 * - `fresh` (0 folders) draws only `retirement` over `none | future | stray` (`current` has no meaning before any
 *   committed folder, and ordinal 0 names a generation that does not exist yet);
 * - `gen0` (1 folder, committed 0) draws `current` x `none | committed | future | stray` (no older ordinal < 0 exists);
 * - `gen1-expand` (2 folders, open window of 2 contracts), `gen1-breaking` (2 folders, breaking retirement of gen 0),
 *   and `gen2-open-window` (3 folders, open window of 3 contracts reaching `installedOf`'s `followingWithAncestors`
 *   branch) draw `current` x `none | committed | older | future | stray`, distinguishing real leftover older ordinals
 *   from non-existent future ordinals.
 *
 * Oracle: pure coordinate specification (`expectedSingle`, `expectedBundle`) plus no-flag `plan`'s answer mapped by
 * `expectedCheckFromPlan`.
 */

import * as g from "@bjornpagen/grizzle-schema"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { encodeInput } from "@bjornpagen/grizzle-schema/wire"
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { regex } from "arkregex"
import { Array as Arr, Console, Effect, FileSystem, Record as Rec, Result } from "effect"
import type { Declared } from "#cli/command.ts"
import type { Retirement } from "#cli/config.ts"
import type { Described } from "#cli/describe.ts"
import type { Engine } from "#cli/engine.ts"
import { type CliError, diagnosticOf } from "#cli/errors.ts"
import { check, generate } from "#cli/generate.ts"
import { installationsOf, installedOf } from "#cli/installations.ts"
import { migrateNew, plan } from "#cli/migrate.ts"
import type { Project } from "#cli/project.ts"
import { ResidentEngine, withResidentEngine } from "#test/support/engine.ts"

const gzCodePattern = regex("(GZ[0-9]{4})")

const noop = (): void => undefined

const silentConsole: Console.Console = {
	assert: noop,
	clear: noop,
	count: noop,
	countReset: noop,
	debug: noop,
	dir: noop,
	dirxml: noop,
	error: noop,
	group: noop,
	groupCollapsed: noop,
	groupEnd: noop,
	info: noop,
	log: noop,
	table: noop,
	time: noop,
	timeEnd: noop,
	timeLog: noop,
	trace: noop,
	warn: noop
}

const emptyDeclared = (): Declared => ({
	authorization: { contract: false, renames: [], drops: [], fills: [], reshapes: [] },
	arguments: new Map()
})

type Variant = "both" | "backward"
type Deadline = 10_000 | 10_001 | 10_002 | 10_003

/** Builds an in-memory `Described` installation of `Pair` (`both` or `backward` write programs, login deadline `slaMillis`). */
const pairDescribed = (
	root: string,
	modulePath: string,
	variant: Variant,
	slaMillis: Deadline
): Described => {
	const Keys = g.lockGroup("Keys", { k: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)
	const Left = g.mutable(Keys, "Left", { k: g.int8, x: g.int8 }, (t) => [t.k])
	const Right = g.mutable(Keys, "Right", { k: g.int8, x: g.int8 }, (t) => [t.k])
	const Schema = g.schema(root, [Left, Right], [Keys])
	const left = g
		.transition(Schema)
		.params({ left: g.tuplesOf(Left) })
		.changes((u, p) => [u.update(Left, p.left)])
	const right = g
		.transition(Schema)
		.params({ right: g.tuplesOf(Right) })
		.changes((u, p) => [u.update(Right, p.right)])
	const forward = g.updateProgram(
		"forward",
		Schema,
		g.call,
		g.sequential(left, right),
		[],
		[],
		() => []
	)
	const backward = g.updateProgram(
		"backward",
		Schema,
		g.call,
		g.sequential(right, left),
		[],
		[],
		() => []
	)
	const served: ReadonlyArray<{ readonly name: string; readonly program: g.AnyProgram }> =
		variant === "both"
			? [
					{ name: "forward", program: forward },
					{ name: "backward", program: backward }
				]
			: [{ name: "backward", program: backward }]
	const writer = g.principal(
		"pair_writer",
		Schema,
		[],
		[Left, Right],
		Arr.map(served, (p) => p.program),
		[],
		[],
		[g.policy(Left, g.allTuples), g.policy(Right, g.allTuples)],
		[],
		[]
	)
	const app = g.loginRole("pair_app", Schema, [writer], 4, slaMillis)
	const exportsRecord: Readonly<Record<string, unknown>> = {
		Keys,
		Left,
		Right,
		[root]: Schema,
		...Rec.fromEntries(Arr.map(served, (p) => [p.name, p.program])),
		writer,
		app
	}
	const described = descOf(
		root,
		Arr.map(Rec.toEntries(exportsRecord), ([name, value]) => ({
			module: modulePath,
			export: name,
			value
		}))
	)
	if (described.kind === "refused") {
		return assert.fail(
			`descOf refused ${root}: ${Arr.join(
				Arr.map(described.refusals, (r) => r.message),
				"; "
			)}`
		)
	}
	const [input, ...rest] = described.inputs
	if (input === undefined || Arr.isArrayNonEmpty(rest)) {
		return assert.fail(`${root} must describe exactly one installation`)
	}
	const written = encodeInput(input)
	if (written.kind !== "text") {
		return assert.fail(`encodeInput refused ${root}: ${written.refusal.message}`)
	}
	return { input, text: written.text }
}

const projectOf = (
	dir: string,
	described: readonly [Described, ...Array<Described>],
	retirements: ReadonlyArray<Retirement>
): Project => ({
	root: dir,
	configFile: "grizzle.config.ts",
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements,
	inputs: { kind: "described", described }
})

type CliOutcome =
	| { readonly kind: "ok"; readonly status: 0; readonly codes: ReadonlyArray<string> }
	| {
			readonly kind: "failed"
			readonly tag: CliError["reason"]["_tag"]
			readonly status: 1 | 2 | 70
			readonly codes: ReadonlyArray<string>
			readonly lines: ReadonlyArray<string>
	  }

interface ExpectedOutcome {
	readonly status: 0 | 1 | 2 | 70
	readonly codes: ReadonlyArray<string>
}

const extractCodes = (lines: ReadonlyArray<string>): ReadonlyArray<string> =>
	Arr.filterMap(lines, (line) => {
		const match = gzCodePattern.exec(line)
		return match === null ? Result.failVoid : Result.succeed(match[1])
	})

const outcomeOf = (result: Result.Result<void, CliError>): CliOutcome => {
	if (Result.isSuccess(result)) {
		return { kind: "ok", status: 0, codes: [] }
	}
	const { lines, status } = diagnosticOf(result.failure.reason)
	return {
		kind: "failed",
		tag: result.failure.reason._tag,
		status,
		codes: extractCodes(lines),
		lines
	}
}

/**
 * The single agreement table mapping no-flag `plan`'s answer (and whether any installation has a folder to draft)
 * to `check`'s required exit status and refusal codes once generated files are current.
 */
const expectedCheckFromPlan = (planOutcome: CliOutcome, hasChange: boolean): ExpectedOutcome => {
	if (planOutcome.kind === "ok") {
		return hasChange ? { status: 1, codes: ["GZ0937"] } : { status: 0, codes: [] }
	}
	if (planOutcome.tag === "Breaking") {
		return { status: 1, codes: ["GZ0937"] }
	}
	return { status: planOutcome.status, codes: planOutcome.codes }
}

const histories = ["fresh", "gen0", "gen1-expand", "gen1-breaking", "gen2-open-window"] as const
type HistoryKind = (typeof histories)[number]

const currents = ["unchanged", "expand", "breaking"] as const
type CurrentKind = (typeof currents)[number]

const freshRetirements = ["none", "future", "stray"] as const
type FreshRetirement = (typeof freshRetirements)[number]

const gen0Retirements = ["none", "committed", "future", "stray"] as const
type Gen0Retirement = (typeof gen0Retirements)[number]

const multiGenRetirements = ["none", "committed", "older", "future", "stray"] as const
type MultiGenRetirement = (typeof multiGenRetirements)[number]

type SingleCase =
	| {
			readonly history: "fresh"
			readonly retirement: FreshRetirement
	  }
	| {
			readonly history: "gen0"
			readonly current: CurrentKind
			readonly retirement: Gen0Retirement
	  }
	| {
			readonly history: "gen1-expand" | "gen1-breaking" | "gen2-open-window"
			readonly current: CurrentKind
			readonly retirement: MultiGenRetirement
	  }

type SingleSituation =
	| "unchanged -> exit 0"
	| "open window (2 contracts) unchanged -> exit 0"
	| "open window (3 contracts, ancestors) unchanged -> exit 0"
	| "open window (3 contracts, ancestors) breaking declared -> GZ0937"
	| "no folder -> GZ0937"
	| "undrafted expand -> GZ0937"
	| "undrafted breaking declared -> GZ0937"
	| "undrafted breaking undeclared -> GZ1016"
	| "stale older retirement -> GZ1017"
	| "stale future retirement -> GZ1017"
	| "unused retirement -> GZ1018"
	| "stray retirement -> GZ0902"

const headSpecOf = (
	history: HistoryKind
): { readonly variant: Variant; readonly sla: Deadline } => {
	switch (history) {
		case "fresh":
		case "gen0":
			return { variant: "both", sla: 10_000 }
		case "gen1-expand":
			return { variant: "both", sla: 10_001 }
		case "gen1-breaking":
			return { variant: "backward", sla: 10_000 }
		case "gen2-open-window":
			return { variant: "both", sla: 10_002 }
	}
}

const nextExpandSla = (sla: Deadline): Deadline => {
	switch (sla) {
		case 10_000:
			return 10_001
		case 10_001:
			return 10_002
		case 10_002:
		case 10_003:
			return 10_003
	}
}

const targetSpecOf = (input: SingleCase): { readonly variant: Variant; readonly sla: Deadline } => {
	const head = headSpecOf(input.history)
	if (input.history === "fresh") {
		return head
	}
	switch (input.current) {
		case "unchanged":
			return head
		case "expand":
			return { variant: head.variant, sla: nextExpandSla(head.sla) }
		case "breaking":
			return { variant: head.variant === "both" ? "backward" : "both", sla: 10_000 }
	}
}

const committedOrdinalOf = (
	history: "gen0" | "gen1-expand" | "gen1-breaking" | "gen2-open-window"
): number => {
	switch (history) {
		case "gen0":
			return 0
		case "gen1-expand":
		case "gen1-breaking":
			return 1
		case "gen2-open-window":
			return 2
	}
}

const retirementsFor = (root: string, input: SingleCase): ReadonlyArray<Retirement> => {
	if (input.retirement === "none") {
		return []
	}
	if (input.retirement === "stray") {
		return [{ root: "NoSuchRoot", ordinal: 0 }]
	}
	if (input.history === "fresh") {
		return [{ root, ordinal: 0 }]
	}
	const committed = committedOrdinalOf(input.history)
	switch (input.retirement) {
		case "committed":
			return [{ root, ordinal: committed }]
		case "older":
			return [{ root, ordinal: committed - 1 }]
		case "future":
			return [{ root, ordinal: committed + 1 }]
	}
}

/**
 * Pure coordinate oracle for `checkAgreesWithNoFlagPlan`: derives both `plan` and `check` expected exit statuses and
 * refusal codes solely from the cell's coordinates, without calling `packages/cli`.
 */
const expectedSingle = (
	input: SingleCase
): { readonly plan: ExpectedOutcome; readonly check: ExpectedOutcome } => {
	if (input.retirement === "stray") {
		return {
			plan: { status: 2, codes: ["GZ0902"] },
			check: { status: 2, codes: ["GZ0902"] }
		}
	}
	if (input.history === "fresh") {
		if (input.retirement === "future") {
			return {
				plan: { status: 1, codes: ["GZ1018"] },
				check: { status: 1, codes: ["GZ1018"] }
			}
		}
		return {
			plan: { status: 0, codes: [] },
			check: { status: 1, codes: ["GZ0937"] }
		}
	}
	if (input.retirement === "older" || input.retirement === "future") {
		return {
			plan: { status: 1, codes: ["GZ1017"] },
			check: { status: 1, codes: ["GZ1017"] }
		}
	}
	if (input.retirement === "committed") {
		if (input.current === "breaking") {
			return {
				plan: { status: 1, codes: ["GZ0913"] },
				check: { status: 1, codes: ["GZ0937"] }
			}
		}
		return {
			plan: { status: 1, codes: ["GZ1018"] },
			check: { status: 1, codes: ["GZ1018"] }
		}
	}
	switch (input.current) {
		case "unchanged":
			return {
				plan: { status: 0, codes: [] },
				check: { status: 0, codes: [] }
			}
		case "expand":
			return {
				plan: { status: 0, codes: [] },
				check: { status: 1, codes: ["GZ0937"] }
			}
		case "breaking":
			return {
				plan: { status: 1, codes: ["GZ1016"] },
				check: { status: 1, codes: ["GZ1016"] }
			}
	}
}

const singleLabel = (input: SingleCase): string =>
	input.history === "fresh"
		? `${input.history}/${input.retirement}`
		: `${input.history}/${input.current}/${input.retirement}`

const noteSingleSituation = (
	c: Case<SingleSituation>,
	input: SingleCase,
	planOutcome: CliOutcome,
	checkOutcome: CliOutcome
): void => {
	if (checkOutcome.kind === "ok") {
		if (input.history === "gen2-open-window") {
			c.note("open window (3 contracts, ancestors) unchanged -> exit 0")
		} else if (input.history === "gen1-expand") {
			c.note("open window (2 contracts) unchanged -> exit 0")
		} else {
			c.note("unchanged -> exit 0")
		}
		return
	}
	if (Arr.contains(checkOutcome.codes, "GZ0902")) {
		c.note("stray retirement -> GZ0902")
	} else if (Arr.contains(checkOutcome.codes, "GZ1017")) {
		c.note(
			input.retirement === "older"
				? "stale older retirement -> GZ1017"
				: "stale future retirement -> GZ1017"
		)
	} else if (Arr.contains(checkOutcome.codes, "GZ1018")) {
		c.note("unused retirement -> GZ1018")
	} else if (Arr.contains(checkOutcome.codes, "GZ1016")) {
		c.note("undrafted breaking undeclared -> GZ1016")
	} else if (Arr.contains(checkOutcome.codes, "GZ0937")) {
		if (input.history === "fresh") {
			c.note("no folder -> GZ0937")
		} else if (planOutcome.kind === "failed" && planOutcome.tag === "Breaking") {
			c.note(
				input.history === "gen2-open-window"
					? "open window (3 contracts, ancestors) breaking declared -> GZ0937"
					: "undrafted breaking declared -> GZ0937"
			)
		} else {
			c.note("undrafted expand -> GZ0937")
		}
	}
}

/**
 * Once generated files are current, `grizzle check` (`verifyDrafted`) and no-flag `grizzle plan` both match the pure
 * coordinate oracle (`expectedSingle`) and agree with each other across all 60 distinct single-installation cells
 * (fresh, gen 0, 2-contract open window, breaking retirement, and 3-folder open window exercising `installedOf`'s
 * `followingWithAncestors` branch).
 */
export const checkAgreesWithNoFlagPlan = property.exhaust(
	finite((s): SingleCase => {
		const history = s.draw(element(histories))
		if (history === "fresh") {
			return { history, retirement: s.draw(element(freshRetirements)) }
		}
		const current = s.draw(element(currents))
		if (history === "gen0") {
			return { history, current, retirement: s.draw(element(gen0Retirements)) }
		}
		return { history, current, retirement: s.draw(element(multiGenRetirements)) }
	}),
	{
		needs: { engine: ResidentEngine },
		situations: [
			"unchanged -> exit 0",
			"open window (2 contracts) unchanged -> exit 0",
			"open window (3 contracts, ancestors) unchanged -> exit 0",
			"open window (3 contracts, ancestors) breaking declared -> GZ0937",
			"no folder -> GZ0937",
			"undrafted expand -> GZ0937",
			"undrafted breaking declared -> GZ0937",
			"undrafted breaking undeclared -> GZ1016",
			"stale older retirement -> GZ1017",
			"stale future retirement -> GZ1017",
			"unused retirement -> GZ1018",
			"stray retirement -> GZ0902"
		] satisfies ReadonlyArray<Reached<SingleSituation>>,
		check:
			({ engine }, c: Case<SingleSituation>) =>
			(input) =>
				Effect.gen(function* () {
					const resident = yield* engine
					return yield* Effect.scoped(
						Effect.gen(function* () {
							const fs = yield* FileSystem.FileSystem
							const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-cpa-" })
							const eng: Engine = { executable: resident.executable, args: resident.args }
							const root = "Pair"
							const gen0 = pairDescribed(root, "pair.schema.ts", "both", 10_000)
							if (input.history !== "fresh") {
								yield* migrateNew(projectOf(dir, [gen0], []), eng, "init", emptyDeclared(), [])
							}
							if (input.history === "gen1-expand" || input.history === "gen2-open-window") {
								const gen1 = pairDescribed(root, "pair.schema.ts", "both", 10_001)
								yield* migrateNew(projectOf(dir, [gen1], []), eng, "expand1", emptyDeclared(), [])
							}
							if (input.history === "gen2-open-window") {
								const gen2 = pairDescribed(root, "pair.schema.ts", "both", 10_002)
								yield* migrateNew(projectOf(dir, [gen2], []), eng, "expand2", emptyDeclared(), [])
							} else if (input.history === "gen1-breaking") {
								const gen1 = pairDescribed(root, "pair.schema.ts", "backward", 10_000)
								yield* migrateNew(
									projectOf(dir, [gen1], [{ root, ordinal: 0 }]),
									eng,
									"retire_gen0",
									emptyDeclared(),
									[]
								)
							}

							const spec = targetSpecOf(input)
							const targetDescribed = pairDescribed(root, "pair.schema.ts", spec.variant, spec.sla)
							const target = projectOf(dir, [targetDescribed], retirementsFor(root, input))
							yield* generate(target, eng)

							if (
								input.history === "gen2-open-window" &&
								(input.retirement === "committed" ||
									input.retirement === "older" ||
									input.retirement === "future")
							) {
								const describedInstallations = yield* installationsOf(target)
								const installed = yield* installedOf(target, describedInstallations)
								assert.equal(
									installed[0].history.kind,
									"followingWithAncestors",
									"3-folder open window with a declared retirement must carry ancestor snapshots via installedOf"
								)
								if (installed[0].history.kind === "followingWithAncestors") {
									assert.equal(
										installed[0].history.ancestors.length,
										1,
										"gen0 ancestor snapshot must be carried alongside gen1 previous and gen2 head"
									)
								}
							}

							const label = singleLabel(input)
							const planOutcome = outcomeOf(
								yield* Effect.result(plan(target, eng, emptyDeclared(), []))
							)
							const checkOutcome = outcomeOf(yield* Effect.result(check(target, eng)))
							const expected = expectedSingle(input)

							assert.equal(
								planOutcome.status,
								expected.plan.status,
								`${label}: plan status (${String(planOutcome.status)}) must match coordinate oracle (${String(expected.plan.status)}); plan=${JSON.stringify(planOutcome)}`
							)
							assert.deepEqual(
								planOutcome.codes,
								expected.plan.codes,
								`${label}: plan codes (${Arr.join(planOutcome.codes, ", ")}) must match coordinate oracle (${Arr.join(expected.plan.codes, ", ")})`
							)
							assert.equal(
								checkOutcome.status,
								expected.check.status,
								`${label}: check status (${String(checkOutcome.status)}) must match coordinate oracle (${String(expected.check.status)}); check=${JSON.stringify(checkOutcome)}`
							)
							assert.deepEqual(
								checkOutcome.codes,
								expected.check.codes,
								`${label}: check codes (${Arr.join(checkOutcome.codes, ", ")}) must match coordinate oracle (${Arr.join(expected.check.codes, ", ")})`
							)

							const hasChange = input.history === "fresh" || input.current !== "unchanged"
							const mapped = expectedCheckFromPlan(planOutcome, hasChange)
							assert.equal(
								checkOutcome.status,
								mapped.status,
								`${label}: check status (${String(checkOutcome.status)}) must match mapped plan status (${String(mapped.status)})`
							)
							assert.deepEqual(
								checkOutcome.codes,
								mapped.codes,
								`${label}: check codes (${Arr.join(checkOutcome.codes, ", ")}) must match mapped plan codes (${Arr.join(mapped.codes, ", ")})`
							)
							if (
								planOutcome.kind === "failed" &&
								planOutcome.tag !== "Breaking" &&
								checkOutcome.kind === "failed"
							) {
								assert.deepEqual(
									checkOutcome.lines,
									planOutcome.lines,
									`${label}: check refusal diagnostics must match plan's exact lines`
								)
							}
							noteSingleSituation(c, input, planOutcome, checkOutcome)
						})
					).pipe(
						withResidentEngine(resident),
						Effect.provideService(Console.Console, silentConsole)
					)
				}),
		oracle: {
			kind: "specification",
			name: "pure coordinate oracle (expectedSingle) plus no-flag plan's answer mapped by expectedCheckFromPlan"
		},
		box: "60 distinct cells: fresh x (none | future | stray); gen0 x current x (none | committed | future | stray); (gen1-expand | gen1-breaking | gen2-open-window) x current x (none | committed | older | future | stray)",
		kept: [],
		kills: [
			{
				file: "packages/cli/src/generate.ts",
				original:
					'\t\tconst { request } = yield* migrateNewRequestOf(\n\t\t\tproject,\n\t\t\tinstallations,\n\t\t\t"check",',
				replacement:
					'\t\tconst { request } = yield* migrateNewRequestOf(\n\t\t\t{ ...project, retirements: [] },\n\t\t\tinstallations,\n\t\t\t"check",',
				why: "A check that drops project.retirements passes stale (GZ1017), unused (GZ1018), and stray (GZ0902) retirements that plan refuses."
			},
			{
				file: "packages/cli/src/generate.ts",
				original:
					'\t\t\tcase "refused":\n\t\t\t\treturn yield* refusedLines(project, installations, () => undefined, answer.refusals)\n\t\t\tcase "generated":\n\t\t\tcase "plans":',
				replacement:
					'\t\t\tcase "refused":\n\t\t\t\tif (Arr.every(answer.refusals, (r) => r.code === "GZ1017")) {\n\t\t\t\t\treturn\n\t\t\t\t}\n\t\t\t\treturn yield* refusedLines(project, installations, () => undefined, answer.refusals)\n\t\t\tcase "generated":\n\t\t\tcase "plans":',
				why: "A check that swallows GZ1017 passes a stale retirement entry that plan and migrate new refuse."
			},
			{
				file: "packages/cli/src/installations.ts",
				original: "\t\tyield* strayRetirement(project, installations)",
				replacement: "\t\tvoid strayRetirement",
				why: "Skipping strayRetirement in the shared builder lets a retirement naming no installation pass plan (status 0) and check without GZ0902."
			},
			{
				file: "packages/cli/src/installations.ts",
				original: "\t\tyield* strayRetirement(project, installations)",
				replacement:
					"\t\tif (Arr.some(installations, (i) => i.folders.length > 0)) {\n\t\t\tyield* strayRetirement(project, installations)\n\t\t}",
				why: "Skipping strayRetirement when no installation has a committed folder lets fresh/stray pass plan (status 0) and report GZ0937 in check instead of GZ0902 (status 2) while GZ0902 stays reached on committed cells."
			}
		]
	}
)

const alphaStates = ["unchanged", "breaking-declared", "breaking-undeclared"] as const
type AlphaState = (typeof alphaStates)[number]

const betaRetirements = ["none", "unused", "older", "future", "stray"] as const
type BetaRetirement = (typeof betaRetirements)[number]

interface BundleCase {
	readonly alpha: AlphaState
	readonly betaRetirement: BetaRetirement
}

type BundleSituation =
	| "bundle unchanged -> exit 0"
	| "bundle breaking declared -> GZ0937"
	| "bundle breaking undeclared -> GZ1016"
	| "bundle peer unused retirement -> GZ1018"
	| "bundle peer older retirement -> GZ1017"
	| "bundle peer future retirement -> GZ1017"
	| "bundle stray retirement -> GZ0902"

/**
 * Pure coordinate oracle for `bundleCheckAgreesWithNoFlagPlan` (both `Alpha` and `Beta` committed at generation 1):
 * derives both `plan` and `check` expected exit statuses and refusal codes solely from the cell's coordinates.
 */
const expectedBundle = (
	input: BundleCase
): { readonly plan: ExpectedOutcome; readonly check: ExpectedOutcome } => {
	if (input.betaRetirement === "stray") {
		return {
			plan: { status: 2, codes: ["GZ0902"] },
			check: { status: 2, codes: ["GZ0902"] }
		}
	}
	if (input.betaRetirement === "older" || input.betaRetirement === "future") {
		return {
			plan: { status: 1, codes: ["GZ1017"] },
			check: { status: 1, codes: ["GZ1017"] }
		}
	}
	if (input.betaRetirement === "unused") {
		if (input.alpha === "breaking-undeclared") {
			return {
				plan: { status: 1, codes: ["GZ1016", "GZ1018"] },
				check: { status: 1, codes: ["GZ1016", "GZ1018"] }
			}
		}
		return {
			plan: { status: 1, codes: ["GZ1018"] },
			check: { status: 1, codes: ["GZ1018"] }
		}
	}
	switch (input.alpha) {
		case "unchanged":
			return {
				plan: { status: 0, codes: [] },
				check: { status: 0, codes: [] }
			}
		case "breaking-declared":
			return {
				plan: { status: 1, codes: ["GZ0913"] },
				check: { status: 1, codes: ["GZ0937"] }
			}
		case "breaking-undeclared":
			return {
				plan: { status: 1, codes: ["GZ1016"] },
				check: { status: 1, codes: ["GZ1016"] }
			}
	}
}

/**
 * In a two-installation bundle (`Alpha`, `Beta`, both committed through generation 1), once generated files are
 * current, `grizzle check` and no-flag `grizzle plan` both match `expectedBundle` and agree with each other, never
 * hiding an unused (`GZ1018`), older leftover (`GZ1017`, ordinal 0), future (`GZ1017`, ordinal 2), or stray (`GZ0902`,
 * exit 2) retirement on an unchanged peer while another installation has an undrafted breaking advance.
 */
export const bundleCheckAgreesWithNoFlagPlan = property.exhaust(
	finite((s): BundleCase => ({
		alpha: s.draw(element(alphaStates)),
		betaRetirement: s.draw(element(betaRetirements))
	})),
	{
		needs: { engine: ResidentEngine },
		situations: [
			"bundle unchanged -> exit 0",
			"bundle breaking declared -> GZ0937",
			"bundle breaking undeclared -> GZ1016",
			"bundle peer unused retirement -> GZ1018",
			"bundle peer older retirement -> GZ1017",
			"bundle peer future retirement -> GZ1017",
			"bundle stray retirement -> GZ0902"
		] satisfies ReadonlyArray<Reached<BundleSituation>>,
		check:
			({ engine }, c: Case<BundleSituation>) =>
			(input) =>
				Effect.gen(function* () {
					const resident = yield* engine
					return yield* Effect.scoped(
						Effect.gen(function* () {
							const fs = yield* FileSystem.FileSystem
							const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-cpa-bundle-" })
							const eng: Engine = { executable: resident.executable, args: resident.args }
							const alpha0 = pairDescribed("Alpha", "alpha.schema.ts", "both", 10_000)
							const beta0 = pairDescribed("Beta", "beta.schema.ts", "both", 10_000)
							yield* migrateNew(
								projectOf(dir, [alpha0, beta0], []),
								eng,
								"init",
								emptyDeclared(),
								[]
							)
							const alpha1 = pairDescribed("Alpha", "alpha.schema.ts", "both", 10_001)
							const beta1 = pairDescribed("Beta", "beta.schema.ts", "both", 10_001)
							yield* migrateNew(
								projectOf(dir, [alpha1, beta1], []),
								eng,
								"expand",
								emptyDeclared(),
								[]
							)

							const alphaNext =
								input.alpha === "unchanged"
									? alpha1
									: pairDescribed("Alpha", "alpha.schema.ts", "backward", 10_000)
							const retirements: Array<Retirement> = []
							if (input.alpha === "breaking-declared") {
								retirements.push({ root: "Alpha", ordinal: 1 })
							}
							if (input.betaRetirement === "unused") {
								retirements.push({ root: "Beta", ordinal: 1 })
							} else if (input.betaRetirement === "older") {
								retirements.push({ root: "Beta", ordinal: 0 })
							} else if (input.betaRetirement === "future") {
								retirements.push({ root: "Beta", ordinal: 2 })
							} else if (input.betaRetirement === "stray") {
								retirements.push({ root: "Ghost", ordinal: 0 })
							}

							const target = projectOf(dir, [alphaNext, beta1], retirements)
							yield* generate(target, eng)

							const label = `${input.alpha}/${input.betaRetirement}`
							const planOutcome = outcomeOf(
								yield* Effect.result(plan(target, eng, emptyDeclared(), []))
							)
							const checkOutcome = outcomeOf(yield* Effect.result(check(target, eng)))
							const expected = expectedBundle(input)

							assert.equal(
								planOutcome.status,
								expected.plan.status,
								`${label}: plan status (${String(planOutcome.status)}) must match coordinate oracle (${String(expected.plan.status)})`
							)
							assert.deepEqual(
								planOutcome.codes,
								expected.plan.codes,
								`${label}: plan codes (${Arr.join(planOutcome.codes, ", ")}) must match coordinate oracle (${Arr.join(expected.plan.codes, ", ")})`
							)
							assert.equal(
								checkOutcome.status,
								expected.check.status,
								`${label}: check status (${String(checkOutcome.status)}) must match coordinate oracle (${String(expected.check.status)})`
							)
							assert.deepEqual(
								checkOutcome.codes,
								expected.check.codes,
								`${label}: check codes (${Arr.join(checkOutcome.codes, ", ")}) must match coordinate oracle (${Arr.join(expected.check.codes, ", ")})`
							)

							const hasChange = input.alpha !== "unchanged"
							const mapped = expectedCheckFromPlan(planOutcome, hasChange)
							assert.equal(
								checkOutcome.status,
								mapped.status,
								`${label}: check status (${String(checkOutcome.status)}) must match mapped plan status (${String(mapped.status)})`
							)
							assert.deepEqual(
								checkOutcome.codes,
								mapped.codes,
								`${label}: check codes (${Arr.join(checkOutcome.codes, ", ")}) must match mapped plan codes (${Arr.join(mapped.codes, ", ")})`
							)
							if (
								planOutcome.kind === "failed" &&
								planOutcome.tag !== "Breaking" &&
								checkOutcome.kind === "failed"
							) {
								assert.deepEqual(
									checkOutcome.lines,
									planOutcome.lines,
									`${label}: check refusal lines must match plan's`
								)
							}
							if (checkOutcome.kind === "ok") {
								c.note("bundle unchanged -> exit 0")
							} else if (Arr.contains(checkOutcome.codes, "GZ0902")) {
								c.note("bundle stray retirement -> GZ0902")
							} else if (Arr.contains(checkOutcome.codes, "GZ1017")) {
								c.note(
									input.betaRetirement === "older"
										? "bundle peer older retirement -> GZ1017"
										: "bundle peer future retirement -> GZ1017"
								)
							} else if (Arr.contains(checkOutcome.codes, "GZ1018")) {
								c.note("bundle peer unused retirement -> GZ1018")
							} else if (Arr.contains(checkOutcome.codes, "GZ1016")) {
								c.note("bundle breaking undeclared -> GZ1016")
							} else if (Arr.contains(checkOutcome.codes, "GZ0937")) {
								c.note("bundle breaking declared -> GZ0937")
							}
						})
					).pipe(
						withResidentEngine(resident),
						Effect.provideService(Console.Console, silentConsole)
					)
				}),
		oracle: {
			kind: "specification",
			name: "pure coordinate oracle (expectedBundle) plus no-flag plan's answer mapped by expectedCheckFromPlan over a two-installation bundle"
		},
		box: "(alpha: unchanged | breaking-declared | breaking-undeclared) x (betaRetirement: none | unused | older | future | stray)",
		kept: [],
		kills: [
			{
				file: "packages/cli/src/installations.ts",
				original: "\t\t\tretirePredecessor: retirementOf(project, installation.root),",
				replacement: '\t\t\tretirePredecessor: { kind: "none" },',
				why: "Dropping retirePredecessor in the shared builder suppresses GZ1017 and GZ1018 on unused, older, or future peer retirements and turns declared breaking advances into GZ1016."
			}
		]
	}
)
