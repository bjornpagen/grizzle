/**
 * What the properties of generate.test.ts read: a scratch copy of the fixture project (test/unit/cli/fixtures/project)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
 * under a `.work-` directory of this one, so its schema module resolves the TypeScript API from the workspace; the
=======
 * under the checkout's cache, so its schema module resolves the TypeScript API from the workspace; the
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
 * under the checkout's cache, so its schema module resolves the TypeScript API from the workspace; the
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
 * under the checkout's cache, so its schema module resolves the TypeScript API from the workspace; the
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
 * under the checkout's cache, so its schema module resolves the TypeScript API from the workspace; the
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * stand-in engine run by Node; and the answer lines the protocol reader is held to.
 */

import { readAnswer } from "@bjornpagen/grizzle-engine/protocol"
import { assert } from "@bjornpagen/testing/assert"
import type { Gen } from "@bjornpagen/testing/gen"
import { element } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import * as NodeServices from "@effect/platform-node/NodeServices"
import {
	Array as Arr,
	Effect,
	FileSystem,
	Option,
	type PlatformError,
	pipe,
	type Scope,
	String as Str
} from "effect"
import type { Engine } from "#cli/engine.ts"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import type { CliError, Staleness } from "#cli/errors.ts"
=======
import { type CliError, type CliReason, diagnosticOf, type Staleness } from "#cli/errors.ts"
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import { type CliError, type CliReason, diagnosticOf, type Staleness } from "#cli/errors.ts"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import { type CliError, type CliReason, diagnosticOf, type Staleness } from "#cli/errors.ts"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import { type CliError, type CliReason, diagnosticOf, type Staleness } from "#cli/errors.ts"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import { check, generate } from "#cli/generate.ts"
import { loadProject, type Project } from "#cli/project.ts"
import { fileText, joinPath, repoRoot } from "#test/support/files.ts"

const here = import.meta.dirname

/**
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
 * Where a case's scratch copy lives: under the repository's node_modules, so its modules resolve the workspace's
 * packages and no check that reads the repository's files meets a copy while it exists.
 */
const scratch = joinPath(repoRoot, "node_modules/.cache/grizzle-cli-tests")
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * Where a case's scratch copy lives: under the repository's ignored task cache, so Node strips its
 * TypeScript outside node_modules while its modules resolve the workspace packages.
 */
const scratch = joinPath(repoRoot, ".turbo/grizzle-cli-tests")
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
const fixture = joinPath(here, "fixtures/project")
const standIn = joinPath(here, "stand-in-engine.ts")

export const engine = (mode: string): Engine => ({
	executable: process.execPath,
	args: [standIn, mode]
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
			yield* fs.copyFile(joinPath(fixture, file), joinPath(dir, file))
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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
/** The diagnostic check and generate both refuse a tampering with, before touching any file. */
const refusedWith: Readonly<Record<"unowned" | "linked", string>> = {
	unowned:
		"app.schema.g.js GZ0909 generate answers a file it does not own; move or delete the file on disk",
	linked:
		"mcp/Shop/web.json GZ0914 a generated file's path passes through a symbolic link; replace the link with a directory"
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
			const stray = yield* Effect.flip(generate(project, engine("publish-unknown")))
			assert.equal(
				stray.reason._tag,
				"EngineFault",
				"publications naming no installation are the engine's fault"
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
			yield* generate(project, engine("generate"))
			const js = yield* fs.readFileString(joinPath(project.root, "app.schema.g.js"))
			assert.equal(js, 'export const roots = "Shop"\n', "the module's pair is the engine's answer")
			const mcp = yield* fs.exists(joinPath(project.root, "mcp/Shop/web.json"))
			assert.equal(mcp, true, "the installation's document is written under its root")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
			const publications = yield* fs.readFileString(joinPath(project.root, "publications/Shop.json"))
=======
			const publications = yield* fs.readFileString(
				joinPath(project.root, "publications/Shop.json")
			)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
			const publications = yield* fs.readFileString(
				joinPath(project.root, "publications/Shop.json")
			)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
			const publications = yield* fs.readFileString(
				joinPath(project.root, "publications/Shop.json")
			)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			assert.equal(
				publications,
				'{"format":"grizzle.publications","publications":[],"root":"Shop","version":1}\n',
				"the installation's publications are written by its root"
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
			yield* check(project, engine("generate"))
			yield* tamperWith(project, t)
			if (t === "none") {
				yield* check(project, engine("generate"))
			} else if (t === "unowned" || t === "linked") {
				c.note(situationOf[t])
				for (const run of [check, generate]) {
					const { reason } = yield* Effect.flip(run(project, engine("generate")))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
					assert.equal(reason._tag, "Refused", "the refusal is the author's")
					if (reason._tag === "Refused") {
						assert.deepEqual(reason.diagnostics, [refusedWith[t]], "naming the file and why")
					}
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
					const want = refusedWith[t]
					assert.equal(reason._tag, want.tag, "the refusal names why")
					assert.deepEqual(
						diagnosticOf(reason),
						{ lines: [want.line], status: 1 },
						"naming the file and why, as the author's mistake"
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
				}
				yield* untamper(project, t)
			} else {
				c.note(situationOf[t])
				const [first, ...rest] = expected[t]
				if (first === undefined) {
					yield* check(project, engine("generate"))
				} else {
					const { reason } = yield* Effect.flip(check(project, engine("generate")))
					assert.equal(reason._tag, "Stale", "the refusal is Stale")
					if (reason._tag === "Stale") {
						assert.deepEqual(reason.files, [first, ...rest], "naming each file and how it is stale")
					}
				}
			}
			yield* generate(project, engine("generate"))
			yield* check(project, engine("generate"))
			if (t === "vendored") {
				const kept = yield* fs.exists(joinPath(project.root, vendored))
				assert.equal(kept, true, "generate never deletes a file it never wrote")
			}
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
			const { reason } = yield* Effect.flip(generate(project, engine(`refuse:${name}`)))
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	whitespace: wrap(`{"admin":[],"documents":[], "kind":"generated","modules":[],"reports":[]}`),
	"members out of order": wrap(
		`{"admin":[],"kind":"generated","documents":[],"modules":[],"reports":[]}`
	),
	"modules out of order": wrap(
		`{"admin":[],"documents":[],"kind":"generated","modules":[${moduleText("b.schema.ts")},${moduleText("a.schema.ts")}],"reports":[]}`
	),
	"an extra member": wrap(
		`{"admin":[],"documents":[],"extra":1,"kind":"generated","modules":[],"reports":[]}`
=======
	whitespace: wrap(`{"admin":[],"documents":[], "kind":"generated","modules":[],"publications":[],"reports":[]}`),
=======
	whitespace: wrap(
		`{"admin":[],"documents":[], "kind":"generated","modules":[],"publications":[],"reports":[]}`
	),
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	whitespace: wrap(
		`{"admin":[],"documents":[], "kind":"generated","modules":[],"publications":[],"reports":[]}`
	),
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	whitespace: wrap(
		`{"admin":[],"documents":[], "kind":"generated","modules":[],"publications":[],"reports":[]}`
	),
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	"members out of order": wrap(
		`{"admin":[],"kind":"generated","documents":[],"modules":[],"publications":[],"reports":[]}`
	),
	"modules out of order": wrap(
		`{"admin":[],"documents":[],"kind":"generated","modules":[${moduleText("b.schema.ts")},${moduleText("a.schema.ts")}],"publications":[],"reports":[]}`
	),
	"an extra member": wrap(
		`{"admin":[],"documents":[],"extra":1,"kind":"generated","modules":[],"publications":[],"reports":[]}`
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
	),
	"an unknown kind": wrap(`{"kind":"maybe"}`),
	"another format": `{"answer":{"kind":"ice","message":"m"},"format":"grizzle.engine.answers","version":2}`,
	"no refusal": wrap(`{"kind":"refused","refusals":[]}`),
	"a malformed code": wrap(
		`{"kind":"refused","refusals":[{"at":{"kind":"node","node":0,"root":"R"},"code":"GZ12","message":"m"}]}`
	)
}

/** A well-formed line reads; each malformation of the protocol is refused, so the command line faults (exit 70). */
export const malformedAnswersAreRefused = (m: Malformed, c: Case<Malformed>) =>
	Effect.sync(() => {
		c.note(m)
		assert.equal(
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
			readAnswer(wrap(`{"admin":[],"documents":[],"kind":"generated","modules":[],"reports":[]}`))
=======
			readAnswer(wrap(`{"admin":[],"documents":[],"kind":"generated","modules":[],"publications":[],"reports":[]}`))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
				.kind,
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			readAnswer(
				wrap(
					`{"admin":[],"documents":[],"kind":"generated","modules":[],"publications":[],"reports":[]}`
				)
			).kind,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			"read",
			"the well-formed line reads"
		)
		assert.equal(readAnswer(lines[m]).kind, "malformed", "the malformed line is refused")
	})
