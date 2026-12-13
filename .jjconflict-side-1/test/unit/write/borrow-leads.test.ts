/**
 * A write's borrows lead every statement that reads a stored row (write/program/compile.ts borrowsLead): ahead of a
 * flight's last borrow statement stand only borrows and the carriers around the strata, each a member slot's facts
 * staged from the call's own arrays (write/program/slot-carriers.ts), so no statement reads a unit's rows before the
 * borrow that holds the unit, which another call could change under READ COMMITTED before this call's lock is held.
 * Lane GROUP-BORROW's bound-once under unit Box sent [carrier, borrow, single], its carrier a member slot's facts the
 * borrow and the single both read, the call's own input: no stored read ahead of the lock, and the order the compile now
 * proves of every flight.
 *
 * The box, exhausted: Item, Mark and Log (box, id) under unit Box(box); the call marks the ids its caller draws, a
 * member slot's facts, or `target`, bound to the items of the call's box no mark holds; and logs `target` nowhere,
 * beside its marks, or in a second stratum after them, which carries `target` into a carrier its stratum fills.
 *
 * Property, per case: the write compiles; its flight holds a borrow; no statement but a borrow ahead of the last
 * borrow names a stored relation, and every one there is a borrow or a carrier around the strata. Oracle: specification, a borrow
 * holds its unit before any read of the unit's rows. Kill: the borrow statements placed after the statements they
 * hold, so the call reads and writes the box before it takes Box.
 *
 * Features: each way of marking and logging; a carried binding.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option } from "effect"
import type { ObjectName } from "#compiler/sql/ast.ts"
import { identityHooks, transformStatement } from "#compiler/sql/transform.ts"
import { changeSetDesc } from "#compiler/write/changeset/value.ts"
import type { ArtifactStatement } from "#compiler/write/program/artifact.ts"
import { compileWrite } from "#compiler/write/program/compile.ts"
import { succeeded } from "#test/support/assert.ts"
import { testArtifacts, testCompile, writeOver } from "#test/support/compile.ts"
import { checking } from "#test/support/policy.ts"
import { Boxed, changeOf, type LeadCase, leadGen } from "#test/unit/write/borrow-leads.fixtures.ts"

type Feature = `marks ${LeadCase["marked"]}` | `logs ${LeadCase["logged"]}` | "a carried binding"

const checked = checking(Boxed)
const artifacts = succeeded(testArtifacts(Boxed, testCompile))

/** The stored relations a statement names, read or written, anywhere in it. */
const relationsNamed = (statement: ArtifactStatement): ReadonlyArray<ObjectName> => {
	const named: Array<ObjectName> = []
	transformStatement(statement.ast, {
		...identityHooks,
		objectName: (name, namespace) => {
			if (namespace === "relation") {
				named.push(name)
			}
			return name
		}
	})
	return named
}

/** A write's borrows lead every statement of its flight that reads a stored row. */
export const aWritesBorrowsLeadEveryStatementOfItsFlightThatReadsAStoredRow = property.exhaust(
	finite(leadGen),
	{
		needs: {},
		situations: [
			"marks the drawn ids",
			"marks the target",
			"logs nowhere",
			"logs in the first stratum",
			"logs in a second stratum",
			"a carried binding"
		] satisfies ReadonlyArray<Feature>,
		check: (_, k: Case<Feature>) => (c) =>
			Effect.sync(() => {
				k.note(`marks ${c.marked}`)
				k.note(`logs ${c.logged}`)
				const program = succeeded(
					compileWrite(
						checked,
						defined(changeSetDesc(changeOf(c)), "a ChangeSet"),
						writeOver(artifacts)
					),
					"the write compiles"
				)
				const statements = program.artifact.statements
				const last = Option.getOrElse(
					Arr.findLastIndex(statements, (s) => s.step.kind === "borrow"),
					() => assert.fail("the write borrows Box")
				)
				const ahead = Arr.take(statements, last)
				assert.deepEqual(
					Arr.flatMap(
						Arr.filter(ahead, (s) => s.step.kind !== "borrow"),
						relationsNamed
					),
					[],
					"no statement but a borrow ahead of the last borrow names a stored relation"
				)
				assert.ok(
					Arr.every(
						ahead,
						(s) =>
							s.step.kind === "borrow" ||
							(s.step.kind === "carrier" && s.step.scope.kind === "around")
					),
					"ahead of the last borrow stand only borrows and carriers around the strata"
				)
				if (program.plan.bound.size > 0) {
					k.note("a carried binding")
				}
			}),
		box: "Item, Mark and Log under unit Box; the drawn ids or the target marked, the target logged nowhere, beside the marks or after them",
		oracle: {
			kind: "specification",
			name: "a borrow holds its unit before any statement reads the unit's rows (docs/errors-and-concurrency.md, READ COMMITTED writes)"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/program/compile.ts",
				original: "\treturn [...own, ...placed]\n",
				replacement: "\treturn [...placed, ...own]\n",
				why: "The borrows placed after the statements they hold: the call reads the box's items and marks, and writes its marks, before it takes Box, so another call's mark may land between the read and the lock."
			}
		]
	}
)
