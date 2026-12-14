import { regex } from "arkregex"
import { Effect, FileSystem, Option, Path, Result } from "effect"
import { element, finite } from "#gen.ts"
import { configOf } from "#runner/load.ts"

/**
 * What the load property (load.test.ts) draws and writes: a test module that throws at its own top level, and one
 * importing a module whose top level throws forty calls down.
 */

/** Where a drawn module throws as it loads: at its own top level, or in what a module it imports calls at its own. */
type Thrower = "own" | "imported"

/** How deep the imported module's throw is: past V8's default stack of ten frames, as a compile's is. */
const DEPTH = 40

/** The modules a case writes, by name, and the module whose top level throws, by name and line. */
export const modulesOf = (
	thrower: Thrower
): Readonly<{
	files: ReadonlyArray<readonly [string, string]>
	test: string
	at: readonly [string, number]
}> => {
	const test = "thrower.test.ts"
	switch (thrower) {
		case "own":
			return {
				files: [
					[test, 'export const before = 1\nthrow new Error("the module throws as it loads")\n']
				],
				test,
				at: [test, 2]
			}
		case "imported": {
			const support = "support.ts"
			return {
				files: [
					[
						support,
						`const down = (n: number): number => (n === 0 ? Number((undefined as unknown as { kind: string }).kind) : down(n - 1) + 1)\nexport const made = down(${String(DEPTH)})\n`
					],
					[test, `import { made } from "./${support}"\nexport const value = made\n`]
				],
				test,
				at: [support, 2]
			}
		}
	}
}

/** Every way a drawn module throws as it loads, each drawn once. */
export const throwers = finite((source) => source.draw(element(["own", "imported"] as const)))

/** A refusal's last words naming where a module threw: `, thrown as file://<directory>/<file>:<line>:<column> loaded`. */
const thrownLocation = regex(", thrown as file://.*/([^/]+):(\\d+):\\d+ loaded$")

/** Whether `message`, a refusal of a module's load, names `file` at `line` as where it threw. */
export const namesThrower = (message: string, [file, line]: readonly [string, number]): boolean => {
	const found = thrownLocation.exec(message)
	return found?.[1] === file && Number(found[2]) === line
}

/** Where a case's root installs @bjornpagen/testing from: another directory, or this runner's own package. */
export const installations = finite((source) =>
	source.draw(element(["another runner", "this runner"] as const))
)

/**
 * The refusal configOf gives the root `root` once its node_modules/@bjornpagen/testing links `installation`'s
 * directory: another directory of the case's, or this runner's package; or none where it reads a config.
 */
export const refusalIn = Effect.fn("refusalIn")(function* (
	root: string,
	installation: "another runner" | "this runner"
) {
	const fs = yield* FileSystem.FileSystem
	const paths = yield* Path.Path
	const own = yield* paths.fromFileUrl(new URL("../..", import.meta.url))
	const target = installation === "this runner" ? own : `${root}/other`
	if (installation === "another runner") {
		yield* fs.makeDirectory(target)
	}
	yield* fs.makeDirectory(`${root}/package/node_modules/@bjornpagen`, { recursive: true })
	yield* fs.symlink(target, `${root}/package/node_modules/@bjornpagen/testing`)
	const read = yield* Effect.result(configOf(`${root}/package`))
	return Result.getFailure(read).pipe(Option.map((failed) => failed.message))
})
