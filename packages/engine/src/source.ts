/**
 * The source digest of the compiler this package ships beside (index.ts sourceDigest): in grizzle's tree, the compiler
 * read from compiler/ at the repository's root, whose engine the command line runs and nothing else. A packed package
 * (scripts/pack.ts) ships this module as the digest its engines were built from, stated.
 */

import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { isEngineSource, type SourceFile, sourceDigest } from "#engine/index.ts"

/** The compiler beside this package: the repository's compiler/. */
const compilerRoot = join(import.meta.dirname, "..", "..", "..", "compiler")

/**
 * The digest of the compiler this package ships beside, read now (some 260 files, about 10 ms): each package's .ipkg and
 * every file under its src/. A compiler that does not read throws, which the command line turns into its fault
 * (Effect.try in packages/cli/src/engine.ts).
 */
export const engineSource = (): string => {
	const files: Array<SourceFile> = []
	const read = (path: string): void => {
		files.push({ path, bytes: readFileSync(join(compilerRoot, path)) })
	}
	for (const pkg of readdirSync(compilerRoot, { withFileTypes: true })) {
		if (pkg.isDirectory()) {
			for (const top of readdirSync(join(compilerRoot, pkg.name), { withFileTypes: true })) {
				if (top.isFile() && isEngineSource(`${pkg.name}/${top.name}`)) {
					read(`${pkg.name}/${top.name}`)
				} else if (top.isDirectory() && top.name === "src") {
					for (const entry of readdirSync(join(compilerRoot, pkg.name, "src"), {
						recursive: true,
						withFileTypes: true
					})) {
						if (entry.isFile()) {
							const dir = entry.parentPath.slice(join(compilerRoot, pkg.name).length + 1)
							read(`${pkg.name}/${dir.split("\\").join("/")}/${entry.name}`)
						}
					}
				}
			}
		}
	}
	return sourceDigest(files)
}
