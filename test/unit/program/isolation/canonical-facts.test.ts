/**
 * Every relation grizzle stores states its facts to the borrow rules (program/isolation/input.ts relationFacts):
 * a stored canonical relation of an import (analysis/derived/canonical.ts), `__canonical_<digest>`, which no declaration
 * names, beside every relation the owned schema states. A write whose upkeep keeps such a relation writes its table, and
 * a read whose form stands in it reads its table by reference (ir/derived.ts servedDag), so the member's facts name it
 * (program/isolation/member-facts.ts extractNames, which resolves a stored derived relation's table to its name). Before,
 * the installation stated facts only of the relations its owned schema declared, so each such role failed `facts` by
 * the canonical relation, as the isolation certifier then reported it: edullm's pantry generate at qti-pie 3ab19845 (lane LEDGER-VALUECELL's repin onto bab85796)
 * reported "facts 2", __canonical_6f6bf243b1e97b31 and __canonical_948062b0814e796f, "the installation states no fact
 * of it".
 *
 * The box: the schema of test/pg/derived/canonical-grants.fixtures.ts, whose join of a place with its note is an
 * anonymous stored canonical relation the live relation Linked imports, and one role whose change member inserts a
 * place or a note, each read by the join, or a link it reads back through Linked, compiled as generate compiles it.
 *
 * Oracle: the specification: the login installs the canonical relation stored, and no fault the borrow rules give a
 * member is `facts` or names an object they read no fact of (`?...`).
 *
 * Features: each write.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { isCanonicalName } from "#compiler/analysis/derived/canonical.ts"
import { compiledMembers, factlessFaults } from "#test/support/change-login.ts"
import {
	canonicalLoginOf,
	type Write,
	writeGen
} from "#test/unit/program/isolation/canonical-facts.fixtures.ts"

/** A role whose writes keep or read a stored canonical relation of an import is proved over that relation's facts. */
export const aRoleWhoseWritesKeepOrReadAStoredCanonicalRelationIsProvedOverItsFacts =
	property.exhaust(finite(writeGen), {
		box: "one role over a stored anonymous canonical join, its change member an insert of a place or of a note the join reads, or of a link read back through the live relation that imports the join",
		needs: {},
		situations: ["a place", "a note", "a link read back through Linked"] satisfies ReadonlyArray<
			Reached<Write>
		>,
		check: (_, c: Case<Write>) => (write: Write) =>
			Effect.sync(() => {
				c.note(write)
				const login = canonicalLoginOf(write)
				assert.ok(
					Arr.some(login.artifacts.checked.derived, (d) => isCanonicalName(d.name)),
					"the join is a stored anonymous canonical relation"
				)
				assert.deepEqual(
					factlessFaults(compiledMembers(login)),
					[],
					`${write}: no fault names a relation the borrow rules read no fact of`
				)
			}),
		oracle: {
			kind: "specification",
			name: "every relation a write keeps or reads, a stored canonical relation of an import among them, stated to the borrow rules"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/isolation/input.ts",
				original: "\t\t\tisCanonicalName(d.name) ? [factsOf(d.name, derivedInserts)] : []\n",
				replacement: "\t\t\t[]\n",
				why: "The installation states the facts of its declared relations alone, as before: every write faults `facts` at the stored join, `__canonical_<digest>`, the rule over Linked's witness reading it by its name, as qti-pie's pantry generate reported two; the property fails."
			},
			{
				file: "packages/engine/src/program/isolation/member-facts.ts",
				original: "\t\tfor (const { name } of anonymousTables(world.checked)) {\n",
				replacement: "\t\tfor (const { name } of anonymousTables(world.checked).slice(0, 0)) {\n",
				why: "The extractor names no canonical relation's whole view: the link's read-back of Linked, which reads the join through the view the role is granted, fails `facts` by the view's unresolved name; the property fails."
			}
		]
	})
