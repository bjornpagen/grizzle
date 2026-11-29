/**
 * A founding write's judge work at COMMIT is bounded by the rows that can derive each fact, however many packages stand
 * beside the one it founds: every judge statement reads the founded package's rows alone, by its keys, so its work is
 * the same beside one package as beside dozens; and an upkeep whose definition joins a holder to a closed relation reads
 * the holder's rows that join it, its region narrowed by the closed join as by a WHERE (analysis/theory/unit.ts
 * knownConditions, regionOf). On PostgreSQL 19, over FoundingBound (founding-bound.fixtures.ts): a package's nodes,
 * sealed by package, and DeclarationElement, the nodes of the kinds the closed DeclarationKind lists, stored.
 *
 * Each case stores one, then eight, then thirty-two packages of one shape, committed, and at each base measures the
 * judge's work at the founding of one more package of that shape: every statement the judge runs over the written
 * deltas, explained with ANALYZE before the judge runs, in a transaction rolled back (test/support/judge.ts judgeRun),
 * each under its routine's advice.
 *
 * Oracle: a bound and invariance, counted, never a clock: each statement reads the same rows (judge.ts scannedWork)
 * at every base, and each statement of DeclarationElement's upkeep at most four rows for each declaration of the founded
 * package, beside sixteen or sixty-four other nodes of it. The bound, from first principles: a founding write's upkeep
 * of a stored relation reads, at each row that can derive a fact of it, a probe of each relation its definition joins,
 * O(|Δ| log n) for the delta rows its definition admits; read from every node the founding wrote, the ledger's
 * DeclarationElement probed all 10,908 nodes of a package's publish for its few hundred declarations, 77,743 pages at
 * its COMMIT (LVC's timing probe of qti-pie's result composition, grizzle 17031b2d).
 *
 * The box, exhausted: one or three declarations a package, beside sixteen or sixty-four other nodes.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type FoundingFeature,
	foundingBoundTemplate,
	foundingGen,
	runFounding
} from "#test/pg/derived/founding-bound.fixtures.ts"
import { ownerSession, Substrate } from "#test/support/substrate/substrate.ts"

/** A founding write's judge work reads the rows that can derive each fact, the same beside few packages as many. */
export const aFoundingWritesJudgeWorkIsBoundedByTheRowsThatDeriveItsFactsHoweverManyPackagesStandBesideIt =
	property.exhaust(finite(foundingGen), {
		needs: { founding: Substrate.fresh(foundingBoundTemplate) },
		situations: [
			"the declarations' upkeep ran",
			"beside more nodes than declarations"
		] satisfies ReadonlyArray<Reached<FoundingFeature>>,
		check:
			({ founding }, c) =>
			(drawn) =>
				Effect.gen(function* () {
					const { substrate, value } = yield* founding
					const session = yield* substrate.session({ ...ownerSession(), label: "founding bound" })
					yield* runFounding(value, session, drawn, c)
				}).pipe(Effect.scoped),
		oracle: {
			kind: "universal",
			name: "a bound and invariance: each statement the judge runs at a package's founding does the same work beside one, eight and thirty-two packages, and each of a closed join's upkeep reads at most four rows for each row the join admits"
		},
		box: "one or three declarations a package, beside sixteen or sixty-four other nodes, at bases of one, eight and thirty-two packages",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/theory/unit.ts",
				original: '\t\t\t\t: [{ kind: "in", arg: bound, values }]\n',
				replacement: "\t\t\t\t: []\n",
				why: "A closed join states nothing of a holder's row: DeclarationElement's region reads every node the founding wrote, each probed for a declaration, past four rows for each declaration, as the ledger's DeclarationElement read all 10,908 nodes of a publish."
			}
		]
	})
