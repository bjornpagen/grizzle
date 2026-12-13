/**
 * A data step holds the units it writes by their tables, never by a lock per unit key: the rule judge's borrow of a
 * stored relation's unit (physical/ddl/rules.ts judgeBorrows) takes one advisory lock per unit key its captures log,
 * each an entry of the server's one shared lock table until COMMIT, so a data step over more unit keys than the table
 * holds would be refused 53200 and, while it held them, could refuse every other session of the server. Inside a data
 * step's bracket the transaction holds every holder of a stored relation's unit ACCESS EXCLUSIVE, so no other
 * transaction writes a holder, and the captures there log no lock id: the judge's borrow takes none, and the upkeep
 * stays incremental.
 *
 * On PostgreSQL 19, over the family of data-step-recheck.fixtures.ts (Parent and Toy holders of the unit Family, Toys
 * stored over them): each case migrates one data step, a custom migration's file or a reviewer's statements at a draft's
 * data step slot, that inserts a drawn number of parents, each of a family of its own, and their toys, then records how
 * many advisory locks its transaction holds before its writes and after the judge kept them.
 *
 * Oracle: the construction restated: the step's writes take no advisory lock, whatever number of units they write, and Toys holds exactly its definition's rows once the migration committed, read by plain SQL.
 *
 * Features: a custom migration's step and a draft's.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, type Gen, int, steeredAt } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type BorrowsCase,
	borrowsCase,
	type Written
} from "#test/pg/migrate/data-step-borrows.fixtures.ts"
import { baseSubstrate, Substrate } from "#test/support/substrate/substrate.ts"

/** Where the step is written, each a feature. */
const writtens = ["custom", "draft"] as const satisfies ReadonlyArray<Written>

/** A case of `written`, over one to three hundred families. */
const caseOf =
	(written: Written): Gen<BorrowsCase> =>
	(source) => ({ written, families: source.draw(int(1, 300)) })

const caseGen: Gen<BorrowsCase> = (source) => source.draw(caseOf(source.draw(element(writtens))))

/** A data step holds the units it writes by their tables: its writes take no advisory lock, and every stored relation over them is its definition's rows. */
export const aDataStepHoldsTheUnitsItWritesByTheirTablesItsTransactionHoldsNoAdvisoryLockAndEveryStoredRelationOverThemIsItsDefinitionsRows =
	property.explore(steeredAt(caseGen, { custom: caseOf("custom"), draft: caseOf("draft") }), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: writtens satisfies ReadonlyArray<Reached<Written>>,
		budget: { floor: 2, steered: writtens.length },
		check:
			({ substrate }, c: Case<Written>) =>
			(k) =>
				Effect.gen(function* () {
					c.note(k.written)
					const seen = yield* borrowsCase(k)
					assert.equal(
						seen.borrowed,
						0,
						`the step's writes of ${String(k.families)} units take no advisory lock`
					)
					assert.ok(seen.toysEqual, "Toys holds exactly its definition's rows after the step")
				}).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "specification",
			name: "a data step's bracket holds every holder of a stored relation's unit by its table, so its captures log no lock id and the judge borrows none; Toys read against its definition by plain SQL"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original: "\t\t\t\t\t\tlocks: noLocks\n",
				replacement: "\t\t\t\t\t\tlocks: own.locks\n",
				why: "A holder's twin logs each row's lock id as its capture does: the swap trades a capture for one alike, so the judge borrows the unit of every family the step writes, an advisory lock each, held to COMMIT."
			},
			{
				file: "packages/engine/src/physical/ddl/immutable.ts",
				original: "\t\tbefore: [...lifted.map((b) => b.before), ...swapped],\n",
				replacement: "\t\tbefore: lifted.map((b) => b.before),\n",
				why: "A custom migration's data step runs under its holders' own captures, the swap only after its statements: the judge borrows each family the step writes."
			},
			{
				file: "packages/engine/src/deploy/diff/diff.ts",
				original: '\t\t\tthis.sql("structure", [swap])\n',
				replacement: "",
				why: "A draft's Structure runs its data steps under its holders' own captures, the swap only in structure.constraints after them: the judge borrows each family the reviewer's step writes."
			}
		]
	})
