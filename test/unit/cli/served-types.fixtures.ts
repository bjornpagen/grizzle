import { Array as Arr, Effect, FileSystem, Path, String as Str } from "effect"
import { jsonText } from "#compiler/core/trusted.ts"
import { servedDirectory } from "#compiler/served/forms.ts"
import { workspace } from "#test/support/pg/cli/support.ts"
import { compiled } from "#test/support/types/batch/compiler.ts"
import { login, schemaDir } from "#test/unit/cli/served.fixtures.ts"

/** How a program's compiler options read JavaScript: not at all, as part of the program, or checked as TypeScript is. */
export type JavaScriptReading = "no JavaScript" | "JavaScript allowed" | "JavaScript checked"

/** The cells of jsReadings, minted as a dictionary in its door (served-types.dictionary.ts). */
export const jsReadingItems: readonly [JavaScriptReading, ...ReadonlyArray<JavaScriptReading>] = [
	"no JavaScript",
	"JavaScript allowed",
	"JavaScript checked"
]

/** The compiler options of a reading, beside the repository's own (tsconfig.base.json). */
const javaScriptOptions = (reading: JavaScriptReading): Readonly<Record<string, boolean>> => {
	switch (reading) {
		case "no JavaScript":
			return {}
		case "JavaScript allowed":
			return { allowJs: true }
		case "JavaScript checked":
			return { allowJs: true, checkJs: true }
	}
}

/** A login file of the served directory, by its extension after the login's name. */
export const servedEntry = (extension: string): string =>
	`${schemaDir}/${servedDirectory}/${login}${extension}`

/**
 * The files of the program an application is, `app.ts` alone importing the login's served module as an application
 * does, `served/<login>.js` of the first draft at `base`, under the repository's compiler options and `reading`: the
 * paths tsgo lists for it (--listFilesOnly), each relative to `base`'s real path, none of the compiler's own libraries.
 */
export const applicationFiles = (root: string, base: string, reading: JavaScriptReading) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		const real = yield* fs.realPath(base)
		const scratch = yield* workspace("served-types")
		const app = yield* fs.realPath(scratch)
		const module = path.relative(app, path.join(real, servedEntry(".js")))
		yield* fs.writeFileString(path.join(app, "package.json"), '{ "type": "module" }\n')
		yield* fs.writeFileString(
			path.join(app, "app.ts"),
			`import Served from ${jsonText(module)}\n\nexport const name: string = Served.name\n`
		)
		yield* fs.writeFileString(
			path.join(app, "tsconfig.json"),
			`${jsonText({
				extends: path.join(root, "tsconfig.base.json"),
				compilerOptions: { types: [], ...javaScriptOptions(reading) },
				files: ["app.ts"]
			})}\n`
		)
		const ran = yield* compiled(root, app, ["--listFilesOnly", "-p", "tsconfig.json"])
		return Arr.flatMap(Str.split("\n")(ran.stdout), (line) =>
			Str.startsWith(`${real}/`)(line) ? [Str.slice(real.length + 1)(line)] : []
		)
	})
