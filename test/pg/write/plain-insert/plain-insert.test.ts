/**
 * An insert into a relation under a unit is a plain INSERT, never a speculative one, on PostgreSQL 19
 * (write/insert/statement.ts Arbitration): every insertion borrows the unit exclusively at the key before its first
 * statement, so the statement's snapshot holds every row a served writer committed there, and the INSERT, proposing no
 * request a visible row holds the key of (Proposal `unstored`), needs no ON CONFLICT: one heap INSERT record per new
 * row, no pre-check of the arbiter index and no HEAP_CONFIRM (nodeModifyTable.c ExecInsert, heapam.c
 * heap_finish_speculative), where ON CONFLICT DO SELECT wrote both for every row. A relation under no unit keeps ON
 * CONFLICT DO SELECT, its inserters racing at its key with no borrow, the first holding it met on the first try.
 *
 * The budget, per case: into Note (under the unit Child) no ON CONFLICT among the statements and no HEAP_CONFIRM at its
 * table, one heap INSERT record per new row, and no join reading the INSERT's RETURNING (each row it returns is one it
 * inserted, so its verdict reads it alone); into Tag (under no unit) one ON CONFLICT and one CONFIRM per new row, and one
 * join of its RETURNING with its requests, which classes each met row; each read as stored (pg_walinspect, the records
 * whose block reference names the table's relfilenode) or off the statements' text, never a clock.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type PlainFeature,
	plainGen,
	runPlain
} from "#test/pg/write/plain-insert/plain-insert.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** An insert into a relation under a unit is plain: no ON CONFLICT and no HEAP_CONFIRM per row. */
export const anInsertIntoARelationUnderAUnitIsAPlainInsertWritingNoHeapConfirmPerRow =
	property.exhaust(finite(plainGen), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: [
			"an insert into Note of new rows beside none",
			"an insert into Note of new rows beside repeats",
			"an insert into Tag of new rows beside none",
			"an insert into Tag of new rows beside repeats"
		] satisfies ReadonlyArray<Reached<PlainFeature>>,
		check:
			({ substrate }, c: Case<PlainFeature>) =>
			(drawn) =>
				Effect.provideServiceEffect(
					runPlain(drawn, (f) => c.note(f)),
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				),
		oracle: {
			kind: "universal",
			name: "a structural budget: no ON CONFLICT and no HEAP_CONFIRM at a unit's relation, one heap INSERT record per new row; ON CONFLICT DO SELECT and one CONFIRM per new row under no unit"
		},
		box: "an insert of one or 16 new rows into a relation under a unit or under none, beside no stored row or four repeated",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/insert/statement.ts",
				original:
					'\trelation.unit.length > 0 || relation.primary.kind === "range" ? "plain" : "speculative"\n',
				replacement: '\trelation.primary.kind === "range" ? "plain" : "speculative"\n',
				why: "Every scalar-key insert speculative again, as before: ON CONFLICT DO SELECT and a HEAP_CONFIRM for every row inserted under a unit, whose borrow already holds off every served writer at the key."
			},
			{
				file: "packages/engine/src/write/insert/protocol.ts",
				original: "\t\t\t\t\t\t\t[cteRef(r2)],\n\t\t\t\t\t\t\t[]\n",
				replacement:
					"\t\t\t\t\t\t\t[join(cteRef(r2), cteRef(r1), and(mapNonEmpty(pk, (f) => same(f, inCol(f), col(r2, retCol(f))))))],\n\t\t\t\t\t\t\t[]\n",
				why: "A plain INSERT's verdict joins every row it returned to its request again, as before: a hash of the call's requests per relation for a class every returned row already has, inserted."
			}
		]
	})
