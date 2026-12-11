import { Array as Arr, Effect, Option, Record as Rec, type Scope, String as Str } from "effect"
import type { SessionSecret } from "#adapter/wire/session.ts"
import type { ConstraintName, LawId } from "#compiler/core/ids.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { lawsOfConstraint } from "#compiler/ir/products.ts"
import { claimsReaderName } from "#compiler/physical/ddl/session.ts"
import type { Installation } from "#compiler/physical/install/compile.ts"
import { type PgErrorFields, reportedOwnerOf } from "#test/support/substrate/errors.ts"
import type { PsqlWriter } from "#test/support/substrate/psql.ts"
import { type DirectNames, directSql, type Reads } from "#test/support/worlds/execute/direct.ts"
import { noForms } from "#test/support/worlds/execute/forms.ts"
import { valueOfText } from "#test/support/worlds/execute/host.ts"
import type { Found } from "#test/support/worlds/execute/leak.ts"
import { sqlStateOf } from "#test/support/worlds/execute/observe.ts"
import { type Seen, seen } from "#test/support/worlds/execute/session.ts"
import { fieldDomain } from "#test/support/worlds/model/host.ts"
import type {
	BaseSpec,
	DirectStatement,
	FieldDomain,
	InstalledNames,
	Observation,
	Probe,
	Witness
} from "#test/support/worlds/model/types.ts"

import { regex } from "arkregex"
/** A direct SQL writer's session: a psql child logged in as a login, inside the transaction it began. */
export interface DirectSession {
	readonly kind: "direct"
	readonly login: string
	readonly writer: PsqlWriter
	/** The backend serving it, read once when it began: it serves the session until its scope closes. */
	readonly pid: number
	/**
	 * Closing it ends the psql child and then terminates its backend (substrate.ts), which rolls back whatever is open
	 * and waits on no other session's lock.
	 */
	readonly scope: Scope.Closeable
	/** What each statement it prepared reads, by name. */
	readonly prepared: Map<string, Reads>
	/** Its seal's secret, which it sealed its session by as its login before its first BEGIN (physical/ddl/session.ts). */
	readonly secret: SessionSecret
	/** The installation's schema, whose session functions it was sealed by and reads its claims through. */
	readonly installation: string
}

/** What the executor reads a direct writer's refusals by: the installation's laws and names. */
export interface LawReading {
	readonly base: BaseSpec
	readonly names: InstalledNames
	readonly installation: Installation
}

/** The texts of a refusal PostgreSQL raised that the leak scan reads: its message, DETAIL, HINT and CONTEXT. */
const fieldTexts = (fields: PgErrorFields): ReadonlyArray<Found> => [
	{ field: "message", text: fields.message },
	...Option.match(fields.detail, {
		onNone: () => [],
		onSome: (text): ReadonlyArray<Found> => [{ field: "detail", text }]
	}),
	...Option.match(fields.hint, {
		onNone: () => [],
		onSome: (text): ReadonlyArray<Found> => [{ field: "hint", text }]
	}),
	...Option.match(fields.where, {
		onNone: () => [],
		onSome: (text): ReadonlyArray<Found> => [{ field: "where", text }]
	})
]

/** What a report tells of a refusal PostgreSQL raised: its SQLSTATE, then its message, DETAIL, HINT and CONTEXT. */
const toldOf = (fields: PgErrorFields): ReadonlyArray<string> => [
	`code: ${fields.code}`,
	...Arr.map(fieldTexts(fields), (f) => f.text)
]

/**
 * The field an installed column of a relation holds, in the schema's own words: a field's own column, or a law column
 * holding a field's values under a side's selection (a `term` over a field, laws/model/plan.ts LawColumnPlan), which a
 * foreign key over a selected side names in its DETAIL. A column holding no field's values (a drawn count or index, a
 * predecessor, a selection's constant) is in no field's words, so a DETAIL naming it is a defect of the run.
 */
interface ColumnField {
	readonly relation: string
	readonly field: string
}

/** The field each installed column of the relation installed as `table` holds (ColumnField), by its identifier. */
const columnsOf = (reading: LawReading, table: string): ReadonlyMap<string, ColumnField> => {
	const relation = Arr.findFirst(Rec.toEntries(reading.names.tables), ([, t]) => t.name === table)
	if (Option.isNone(relation)) {
		return new Map()
	}
	const [name] = relation.value
	const fields = Arr.map(
		Rec.toEntries(reading.names.columns[name] ?? {}),
		([field, column]): readonly [string, ColumnField] => [column, { relation: name, field }]
	)
	const lawColumns = Arr.flatMap(
		reading.installation.laws.natives,
		(n): ReadonlyArray<readonly [string, ColumnField]> =>
			n.namespace === "column" &&
			n.object.relation.name === name &&
			n.plan.kind === "term" &&
			n.plan.term.kind === "field"
				? [[n.object.column, { relation: name, field: n.plan.term.field }]]
				: []
	)
	return new Map([...fields, ...lawColumns])
}

const domainOf = (base: BaseSpec, relation: string, field: string): Option.Option<FieldDomain> =>
	Option.fromUndefinedOr(fieldDomain(base, { kind: "ordinary", name: relation }, field))

const keyDetail = regex("^Key \\((.+)\\)=\\((.*)\\) ")

/** A column name a DETAIL lists unquoted, at the head of `text`: up to the ", " after it, and the text from there. */
const bareColumn = (text: string): readonly [string, string] =>
	Option.match(Str.indexOf(", ")(text), {
		onNone: (): readonly [string, string] => [text, ""],
		onSome: (end): readonly [string, string] => [Str.slice(0, end)(text), Str.slice(end)(text)]
	})

/**
 * A double-quoted column name read past its opening quote, `name` holding what is read of it so far: up to its closing
 * quote, an inner quote doubled, and the text past that quote; an unclosed one runs to the end of the text.
 */
const quotedColumn = (text: string, name: string): readonly [string, string] =>
	Option.match(Str.indexOf('"')(text), {
		onNone: (): readonly [string, string] => [`${name}${text}`, ""],
		onSome: (quote): readonly [string, string] =>
			Str.startsWith('"', quote + 1)(text)
				? quotedColumn(Str.slice(quote + 2)(text), `${name}${Str.slice(0, quote + 1)(text)}`)
				: [`${name}${Str.slice(0, quote)(text)}`, Str.slice(quote + 1)(text)]
	})

/**
 * The column names a `Key (columns)=` DETAIL lists, in order, separated by ", ": an index's as quote_identifier spells
 * them (a keyword such as `user`, or a name that is not all lowercase, double-quoted, an inner quote doubled), a foreign
 * key's as they are.
 */
const detailColumns = (text: string): ReadonlyArray<string> => {
	if (Str.isEmpty(text)) {
		return []
	}
	const [name, rest] = Str.startsWith('"')(text)
		? quotedColumn(Str.slice(1)(text), "")
		: bareColumn(text)
	return [name, ...detailColumns(Str.startsWith(", ")(rest) ? Str.slice(2)(rest) : rest)]
}

/** A foreign key's DETAIL for a fact a delete or update leaves referenced: `... is still referenced from table "<t>".` */
const stillReferenced = ' is still referenced from table "'

/** The referenced table a foreign key's violation by a delete or update names in its message. */
const referencedTable = regex('^update or delete on table "(.+?)" violates foreign key constraint ')

/**
 * The table a `Key (columns)=(values)` DETAIL's columns are of: the error's own table for a key, an exclusion and a
 * reference that is not present; for a fact still referenced, the referenced table its message names, since the error
 * names the referencing table (PostgreSQL's ri_ReportViolation lists the referenced key's columns then). None when the
 * error names no table; a message that does not read back is a defect of the run.
 */
const detailTable = (
	fields: PgErrorFields,
	detail: string
): Effect.Effect<Option.Option<string>> => {
	if (!Str.includes(stillReferenced)(detail)) {
		return Effect.succeed(fields.table)
	}
	const [, referenced] = referencedTable.exec(fields.message) ?? []
	return referenced === undefined
		? Effect.die(
				new Error(
					`a foreign key violation whose message names no referenced table: ${fields.message}`
				)
			)
		: Effect.succeedSome(referenced)
}

/**
 * A native constraint's witness: PostgreSQL's `Key (columns)=(values)` DETAIL read back into the fields of the relation
 * its columns are of (detailTable), or withheld when it sent none (it omits key detail from a role that cannot read
 * the row). A DETAIL that does not read back strictly is a defect of the run.
 */
export const nativeWitness = (reading: LawReading, fields: PgErrorFields): Effect.Effect<Witness> =>
	Option.match(fields.detail, {
		onNone: () => Effect.succeed({ kind: "withheld" }),
		onSome: (detail) =>
			Effect.gen(function* () {
				const match = keyDetail.exec(detail)
				const [, columnsText, valuesText] = match ?? []
				const reported = yield* detailTable(fields, detail)
				if (columnsText === undefined || valuesText === undefined || Option.isNone(reported)) {
					return { kind: "withheld" }
				}
				const table = reported.value
				const columns = detailColumns(columnsText)
				const values = Str.split(valuesText, ", ")
				if (columns.length !== values.length) {
					return yield* Effect.die(new Error(`a DETAIL whose keys do not read back: ${detail}`))
				}
				const held = columnsOf(reading, table)
				const entries = yield* Effect.forEach(columns, (column, i) =>
					Effect.gen(function* () {
						const holds = held.get(column)
						const text = values[i]
						if (holds === undefined || text === undefined) {
							return yield* Effect.die(
								new Error(`a DETAIL naming ${table}.${column}, which no field holds`)
							)
						}
						const { relation, field } = holds
						const domain = domainOf(reading.base, relation, field)
						if (Option.isNone(domain)) {
							return yield* Effect.die(new Error(`no domain for ${relation}.${field}`))
						}
						return [
							field,
							yield* valueOfText(
								domain.value,
								text,
								`${relation}.${field}`,
								reading.installation.names.codes
							)
						] as const
					})
				)
				const witness: Witness = { kind: "shown", keys: [Rec.fromEntries(entries)] }
				return witness
			})
	})

/**
 * The laws a direct writer's refusal names: every law of the native constraint PostgreSQL reports, under its table or
 * domain. Every law is native (fin.md §7), so a constraint beside no owner names none.
 */
const reportedLaws = (
	installation: Installation,
	fields: PgErrorFields,
	constraint: ConstraintName
): Arr.NonEmptyReadonlyArray<LawId> | undefined => {
	const owner = reportedOwnerOf(fields)
	return owner === undefined
		? undefined
		: lawsOfConstraint(installation.constraintToLaw, owner, constraint)
}

/** A direct writer's refusal: a law's, with its identity and witness, or PostgreSQL's SQLSTATE alone. */
const refusalOf = (reading: LawReading, fields: PgErrorFields): Effect.Effect<Seen> =>
	Effect.gen(function* () {
		const sqlstate = sqlStateOf(fields.code)
		const laws =
			fields.constraint === undefined
				? undefined
				: reportedLaws(reading.installation, fields, fields.constraint)
		if (laws === undefined) {
			return {
				observation: { kind: "refused", sqlstate },
				found: fieldTexts(fields),
				told: toldOf(fields),
				forms: noForms
			}
		}
		const witness = yield* nativeWitness(reading, fields)
		const observation: Observation = { kind: "law-refused", sqlstate, laws, witness }
		return { observation, found: fieldTexts(fields), told: toldOf(fields), forms: noForms }
	})

/** One direct statement's SQL on the writer's session, as the README's writer sends it, and what it answered. */
export const runDirect = (
	reading: LawReading,
	names: DirectNames,
	session: DirectSession,
	statement: DirectStatement
): Effect.Effect<Seen> =>
	Effect.gen(function* () {
		const direct = yield* directSql(names, session, statement)
		const ran = yield* Effect.result(session.writer.run(direct.sql))
		if (ran._tag === "Failure") {
			const error = ran.failure
			return error._tag === "PsqlStatementError"
				? yield* refusalOf(reading, error.fields)
				: yield* Effect.die(error)
		}
		const notices = Arr.map(ran.success.notices, (text): Found => ({ field: "notice", text }))
		const reads = direct.reads
		if (reads.kind === "none") {
			return { observation: { kind: "ok" }, found: notices, told: [], forms: noForms }
		}
		const rows = yield* Effect.forEach(ran.success.rows, (row, r) =>
			Effect.map(
				Effect.forEach(reads.fields, (f, i) => {
					const text = row[i]
					return text === undefined || text === null
						? Effect.die(new Error(`a direct read's row ${r} holds no ${f.field}`))
						: Effect.map(
								valueOfText(f.domain, text, f.field, reading.installation.names.codes),
								(value) => [f.field, value] as const
							)
				}),
				Rec.fromEntries
			)
		)
		return { observation: { kind: "rows", rows }, found: notices, told: [], forms: noForms }
	})

/** The end of a direct writer's transaction: COMMIT judges the deferred laws; COMMIT of an aborted one rolls it back. */
export const endDirect = (
	reading: LawReading,
	session: DirectSession,
	end: "commit" | "rollback"
): Effect.Effect<Seen> =>
	Effect.gen(function* () {
		if (end === "rollback") {
			yield* Effect.orDie(session.writer.rollback)
			return seen({ kind: "ok" })
		}
		const committed = yield* Effect.result(session.writer.commit)
		if (committed._tag === "Success") {
			return seen({ kind: "ok" })
		}
		const error = committed.failure
		switch (error._tag) {
			case "TransactionRolledBack":
				return seen({ kind: "ok" })
			case "PsqlStatementError":
				return yield* refusalOf(reading, error.fields)
			case "PsqlProcessError":
				return yield* Effect.die(error)
		}
	})

/**
 * current_user, the transaction's claims (the installation's claims reader, `''` where it entered none) and whether the
 * statement runs inside an explicit transaction: the probe of a direct
 * writer's connection, whose psql sends it as a simple Query, which sets its statement timestamp once and starts an
 * implicit transaction at it. A pooled connection's statements run on the extended protocol, where the two timestamps
 * always differ, so its probe reads ReadyForQuery's status instead (pool.ts probePool). psql prints every cell as the
 * server's output text, so the probe names no type for a session's search_path to resolve.
 */
const probeSql = (installation: string): string =>
	`SELECT current_user, coalesce(${quoteIdent(installation)}.${quoteIdent(claimsReaderName)}(), ''), pg_catalog.statement_timestamp() <> pg_catalog.transaction_timestamp()`

/**
 * What a direct writer's connection carries: an aborted transaction refuses the read (25P02); otherwise the read runs
 * inside the explicit transaction exactly when its statement began after the transaction did (the two timestamps are
 * equal only on the first command of an implicit transaction).
 */
export const probeDirect = (session: DirectSession): Effect.Effect<Probe> =>
	Effect.gen(function* () {
		const read = yield* Effect.result(session.writer.run(probeSql(session.installation)))
		if (read._tag === "Failure") {
			const error = read.failure
			return error._tag === "PsqlStatementError" && error.fields.code === "25P02"
				? { transaction: "aborted" }
				: yield* Effect.die(error)
		}
		const [row] = read.success.rows
		const [user, claims, inside] = row ?? []
		if (user === undefined || user === null || claims === undefined || claims === null) {
			return yield* Effect.die(new Error("the probe read no row"))
		}
		return { transaction: inside === "t" ? "in-transaction" : "idle", currentUser: user, claims }
	})
