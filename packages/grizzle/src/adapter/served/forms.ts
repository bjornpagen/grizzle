import { Array as Arr, Result } from "effect"
import type { CompiledChange } from "#adapter/apply/compile.ts"
import { installedEntry, type WriteEntry } from "#adapter/apply/entry.ts"
import { readBacks } from "#adapter/apply/readback.ts"
import type { BoundReads } from "#adapter/apply/run.ts"
import { toResult } from "#adapter/engine.ts"
import { type PageRuntime, pageRuntimeOf } from "#adapter/page/template.ts"
import type { CompiledPage, RowsForm } from "#adapter/reader/reader.ts"
import { paramCodecs } from "#adapter/reader/relations.ts"
import { type OwnFlight, ownFlight } from "#adapter/served/flights.ts"
import type { RoleContext } from "#adapter/served/role.ts"
import type { InstallationWitness } from "#adapter/witness/index.ts"
import { paramDomainsOf } from "#compiler/plan/catalog.ts"
import {
	borrowRefused,
	type ChangeEntry,
	type CompiledWrite,
	compiledFacts,
	compileParsed,
	type LockPlan,
	lockRanks,
	flightOf,
	inProcessCall,
	parsedChange,
	type ParsedChangeSet,
	type ServableEntry,
	servableEntry,
	sweepKeyFault,
	type WriteNames,
	writeAdvice,
	type LockOrder,
	type MemberAt,
	type MemberName,
	memberNameText
} from "#compiler/plan/change.ts"
import {
	type BindContext,
	bindGroups,
	type CallerParamDecl,
	type Codebook,
	type CompileError,
	Engine,
	type InstalledSource,
	noClock,
	type ParamSource,
	type QueryDesc,
	recordsReader,
	type RowDecoder,
	type SchemaArtifacts,
	type SchemaFingerprint
} from "#compiler/plan/common.ts"
import {
	type CompiledTemplate,
	pageAdvice,
	pageOf,
	type PageTemplate,
	type QueryTemplate,
	type ReadTemplate,
	servedPage,
	servedSpine,
	type Advice,
	type IndexResolver
} from "#compiler/plan/read.ts"
import type { ServedPage, ServedSpine } from "#compiler/plan/serve.ts"

/**
 * The read-backs of the entry's artifact and `decoder` bound to their layout, once: a layout the decoder cannot bind is
 * the ChangeSet's CompileError.
 */
export const boundReads = <R>(
	entry: WriteEntry,
	decoder: RowDecoder<R>
): Result.Result<BoundReads<R>, CompileError> => {
	const runs = entry.readBacks
	const read = bindGroups(decoder, (form) => recordsReader(form, [runs.layout], entry.bind))
	return read.ok ? Result.succeed({ runs, read: read.value }) : Result.fail(read.error)
}

/**
 * The forms of a login's compile: a query's rows form and read form, an ordered query's page template, and a
 * ChangeSet's change form, each projected for one role (adapter/served/login.ts) from what the login's workload plan
 * compiled of it (engine program/workload/compile.ts loginReads, change.ts loginChanges), none compiled here again.
 * Compile time only.
 */

/**
 * The rows form of `query`, from its rows as the workload plan compiled them for a role (`rows`), read by `decoder`:
 * its template, never bound here; the served file it is projected into binds the decoder to its program's layouts
 * where it is loaded (served/load.ts), the compile's check of the file among them.
 */
export const rowsFormOf = <A>(
	query: unknown,
	rows: ReadTemplate,
	decoder: () => RowDecoder<A>
): RowsForm<A> => ({ query, decoder, compiled: rows.compiled })

/**
 * A paged member's page as its served file holds it: its template served on its read's delivered spine, its statements'
 * specs emitted under `codes`, under the advice the installation `resolve` resolves by gives its plans (engine
 * program/served.ts pageAdvice, servedPage), refused as UninstalledIndex where it reads through an index the installation
 * does not hold.
 */
export const servedPageOf = (
	page: CompiledPage,
	desc: QueryDesc,
	codes: Codebook,
	resolve: IndexResolver
): Result.Result<ServedPage, CompileError> =>
	Result.map(toResult(pageAdvice(page.template, resolve)), (advice) =>
		servedPage(page.template, servedSpine(desc), codes, advice)
	)

/** What a page's template compiles from: the query template compiled with read "page", its Description and artifacts. */
interface PageTemplateInput {
	readonly template: QueryTemplate
	readonly desc: QueryDesc
	readonly artifacts: SchemaArtifacts
	/** How the installation behind `artifacts` resolves each read's index (served/role.ts RoleContext `resolve`). */
	readonly resolve: IndexResolver
}

/** A page's runtime beside the page template it was served from, which a bench's variants rewrite. */
export interface CompiledPageTemplate {
	readonly runtime: PageRuntime
	readonly template: PageTemplate
}

/**
 * The page runtime of a query template compiled for a page, with its compiled page template: its page compiled over
 * the page its compile completed (engine program/workload/reads.ts pageOf), its runtime that page's (pageRuntimeOver).
 */
export const compiledPageTemplateFor = (
	input: PageTemplateInput
): Result.Result<CompiledPageTemplate, CompileError> => {
	const { template, desc, artifacts, resolve } = input
	const compiled = { template, desc }
	return Result.flatMap(toResult(pageOf({ compiled, artifacts })), (page) =>
		Result.map(pageRuntimeOver(page, compiled, artifacts.names.codes, resolve), (runtime) => ({
			runtime,
			template: page
		}))
	)
}

/**
 * The runtime of `page`, compiled for a query's page read `compiled`: served with its read's parameters and spine under
 * `codes`, its transaction planned under the advice `resolve` gives its plans (engine program/served.ts pageAdvice), a
 * read through an index the installation does not hold refused as UninstalledIndex (compiledPageRuntime).
 */
const pageRuntimeOver = (
	page: PageTemplate,
	compiled: CompiledTemplate,
	codes: Codebook,
	resolve: IndexResolver
): Result.Result<PageRuntime, CompileError> =>
	Result.map(toResult(pageAdvice(page, resolve)), (advice) =>
		compiledPageRuntime({
			page,
			params: compiled.template.params,
			codes,
			spine: servedSpine(compiled.desc),
			advice
		})
	)

/** A compiled page and what its runtime is built from: its read's parameters and spine, and its codes. */
interface CompiledPageParts {
	readonly page: PageTemplate
	readonly params: ReadonlyArray<CallerParamDecl>
	readonly codes: Codebook
	readonly spine: ServedSpine
	/** What its transaction is planned under (engine program/served.ts pageAdvice). */
	readonly advice: Advice
}

/**
 * The runtime of a compiled page: served with its statements' specs emitted under its codes (engine program/served.ts
 * servedPage), then run as a served page runs (page/template.ts pageRuntimeOf).
 */
export const compiledPageRuntime = (parts: CompiledPageParts): PageRuntime =>
	pageRuntimeOf({
		page: servedPage(parts.page, parts.spine, parts.codes, parts.advice),
		params: parts.params,
		codes: parts.codes
	})

/**
 * A ChangeSet's program entry as its compile made it: the runtime's entry (apply/compile.ts CompiledChange), the
 * fingerprint of the schema it was compiled against, the installed names it read, and the value parsed whole.
 */
export interface CompiledEntry extends CompiledChange {
	readonly schema: SchemaFingerprint
	readonly names: WriteNames
	readonly change: ParsedChangeSet
}

/**
 * The runtime's entry of a ChangeSet compiled for a role (program/workload/change.ts ChangeEntry), built once over it
 * under the installation's codes `codes`: its program as an application runs it, its read-backs and its parameters'
 * codecs, beside the witness decoding of the artifacts it compiled against, which reads a refusal by its parameters'
 * pattern domains as theirs (InstallationWitness.declaring), and the role's bind context; refused as UninstalledIndex
 * where its advice reads through an index the installation `resolve` resolves by does not hold.
 */
export const runtimeEntry = (
	entry: ServableEntry<InstalledSource>,
	codes: Codebook,
	witness: InstallationWitness,
	bind: BindContext,
	resolve: IndexResolver,
	named: (advice: Advice) => Engine.Result<OwnFlight, CompileError>
): Result.Result<{ readonly entry: CompiledEntry; readonly flight: OwnFlight }, CompileError> =>
	Result.flatMap(toResult(writeAdvice(entry.compiled, resolve)), (advice) =>
		Result.map(toResult(named(advice)), (flight) => ({
			flight,
			entry: installedEntry(
				{ kind: "compiled", entry },
				({ entry: { compiled, schema, names, change } }) => ({
					program: flightOf(compiled, codes, advice),
					call: inProcessCall(flight.call, compiled, codes),
					compiled,
					schema,
					names,
					witness: witness.declaring(paramDomainsOf(compiled.params)),
					readBacks: readBacks(compiled.readBacks, codes),
					codecs: paramCodecs(compiled.params, codes),
					bind,
					change
				})
			)
		}))
	)

/**
 * A ChangeSet compiled now for a role (compiledWrite): its runtime's entry, which holds its write servable
 * (write/program/compile.ts ServableWrite), and its compiled write whole, with the front end, schedule, placements and
 * put choices a write oracle reads of it.
 */
export interface CompiledProgram {
	readonly entry: CompiledEntry
	readonly program: CompiledWrite
	/** The one flight of a generation of its own the entry calls (served/flights.ts OwnFlight), which no migrate
	 * installs: the harness that runs the entry installs it first. */
	readonly flight: OwnFlight
}

/** What a ChangeSet compiled now through a role is of the role: no workload's member (MemberName `compiledNow`). */
const compiledNow: MemberName = { kind: "compiledNow" }

/**
 * `entry`, compiled now through a role, refused where a site of it no borrow proves (BorrowRefused), a read of a sealed
 * unit at no key among them, which no certification judged beside the unit's founders (sweepKeyFault), else ranked under
 * `order`, its installation's lock order (write/borrow/plan.ts lockRanks), refused where a lock it takes the order does
 * not rank (UnrankedLock).
 */
const provedEntry = <S extends ParamSource>(
	entry: ChangeEntry<S>,
	order: LockOrder,
	at: MemberAt
): Engine.Result<ChangeEntry<S>, CompileError> => {
	const faults = [
		...entry.compiled.locks.faults,
		...Arr.map(entry.compiled.locks.sweeps, sweepKeyFault)
	]
	if (Arr.isReadonlyArrayNonEmpty(faults)) {
		return Engine.err(borrowRefused([{ member: at, faults }], "db.apply"))
	}
	return Engine.map(lockRanks(entry.compiled.locks.borrows, order), (ranks) => ({
		...entry,
		compiled: { ...entry.compiled, ranks }
	}))
}

/**
 * How a ChangeSet compiled now through `role` is proved and borrows (write/program/compile.ts LockPlan): over the role's
 * borrow facts (RoleContext `borrows`), its facts read back by the role's names.
 */
export const roleLocks = (role: RoleContext): LockPlan => ({
	installation: role.borrows.installation,
	facts: (artifact) => compiledFacts(memberNameText(compiledNow), artifact, role.borrows.names)
})

/**
 * The program entry of a ChangeSet for a role, compiled now for the contexts `claims` holds a fact of, against the
 * role's artifacts (served/role.ts RoleContext `artifacts`, `witness`), its flight proved and borrowed over the role's
 * borrow facts and ranked under its installation's lock order (RoleContext `borrows`): refused where a site of it no
 * borrow proves (BorrowRefused) or a lock it takes the order does not rank (UnrankedLock), and as UninstalledIndex where
 * its advice reads through an index the role's snapshot does not hold (deploy/snapshot/served.ts snapshotResolver).
 */
const writeEntry = (
	role: RoleContext,
	change: ParsedChangeSet,
	claims: ReadonlySet<string>
): Result.Result<CompiledProgram, CompileError> =>
	Result.flatMap(
		toResult(
			Engine.flatMap(
				compileParsed(role.artifacts, change, claims, roleLocks(role), noClock, role.clock),
				(compiled) =>
					provedEntry(compiled, role.borrows.order, {
						login: role.borrows.login,
						role: role.role.name,
						member: compiledNow
					})
			)
		),
		(entry) =>
			Result.map(
				runtimeEntry(
					servableEntry(entry),
					role.artifacts.names.codes,
					role.witness,
					role.bind,
					role.resolve,
					(advice) =>
						ownFlight(
							role.flight,
							servableEntry(entry).compiled,
							memberNameText(compiledNow),
							claims,
							advice
						)
				),
				(runtime) => ({ entry: runtime.entry, program: entry.compiled, flight: runtime.flight })
			)
	)

/**
 * A ChangeSet value compiled for a role and the contexts `claims` holds a fact of, as a test's Db compiles it for the
 * Db's claims: its runtime's entry and its compiled write whole (CompiledProgram).
 */
export const compiledWrite = (
	role: RoleContext,
	changes: unknown,
	claims: ReadonlySet<string>
): Result.Result<CompiledProgram, CompileError> =>
	Result.flatMap(toResult(parsedChange(role.schema, changes)), (change) =>
		writeEntry(role, change, claims)
	)
