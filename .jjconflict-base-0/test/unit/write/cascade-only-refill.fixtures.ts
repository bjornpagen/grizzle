/**
 * What the property of cascade-only-refill.test.ts reads: its schema, its box, and a case's ChangeSet as the write
 * compiler compiles it.
 */

import { defined } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { changeSetOver as ChangeSet } from "#compiler/write/changeset/value.ts"
import { compileWrite } from "#compiler/write/program/compile.ts"
import { succeeded } from "#test/support/assert.ts"
import { writeOver, testArtifacts, testCompile } from "#test/support/compile.ts"
import { buildFill, noGeneration, relationName } from "#test/support/families/fill.ts"
import { checking } from "#test/support/policy.ts"
import { descOf } from "#test/support/unit/write/changeset/fixtures.ts"

/** Where the cascade's stratum stands: the ChangeSet's only one, or after a stratum inserting R0's rows. */
export type Feature = "the first stratum" | "a later stratum"

export const featureGen: Gen<Feature> = element<Feature>(["the first stratum", "a later stratum"])

/**
 * R0, R1 and R2, each mutable: R1 a member of R0's ordered family, copying R0's `v` (c0) along its owner axis, and R2 a
 * counted member of R1, copying R1's c0 (c1) along its own. A put of R0 changes v, which the axes cascade into R1's c0
 * and on into R2's c1, a copy no family value reads: no family is refilled.
 */
const built = buildFill({
	relations: [
		{ generated: noGeneration, mutable: true },
		{ generated: noGeneration, mutable: true },
		{ generated: noGeneration, mutable: true }
	],
	families: [
		{ kind: "ordered", owner: 0, member: 1, fold: "none" },
		{ kind: "counted", owner: 1, member: 2, fold: "none" }
	],
	copies: [
		{ family: 0, axis: "owner", source: { kind: "caller" } },
		{ family: 1, axis: "owner", source: { kind: "copy", copy: 0 } }
	],
	steps: []
})

const Cascade = built.rename("cascade_only_refill")

const relationAt = (r: number) =>
	defined(built.relations[relationName(r)], `the box's relation ${relationName(r)}`)

/**
 * The case's ChangeSet, its cascade's stratum a put of R0 beside a delete of R2, so the cascade passes into the copy of
 * a member the stratum deletes, and no family's value reads it; in a later stratum after an insert of R0.
 */
const changeSetOf = (feature: Feature) => {
	const empty = ChangeSet.empty(Cascade)
	const cascade = empty.put(relationAt(0), []).delete(relationAt(2), [])
	switch (feature) {
		case "the first stratum":
			return cascade
		case "a later stratum":
			return ChangeSet.sequence(empty.insert(relationAt(0), []), cascade)
	}
}

const artifacts = succeeded(testArtifacts(Cascade, testCompile), "the box's schema compiles")

/** The case's ChangeSet as the write compiler compiles it, or its refusal. */
export const compiledOf = (feature: Feature) =>
	compileWrite(checking(Cascade), descOf(changeSetOf(feature)), writeOver(artifacts))
