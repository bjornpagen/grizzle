/**
 * What the properties of generate.test.ts read: a scratch copy of the fixture project (test/unit/cli/fixtures/project)
 * under a `.work-` directory of this one, so its schema module resolves the TypeScript API from the workspace; the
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
import type { CliError, Staleness } from "#cli/errors.ts"
import { check, generate } from "#cli/generate.ts"
import { loadProject, type Project } from "#cli/project.ts"
import { fileText, joinPath } from "#test/support/files.ts"

const here = import.meta.dirname
const fixture = joinPath(here, "fixtures/project")
const standIn = joinPath(here, "stand-in-engine.ts")

const engine = (mode: string): Engine => ({ executable: process.execPath, args: [standIn, mode] })

/** Runs `f` on a fresh copy of the fixture project, removed when the case ends. */
const inScratch = <A, E>(
	f: (project: Project) => Effect.Effect<A, E, NodeServices.NodeServices>
): Effect.Effect<
	A,
	E | CliError | PlatformError.PlatformError,
	NodeServices.NodeServices | Scope.Scope
> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const dir = yield* fs.makeTempDirectoryScoped({ directory: here, prefix: ".work-" })
		for (const file of ["grizzle.config.ts", "app.schema.ts"]) {
			yield* fs.copyFile(joinPath(fixture, file), joinPath(dir, file))
		}
		const project = yield* loadProject(joinPath(dir, "grizzle.config.ts"))
		return yield* f(project)
	}).pipe(Effect.orDie)

/** What is done to the generated files between a generate and a check. */
type Tamper = "none" | "missing" | "differs" | "extra"

export const tampers: Gen<Tamper> = (s) =>
	s.draw(element(["none", "missing", "differs", "extra"] as const))

export type TamperSituation = "a deleted output" | "an edited output" | "a stray generated file"

const tamperWith = (
	project: Project,
	t: Tamper
): Effect.Effect<void, never, FileSystem.FileSystem> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const js = joinPath(project.root, "app.schema.g.js")
		switch (t) {
			case "none":
				return
			case "missing":
				return yield* fs.remove(js)
			case "differs":
				return yield* fs.writeFileString(js, 'export const roots = "edited"\n')
			case "extra":
				return yield* fs.writeFileString(joinPath(project.root, "gone.schema.g.js"), "export {}\n")
		}
	}).pipe(Effect.orDie)

const expected: Readonly<
	Record<Exclude<Tamper, "none">, { readonly path: string; readonly staleness: Staleness }>
> = {
	missing: { path: "app.schema.g.js", staleness: "missing" },
	differs: { path: "app.schema.g.js", staleness: "differs" },
	extra: { path: "gone.schema.g.js", staleness: "extra" }
}

/**
 * generate writes the answer and check then reports nothing; a tampered file is refused by check, naming the file and how
 * it is stale; a second generate puts the files back, and check reports nothing again.
 */
export const generateThenCheck = (t: Tamper, c: Case<TamperSituation>) =>
	inScratch((project) =>
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			yield* generate(project, engine("generate"))
			const js = yield* fs.readFileString(joinPath(project.root, "app.schema.g.js"))
			assert.equal(js, 'export const roots = "Shop"\n', "the module's pair is the engine's answer")
			const mcp = yield* fs.exists(joinPath(project.root, "mcp/Shop/web.json"))
			assert.equal(mcp, true, "the installation's document is written under its root")
			yield* check(project, engine("generate"))
			yield* tamperWith(project, t)
			if (t === "none") {
				yield* check(project, engine("generate"))
			} else {
				c.note(
					t === "missing"
						? "a deleted output"
						: t === "differs"
							? "an edited output"
							: "a stray generated file"
				)
				const { reason } = yield* Effect.flip(check(project, engine("generate")))
				assert.equal(reason._tag, "Stale", "the refusal is Stale")
				if (reason._tag === "Stale") {
					assert.deepEqual(reason.files, [expected[t]], "naming the file and how it is stale")
				}
			}
			yield* generate(project, engine("generate"))
			yield* check(project, engine("generate"))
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
	whitespace: wrap(`{"admin":[],"documents":[], "kind":"generated","modules":[],"reports":[]}`),
	"members out of order": wrap(
		`{"admin":[],"kind":"generated","documents":[],"modules":[],"reports":[]}`
	),
	"modules out of order": wrap(
		`{"admin":[],"documents":[],"kind":"generated","modules":[${moduleText("b.schema.ts")},${moduleText("a.schema.ts")}],"reports":[]}`
	),
	"an extra member": wrap(
		`{"admin":[],"documents":[],"extra":1,"kind":"generated","modules":[],"reports":[]}`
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
			readAnswer(wrap(`{"admin":[],"documents":[],"kind":"generated","modules":[],"reports":[]}`))
				.kind,
			"read",
			"the well-formed line reads"
		)
		assert.equal(readAnswer(lines[m]).kind, "malformed", "the malformed line is refused")
	})
