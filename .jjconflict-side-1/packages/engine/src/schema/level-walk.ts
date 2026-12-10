/**
 * The walks of a level's content over the levels it is over (schema/levels.ts SchemaContent `bases`), apart from the
 * content's own module, which owns a schema and is read by ownership: every reader of a content's levels reads them by
 * these, each level once.
 */
import type { SchemaContent } from "#compiler/schema/levels.ts"

/**
 * Every level `bases` reach, each once however many paths reach it, a level's bases after it: the walk every reader of
 * a content's levels reads them by, linear in the levels, never in the paths to them.
 */
export const levelsUnder = (bases: ReadonlyArray<SchemaContent>): ReadonlyArray<SchemaContent> => {
	const seen = new Set<SchemaContent>()
	const out: Array<SchemaContent> = []
	const visit = (level: SchemaContent): void => {
		if (seen.has(level)) {
			return
		}
		seen.add(level)
		out.push(level)
		for (const b of level.bases) {
			visit(b)
		}
	}
	for (const b of bases) {
		visit(b)
	}
	return out
}

/** Every level of `content`: itself, then every level its bases reach (levelsUnder). */
export const levelsOfContent = (content: SchemaContent): ReadonlyArray<SchemaContent> => [
	content,
	...levelsUnder(content.bases).filter((l) => l !== content)
]
