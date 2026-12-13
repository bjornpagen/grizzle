import { dictionary } from "@bjornpagen/testing/dictionary"

/**
 * Where a served Db's seal finds its function (crossing-sessions.test.ts): in an internals schema that stands, under the
 * name a former layout gave it (`__` and this layout's name), so the installation is not yet migrated to this layout; or
 * under neither that name nor this layout's, so the installation is migrated past it.
 */
export const sealLayouts = dictionary(["a former layout's seal", "no seal"] as const)

/**
 * The data step of a custom migration a cutover drafted (crossing-sessions.test.ts), replayed by this grizzle on a fresh
 * installation before the crossing: one that deletes a parent's last child, breaking a rule only the re-check judges,
 * or one that deletes the family whole, keeping it.
 */
export const replayedSteps = dictionary([
	"a step that deletes a parent's last child",
	"a step that deletes a family whole"
] as const)
