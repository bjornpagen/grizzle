/**
 * The one door every file the codemod writes, creates or deletes goes through: an output tree the run names
 * (`--out <dir>`, each given once), never anything else. A path is judged by where it truly lands: its nearest existing
 * ancestor's real path (symlinks followed) and the segments below it, so a link out of the tree (a root's node_modules,
 * linked to another workspace's and to pnpm's store, whose files other repositories share by hard link) is refused,
 * as is any path under a node_modules. A refused write throws, so the run fails and writes nothing more.
 */

import { existsSync, mkdirSync, realpathSync, rmSync, writeFileSync } from "node:fs"
import { dirname, join, relative, resolve, sep } from "node:path"

/** The run's writes, each within its output trees. */
export interface Outputs {
	readonly write: (file: string, text: string) => void
	readonly makeDirectory: (dir: string) => void
	readonly remove: (file: string) => void
}

/** Where `path` truly lands: its nearest existing ancestor's real path and the segments below that ancestor. */
const landing = (path: string): string => {
	const below: Array<string> = []
	let at = resolve(path)
	while (!existsSync(at)) {
		below.unshift(at.slice(dirname(at).length + 1))
		at = dirname(at)
	}
	return below.reduce((landed, segment) => join(landed, segment), realpathSync(at))
}

/** Whether `path` lands inside one of `roots` (each a real path) and under no node_modules. */
const inside = (roots: ReadonlyArray<string>, path: string): boolean => {
	const landed = landing(path)
	return (
		!landed.split(sep).includes("node_modules") &&
		roots.some((root) => {
			const r = relative(root, landed)
			return r === "" || (!r.startsWith("..") && !r.startsWith(sep))
		})
	)
}

/** The writes a run may make: within `roots` (directories that exist), each refused elsewhere. */
export const outputsUnder = (roots: ReadonlyArray<string>): Outputs => {
	const real = roots.map((r) => realpathSync(resolve(r)))
	const checked = (path: string): string => {
		if (!inside(real, path)) {
			throw new Error(
				`codemod: refused a write to ${path}, outside the run's output trees (${roots.join(", ")})`
			)
		}
		return path
	}
	return {
		write: (file, text) => writeFileSync(checked(file), text),
		makeDirectory: (dir) => mkdirSync(checked(dir), { recursive: true }),
		remove: (file) => rmSync(checked(file), { force: true })
	}
}
