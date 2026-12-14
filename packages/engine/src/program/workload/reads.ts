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
import { readBinding } from "#compiler/program/compile.ts"
import type { BuiltQuery, ParsedRole } from "#compiler/program/input.ts"
import {
	type RealityArtifacts,
	type RoleArtifacts,
	roleArtifacts,
	type SchemaArtifacts
} from "#compiler/program/schema.ts"
import {
	type ServablePage,
	type ServableRows,
	servablePage,
	servableRows
} from "#compiler/program/served.ts"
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
import { programsOn } from "#compiler/program/workload/roles.ts"
import type { ParsedWorkload, ReadDesc, WorkloadProgram } from "#compiler/program/workload/value.ts"
import type { OwnedRole, OwnedWrite } from "#compiler/schema/own.ts"
import { servedSpine } from "#compiler/served/spine.ts"
import type { ReadPlan } from "#compiler/sql/plan.ts"
import { joinedReach, type Reach } from "#compiler/sql/reach.ts"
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
 * A read member compiled for a role over its artifacts, once (compiledRead), with the member, as its served form is
 * projected from it: its rows' statement (`rows`, ServableRows), a query's, an ordered query's or a key's lookup, and a
 * paged member's page besides (`paged`, ServablePage), its ordered query compiled for pages and its every window. What
 * generate's workload plan reads the plans of (readPlansOf), which the installation asks its indexes for, and what the
 * role's served form is projected from (adapter/served/login.ts), advised by the indexes the installation then holds:
 * the snapshot resolves a read's index, and no read compiles again for its served file. It holds what the served file
 * states of the read and no IR of its compile, so a generate's reads, held from their compile to their served files,
 * hold their served forms, never every read's lowering at once.
 */
export type CompiledRead =
	| { readonly kind: "rows"; readonly member: RowsMember; readonly rows: ServableRows }
	| {
			readonly kind: "paged"
			readonly member: Extract<ReadMember, { readonly kind: "paged" }>
			readonly rows: ServableRows
			readonly page: ServablePage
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
 * whichever login's role of the content met it first.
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
	#readerRole(named: NamedRole, schema: CheckedSchema): OwnedRole {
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
		const owned = this.#readerRole(role.named, base.checked)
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
 * artifacts, each query once for each request, and each page once: what every login's read compile reads
 * (loginReads), so a query its workloads run on several roles that read alike compiles once. Each compile is kept as
 * its served form is projected from it (ServableRows, ServablePage), its template dropped once projected, so what it
 * keeps is the served forms of its reads and no read's IR. Its compiles are its own, held for its life alone: the
 * readers' artifacts may outlive it, its workloads' queries never do.
 */
export class ReadCompiles {
	readonly readers: RoleReaders
	readonly #rows = new Map<
		RoleReader,
		Map<
			BuiltQuery,
			Array<{
				readonly request: ExecutionRequest
				readonly read: Result.Result<ServableRows, CompileError>
			}>
		>
	>()
	readonly #pages = new Map<
		RoleReader,
		Map<BuiltQuery, Result.Result<ServablePage, CompileError>>
	>()

	constructor(readers: RoleReaders) {
		this.readers = readers
	}

	/**
	 * `query` compiled for `request` over `reader`'s artifacts (template), once for the reader, as its served read is
	 * projected from it (ServableRows).
	 */
	rows(
		reader: RoleReader,
		role: ParsedRole,
		query: BuiltQuery,
		request: ExecutionRequest
	): Result.Result<ServableRows, CompileError> {
		const known = this.#rows
			.getOrInsertComputed(reader, () => new Map())
			.getOrInsertComputed(query, () => [])
		const kept = known.find((k) => sameContent(k.request, request))
		if (kept !== undefined) {
			return kept.read
		}
		const read = Result.map(template(reader, role, query, request), (t) => servableRows(t.compiled))
		known.push({ request, read })
		return read
	}

	/**
	 * A paged member's page: its ordered query compiled for pages over `reader`'s artifacts (template) and its page
	 * template compiled over the page that compile completed (pageOf), once for the reader, as its served page is
	 * projected from it (ServablePage), on its Description's delivered spine, under the codes of the artifacts it compiled
	 * against. Its query spells no parent
	 * variable of an attachment: its Description was read where its workload was built (program/input.ts
	 * parseBuiltQuery), which refuses one.
	 */
	page(
		reader: RoleReader,
		role: ParsedRole,
		query: BuiltQuery
	): Result.Result<ServablePage, CompileError> {
		const known = this.#pages.getOrInsertComputed(reader, () => new Map())
		const kept = known.get(query)
		if (kept !== undefined) {
			return kept
		}
		const page = Result.flatMap(template(reader, role, query, pageRequest), (read) =>
			Result.map(pageOf(read), (p) =>
				servablePage(p, read.compiled, servedSpine(read.compiled.desc), read.artifacts.names.codes)
			)
		)
		known.set(query, page)
		return page
	}
}

/**
 * `query` compiled for `request` over `reader`'s artifacts, as a program of the role `role` names: a query is built
 * over its own role, which a reader shared by roles of one content compiles it under, so a query over any of them is a
 * program of the role it runs on.
 */
const template = (
	reader: RoleReader,
	role: ParsedRole,
	query: BuiltQuery,
	request: ExecutionRequest
): Result.Result<ReadTemplate, CompileError> =>
	Result.flatMap(reader.artifacts(), (artifacts) =>
		Result.map(templateFor(query, role, artifacts, request), (compiled) => ({
			compiled,
			artifacts
		}))
	)

/**
 * `member` compiled for a role through its reader `reader` in `compiles` (ReadCompiles), its clocked readings counting
 * from `source` (rowsRequest), as its served form reads it (CompiledRead): a read that does not compile is its
 * CompileError.
 */
const compiledRead = (
	member: ReadMember,
	compiles: ReadCompiles,
	reader: RoleReader,
	role: ParsedRole,
	source: ClockSource
): Result.Result<CompiledRead, CompileError> => {
	const rowsOf = (rowsMember: RowsMember) =>
		Result.map(
			compiles.rows(reader, role, rowsMember.input, rowsRequest(rowsMember.desc, source)),
			(rows): CompiledRead => ({ kind: "rows", member: rowsMember, rows })
		)
	switch (member.kind) {
		case "query":
		case "ordered":
		case "key":
			return rowsOf(member)
		case "paged":
			return Result.flatMap(
				compiles.rows(reader, role, member.input, rowsRequest(member.desc, source)),
				(rows) =>
					Result.map(compiles.page(reader, role, member.input), (page): CompiledRead => ({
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
			return read.rows.plans
		case "paged":
			return [...read.rows.plans, ...read.page.plans]
	}
}

/**
 * What every statement a compiled read's served form may send reaches as PostgreSQL runs it (sql/reach.ts): its rows'
 * one statement's, and a paged member's every window's besides, a call sending one of them.
 */
export const readReachOf = (read: CompiledRead): Reach => {
	switch (read.kind) {
		case "rows":
			return read.rows.reach
		case "paged":
			return joinedReach([read.rows.reach, read.page.reach])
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
 * readings counting from `clock` (reads.ts compiledRead), each checked in its compile (program/compile.ts
 * compileQuery), in the roles' order: what the installation asks the indexes of a login's reads for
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
	compiles: ReadCompiles
): Result.Result<ReadonlyMap<RoleName, RoleReads>, ChangeRefused> =>
	defectsKept((log): Result.Result<ReadonlyMap<RoleName, RoleReads>, ChangeRefused> => {
		const out = new Map<RoleName, RoleReads>()
		for (const [name, role] of roles) {
			const reader = compiles.readers.readerOf(role, base)
			const reads = new Map<string, CompiledRead>()
			for (const member of programsOn(role.input, workload)) {
				if (member.kind === "changeSet") {
					continue
				}
				const read = log.kept(`role ${name}, program ${member.name}`, () =>
					compiledRead(member, compiles, reader, role.input, clock)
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
