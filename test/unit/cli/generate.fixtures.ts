/**
 * What the properties of generate.test.ts read: a scratch copy of the fixture project (test/unit/cli/fixtures/project)
 * under the checkout's cache, so its schema module resolves the TypeScript API from the workspace; the
 * stand-in engine run by Node; the committed folders a check passes over; and the answer lines the protocol reader is
 * held to.
 */

import { readAnswer } from "@bjornpagen/grizzle-engine/protocol"
import { assert } from "@bjornpagen/testing/assert"
import type { Gen } from "@bjornpagen/testing/gen"
import { element } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import * as NodeServices from "@effect/platform-node/NodeServices"
import {
	Array as Arr,
	Console,
	Effect,
	FileSystem,
	Option,
	Path,
	PlatformError,
	pipe,
	type Scope,
	String as Str
} from "effect"
import {
	newTransactionHeader,
	noTransactionHeader,
	verifyOnlineFolderResumable
} from "#cli/apply.ts"
import { type Declared, parseCommand } from "#cli/command.ts"
import { type Engine, engineInSource, type ExpectedEngineIdentity } from "#cli/engine.ts"
import {
	type CliError,
	type CliReason,
	cliError,
	diagnosticOf,
	EngineFault,
	type Staleness
} from "#cli/errors.ts"
import { check, generate } from "#cli/generate.ts"
import { runCliWith } from "#cli/main.ts"
import { migrateNew } from "#cli/migrate.ts"
import { loadProject, type Project } from "#cli/project.ts"
import { copyFile, copyTree, fileText, joinPath, repoRoot } from "#test/support/files.ts"
import { answerTo } from "#test/unit/cli/stand-in-engine.ts"

const absentEngine: ExpectedEngineIdentity = { kind: "absent" }

const here = import.meta.dirname

/**
 * Where a case's scratch copy lives: under the repository's ignored task cache, so Node strips its
 * TypeScript outside node_modules while its modules resolve the workspace packages.
 */
const scratch = joinPath(repoRoot, ".turbo/grizzle-cli-tests")
const fixture = joinPath(here, "fixtures/project")
const standIn = joinPath(here, "stand-in-engine.ts")

/** In-process `Engine` capability backed by the stand-in's pure `answerTo`, avoiding Node subprocess spawns. */
export const engine = (mode: string): Engine => ({
	executable: process.execPath,
	args: [standIn, mode],
	exchange: (request) =>
		Effect.suspend(() => {
			const raw = Str.trimEnd(answerTo(request, mode))
			const answer = readAnswer(raw)
			return answer.kind === "malformed"
				? new EngineFault({
						detail: `${process.execPath} answered no grizzle.engine.answer: ${answer.detail}`
					}).pipe(cliError, Effect.fail)
				: Effect.succeed(answer.value)
		})
})

/** Runs `f` on a fresh copy of the fixture project, removed when the case ends. */
export const inScratch = <A, E>(
	f: (project: Project) => Effect.Effect<A, E, NodeServices.NodeServices>
): Effect.Effect<
	A,
	E | CliError | PlatformError.PlatformError,
	NodeServices.NodeServices | Scope.Scope
> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		yield* fs.makeDirectory(scratch, { recursive: true })
		const dir = yield* fs.makeTempDirectoryScoped({ directory: scratch, prefix: "cli-" })
		for (const file of ["grizzle.config.ts", "app.schema.ts"]) {
			yield* copyFile(fs, joinPath(fixture, file), joinPath(dir, file))
		}
		const project = yield* loadProject(joinPath(dir, "grizzle.config.ts"))
		return yield* f(project)
	}).pipe(Effect.orDie)

/** What is done to the generated files between a generate and a check. */
type Tamper = "none" | "missing" | "differs" | "extra" | "gone" | "vendored" | "unowned" | "linked"

export const tampers: Gen<Tamper> = (s) =>
	s.draw(
		element([
			"none",
			"missing",
			"differs",
			"extra",
			"gone",
			"vendored",
			"unowned",
			"linked"
		] as const)
	)

export type TamperSituation =
	| "a deleted output"
	| "an edited output"
	| "a recorded file no longer answered"
	| "a vendored copy generate never wrote"
	| "a recorded file already gone"
	| "an answered file generate does not own"
	| "an answered file behind a symbolic link"

const situationOf: Readonly<Record<Exclude<Tamper, "none">, TamperSituation>> = {
	missing: "a deleted output",
	differs: "an edited output",
	extra: "a recorded file no longer answered",
	gone: "a recorded file already gone",
	vendored: "a vendored copy generate never wrote",
	unowned: "an answered file generate does not own",
	linked: "an answered file behind a symbolic link"
}

const vendored = "vendor/qti/qti.schema.g.js"

const tamperWith = (
	project: Project,
	t: Tamper
): Effect.Effect<void, never, FileSystem.FileSystem> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const js = joinPath(project.root, "app.schema.g.js")
		const manifest = joinPath(project.root, "grizzle.generated.json")
		switch (t) {
			case "none":
				return
			case "missing":
				return yield* fs.remove(js)
			case "differs":
				return yield* fs.writeFileString(js, 'export const roots = "edited"\n')
			case "extra": {
				const text = yield* fs.readFileString(manifest)
				yield* fs.writeFileString(
					manifest,
					Str.replace('"mcp/Shop/web.json"', '"gone.schema.g.js","mcp/Shop/web.json"')(text)
				)
				return yield* fs.writeFileString(joinPath(project.root, "gone.schema.g.js"), "export {}\n")
			}
			case "gone": {
				const text = yield* fs.readFileString(manifest)
				return yield* fs.writeFileString(
					manifest,
					Str.replace('"mcp/Shop/web.json"', '"gone.schema.g.js","mcp/Shop/web.json"')(text)
				)
			}
			case "vendored":
				yield* fs.makeDirectory(joinPath(project.root, "vendor/qti"), { recursive: true })
				return yield* fs.writeFileString(joinPath(project.root, vendored), "export {}\n")
			case "unowned": {
				const text = yield* fs.readFileString(manifest)
				return yield* fs.writeFileString(manifest, Str.replace('"app.schema.g.js",', "")(text))
			}
			case "linked":
				yield* fs.rename(joinPath(project.root, "mcp"), joinPath(project.root, "elsewhere"))
				return yield* fs.symlink("elsewhere", joinPath(project.root, "mcp"))
		}
	}).pipe(Effect.orDie)

/** Puts back what a refused tampering did, so the next generate can run. */
const untamper = (project: Project, t: "unowned" | "linked") =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		switch (t) {
			case "unowned":
				return yield* fs.remove(joinPath(project.root, "app.schema.g.js"))
			case "linked":
				yield* fs.remove(joinPath(project.root, "mcp"))
				return yield* fs.rename(joinPath(project.root, "elsewhere"), joinPath(project.root, "mcp"))
		}
	}).pipe(Effect.orDie)

/** The refusal check and generate both fail with on a tampering, before touching any file, and the line it prints. */
const refusedWith: Readonly<
	Record<"unowned" | "linked", { readonly tag: CliReason["_tag"]; readonly line: string }>
> = {
	unowned: {
		tag: "NotOwned",
		line: "app.schema.g.js GZ0909 generate answers a file it does not own; move or delete the file on disk"
	},
	linked: {
		tag: "Symlinked",
		line: "mcp/Shop/web.json GZ0914 a generated file's path passes through a symbolic link; replace the link with a directory"
	}
}

/** What check reports for each tampering: none for a file generate never wrote. */
const expected: Readonly<
	Record<
		Exclude<Tamper, "none" | "unowned" | "linked">,
		ReadonlyArray<{ readonly path: string; readonly staleness: Staleness }>
	>
> = {
	missing: [{ path: "app.schema.g.js", staleness: "missing" }],
	differs: [{ path: "app.schema.g.js", staleness: "differs" }],
	extra: [
		{ path: "gone.schema.g.js", staleness: "extra" },
		{ path: "grizzle.generated.json", staleness: "differs" }
	],
	gone: [{ path: "grizzle.generated.json", staleness: "differs" }],
	vendored: []
}

/**
 * generate writes the answer and check then reports nothing; a tampered file is refused by check, naming the file and how
 * it is stale; a second generate puts the files back, and check reports nothing again.
 */
export const generateThenCheck = (t: Tamper, c: Case<TamperSituation>) =>
	inScratch((project) =>
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const stray = yield* Effect.flip(generate(project, engine("publish-unknown"), absentEngine))
			assert.equal(
				stray.reason._tag,
				"EngineFault",
				"publications naming no installation are the engine's fault"
			)
			const strayClient = yield* Effect.flip(
				generate(project, engine("client-unknown"), absentEngine)
			)
			assert.equal(
				strayClient.reason._tag,
				"EngineFault",
				"clients naming no installation are the engine's fault"
			)
			yield* migrateNew(project, engine("generate"), "init", emptyDeclared(), [])
			yield* generate(project, engine("generate"), absentEngine)
			const js = yield* fs.readFileString(joinPath(project.root, "app.schema.g.js"))
			assert.equal(js, 'export const roots = "Shop"\n', "the module's pair is the engine's answer")
			const clientFile = yield* fs.readFileString(
				joinPath(project.root, "clients/Shop/web.client.g.ts")
			)
			assert.equal(
				clientFile,
				"export const routes = [] as const\n",
				"the login's browser-safe client is written under its root"
			)
			const mcp = yield* fs.exists(joinPath(project.root, "mcp/Shop/web.json"))
			assert.equal(mcp, true, "the installation's document is written under its root")
			const publications = yield* fs.readFileString(
				joinPath(project.root, "publications/Shop.json")
			)
			assert.equal(
				publications,
				'{"format":"grizzle.publications","publications":[],"root":"Shop","version":1}\n',
				"the installation's publications are written by its root"
			)
			yield* check(project, engine("generate"), absentEngine)
			yield* tamperWith(project, t)
			if (t === "none") {
				yield* check(project, engine("generate"), absentEngine)
			} else if (t === "unowned" || t === "linked") {
				c.note(situationOf[t])
				for (const run of [check, generate]) {
					const { reason } = yield* Effect.flip(run(project, engine("generate"), absentEngine))
					const want = refusedWith[t]
					assert.equal(reason._tag, want.tag, "the refusal names why")
					assert.deepEqual(
						diagnosticOf(reason),
						{ lines: [want.line], status: 1 },
						"naming the file and why, as the author's mistake"
					)
				}
				yield* untamper(project, t)
			} else {
				c.note(situationOf[t])
				const [first, ...rest] = expected[t]
				if (first === undefined) {
					yield* check(project, engine("generate"), absentEngine)
				} else {
					const { reason } = yield* Effect.flip(check(project, engine("generate"), absentEngine))
					assert.equal(reason._tag, "Stale", "the refusal is Stale")
					if (reason._tag === "Stale") {
						assert.deepEqual(reason.files, [first, ...rest], "naming each file and how it is stale")
					}
				}
			}
			yield* generate(project, engine("generate"), absentEngine)
			yield* check(project, engine("generate"), absentEngine)
			if (t === "vendored") {
				const kept = yield* fs.exists(joinPath(project.root, vendored))
				assert.equal(kept, true, "generate never deletes a file it never wrote")
			}
		})
	)

/** The declared authorization of `args`, read as `grizzle migrate new grizzle.config.ts init <args>` reads it. */
export const declaredOf = (args: ReadonlyArray<string>) => {
	const parsed = parseCommand(["migrate", "new", "grizzle.config.ts", "init", ...args])
	return parsed.kind === "command" && parsed.command.kind === "migrateNew"
		? parsed.command.declared
		: assert.fail(`the arguments do not read: ${Arr.join(args, " ")}`)
}

/** What the committed folder a check passes over holds: SQL a draft and an apply take, or one way they refuse it. */
export type Committed =
	| "an atomic folder"
	| "a guard after a pre-final commit"
	| "an uncleared guard in the final transaction"
	| "a clear after a pre-final commit"
	| "a pre-final statement outside the resumable set"
	| "a no-transaction file that builds no index"

export const committeds: Gen<Committed> = (s) =>
	s.draw(
		element([
			"an atomic folder",
			"a guard after a pre-final commit",
			"an uncleared guard in the final transaction",
			"a clear after a pre-final commit",
			"a pre-final statement outside the resumable set",
			"a no-transaction file that builds no index"
		] as const)
	)

/** The folder the fixture project's first draft commits. */
const committed = "migrations/Shop/1_init"

/** An index built outside a transaction: once it is built, the folder's earlier files have committed. */
const builtIndex = `${noTransactionHeader}CREATE INDEX CONCURRENTLY "Item_title" ON "Shop"."Item" USING btree ("title");\n`

/** A reshape behind the engine's empty-table guard: it raises GZ010 on a table that holds a row. */
const guardedReshape =
	'DO LANGUAGE plpgsql E\'BEGIN LOCK TABLE "Shop"."Item" IN ACCESS EXCLUSIVE MODE; IF EXISTS (SELECT 1 FROM "Shop"."Item" LIMIT 1) THEN RAISE EXCEPTION USING ERRCODE = \'\'GZ010\'\', MESSAGE = E\'\'table "Shop"."Item" is not empty: empty-table reshape refused\'\'; END IF;  END;\';\nALTER TABLE "Shop"."Item" DROP CONSTRAINT "TitleLength";\n'

/** The folder's last transaction, which commits with the history. */
const lastTransaction = `${newTransactionHeader}ALTER TABLE "Shop"."Item" VALIDATE CONSTRAINT "TitleLength";\n`

/**
 * Each committed folder's SQL files in their order, and the lines a draft and an apply print for them
 * (packages/cli/src/apply.ts verifyOnlineFolderResumable): none for a folder they take, else its refusal GZ0934 at the
 * file that cannot resume.
 */
const committedAs: Readonly<
	Record<
		Committed,
		{
			readonly files: ReadonlyArray<{ readonly file: string; readonly text: string }>
			readonly lines: ReadonlyArray<string>
		}
	>
> = {
	"an atomic folder": {
		files: [{ file: "1.sql", text: "CREATE SCHEMA Shop;\n" }],
		lines: []
	},
	"a guard after a pre-final commit": {
		files: [
			{ file: "1.sql", text: builtIndex },
			{ file: "2.sql", text: guardedReshape },
			{ file: "3.sql", text: lastTransaction }
		],
		lines: [
			`${committed}/2.sql GZ0934 a live-data empty-table guard (GZ010) cannot be scheduled after a prior pre-final commit`
		]
	},
	"an uncleared guard in the final transaction": {
		files: [
			{ file: "1.sql", text: builtIndex },
			{ file: "2.sql", text: guardedReshape }
		],
		lines: [
			`${committed}/2.sql GZ0934 live-data empty-table guard (GZ010) on uncleared table "Shop"."Item" is scheduled after a pre-final commit`
		]
	},
	"a clear after a pre-final commit": {
		files: [
			{ file: "1.sql", text: builtIndex },
			{ file: "2.sql", text: 'DELETE FROM "Shop"."Item";\n' },
			{ file: "3.sql", text: lastTransaction }
		],
		lines: [
			`${committed}/2.sql GZ0934 a stored-table clear (DELETE FROM) cannot be scheduled after a prior pre-final commit`
		]
	},
	"a pre-final statement outside the resumable set": {
		files: [
			{ file: "1.sql", text: 'SELECT 1 FROM "Shop"."Item";\n' },
			{ file: "2.sql", text: builtIndex }
		],
		lines: [
			`${committed}/1.sql GZ0934 pre-final online migration statement is not in the proven-resumable DDL set; retrying after a failure could leave the folder half-applied`
		]
	},
	"a no-transaction file that builds no index": {
		files: [{ file: "1.sql", text: `${noTransactionHeader}VACUUM "Shop"."Item";\n` }],
		lines: [
			`${committed}/1.sql GZ0934 a -- grizzle: no-transaction file must be a single CREATE/DROP INDEX CONCURRENTLY statement`
		]
	}
}

/**
 * A first draft commits the fixture project's folder, whose SQL is then the case's. A draft and an apply judge that
 * SQL, taking it or refusing it GZ0934 at its file; check passes over it either way, as it does after generate with
 * no folder at all: it judges generated files alone, and no generate repairs a committed folder.
 */
export const checkedOverCommitted = (f: Committed, c: Case<Committed>) =>
	inScratch((project) =>
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			c.note(f)
			const { files, lines } = committedAs[f]
			yield* migrateNew(project, engine("generate"), "init", declaredOf([]), [])
			yield* fs.remove(joinPath(project.root, committed, "1.sql"))
			for (const { file, text } of files) {
				yield* fs.writeFileString(joinPath(project.root, committed, file), text)
			}
			const judged = yield* Effect.result(verifyOnlineFolderResumable(committed, files))
			assert.deepEqual(
				judged._tag === "Failure" ? diagnosticOf(judged.failure.reason).lines : [],
				lines,
				"a draft and an apply take the folder, or refuse it at the file that cannot resume"
			)
			yield* generate(project, engine("generate"), absentEngine)
			yield* check(project, engine("generate"), absentEngine)
		})
	)

/** Which relation of the fixture module the stand-in refuses. */
type RefusedAt = "Item" | "Tag"

export const refusedAts: Gen<RefusedAt> = (s) => s.draw(element(["Item", "Tag"] as const))

/** The 1-based line of the fixture module that declares the relation `name`. */
const declarationLine = (name: string): Effect.Effect<number> =>
	Effect.map(fileText(joinPath(fixture, "app.schema.ts")), (text) =>
		pipe(
			Str.split(text, "\n"),
			Arr.map((l, i) => ({ l, line: i + 1 })),
			Arr.filter(({ l }) => Str.includes(`relation("${name}"`)(l)),
			Arr.head,
			Option.map(({ line }) => line),
			Option.getOrElse(() => assert.fail(`the fixture declares no relation ${name}`))
		)
	)

/** An engine refusal at a relation's node is reported at the line of the TypeScript call that declared it. */
export const refusalAtItsLine = (name: RefusedAt) =>
	inScratch((project) =>
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const line = yield* declarationLine(name)
			const { reason } = yield* Effect.flip(
				generate(project, engine(`refuse:${name}`), absentEngine)
			)
			assert.equal(reason._tag, "Refused", "the refusal is the author's")
			if (reason._tag === "Refused") {
				const [first] = reason.diagnostics
				assert.equal(
					Str.startsWith(`app.schema.ts:${line}:`)(first),
					true,
					`at the declaring call's line: ${first}`
				)
				assert.equal(Str.includes(" GZ0199 ")(first), true, "with the engine's code")
			}
			const written = yield* fs.exists(joinPath(project.root, "app.schema.g.js"))
			assert.equal(written, false, "and nothing is written")
		})
	)

/** One way an answer line breaks the protocol. */
export type Malformed =
	| "whitespace"
	| "members out of order"
	| "modules out of order"
	| "an extra member"
	| "an unknown kind"
	| "another format"
	| "no refusal"
	| "a malformed code"

export const malformations: Gen<Malformed> = (s) =>
	s.draw(
		element([
			"whitespace",
			"members out of order",
			"modules out of order",
			"an extra member",
			"an unknown kind",
			"another format",
			"no refusal",
			"a malformed code"
		] as const)
	)

const wrap = (answer: string): string =>
	`{"answer":${answer},"format":"grizzle.engine.answer","version":2}`

const moduleText = (m: string): string => `{"dts":"d","js":"j","module":"${m}"}`

const lines: Readonly<Record<Malformed, string>> = {
	whitespace: wrap(
		`{"admin":[],"clients":[],"documents":[], "kind":"generated","modules":[],"publications":[],"reports":[]}`
	),
	"members out of order": wrap(
		`{"admin":[],"clients":[],"kind":"generated","documents":[],"modules":[],"publications":[],"reports":[]}`
	),
	"modules out of order": wrap(
		`{"admin":[],"clients":[],"documents":[],"kind":"generated","modules":[${moduleText("b.schema.ts")},${moduleText("a.schema.ts")}],"publications":[],"reports":[]}`
	),
	"an extra member": wrap(
		`{"admin":[],"clients":[],"documents":[],"extra":1,"kind":"generated","modules":[],"publications":[],"reports":[]}`
	),
	"an unknown kind": wrap(`{"kind":"maybe"}`),
	"another format": `{"answer":{"kind":"ice","message":"m"},"format":"grizzle.engine.answers","version":2}`,
	"no refusal": wrap(`{"kind":"refused","refusals":[]}`),
	"a malformed code": wrap(
		`{"kind":"refused","refusals":[{"at":{"kind":"node","node":0,"root":"R"},"code":"GZ12","message":"m"}]}`
	)
}

/** Empty declared authorization for unit drafts. */
const emptyDeclared = (): Declared => ({
	authorization: { contract: false, renames: [], drops: [], fills: [], reshapes: [] },
	arguments: new Map()
})

/** One undrafted state checked by `grizzle check`. */
export type UndraftedSituation =
	| "no folder yet"
	| "schema changed without draft"
	| "planAdvice changed without draft"
	| "declared retirement undrafted"
	| "multi-installation declared retirement with unrelated retirement"
	| "premature head retirement on clean bundle"
	| "multi-installation one undrafted"
	| "corrupted or missing committed snapshot"

export const undraftedCases: Gen<UndraftedSituation> = (s) =>
	s.draw(
		element([
			"no folder yet",
			"schema changed without draft",
			"planAdvice changed without draft",
			"declared retirement undrafted",
			"multi-installation declared retirement with unrelated retirement",
			"premature head retirement on clean bundle",
			"multi-installation one undrafted",
			"corrupted or missing committed snapshot"
		] as const)
	)

const multiInstallationConfig = `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["alpha.schema.ts", "beta.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
`

const rootSchemaModule = (
	root: string,
	bytes: number
): string => `import * as g from "@bjornpagen/grizzle/schema"

const Entry = g.relation("Entry", { id: g.int4, note: g.str.bytes(${String(bytes)}) }, (e) => [e.id])

export const ${root} = g.schema("${root}", [Entry], [])
`

/**
 * `grizzle check` refuses when no migration folder has been drafted yet, when the schema changed after the head
 * folder, when `planAdvice` changed after the head folder, when one installation of a bundle is undrafted, when a
 * breaking advance has a matching declared retirement, or when committed migration folders are missing or malformed;
 * once `migrate new` drafts the change, `check` passes.
 */
export const checkRefusesUndrafted = (u: UndraftedSituation, c: Case<UndraftedSituation>) =>
	inScratch((project) =>
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			c.note(u)
			if (u === "no folder yet") {
				yield* generate(project, engine("generate"), absentEngine)
				const { reason } = yield* Effect.flip(check(project, engine("generate"), absentEngine))
				assert.equal(reason._tag, "Undrafted", "fresh project with zero folders fails Undrafted")
				assert.deepEqual(
					diagnosticOf(reason),
					{
						lines: [
							"migrations/Shop GZ0937 has no drafted migration folder for the current schema: run grizzle migrate new grizzle.config.ts <name>"
						],
						status: 1
					},
					"GZ0937 names the root with no folder"
				)
				yield* migrateNew(project, engine("generate"), "init", emptyDeclared(), [])
				yield* check(project, engine("generate"), absentEngine)
				return
			}
			if (
				u === "multi-installation declared retirement with unrelated retirement" ||
				u === "premature head retirement on clean bundle" ||
				u === "multi-installation one undrafted"
			) {
				const bundleDir = joinPath(project.root, "bundle")
				yield* fs.makeDirectory(bundleDir)
				yield* fs.writeFileString(joinPath(bundleDir, "grizzle.config.ts"), multiInstallationConfig)
				yield* fs.writeFileString(
					joinPath(bundleDir, "alpha.schema.ts"),
					rootSchemaModule("Alpha", 64)
				)
				yield* fs.writeFileString(
					joinPath(bundleDir, "beta.schema.ts"),
					rootSchemaModule("Beta", 64)
				)
				const initialBundle = yield* loadProject(joinPath(bundleDir, "grizzle.config.ts"))
				const mode = u === "multi-installation one undrafted" ? "generate" : "breaking-retire"
				yield* migrateNew(initialBundle, engine(mode), "init", emptyDeclared(), [])
				yield* generate(initialBundle, engine(mode), absentEngine)
				yield* check(initialBundle, engine(mode), absentEngine)

				if (u === "premature head retirement on clean bundle") {
					const withPrematureBeta = {
						...initialBundle,
						retirements: [{ root: "Beta", ordinal: 0 }]
					}
					const { reason } = yield* Effect.flip(
						check(withPrematureBeta, engine("breaking-retire"), absentEngine)
					)
					assert.equal(
						reason._tag,
						"Refused",
						`premature head retirement on unchanged bundle must fail Refused GZ1018: ${Arr.join(diagnosticOf(reason).lines, "; ")}`
					)
					assert.ok(
						Arr.some(diagnosticOf(reason).lines, (l) => Str.includes("GZ1018")(l)),
						`premature head retirement reports GZ1018: ${Arr.join(diagnosticOf(reason).lines, "; ")}`
					)
					return
				}

				const editedDir = joinPath(project.root, "bundle-edited")
				yield* fs.makeDirectory(editedDir)
				yield* fs.writeFileString(joinPath(editedDir, "grizzle.config.ts"), multiInstallationConfig)
				if (u === "multi-installation one undrafted") {
					yield* fs.writeFileString(
						joinPath(editedDir, "alpha.schema.ts"),
						rootSchemaModule("Alpha", 64)
					)
					yield* fs.writeFileString(
						joinPath(editedDir, "beta.schema.ts"),
						rootSchemaModule("Beta", 96)
					)
					yield* copyTree(fs, joinPath(bundleDir, "migrations"), joinPath(editedDir, "migrations"))
					const edited = yield* loadProject(joinPath(editedDir, "grizzle.config.ts"))
					yield* generate(edited, engine("generate"), absentEngine)
					const { reason } = yield* Effect.flip(check(edited, engine("generate"), absentEngine))
					assert.equal(reason._tag, "Undrafted", "bundle with one undrafted root fails Undrafted")
					assert.deepEqual(
						diagnosticOf(reason),
						{
							lines: [
								"migrations/Beta/1_init GZ0937 does not match the current schema or compiled objects: run grizzle migrate new grizzle.config.ts <name>"
							],
							status: 1
						},
						"GZ0937 names only the undrafted root in the bundle"
					)
					yield* migrateNew(edited, engine("generate"), "beta_v2", emptyDeclared(), [])
					yield* generate(edited, engine("generate"), absentEngine)
					yield* check(edited, engine("generate"), absentEngine)
					return
				}

				yield* fs.writeFileString(
					joinPath(editedDir, "alpha.schema.ts"),
					rootSchemaModule("Alpha", 96)
				)
				yield* fs.writeFileString(
					joinPath(editedDir, "beta.schema.ts"),
					rootSchemaModule("Beta", 64)
				)
				yield* copyTree(fs, joinPath(bundleDir, "migrations"), joinPath(editedDir, "migrations"))
				const edited = yield* loadProject(joinPath(editedDir, "grizzle.config.ts"))
				yield* generate(edited, engine("breaking-retire"), absentEngine)
				const withUnrelatedBetaRetirement = {
					...edited,
					retirements: [
						{ root: "Alpha", ordinal: 0 },
						{ root: "Beta", ordinal: 0 }
					]
				}
				const { reason: unusedBetaReason } = yield* Effect.flip(
					check(withUnrelatedBetaRetirement, engine("breaking-retire"), absentEngine)
				)
				assert.equal(
					unusedBetaReason._tag,
					"Refused",
					`unused retirement on unchanged peer Beta must refuse GZ1018 as plan does: ${Arr.join(diagnosticOf(unusedBetaReason).lines, "; ")}`
				)
				assert.ok(
					Arr.some(diagnosticOf(unusedBetaReason).lines, Str.includes("GZ1018")),
					`GZ1018 refuses Beta's unused retirement: ${Arr.join(diagnosticOf(unusedBetaReason).lines, "; ")}`
				)
				const withAlphaOnly = { ...edited, retirements: [{ root: "Alpha", ordinal: 0 }] }
				const { reason: undraftedAlphaReason } = yield* Effect.flip(
					check(withAlphaOnly, engine("breaking-retire"), absentEngine)
				)
				assert.equal(
					undraftedAlphaReason._tag,
					"Undrafted",
					`declared retirement for Alpha before drafting refuses Undrafted: ${Arr.join(diagnosticOf(undraftedAlphaReason).lines, "; ")}`
				)
				assert.deepEqual(
					diagnosticOf(undraftedAlphaReason),
					{
						lines: [
							"migrations/Alpha/1_init GZ0937 does not match the current schema or compiled objects: run grizzle migrate new grizzle.config.ts <name>"
						],
						status: 1
					},
					"GZ0937 names undrafted Alpha when only Alpha's matching retirement is declared"
				)
				yield* migrateNew(
					withAlphaOnly,
					engine("breaking-retire"),
					"retire_alpha",
					emptyDeclared(),
					[]
				)
				yield* generate(withAlphaOnly, engine("breaking-retire"), absentEngine)
				const { reason: staleAlphaReason } = yield* Effect.flip(
					check(withAlphaOnly, engine("breaking-retire"), absentEngine)
				)
				assert.equal(
					staleAlphaReason._tag,
					"Refused",
					`stale retirement left in config after drafting must refuse GZ1017: ${Arr.join(diagnosticOf(staleAlphaReason).lines, "; ")}`
				)
				assert.ok(
					Arr.some(diagnosticOf(staleAlphaReason).lines, Str.includes("GZ1017")),
					`GZ1017 refuses stale Alpha retirement: ${Arr.join(diagnosticOf(staleAlphaReason).lines, "; ")}`
				)
				yield* check(edited, engine("breaking-retire"), absentEngine)
				return
			}
			yield* migrateNew(project, engine("generate"), "init", emptyDeclared(), [])
			yield* generate(project, engine("generate"), absentEngine)
			yield* check(project, engine("generate"), absentEngine)
			if (u === "corrupted or missing committed snapshot") {
				const snapshotPath = joinPath(project.root, "migrations/Shop/1_init/snapshot.json")
				const validSnapshot = yield* fs.readFileString(snapshotPath)
				yield* fs.remove(snapshotPath)
				const missing = yield* Effect.flip(check(project, engine("generate"), absentEngine))
				assert.equal(missing.reason._tag, "SnapshotMissing", "missing snapshot.json fails GZ0906")
				assert.equal(diagnosticOf(missing.reason).status, 1)

				yield* fs.writeFileString(snapshotPath, "{corrupt json")
				const malformed = yield* Effect.flip(check(project, engine("generate"), absentEngine))
				assert.equal(
					malformed.reason._tag,
					"SnapshotMalformed",
					"corrupt snapshot.json fails GZ0906"
				)
				assert.equal(diagnosticOf(malformed.reason).status, 1)

				yield* fs.writeFileString(snapshotPath, validSnapshot)
				const misnamedDir = joinPath(project.root, "migrations/Shop/02_bad")
				yield* fs.makeDirectory(misnamedDir)
				const misnamed = yield* Effect.flip(check(project, engine("generate"), absentEngine))
				assert.equal(misnamed.reason._tag, "FolderMisnamed", "misnamed folder fails GZ0923")
				assert.equal(diagnosticOf(misnamed.reason).status, 1)
				yield* fs.remove(misnamedDir, { recursive: true })

				const gapDir = joinPath(project.root, "migrations/Shop/3_gap")
				yield* fs.makeDirectory(gapDir)
				const gap = yield* Effect.flip(check(project, engine("generate"), absentEngine))
				assert.equal(gap.reason._tag, "Diverged", "ordinal gap fails GZ0917")
				assert.equal(diagnosticOf(gap.reason).status, 1)
				yield* fs.remove(gapDir, { recursive: true })

				yield* check(project, engine("generate"), absentEngine)
				return
			}
			if (u === "declared retirement undrafted") {
				const altDir = joinPath(project.root, "edited")
				yield* fs.makeDirectory(altDir)
				yield* copyFile(
					fs,
					joinPath(project.root, "grizzle.config.ts"),
					joinPath(altDir, "grizzle.config.ts")
				)
				const before = yield* fs.readFileString(joinPath(project.root, "app.schema.ts"))
				yield* fs.writeFileString(
					joinPath(altDir, "app.schema.ts"),
					Str.replace("g.str.bytes(200)", "g.str.bytes(250)")(before)
				)
				yield* copyTree(fs, joinPath(project.root, "migrations"), joinPath(altDir, "migrations"))
				const undeclared = yield* loadProject(joinPath(altDir, "grizzle.config.ts"))
				yield* generate(undeclared, engine("breaking-retire"), absentEngine)
				const { reason: noRetReason } = yield* Effect.flip(
					check(undeclared, engine("breaking-retire"), absentEngine)
				)
				assert.equal(
					noRetReason._tag,
					"Refused",
					"undeclared breaking advance still refuses GZ1016"
				)
				assert.ok(
					Arr.some(diagnosticOf(noRetReason).lines, Str.includes("GZ1016")),
					"undeclared breaking advance reports GZ1016"
				)
				const withRetirement = {
					...undeclared,
					retirements: [{ root: "Shop", ordinal: 0 }]
				}
				const { reason: retReason } = yield* Effect.flip(
					check(withRetirement, engine("breaking-retire"), absentEngine)
				)
				assert.equal(
					retReason._tag,
					"Undrafted",
					`declared retirement whose folder is undrafted answers GZ0937 Undrafted, not GZ1016: ${Arr.join(diagnosticOf(retReason).lines, "; ")}`
				)
				yield* migrateNew(withRetirement, engine("breaking-retire"), "retire", emptyDeclared(), [])
				yield* generate(withRetirement, engine("breaking-retire"), absentEngine)
				const { reason: staleReason } = yield* Effect.flip(
					check(withRetirement, engine("breaking-retire"), absentEngine)
				)
				assert.equal(
					staleReason._tag,
					"Refused",
					`stale retirement left in config after drafting must refuse GZ1017: ${Arr.join(diagnosticOf(staleReason).lines, "; ")}`
				)
				assert.ok(
					Arr.some(diagnosticOf(staleReason).lines, Str.includes("GZ1017")),
					`GZ1017 refuses stale Shop retirement: ${Arr.join(diagnosticOf(staleReason).lines, "; ")}`
				)
				yield* check(undeclared, engine("breaking-retire"), absentEngine)
				return
			}
			let nextProject = project
			if (u === "planAdvice changed without draft") {
				nextProject = { ...project, planAdvice: "on" as const }
			} else {
				const altDir = joinPath(project.root, "edited")
				yield* fs.makeDirectory(altDir)
				yield* copyFile(
					fs,
					joinPath(project.root, "grizzle.config.ts"),
					joinPath(altDir, "grizzle.config.ts")
				)
				const before = yield* fs.readFileString(joinPath(project.root, "app.schema.ts"))
				yield* fs.writeFileString(
					joinPath(altDir, "app.schema.ts"),
					Str.replace("g.str.bytes(200)", "g.str.bytes(250)")(before)
				)
				yield* copyTree(fs, joinPath(project.root, "migrations"), joinPath(altDir, "migrations"))
				nextProject = yield* loadProject(joinPath(altDir, "grizzle.config.ts"))
			}
			yield* generate(nextProject, engine("generate"), absentEngine)
			const { reason } = yield* Effect.flip(check(nextProject, engine("generate"), absentEngine))
			assert.equal(reason._tag, "Undrafted", `${u} fails Undrafted`)
			assert.deepEqual(
				diagnosticOf(reason),
				{
					lines: [
						"migrations/Shop/1_init GZ0937 does not match the current schema or compiled objects: run grizzle migrate new grizzle.config.ts <name>"
					],
					status: 1
				},
				"GZ0937 names the stale latest folder"
			)
			yield* migrateNew(nextProject, engine("generate"), "update", emptyDeclared(), [])
			yield* generate(nextProject, engine("generate"), absentEngine)
			yield* check(nextProject, engine("generate"), absentEngine)
		})
	)

/** A well-formed line reads; each malformation of the protocol is refused, so the command line faults (exit 70). */
export const malformedAnswersAreRefused = (m: Malformed, c: Case<Malformed>) =>
	Effect.sync(() => {
		c.note(m)
		assert.equal(
			readAnswer(
				wrap(
					`{"admin":[],"clients":[],"documents":[],"kind":"generated","modules":[],"publications":[],"reports":[]}`
				)
			).kind,
			"read",
			"the well-formed line reads"
		)
		assert.equal(readAnswer(lines[m]).kind, "malformed", "the malformed line is refused")
	})

const engineAgreementCases = [
	"matching-identity-passes",
	"mismatched-identity-refused-generate",
	"mismatched-identity-refused-check",
	"malformed-build-report-refused",
	"omitted-build-report-refused",
	"cli-run-generate-passes-engine-identity",
	"cli-run-check-passes-engine-identity",
	"half-unpacked-engine-same-refusal-in-generate-and-ready"
] as const

export type EngineAgreementSituation = (typeof engineAgreementCases)[number]

export const engineAgreementSpace: Gen<EngineAgreementSituation> = (s) =>
	s.draw(element(engineAgreementCases))

const idAlpha = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
const idBeta = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
const knownEngineAt = "/opt/grizzle/targets/linux-arm64"

/**
 * Verifies `compile` (shared by `generate` and `check`) refuses an engine answer whose `build.json` omits the report,
 * is malformed, or declares a `build.engine` differing from the resolved engine artifact's declared identity (`GZ0920`,
 * exit 70) without writing a single output file.
 */
export const checkEngineIdentityAgreement = (
	mode: EngineAgreementSituation,
	c: Case<EngineAgreementSituation>
) =>
	inScratch((project) =>
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			c.note(mode)
			const expectedAlpha: ExpectedEngineIdentity = {
				kind: "known",
				identity: idAlpha,
				at: knownEngineAt
			}
			const expectedBeta: ExpectedEngineIdentity = {
				kind: "known",
				identity: idBeta,
				at: knownEngineAt
			}
			const silentConsole = (captured: Array<string>): Console.Console => {
				const noop = (): void => undefined
				return {
					assert: noop,
					clear: noop,
					count: noop,
					countReset: noop,
					debug: noop,
					dir: noop,
					dirxml: noop,
					error: (...args: ReadonlyArray<unknown>) => {
						captured.push(Arr.join(Arr.map(args, String), " "))
					},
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
			}
			switch (mode) {
				case "matching-identity-passes": {
					yield* migrateNew(project, engine("generate"), "init", emptyDeclared(), [])
					yield* generate(project, engine(`build-report:${idAlpha}`), expectedAlpha)
					yield* check(project, engine(`build-report:${idAlpha}`), expectedAlpha)
					return
				}
				case "mismatched-identity-refused-generate": {
					const err = yield* Effect.flip(
						generate(project, engine(`build-report:${idAlpha}`), expectedBeta)
					)
					assert.equal(err.reason._tag, "EngineFault")
					assert.equal(diagnosticOf(err.reason).status, 70)
					const line = Arr.join(diagnosticOf(err.reason).lines, "\n")
					assert.ok(Str.includes(idBeta)(line) && Str.includes(idAlpha)(line), line)
					assert.ok(Str.includes(knownEngineAt)(line), line)
					assert.ok(
						Str.includes(`repack or reinstall the engine at ${knownEngineAt}`)(line),
						`mismatched identity refusal must name repack/reinstall remedy: ${line}`
					)
					assert.equal(
						yield* fs.exists(joinPath(project.root, "reports/Shop/build.json")),
						false,
						"mismatched engine identity writes no build.json"
					)
					return
				}
				case "mismatched-identity-refused-check": {
					const err = yield* Effect.flip(
						check(project, engine(`build-report:${idAlpha}`), expectedBeta)
					)
					assert.equal(err.reason._tag, "EngineFault")
					assert.equal(diagnosticOf(err.reason).status, 70)
					const line = Arr.join(diagnosticOf(err.reason).lines, "\n")
					assert.ok(
						Str.includes(`repack or reinstall the engine at ${knownEngineAt}`)(line),
						`mismatched identity refusal in check must name repack/reinstall remedy: ${line}`
					)
					return
				}
				case "malformed-build-report-refused": {
					const err = yield* Effect.flip(
						generate(project, engine("build-report-malformed"), expectedAlpha)
					)
					assert.equal(err.reason._tag, "EngineFault")
					assert.equal(diagnosticOf(err.reason).status, 70)
					const line = Arr.join(diagnosticOf(err.reason).lines, "\n")
					assert.ok(
						Str.includes("answered a malformed reports/Shop/build.json")(line) &&
							Str.includes(`repack or reinstall the engine at ${knownEngineAt}`)(line),
						`malformed build report refusal must name repack/reinstall remedy: ${line}`
					)
					assert.equal(
						Str.includes("run grizzle generate")(line),
						false,
						`generate must not tell the user to run grizzle generate: ${line}`
					)
					return
				}
				case "omitted-build-report-refused": {
					const err = yield* Effect.flip(generate(project, engine("generate"), expectedAlpha))
					assert.equal(err.reason._tag, "EngineFault")
					assert.equal(diagnosticOf(err.reason).status, 70)
					const line = Arr.join(diagnosticOf(err.reason).lines, "\n")
					assert.ok(
						Str.includes("omitted reports/Shop/build.json")(line) &&
							Str.includes(`repack or reinstall the engine at ${knownEngineAt}`)(line),
						`omitted build report refusal must name repack/reinstall remedy: ${line}`
					)
					return
				}
				case "cli-run-generate-passes-engine-identity":
				case "cli-run-check-passes-engine-identity": {
					const lines: Array<string> = []
					const sub = mode === "cli-run-generate-passes-engine-identity" ? "generate" : "check"
					const status = yield* runCliWith(
						[sub, "grizzle.config.ts"],
						project.root,
						{
							engine: Effect.succeed(engine(`build-report:${idAlpha}`)),
							identity: Effect.succeed(expectedBeta)
						},
						loadProject
					).pipe(Effect.provideService(Console.Console, silentConsole(lines)))
					assert.equal(
						status,
						70,
						`runCliWith ${sub} must fail 70 when manifest identity disagrees with build.engine: ${Arr.join(lines, "; ")}`
					)
					const out = Arr.join(lines, "\n")
					assert.ok(
						Str.includes("GZ0920")(out) &&
							Str.includes(idAlpha)(out) &&
							Str.includes(`repack or reinstall the engine at ${knownEngineAt}`)(out),
						out
					)
					return
				}
				case "half-unpacked-engine-same-refusal-in-generate-and-ready": {
					yield* Effect.scoped(
						Effect.gen(function* () {
							const halfDir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-half-target-" })
							yield* fs.writeFileString(joinPath(halfDir, "grizzle-compile"), "#!/bin/sh\n")
							const halfSource = engineInSource(halfDir, "linux-arm64")
							const genLines: Array<string> = []
							const genStatus = yield* runCliWith(
								["generate", "grizzle.config.ts"],
								project.root,
								halfSource,
								loadProject
							).pipe(Effect.provideService(Console.Console, silentConsole(genLines)))
							const readyLines: Array<string> = []
							const readyStatus = yield* runCliWith(
								["ready", "grizzle.config.ts"],
								project.root,
								halfSource,
								loadProject
							).pipe(Effect.provideService(Console.Console, silentConsole(readyLines)))
							assert.equal(
								genStatus,
								70,
								`generate half-unpacked must exit 70: ${Arr.join(genLines, "; ")}`
							)
							assert.equal(
								readyStatus,
								70,
								`ready half-unpacked must exit 70: ${Arr.join(readyLines, "; ")}`
							)
							const genOut = Arr.join(genLines, "\n")
							const readyOut = Arr.join(readyLines, "\n")
							assert.equal(
								genOut,
								readyOut,
								"half-unpacked target directory must produce the exact same diagnostic in generate and ready"
							)
							assert.ok(
								Str.includes("GZ0920")(genOut) &&
									Str.includes(
										`the engine's target directory ${halfDir} holds files without engine.json; repack or reinstall the engine`
									)(genOut),
								genOut
							)
							assert.equal(
								Str.includes("is not installed")(genOut),
								false,
								`half-unpacked target must not say is not installed: ${genOut}`
							)
						})
					)
					return
				}
			}
		})
	)

const atomicGenerateCases = [
	"refusal-leaves-existing-outputs-untouched",
	"atomic-sibling-rename-and-stale-deleted-last",
	"write-failure-cleans-up-temps-and-preserves-existing-files",
	"rename-failure-cleans-up-remaining-temps-and-skips-stale-deletes"
] as const

export type AtomicGenerateSituation = (typeof atomicGenerateCases)[number]

export const atomicGenerateSpace: Gen<AtomicGenerateSituation> = (s) =>
	s.draw(element(atomicGenerateCases))

type FsOp =
	| { readonly kind: "compile" }
	| { readonly kind: "write"; readonly path: string }
	| { readonly kind: "rename"; readonly from: string; readonly to: string }
	| { readonly kind: "remove"; readonly path: string }

/** Recursively lists every file path currently inside `dir` (including hidden sibling temp files). */
const listTreeFiles = (
	fs: FileSystem.FileSystem,
	dir: string
): Effect.Effect<ReadonlyArray<string>, PlatformError.PlatformError> =>
	Effect.gen(function* () {
		const present = yield* fs.exists(dir)
		if (!present) {
			return []
		}
		const entries = yield* fs.readDirectory(dir)
		const found: Array<string> = []
		for (const name of entries) {
			if (name === "node_modules") {
				continue
			}
			const full = joinPath(dir, name)
			const info = yield* fs.lstat(full)
			if (info.type === "Directory") {
				for (const child of yield* listTreeFiles(fs, full)) {
					found.push(child)
				}
			} else {
				found.push(full)
			}
		}
		return found
	})

/**
 * Stand-in engine whose generated answer embeds `versionTag` into every output category (`.g.js`, `.g.d.ts`, `admin/`,
 * `clients/`, `mcp/`, `publications/`, `reports/`), recording a `compile` event on exchange.
 */
const versionedEngine = (versionTag: string, onExchange: () => void): Engine => ({
	executable: process.execPath,
	args: [standIn, `build-report:${idAlpha}`],
	exchange: (request) =>
		Effect.suspend(() => {
			onExchange()
			const raw = Str.trimEnd(answerTo(request, `build-report:${idAlpha}`))
			const answer = readAnswer(raw)
			if (answer.kind === "malformed" || answer.value.kind !== "generated") {
				return new EngineFault({ detail: "versioned stand-in expected generated answer" }).pipe(
					cliError,
					Effect.fail
				)
			}
			const g = answer.value
			return Effect.succeed({
				...g,
				modules: Arr.map(g.modules, (m) => ({
					...m,
					js: `// ${versionTag}\n${m.js}`,
					dts: `// ${versionTag}\n${m.dts}`
				})),
				admin: Arr.map(g.admin, (a) => ({ ...a, text: `// ${versionTag}\n${a.text}` })),
				clients: Arr.map(g.clients, (cl) => ({ ...cl, text: `// ${versionTag}\n${cl.text}` })),
				documents: Arr.map(g.documents, (d) => ({
					...d,
					text: Str.replace("}", `,"v":"${versionTag}"}`)(d.text)
				})),
				publications: Arr.map(g.publications, (p) => ({
					...p,
					text: Str.replace('"version":1', `"version":1,"tag":"${versionTag}"`)(p.text)
				})),
				reports: Arr.map(g.reports, (r) => ({
					...r,
					text: Str.replace(idAlpha, versionTag === "v1" ? idAlpha : idBeta)(r.text)
				}))
			})
		})
})

/**
 * Verifies atomic `grizzle generate` semantics (G11):
 * - compilation runs BEFORE touching any existing generated file on disk; any refusal/fault leaves all outputs intact;
 * - on success, every output file is staged to a unique sibling temporary file in the same directory and atomically
 *   renamed over its target, followed by atomic manifest rename, and stale files (project + beside) are deleted ONLY
 *   at the very end;
 * - write or rename failures clean up all unrenamed temporary files and never delete stale files or leave partial writes.
 */
export const checkAtomicGenerate = (
	mode: AtomicGenerateSituation,
	c: Case<AtomicGenerateSituation>
) =>
	inScratch((base) =>
		Effect.gen(function* () {
			const realFs = yield* FileSystem.FileSystem
			const path = yield* Path.Path
			c.note(mode)

			const app = joinPath(base.root, "app")
			const lib = joinPath(base.root, "lib")
			yield* realFs.makeDirectory(joinPath(app, "node_modules/@t"), { recursive: true })
			yield* realFs.makeDirectory(lib, { recursive: true })
			yield* copyFile(realFs, joinPath(base.root, "app.schema.ts"), joinPath(app, "app.schema.ts"))
			yield* realFs.writeFileString(joinPath(lib, "pkg.schema.ts"), rootSchemaModule("Pkg", 64))
			yield* realFs.writeFileString(joinPath(lib, "idle.schema.ts"), "export const unused = 1\n")
			yield* realFs.writeFileString(
				joinPath(lib, "package.json"),
				'{"name":"@t/lib","type":"module","exports":{"./pkg":"./pkg.schema.ts","./idle":"./idle.schema.ts"}}'
			)
			yield* realFs.symlink(lib, joinPath(app, "node_modules/@t/lib"))
			const config = joinPath(app, "grizzle.config.ts")
			yield* realFs.writeFileString(
				config,
				'export default { modules: ["app.schema.ts", "@t/lib/pkg", "@t/lib/idle"], planAdvice: "off", installer: "bootstrapSuperuser", retirements: [] }\n'
			)
			const project = yield* loadProject(config)
			const noopExchange = (): void => undefined
			yield* generate(project, versionedEngine("v1", noopExchange), absentEngine)

			const staleProjectRel = "a-stale.schema.g.js"
			const staleProjectAbs = joinPath(app, staleProjectRel)
			const staleBesideAbs = joinPath(lib, "idle.schema.g.js")
			const manifestAbs = joinPath(app, "grizzle.generated.json")
			const v1ManifestRaw = yield* realFs.readFileString(manifestAbs)
			const manifestWithStale = Str.replace(
				'"files":[',
				`"files":["${staleProjectRel}",`
			)(v1ManifestRaw)
			yield* realFs.writeFileString(manifestAbs, manifestWithStale)
			yield* realFs.writeFileString(staleProjectAbs, "// stale project output\n")
			yield* realFs.writeFileString(staleBesideAbs, "// stale beside output\n")

			const trackedFiles = [
				joinPath(app, "admin/Pkg.ts"),
				joinPath(app, "admin/Shop.ts"),
				joinPath(app, "app.schema.g.d.ts"),
				joinPath(app, "app.schema.g.js"),
				joinPath(app, "clients/Pkg/web.client.g.ts"),
				joinPath(app, "clients/Shop/web.client.g.ts"),
				joinPath(app, "mcp/Pkg/web.json"),
				joinPath(app, "mcp/Shop/web.json"),
				joinPath(app, "publications/Pkg.json"),
				joinPath(app, "publications/Shop.json"),
				joinPath(app, "reports/Pkg/build.json"),
				joinPath(app, "reports/Shop/build.json"),
				joinPath(lib, "pkg.schema.g.d.ts"),
				joinPath(lib, "pkg.schema.g.js")
			] as const
			const allSnapshotted = [
				...trackedFiles,
				manifestAbs,
				staleProjectAbs,
				staleBesideAbs
			] as const
			const snapshotBefore = new Map<string, string>()
			for (const file of allSnapshotted) {
				snapshotBefore.set(file, yield* realFs.readFileString(file))
			}

			const assertZeroTempFiles = Effect.gen(function* () {
				const appFiles = yield* listTreeFiles(realFs, app)
				const libFiles = yield* listTreeFiles(realFs, lib)
				const temps = Arr.filter(
					[...appFiles, ...libFiles],
					(f) => Str.includes(".grizzle-tmp-")(f) || Str.includes(".grizzle-write")(f)
				)
				assert.deepEqual(temps, [], "no temporary sibling files may remain on disk")
			})

			const assertAllSnapshottedUnchanged = (reason: string) =>
				Effect.gen(function* () {
					for (const file of allSnapshotted) {
						const expected = snapshotBefore.get(file)
						assert.ok(expected !== undefined, `snapshot captured ${file}`)
						assert.equal(yield* realFs.exists(file), true, `${reason}: ${file} must still exist`)
						assert.equal(
							yield* realFs.readFileString(file),
							expected,
							`${reason}: ${file} contents must be byte-identical`
						)
					}
				})

			const ops: Array<FsOp> = []
			type SpyMode =
				| { readonly kind: "observe"; readonly checkTargetsPresent: boolean }
				| { readonly kind: "failWrite"; readonly at: number }
				| { readonly kind: "failRename"; readonly at: number }
			const makeSpyFs = (spyMode: SpyMode): FileSystem.FileSystem => {
				let writeCount = 0
				let renameCount = 0
				const verifyTargetsLive = Effect.gen(function* () {
					if (spyMode.kind !== "observe" || !spyMode.checkTargetsPresent) {
						return
					}
					for (const target of [...trackedFiles, manifestAbs]) {
						const exists = yield* realFs.exists(target)
						assert.equal(exists, true, `reader must never observe missing generated file ${target}`)
						const body = yield* realFs.readFileString(target)
						assert.ok(body.length > 0, `reader must never observe empty/truncated file ${target}`)
					}
				})
				return {
					...realFs,
					writeFileString: (filePath, data, options) =>
						Effect.gen(function* () {
							yield* verifyTargetsLive
							writeCount += 1
							ops.push({ kind: "write", path: filePath })
							if (spyMode.kind === "failWrite" && spyMode.at === writeCount) {
								return yield* PlatformError.systemError({
									_tag: "Unknown",
									module: "FileSystem",
									method: "writeFileString",
									pathOrDescriptor: filePath,
									syscall: "write"
								})
							}
							return yield* realFs.writeFileString(filePath, data, options)
						}),
					rename: (from, to) =>
						Effect.gen(function* () {
							yield* verifyTargetsLive
							renameCount += 1
							ops.push({ kind: "rename", from, to })
							if (spyMode.kind === "failRename" && spyMode.at === renameCount) {
								return yield* PlatformError.systemError({
									_tag: "Unknown",
									module: "FileSystem",
									method: "rename",
									pathOrDescriptor: to,
									syscall: "rename"
								})
							}
							return yield* realFs.rename(from, to)
						}),
					remove: (filePath, options) =>
						Effect.gen(function* () {
							ops.push({ kind: "remove", path: filePath })
							return yield* realFs.remove(filePath, options)
						})
				}
			}

			if (mode === "refusal-leaves-existing-outputs-untouched") {
				const spyFs = makeSpyFs({ kind: "observe", checkTargetsPresent: false })
				const refused = yield* Effect.flip(
					generate(project, engine("refuse:Entry"), absentEngine).pipe(
						Effect.provideService(FileSystem.FileSystem, spyFs)
					)
				)
				assert.equal(refused.reason._tag, "Refused", "refused compile fails Refused")
				const faulted = yield* Effect.flip(
					generate(project, engine("ice"), absentEngine).pipe(
						Effect.provideService(FileSystem.FileSystem, spyFs)
					)
				)
				assert.equal(faulted.reason._tag, "EngineFault", "ICE compile fails EngineFault")
				assert.deepEqual(
					ops,
					[],
					"refused/faulted generate must perform zero writes, renames, or removes"
				)
				yield* assertAllSnapshottedUnchanged("after refused/faulted compile")
				yield* assertZeroTempFiles
				return
			}

			if (mode === "atomic-sibling-rename-and-stale-deleted-last") {
				const spyFs = makeSpyFs({ kind: "observe", checkTargetsPresent: true })
				yield* generate(
					project,
					versionedEngine("v2", () => {
						ops.push({ kind: "compile" })
					}),
					absentEngine
				).pipe(Effect.provideService(FileSystem.FileSystem, spyFs))

				const compileIdx = Arr.findFirstIndex(ops, (o) => o.kind === "compile")
				assert.ok(Option.isSome(compileIdx), "engine compile ran")
				const firstMutationIdx = Arr.findFirstIndex(ops, (o) => o.kind !== "compile")
				assert.ok(Option.isSome(firstMutationIdx), "mutations ran after compile")
				assert.ok(
					compileIdx.value < firstMutationIdx.value,
					"compile must complete before any filesystem write, rename, or delete"
				)

				const finalTargets = new Set<string>([...trackedFiles, manifestAbs])
				const writtenPaths = new Set<string>()
				let lastWriteIdx = -1
				let firstRenameIdx = Number.POSITIVE_INFINITY
				let lastOutputRenameIdx = -1
				let manifestRenameIdx = -1
				let firstRemoveIdx = Number.POSITIVE_INFINITY

				for (const [i, op] of ops.entries()) {
					if (op.kind === "write") {
						assert.equal(
							finalTargets.has(op.path),
							false,
							`must never write directly to target path ${op.path}`
						)
						assert.equal(
							writtenPaths.has(op.path),
							false,
							`every sibling temp path must be unique: ${op.path}`
						)
						writtenPaths.add(op.path)
						lastWriteIdx = i
					} else if (op.kind === "rename") {
						assert.equal(
							path.dirname(op.from),
							path.dirname(op.to),
							`temp ${op.from} must be a sibling in the same directory as target ${op.to}`
						)
						assert.ok(
							writtenPaths.has(op.from),
							`renamed temp ${op.from} must have been written first`
						)
						if (i < firstRenameIdx) {
							firstRenameIdx = i
						}
						if (op.to === manifestAbs) {
							manifestRenameIdx = i
						} else {
							lastOutputRenameIdx = i
						}
					} else if (op.kind === "remove") {
						assert.equal(
							finalTargets.has(op.path),
							false,
							`must never remove an active generated output ${op.path}`
						)
						if (i < firstRemoveIdx) {
							firstRemoveIdx = i
						}
					}
				}

				assert.ok(
					lastWriteIdx < firstRenameIdx,
					`all sibling temp writes (${String(lastWriteIdx)}) must finish before any target rename (${String(firstRenameIdx)})`
				)
				assert.ok(
					lastOutputRenameIdx < manifestRenameIdx,
					`all output file renames (${String(lastOutputRenameIdx)}) must complete before manifest rename (${String(manifestRenameIdx)})`
				)
				assert.ok(
					manifestRenameIdx < firstRemoveIdx,
					`stale file deletions (${String(firstRemoveIdx)}) must run strictly after manifest rename (${String(manifestRenameIdx)})`
				)

				const removedPaths = Arr.map(
					Arr.filter(ops, (o) => o.kind === "remove"),
					(o) => o.path
				)
				assert.deepEqual(
					removedPaths,
					[staleBesideAbs, staleProjectAbs],
					"only genuinely stale beside and project files are deleted at the end"
				)
				for (const target of trackedFiles) {
					const before = snapshotBefore.get(target)
					assert.ok(before !== undefined, `snapshot captured ${target}`)
					const updated = yield* realFs.readFileString(target)
					assert.notEqual(updated, before, `${target} was updated to v2`)
				}
				assert.equal(yield* realFs.exists(staleProjectAbs), false, "stale project file removed")
				assert.equal(yield* realFs.exists(staleBesideAbs), false, "stale beside file removed")
				yield* assertZeroTempFiles
				return
			}

			if (mode === "write-failure-cleans-up-temps-and-preserves-existing-files") {
				const spyFs = makeSpyFs({ kind: "failWrite", at: 3 })
				const failed = yield* Effect.flip(
					generate(project, versionedEngine("v2", noopExchange), absentEngine).pipe(
						Effect.provideService(FileSystem.FileSystem, spyFs)
					)
				)
				assert.equal(failed.reason._tag, "FileFault", "write failure surfaces FileFault")
				const renames = Arr.filter(ops, (o) => o.kind === "rename")
				assert.deepEqual(renames, [], "write failure during staging must rename zero target files")
				yield* assertAllSnapshottedUnchanged("after staging write failure")
				yield* assertZeroTempFiles
				return
			}

			const spyFs = makeSpyFs({ kind: "failRename", at: 5 })
			const failed = yield* Effect.flip(
				generate(project, versionedEngine("v2", noopExchange), absentEngine).pipe(
					Effect.provideService(FileSystem.FileSystem, spyFs)
				)
			)
			assert.equal(failed.reason._tag, "FileFault", "rename failure surfaces FileFault")
			assert.equal(
				yield* realFs.exists(staleProjectAbs),
				true,
				"rename failure must never delete stale project files"
			)
			assert.equal(
				yield* realFs.exists(staleBesideAbs),
				true,
				"rename failure must never delete stale beside files"
			)
			const manifestBefore = snapshotBefore.get(manifestAbs)
			assert.ok(manifestBefore !== undefined, "snapshot captured manifest")
			assert.equal(
				yield* realFs.readFileString(manifestAbs),
				manifestBefore,
				"rename failure must leave grizzle.generated.json unchanged"
			)
			yield* assertZeroTempFiles
		})
	)
