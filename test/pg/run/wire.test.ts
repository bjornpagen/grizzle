/**
 * The wire's timestamp IO against PostgreSQL 19, through packages/run's codecs (wire.timestamp, kit's writer, json's
 * reader and writer, and a watch's typed key decoding) and test/support/wire-vectors.ts's checks, which the emitted
 * codecs run too. In each zone the server names: 1,608 timestamptz values from 1800 to 2100, 1 BC and year 12345, as
 * timestamptz and as plain timestamp text, read as PostgreSQL's own epoch, exactly; each epoch written as the text
 * parameter binds to the same timestamp and reads back; its JSON text reads back. And rows deleted and streamed by
 * pgoutput in each zone carry keys that, decoded by their types, equal the keys of the rows they deleted: a key
 * compares as its typed value, never as the server's text.
 *
 * Oracle: PostgreSQL itself, its extract(epoch) of each value and the rows its SQL reads.
 *
 * Features: a zone at UTC, west of it, east of it, and one whose offset is not whole hours, chosen from the server's own
 * zones.
 */

import { json, kit, wire } from "@bjornpagen/grizzle-run"
import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { int } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { type Case, property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, Result } from "effect"
import * as Pg from "pg"
import { Hub, type Transcript, transcribe } from "#run/live/handoff.ts"
import { decodeMessage } from "#run/live/pgoutput.ts"
import { rawTypes } from "#run/pg.ts"
import {
	checkWatchKeys,
	checkZone,
	type Session,
	type WireCodecs
} from "#test/support/wire-vectors.ts"

/**
 * The CPU a worker may spend opening the template: an empty database, one table and a publication.
 *
 * @limitKind provisional
 * @owner the runtime's PostgreSQL tests (test/pg/run)
 * @unit milliseconds of CPU
 * @scope one template build on one member
 * @guards a build that hangs or grows holds a worker without bound
 */
const templateBudgetMillis = 30_000

/** Where a zone lies from UTC, by its current offset. */
type Zone = "at UTC" | "west of UTC" | "east of UTC" | "an offset not of whole hours"

const zoneSituations: ReadonlyArray<Zone> = [
	"at UTC",
	"west of UTC",
	"east of UTC",
	"an offset not of whole hours"
]

/** A zone of the server's own, pg_timezone_names in name order, picked by its index (wrapped at their count). */
const zoneAt = (
	session: Session,
	index: number
): Effect.Effect<{ readonly name: string; readonly zone: Zone }> =>
	Effect.map(
		session.rows(
			"SELECT name, extract(epoch FROM utc_offset)::int::text FROM pg_timezone_names ORDER BY name OFFSET ($1::int % (SELECT count(*) FROM pg_timezone_names)) LIMIT 1",
			[String(index)]
		),
		(rows) => {
			const [name = "UTC", offsetText = "0"] = rows[0] ?? []
			const offset = Number(offsetText)
			return {
				name,
				zone:
					offset % 3600 !== 0
						? "an offset not of whole hours"
						: offset === 0
							? "at UTC"
							: offset < 0
								? "west of UTC"
								: "east of UTC"
			}
		}
	)

const attempts =
	"CREATE TABLE public.attempts (item text, at timestamptz, PRIMARY KEY (item, at)); CREATE PUBLICATION wire_vectors FOR TABLE public.attempts"

const superuserClient = (member: PgMember, database: string): Effect.Effect<Pg.Client> =>
	Effect.promise(() => {
		const client = new Pg.Client({
			host: member.socket,
			port: member.port,
			user: bootstrapSuperuser(),
			database,
			types: rawTypes
		})
		return client.connect().then(() => client)
	})

const ended = (client: Pg.Client): Effect.Effect<void> => Effect.promise(() => client.end())

const empty = Template.database({
	declaredIn: import.meta,
	name: "wire vectors",
	content: "test/support/wire-vectors.ts",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: (target) =>
		Effect.acquireUseRelease(
			superuserClient(target.member, target.name),
			(client) => Effect.promise(() => client.query(attempts)),
			ended
		).pipe(Effect.asVoid)
})

const sessionOf = (client: Pg.Client): Session => ({
	rows: (text, values) =>
		Effect.promise(() => client.query({ text, values: [...values], rowMode: "array" })).pipe(
			Effect.map((r): ReadonlyArray<ReadonlyArray<string>> => r.rows)
		)
})

/** packages/run's codecs: the reader, the writer the encoders use, JSON's pair, and the keyOfCells a watch prints. */
const runCodecs: WireCodecs = {
	readTimestamp: wire.timestamp,
	writeTimestamp: (micros) => {
		const written = kit.encode(64, (c) => c.timestamp(micros, []))
		if (written.tag !== "Encoded") {
			throw wire.unreadable(`no timestamp parameter for ${micros}`)
		}
		return written.value
	},
	jsonTimestamp: (micros) => {
		const text = json.of.timestamp(micros)
		if (typeof text !== "string") {
			throw wire.unreadable(`no JSON timestamp for ${micros}`)
		}
		return text
	},
	readJsonTimestamp: (text) => {
		const read = json.decode(64, (c) => c.timestamp(text, []))
		if (read.tag !== "Encoded") {
			throw wire.unreadable(`not a JSON timestamp: ${text}`)
		}
		return read.value
	},
	keyOfCells: (cells) =>
		kit.keyText([
			kit.keyPart.text(cells[0] ?? ""),
			kit.keyPart.timestamp(wire.timestamp(cells[1] ?? ""))
		])
}

/** Every timestamp PostgreSQL prints in each zone reads as its epoch, and every epoch written reads back. */
export const everyTimestampPostgreSQLPrintsReadsAsItsEpochAndEveryEpochWrittenReadsBack =
	property.explore(int(0, 1_000_000), {
		needs: { db: Database.fresh(empty) },
		situations: zoneSituations satisfies ReadonlyArray<Reached<Zone>>,
		check:
			({ db }, c: Case<Zone>) =>
			(index) =>
				Effect.scoped(
					Effect.gen(function* () {
						const clone = yield* db
						const cells = yield* Effect.acquireUseRelease(
							superuserClient(clone.member, clone.name),
							(client) =>
								Effect.flatMap(zoneAt(sessionOf(client), index), (at) =>
									Effect.map(checkZone(sessionOf(client), runCodecs, at.name), (n) => ({ n, at }))
								),
							ended
						)
						assert.equal(cells.n, 3216, `${cells.at.name}'s cells`)
						c.note(cells.at.zone)
					})
				),
		oracle: { kind: "specification", name: "PostgreSQL's extract(epoch) of each value" },
		kept: [],
		kills: []
	})

/** The key texts a deletion of every row streams through pgoutput, as the leader's hub hands them to a watch. */
const streamedKeys = (
	session: Session,
	slot: string
): Effect.Effect<ReadonlyArray<ReadonlyArray<string>>> =>
	Effect.gen(function* () {
		yield* session.rows("SELECT pg_create_logical_replication_slot($1, 'pgoutput', true)", [slot])
		yield* session.rows("DELETE FROM public.attempts", [])
		const messages = yield* session.rows(
			"SELECT data::text FROM pg_logical_slot_get_binary_changes($1, NULL, NULL, 'proto_version', '1', 'publication_names', 'wire_vectors')",
			[slot]
		)
		const hub = new Hub()
		const subscription = hub.subscribe(
			{ relation: "public.attempts", key: [0, 1], holding: () => messages.length },
			() => {}
		)
		const start: Transcript = { tag: "Between", relations: new Map() }
		const last = Arr.reduce(messages, start, (transcript: Transcript, [data = ""]): Transcript => {
			const transcribed = decodeMessage(wire.bytea(data)).pipe(
				Result.mapError((e) => e.at),
				Result.flatMap((message) => transcribe(transcript, message))
			)
			assert.ok(Result.isSuccess(transcribed), "a pgoutput message in order")
			return Result.match(transcribed, {
				onFailure: () => transcript,
				onSuccess: (s) => {
					if (s.ended.tag === "Committed") {
						hub.publish(s.ended.decoded.changes)
					}
					return s.transcript
				}
			})
		})
		assert.equal(last.tag, "Between", "the deletion committed")
		const taken = subscription.take()
		subscription.close()
		return taken.tag === "Keys" ? Arr.map([...taken.keys], wire.record) : []
	})

/** Every key a watch is told of, decoded by its types, is the key of the row it names, whatever zone printed it. */
export const everyStreamedKeyDecodedByItsTypesIsTheKeyOfTheRowItNames = property.explore(
	int(0, 1_000_000),
	{
		needs: { db: Database.fresh(empty) },
		situations: zoneSituations satisfies ReadonlyArray<Reached<Zone>>,
		check:
			({ db }, c: Case<Zone>) =>
			(index) =>
				Effect.scoped(
					Effect.gen(function* () {
						const clone = yield* db
						const streamed = yield* Effect.acquireUseRelease(
							superuserClient(clone.member, clone.name),
							(client) => {
								const session = sessionOf(client)
								return Effect.flatMap(zoneAt(session, index), (at) =>
									Effect.map(
										checkWatchKeys(
											session,
											runCodecs,
											at.name,
											streamedKeys(session, `${clone.name}_wire`)
										),
										(n) => ({ n, at })
									)
								)
							},
							ended
						)
						assert.equal(streamed.n, 7, `${streamed.at.name}'s deleted rows`)
						c.note(streamed.at.zone)
					})
				),
		oracle: {
			kind: "specification",
			name: "the keys of the rows PostgreSQL's SQL reads before the deletion"
		},
		kept: [],
		kills: []
	}
)
