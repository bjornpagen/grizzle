/**
 * A query entry writes a relation whose primary key holds a key generation, an explicit SHA-256 digest of a text: its
 * facts state the text and never the digest, which the host fills from the text before the slot is encoded and a row
 * CHECK proves (check/member.ts, DescribedMember `filled`), and its precheck probes the key at that digest, so a fact
 * outside the entry at the digest PostgreSQL computes refuses the call on the key's law, and a repeat of the call's own
 * stored draft is unchanged.
 *
 * Draft(board, text, by), keyed (board, draft), draft = sha256(text), in no unit. The role `author` inserts its session
 * subject's drafts through the query entry MyDraft, stating the board and the text; the direct writer, a whole role,
 * inserts a draft at the digest PostgreSQL computes and commits or rolls back.
 *
 * Box: the call's text, ASCII or an NFC text of a two-byte character; the direct writer's draft, ann's or carl's at the
 * call's key, carl's at another text or at another board; its COMMIT or ROLLBACK. Exhausted, every run in every order.
 *
 * Oracle: specification, serializability (schedules/serial.ts runSerialRace): the call, run again after each transient
 * refusal, and the writer's transaction, each run alone in an order that respects real time, show the call's answer and
 * the writer's outcomes and leave the rows the run did.
 *
 * Features: a call refused at its digest by an outside fact, one that repeated its own stored draft, one that waited for
 * the writer at its digest, and each of the call's answers.
 */

import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type DigestFeature,
	digestRaces,
	entryDigestsRig,
	runDigestRace
} from "#test/pg/isolation/entry-digests.fixtures.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** A query entry's insertion keyed by its text's digest, raced by a direct writer at that digest, answers as a serial order does. */
export const aQueryEntrysInsertionKeyedByItsTextsDigestRacedByADirectWriterAnswersAsASerialOrderDoes =
	property.exhaust(finite(digestRaces), {
		box: "the call's text, ASCII or a two-byte NFC character; the direct writer's draft, ann's or carl's at the call's key, carl's at another text or another board; and its COMMIT or ROLLBACK",
		needs: { rigged: Substrate.fresh(entryDigestsRig) },
		situations: [
			"a call refused at its digest by an outside fact",
			"a call that repeated its own stored draft",
			"a call that waited for the writer at its digest",
			"the call answered refused",
			"the call answered unchanged",
			"the call answered accepted"
		] satisfies ReadonlyArray<Reached<DigestFeature>>,
		check:
			({ rigged }, c: Case<DigestFeature>) =>
			(race) =>
				Effect.flatMap(rigged, (taken) =>
					Effect.provideService(
						runDigestRace(taken, race, (f) => c.note(f)),
						Substrate,
						taken.substrate
					)
				),
		oracle: {
			kind: "specification",
			name: "serializability: the call and the direct writer's transaction run alone in a real-time order show and leave what the run did"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/frontend/compile.ts",
				original: '\t\t\t\t\t\t\t\t\t: head.field.writing.kind === "keyGenerated"\n',
				replacement: "\t\t\t\t\t\t\t\t\t: false\n",
				why: "An entry's fill delivers the digest the host filled as a field no member writes, so MyDraft's insert is refused as its heading's mismatch and the rig never installs."
			},
			{
				file: "packages/engine/src/write/frontend/compile.ts",
				original:
					"\t\t\t\t\t\t\tadmitted: keyHeading(columnsOf(relation, target), admitted, facts),\n",
				replacement:
					'\t\t\t\t\t\t\tadmitted: target.kind === "whole" ? keyHeading(columnsOf(relation, target), admitted, facts) : admitted,\n',
				why: "An entry's slot admits its facts at a heading stating the digest, which no fact through MyDraft states, so every call is refused as its facts' shape before any SQL."
			}
		]
	})
