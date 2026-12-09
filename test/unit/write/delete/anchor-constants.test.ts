/**
 * A deletion whose member is its relation's own facts, matched by one occurrence of the relation, is anchored on that
 * occurrence (write/delete/anchor.ts deleteAnchor), whichever of the fields the match fixes by a parameter: the DELETE's
 * target plays the occurrence, so the write reads the relation once, where the exact deletion evaluates the member and
 * then compares the relation against it, a second read of every fact it deletes.
 *
 * The box, exhausted: a deletion of Item's facts matched with none of its fields fixed by a parameter, its child, or its
 * whole key, the member finding each fixed field as the parameter the match fixes it to.
 *
 * Property, per case: the program's one write is the anchored deletion, and its statement names Item's table once.
 * Oracle: specification, the anchor's rule. Kill: a head field the match fixes left unanchored, as before: the fixed
 * cases take the exact deletion's second read.
 *
 * Features: each fixed shape.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import { changeSetDesc } from "#compiler/write/changeset/value.ts"
import { compileWrite } from "#compiler/write/program/compile.ts"
import { succeeded } from "#test/support/assert.ts"
import { writeOver, testArtifacts, testCompile } from "#test/support/compile.ts"
import { checking } from "#test/support/policy.ts"
import {
	Anchored,
	changeOf,
	type Fixed,
	fixedGen
} from "#test/unit/write/delete/anchor-constants.fixtures.ts"

const checked = checking(Anchored)
const artifacts = succeeded(testArtifacts(Anchored, testCompile))

/** A deletion of its relation's own matched facts is anchored and reads the relation once, whichever fields its match fixes. */
export const aDeletionOfItsRelationsOwnMatchedFactsIsAnchoredAndReadsTheRelationOnceWhicheverFieldsItsMatchFixes =
	property.exhaust(finite(fixedGen), {
		needs: {},
		situations: ["none", "child", "key"] satisfies ReadonlyArray<Fixed>,
		check: (_, k: Case<Fixed>) => (fixed) =>
			Effect.sync(() => {
				k.note(fixed)
				const program = succeeded(
					compileWrite(
						checked,
						defined(changeSetDesc(changeOf(fixed)), "a ChangeSet"),
						writeOver(artifacts)
					)
				)
				const ops = Arr.flatMap(program.plan.steps, (step) =>
					step.kind === "write"
						? [step.op]
						: step.kind === "single"
							? Arr.map(step.writes, (w) => w.op)
							: []
				)
				assert.deepEqual(ops, ["anchoredDelete"], `a deletion with ${fixed} fixed is anchored`)
				const texts = Arr.flatMap(program.artifact.statements, (s) =>
					s.step.kind === "write" || s.step.kind === "single" ? [String(s.spec.sql)] : []
				)
				assert.ok(texts.length === 1, `one write statement, not ${texts.length}`)
				assert.equal(
					Arr.fromIterable(Str.matchAll(/"item"/g)(defined(texts[0], "the statement"))).length,
					1,
					`the deletion names Item's table once: ${texts[0]}`
				)
			}),
		box: "a deletion of Item's facts with none, its child or its key fixed by a parameter",
		oracle: {
			kind: "specification",
			name: "the anchor's rule: a head field is the occurrence's variable or the constant it fixes"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/delete/anchor.ts",
				original:
					'\t\t\tcase "value":\n\t\t\t\treturn occurrence.constants.some((c) => c.column === f && sameValue(c.expr, read.expr))\n',
				replacement: '\t\t\tcase "value":\n\t\t\t\treturn false\n',
				why: "A head field the match fixes by a parameter is no anchor, as before: the deletion of one child's items, or of one item, evaluates the member and compares Item against it, reading Item twice."
			}
		]
	})
