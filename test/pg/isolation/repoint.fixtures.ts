/** What the property of repoint.test.ts reads: its cases, an installation's capture and judge, a folder that moves
 * them to new versions, and a run of it beside writers. */

import { assert, defined } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect, Fiber, Formatter, Result } from "effect"
import { quoteIdent } from "#compiler/core/text.ts"
import {
	type Catalogued,
	cataloguedOf,
	folderStep,
	type StepFile
} from "#compiler/deploy/ledger/compat.ts"
import type { ObjectName, SqlStatement } from "#compiler/sql/ast.ts"
import { printStatement } from "#compiler/sql/print.ts"
import { textOfValue } from "#test/support/schedules/actors.ts"
import type { RawSession } from "#test/support/substrate/session.ts"
import { ownerSession, Substrate } from "#test/support/substrate/substrate.ts"

/** Which triggers the folder moves to version 2: the capture alone, the judge alone, or both, in either order. */
const arms = ["capture", "judge", "capture then judge", "judge then capture"] as const
type Arm = (typeof arms)[number]

/**
 * How the folder moves them:
 * - `repoint`: each new version created by plain CREATE FUNCTION, then the capture's trigger moved by CREATE OR REPLACE
 *   TRIGGER and the judge's constraint trigger by DROP TRIGGER and CREATE CONSTRAINT TRIGGER, in one transactional file
 *   (deploy/diff/diff.ts, the drafted form);
 * - `apart`: the same statements in a file of statements apart, each its own transaction;
 * - `rebody`: each version-1 function replaced in place by CREATE OR REPLACE FUNCTION with version 2's body, its
 *   trigger left as it stands, in one transactional file.
 */
const forms = ["repoint", "apart", "rebody"] as const
type Form = (typeof forms)[number]

/** A case: the triggers the folder moves, and how. */
export interface RepointCase {
	readonly arm: Arm
	readonly form: Form
}

export const repointCases: Gen<RepointCase> = (s) => ({
	arm: s.draw(element(arms)),
	form: s.draw(element(forms))
})

/** What a case reached. */
export type RepointFeature =
	| "a capture's repoint"
	| "a constraint trigger's repoint"
	| "both repointed in one folder"
	| "the folder waits out a writer that has captured"
	| "a compatible folder"
	| "a breaking folder"
	| "a rebody splits a writer across versions"
	| "a repoint apart leaves a writer unjudged"

/** The case's objects: the client table writers write, the internals schema, its log, its marker and functions. */
interface Installed {
	readonly root: string
	readonly internals: string
	readonly item: ObjectName
	readonly marker: ObjectName
	readonly seen: ObjectName
}

const fn = (i: Installed, name: string): ObjectName => ({ schema: i.internals, name })

/** A function that logs `what` at `version` in its transaction, and for a capture also arms the judge's marker, as
 * grizzle's capture arms it (physical/ddl/rules.ts). */
const functionSql = (
	i: Installed,
	head: "CREATE FUNCTION" | "CREATE OR REPLACE FUNCTION",
	name: string,
	what: "capture" | "judge",
	version: "v1" | "v2"
): string => {
	const arm =
		what === "capture"
			? ` INSERT INTO ${q(i.marker)} VALUES (1);`
			: ""
	return `${head} ${q(fn(i, name))}() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $body$BEGIN INSERT INTO ${q(i.seen)} VALUES (pg_catalog.txid_current(), '${what}', '${version}');${arm} RETURN NULL; END$body$`
}

const q = (name: ObjectName): string => `${quoteIdent(name.schema)}.${quoteIdent(name.name)}`

const captureTrigger = "__capture_insert"
const judgeTrigger = "__judge"

/** The capture's trigger over `function`, as physical/ddl/rules.ts creates one. */
const capture = (i: Installed, function_: ObjectName) =>
	({
		kind: "createTransitionTrigger",
		name: captureTrigger,
		table: i.item,
		event: "insert",
		function: function_,
		twin: { kind: "alone" }
	}) as const

/** The judge's constraint trigger on its marker over `function`, as physical/ddl/rules.ts creates it. */
const judge = (i: Installed, function_: ObjectName): SqlStatement => ({
	kind: "createConstraintTrigger",
	name: judgeTrigger,
	table: i.marker,
	events: [{ kind: "insert" }],
	when: [],
	function: function_
})

/** Version 1 installed: the table, the internals schema's log and marker, both functions and both triggers. */
const installSql = (i: Installed): ReadonlyArray<string> => [
	`CREATE TABLE ${q(i.item)} (a int4 NOT NULL)`,
	`CREATE TABLE ${q(i.seen)} (tx int8 NOT NULL, what text NOT NULL, version text NOT NULL)`,
	`CREATE TABLE ${q(i.marker)} (n int4 NOT NULL)`,
	functionSql(i, "CREATE FUNCTION", "capture", "capture", "v1"),
	functionSql(i, "CREATE FUNCTION", "judge", "judge", "v1"),
	printStatement(capture(i, fn(i, "capture"))),
	printStatement(judge(i, fn(i, "judge")))
]

/** The case's folder's statements, in order. */
const folderSql = (i: Installed, c: RepointCase): ReadonlyArray<string> => {
	const moves: ReadonlyArray<"capture" | "judge"> = (() => {
		switch (c.arm) {
			case "capture":
				return ["capture"]
			case "judge":
				return ["judge"]
			case "capture then judge":
				return ["capture", "judge"]
			case "judge then capture":
				return ["judge", "capture"]
		}
	})()
	if (c.form === "rebody") {
		return Arr.map(moves, (m) => functionSql(i, "CREATE OR REPLACE FUNCTION", m, m, "v2"))
	}
	return [
		...Arr.map(moves, (m) => functionSql(i, "CREATE FUNCTION", `${m}_v2`, m, "v2")),
		...Arr.flatMap(moves, (m): ReadonlyArray<string> =>
			m === "capture"
				? [printStatement({ kind: "repointTrigger", trigger: capture(i, fn(i, "capture_v2")) })]
				: [
						printStatement({
							kind: "dropTrigger",
							name: judgeTrigger,
							table: i.marker,
							ifExists: false
						}),
						printStatement(judge(i, fn(i, "judge_v2")))
					]
		)
	]
}

/** What the catalog holds of the internals schema's functions and the case's triggers (deploy/ledger/compat.ts
 * Catalogued), read as migrate's pre-check reads it. */
const catalogued = (session: RawSession, i: Installed) =>
	Effect.gen(function* () {
		const functions = yield* session.values(
			"SELECT p.proname::pg_catalog.text FROM pg_catalog.pg_proc AS p JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace WHERE n.nspname = $1::pg_catalog.text",
			[i.internals]
		)
		const triggers = yield* session.values(
			"SELECT n.nspname::pg_catalog.text, c.relname::pg_catalog.text, g.tgname::pg_catalog.text, pg_catalog.pg_get_triggerdef(g.oid) FROM pg_catalog.pg_trigger AS g JOIN pg_catalog.pg_class AS c ON c.oid = g.tgrelid JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace WHERE NOT g.tgisinternal AND n.nspname = ANY ($1::pg_catalog.text[])",
			[`{${i.root},${i.internals}}`]
		)
		const text = (v: unknown) => String(textOfValue(v))
		return cataloguedOf({
			internals: i.internals,
			functions: Arr.map(functions, (r) => text(r[0])),
			triggers: Arr.map(triggers, (r) => ({
				schema: text(r[0]),
				table: text(r[1]),
				name: text(r[2]),
				definition: text(r[3])
			}))
		}) satisfies Catalogued
	})

/** The backends `pid` waits on. */
const blockersSql = "SELECT pg_catalog.pg_blocking_pids($1::pg_catalog.int4)::pg_catalog.text"

/** Runs `sql` on `session`, and answers once it ends (`ended`, its result held by `fiber`, a refusal such as a
 * deadlock among them) or waits on another backend (`blocked`, the statement still running as `fiber`). The observer's
 * reads are never cut off midway: the fiber is polled between them. */
const sendWatched = (session: RawSession, observer: RawSession, sql: string) =>
	Effect.gen(function* () {
		const fiber = yield* session.query(sql, []).pipe(Effect.result, Effect.forkChild)
		for (;;) {
			if (fiber.pollUnsafe() !== undefined) {
				return { state: "ended" as const, fiber }
			}
			const [row] = yield* observer.values(blockersSql, [session.pid])
			if (textOfValue(defined(defined(row, "a row")[0], "a value")) !== "{}") {
				return { state: "blocked" as const, fiber }
			}
			yield* Effect.yieldNow
		}
	})

/** A writer's one transaction: its id, one row written, committed; `refused` where PostgreSQL ended it otherwise. */
const writeOnce = (session: RawSession, i: Installed, n: number) =>
	Effect.gen(function* () {
		yield* session.begin
		const [row] = yield* session.values("SELECT pg_catalog.txid_current()::pg_catalog.text", [])
		const tx = String(textOfValue(defined(defined(row, "a row")[0], "a value")))
		yield* session.query(`INSERT INTO ${q(i.item)} VALUES (${n})`, [])
		yield* session.commit
		return tx
	}).pipe(
		Effect.result,
		Effect.flatMap((r) =>
			Result.isSuccess(r)
				? Effect.succeed({ kind: "committed" as const, tx: r.success })
				: Effect.as(Effect.ignore(session.rollback), { kind: "refused" as const })
		)
	)

/**
 * Runs `c`: installs version 1, opens a writer W0 that writes one row (its capture logged, its judge queued) and holds
 * its transaction; then runs the folder statement by statement (in one transaction, or each alone for `apart`), and
 * where a statement waits on W0, W0 writes a second row and commits; after each statement that ends, a writer of its
 * own writes one row in a transaction of its own, which waits on the folder where it must. Once everything ends, every
 * committed writer's log is read: where the recogniser classes the folder compatible, each was judged, and every
 * function it ran was version 1's, or every one was the version the folder leaves.
 */
export const runRepoint = (c: RepointCase, note: (f: RepointFeature) => void) =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const root = yield* substrate.schema({ create: true, label: "repoint" })
		const internals = yield* substrate.schema({ create: true, label: "repointi" })
		const i: Installed = {
			root,
			internals,
			item: { schema: root, name: "item" },
			marker: { schema: internals, name: "judge_marker" },
			seen: { schema: internals, name: "seen" }
		}
		const observer = yield* substrate.session({ ...ownerSession(), label: "observer" })
		for (const sql of installSql(i)) {
			yield* observer.query(sql, [])
		}
		const statements = folderSql(i, c)
		const file: StepFile = {
			name: "01-validate.sql",
			standing: { mode: c.form === "apart" ? "apart" : "transaction" },
			statements
		}
		const step = folderStep([file], yield* catalogued(observer, i))
		note(step.kind === "compatible" ? "a compatible folder" : "a breaking folder")
		const changes = { capture: c.arm !== "judge", judge: c.arm !== "capture" }
		if (c.form !== "rebody") {
			if (changes.capture) {
				note("a capture's repoint")
			}
			if (changes.judge) {
				note("a constraint trigger's repoint")
			}
			if (changes.capture && changes.judge) {
				note("both repointed in one folder")
			}
		}
		const w0 = yield* substrate.session({ ...ownerSession(), label: "w0" })
		const migrator = yield* substrate.session({ ...ownerSession(), label: "migrator" })
		yield* w0.begin
		const [w0Row] = yield* w0.values("SELECT pg_catalog.txid_current()::pg_catalog.text", [])
		const w0Tx = String(textOfValue(defined(defined(w0Row, "a row")[0], "a value")))
		yield* w0.query(`INSERT INTO ${q(i.item)} VALUES (0)`, [])
		let w0Open = true
		const w0Ends = Effect.gen(function* () {
			yield* w0.query(`INSERT INTO ${q(i.item)} VALUES (0)`, [])
			yield* w0.commit
			return w0Tx
		}).pipe(Effect.result)
		let w0Outcome: { readonly kind: "committed"; readonly tx: string } | { readonly kind: "refused" } = {
			kind: "refused"
		}
		const writers: Array<
			Fiber.Fiber<{ readonly kind: "committed"; readonly tx: string } | { readonly kind: "refused" }>
		> = []
		if (file.standing.mode === "transaction") {
			yield* migrator.begin
		}
		let migrated = true
		for (const [n, sql] of statements.entries()) {
			const sent = yield* sendWatched(migrator, observer, sql)
			if (sent.state === "blocked" && w0Open) {
				note("the folder waits out a writer that has captured")
				const ended = yield* w0Ends
				w0Open = false
				w0Outcome = Result.isSuccess(ended)
					? { kind: "committed", tx: ended.success }
					: { kind: "refused" }
			}
			const done = yield* Fiber.join(sent.fiber)
			if (Result.isFailure(done)) {
				migrated = false
				break
			}
			const writer = yield* substrate.session({ ...ownerSession(), label: `w${n + 1}` })
			writers.push(yield* Effect.forkChild(writeOnce(writer, i, n + 1)))
		}
		if (w0Open) {
			const ended = yield* w0Ends
			w0Outcome = Result.isSuccess(ended)
					? { kind: "committed", tx: ended.success }
					: { kind: "refused" }
		}
		if (file.standing.mode === "transaction") {
			yield* migrated ? Effect.ignore(migrator.commit) : Effect.ignore(migrator.rollback)
		}
		const outcomes = [w0Outcome, ...(yield* Effect.forEach(writers, Fiber.join))]
		const committed = Arr.flatMap(outcomes, (o) => (o.kind === "committed" ? [o.tx] : []))
		const logged = yield* observer.values(
			`SELECT tx::pg_catalog.text, what, version FROM ${q(i.seen)} ORDER BY tx, what, version`,
			[]
		)
		const rows = Arr.map(logged, (r) => Arr.map(r, (v) => String(textOfValue(v))))
		const after = {
			capture: migrated && changes.capture ? "v2" : "v1",
			judge: migrated && changes.judge ? "v2" : "v1"
		}
		const faults: Array<string> = []
		for (const tx of committed) {
			const own = Arr.filter(rows, (r) => r[0] === tx)
			const versions = (what: string) =>
				Arr.dedupe(Arr.flatMap(own, (r) => (r[1] === what ? [defined(r[2], "a version")] : [])))
			const captures = versions("capture")
			const judges = versions("judge")
			if (judges.length === 0) {
				faults.push(`writer ${tx} committed unjudged`)
				if (c.form === "apart") {
					note("a repoint apart leaves a writer unjudged")
				}
				continue
			}
			const [cv, ...cs] = captures
			const [jv, ...js] = judges
			const whole =
				cs.length === 0 &&
				js.length === 0 &&
				((cv === "v1" && jv === "v1") || (cv === after.capture && jv === after.judge))
			if (!whole) {
				faults.push(`writer ${tx} ran captures ${captures.join(",")} and judges ${judges.join(",")}`)
				if (c.form === "rebody") {
					note("a rebody splits a writer across versions")
				}
			}
		}
		if (step.kind === "compatible") {
			assert.deepEqual(
				faults,
				[],
				`a compatible folder leaves every writer judged, wholly before it or wholly after it\n${Formatter.format(c)}\n${statements.join(";\n")}`
			)
		}
	})
