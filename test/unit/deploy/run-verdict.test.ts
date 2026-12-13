/**
 * A schema's apply's one verdict line (deploy/ledger/compat.ts runVerdictText), with no database: nothing to apply, or
 * one to three folders each of a compatible or a breaking file, the first breaking one anywhere among them.
 *
 * The oracle is the specification: exactly one line, never empty, ending COMPATIBLE where no folder breaks, and naming
 * BREAKING at the first breaking folder's file and statement where one does.
 *
 * Features: nothing to apply, compatible folders, a breaking folder.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite, type Gen, int } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, String as Str } from "effect"
import {
	nothingCatalogued,
	type RunVerdict,
	runStep,
	runVerdictText
} from "#compiler/deploy/ledger/compat.ts"

type Feature = "nothing to apply" | "compatible folders" | "a breaking folder"

interface VerdictCase {
	readonly folders: number
	readonly breakingAt: number
}

const caseGen: Gen<VerdictCase> = (s) => ({
	folders: s.draw(int(0, 3)),
	breakingAt: s.draw(element([-1, 0, 1, 2] as const))
})

const compatibleFile = {
	name: "02-indexes.sql",
	standing: { mode: "transaction" },
	statements: ['CREATE INDEX "ix" ON "s"."t" (a)']
} as const
const breakingFile = {
	name: "03-structure.sql",
	standing: { mode: "transaction" },
	statements: ['ALTER TABLE "s"."t" ADD COLUMN b int4']
} as const

const judge = (c: VerdictCase, note: (f: Feature) => void): void => {
	const folders = Array.from({ length: c.folders }, (_, i) => ({
		name: `${i + 2}_step`,
		completed: 0,
		files: i === c.breakingAt ? [compatibleFile, breakingFile] : [compatibleFile]
	}))
	const verdict: RunVerdict =
		c.folders === 0
			? { kind: "none", at: "aa" }
			: { kind: "folders", count: c.folders, from: "aa", to: "bb", step: runStep(folders, nothingCatalogued("s")) }
	const line = runVerdictText("Shop", verdict)
	assert.ok(!Str.includes("\n")(line) && line.length > 0, "one line")
	const breaks = c.folders > 0 && c.breakingAt >= 0 && c.breakingAt < c.folders
	if (breaks) {
		assert.ok(
			Str.includes(`BREAKING at ${c.breakingAt + 2}_step/03-structure.sql statement 1 (existing`)(
				line
			),
			line
		)
		note("a breaking folder")
	} else {
		assert.ok(Str.endsWith(": COMPATIBLE")(line), line)
		note(c.folders === 0 ? "nothing to apply" : "compatible folders")
	}
}

/** Every apply's shape prints exactly one line, COMPATIBLE or BREAKING at its first breaking statement. */
export const everyApplyStatesOneVerdictLine = property.exhaust(finite(caseGen), {
	box: "nothing to apply, or one to three folders, the first breaking one at any place or none",
	needs: {},
	situations: [
		"nothing to apply",
		"compatible folders",
		"a breaking folder"
	] satisfies ReadonlyArray<Reached<Feature>>,
	check: (_, c: Case<Feature>) => (x) => Effect.sync(() => judge(x, c.note)),
	oracle: {
		kind: "specification",
		name: "one line, ending COMPATIBLE, or BREAKING at the first breaking statement"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/deploy/ledger/compat.ts",
			original: "\t\t\treturn { ...step, folder: folder.name }\n",
			replacement: '\t\t\treturn { kind: "compatible" }\n',
			why: "A breaking folder's step is read as compatible: the line ends COMPATIBLE over a folder that breaks an earlier snapshot's statements."
		}
	]
})
