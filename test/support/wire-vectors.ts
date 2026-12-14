/**
 * The wire's timestamp vectors, read from a live PostgreSQL 19 session, and the checks every timestamp codec must pass:
 * packages/run's wire and kit (test/pg/run/wire.test.ts) and the emitted codecs (T2's chunks) run the same checks, so
 * neither ships timestamp text the server reads differently. No vector is a golden: each is PostgreSQL's own output
 * and its own `extract(epoch)`, computed in the session's zone.
 */

import { assert } from "@bjornpagen/testing/assert"
import { assertThat, setOf } from "@bjornpagen/testing/matcher"
import { Array as Arr, Effect } from "effect"

/** A timestamp codec under test. */
export interface WireCodecs {
	/** timestamp_out's text, any zone, as microseconds since the Unix epoch; throws on text PostgreSQL cannot print. */
	readonly readTimestamp: (cell: string) => bigint
	/** Microseconds as the text parameter, `YYYY-MM-DD HH:MM:SS.ffffff+00` (` BC` for years at or before 0). */
	readonly writeTimestamp: (micros: bigint) => string
	/** Microseconds as JSON's text: the parameter's form without the offset. */
	readonly jsonTimestamp: (micros: bigint) => string
	/** JSON's text as microseconds; throws on a text carrying an offset. */
	readonly readJsonTimestamp: (text: string) => bigint
	/** The canonical key of `attempts(item text, at timestamptz)` from its key columns' texts as the stream sent them. */
	readonly keyOfCells: (cells: ReadonlyArray<string>) => string
}

/** The session the checks query: one statement at a time, each row its cells' texts. */
export interface Session {
	readonly rows: (
		text: string,
		values: ReadonlyArray<string>
	) => Effect.Effect<ReadonlyArray<ReadonlyArray<string>>>
}

/**
 * Every 9 months from 1800 to 2100 at four microsecond offsets, then 1 BC, 0001-03-01, year 12345 and 2000: each
 * printed as timestamptz in the session's zone, its epoch microseconds, and its UTC wall time as a plain timestamp.
 */
const vectorsText =
	"WITH ts(t) AS (" +
	" SELECT (generate_series(timestamp '1800-01-01 00:00:00', timestamp '2100-01-01 00:00:00', interval '9 months') AT TIME ZONE 'UTC')" +
	" + microseconds * interval '1 microsecond' FROM (VALUES (0), (1), (350000), (123456)) AS u(microseconds)" +
	" UNION ALL SELECT unnest(ARRAY['0001-01-01 00:00:00.1+00 BC', '0001-03-01+00', '12345-12-11 00:00:00.123456+00'," +
	" '2000-01-01 00:00:00+00']::timestamptz[])" +
	") SELECT t::text, (extract(epoch FROM t) * 1000000)::numeric(23, 0)::text, (t AT TIME ZONE 'UTC')::text FROM ts"

/** What `codec` answers for `input`, or why it threw. */
const attempted = <A>(
	codec: () => A
): { readonly tag: "Value"; readonly value: A } | { readonly tag: "Threw" } => {
	try {
		return { tag: "Value", value: codec() }
	} catch {
		return { tag: "Threw" }
	}
}

/**
 * In `zone`: every timestamptz and plain timestamp cell reads as PostgreSQL's epoch, exactly; every epoch written as
 * the text parameter binds to the same timestamp (PostgreSQL's own epoch of it) and reads back; its JSON text reads back
 * and the parameter's text, carrying an offset, is no JSON timestamp. Answers the cells read.
 */
export const checkZone = (
	session: Session,
	codecs: WireCodecs,
	zone: string
): Effect.Effect<number> =>
	Effect.gen(function* () {
		yield* session.rows("SELECT set_config('TimeZone', $1, false)", [zone])
		const rows = yield* session.rows(vectorsText, [])
		const misread = Arr.flatMap(rows, ([cell = "", epoch = "", plain = ""]) =>
			Arr.flatMap([cell, plain], (text) => {
				const read = attempted(() => codecs.readTimestamp(text))
				return read.tag === "Value" && read.value === BigInt(epoch) ? [] : [text]
			})
		)
		assert.deepEqual(misread, [], `every ${zone} cell reads as its epoch`)
		const epochs: ReadonlyArray<bigint> = Arr.map(rows, ([, epoch = ""]) => BigInt(epoch))
		const written = Arr.map(epochs, codecs.writeTimestamp)
		const back = yield* session.rows(
			"SELECT (extract(epoch FROM t) * 1000000)::numeric(23, 0)::text, t::text FROM unnest($1::timestamptz[]) WITH ORDINALITY AS u(t, n) ORDER BY n",
			[
				`{${Arr.join(
					Arr.map(written, (w) => `"${w}"`),
					","
				)}}`
			]
		)
		assert.equal(back.length, epochs.length, `every ${zone} epoch bound`)
		const unequal = Arr.flatMap(epochs, (e, i) => {
			const [epoch = "", text = ""] = back[i] ?? []
			const read = attempted(() => codecs.readTimestamp(text))
			const json = attempted(() => codecs.readJsonTimestamp(codecs.jsonTimestamp(e)))
			const offsetRefused =
				attempted(() => codecs.readJsonTimestamp(codecs.writeTimestamp(e))).tag === "Threw"
			return BigInt(epoch) === e &&
				read.tag === "Value" &&
				read.value === e &&
				json.tag === "Value" &&
				json.value === e &&
				offsetRefused
				? []
				: [codecs.writeTimestamp(e)]
		})
		assert.deepEqual(unequal, [], `every ${zone} epoch written reads back exactly`)
		return rows.length * 2
	})

/**
 * In `zone`: rows of `attempts(item text, at timestamptz)` deleted and streamed by pgoutput carry their keys in the
 * walsender's printed form; each, decoded by `keyOfCells`, equals the key of a row it deleted, decoded from the same
 * rows read by SQL. `changedKeys` deletes the rows, streams the deletion and answers the key texts the stream sent.
 * Answers the keys streamed.
 */
export const checkWatchKeys = (
	session: Session,
	codecs: WireCodecs,
	zone: string,
	changedKeys: Effect.Effect<ReadonlyArray<ReadonlyArray<string>>>
): Effect.Effect<number> =>
	Effect.gen(function* () {
		yield* session.rows("SELECT set_config('TimeZone', $1, false)", [zone])
		yield* session.rows(
			"INSERT INTO public.attempts SELECT 'item', timestamptz '2026-01-10 12:00:00+00' + trunc(123456::numeric, -digits) * interval '1 microsecond' FROM generate_series(0, 6) AS g(digits)",
			[]
		)
		const rows = yield* session.rows("SELECT item, at::text FROM public.attempts", [])
		const held = Arr.map(rows, codecs.keyOfCells)
		const streamed = yield* changedKeys
		assert.equal(streamed.length, rows.length, `every ${zone} deletion streamed`)
		assertThat(Arr.map(streamed, codecs.keyOfCells), setOf(held))
		return streamed.length
	})
