import { defectsKept } from "@bjornpagen/grizzle-text/base/invariant"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import { sameContent } from "#compiler/core/canonical.ts"
import { CompileError, prose } from "#compiler/core/errors.ts"
import { once } from "#compiler/core/lazy.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import { compareStrings } from "#compiler/core/order.ts"
import {
	type ClockBinding,
	type ClockSource,
	noClock,
	transactionClock
} from "#compiler/ir/clock.ts"
import {
	compilePageOf,
	type PageTemplate,
	statedOrderOf
} from "#compiler/lower/shapes/page/compile.ts"
import { type CheckedRead, readBinding } from "#compiler/program/compile.ts"
import { type ParsedRole, queryInput } from "#compiler/program/input.ts"
import { roleArtifacts, type SchemaArtifacts } from "#compiler/program/schema.ts"
import { pagePlans, readPlans } from "#compiler/program/served.ts"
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
import type { ReadDesc, WorkloadProgram } from "#compiler/program/workload/value.ts"
import { queryState } from "#compiler/query/build/state.ts"
import type { OwnedRole, OwnedWrite } from "#compiler/schema/own.ts"
import type { ReadPlan } from "#compiler/sql/plan.ts"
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
	query: unknown,
	request: ExecutionRequest,
	checked: CheckedRead | undefined
) => Result.Result<ReadTemplate, CompileError>

/**
 * A paged member's page: its ordered query compiled for pages by `compile` and its page template compiled over the
 * stated order (lower/shapes/page/compile.ts compilePageOf), or the refusal of a query read inside its attachment, which
 * no page serves; what generate's workload plan reads the plans of and a served file serves.
 */
const pagedTemplate = (
	query: unknown,
	compile: ReadCompile
): Result.Result<ReadTemplate & { readonly page: PageTemplate }, CompileError> => {
	if ((queryState(query)?.pending.size ?? 0) > 0) {
		return Result.err(
			CompileError.make(
				prose(
					"AttachedPage",
					SourceLoc("page", []),
					"a page over a query read by an attachment: its rules read a parent variable, and a long child list is its own top-level query keyed by the parent"
				)
			)
		)
	}
	return Result.flatMap(compile(query, pageRequest, undefined), (read) =>
		Result.map(pageOf(read), (page) => ({ ...read, page }))
	)
}

/** The page template of a query compiled for pages, over the order its Description states (statedOrderOf). */
export const pageOf = (read: ReadTemplate): Result.Result<PageTemplate, CompileError> => {
	const { compiled, artifacts } = read
	/** The location compileQuery checks the template's Description at (program/compile.ts, label "query"). */
	const checkedAt = SourceLoc("query", [])
	return Result.flatMap(statedOrderOf(compiled.desc, checkedAt), (stated) =>
		compilePageOf(compiled.template.programs, {
			stated,
			names: artifacts.reads,
			binding: readBinding(artifacts)
		})
	)
}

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

/** What a read on `role` reads of it (ReaderContent). */
const readerContent = (role: ServableRole): ReaderContent => {
	const { owned, views } = role.named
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
 * `role` with its writes erased, as its reads read it (RoleReader), the one such role of each role: what a reader's
 * artifacts are built over (RoleReaders readerOf), and the world a workload's plan checks a read on before it hands the
 * check to the read's served compile (program/workload/compile.ts plannedRead), so the two read one checked schema
 * (analysis/schema.ts checkedRoleOver), which that compile holds a handed check to (program/compile.ts compileQuery).
 */
export const readerRole = (role: OwnedRole): OwnedRole => {
	const known = readerRoles.get(role)
	if (known !== undefined) {
		return known
	}
	const reader: OwnedRole = { ...role, writes: new Map<string, OwnedWrite>() }
	readerRoles.set(role, reader)
	return reader
}

/** Each role's reader role (readerRole), by the role. */
const readerRoles = new WeakMap<OwnedRole, OwnedRole>()

/**
 * A role as its reads read it: the first role of its content (ReaderContent) over a login's artifacts, with its writes
 * erased, and its artifacts over the login's built from that alone (program/schema.ts roleArtifacts), where a read
 * first compiles through it, so a read compiled over them reads no write of any role, and a reader no read compiles
 * through builds none. Every role of the same content over the same login's artifacts reads through it (RoleReaders).
 */
interface RoleReader {
	readonly content: ReaderContent
	readonly artifacts: () => Result.Result<SchemaArtifacts, CompileError>
}

/**
 * The readers of the roles of logins (RoleReader), one for each content over each login's artifacts, made where a
 * compile first reads it and held for the holder's life: a compile of a login's reads reads them through its
 * ReadCompiles, and a holder of several compiles of one login under one snapshot, each its own workloads, gives each
 * the one RoleReaders, so each reader's artifacts are built once for all of them (adapter/served/compile.ts
 * SnapshotCompiler).
 */
export class RoleReaders {
	readonly #readers = new Map<SchemaArtifacts, Array<RoleReader>>()

	/** The reader of `role` over its login's artifacts `base`: the one of its content, made at its first role. */
	readerOf(role: ServableRole, base: SchemaArtifacts): RoleReader {
		const content = readerContent(role)
		const readers = this.#readers.getOrInsertComputed(base, () => [])
		const known = readers.find((r) => sameContent(r.content, content))
		if (known !== undefined) {
			return known
		}
		const reader: RoleReader = {
			content,
			artifacts: once(() =>
				roleArtifacts({ ...role.named, owned: readerRole(role.named.owned) }, base)
			)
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
			unknown,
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
		query: unknown,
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
			Result.flatMap(queryInput(query), (input) =>
				Result.map(templateFor(input, role, artifacts, request, checked), (compiled) => ({
					compiled,
					artifacts
				}))
			)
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
	const rowsOf = (rowsMember: RowsMember, query: unknown) =>
		Result.map(
			compile(query, rowsRequest(rowsMember.desc, source), checked),
			(rows): CompiledRead => ({
				kind: "rows",
				member: rowsMember,
				rows
			})
		)
	switch (member.kind) {
		case "query":
		case "ordered":
			return rowsOf(member, member.value)
		case "key":
			return rowsOf(member, member.query)
		case "paged":
			return Result.flatMap(
				compile(member.value, rowsRequest(member.desc, source), checked),
				(rows) =>
					Result.map(pagedTemplate(member.value, compile), (page): CompiledRead => ({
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
 * Every read member of a role's workloads compiled for the role, once (CompiledRead), by the program's name:
 * what the workload plan reads each read's plans of (readPlansOf) and the role's served form is projected from
 * (adapter/served/login.ts), its served file compiling none again.
 */
export type RoleReads = ReadonlyMap<string, CompiledRead>

/**
 * The check generate's workload plan made of a read program's rows on a role (program/compile.ts CheckedRead), taken by
 * the role's name, the program's and the clock binding the rows are read under (planned.ts PlannedFrontends takeCheck),
 * once: none where the plan made none.
 */
export type ReadChecks = (
	role: string,
	program: string,
	clock: ClockBinding
) => CheckedRead | undefined

/** No check planned: the reads of a login whose workloads no plan checked beside them. */
export const noReadChecks: ReadChecks = () => undefined

/**
 * Every read member of `workload` compiled on each of the roles `roles` that it runs on (programsOn), through the
 * role's reader over the login's artifacts `base` (ReadCompiles), once for every role that reads alike, its clocked
 * readings counting from `clock` (reads.ts compiledRead), its rows' check the one its plan made on the role, taken from
 * `checks`, by the role's name, in the roles' order: what the installation asks the indexes of a login's reads for
 * (servedWorkload), before any of them is projected, so the served file each is projected into later resolves every
 * read it makes, and what that served file projects. A read that does not compile on a role is that role's
 * ChangeRefused at the program. A read whose compile dies of a defect is kept at its role and program, and the reads go
 * on without it: every read's defect is thrown as one once every role compiled, beside the refusal it met (core
 * invariant.ts defectsKept).
 */
export const loginReads = (
	workload: ReadonlyArray<unknown>,
	roles: ReadonlyMap<string, ServableRole>,
	clock: ClockSource,
	base: SchemaArtifacts,
	compiles: ReadCompiles,
	checks: ReadChecks
): Result.Result<ReadonlyMap<string, RoleReads>, ChangeRefused> =>
	defectsKept((log): Result.Result<ReadonlyMap<string, RoleReads>, ChangeRefused> => {
		const out = new Map<string, RoleReads>()
		for (const [name, role] of roles) {
			const running = programsOn(role.input, workload)
			if (!running.ok) {
				return Result.err({ role: name, program: undefined, error: running.error })
			}
			const compile = readerCompile(compiles, compiles.readers.readerOf(role, base), role.input)
			const reads = new Map<string, CompiledRead>()
			for (const member of running.value) {
				if (member.kind === "changeSet") {
					continue
				}
				const read = log.kept(`role ${name}, program ${member.name}`, () =>
					compiledRead(
						member,
						compile,
						clock,
						checks(name, member.name, rowsRequest(member.desc, clock).clock)
					)
				)
				if (!read.ok) {
					continue
				}
				if (!read.value.ok) {
					return Result.err({ role: name, program: member.name, error: read.value.error })
				}
				reads.set(member.name, read.value.value)
			}
			out.set(name, reads)
		}
		return Result.ok(out)
	}, changeRefusals)
