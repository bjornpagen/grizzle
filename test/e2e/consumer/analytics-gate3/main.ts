/**
 * The GATE3 consumer's program: analytics's generated writes and reads run through grizzle's runtime, each as its own
 * principal's login ("only grizzle writes"). One command per run, its outcome one JSON line `{"command", "value"}`:
 *
 *   node main.ts populate       fixture.ts `populate`: the world every case reads
 *   node main.ts case <name>    one case's acts in order (fixture.ts `cases`)
 *
 * An act's answer is `{"label", "written"}`, `{"label", "refused": constraint}` or `{"label", "failed": tag, "kind"}` for a
 * call, and `{"label", "rows": [[cell, ...]]}` or `{"label", "failed": tag, "kind"}` for a read, every cell its text in
 * the world's symbols (fixture.ts). Timestamps a call stamped are named by the case's `stamped` calls, in order, against
 * the distinct timestamps its reads answered, ascending.
 */

import { createHash } from "node:crypto"
import { Deadline, load, NodeDb, principal, read, write } from "@bjornpagen/grizzle/run"
import { Duration, Effect, Either, type Layer } from "effect"
import * as m from "./analytics-gate3.schema.g.js"
import {
	type Arg,
	type Case,
	type CaseName,
	cases,
	digestSymbols,
	type Input,
	populate,
	type Act,
	type SumValue,
	timestamps,
	type Who
} from "./fixture.ts"

const env = (name: string): string => {
	const value = process.env[name]
	if (value === undefined || value === "") {
		throw new Error(`the environment names no ${name}`)
	}
	return value
}

const connection = {
	host: env("PGHOST"),
	port: Number(env("PGPORT")),
	database: env("PGDATABASE"),
	user: env("PGUSER")
}

const hexOf = (symbol: string): string => createHash("sha256").update(symbol, "utf8").digest("hex")
/** A symbol's sha256 as PostgreSQL's input text of one. */
const digestOf = (symbol: string): string => `\\x${hexOf(symbol)}`
const byHex = new Map(digestSymbols.map((s) => [hexOf(s), s]))

const millis = (text: string): number => {
	const iso = text.replace(" ", "T").replace(/([+-]\d\d)$/, "$1:00")
	return Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : `${iso}Z`)
}
const timestampOf = (symbol: keyof typeof timestamps): string => timestamps[symbol]
const symbolOfTimestamp = (value: string): string =>
	Object.entries(timestamps).find(([, t]) => millis(t) === millis(value))?.[0] ??
	`unknown timestamp ${value}`

const sumOf = (value: SumValue) => ({ tag: value.tag, ...value.attributes })
const sumText = (value: Readonly<Record<string, unknown>>): string => {
	const { tag, ...attributes } = value
	const inner = Object.entries(attributes)
		.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
		.map(([k, v]) => `${k}=${String(v)}`)
		.join(", ")
	return `${String(tag)}(${inner})`
}

/** A float4's shortest decimal text, the one PostgreSQL prints. */
const float4Text = (n: number): string => {
	for (let digits = 1; digits <= 9; digits += 1) {
		const text = String(Number(n.toPrecision(digits)))
		if (Math.fround(Number(text)) === n) {
			return text
		}
	}
	return String(n)
}

const logins = {
	Copy: NodeDb.layer({ login: m.analytics_copy, connection, deploymentId: "e2e" }),
	Keeper: NodeDb.layer({ login: m.analytics_retention, connection, deploymentId: "e2e" }),
	Flows: NodeDb.layer({ login: m.analytics_flows, connection, deploymentId: "e2e" }),
	Staff: NodeDb.layer({ login: m.analytics_staff, connection, deploymentId: "e2e" }),
	Seeder: NodeDb.layer({ login: m.analytics_seeder, connection, deploymentId: "e2e" })
}

const run = <A, E, R>(
	db: Layer.Layer<R>,
	effect: Effect.Effect<A, E, R | Deadline>
): Promise<Either.Either<A, E>> =>
	Effect.runPromise(
		Effect.either(effect.pipe(Deadline.within(Duration.seconds(30)))).pipe(Effect.provide(db))
	)

/** A typed failure as an act prints it: its tag and its kind, or its constraint for a write's refusal. */
const failureOf = (failure: unknown): Readonly<Record<string, string>> => {
	const f = failure as {
		readonly _tag?: unknown
		readonly kind?: unknown
		readonly constraint?: unknown
	}
	return f._tag === "Refused" && typeof f.constraint === "string"
		? { refused: f.constraint }
		: { failed: String(f._tag), kind: typeof f.kind === "string" ? f.kind : "-" }
}

const copy = principal(m.Copy, {})
const keeper = principal(m.Keeper, {})
const flows = principal(m.Flows, {})
const seeder = principal(m.Seeder, {})
const staffAs = (sub: string) => principal(m.Staff, { sub })

/** One call, as its principal, through its login. */
const call = async (who: Who, input: Input): Promise<Either.Either<unknown, unknown>> => {
	switch (input.program) {
		case "loadGenerations":
			return run(
				logins.Copy,
				load(
					m.loadGenerations,
					{
						published: input.published.map(([generation, at, standing]) => ({
							generation,
							at: timestampOf(at),
							standing: digestOf(standing)
						})),
						retired: input.retired.map(([generation, at]) => ({ generation, at: timestampOf(at) })),
						newestFacts: input.newestFacts.map(([generation, at]) => ({
							generation,
							at: timestampOf(at)
						}))
					},
					copy
				)
			)
		case "loadSittingQuestions": {
			const key = (o: (typeof input.occurrences)[number]) => ({
				generation: input.generation,
				source: "timeback",
				result: o.result
			})
			return run(
				logins.Copy,
				load(
					m.loadSittingQuestions,
					{
						occurrences: input.occurrences.map((o) => ({
							...key(o),
							user: digestOf(o.child),
							question: digestOf(o.question),
							outcome: o.questionOutcome,
							day: o.day
						})),
						positions: input.occurrences.flatMap((o) =>
							o.position.map((position) => ({ ...key(o), position }))
						),
						scores: input.occurrences.flatMap((o) =>
							o.score.map((score) => ({ ...key(o), score }))
						),
						scoreMaxes: input.occurrences.flatMap((o) =>
							o.scoreMax.map((scoreMax) => ({ ...key(o), scoreMax }))
						),
						sittings: input.occurrences.flatMap((o) =>
							o.attribution.tag === "sitting"
								? [
										{
											...key(o),
											sitting: digestOf(o.attribution.sitting),
											binding: o.attribution.binding
										}
									]
								: o.attribution.tag === "both"
									? [
											{
												...key(o),
												sitting: digestOf(o.attribution.sitting),
												binding: "attemptMatch"
											}
										]
									: []
						),
						unattributed: input.occurrences.flatMap((o) =>
							o.attribution.tag === "sitting" ? [] : [{ ...key(o), reason: o.attribution.reason }]
						)
					},
					copy
				)
			)
		}
		case "writeSnapshots":
			return run(
				logins.Flows,
				write(
					m.writeSnapshots,
					{
						snapshots: input.snapshots.map(
							([snapshot, generation, rules, answers, dataThrough]) => ({
								snapshot: digestOf(snapshot),
								generation,
								rules: digestOf(rules),
								answers,
								dataThrough
							})
						)
					},
					flows
				)
			)
		case "publishSnapshots":
			return run(
				logins.Flows,
				write(
					m.publishSnapshots,
					{
						published: input.published.map(([snapshot, at]) => ({
							snapshot: digestOf(snapshot),
							at: timestampOf(at)
						}))
					},
					flows
				)
			)
		case "writeForms":
			return run(
				logins.Flows,
				write(
					m.writeForms,
					{
						forms: [
							{
								snapshot: digestOf(input.snapshot),
								form: digestOf(input.form),
								window: input.window,
								subject: "math",
								grade: "3",
								family: "nwea-map",
								sittings: input.students,
								passedSittings: 0n,
								students: input.students,
								passedTestCoverage: "0.5"
							}
						]
					},
					flows
				)
			)
		case "writeItems":
			return run(
				logins.Flows,
				write(
					m.writeItems,
					{
						items: [
							{
								snapshot: digestOf(input.snapshot),
								form: digestOf(input.form),
								question: digestOf(input.question),
								window: input.window,
								position: 1n,
								scored: input.students,
								students: input.students,
								pValue: "0.5"
							}
						]
					},
					flows
				)
			)
		case "writeHidden":
			return run(
				logins.Flows,
				write(
					m.writeHidden,
					{
						hidden: [
							{
								snapshot: digestOf(input.snapshot),
								entity: input.entity,
								window: input.window,
								count: input.count
							}
						]
					},
					flows
				)
			)
		case "answer":
			return run(
				logins.Staff,
				write(
					m.answer,
					{ app: input.app, question: input.question, value: input.value },
					staffAs(who.principal === "Staff" ? who.sub : "")
				)
			)
		case "answerNoted":
			return run(
				logins.Staff,
				write(
					m.answerNoted,
					{ app: input.app, question: input.question, value: input.value, note: input.note },
					staffAs(who.principal === "Staff" ? who.sub : "")
				)
			)
		case "seedReview":
			return run(
				logins.Seeder,
				write(
					m.seedReview,
					{
						review: [
							{
								target: digestOf(input.target),
								author: sumOf(input.author),
								verdict: input.verdict
							}
						],
						note: input.note.map((note) => ({ target: digestOf(input.target), note }))
					},
					seeder
				)
			)
		case "seedTickets":
			return run(
				logins.Seeder,
				write(
					m.seedTickets,
					{
						tickets: input.tickets.map(([ticket, subject, origin]) => ({
							ticket,
							subject,
							origin
						})),
						files: input.files.map(([ticket, position, digest, mediaType, bytes]) => ({
							ticket,
							position,
							digest: digestOf(digest),
							mediaType,
							bytes
						})),
						acting: input.acting.map(([sub, actor]) => ({ sub, actor: sumOf(actor) }))
					},
					seeder
				)
			)
		case "readFile":
			return run(
				logins.Staff,
				write(
					m.readFile,
					{ ticket: input.ticket, file: input.file },
					staffAs(who.principal === "Staff" ? who.sub : "")
				)
			)
	}
}

/** A read's arguments, by name. */
const argsOf = (args: ReadonlyArray<Arg>): Readonly<Record<string, string | bigint>> =>
	Object.fromEntries(args.map((a) => [a.name, a.kind === "digest" ? digestOf(a.symbol) : a.value]))

/** One read, as its principal, through its login: its rows, or its typed failure. */
const ask = async (
	act: Extract<Act, { readonly tag: "read" }>
): Promise<Either.Either<ReadonlyArray<Readonly<Record<string, unknown>>>, unknown>> => {
	const a = argsOf(act.args)
	const rows = <A, E>(p: Promise<Either.Either<A, E>>) =>
		p.then((e) =>
			Either.map(
				e,
				(r) => (Array.isArray(r) ? r : [r]) as ReadonlyArray<Readonly<Record<string, unknown>>>
			)
		)
	switch (act.read) {
		case "retention":
			return rows(run(logins.Keeper, read(m.retention, {}, keeper)))
		case "newestGeneration":
			return rows(run(logins.Flows, read(m.newestGeneration, {}, flows)))
		case "answersVersion":
			return rows(run(logins.Flows, read(m.answersVersion, {}, flows)))
		case "snapshotPublished":
			return rows(
				run(logins.Flows, read(m.snapshotPublished, { snapshot: String(a.snapshot) }, flows))
			)
		case "newestFactDay":
			return rows(
				run(logins.Flows, read(m.newestFactDay, { generation: BigInt(a.generation ?? 0n) }, flows))
			)
		case "forms":
			return rows(run(logins.Flows, read(m.forms, { snapshot: String(a.snapshot) }, flows)))
		case "items":
			return rows(run(logins.Flows, read(m.items, { snapshot: String(a.snapshot) }, flows)))
		case "hidden":
			return rows(run(logins.Flows, read(m.hidden, { snapshot: String(a.snapshot) }, flows)))
		case "sittingQuestions":
		case "unattributedQuestions":
		case "unattributedCount":
		case "scoredQuestions":
		case "unscoredQuestions":
		case "questionScoreMaxes":
		case "sittingScoreTotals": {
			const input = { child: String(a.child), generation: BigInt(a.generation ?? 0n) }
			return rows(run(logins.Copy, read(m[act.read], input, copy)))
		}
		case "answersNoted":
		case "answersUnnoted": {
			const sub = act.who.principal === "Staff" ? act.who.sub : ""
			return rows(run(logins.Staff, read(m[act.read], { app: String(a.app) }, staffAs(sub))))
		}
		case "reviewsWithNotes": {
			const sub = act.who.principal === "Staff" ? act.who.sub : ""
			return rows(
				run(logins.Staff, read(m.reviewsWithNotes, { target: String(a.target) }, staffAs(sub)))
			)
		}
		case "ticketReads":
		case "ticketFileReads": {
			const sub = act.who.principal === "Staff" ? act.who.sub : ""
			return rows(
				run(logins.Staff, read(m[act.read], { ticket: BigInt(a.ticket ?? 0n) }, staffAs(sub)))
			)
		}
	}
}

const timestampText = (value: unknown): string =>
	value instanceof Date ? value.toISOString() : String(value)

/** A cell as its text in the world's symbols; `stamp` names a stamped timestamp. */
const cellOf = (column: string, value: unknown, stamp: (text: string) => string): string => {
	if (value !== null && typeof value === "object" && !(value instanceof Date)) {
		return sumText(value as Readonly<Record<string, unknown>>)
	}
	if (column === "at") {
		return stamp(timestampText(value))
	}
	if (column === "day" || column === "dataThrough") {
		return value instanceof Date ? value.toISOString().slice(0, 10) : String(value)
	}
	if (column === "scoreMax" && typeof value === "number") {
		return float4Text(value)
	}
	const text = String(value)
	const hex = /^\\x([0-9a-f]{64})$/i.exec(text)?.[1]?.toLowerCase()
	return hex === undefined ? text : (byHex.get(hex) ?? `unknown digest ${text}`)
}

/** One case's acts in order, each its answer. */
const runCase = async (c: Case): Promise<ReadonlyArray<Readonly<Record<string, unknown>>>> => {
	const done: Array<
		| {
				readonly act: Act
				readonly kind: "call"
				readonly outcome: Either.Either<unknown, unknown>
		  }
		| {
				readonly act: Extract<Act, { readonly tag: "read" }>
				readonly kind: "read"
				readonly outcome: Either.Either<ReadonlyArray<Readonly<Record<string, unknown>>>, unknown>
		  }
	> = []
	for (const act of c.acts) {
		if (act.tag === "call") {
			done.push({ act, kind: "call", outcome: await call(act.who, act.input) })
		} else {
			done.push({ act, kind: "read", outcome: await ask(act) })
		}
	}
	const stampedTexts = [
		...new Set(
			done.flatMap((d) =>
				d.kind === "read" && Either.isRight(d.outcome)
					? d.outcome.right.flatMap((row) => (row.at === undefined ? [] : [timestampText(row.at)]))
					: []
			)
		)
	].sort((a, b) => millis(a) - millis(b) || (a < b ? -1 : a > b ? 1 : 0))
	const stamp = (text: string): string =>
		c.stamped.length === 0
			? symbolOfTimestamp(text)
			: stampedTexts.length === c.stamped.length
				? (c.stamped[stampedTexts.indexOf(text)] ?? `unknown stamp ${text}`)
				: `${stampedTexts.length} stamped timestamps for ${c.stamped.length} calls`
	return done.map((d) => {
		if (Either.isLeft(d.outcome)) {
			return { label: d.act.label, ...failureOf(d.outcome.left) }
		}
		if (d.kind === "call") {
			return { label: d.act.label, written: true }
		}
		const heading = d.act.heading
		return {
			label: d.act.label,
			rows: d.outcome.right.map((row) =>
				heading.map((column) => cellOf(column, row[column], stamp))
			)
		}
	})
}

const print = (outcome: unknown): void => {
	process.stdout.write(
		`${JSON.stringify(outcome, (_, v) => (typeof v === "bigint" ? v.toString() : v))}\n`
	)
}

const [command, name = ""] = process.argv.slice(2)
switch (command) {
	case "populate": {
		print({ command, value: await runCase({ acts: populate, stamped: [] }) })
		break
	}
	case "case": {
		const c = Object.hasOwn(cases, name) ? cases[name as CaseName] : undefined
		if (c === undefined) {
			throw new Error(`no case ${name}`)
		}
		print({ command, value: await runCase(c) })
		break
	}
	default:
		throw new Error(`no command ${String(command)}: populate or case <name>`)
}
