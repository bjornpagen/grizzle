import { element, finite } from "@bjornpagen/testing/gen"

/** A declared directory holding a schema module, another file, a schema module of another directory or of a sibling
 * sharing its prefix, and none declared: each with the directories the rule refuses. */
const CASES = [
	{ directories: ["fixtures/qti"], files: ["fixtures/qti/a.schema.ts"], refused: [] },
	{ directories: ["fixtures/qti"], files: ["fixtures/qti/a.ts"], refused: ["fixtures/qti"] },
	{
		directories: ["fixtures/qti"],
		files: ["fixtures/other/a.schema.ts"],
		refused: ["fixtures/qti"]
	},
	{
		directories: ["fixtures/qti"],
		files: ["fixtures/qti2/a.schema.ts"],
		refused: ["fixtures/qti"]
	},
	{ directories: [], files: ["fixtures/qti/a.schema.ts"], refused: [] }
] as const

export const schemaModuleCases = finite((source) => source.draw(element(CASES)))
