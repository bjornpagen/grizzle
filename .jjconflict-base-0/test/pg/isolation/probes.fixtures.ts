/** What the property of probes.test.ts reads: its schema, its box of races, and a race's run through the serial reference. */

import { assert } from "@bjornpagen/testing/assert"
import { boolean, element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect, Formatter } from "effect"
import { openServed } from "#adapter/db/served.ts"
import type { CallError, WriteOutcome } from "#compiler/live/index.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import {
	context,
	key,
	login,
	mutable,
	on,
	relation,
	role,
	schema,
	unit
} from "#compiler/public/schema.ts"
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

/** A document, keyed by its id, the unit it sits under, and by its organization's words, a key across every unit. */
const Doc = relation("Doc", { doc: int4, org: int4, words: int4, owner: Subject }, ["doc"])

/** A tag, keyed by its id and in no unit, a relation every role only inserts into. */
const Tag = relation("Tag", { tag: int4, n: int4, owner: Subject }, ["tag"])

const Session = context.claims("Session", { sub: Subject })

/** The subject of the session the race's call runs as, and another subject, whose facts sit outside its entries. */
const ann = "u_ann"
const carl = "u_carl"

/**
 * The schema under the name `name`: Doc mutable inside the unit DocAt of its id, with the key (org, words) across
 * every unit, and Tag in no unit. The role `author` inserts the documents and the tags of its session's subject,
 * through the query entries MyDoc and MyTag, whose precheck probes each key of the fact it adds for a fact outside the
 * entry; its login `server` serves `addDoc` and `addTag`, an insertion through each. The role `direct`, which writes
 * Doc and inserts Tag whole, is the direct writer's.
 */
const probes = (name: string) => {
	const base = schema(
		name,
		[Doc, Tag],
		[unit("DocAt", { doc: int4 }, "keyed"), mutable(Doc), key(on(Doc, "org", "words"))]
	)
	const docs = query(base).rule((r) => {
		const { doc, org, words, owner } = v(Doc, "d")
		return r
			.match(Doc, { doc, org, words, owner })
			.match(Session, { sub: owner })
			.find({ doc, org, words })
	})
	const tags = query(base).rule((r) => {
		const { tag, n, owner } = v(Tag, "t")
		return r.match(Tag, { tag, n, owner }).match(Session, { sub: owner }).find({ tag, n })
	})
	const author = role(
		base,
		"author",
		{ MyDoc: docs, MyTag: tags },
		{ writes: { MyDoc: "insert", MyTag: "insert" }, contexts: [Session], scope: {} }
	)
	const direct = role(
		base,
		"direct",
		{ Doc, Tag },
		{ writes: { Doc: "write", Tag: "insert" }, contexts: [], scope: {} }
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
					addDoc: ChangeSet.empty(author).insert(author.relations.MyDoc, []),
					addTag: ChangeSet.empty(author).insert(author.relations.MyTag, [])
				})
			]
		})
	}
}

/** The schema's installation made once per member (support/schedules/rig.ts rigTemplate), which each case's seat holds. */
export const probesRig = rigTemplate(import.meta, "probes", probes)

/** The document the call adds, as ann. */
const requestedDoc = { doc: 1, org: 1, words: 1 } as const

/** The tag the call adds, as ann. */
const requestedTag = { tag: 1, n: 1 } as const

/**
 * How the direct writer's fact stands to the one the call adds, each by the unique object they share: none, the
 * relation's primary key, the insert's arbiter, or Doc's key across units, which PostgreSQL's unique index judges.
 */
type Standing =
	| "the requested fact"
	| "another fact of its owner at its id"
	| "an outside fact at its id"
	| "an outside fact at its words in another unit"
	| "a fact of its owner at its words in another unit"
	| "apart"

interface DocFact {
	readonly doc: number
	readonly org: number
	readonly words: number
	readonly owner: string
}

interface TagFact {
	readonly tag: number
	readonly n: number
	readonly owner: string
}

const docStandings: Arr.NonEmptyReadonlyArray<readonly [Standing, DocFact]> = [
	["the requested fact", { ...requestedDoc, owner: ann }],
	["another fact of its owner at its id", { doc: 1, org: 1, words: 2, owner: ann }],
	["an outside fact at its id", { ...requestedDoc, owner: carl }],
	["an outside fact at its words in another unit", { doc: 2, org: 1, words: 1, owner: carl }],
	["a fact of its owner at its words in another unit", { doc: 2, org: 1, words: 1, owner: ann }],
	["apart", { doc: 2, org: 1, words: 2, owner: carl }]
]

const tagStandings: Arr.NonEmptyReadonlyArray<readonly [Standing, TagFact]> = [
	["the requested fact", { ...requestedTag, owner: ann }],
	["another fact of its owner at its id", { tag: 1, n: 2, owner: ann }],
	["an outside fact at its id", { ...requestedTag, owner: carl }],
	["apart", { tag: 2, n: 1, owner: carl }]
]

/**
 * A race of ann's call, an insertion of the requested document or tag through her entry, and the direct writer's
 * transaction, which inserts a fact of the same relation standing to the requested one as drawn and commits or rolls
 * back, from no stored fact.
 */
type ProbeRace =
	| {
			readonly at: "Doc"
			readonly direct: readonly [Standing, DocFact]
			readonly end: "commit" | "rollback"
	  }
	| {
			readonly at: "Tag"
			readonly direct: readonly [Standing, TagFact]
			readonly end: "commit" | "rollback"
	  }

/** The box, exhausted: the relation, the direct writer's fact as it stands to the requested one, and its end. */
export const probeRaces: Gen<ProbeRace> = (source) => {
	const end = source.draw(element(["commit", "rollback"] as const))
	return source.draw(boolean)
		? { at: "Doc", direct: source.draw(element(docStandings)), end }
		: { at: "Tag", direct: source.draw(element(tagStandings)), end }
}

export type ProbeFeature =
	| "a call that waited at a key across units and met an unseen occupant"
	| "a call that waited at its id for an outside fact and answered on its first try"
	| "a call that waited for a fact outside every unit"
	| "a call that waited for a writer that rolled back"
	| `the call answered ${Answer["_tag"]}`

/** The call's answer: its outcome, or the refusal it ended with. */
type Answer = WriteAnswer<WriteOutcome<unknown, string>>

/** Whether a standing shares Doc's key across units with the requested fact, and not its id. */
const atWords = (standing: Standing): boolean =>
	standing === "an outside fact at its words in another unit" ||
	standing === "a fact of its owner at its words in another unit"

/**
 * Runs `race` over a case's clone of the rig through the one concurrency driver and its serial reference
 * (schedules/serial.ts runSerialRace): ann's call a served Db's, called again after each transient refusal as an
 * application does, and the direct writer's transaction begun READ COMMITTED, its insert and its end each a move of
 * its own; every interleaving of the two, judged by the transactions run alone in an order that respects real time,
 * which must show the call's answer and the writer's outcomes and leave both tables' rows as the run did. Beside it,
 * per run: a call meets an unseen occupant only where it waited for the writer's commit of a fact at its words in
 * another unit, and then once; a call that waited at its id for a fact the writer committed answers on its first try.
 * `note` sees what each explained run reached.
 */
export const runProbeRace = (
	taken: SubstrateCase<Generated>,
	race: ProbeRace,
	note: (f: ProbeFeature) => void
) =>
	Effect.scoped(
		Effect.gen(function* () {
			const rig = yield* rigIn(taken, probes)
			const names = namesOf(rig.installed)
			const author = rig.served.roles.author
			const writer = yield* rig.servedWriter(
				"ann",
				(context) =>
					openServed(author, { token: tokenOf({ sub: ann }) }).pipe(Effect.provideContext(context)),
				(db) =>
					writeAnswerOf(
						db.workload.addTag.once({ params: {}, facts: { insert: { MyTag: [] } } })
					).pipe(bounded)
			)
			const direct = yield* openActors(taken.substrate, {
				direct: { kind: "raw", as: rig.installed.world(rig.worlds.direct) }
			})
			const call: Effect.Effect<Answer, CallError> = (
				race.at === "Doc"
					? writeAnswerOf(
							writer.db.workload.addDoc.once({
								params: {},
								facts: { insert: { MyDoc: [requestedDoc] } }
							})
						)
					: writeAnswerOf(
							writer.db.workload.addTag.once({
								params: {},
								facts: { insert: { MyTag: [requestedTag] } }
							})
						)
			).pipe(bounded)
			const [standing, fact] = race.direct
			const docColumns = Arr.map(["doc", "org", "words", "owner"] as const, (f) =>
				names.column(Doc, f)
			)
			const tagColumns = Arr.map(["tag", "n", "owner"] as const, (f) => names.column(Tag, f))
			const insert =
				race.at === "Doc"
					? `INSERT INTO ${names.table(Doc)} (${Arr.join(docColumns, ", ")}) VALUES (${race.direct[1].doc}, ${race.direct[1].org}, ${race.direct[1].words}, '${race.direct[1].owner}')`
					: `INSERT INTO ${names.table(Tag)} (${Arr.join(tagColumns, ", ")}) VALUES (${race.direct[1].tag}, ${race.direct[1].n}, '${race.direct[1].owner}')`
			const text = (columns: ReadonlyArray<string>) =>
				Arr.join(
					Arr.map(columns, (c) => `${c}::text`),
					" || ',' || "
				)
			const state = `SELECT 'Doc'::text, ${text(docColumns)} FROM ${names.table(Doc)} UNION ALL SELECT 'Tag'::text, ${text(tagColumns)} FROM ${names.table(Tag)}`
			yield* runSerialRace(
				rig.env,
				{ direct, grizzle: { ann: writer.actor } },
				{
					name: `ann's insertion of a ${race.at} beside a direct writer of ${standing}: ${Formatter.format(fact)}, then its ${race.end}`,
					txns: [
						{
							kind: "grizzle",
							session: "ann",
							label: `add ${race.at}`,
							call,
							footprint: everyRelation
						},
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

/** What one explained run of `race` reached, asserting the refusals its call met beside the reference. */
const runFeatures = (
	race: ProbeRace,
	explained: Explained<Answer>
): ReadonlyArray<ProbeFeature> => {
	const [standing] = race.direct
	const waited = Arr.some(
		explained.run.moves,
		(m) => m.session === "ann" && m.observed._tag === "Waited"
	)
	const committed = explained.ends.get("direct")?.kind === "committed"
	const end = explained.ends.get("ann")
	if (end?.kind !== "answered") {
		return assert.fail(`an explained run's call answered: ${Formatter.format(end)}`)
	}
	const unseen = waited && committed && atWords(standing)
	assert.deepEqual(
		end.retried.refused,
		unseen ? ["UnseenOccupant"] : [],
		"the call meets an unseen occupant exactly where it waited for a commit at its words in another unit, and once"
	)
	return [
		...(unseen
			? (["a call that waited at a key across units and met an unseen occupant"] as const)
			: []),
		...(waited && committed && standing === "an outside fact at its id"
			? ([
					"a call that waited at its id for an outside fact and answered on its first try"
				] as const)
			: []),
		...(waited && race.at === "Tag"
			? (["a call that waited for a fact outside every unit"] as const)
			: []),
		...(waited && !committed
			? (["a call that waited for a writer that rolled back"] as const)
			: []),
		`the call answered ${end.retried.answered._tag}`
	]
}
