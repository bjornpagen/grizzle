import { Array as Arr, Effect, FileSystem, Path, String as Str } from "effect"
import { jsonText } from "#compiler/core/trusted.ts"
import { servedDirectory } from "#compiler/served/forms.ts"
import { configName, workspace } from "#test/support/pg/cli/support.ts"
import { compiled } from "#test/support/types/batch/compiler.ts"
import { login, schemaDir } from "#test/unit/cli/served.fixtures.ts"

/**
 * How a program's compiler options resolve modules, JSON modules resolved in both: as Node does (the repository's own,
 * `nodenext`), or as a bundler does (`preserve`, `bundler`), as an application that a bundler builds states them.
 */
type ModuleReading = "Node's resolution" | "a bundler's resolution"

/** The cells of moduleReadings, minted as a dictionary in its door (served-types.dictionary.ts). */
export const moduleReadingItems: readonly [ModuleReading, ...ReadonlyArray<ModuleReading>] = [
	"Node's resolution",
	"a bundler's resolution"
]

/**
 * The compiler options of a reading, beside the toolchain's shared base (vendor/toolchain/packages/devtools/
 * tsconfig.base.json), the one every consumer's configuration extends, its Effect diagnostics among them.
 */
const moduleOptions = (reading: ModuleReading): Readonly<Record<string, string>> => {
	switch (reading) {
		case "Node's resolution":
			return { module: "nodenext", moduleResolution: "nodenext" }
		case "a bundler's resolution":
			return { module: "preserve", moduleResolution: "bundler" }
	}
}

/** A login file of the served directory, by its extension after the login's name. */
export const servedEntry = (extension: string): string =>
	`${schemaDir}/${servedDirectory}/${login}${extension}`

/**
 * The program an application is, a consumer's checkout holding its configuration file and the served directory of the
 * first draft at `base`, copied whole, `app.ts` alone importing the login's served module as an application does, under
 * the toolchain's shared base and `reading`, run by the repository's compiler with `args` in the checkout `app`. The
 * configuration file default-exports the served shop's configuration (served.fixtures.ts config), the module the
 * served module imports its type from.
 */
const application = (
	root: string,
	base: string,
	reading: ModuleReading,
	args: ReadonlyArray<string>
) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		const scratch = yield* workspace("served-types")
		const app = yield* fs.realPath(scratch)
		const served = `${schemaDir}/${servedDirectory}`
		yield* fs.makeDirectory(path.join(app, served), { recursive: true })
		yield* fs.copy(path.join(base, served), path.join(app, served))
		yield* fs.writeFileString(
			path.join(app, configName),
			`export { config as default } from ${jsonText(path.join(root, "test/unit/cli/served.fixtures.ts"))}\n`
		)
		yield* fs.writeFileString(path.join(app, "package.json"), '{ "type": "module" }\n')
		yield* fs.writeFileString(
			path.join(app, "app.ts"),
			`import Served from ${jsonText(`./${servedEntry(".ts")}`)}\n\nexport const name: string = Served.name\n`
		)
		yield* fs.writeFileString(
			path.join(app, "tsconfig.json"),
			`${jsonText({
				extends: path.join(root, "vendor/toolchain/packages/devtools/tsconfig.base.json"),
				compilerOptions: { types: [], ...moduleOptions(reading) },
				files: ["app.ts"]
			})}\n`
		)
		const ran = yield* compiled(root, app, [...args, "-p", "tsconfig.json"])
		return { app, ran }
	})

/**
 * The files of the application's program (application): the paths tsgo lists for it (--listFilesOnly), each relative
 * to the consumer's checkout, none of the compiler's own libraries nor any outside the checkout.
 */
export const applicationFiles = (root: string, base: string, reading: ModuleReading) =>
	Effect.map(application(root, base, reading, ["--listFilesOnly"]), ({ app, ran }) =>
		Arr.flatMap(Str.split("\n")(ran.stdout), (line) =>
			Str.startsWith(`${app}/`)(line) ? [Str.slice(app.length + 1)(line)] : []
		)
	)

/**
 * The diagnostics of the application's typecheck (application) under the shared base, Effect's included, that name a
 * file grizzle generate wrote (the served directory's): a line it writes that a consumer's configuration refuses (a deep
 * import of a module the `effect` barrel exports, preferBarrelImport) is one here as it is one for the consumer. The
 * configuration's own modules are the consumer's code, held to its own configuration, so their diagnostics are not
 * the generator's.
 */
export const generatedDiagnostics = (root: string, base: string, reading: ModuleReading) =>
	Effect.map(application(root, base, reading, ["--pretty", "false"]), ({ ran }) =>
		Arr.filter(
			Str.split("\n")(`${ran.stdout}${ran.stderr}`),
			Str.startsWith(`${schemaDir}/${servedDirectory}/`)
		)
	)
