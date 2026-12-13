/** What the property of entry-digests.test.ts reads: its schema, its box of races, and a race's run through the serial reference. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect, Formatter } from "effect"
import { openServed } from "#adapter/db/served.ts"
import type { CallError, WriteOutcome } from "#compiler/live/index.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { Crypto } from "#compiler/public/compute.ts"
import { generated, int4, sha256 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { context, login, relation, role, schema } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { workload } from "#compiler/public/workload.ts"
import { type WriteAnswer, writeAnswerOf } from "#test/support/calls.ts"
import { bounded } from "#test/support/deadline.ts"
import type { Generated } from "#test/support/install-migrate.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { openActors, textOfValue } from "#test/support/schedules/actors.ts"
import { every, everyRelation } from "#test/support/schedules/interleave.ts"
import { rigIn, rigTemplate } from "#test/support/schedules/rig.ts"
import { type Explained, runSerialRace } from "#test/support/schedules/serial.ts"
import { beginReadCommittedAction } from "#test/support/schedules/types.ts"
import type { SubstrateCase } from "#test/support/substrate/substrate.ts"
import { tokenOf } from "#test/support/worlds.ts"

const Subject = str.regex("^u_[a-z]{1,8}$")

/** A draft of a board, keyed by the board and its text's SHA-256, a key generation the host fills from the text and a
 * row CHECK proves; its text of no byte bound, so the digest, not the text, is its identity. */
const Draft = relation.generated(
	"Draft",
	{ board: int4, text: str.regex("[^ ]"), by: Subject },
	["board", "draft"],
	(row) => ({ draft: generated(sha256, Crypto.sha256(row.text)) })
)

const Session = context.claims("Session", { sub: Subject })

/** The subject of the session the race's call runs as, and another, whose drafts sit outside its entry. */
const ann = "u_ann"
const carl = "u_carl"

/**
 * The schema under the name `name`: Draft in no unit. The role `author` inserts its session subject's drafts through
 * the query entry MyDraft, stating the board and the text, its digest the host's and its subject the entry's; its login
 * `server` serves `addDraft`. The role `direct`, which inserts Draft whole, is the direct writer's, stating the digest
 * PostgreSQL's sha256 computes, which the row CHECK proves.
 */
const entryDigests = (name: string) => {
	const base = schema(name, [Draft], [])
	const drafts = query(base).rule((r) => {
		const { board, draft, text, by } = v(Draft, "d")
		return r
			.match(Draft, { board, draft, text, by })
			.match(Session, { sub: by })
			.find({ board, draft, text })
	})
	const author = role(
		base,
		"author",
		{ MyDraft: drafts },
		{ writes: { MyDraft: "insert" }, contexts: [Session], scope: {} }
	)
	const direct = role(
		base,
		"direct",
		{ Draft },
		{ writes: { Draft: "insert" }, contexts: [], scope: {} }
	)
	return {
		schema: base,
		author,
		direct,
		server: login(base, "server", [author], {
			connections: 1000,
			sla: { millis: 600_000 },
			workload: [
				workload(author, {
					addDraft: ChangeSet.empty(author).insert(author.relations.MyDraft, [])
				})
			]
		})
	}
}

/** The schema's installation made once per member (support/schedules/rig.ts rigTemplate), which each case's seat holds. */
export const entryDigestsRig = rigTemplate(import.meta, "entrydigests", entryDigests)

/** The texts a race draws: ASCII, and an NFC text of a two-byte character, so the host's UTF-8 is PostgreSQL's. */
const texts = ["ab", "\u00e9t\u00e9"] as const

/** A draft of a race: its board, its text and its subject. */
interface DraftFact {
	readonly board: number
	readonly text: (typeof texts)[number]
	readonly by: string
}

/** A race: ann's call adding the draft of board 1 and `text`, and a direct writer's transaction inserting `direct`,
 * then ending as drawn. */
interface DigestRace {
	readonly text: (typeof texts)[number]
	readonly direct: DraftFact
	readonly end: "commit" | "rollback"
}

/** The box, exhausted: the call's text, the direct writer's fact, ann's or carl's at the call's key, at another text or
 * at another board, and its end. */
export const digestRaces: Gen<DigestRace> = (source) => {
	const text = source.draw(element(texts))
	const other = text === "ab" ? texts[1] : texts[0]
	return {
		text,
		direct: source.draw(
			element([
				{ board: 1, text, by: ann },
				{ board: 1, text, by: carl },
				{ board: 1, text: other, by: carl },
				{ board: 2, text, by: carl }
			])
		),
		end: source.draw(element(["commit", "rollback"] as const))
	}
}

export type DigestFeature =
	| "a call refused at its digest by an outside fact"
	| "a call that repeated its own stored draft"
	| "a call that waited for the writer at its digest"
	| `the call answered ${Answer["_tag"]}`

/** The call's answer: its outcome, or the refusal it ended with. */
type Answer = WriteAnswer<WriteOutcome<unknown, string>>

/**
 * Runs `race` over a case's clone of the rig through the one concurrency driver and its serial reference
 * (schedules/serial.ts runSerialRace): ann's call a served Db's, called again after each transient refusal as an
 * application does, and the direct writer's transaction begun READ COMMITTED, its insert and its end each a move of
 * its own; every interleaving of the two, judged by the transactions run alone in an order that respects real time,
 * which must show the call's answer and the writer's outcomes and leave the rows as the run did. The direct writer
 * states the digest as PostgreSQL computes it, so the call meets its fact at the key exactly where the host's digest of
 * the text is PostgreSQL's. `note` sees what each explained run reached.
 */
export const runDigestRace = (
	taken: SubstrateCase<Generated>,
	race: DigestRace,
	note: (f: DigestFeature) => void
) =>
	Effect.scoped(
		Effect.gen(function* () {
			const rig = yield* rigIn(taken, entryDigests)
			const names = namesOf(rig.installed)
			const author = rig.served.roles.author
			const writer = yield* rig.servedWriter(
				"ann",
				(context) =>
					openServed(author, { token: tokenOf({ sub: ann }) }).pipe(Effect.provideContext(context)),
				(db) =>
					writeAnswerOf(
						db.workload.addDraft.once({ params: {}, facts: { insert: { MyDraft: [] } } })
					).pipe(bounded)
			)
			const direct = yield* openActors(taken.substrate, {
				direct: { kind: "raw", as: rig.installed.world(rig.worlds.direct) }
			})
			const call: Effect.Effect<Answer, CallError> = writeAnswerOf(
				writer.db.workload.addDraft.once({
					params: {},
					facts: { insert: { MyDraft: [{ board: 1, text: race.text }] } }
				})
			).pipe(bounded)
			const [board, text, draft, by] = Arr.map(["board", "text", "draft", "by"] as const, (f) =>
				names.column(Draft, f)
			)
			const fact = race.direct
			const literal = `'${fact.text}'`
			const insert = `INSERT INTO ${names.table(Draft)} (${board}, ${text}, ${draft}, ${by}) VALUES (${fact.board}, ${literal}, sha256(convert_to(${literal}, 'UTF8')), '${fact.by}')`
			const state = `SELECT ${board}::text || ',' || ${text} || ',' || encode(${draft}, 'hex') || ',' || ${by} FROM ${names.table(Draft)}`
			yield* runSerialRace(
				rig.env,
				{ direct, grizzle: { ann: writer.actor } },
				{
					name: `ann's add of the draft ${race.text} beside a direct writer of ${Formatter.format(fact)}, then its ${race.end}`,
					txns: [
						{ kind: "grizzle", session: "ann", label: "add draft", call, footprint: everyRelation },
						{
							kind: "direct",
							session: "direct",
							begin: beginReadCommittedAction,
							statements: [{ sql: insert, footprint: everyRelation }],
							end: race.end
						}
					],
					reset: rig.replace([]),
					state: Effect.map(rig.env.observer.queryValues(state, []), (rows) =>
						Arr.map(rows, (row) => Arr.map(row, textOfValue))
					)
				},
				every,
				(explained) => {
					for (const f of runFeatures(race, explained)) {
						note(f)
					}
				}
			)
		})
	)

/** What one explained run of `race` reached, asserting its call answered. */
const runFeatures = (
	race: DigestRace,
	explained: Explained<Answer>
): ReadonlyArray<DigestFeature> => {
	const waited = Arr.some(
		explained.run.moves,
		(m) => m.session === "ann" && m.observed._tag === "Waited"
	)
	const end = explained.ends.get("ann")
	if (end?.kind !== "answered") {
		return assert.fail(`an explained run's call answered: ${Formatter.format(end)}`)
	}
	const atKey = race.direct.board === 1 && race.direct.text === race.text
	const answered = end.retried.answered._tag
	return [
		...(atKey && race.direct.by === carl && answered === "refused"
			? (["a call refused at its digest by an outside fact"] as const)
			: []),
		...(atKey && race.direct.by === ann && answered === "unchanged"
			? (["a call that repeated its own stored draft"] as const)
			: []),
		...(waited && atKey ? (["a call that waited for the writer at its digest"] as const) : []),
		`the call answered ${answered}`
	]
}
