/**
 * The runtime's date and timestamp codec against PostgreSQL 19's own (packages/run/src/calendar.ts, read by wire.ts,
 * written by kit.ts): every date and timestamp text PostgreSQL prints under the login's settings (TimeZone UTC,
 * DateStyle ISO) reads back as the day count or microseconds PostgreSQL computes for it, and every value the encoder
 * writes is read by PostgreSQL as that same value. Each span is one query of values PostgreSQL itself generates:
 *
 * - every day of one 400-year Gregorian cycle (146,097 days, from 2000-01-01);
 * - the first 4,000 finite days (from 4714-11-24 BC, Julian day zero) and the 4,000 days around 0001-01-01;
 * - the last 4,000 finite dates (to 5874897-12-31);
 * - 20,000 timestamptz values 123,457 microseconds apart across 1970-01-01, fractions of every length;
 * - the first and last finite timestamps and 20,000 values 86,400,000,123 microseconds apart before 1 AD.
 *
 * Oracle: PostgreSQL 19 itself: its text of each value, its own day count (date minus 1970-01-01) and its own microseconds since
 * 1970 (counted from its own 2000-01-01 epoch, as its extract of a Unix epoch loses the last microsecond near the end), and its reading of the encoder's text.
 *
 * Features: each span.
 */

import { kit, wire } from "@bjornpagen/grizzle-run"
import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { type Case, property } from "@bjornpagen/testing/property"
import {
	Database,
	type PgMember,
	Template,
	type TemplateDatabase
} from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, String as Str } from "effect"
import * as Pg from "pg"

/**
 * The CPU a worker may spend building the template: an empty database.
 *
 * @limitKind provisional
 * @owner the runtime's PostgreSQL tests (test/pg/run)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 10_000

/** An empty database: the codec's queries read only values PostgreSQL generates. */
const empty = Template.database({
	declaredIn: import.meta,
	name: "calendar",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: (_: TemplateDatabase) => Effect.void
})

const superuser = (member: PgMember, database: string) =>
	Effect.acquireRelease(
		Effect.promise(() => {
			const client = new Pg.Client({
				host: member.socket,
				port: member.port,
				user: bootstrapSuperuser(),
				database
			})
			return client.connect().then(() => client)
		}),
		(client) => Effect.promise(() => client.end())
	)

const spans = [
	"a Gregorian cycle of dates",
	"the first dates and those around 1 AD",
	"the last dates",
	"timestamps with fractions across 1970",
	"timestamps at the ends and before 1 AD"
] as const
type Span = (typeof spans)[number]

/** Each span's query: rows of (text, value), the value PostgreSQL's day count or epoch microseconds as text. */
const queryOf: Readonly<Record<Span, string>> = {
	"a Gregorian cycle of dates":
		"SELECT d::text AS t, (d - date '1970-01-01')::text AS v FROM generate_series(0, 146096) AS g(n), LATERAL (SELECT date '2000-01-01' + g.n AS d) AS x",
	"the first dates and those around 1 AD":
		"SELECT d::text AS t, (d - date '1970-01-01')::text AS v FROM (SELECT date '4714-11-24 BC' + g.n AS d FROM generate_series(0, 3999) AS g(n) UNION ALL SELECT date '0006-06-01 BC' + g.n FROM generate_series(0, 3999) AS g(n)) AS x",
	"the last dates":
		"SELECT d::text AS t, (d - date '1970-01-01')::text AS v FROM (SELECT date '5874897-12-31' - g.n AS d FROM generate_series(0, 3999) AS g(n)) AS x",
	"timestamps with fractions across 1970":
		"SELECT ts::text AS t, (trunc(extract(epoch FROM (ts - timestamptz '2000-01-01 00:00:00+00')) * 1000000) + 946684800000000)::text AS v FROM (SELECT timestamptz '1969-12-31 23:00:00+00' + g.n * interval '123457 microseconds' AS ts FROM generate_series(0, 19999) AS g(n)) AS x",
	"timestamps at the ends and before 1 AD":
		"SELECT ts::text AS t, (trunc(extract(epoch FROM (ts - timestamptz '2000-01-01 00:00:00+00')) * 1000000) + 946684800000000)::text AS v FROM (SELECT timestamptz '4714-11-24 00:00:00+00 BC' AS ts UNION ALL SELECT timestamptz '294276-12-31 23:59:59.999999+00' UNION ALL SELECT timestamptz '0001-01-01 00:00:00+00 BC' - g.n * interval '86400000123 microseconds' FROM generate_series(0, 19999) AS g(n)) AS x"
}

const isDateSpan = (s: Span): boolean => !Str.startsWith("timestamps")(s)

/** PostgreSQL's text of each date or timestamp reads back as its own value, and reads the encoder's text as it. */
export const everyDateAndTimestampPostgresPrintsReadsBackAsItsValueAndTheEncodersTextAsIt =
	property.exhaust(
		finite((source) => source.draw(element(spans))),
		{
			needs: { db: Database.fresh(empty) },
			situations: [...spans] satisfies ReadonlyArray<Reached<Span>>,
			check:
				({ db }, c: Case<Span>) =>
				(span) =>
					Effect.scoped(
						Effect.gen(function* () {
							const clone = yield* db
							const client = yield* superuser(clone.member, clone.name)
							yield* Effect.promise(() =>
								client.query("SET TimeZone = 'UTC'; SET DateStyle = 'ISO, YMD'")
							)
							const { rows } = yield* Effect.promise(() =>
								client.query<{ readonly t: string; readonly v: string }>(queryOf[span])
							)
							const date = isDateSpan(span)
							const misread = Arr.filter(rows, (r) =>
								date ? wire.date(r.t) !== Number(r.v) : wire.timestamp(r.t) !== BigInt(r.v)
							)
							assert.deepEqual(Arr.take(misread, 3), [], "every text reads back as its value")
							const written = Arr.map(rows, (r) => {
								const encoded = date
									? kit.encode(64, (k) => k.date(Number(r.v), []))
									: kit.encode(64, (k) => k.timestamp(BigInt(r.v), []))
								return encoded.tag === "Encoded" ? encoded.value : `refused ${r.t}`
							})
							const back = yield* Effect.promise(() =>
								client.query<{ readonly v: string }>(
									date
										? "SELECT (w::date - date '1970-01-01')::text AS v FROM unnest($1::text[]) WITH ORDINALITY AS u(w, i) ORDER BY i"
										: "SELECT (trunc(extract(epoch FROM (w::timestamptz - timestamptz '2000-01-01 00:00:00+00')) * 1000000) + 946684800000000)::text AS v FROM unnest($1::text[]) WITH ORDINALITY AS u(w, i) ORDER BY i",
									[written]
								)
							)
							assert.deepEqual(
								Arr.map(back.rows, (r) => r.v),
								Arr.map(rows, (r) => r.v),
								"PostgreSQL reads every encoded text as its value"
							)
							c.note(span)
						})
					),
			oracle: {
				kind: "second-implementation",
				name: "PostgreSQL 19's date and timestamptz input and output under TimeZone UTC and DateStyle ISO"
			},
			box: "PostgreSQL's own generated dates and timestamptz values: a whole Gregorian cycle, the first and last finite values, the days around 1 AD, and fractional microseconds across 1970",
			kept: [],
			kills: [
				{
					file: "packages/run/src/wire.ts",
					original:
						'Option.getOrThrowWith(calendar.timestampFromText(Str.replace(utcSuffix, "$1$2")(cell)), () =>',
					replacement: "Option.getOrThrowWith(calendar.timestampFromText(cell), () =>",
					why: "A timestamptz cell's +00 is read as part of the clock, so every UTC timestamp PostgreSQL returns is unreadable."
				},
				{
					file: "packages/run/src/calendar.ts",
					original: "	const year = y > 0n ? y : 1n - y",
					replacement: "	const year = y",
					why: "A date before 1 AD is written as an astronomical year with no era, which PostgreSQL reads a year later and in the wrong era."
				}
			]
		}
	)
