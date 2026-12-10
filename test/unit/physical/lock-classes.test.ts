/**
 * A lock kind's class is its identity across an installation's history (core/certificate.ts LockClasses,
 * analysis/isolation/borrows.ts lockClasses): append-only, recorded with the installation and drafted from the one
 * before it, so adding, dropping or reordering a unit or a relation moves no lock id another kind's capture computes
 * (write/borrow/lock.ts classPrefix), and acquisition order (LockOrder `ranked`) is a fact of its own, read by no id.
 *
 * A history (lock-classes.fixtures.ts Step) of two to five schemas, each step's judge keeping some of the units UB,
 * UD and UF, so a judged table may come and go, each holding a table whose rows a stored tally counts, so the judge borrows the unit at every key a write
 * names and the table's captures compute its lock's id; each step declares beside them some of the units UA, UC, UE
 * and UG, which no stored relation reads, and some of the plain relations PA, PC, PE and PG, each a derived unit's
 * kind, so a kind sorts before, among and after the judged ones; each step installed under the classes the step before
 * it left, as `grizzle generate` drafts it from the committed snapshot (deploy/snapshot/build.ts historyOf).
 *
 * Oracle: specification, a migration rewrites only what changed: between two steps every kind both hold keeps its
 * class, a kind new to the installation takes a class past every class minted before, and every capture and netting
 * function both install, of a table whose definition is one in both, prints the same text: a judged table's tag is its
 * own (core/identity.ts judgeTagOf), so adding one rewrites none of another's.
 *
 * Features: a kind added before a held one by name, one dropped before a held one by name, a held kind whose rank
 * moved, a kind dropped and declared again, which takes a class of its own again, and a judged table added before a
 * held one by name.
 */

import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type ClassReached,
	classesKept,
	historyGen
} from "#test/unit/physical/lock-classes.fixtures.ts"

/** A lock kind keeps its class across every step of an installation's history, and no capture of a table that did not change prints otherwise. */
export const aLockKindKeepsItsClassAcrossAnInstallationsHistoryAndNoCaptureOfAnUnchangedTablePrintsOtherwise =
	property.explore(historyGen, {
		needs: {},
		situations: [
			"a kind added before a held one by name",
			"a kind dropped before a held one by name",
			"a held kind whose rank moved",
			"a kind dropped and declared again",
			"a judged table added before a held one by name"
		] satisfies ReadonlyArray<Reached<ClassReached>>,
		check: (_, c: Case<ClassReached>) => (history) =>
			Effect.sync(() => classesKept(history, c.note)),
		oracle: {
			kind: "specification",
			name: "a migration rewrites only what changed: a kind keeps its class, a new one takes the next, and an unchanged table's captures and nettings print as they did"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\tconst drafted = rosterCodes(history, new Map(), {\n",
				replacement: "\tconst drafted = rosterCodes([], new Map(), {\n",
				why: "Classes are drafted afresh by name at every compile: a kind added before a held one by name moves the held kind's class, and every capture of its tables prints another lock id, the churn metis's STANDARDS migration showed."
			},
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original:
					"\tconst tagOf = new Map(tables.map((t) => [t.relation.name, judgeTagOf(t.relation.name)] as const))\n",
				replacement:
					"\tconst tagOf = new Map(\n\t\ttables\n\t\t\t.map((t) => t.relation.name)\n\t\t\t.toSorted(compareStrings)\n\t\t\t.map((name, at) => [name, at] as const)\n\t)\n",
				why: "A judged table's tag is its ordinal among the judged tables by name: a judged table added before a held one by name moves the held one's tag, and every capture and netting of it prints another setting name, the churn qti-pie's migrations showed (2,832 functions rewritten for one table added); the property fails."
			}
		]
	})
