/**
 * The writer's grants: the closed set of privileges the installation's writer role holds, the one role a flight function
 * runs as (write/program/flight-function.ts), derived by one fold over the statements every served write's flight runs
 * (FlightReach `statements`), and nothing else:
 *
 * - SELECT on each relation a flight statement names, every write target among them, since a WHERE, a RETURNING, an ON
 *   CONFLICT and a tuple id read all read the target, and PostgreSQL checks SELECT on a relation any of them reads;
 * - INSERT, UPDATE and DELETE on each relation a flight statement writes, each by the event it fires there, a
 *   data-modifying CTE's and an ON CONFLICT DO UPDATE's among them;
 * - EXECUTE on each installation function a flight statement calls (a probe, a filter function, the refusal function,
 *   the borrow, a head's stamp function, the claims reader, a declared function, a constant), and on each constant
 *   evaluating them runs (physical/ddl/evaluated.ts): the CHECKs of each domain a statement casts into, and the CHECKs,
 *   defaults, generated columns and index expressions of each relation it inserts into or updates, with each domain
 *   their columns are typed by, since PostgreSQL runs every one of them as the writer;
 * - USAGE on the schema of each relation, function and type it names, an extension's among them.
 *
 * Never TRUNCATE, TRIGGER, REFERENCES or MAINTAIN, and never WITH GRANT OPTION: no fold states one. A trigger function,
 * a foreign key's check and a deferred judge run as their owner (physical/ddl/definer.ts), so none of them is the
 * writer's to hold. A flight statement names only what the installation creates, a builtin of pg_catalog, or an
 * extension's object, whose functions PUBLIC executes: any other name is a defect of the flight's compile.
 *
 * `grizzle generate` writes the set as `<migrations>/flights/writer-grants.sql`, and `grizzle migrate` reconciles the
 * writer's privileges to it (physical/ddl/flights.ts); the snapshot holds none of it.
 */
import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import { compareStrings } from "#compiler/core/order.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { type EvaluationIndex, evaluatedConstants } from "#compiler/physical/ddl/evaluated.ts"
import {
	type FunctionName,
	type FunctionParam,
	nameKey,
	type NameKey,
	type ObjectName,
	type SqlStatement
} from "#compiler/sql/ast.ts"
import { printObjectName } from "#compiler/sql/print.ts"
import { joinedReach, type Reach, type WriteEvent } from "#compiler/sql/reach.ts"
import type { FlightReach } from "#compiler/write/program/flight-function.ts"

/** A privilege the writer holds on a relation. */
export type WriterTablePrivilege = "SELECT" | "INSERT" | "UPDATE" | "DELETE"

/** One privilege of the writer's: on a relation, on a function, or USAGE on a schema. */
export type WriterGrant =
	| { readonly kind: "schema"; readonly schema: string }
	| { readonly kind: "table"; readonly privilege: WriterTablePrivilege; readonly table: ObjectName }
	| { readonly kind: "function"; readonly fn: FunctionName }

/** The privilege a write event takes on the relation it writes; a TRUNCATE is no flight's. */
const writePrivilege = (event: WriteEvent): WriterTablePrivilege => {
	switch (event.kind) {
		case "insert":
			return "INSERT"
		case "update":
			return "UPDATE"
		case "delete":
			return "DELETE"
		case "truncate":
			return defect("a flight statement truncates no relation")
	}
}

/** The order a GRANT names a relation's privileges in. */
const privilegeOrder: Readonly<Record<WriterTablePrivilege, number>> = {
	SELECT: 0,
	INSERT: 1,
	UPDATE: 2,
	DELETE: 3
}

/** What the installation creates, as a fold over its statements reads it: each by its printed name. */
interface Created {
	readonly relations: ReadonlyMap<string, ObjectName>
	readonly functions: ReadonlyMap<string, FunctionName>
	readonly constants: ReadonlyMap<NameKey, ReadonlyArray<SqlStatement>>
	readonly domains: ReadonlyMap<NameKey, ReadonlyArray<SqlStatement>>
	/** Each type it creates, a domain or a row type, by its printed name. */
	readonly types: ReadonlyMap<string, ObjectName>
	/** Each relation's statements a write of it evaluates: its CREATE TABLE, its ALTER TABLEs and its indexes. */
	readonly evaluatedOn: ReadonlyMap<NameKey, ReadonlyArray<SqlStatement>>
	/** The schemas the installation's extensions live in, whose functions PUBLIC executes. */
	readonly extensions: ReadonlySet<string>
}

/** `statements`, an installation's, as `Created` reads them. */
const createdBy = (statements: ReadonlyArray<SqlStatement>): Created => {
	const relations = new Map<string, ObjectName>()
	const functions = new Map<string, FunctionName>()
	const constants = new Map<NameKey, Array<SqlStatement>>()
	const domains = new Map<NameKey, Array<SqlStatement>>()
	const types = new Map<string, ObjectName>()
	const evaluatedOn = new Map<NameKey, Array<SqlStatement>>()
	const extensions = new Set<string>()
	const fn = (name: ObjectName, params: ReadonlyArray<FunctionParam>): void => {
		functions.set(printObjectName(name), { ...name, args: params.map((p) => p.type) })
	}
	const on = (table: ObjectName, statement: SqlStatement): void => {
		evaluatedOn.getOrInsertComputed(nameKey(table), () => []).push(statement)
	}
	for (const s of statements) {
		switch (s.kind) {
			case "createTable":
				relations.set(printObjectName(s.table), s.table)
				on(s.table, s)
				break
			case "alterTable":
			case "createIndex":
				on(s.table, s)
				break
			case "createStoredTable":
			case "createView":
				relations.set(printObjectName(s.name), s.name)
				break
			case "createFunction":
			case "createDeclaredFunction":
				fn(s.name, s.params)
				break
			case "createConstant":
				fn(s.name, s.params)
				constants.getOrInsertComputed(nameKey(s.name), () => []).push(s)
				break
			case "createDomain":
				domains.getOrInsertComputed(nameKey(s.name), () => []).push(s)
				types.set(printObjectName(s.name), s.name)
				break
			case "createRowType":
				types.set(printObjectName(s.name), s.name)
				break
			case "createExtension":
				extensions.add(s.schema)
				break
			default:
				break
		}
	}
	return { relations, functions, constants, domains, types, evaluatedOn, extensions }
}

/**
 * The writer's grants (see the header) for `flights`, every served write's flight reach, over the installation whose
 * statements are `statements`, each once, in one order: USAGE on each schema, then each relation's privileges in a
 * GRANT's order, then EXECUTE on each function, each kind by printed name.
 */
export const writerGrants = (
	flights: ReadonlyArray<FlightReach>,
	statements: ReadonlyArray<SqlStatement>
): ReadonlyArray<WriterGrant> => {
	const created = createdBy(statements)
	const reach: Reach = joinedReach(flights.map((f) => f.statements))
	const schemas = new Set<string>()
	const tables = new Map<string, { readonly table: ObjectName; readonly held: Set<WriterTablePrivilege> }>()
	const relation = (printed: string): ObjectName =>
		created.relations.get(printed) ??
		defect(`a flight statement names ${printed}, which the installation creates no relation of`)
	const hold = (printed: string, privilege: WriterTablePrivilege): void => {
		const table = relation(printed)
		schemas.add(table.schema)
		tables.getOrInsertComputed(printed, () => ({ table, held: new Set() })).held.add(privilege)
	}
	for (const printed of reach.relations) {
		hold(printed, "SELECT")
	}
	for (const written of reach.writes) {
		hold(written.relation, writePrivilege(written.event))
	}
	/** The extension whose schema holds the object printed `printed`, none where no extension's does. */
	const extensionOf = (printed: string): string | undefined =>
		[...created.extensions].find((e) => printed.startsWith(`${quoteIdent(e)}.`))
	const called = [...reach.calls].flatMap((printed) => {
		const known = created.functions.get(printed)
		if (known !== undefined) {
			return [known]
		}
		const schema =
			extensionOf(printed) ??
			defect(`a flight statement calls ${printed}, which neither the installation nor an extension creates`)
		schemas.add(schema)
		return []
	})
	const index: EvaluationIndex = {
		constant: (name) => created.constants.get(nameKey(name)),
		domain: (name) => created.domains.get(nameKey(name))
	}
	const writtenTables = [
		...new Set(
			reach.writes.flatMap((w) =>
				w.event.kind === "insert" || w.event.kind === "update" ? [w.relation] : []
			)
		)
	].map(relation)
	const reachedTypes = [...reach.types].flatMap((printed) => {
		const type = created.types.get(printed)
		return type === undefined ? [] : [type]
	})
	const evaluated = evaluatedConstants(index, {
		statements: writtenTables.flatMap((t) => created.evaluatedOn.get(nameKey(t)) ?? []),
		predicates: [],
		constants: called,
		domains: reachedTypes
	})
	const functions = new Map<string, FunctionName>(called.map((f) => [printObjectName(f), f]))
	for (const known of created.functions.values()) {
		if (evaluated.has(nameKey(known))) {
			functions.set(printObjectName(known), known)
		}
	}
	for (const f of functions.values()) {
		schemas.add(f.schema)
	}
	for (const printed of reach.types) {
		const schema = created.types.get(printed)?.schema ?? extensionOf(printed)
		if (schema !== undefined) {
			schemas.add(schema)
		}
	}
	return [
		...[...schemas]
			.toSorted(compareStrings)
			.map((schema): WriterGrant => ({ kind: "schema", schema })),
		...[...tables]
			.toSorted(([x], [y]) => compareStrings(x, y))
			.flatMap(([, { table, held }]) =>
				[...held]
					.toSorted((x, y) => privilegeOrder[x] - privilegeOrder[y])
					.map((privilege): WriterGrant => ({ kind: "table", privilege, table }))
			),
		...[...functions]
			.toSorted(([x], [y]) => compareStrings(x, y))
			.map(([, fn]): WriterGrant => ({ kind: "function", fn }))
	]
}
