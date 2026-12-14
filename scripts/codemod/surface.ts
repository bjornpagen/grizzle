/** Next's API as the codemod reads it: whether `@bjornpagen/grizzle-schema` exports a path (`["str", "matching"]`). */

import * as next from "@bjornpagen/grizzle-schema"
import type { Surface } from "#scripts/codemod/rewrite.ts"

/** Each member of the path an own property of the one before it, from the package's exports. */
export const nextSurface: Surface = (path) => {
	let at: unknown = next
	for (const name of path) {
		if (typeof at !== "object" || at === null || !Object.hasOwn(at, name)) {
			return false
		}
		at = Reflect.get(at, name)
	}
	return true
}
