/**
 * The insert protocol's arbitration against PostgreSQL 19 (write/insert/protocol.ts buildInsert): every served write runs
 * READ COMMITTED, arbitrates its inserts at the arbiter key, DO SELECT, and probes every other object, a family owner
 * proposing only the requested Invoices no stored row holds (write/insert/statement.ts Proposal `unstored`), since
 * PostgreSQL judges a proposed row by every CHECK before an arbiter meets its key (PostgreSQL 19 nodeModifyTable.c
 * ExecInsert). The shape is pantry's import in small: a Doc with a second declared key, and an immutable Invoice whose
 * counted family of Lines is written whole with it, the Invoice's total their CHECKed sum, both in the Billing unit of
 * the invoice, which a post borrows at its Invoices. It installs as `grizzle
 * generate` drafts and serves it (race.ts shapeTemplate), an importer that posts Invoices beside Docs and one that
 * inserts Docs alone, each over its own installation.
 *
 * - Writers of disjoint keys: two or three sessions, each holding its transaction open across every other's statements,
 *   commit every call but one its Invoice's CHECK refuses (an amount off its Lines' sum).
 *
 * Oracle: the specification of the disjoint writers' outcomes. Features: Docs only, an
 * Invoice posted, three sessions, a CHECK refused.
 */

import type { Reached } from "@bjornpagen/testing/features"
import { steered } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import {
	aimedDisjoint,
	type DisjointFeature,
	docTemplate,
	importTemplate,
	runDisjoint
} from "#test/pg/isolation/arbiter.fixtures.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/**
 * The insert protocol's writers of disjoint keys commit every call but an unsettled Invoice.
 *
 * Its pre-conversion budget: runs runs, coverage cases runs (test/pg/isolation/arbiter.test.ts at d8eed1786).
 */
export const theInsertProtocolsWritersOfDisjointKeysCommitEveryCallButAnUnsettledInvoice =
	property.explore(steered(aimedDisjoint), {
		needs: {
			docs: Substrate.fresh(docTemplate),
			imports: Substrate.fresh(importTemplate)
		},
		situations: [
			"docs only",
			"an invoice posted",
			"three sessions",
			"a CHECK refused"
		] satisfies ReadonlyArray<Reached<DisjointFeature>>,
		check:
			({ docs, imports }, c: Case<DisjointFeature>) =>
			(race) =>
				Effect.gen(function* () {
					c.note(race.docsOnly ? "docs only" : "an invoice posted")
					if (race.calls.length === 3) {
						c.note("three sessions")
					}
					const seats = race.docsOnly ? [yield* docs, yield* imports] : [yield* imports]
					const refused = (f: string | undefined) => f === "23514" || f === "23000"
					const runs = yield* Effect.forEach(seats, (seat) =>
						Effect.provideService(runDisjoint(seat.value, race), Substrate, seat.substrate)
					)
					const problems = Arr.flatMap(runs, (failures) =>
						Arr.flatMap(race.calls, (call, i) => {
							const failure = failures[i]
							return call.unsettled === refused(failure) &&
								(call.unsettled || failure === undefined)
								? []
								: [`s${i}: ${failure ?? "committed"}`]
						})
					)
					if (Arr.some(race.calls, (call) => call.unsettled)) {
						c.note("a CHECK refused")
					}
					if (Arr.isReadonlyArrayNonEmpty(problems)) {
						return yield* Effect.die(
							new Error(`${Arr.join(problems, "\n")}\nin ${Formatter.format(race)}`)
						)
					}
				}).pipe(Effect.scoped),
		oracle: {
			kind: "specification",
			name: "disjoint calls commit unless their Invoice is unsettled, which the Settled CHECK refuses"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original: "\t\t\t\t\t\t: unionOf(body, [value, ...rest.map((arm) => arm?.[i])])\n",
				replacement: "\t\t\t\t\t\t: unionOf(body, rest.map((arm) => arm?.[i]))\n",
				why: "A UNION's column carries its later arms' bindings alone: post's additions statement reads stored Line groups at the union of its Invoice input's and its Line carrier's invoices, so a read at the first arm's invoice takes no borrow of it."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original:
					'const uncast = (e: Expr): Expr => (e.kind === "cast" || e.kind === "collate" ? uncast(e.expr) : e)\n',
				replacement:
					'const uncast = (e: Expr): Expr => (e.kind === "cast" || e.kind === "collate" ? uncast(e.expr) : e.kind === "binary" ? uncast(e.left) : e)\n',
				why: "An expression over a column carries the column's binding: a read at a value computed from a key is taken as bound at the key, a site no lock of the call holds."
			}
		]
	})
