/**
 * What the properties of migrate.test.ts read: `grizzle migrate new` and `grizzle plan` over a scratch copy of the fixture
 * project, against the stand-in engine, through the command line's own argument reading.
 */

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import { requestLine } from "@bjornpagen/grizzle-engine/protocol"
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import { requestLine } from "@bjornpagen/grizzle-engine/protocol"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import { requestLine } from "@bjornpagen/grizzle-engine/protocol"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import { requestLine } from "@bjornpagen/grizzle-engine/protocol"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import { assert } from "@bjornpagen/testing/assert"
import type { Gen } from "@bjornpagen/testing/gen"
import { element } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, FileSystem, String as Str } from "effect"
import { parseCommand } from "#cli/command.ts"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import { diagnosticOf } from "#cli/errors.ts"
import { installationsOf, installedOf } from "#cli/installations.ts"
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import { diagnosticOf } from "#cli/errors.ts"
import { installationsOf, installedOf } from "#cli/installations.ts"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import { diagnosticOf } from "#cli/errors.ts"
import { installationsOf, installedOf } from "#cli/installations.ts"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import { diagnosticOf } from "#cli/errors.ts"
import { installationsOf, installedOf } from "#cli/installations.ts"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import { migrateNew, plan } from "#cli/migrate.ts"
import type { Project } from "#cli/project.ts"
import { joinPath } from "#test/support/files.ts"
import { engine, inScratch } from "#test/unit/cli/generate.fixtures.ts"

/** The declared authorization of `args`, read as `grizzle migrate new grizzle.config.ts init <args>` reads it. */
const declaredOf = (args: ReadonlyArray<string>) => {
	const parsed = parseCommand(["migrate", "new", "grizzle.config.ts", "init", ...args])
	return parsed.kind === "command" && parsed.command.kind === "migrateNew"
		? parsed.command.declared
		: assert.fail(`the arguments do not read: ${Arr.join(args, " ")}`)
}

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
/** What a migrate new is asked to do. */
type Draft = "a first draft" | "a draft with nothing changed" | "a drop naming nothing"

export const drafts: Gen<Draft> = (s) =>
	s.draw(
		element(["a first draft", "a draft with nothing changed", "a drop naming nothing"] as const)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	)

const folder = (project: Project, path: string) => joinPath(project.root, "migrations/Shop", path)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
/**
 * A first draft writes migrations/Shop/1_init/ with the engine's files and the snapshot after it; a second draft of the
 * same schema writes nothing and leaves the first folder byte for byte; a refused authorization entry prints at the
 * argument that wrote it, and nothing is written.
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** A second module can stand alone, extend Shop directly, or reach Shop through another layer. */
export const composed = (pinned: boolean, shape: "separate" | "direct" | "transitive") =>
	inScratch((project) =>
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const shop = folder(project, "1_init/snapshot.json")
			if (pinned) {
				yield* migrateNew(project, engine("generate"), "init", declaredOf([]), [])
			} else {
				yield* fs.makeDirectory(folder(project, ""), { recursive: true })
			}
			const before = pinned ? yield* fs.readFileString(shop) : ""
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
				joinPath(project.root, "migrations/Top/1_compose/snapshot.json")
			)
			assert.equal(published, !absorbed, "only a valid composition drafts a new history")
			if (pinned) {
				const after = yield* fs.readFileString(shop)
				assert.equal(after, before, "the first snapshot remains byte for byte")
			}
		})
	)

/**
 * A first draft writes migrations/Shop/1_init/ with the engine's files and snapshot together; a second draft of the
 * same schema writes nothing and leaves the first folder byte for byte; a refused authorization entry prints at the
 * argument that wrote it, and nothing is written; a draft beside a committed folder of a non-canonical name or of an
 * ordinal another folder holds is refused (GZ0923), naming it.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 */
export const drafted = (d: Draft, c: Case<Draft>) =>
	inScratch((project) =>
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			c.note(d)
			if (d === "a drop naming nothing") {
				const { reason } = yield* Effect.flip(
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
					migrateNew(project, engine("generate"), "init", declaredOf(["--drop", "Nope"]))
=======
					migrateNew(project, engine("generate"), "init", declaredOf(["--drop", "Nope"]), [])
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
					migrateNew(project, engine("generate"), "init", declaredOf(["--drop", "Nope"]), [])
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
					migrateNew(project, engine("generate"), "init", declaredOf(["--drop", "Nope"]), [])
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
					migrateNew(project, engine("generate"), "init", declaredOf(["--drop", "Nope"]), [])
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
			yield* migrateNew(project, engine("generate"), "init", declaredOf([]))
			const sql = yield* fs.readFileString(folder(project, "1_init/1.sql"))
			assert.equal(sql, "CREATE SCHEMA Shop;\n", "the folder holds the engine's file")
			const snapshot = yield* fs.exists(folder(project, "snapshot.json"))
			assert.equal(snapshot, true, "and the snapshot after it")
			if (d === "a draft with nothing changed") {
				yield* migrateNew(project, engine("generate"), "again", declaredOf([]))
				const entries = yield* fs.readDirectory(joinPath(project.root, "migrations/Shop"))
				assert.equal(entries.length, 2, "no second folder")
				assert.equal(
					Arr.contains(entries, "1_init") && Arr.contains(entries, "snapshot.json"),
					true,
					"the first folder and the snapshot"
				)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			yield* migrateNew(project, engine("generate"), "init", declaredOf([]), [])
			const sql = yield* fs.readFileString(folder(project, "1_init/1.sql"))
			assert.equal(sql, "CREATE SCHEMA Shop;\n", "the folder holds the engine's file")
			const snapshot = yield* fs.readFileString(folder(project, "1_init/snapshot.json"))
			if (d === "a restamp without SQL" || d === "a gap" || d === "a misplaced snapshot") {
				const on: Project = { ...project, planAdvice: "on" }
				yield* migrateNew(on, engine("generate"), "enable", declaredOf([]), [])
				const files = yield* fs.readDirectory(folder(project, "2_enable"))
				assert.deepEqual(files, ["snapshot.json"], "a folder with no SQL is still committed")
				yield* migrateNew(project, engine("generate"), "restore", declaredOf([]), [])
				const latest = folder(project, "3_restore/snapshot.json")
				const restored = yield* fs.exists(latest)
				assert.equal(restored, true, "restoring the initial mode follows the second folder")
				const original = yield* fs.readFileString(folder(project, "1_init/snapshot.json"))
				assert.equal(original, snapshot, "the first snapshot remains unchanged")
				if (d === "a restamp without SQL") {
					const previous = yield* fs.readFileString(folder(project, "2_enable/snapshot.json"))
					const current = yield* fs.readFileString(latest)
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
					yield* fs.writeFileString(latest, snapshot)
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				const kept = yield* fs.readFileString(folder(project, "1_init/1.sql"))
				assert.equal(kept, sql, "the first folder byte for byte")
			}
		})
	)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** What a plan is asked about. */
type Planned = "nothing dropped" | "a drop"

export const plans: Gen<Planned> = (s) => s.draw(element(["nothing dropped", "a drop"] as const))

/** A plan with nothing dropped is compatible; one that drops is Breaking, naming the installation. */
export const planned = (p: Planned, c: Case<Planned>) =>
	inScratch((project) =>
		Effect.gen(function* () {
			c.note(p)
			if (p === "nothing dropped") {
				yield* plan(project, engine("generate"), declaredOf([]))
				return
			}
			const { reason } = yield* Effect.flip(
				plan(project, engine("generate"), declaredOf(["--drop=Shop.Tag"]))
			)
			assert.equal(reason._tag, "Breaking", "a breaking plan refuses")
			if (reason._tag === "Breaking") {
				assert.deepEqual(reason.roots, ["Shop"], "naming the installation")
			}
		})
	)
