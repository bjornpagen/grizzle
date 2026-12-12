/**
 * What read-cost.test.ts reads: its schema and template, the rows it reads, and the client CPU of a warm one-row keyed
 * read beside node-postgres's own read of the same row.
 */

import { assert } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect, Layer, Number as Num, Redacted, String as Str } from "effect"
import { Client } from "pg"
import { Db } from "#adapter/public/db.ts"
import { int4 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import type { rowSizes } from "#test/pg/adapter/read-cost.dictionary.ts"
import { pgPin } from "#test/support/env.ts"
import type { Generated } from "#test/support/install-migrate.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { sourcedDbLayer } from "#test/support/live-layer.ts"
import { clusterConnection, poolHolding } from "#test/support/pg.ts"
import { fixtureTemplate, openedIn } from "#test/support/pg/reads/support.ts"
import type { SubstrateCase } from "#test/support/substrate/substrate.ts"

/** A document's body: any text. */
const Body = str.regex("^.*$", "su")

const Doc = relation("Doc", { id: int4, body: Body }, ["id"])

/** One relation, read by its key. */
const Docs = schema("read_cost", [Doc], [])

/** The login's one program: a read of one document's body by its key. */
const programs = Object.freeze({
	read: query(Docs).rule((r) => {
		const { body } = v(Doc, "doc")
		return r.match(Doc, { id: param("id", int4), body }).find({ body })
	})
})

const costInstall = Object.freeze({ label: "read_cost", programs })

/** Docs installed as `grizzle generate` drafts it, once per member: the template every case clones. */
export const readCostTemplate = fixtureTemplate(import.meta, Docs, costInstall)

/** The rows a case reads (read-cost.dictionary.ts rowSizes). */
export type RowSize = (typeof rowSizes)[number]

/**
 * Each row's body length, in characters, all ASCII.
 *
 * @limitKind derived
 * @owner read-cost.fixtures.ts
 * @unit characters of a body, one byte each
 * @scope the row each case reads
 * @derivation QTI-service's replyOf answers one row of about 10 kB (its student path); 1 MB is a hundred of them, a
 *   row whose bytes cost far more than the call around them
 */
const bodyLength: { readonly [S in RowSize]: number } = { "10 kB": 10_000, "1 MB": 1_000_000 }

/**
 * The calls one round of a case makes of each read, between two readings of the process's CPU: enough that the clock's
 * grain is under a hundredth of a round.
 *
 * @limitKind derived
 * @owner read-cost.fixtures.ts
 * @unit calls of a read
 * @scope one round of one case
 * @derivation process.cpuUsage counts microseconds; a 10 kB read costs tens of them, a 1 MB read thousands
 */
const roundCalls: { readonly [S in RowSize]: number } = { "10 kB": 200, "1 MB": 4 }

/**
 * The rounds each read is measured in, alternating: each round grizzle's read and then node-postgres's, side by side
 * under whatever else the machine runs then, so their ratio in a round is the two reads' own, and the median of a dozen
 * rounds' ratios is the reads' ratio, whatever the machine's load does to either between rounds.
 *
 * @limitKind derived
 * @owner read-cost.fixtures.ts
 * @unit rounds
 * @scope one case
 * @derivation the least of each read over twelve rounds moved apart by up to 3 times at load 300 to 500 (node-postgres
 *   8 to 20 us, grizzle 170 to 310), each read's least in a different round; a round's ratio pairs the two in one moment
 */
const rounds = 12

/**
 * The case's cost: the median over its rounds of grizzle's user-mode CPU per call over node-postgres's in the same round,
 * and each read's median per call, in microseconds, which the ratio is read beside.
 */
interface ReadCost {
	readonly ratio: number
	readonly grizzle: number
	readonly pg: number
}

/** The median of `values`, at least one. */
const median = (values: ReadonlyArray<number>): number => {
	const sorted = Arr.sort(values, Num.Order)
	const low = sorted[Math.floor((sorted.length - 1) / 2)] ?? 0
	const high = sorted[Math.ceil((sorted.length - 1) / 2)] ?? 0
	return (low + high) / 2
}

/** The user-mode CPU, in microseconds, of `calls` runs of `call`. */
const userMicros = <E, R>(calls: number, call: Effect.Effect<void, E, R>) =>
	Effect.gen(function* () {
		const before = process.cpuUsage()
		for (let i = 0; i < calls; i++) {
			yield* call
		}
		return process.cpuUsage(before).user
	})

/**
 * The case's row installed and read warm by its key: grizzle's served read, once, over a pool of one TLS session; and
 * node-postgres's read of the same row on a TLS client of its own, the read's statement prepared by name, one Bind and
 * Execute a call, its row decoded as texts. Each is measured in alternating rounds (`rounds`), and the case's cost is
 * the median of the rounds' ratios (ReadCost).
 */
export const readCostOf = (taken: SubstrateCase<Generated>, size: RowSize) =>
	Effect.gen(function* () {
		const body = Str.repeat(bodyLength[size])("x")
		const o = yield* openedIn(Docs, { Doc: [{ id: 1, body }] }, costInstall, taken)
		const context = yield* Layer.build(
			sourcedDbLayer(o.installed, {
				...clusterConnection(
					o.installed.cluster,
					o.installed.database,
					o.installed.as(o.server).password
				),
				pool: poolHolding(o.served.login, 1),
				login: o.served.login
			})
		)
		const db = yield* Effect.provideContext(Db.open(o.served.login.roles.app, {}), context)
		const grizzle = db.workload.read.once({ params: { id: 1 }, facts: {} }).pipe(
			Effect.map((rows) => {
				assert.deepEqual(
					Arr.map(Arr.fromIterable(rows), (row) => row.body.length),
					[body.length],
					"the read answers its document"
				)
			}),
			Effect.provideContext(context)
		)
		const owner = taken.substrate.owner
		const client = new Client({
			host: pgPin.host,
			port: o.installed.cluster.port,
			database: o.installed.database,
			user: owner.role,
			password: Redacted.value(owner.password),
			ssl: { ca: o.installed.cluster.tls.ca, servername: pgPin.host, rejectUnauthorized: true }
		})
		yield* Effect.acquireRelease(
			Effect.promise(() => client.connect()),
			() => Effect.promise(() => client.end())
		)
		const sql = `SELECT d.body FROM ${namesOf(o.installed).table(Doc)} AS d WHERE d.id = $1::int4`
		const pg = Effect.map(
			Effect.promise(() =>
				client.query({ name: "read", text: sql, values: [1], rowMode: "array" })
			),
			(answered) => {
				assert.equal(String(answered.rows[0]?.[0]).length, body.length, "pg answers the document")
			}
		)
		const calls = roundCalls[size]
		yield* userMicros(calls, grizzle)
		yield* userMicros(calls, pg)
		const measured: Array<{ readonly grizzle: number; readonly pg: number }> = []
		for (let round = 0; round < rounds; round++) {
			const g = yield* userMicros(calls, grizzle)
			const p = yield* userMicros(calls, pg)
			measured.push({ grizzle: g / calls, pg: p / calls })
		}
		return {
			ratio: median(Arr.map(measured, (m) => m.grizzle / m.pg)),
			grizzle: median(Arr.map(measured, (m) => m.grizzle)),
			pg: median(Arr.map(measured, (m) => m.pg))
		} satisfies ReadCost
	})
