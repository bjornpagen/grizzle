import { defectsKept } from "@bjornpagen/grizzle-text/base/invariant"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import type { CheckedSchema } from "#compiler/analysis/schema.ts"
import { sameContent } from "#compiler/core/canonical.ts"
import type { CompileError } from "#compiler/core/errors.ts"
import type { RoleName } from "#compiler/core/ids.ts"
import { once } from "#compiler/core/lazy.ts"
import { compareStrings } from "#compiler/core/order.ts"
import { type ClockSource, noClock, transactionClock } from "#compiler/ir/clock.ts"
import { compilePageOf, type PageTemplate } from "#compiler/lower/shapes/page/compile.ts"
import type { NamedRole } from "#compiler/physical/ddl/names.ts"
import { type CheckedRead, readBinding } from "#compiler/program/compile.ts"
import type { BuiltQuery, ParsedRole } from "#compiler/program/input.ts"
import {
	type RealityArtifacts,
	type RoleArtifacts,
	roleArtifacts,
	type SchemaArtifacts
} from "#compiler/program/schema.ts"
import { pagePlans, pageStatements, readPlans, readStatements } from "#compiler/program/served.ts"
import {
	type CompiledTemplate,
	type ExecutionRequest,
	templateFor
} from "#compiler/program/template.ts"
import {
	type ChangeRefused,
	changeRefusals,
	type ServableRole
} from "#compiler/program/workload/change.ts"
import type { PlannedFrontends } from "#compiler/program/workload/planned.ts"
import { programsOn } from "#compiler/program/workload/roles.ts"
import type { ParsedWorkload, ReadDesc, WorkloadProgram } from "#compiler/program/workload/value.ts"
import type { OwnedRole, OwnedWrite } from "#compiler/schema/own.ts"
import type { SqlStatement } from "#compiler/sql/ast.ts"
import type { ReadPlan } from "#compiler/sql/plan.ts"
import { type Reach, ReachOf } from "#compiler/sql/reach.ts"
import type { AccessIndexRequest } from "#compiler/sql/requests.ts"

/**
 * How a read member's rows compile (program/template.ts ExecutionRequest): in the snapshot context a served read runs
 * in, as rows, a clocked read's parameters bound to the database's clock, its readings counting from `source`, its
 * login's; any other read binds none and reads no clock, so it compiles under the transaction's clock wherever it is
 * served.
 */
const rowsRequest = (desc: ReadDesc, source: ClockSource): ExecutionRequest =>
	desc.kind === "clocked"
		? { context: "snapshot", read: "rows", clock: desc.clock, source }
		: { context: "snapshot", read: "rows", clock: noClock, source: transactionClock }

/** How a paged member's page compiles: its ordered query read as pages, which no clock reads. */
const pageRequest: ExecutionRequest = {
	context: "snapshot",
	read: "page",
	clock: noClock,
	source: transactionClock
}

/** A query compiled for a request, with the artifacts it was compiled against, which its page reads. */
export interface ReadTemplate {
	readonly compiled: CompiledTemplate
	readonly artifacts: SchemaArtifacts
}

/**
 * How a read's query is compiled for a request: against a role and its artifacts (program/template.ts templateFor), its
 * check the one generate's workload plan made of it (`checked`), where that is the one its compile would make.
 */
type ReadCompile = (
	query: BuiltQuery,
	request: ExecutionRequest,
	checked: CheckedRead | undefined
) => Result.Result<ReadTemplate, CompileError>

/**
 * A paged member's page: its ordered query compiled for pages by `compile` and its page template compiled over the
 * page that compile completed (pageOf); what generate's workload plan reads the plans of and a
 * served file serves. Its query spells no parent variable of an attachment: its Description was read where its
 * workload was built (program/input.ts parseBuiltQuery), which refuses one.
 */
const pagedTemplate = (
	query: BuiltQuery,
	compile: ReadCompile
): Result.Result<ReadTemplate & { readonly page: PageTemplate }, CompileError> =>
	Result.flatMap(compile(query, pageRequest, undefined), (read) =>
		Result.map(pageOf(read), (page) => ({ ...read, page }))
	)

/**
 * The page template of a query compiled for pages, over the page its compile completed (lower/shapes/page/compile.ts
 * compilePageOf).
 */
export const pageOf = ({
	compiled,
	artifacts
}: ReadTemplate): Result.Result<PageTemplate, CompileError> =>
	compilePageOf(compiled.template, { names: artifacts.reads, binding: readBinding(artifacts) })

/** A read member of a workload: every program but a ChangeSet. */
export type ReadMember = Exclude<WorkloadProgram, { readonly kind: "changeSet" }>

/** A read member that pages none: a query, an ordered query, or a key's lookup. */
export type RowsMember = Exclude<ReadMember, { readonly kind: "paged" }>

/**
 * A read member compiled for a role over its artifacts, once (compiledRead), with the member: its rows' statement
 * (`rows`), a query's, an ordered query's or a key's lookup, and a paged member's page besides (`paged`), its ordered
 * query compiled for pages and its every window (pagedTemplate). What generate's workload plan reads the plans of
 * (readPlansOf), which the installation asks its indexes for, and what the role's served form is projected from
 * (adapter/served/login.ts), advised by the indexes the installation then holds: the snapshot resolves a read's index,
 * and no read compiles again for its served file.
 */
export type CompiledRead =
	| { readonly kind: "rows"; readonly member: RowsMember; readonly rows: ReadTemplate }
	| {
			readonly kind: "paged"
			readonly member: Extract<ReadMember, { readonly kind: "paged" }>
			readonly rows: ReadTemplate
			readonly page: ReadTemplate & { readonly page: PageTemplate }
	  }

/**
 * What a read on a role reads of the role (RoleReader `content`): its base, its relations as its entries hold them,
 * the view each is read through, its contexts, the units its claims bind, the derived relations it reads in full and
 * whether it is full. No write of the role is part of it, and neither is its name: a query entry's view is named in the
 * role's own schema (`views`), so two roles with query entries are two readers, and two roles of whole entries alone,
 * each read through its relation's one whole view, are one.
 */
interface ReaderContent {
	readonly base: unknown
	readonly relations: unknown
	readonly views: ReadonlyArray<readonly [string, unknown]>
	readonly contexts: unknown
	readonly scope: unknown
	readonly wholeDerived: ReadonlyArray<string>
	readonly full: boolean
}

/** What a read on the role `named` reads of it (ReaderContent). */
const readerContent = (named: NamedRole): ReaderContent => {
	const { owned, views } = named
	return {
		base: owned.base,
		relations: owned.relations,
		views: [...views].toSorted(([a], [b]) => compareStrings(a, b)),
		contexts: owned.contexts,
		scope: owned.scope,
		wholeDerived: owned.wholeDerived,
		full: owned.full
	}
}

/**
 * A role as its reads read it: the first role of its content (ReaderContent) over a login's artifacts, with its writes
 * erased, and its artifacts over the login's built from that alone (program/schema.ts roleArtifacts), where a read
 * first compiles through it, so a read compiled over them reads no write of any role, and a reader no read compiles
 * through builds none. Every role of the same content over the same login's artifacts reads through it (RoleReaders).
 */
interface RoleReader {
	readonly content: ReaderContent
	readonly artifacts: () => Result.Result<RoleArtifacts, CompileError>
}

/**
 * The readers of the roles of logins (RoleReader), one for each content over each login's artifacts, made where a
 * compile first reads it and held for the holder's life: a compile of a login's reads reads them through its
 * ReadCompiles, and a holder of several compiles of one login under one snapshot, each its own workloads, gives each
 * the one RoleReaders, so each reader's artifacts are built once for all of them (adapter/served/compile.ts
 * SnapshotCompiler). Each reader reads as its content's reader role over its base's checked schema (readerRole),
 * the one a generate's workload plan checks the read on, the plan and the served compile given the one RoleReaders, so
 * the check the plan hands a read's compile is over the schema that compile checks on (program/compile.ts
 * CheckedRead `over`), whichever login's role of the content either met first.
 */
export class RoleReaders {
	readonly #readers = new Map<RealityArtifacts, Array<RoleReader>>()
	readonly #roles = new Map<
		CheckedSchema,
		Array<{ readonly content: ReaderContent; readonly role: OwnedRole }>
	>()

	/**
	 * The role `named` with its writes erased, as its reads read it over its base's checked schema `schema`: the first
	 * role of its content's (ReaderContent), so every role of one content reads as one role, its checked schema one
	 * (analysis/schema.ts CheckedSchema roleOver).
	 */
	readerRole(named: NamedRole, schema: CheckedSchema): OwnedRole {
		const content = readerContent(named)
		const roles = this.#roles.getOrInsertComputed(schema, () => [])
		const known = roles.find((r) => sameContent(r.content, content))
		if (known !== undefined) {
			return known.role
		}
		const role: OwnedRole = { ...named.owned, writes: new Map<string, OwnedWrite>() }
		roles.push({ content, role })
		return role
	}

	/** The reader of `role` over its login's artifacts `base`: the one of its content, made at its first role. */
	readerOf(role: ServableRole, base: RealityArtifacts): RoleReader {
		const content = readerContent(role.named)
		const readers = this.#readers.getOrInsertComputed(base, () => [])
		const known = readers.find((r) => sameContent(r.content, content))
		if (known !== undefined) {
			return known
		}
		const owned = this.readerRole(role.named, base.checked)
		const reader: RoleReader = {
			content,
			artifacts: once(() => roleArtifacts({ ...role.named, owned }, base))
		}
		readers.push(reader)
		return reader
	}
}

/**
 * The reads of one generate's logins, compiled once for each reader of `readers` (RoleReaders) over each login's
 * artifacts, each query once for each request: what every login's read compile reads (loginReads), so a query its
 * workloads run on several roles that read alike compiles once. Its compiles are its own, held for its life alone:
 * the readers' artifacts may outlive it, its workloads' queries never do.
 */
export class ReadCompiles {
	readonly readers: RoleReaders
	readonly #compiled = new Map<
		RoleReader,
		Map<
			BuiltQuery,
			Array<{
				readonly request: ExecutionRequest
				readonly read: Result.Result<ReadTemplate, CompileError>
			}>
		>
	>()

	constructor(readers: RoleReaders) {
		this.readers = readers
	}

	/**
	 * `query` compiled for `request` over `reader`'s artifacts, once for the reader, as a program of the role `role`
	 * names: a query is built over its own role, which a reader shared by roles of one content compiles it under, so a
	 * query over any of them is a program of the role it runs on, its check `checked` where that is the one its compile
	 * would make. A check handed to a query the reader compiled already is dropped unread.
	 */
	compiled(
		reader: RoleReader,
		role: ParsedRole,
		query: BuiltQuery,
		request: ExecutionRequest,
		checked: CheckedRead | undefined
	): Result.Result<ReadTemplate, CompileError> {
		const known = this.#compiled
			.getOrInsertComputed(reader, () => new Map())
			.getOrInsertComputed(query, () => [])
		const kept = known.find((k) => sameContent(k.request, request))
		if (kept !== undefined) {
			return kept.read
		}
		const read = Result.flatMap(reader.artifacts(), (artifacts) =>
			Result.map(templateFor(query, role, artifacts, request, checked), (compiled) => ({
				compiled,
				artifacts
			}))
		)
		known.push({ request, read })
		return read
	}
}

/** How the reads of the role `role` names compile through `reader` (ReadCompiles `compiled`). */
const readerCompile =
	(compiles: ReadCompiles, reader: RoleReader, role: ParsedRole): ReadCompile =>
	(query, request, checked) =>
		compiles.compiled(reader, role, query, request, checked)

/**
 * `member` compiled for a role through its reader's compile `compile` (readerCompile), its clocked readings counting
 * from `source` (rowsRequest), its rows' check `checked`'s where that is the one their compile would make, as its served
 * form reads it (CompiledRead): a read that does not compile is its CompileError.
 */
const compiledRead = (
	member: ReadMember,
	compile: ReadCompile,
	source: ClockSource,
	checked: CheckedRead | undefined
): Result.Result<CompiledRead, CompileError> => {
	const rowsOf = (rowsMember: RowsMember) =>
		Result.map(
			compile(rowsMember.input, rowsRequest(rowsMember.desc, source), checked),
			(rows): CompiledRead => ({
				kind: "rows",
				member: rowsMember,
				rows
			})
		)
	switch (member.kind) {
		case "query":
		case "ordered":
		case "key":
			return rowsOf(member)
		case "paged":
			return Result.flatMap(
				compile(member.input, rowsRequest(member.desc, source), checked),
				(rows) =>
					Result.map(pagedTemplate(member.input, compile), (page): CompiledRead => ({
						kind: "paged",
						member,
						rows,
						page
					}))
			)
	}
}

/**
 * The plan of every statement a compiled read's served form may send (CompiledRead): its rows' (served/forms.ts
 * ServedRead), and a paged member's every window's besides (ServedPage). What the installation asks an index for each
 * read of, so a read no index serves is a missed index of the generate that plans it, and nothing else asks one for it
 * (sql/plan.ts planRequests).
 */
export const readPlansOf = (read: CompiledRead): ReadonlyArray<ReadPlan<AccessIndexRequest>> => {
	switch (read.kind) {
		case "rows":
			return readPlans(read.rows.compiled.template)
		case "paged":
			return [...readPlans(read.rows.compiled.template), ...pagePlans(read.page.page)]
	}
}

/**
 * What every statement a compiled read's served form may send reaches as PostgreSQL runs it (sql/reach.ts): its rows'
 * one statement's, and a paged member's every window's besides, a call sending one of them.
 */
export const readReachOf = (read: CompiledRead): Reach => {
	const reach = new ReachOf()
	for (const s of readStatementsOf(read)) {
		reach.statement(s)
	}
	return reach.reach()
}

/** Every statement a compiled read's served form may send (`readPlansOf`), as its builder stated it. */
const readStatementsOf = (read: CompiledRead): ReadonlyArray<SqlStatement> => {
	switch (read.kind) {
		case "rows":
			return readStatements(read.rows.compiled.template)
		case "paged":
			return [...readStatements(read.rows.compiled.template), ...pageStatements(read.page.page)]
	}
}

/**
 * Every read member of a role's workloads compiled for the role, once (CompiledRead), by the program's name:
 * what the workload plan reads each read's plans of (readPlansOf) and the role's served form is projected from
 * (adapter/served/login.ts), its served file compiling none again.
 */
export type RoleReads = ReadonlyMap<string, CompiledRead>

/**
 * Every read member of `workload` compiled on each of the roles `roles` that it runs on (programsOn), through the
 * role's reader over the login's artifacts `base` (ReadCompiles), once for every role that reads alike, its clocked
 * readings counting from `clock` (reads.ts compiledRead), its rows' check the one generate's workload plan made on the
 * role (program/compile.ts CheckedRead), taken from `planned` at `login`, the role's name, the program's and the clock
 * binding the rows are read under (planned.ts PlannedFrontends takeCheck), once, none where the plan made none, in the
 * roles' order: what the installation asks the indexes of a login's reads for
 * (servedWorkload), before any of them is projected, so the served file each is projected into later resolves every
 * read it makes, and what that served file projects. A read that does not compile on a role is that role's
 * ChangeRefused at the program. A read whose compile dies of a defect is kept at its role and program, and the reads go
 * on without it: every read's defect is thrown as one once every role compiled, beside the refusal it met (core
 * invariant.ts defectsKept).
 */
export const loginReads = (
	workload: ReadonlyArray<ParsedWorkload>,
	roles: ReadonlyMap<RoleName, ServableRole>,
	clock: ClockSource,
	base: RealityArtifacts,
	compiles: ReadCompiles,
	login: string,
	planned: PlannedFrontends
): Result.Result<ReadonlyMap<RoleName, RoleReads>, ChangeRefused> =>
	defectsKept((log): Result.Result<ReadonlyMap<RoleName, RoleReads>, ChangeRefused> => {
		const out = new Map<RoleName, RoleReads>()
		for (const [name, role] of roles) {
			const compile = readerCompile(compiles, compiles.readers.readerOf(role, base), role.input)
			const reads = new Map<string, CompiledRead>()
			for (const member of programsOn(role.input, workload)) {
				if (member.kind === "changeSet") {
					continue
				}
				const read = log.kept(`role ${name}, program ${member.name}`, () =>
					compiledRead(
						member,
						compile,
						clock,
						planned.takeCheck({
							laws: base.laws,
							login,
							role: name,
							program: member.name,
							clock: rowsRequest(member.desc, clock).clock,
							read: "rows"
						})
					)
				)
				if (!read.ok) {
					continue
				}
				if (!read.value.ok) {
					return Result.err({
						place: { kind: "program", role: name, program: member.name },
						error: read.value.error
					})
				}
				reads.set(member.name, read.value.value)
			}
			out.set(name, reads)
		}
		return Result.ok(out)
	}, changeRefusals)
