/**
 * What unit-keyed-share.test.ts reads: the resolve of relation-parameter-keys' box, compiled as a write, and the reads
 * of Doc its statements make.
 */

import { assert } from "@bjornpagen/testing/assert"
import { Array as Arr } from "effect"
import { compileWrite } from "#compiler/write/program/compile.ts"
import { succeeded } from "#test/support/assert.ts"
import { testArtifacts, testCompile, writeOver } from "#test/support/compile.ts"
import { checking } from "#test/support/policy.ts"
import { sentSources } from "#test/support/sent.ts"
import { descOf } from "#test/support/unit/write/changeset/fixtures.ts"
import {
	changeOf,
	type Drawn,
	type Feature
} from "#test/unit/analysis/isolation/relation-parameter-keys.fixtures.ts"

/**
 * The columns each read of Doc's table in the case's write seeks it by (sql/ast.ts LevelAccess `seek`, its bound
 * columns), every statement's, at any depth; a read of another access by its kind. The arbiter probes of the founding
 * insert's conflict check are no read of Doc's rows by a query, so they are not among them.
 */
const docReadsOf = (drawn: Drawn): ReadonlyArray<ReadonlyArray<string>> => {
	const { Views, change } = changeOf(drawn)
	const statements = succeeded(
		compileWrite(
			checking(Views),
			descOf(change),
			writeOver(succeeded(testArtifacts(Views, testCompile)))
		),
		"the case's write compiles"
	).artifact.statements
	return Arr.flatMap(statements, (s) =>
		Arr.flatMap(sentSources(s.bound), (source) =>
			source.kind === "read" && source.table.name === "doc"
				? [
						source.access.kind === "seek"
							? Arr.map(source.access.bound, (b) => b.column)
							: [source.access.kind]
					]
				: []
		)
	)
}

/**
 * Judges a case: the traits the resolve reads at its refs' targets, a union every reader of which keeps at the unit and
 * the target, are read at those keys alone, so every read of Doc seeks its whole key, k and p, and the one index its
 * reads ask is its key's, led by the unit's key; a read at k alone reads every document of the unit, the traits of
 * documents no ref names.
 */
export const judged = (drawn: Drawn, note: (f: Feature) => void): void => {
	const reads = docReadsOf(drawn)
	assert.ok(reads.length > 0, "the resolve reads the traits' documents")
	for (const columns of reads) {
		assert.ok(
			Arr.contains(columns, "k") && Arr.contains(columns, "p"),
			`${drawn.form}, ${drawn.readers}, ${drawn.holding}: a read of Doc seeks (${Arr.join(columns, ", ")}), not its whole key (k, p): it reads every document of the unit`
		)
	}
	note(`${drawn.form}, ${drawn.readers}, ${drawn.holding}`)
}
