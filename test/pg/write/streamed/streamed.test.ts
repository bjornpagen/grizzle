/**
 * A call of thousands of wide facts, through a Db's served change member, is one flight of its one transaction, each
 * statement one execution over every fact (adapter/apply/run.ts encodedInputs, runWrite), and answers as its laws judge
 * every fact: on PostgreSQL 19, every distinct fact added and stored once, a repeated fact once, every area's counted
 * members counted though its members are facts of their own, every ask beside its label though the immediate
 * containment of asks in labels is checked at the end of each statement, the labels' statement before the asks'
 * (write/frontend/schedule.ts); two facts at one key refused by the host's key laws as they bind the whole call,
 * sending nothing, and every refusal the call's answer, the call never sent again, counted by pg_stat_statements' calls
 * of the Db prologue's guard. A statement PostgreSQL refuses by a CHECK it checks itself is judged on the host over
 * the call's rows, so its witness is the row that breaks the law, as AL3's refusal of qti-pie's import of the drill's
 * choice package at its Node statement must be (QP-PUBFACTS); here a document's tree node whose marks fall short of its
 * need is refused by Enough, its witness that node's key.
 */
import { property, ReplayToken } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	runStreamed,
	type StreamedFeature,
	streamedGen,
	streamedTemplate
} from "#test/pg/write/streamed/streamed.fixtures.ts"
import { bounded } from "#test/support/deadline.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/**
 * A call of thousands of wide facts is one transaction, answering as its laws judge every fact.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const aLargeCallIsOneTransactionAnsweringAsItsLawsJudgeEveryFact = property.explore(
	streamedGen,
	{
		needs: { streamed: Substrate.fresh(streamedTemplate) },
		situations: [
			"every fact once",
			"a fact repeated",
			"a stored fact repeated",
			"a pair refused",
			"a pair the host refuses as it binds",
			"a COMMIT the deferred containment refuses",
			"a node its marks fall short of"
		] satisfies ReadonlyArray<StreamedFeature>,
		check:
			({ streamed }, c) =>
			(drawn) =>
				Effect.flatMap(streamed, ({ substrate: s, value: generated }) =>
					Effect.provideService(runStreamed(drawn, generated, c), Substrate, s)
				).pipe(bounded),
		oracle: {
			kind: "universal",
			name: "accepted with every distinct fact added and stored once and every area's members counted, or a pair, a pair the host refuses or a node its marks fall short of, refused storing nothing, the last witnessed by the node's key"
		},
		kept: [
			{
				token: ReplayToken(
					"test/pg/write/streamed/streamed.test.ts#aLargeCallIsOneTransactionAnsweringAsItsLawsJudgeEveryFact:40.6:0.0.0.0.0.6"
				),
				reason:
					"QP-PUBFACTS' AL3 refusal cut down: 6,000 wide facts, past one 1 MiB share at grizzle 8aea9fea, and seven documents' one-node trees, the last's node one mark short of its need. Enough refused a share's Node statement there, and the host judged it over the call's empty bind, so the refusal named no row, `first` and `unreported`, as AL3's of pantry's drill package did (lvc-pin3-draft at grizzle 8aea9fea)",
				since: "2026-11-26"
			},
			{
				token: ReplayToken(
					"test/pg/write/streamed/streamed.test.ts#aLargeCallIsOneTransactionAnsweringAsItsLawsJudgeEveryFact:-:0.0.0.0.0.0"
				),
				reason:
					"qti-pie's Checks load cut down (lane BB-QTIPIE-CHECKS, at grizzle 26760a212 and f86afe8f): one stratum of 6,000 wide facts, past one 1 MiB share at those pins, beside seven asks and their labels under an immediate containment, the referenced relation's name sorting after the referencing one's, as Subject's after PullTest's. Drawn there in the members' canonical order, the first share sent every ask and no label, and PostgreSQL refused its statement on the immediate key, every ask's label among the call's facts, as 5,000 subjects with their pull's tests were refused and 2,000 accepted",
				since: "2026-11-30"
			}
		],
		kills: [
			{
				file: "packages/grizzle/src/adapter/apply/run.ts",
				original: "\t\t\t\t? Effect.succeed(unmatchedKeyOf(unmatched, ran.success))\n",
				replacement: "\t\t\t\t? Effect.succeed(unreproduced)\n",
				why: "A call's COMMIT refusal is answered with no witness, as though another commit had changed the state, where its statements sent again leave the node unmatched whose key is the witness."
			}
		]
	}
)
