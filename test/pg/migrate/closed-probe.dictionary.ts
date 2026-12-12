import { dictionary } from "@bjornpagen/testing/dictionary"

/**
 * Each way a draft meets a transient probe of a foreign key into a closed relation (deploy/diff/diff.ts
 * transientProbes): a data step a reviewer writes a statement at, the same draft as drafted, and a draft with no data
 * step. The draft's kinds of data step, never cases a person chose.
 */
export const probeCases = dictionary([
	"a reviewer's statement deletes unreferenced parents",
	"the draft as drafted",
	"a draft with no data step"
] as const)
