/**
 * The writers of the fixtures a writer writes, each the text its writer writes now: the e2e request, Blueprint's
 * currentRelease request, QTI's module-paths request, and a counterpart of the Idris API's (counterparts.fixtures.ts
 * lists them). Each one's test holds the committed text to its writer's here, so a writer's change fails the tests
 * until they are written again (`pnpm gen:fixtures`).
 */

import { requestLine } from "@bjornpagen/grizzle-engine/protocol"
import type { CompileInput } from "@bjornpagen/grizzle-schema/desc"
import { descOf, type ModuleExport } from "@bjornpagen/grizzle-schema/desc-of"
import { descShape } from "@bjornpagen/grizzle-schema/shape"
import { canonical, encodeInput } from "@bjornpagen/grizzle-schema/wire"
import { Array as Arr, Data, Effect, FileSystem, Path, Record as Rec } from "effect"
import { installationsOf, installedOf } from "#cli/installations.ts"
import { loadProject } from "#cli/project.ts"
import * as currentRelease from "#test/fixtures/consumers/blueprint/current-release.schema.ts"
import * as blueprint from "#test/fixtures/consumers/blueprint/standards.schema.ts"
import * as web from "#test/fixtures/e2e-v1/web.schema.ts"
import * as review from "#test/pg/sqltool/review.schema.ts"
import { repoRoot } from "#test/support/files.ts"

/** A writer refused a fixture's input: the fixture, and every refusal. */
class WriterRefused extends Data.TaggedError("WriterRefused")<{
	readonly fixture: string
	readonly detail: string
}> {}

/** A fixture: its path from the repository's root, and its text. */
interface Written {
	readonly path: string
	readonly text: string
}

const exportsOf = (
	module: string,
	ns: Readonly<Record<string, unknown>>
): ReadonlyArray<ModuleExport> =>
	Arr.map(Rec.toEntries(ns), ([name, value]) => ({ module, export: name, value }))

/** The one compile input of `exports`, or the writer's refusals. */
export const inputOf = (
	fixture: string,
	exports: ReadonlyArray<ModuleExport>
): Effect.Effect<CompileInput, WriterRefused> => {
	const described = descOf(repoRoot, exports)
	if (described.kind === "refused") {
		return Effect.fail(
			new WriterRefused({
				fixture,
				detail: Arr.join(
					Arr.map(described.refusals, (r) => `${r.file}:${r.line} ${r.code} ${r.message}`),
					"; "
				)
			})
		)
	}
	const [input, ...rest] = described.inputs
	return input !== undefined && rest.length === 0
		? Effect.succeed(input)
		: Effect.fail(new WriterRefused({ fixture, detail: "not one installation" }))
}

/** The command line's request line for a fresh installation of `input`, as it writes the request file. */
const freshRequest = (
	fixture: string,
	input: CompileInput
): Effect.Effect<Written, WriterRefused> => {
	const written = encodeInput(input)
	return written.kind === "text"
		? Effect.succeed({
				path: fixture,
				text: `${requestLine({
					kind: "generate",
					installations: [
						{
							input: written.text,
							history: { kind: "fresh" },
							planAdvice: "off",
							installer: "bootstrapSuperuser"
						}
					]
				})}\n`
			})
		: Effect.fail(new WriterRefused({ fixture, detail: written.refusal.message }))
}

/** The first end-to-end request: the e2e web schema module's fresh installation. */
export const e2eRequest: Effect.Effect<Written, WriterRefused> = Effect.flatMap(
	inputOf(
		"test/fixtures/e2e-v1/request.json",
		exportsOf("test/fixtures/e2e-v1/web.schema.ts", web)
	),
	(input) => freshRequest("test/fixtures/e2e-v1/request.json", input)
)

/**
 * Blueprint's two module export lists: the whole schema module, and currentRelease's slice, the first end-to-end
 * program, a module of its own listing the declarations it and its principal reach.
 */
export const blueprintModules = [
	exportsOf("test/fixtures/consumers/blueprint/standards.schema.ts", blueprint),
	exportsOf("test/fixtures/consumers/blueprint/current-release.schema.ts", currentRelease)
] as const

/** currentRelease's request: its slice's fresh installation. */
export const blueprintReleaseRequest: Effect.Effect<Written, WriterRefused> = Effect.flatMap(
	inputOf("test/fixtures/consumers/blueprint/release.request.json", blueprintModules[1]),
	(input) => freshRequest("test/fixtures/consumers/blueprint/release.request.json", input)
)

/** QTI's module-paths request: the command line's generate request for the project, read as grizzle generate reads it. */
export const qtiModulePathsRequest = Effect.gen(function* () {
	const path = yield* Path.Path
	const project = path.join(repoRoot, "test/fixtures/consumers/qti")
	const loaded = yield* loadProject(path.join(project, "grizzle.config.ts"))
	const installations = yield* installationsOf(loaded)
	const installed = yield* installedOf(loaded, installations)
	const line = requestLine({ kind: "generate", installations: installed })
	return { path: "test/fixtures/consumers/qti/module-paths.request.jsonl", text: `${line}\n` }
})

/**
 * The description text the TypeScript writer writes for a schema module the Idris API has a counterpart of
 * (compiler/test/edsl/src/Counterpart), committed at compiler/test/edsl/counterparts/<name>.desc.json, which
 * compiler/test/edsl/counterparts.sh holds the Idris API's text to.
 */
export const counterpart = (
	name: string,
	module: string,
	ns: Readonly<Record<string, unknown>>
): Effect.Effect<Written, WriterRefused> => {
	const path = `compiler/test/edsl/counterparts/${name}.desc.json`
	return Effect.flatMap(inputOf(path, exportsOf(module, ns)), (input) => {
		const written = canonical(descShape, input.description, "$")
		return written.kind === "text"
			? Effect.succeed({ path, text: written.text })
			: Effect.fail(new WriterRefused({ fixture: path, detail: written.refusal.message }))
	})
}

/**
 * The reviewer door's SQL tool fixture (test/pg/sqltool/review.schema.ts) as the compile input grizzle-ddl-sqltool
 * prints the DDL of: compiler/ddl/test/sqltool/review.desc.
 */
export const sqlToolInput: Effect.Effect<Written, WriterRefused> = Effect.flatMap(
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
	inputOf("compiler/ddl/test/sqltool/review.desc", exportsOf("test/pg/sqltool/review.schema.ts", review)),
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	inputOf(
		"compiler/ddl/test/sqltool/review.desc",
		exportsOf("test/pg/sqltool/review.schema.ts", review)
	),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	(input) => {
		const written = encodeInput(input)
		return written.kind === "text"
			? Effect.succeed({ path: "compiler/ddl/test/sqltool/review.desc", text: written.text })
			: Effect.fail(
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
					new WriterRefused({ fixture: "compiler/ddl/test/sqltool/review.desc", detail: written.refusal.message })
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
					new WriterRefused({
						fixture: "compiler/ddl/test/sqltool/review.desc",
						detail: written.refusal.message
					})
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				)
	}
)

/** Every request fixture a writer writes. */
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
export const writtenRequests = [e2eRequest, blueprintReleaseRequest, qtiModulePathsRequest, sqlToolInput] as const
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
export const writtenRequests = [
	e2eRequest,
	blueprintReleaseRequest,
	qtiModulePathsRequest,
	sqlToolInput
] as const
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

/** Writes each fixture under the repository's root, and answers their paths. */
export const writeFixtures = (fixtures: ReadonlyArray<Written>) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		for (const f of fixtures) {
			yield* fs.writeFileString(path.join(repoRoot, f.path), f.text)
		}
		return Arr.map(fixtures, (f) => f.path)
	})
