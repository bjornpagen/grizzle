/**
 * Two readings of one case compared exactly (lane COPY-PROOF): the same ChangeSet over the same facts, applied once with
 * every relation input bound as Bind arrays and once with every input copied into its session's stage
 * (runtime/write/transport.ts), must leave the same outcome and the same rows. Exact means more than the judge's
 * agreement with the oracle (harness.ts judgeWrite), which admits any acceptable law of a refusal and compares facts by
 * identity: here the outcome's kind, counts, read-back rows in the order they were delivered, refused laws and witness,
 * and an operational failure's tag and reason, and every stored cell as its column's text, are each the same, so a
 * transport that changes a refusal's law, a read-back's order, a value's spelling or a failure's origin is caught
 * where the judge would pass both.
 */
import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import { Array as Arr, Effect, Order, Predicate, Record as Rec, Result } from "effect"
import type { ApplyError } from "#adapter/errors/execution.ts"
import { isRecord } from "#compiler/core/record.ts"
import { jsonText } from "#compiler/core/trusted.ts"
import type { WriteInstallation, WriteOutcome } from "#test/support/oracle/write/run.ts"
import type { WGroup } from "#test/support/oracle/write/schema.ts"
import type { SqlError } from "#test/support/pg.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** A group's stored rows, each relation's every row as its columns' texts, in C order of those texts. */
type RawState = ReadonlyArray<{
	readonly relation: string
	readonly rows: ReadonlyArray<ReadonlyArray<string | null>>
}>

/** The group's stored rows as their columns' texts (RawState), read as the owner. */
export const rawState = (
	t: WriteInstallation,
	group: WGroup
): Effect.Effect<RawState, SqlError, Substrate> =>
	Arr.match(group.relations, {
		onEmpty: () => Effect.succeed([]),
		onNonEmpty: (relations) =>
			Effect.gen(function* () {
				const s = yield* Substrate
				const answers = yield* s.admin.exchange(
					Arr.map(relations, (r) => {
						const columns = Arr.map(r.columns, (c) => `${t.laws.column(r.name, c.name)}::text`)
						return {
							sql: `SELECT ${Arr.join(columns, ", ")} FROM ${t.laws.table(r.name)} ORDER BY ${Arr.join(
								Arr.map(columns, (c) => `${c} COLLATE "C"`),
								", "
							)}`,
							params: []
						}
					})
				)
				const answered = yield* Effect.forEach(answers, Effect.fromResult)
				return Arr.zipWith(relations, answered, (r, a) => ({
					relation: r.name,
					rows: Arr.map(a.rows, (row) =>
						Arr.map(row, (cell) =>
							cell === null || typeof cell === "string"
								? cell
								: defect("a stored cell read as its column's text is a text or NULL")
						)
					)
				}))
			})
	})

/**
 * The fields of a server's report (adapter/errors/failures.ts ServerError) that tell where and in what words it was
 * raised, not what was refused: its message, detail, hint, the routine that raised it, its context and positions. A COPY's refusal of a value is raised at the COPY, in COPY's words and its
 * context (`COPY grizzle_s_..., line n`), where a Bind's of the same value is raised at the statement that reads it, so
 * these differ between transports for one refusal; its SQLSTATE and the constraint, schema, table, column and type it
 * names do not.
 */
const placeFields: ReadonlySet<string> = new Set([
	"message",
	"detail",
	"hint",
	"where",
	"position",
	"internalPosition",
	"internalQuery",
	"file",
	"line",
	"routine"
])

/**
 * A value as one text that tells apart everything two readings' outcomes must agree on: -0 from 0, a bigint from a
 * number, a string from its spelling as a number, an array's order, a record's fields in code point order of their
 * names, a date by its instant; and of an error, its tag and its fields but its stack and the place fields of a server's
 * report (`placeFields`).
 */
export const canonical = (value: unknown): string => {
	if (typeof value === "number") {
		return Object.is(value, -0) ? "-0" : String(value)
	}
	if (typeof value === "bigint") {
		return `${String(value)}n`
	}
	if (typeof value === "string") {
		return jsonText(value)
	}
	if (value === null || value === undefined || typeof value === "boolean") {
		return String(value)
	}
	if (Arr.isArray(value)) {
		return `[${Arr.join(Arr.map(value, canonical), ",")}]`
	}
	if (Predicate.isUint8Array(value)) {
		return `bytes:${Buffer.from(value).toString("hex")}`
	}
	if (Predicate.isDate(value)) {
		return `date:${String(value.getTime())}`
	}
	if (isRecord(value)) {
		const record = value
		const error = Predicate.isError(value)
		const keys = Arr.sort(
			Arr.filter(Rec.keys(record), (k) => !error || (k !== "stack" && !placeFields.has(k))),
			Order.String
		)
		const tag = "_tag" in record ? String(record["_tag"]) : ""
		return `${tag}{${Arr.join(
			Arr.map(keys, (k) => `${jsonText(k)}:${canonical(record[k])}`),
			","
		)}}`
	}
	return defect(`an outcome holds data, never a ${typeof value}`)
}

/** One reading of a case: its outcome or its operational failure, and the rows it left. */
interface Reading {
	readonly outcome: Result.Result<WriteOutcome, ApplyError>
	readonly state: RawState
}

/** How two readings of one case differ, each named; none where they are the same reading. */
export const readingDifferences = (
	[aName, a]: readonly [string, Reading],
	[bName, b]: readonly [string, Reading]
): ReadonlyArray<string> => {
	const problems: Array<string> = []
	const outcomeOf = (r: Reading): string =>
		Result.isSuccess(r.outcome)
			? `outcome ${canonical(r.outcome.success)}`
			: `failure ${canonical(r.outcome.failure)}`
	const x = outcomeOf(a)
	const y = outcomeOf(b)
	if (x !== y) {
		problems.push(`${aName} ${x}\n${bName} ${y}`)
	}
	const ta = canonical(a.state)
	const tb = canonical(b.state)
	if (ta !== tb) {
		problems.push(`stored: ${aName} ${ta}\n${bName} ${tb}`)
	}
	return problems
}
