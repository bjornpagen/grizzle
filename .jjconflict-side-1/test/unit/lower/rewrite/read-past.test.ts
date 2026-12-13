/**
 * A rewrite that places a new cell over a region is refused where a correlated source of the region is read past it too
 * (lower/optimize/demand/editor.ts DagEditor above): the DAG shares one node between a region's correlated source and a
 * sub-read of another reader of the region where `r.not` refuses the very sub-read the region matches, bound at the same
 * variable, and the anti-join over the region binds the region's column where that sub-read reads it. A new cell over the
 * region takes the anti-join, and the shared node, which stays with the region, then reads the region's column where no
 * node of the anti-join's path binds it (NAME-CLASH-BOOL: the existence rewrite left it so, and only the lowering, after
 * every later pass, refused the query). Each rewrite that places a cell over a region asks the editor first: the
 * existence rewrite's semi-join (existence/index.ts), a closed membership's filter (closed/index.ts), and a fused chain's
 * predicates (fuse/index.ts); each takes its candidate out of the region exactly where the correlated sub-read is read in
 * the region alone or past it alone.
 *
 * Oracle: the editor's rule as a specification over the exhausted box, the candidate taken out of its region exactly
 * where no correlated source of the region is read past it, each pass's DAG valid where it hands it on
 * (oracle/dag-validate.ts validatedAfter), and the query's whole compile, the lowering included, agreeing.
 *
 * Features: each candidate taken out and kept.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { succeeded } from "#test/support/assert.ts"
import { compileTemplate, testCompile } from "#test/support/compile.ts"
import {
	type Candidate,
	readPast,
	ruleOf,
	rulesFired,
	shapes
} from "#test/unit/lower/rewrite/read-past.fixtures.ts"

/** What a case reaches: its candidate taken out of its region, or kept in it. */
type Feature = `${Candidate} taken out` | `${Candidate} kept in its region`

/** A rewrite that places a new cell over a region is refused where a correlated source of the region is read past it too. */
export const aRewriteThatPlacesANewCellOverARegionIsRefusedWhereACorrelatedSourceOfTheRegionIsReadPastItToo =
	property.exhaust(finite(shapes), {
		needs: {},
		situations: [
			"an existence-only occurrence taken out",
			"an existence-only occurrence kept in its region",
			"a closed membership taken out",
			"a closed membership kept in its region",
			"a filtered chain taken out",
			"a filtered chain kept in its region"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check:
			(_, c: Case<Feature>) =>
			([candidate, sharing]) =>
				Effect.sync(() => {
					const read = readPast(candidate, sharing)
					const rule = ruleOf[candidate]
					const out = sharing !== "in the region and past it"
					c.note(out ? `${candidate} taken out` : `${candidate} kept in its region`)
					assert.equal(
						Arr.contains(rulesFired(read), rule),
						out,
						`${candidate}, the sub-read ${sharing}: ${rule} ${out ? "fires" : "is refused"} pass by pass`
					)
					const template = succeeded(
						compileTemplate(read, undefined, testCompile),
						`${candidate}, the sub-read ${sharing}: compiles`
					)
					assert.equal(
						Arr.some(template.certificates, (x) => x.rule === rule),
						out,
						`${candidate}, the sub-read ${sharing}: ${rule} ${out ? "fires" : "is refused"} in the whole compile`
					)
				}),
		oracle: {
			kind: "specification",
			name: "the editor's rule: a cell over a region is placed exactly where no correlated source of the region is read past it; each pass's DAG valid"
		},
		box: "a row's match beside an existence-only occurrence, a closed membership or a filtered chain, atKey bound at the row's key matched in the region and refused past it, matched in it alone, or refused past it alone: 9 queries",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/optimize/demand/editor.ts",
				original: "\t\tif (this.#readPast(target, (cell) => reads.reach(cell))) {\n",
				replacement: "\t\tif (false) {\n",
				why: "The editor grants the place over every region: each candidate beside the sub-read read in the region and past it is taken out, and the place's insert finds the shared sub-read read past the region (a defect, insert's invariant)."
			},
			{
				file: "packages/engine/src/lower/optimize/demand/editor.ts",
				original: "\t\t\t\tif (!inside.has(reader)) {\n\t\t\t\t\treturn true\n",
				replacement: "\t\t\t\tif (!inside.has(reader)) {\n\t\t\t\t\treturn false\n",
				why: "No cell is ever read past its region, insert's invariant with it: each candidate is taken out, and the pass that took it out hands on a DAG whose shared sub-read reads the region's column where nothing binds it (validatedAfter names the pass)."
			},
			{
				file: "packages/engine/src/lower/optimize/demand/editor.ts",
				original: "\t\tconst inside = DagEditor.subtree(target)\n",
				replacement:
					"\t\tconst inside = DagEditor.subtree(target)\n\t\tif (inside.size > 0) {\n\t\t\treturn true\n\t\t}\n",
				why: "The editor refuses the place over every region a correlated source reads, read past it or not: each candidate beside the sub-read matched in the region alone stays in it."
			}
		]
	})
