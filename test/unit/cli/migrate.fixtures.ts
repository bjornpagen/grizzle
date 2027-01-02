/**
 * What the properties of migrate.test.ts read: `grizzle migrate new` and `grizzle plan` over a scratch copy of the fixture
 * project, against the stand-in engine, through the command line's own argument reading.
 */

import { requestLine } from "@bjornpagen/grizzle-engine/protocol"
import { assert } from "@bjornpagen/testing/assert"
import type { Gen } from "@bjornpagen/testing/gen"
import { element } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Console, Effect, FileSystem, Result, String as Str } from "effect"
import { diagnosticOf } from "#cli/errors.ts"
import { installationsOf, installedOf } from "#cli/installations.ts"
import {
	acceptedContractCount,
	migrateNew,
	openWindowAdvisory,
	openWindowAdvisoryThreshold,
	plan
} from "#cli/migrate.ts"
import type { Project } from "#cli/project.ts"
import { decodeSnapshotText } from "#cli/snapshot.ts"
import { joinPath } from "#test/support/files.ts"
import { declaredOf, engine, inScratch } from "#test/unit/cli/generate.fixtures.ts"

/** The committed folders a draft beside a stray folder meets, the stray's name and the refusal's lines. */
const strays: Readonly<
	Record<
		"a draft beside a misnamed folder" | "a draft beside a repeated ordinal",
		{ readonly stray: string; readonly line: string }
	>
> = {
	"a draft beside a misnamed folder": {
		stray: "01_again",
		line: "migrations/Shop/01_again GZ0923 a migration folder is named <ordinal>_<name>: an ordinal of no leading zero, at least 1, and the name migrate new took"
	},
	"a draft beside a repeated ordinal": {
		stray: "1_again",
		line: "migrations/Shop/1_init GZ0923 the folder's ordinal is migrations/Shop/1_again's too: each folder of an installation has its own"
	}
}

/** What a migrate new is asked to do. */
type Draft =
	| "a first draft"
	| "a misplaced snapshot"
	| "a gap"
	| "a restamp without SQL"
	| "a draft with nothing changed"
	| "a drop naming nothing"
	| keyof typeof strays

export const drafts: Gen<Draft> = (s) =>
	s.draw(
		element([
			"a first draft",
			"a misplaced snapshot",
			"a gap",
			"a restamp without SQL",
			"a draft with nothing changed",
			"a drop naming nothing",
			"a draft beside a misnamed folder",
			"a draft beside a repeated ordinal"
		] as const)
	)

const folder = (project: Project, path: string) => joinPath(project.root, "migrations/Shop", path)

const readSnapshotString = (filePath: string) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const bytes = yield* fs.readFile(filePath)
		const decoded = decodeSnapshotText(bytes)
		return Result.isSuccess(decoded)
			? decoded.success
			: assert.fail(`unreadable snapshot ${filePath}: ${decoded.failure.detail}`)
	})

/** A second module can stand alone, extend Shop directly, or reach Shop through another layer. */
export const composed = (pinned: boolean, shape: "separate" | "direct" | "transitive") =>
	inScratch((project) =>
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const shop = folder(project, "1_init/snapshot.json.gz")
			if (pinned) {
				yield* migrateNew(project, engine("generate"), "init", declaredOf([]), [])
			} else {
				yield* fs.makeDirectory(folder(project, ""), { recursive: true })
			}
			const before = pinned ? yield* fs.readFile(shop) : new Uint8Array()
			const base = shape === "transitive" ? "Middle" : "Shop"
			const top =
				shape === "separate" ? 'g.schema("Top", [], [])' : `g.layer("Top", [${base}], [], [])`
			yield* fs.writeFileString(
				joinPath(project.root, "top.schema.ts"),
				`import * as g from "@bjornpagen/grizzle/schema"
import { Shop } from "./app.schema.ts"
${shape === "transitive" ? 'export const Middle = g.layer("Middle", [Shop], [], [])' : ""}
export const Top = ${top}
`
			)
			const next: Project = {
				...project,
				inputs: { kind: "modules", modules: ["app.schema.ts", "top.schema.ts"] }
			}
			const draft = migrateNew(next, engine("generate"), "compose", declaredOf([]), [])
			const absorbed = pinned && shape !== "separate"
			const result = yield* Effect.result(draft)
			assert.equal(result._tag, absorbed ? "Failure" : "Success", "only a pin prevents composition")
			if (result._tag === "Failure") {
				const { reason } = result.failure
				assert.equal(reason._tag, "Diverged", "a committed root cannot become another root's base")
				if (reason._tag === "Diverged") {
					assert.equal(reason.at, "migrations/Shop", "name the independent history")
				}
			}
			const published = yield* fs.exists(
				joinPath(project.root, "migrations/Top/1_compose/snapshot.json.gz")
			)
			assert.equal(published, !absorbed, "only a valid composition drafts a new history")
			if (pinned) {
				const after = yield* fs.readFile(shop)
				assert.deepEqual(after, before, "the first snapshot remains byte for byte")
			}
		})
	)

/**
 * A first draft writes migrations/Shop/1_init/ with the engine's files and snapshot together; a second draft of the
 * same schema writes nothing and leaves the first folder byte for byte; a refused authorization entry prints at the
 * argument that wrote it, and nothing is written; a draft beside a committed folder of a non-canonical name or of an
 * ordinal another folder holds is refused (GZ0923), naming it.
 */
export const drafted = (d: Draft, c: Case<Draft>) =>
	inScratch((project) =>
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			c.note(d)
			if (d === "a drop naming nothing") {
				const { reason } = yield* Effect.flip(
					migrateNew(project, engine("generate"), "init", declaredOf(["--drop", "Nope"]), [])
				)
				assert.equal(reason._tag, "Refused", "the refusal is the author's")
				if (reason._tag === "Refused") {
					const [line] = reason.diagnostics
					assert.equal(
						Str.startsWith("grizzle --drop Nope GZ0198 ")(line),
						true,
						`at the argument: ${line}`
					)
				}
				const written = yield* fs.exists(joinPath(project.root, "migrations"))
				assert.equal(written, false, "and nothing is written")
				return
			}
			yield* migrateNew(project, engine("generate"), "init", declaredOf([]), [])
			const sql = yield* fs.readFileString(folder(project, "1_init/1.sql"))
			assert.equal(sql, "CREATE SCHEMA Shop;\n", "the folder holds the engine's file")
			const snapshotBytes = yield* fs.readFile(folder(project, "1_init/snapshot.json.gz"))
			const snapshot = yield* readSnapshotString(folder(project, "1_init/snapshot.json.gz"))
			if (d === "a restamp without SQL" || d === "a gap" || d === "a misplaced snapshot") {
				const on: Project = { ...project, planAdvice: "on" }
				yield* migrateNew(on, engine("generate"), "enable", declaredOf([]), [])
				const files = yield* fs.readDirectory(folder(project, "2_enable"))
				assert.deepEqual(files, ["snapshot.json.gz"], "a folder with no SQL is still committed")
				yield* migrateNew(project, engine("generate"), "restore", declaredOf([]), [])
				const latest = folder(project, "3_restore/snapshot.json.gz")
				const restored = yield* fs.exists(latest)
				assert.equal(restored, true, "restoring the initial mode follows the second folder")
				const original = yield* readSnapshotString(folder(project, "1_init/snapshot.json.gz"))
				assert.equal(original, snapshot, "the first snapshot remains unchanged")
				if (d === "a restamp without SQL") {
					const previous = yield* readSnapshotString(folder(project, "2_enable/snapshot.json.gz"))
					const current = yield* readSnapshotString(latest)
					const described = yield* installationsOf(project)
					const installations = yield* installedOf(project, described)
					const line = requestLine({ kind: "generate", installations })
					assert.ok(
						Str.includes(
							`"history":{"kind":"following","previous":${previous},"snapshot":${current}}`
						)(line),
						"the engine receives exactly the last two folders, even when neither wrote SQL"
					)
					yield* migrateNew(project, engine("generate"), "repeat", declaredOf([]), [])
					const repeated = yield* fs.exists(folder(project, "4_repeat"))
					assert.equal(repeated, false, "the last folder supplies the committed mode")
					return
				}
				if (d === "a gap") {
					yield* fs.remove(folder(project, "2_enable"), { recursive: true })
				} else {
					yield* fs.writeFile(latest, snapshotBytes)
				}
				const { reason } = yield* Effect.flip(
					migrateNew(project, engine("generate"), "again", declaredOf([]), [])
				)
				assert.equal(
					reason._tag,
					"Diverged",
					"the folder and generation must follow the preceding folder"
				)
				return
			}
			if (d === "a draft beside a misnamed folder" || d === "a draft beside a repeated ordinal") {
				const { stray, line } = strays[d]
				yield* fs.makeDirectory(folder(project, stray))
				const { reason } = yield* Effect.flip(
					migrateNew(project, engine("generate"), "again", declaredOf([]), [])
				)
				assert.deepEqual(
					diagnosticOf(reason),
					{ lines: [line], status: 1 },
					"the stray folder is refused, by name"
				)
				return
			}
			if (d === "a draft with nothing changed") {
				yield* migrateNew(project, engine("generate"), "again", declaredOf([]), [])
				const entries = yield* fs.readDirectory(joinPath(project.root, "migrations/Shop"))
				assert.equal(entries.length, 1, "no second folder or loose snapshot")
				assert.equal(Arr.contains(entries, "1_init"), true, "the first folder")
				const kept = yield* fs.readFileString(folder(project, "1_init/1.sql"))
				assert.equal(kept, sql, "the first folder byte for byte")
			}
		})
	)

/** A bad snapshot in an otherwise valid engine reply must not enter the committed history. */
export const refusedDraft = (mode: string) =>
	inScratch((project) =>
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const result = yield* Effect.result(
				migrateNew(project, engine(mode), "init", declaredOf([]), [])
			)
			const written = yield* fs.exists(joinPath(project.root, "migrations"))
			assert.equal(written, false, "nothing was published")
			if (result._tag === "Success") {
				return assert.fail("a misplaced snapshot passed")
			}
			assert.equal(
				result.failure.reason._tag,
				"EngineFault",
				"the engine answered a misplaced snapshot"
			)
		})
	)

/** What a plan is asked about. */
export type Planned =
	| "a first generation"
	| "a generation beside the committed one"
	| "a declared retirement"
	| "a refused plan"
	| "a stray step root"

export const plans: Gen<Planned> = (s) =>
	s.draw(
		element([
			"a first generation",
			"a generation beside the committed one",
			"a declared retirement",
			"a refused plan",
			"a stray step root"
		] as const)
	)

/**
 * A plan prints each installation's verdict and writes nothing: a first generation and one beside the committed
 * generation pass; a declared retirement is Breaking, naming the installation after its verdict's line; what the engine
 * refuses is refused as a draft's refusal is, at the same argument; a stray `--step` root is refused malformed.
 */
export const planned = (p: Planned, c: Case<Planned>) =>
	inScratch((project) =>
		Effect.gen(function* () {
			c.note(p)
			const fs = yield* FileSystem.FileSystem
			const cap = captureConsole()
			const asked = (
				of: Project,
				args: ReadonlyArray<string>,
				steps: ReadonlyArray<{ readonly root: string; readonly module: string }>
			) =>
				plan(of, engine("generate"), declaredOf(args), steps).pipe(
					Effect.provideService(Console.Console, cap.service)
				)
			if (p === "a first generation") {
				yield* asked(project, [], [])
				assert.deepEqual(cap.logs, ["Shop first generation"])
				assert.equal(
					yield* fs.exists(joinPath(project.root, "migrations")),
					false,
					"a plan writes nothing"
				)
				return
			}
			if (p === "a refused plan") {
				const drop = ["--drop=Nope"]
				const planRefused = yield* Effect.flip(asked(project, drop, []))
				const draftRefused = yield* Effect.flip(
					migrateNew(project, engine("generate"), "init", declaredOf(drop), [])
				)
				assert.equal(planRefused.reason._tag, "Refused", "the engine's refusal refuses the plan")
				assert.deepEqual(
					diagnosticOf(planRefused.reason),
					diagnosticOf(draftRefused.reason),
					"a plan's refusal is the draft's"
				)
				assert.deepEqual(cap.logs, [], "a refused plan prints no verdict")
				return
			}
			if (p === "a stray step root") {
				const { reason } = yield* Effect.flip(
					asked(project, [], [{ root: "Missing", module: "step.ts" }])
				)
				assert.equal(
					reason._tag,
					"ArgumentsMalformed",
					"a plan with a stray --step root is refused malformed"
				)
				return
			}
			yield* migrateNew(project, engine("generate"), "init", declaredOf([]), [])
			const committed = yield* fs.readDirectory(joinPath(project.root, "migrations/Shop"))
			if (p === "a generation beside the committed one") {
				yield* asked(project, [], [])
				assert.deepEqual(cap.logs, ["Shop serves beside generation 0"])
			} else {
				const { reason } = yield* Effect.flip(
					asked({ ...project, retirements: [{ root: "Shop", ordinal: 0 }] }, [], [])
				)
				assert.deepEqual(cap.logs, ["Shop retires generation 0: a stand-in conflict on Shop.Tag"])
				assert.equal(reason._tag, "Breaking", "a plan that retires a generation refuses")
				if (reason._tag === "Breaking") {
					assert.deepEqual(reason.roots, ["Shop"], "naming the installation")
				}
			}
			assert.deepEqual(
				yield* fs.readDirectory(joinPath(project.root, "migrations/Shop")),
				committed,
				"a plan drafts no folder"
			)
		})
	)

const noop = (): void => undefined

const captureConsole = (): {
	readonly service: Console.Console
	readonly logs: Array<string>
	readonly errors: Array<string>
} => {
	const logs: Array<string> = []
	const errors: Array<string> = []
	const format = (args: ReadonlyArray<unknown>): string => Arr.join(Arr.map(args, String), " ")
	const service: Console.Console = {
		assert: noop,
		clear: noop,
		count: noop,
		countReset: noop,
		debug: noop,
		dir: noop,
		dirxml: noop,
		error: (...args: ReadonlyArray<unknown>) => {
			errors.push(format(args))
		},
		group: noop,
		groupCollapsed: noop,
		groupEnd: noop,
		info: noop,
		log: (...args: ReadonlyArray<unknown>) => {
			logs.push(format(args))
		},
		table: noop,
		time: noop,
		timeEnd: noop,
		timeLog: noop,
		trace: noop,
		warn: noop
	}
	return { service, logs, errors }
}

/** Input case for open-window diagnostic checks across `migrateNew` and `plan`. */
interface WindowAdvisoryCase {
	readonly acceptedCount: number
	readonly command: "migrateNew" | "plan"
}

export type WindowAdvisorySituation =
	| "migrateNew below threshold"
	| "migrateNew at or above threshold"
	| "plan below threshold"
	| "plan at or above threshold"

/**
 * Checks that `openWindowAdvisory`, `acceptedContractCount`, `migrateNew`, and `plan` emit a stderr advisory
 * line naming `--contract` if and only if the drafted (or committed head) snapshot holds at least
 * `openWindowAdvisoryThreshold` accepted contracts, keeping stdout unchanged.
 */
export const windowAdvised = (input: WindowAdvisoryCase, c: Case<WindowAdvisorySituation>) =>
	inScratch((project) =>
		Effect.gen(function* () {
			const shouldWarn = input.acceptedCount >= openWindowAdvisoryThreshold
			c.note(
				input.command === "migrateNew"
					? shouldWarn
						? "migrateNew at or above threshold"
						: "migrateNew below threshold"
					: shouldWarn
						? "plan at or above threshold"
						: "plan below threshold"
			)
			const syntheticSnap = {
				accepted: Array.from({ length: input.acceptedCount }, (_, k) => ({ id: String(k) }))
			}
			assert.equal(acceptedContractCount(syntheticSnap), input.acceptedCount)
			assert.equal(acceptedContractCount({}), 0)
			const direct = openWindowAdvisory(
				"Shop",
				project.configFile,
				input.acceptedCount,
				openWindowAdvisoryThreshold
			)
			if (shouldWarn) {
				assert.equal(direct.kind, "advisory")
				if (direct.kind === "advisory") {
					assert.equal(direct.accepted, input.acceptedCount)
					assert.ok(Str.includes("Shop")(direct.message))
					assert.ok(
						Str.includes(`grizzle migrate new ${project.configFile} <name> --contract`)(
							direct.message
						)
					)
				}
			} else {
				assert.deepEqual(direct, { kind: "withinLimit" })
			}
			const capDraft = captureConsole()
			yield* migrateNew(
				project,
				engine(`accepted:${String(input.acceptedCount)}`),
				"init",
				declaredOf([]),
				[]
			).pipe(Effect.provideService(Console.Console, capDraft.service))
			if (input.command === "migrateNew") {
				assert.deepEqual(capDraft.logs, ["migrations/Shop/1_init"])
				if (shouldWarn) {
					assert.equal(capDraft.errors.length, 1, "migrateNew emits one stderr advisory line")
					assert.ok(
						Str.includes(`grizzle migrate new ${project.configFile} <name> --contract`)(
							capDraft.errors[0] ?? ""
						)
					)
					assert.ok(
						Str.includes(`${String(input.acceptedCount)} accepted contracts`)(
							capDraft.errors[0] ?? ""
						)
					)
				} else {
					assert.deepEqual(capDraft.errors, [], "migrateNew emits no advisory below threshold")
				}
				return
			}
			const capPlan = captureConsole()
			yield* plan(project, engine("generate"), declaredOf([]), []).pipe(
				Effect.provideService(Console.Console, capPlan.service)
			)
			assert.deepEqual(capPlan.logs, ["Shop serves beside generation 0"])
			if (shouldWarn) {
				assert.equal(capPlan.errors.length, 1, "plan emits one stderr advisory line")
				assert.ok(
					Str.includes(`grizzle migrate new ${project.configFile} <name> --contract`)(
						capPlan.errors[0] ?? ""
					)
				)
				assert.ok(
					Str.includes(`${String(input.acceptedCount)} accepted contracts`)(capPlan.errors[0] ?? "")
				)
			} else {
				assert.deepEqual(capPlan.errors, [], "plan emits no advisory below threshold")
			}
		})
	)
