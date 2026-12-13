import { dictionary } from "@bjornpagen/testing/dictionary"

/**
 * The rows a stage's COPY carries of a variant whose arms hold domain fields (stage-checks.test.ts): an arm that leaves
 * another arm's domain field NULL, an arm's domain field its domain refuses, and an arm its variant's own check refuses.
 */
export const variantRows = dictionary([
	"another arm's domain field NULL",
	"a taken arm's field its domain refuses",
	"an arm its variant's check refuses"
] as const)

/** What a session's stage stands through while migrate alters and drops the types its COPY casts to (stage-checks.test.ts). */
export const migrationTouches = dictionary(["the stage filled and committed"] as const)
