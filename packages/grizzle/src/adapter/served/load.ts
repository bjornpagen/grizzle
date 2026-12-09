import * as Arr from "effect/Array"
import * as Result from "effect/Result"
import type { WriteEntry, WriteEntryParts } from "#adapter/apply/compile.ts"
import { readBacks } from "#adapter/apply/readback.ts"
import type { BoundReads, HostCall } from "#adapter/apply/run.ts"
import { faultAt } from "#adapter/connection/config.ts"
import { contextOver, type TypedContext } from "#adapter/db/claims.ts"
import { toResult } from "#adapter/engine.ts"
import { OpenError } from "#adapter/errors/execution.ts"
import {
	type CallInputRefused,
	DbConfigRefused,
	ServedLoginRefused
} from "#adapter/errors/failures.ts"
import { rowOptions } from "#adapter/options.ts"
import { type PageRuntime, pageRuntimeOf } from "#adapter/page/template.ts"
import { readParams } from "#adapter/reader/params.ts"
import { type ParamCodecs, paramCodecs } from "#adapter/reader/relations.ts"
import { type ReadProgram, readProgram } from "#adapter/reader/run.ts"
import type { DecodedRow } from "#adapter/reader/stream.ts"
import type { PrologueStatements } from "#adapter/wire/batch.ts"
import { type InstallationWitness, servedWitness } from "#adapter/witness/index.ts"
import type { ArrayMember, ClosedTable } from "#compiler/plan/change.ts"
import type {
	BindContext,
	CallerParamDecl,
	Codebook,
	CompileError,
	EncodingFailure,
	ParamValue,
	PatternReads,
	Row,
	SchemaFingerprint
} from "#compiler/plan/common.ts"
import type { PageVariant } from "#compiler/plan/read.ts"
import {
	type Advice,
	codeNames,
	loadWrite,
	memberFactsOf,
	nominal,
	recordsReader,
	roleInSpace,
	type RoleSpace,
	rosterCodebook,
	ServedPatterns,
	closedTableOf
} from "#compiler/plan/runtime.ts"
import type {
	MemberForm,
	ServedChange,
	ServedFile,
	ServedKey,
	ServedLive,
	ServedMember,
	ServedPage,
	ServedRead,
	ServedReadLive,
	ServedRoleForm,
	ServedSession,
	ServedTables,
	ServedVariants
} from "#compiler/plan/serve.ts"

/**
 * A served login's workload loaded: the one thing a layer reads of its login, rebuilt once per layer from the committed
 * file (served/forms.ts ServedFile), and never again per request. Every closure a program runs is rebuilt here by the
 * constructors the compile path runs it through: each declared parameter's codec, each read's program and its decoder
 * bound to the program's layouts, each page's runtime template and its decoder bound to every request variant's
 * layouts, each ChangeSet's read-backs, codecs and read-backs decoder, and each role's refusal classifier and claims'
 * codecs, all under the codebook of the file's own rosters. Nothing is compiled and no schema is evaluated.
 *
 * A read of a role's workload as one call reads it, loaded: the declared parameters a call supplies and their codecs,
 * its program, its rows' reader (its decoder bound to the program's layouts), its key, the shape of its answer and the
 * head fields its rows are keyed by (served/forms.ts ServedKey), and how it is called (served/forms.ts ServedReadLive):
 * answered at its call's instant alone, or live, woken by no row for a read of closed relations alone, or by the
 * tables a change of which its subscriptions route by.
 */
export interface LoadedRead {
	readonly params: ReadonlyArray<CallerParamDecl>
	readonly codecs: ParamCodecs
	readonly program: ReadProgram
	readonly read: (row: Row) => DecodedRow
	readonly key: ServedKey
	readonly live: ServedReadLive
	/** What its transaction is planned under (ServedRead `advice`), which every call's prologue sets. */
	readonly advice: Advice
}

/**
 * A paged member's page, loaded: its runtime template, its decoder bound to each template's layouts, and what a window's
 * transaction is planned under, whichever variant it sends (ServedPage `advice`).
 */
export interface LoadedPage {
	readonly runtime: PageRuntime
	readonly reads: { readonly [V in PageVariant]: (row: Row) => DecodedRow }
	readonly advice: Advice
}

/**
 * How one call of a loaded ChangeSet reads its write's host inputs (apply/run.ts HostCall), decided once at load by its
 * array members: a ChangeSet that holds some takes each call's facts beside its parameters (live/program.ts InputCheck), a
 * record holding under each member's op a record holding under its relation an array of its facts, read once at the
 * boundary
 * (runtime/write/members.ts memberFactsOf, the one checker of a call's facts), a value of any other shape the
 * EncodingFailure that names it; one that holds none takes its parameters alone. Each call holds the values the
 * declaration bound.
 */
export type ChangeCall =
	| {
			readonly kind: "params"
			readonly call: (params: unknown) => Result.Result<HostCall, CallInputRefused>
	  }
	| {
			readonly kind: "facts"
			readonly call: (
				facts: unknown,
				params: unknown
			) => Result.Result<HostCall, CallInputRefused | EncodingFailure>
	  }

/**
 * A ChangeSet compiled for one set of its fill contexts, loaded: its write entry, its read-backs' decoder bound, and how
 * each call reads its host inputs (ChangeCall).
 */
export interface LoadedChange {
	readonly entry: WriteEntry
	readonly reads: BoundReads<unknown>
	readonly call: ChangeCall
}

/** The member facts of a call of a ChangeSet that holds no array member. */
const noMemberFacts: ReadonlyMap<string, ReadonlyArray<unknown>> = new Map()

/**
 * How each call of the ChangeSet `program`, as its workload serves it, which declares the parameters `declared`, binds
 * `bound` and holds array members `members`, reads its host inputs: its parameters by their declared names
 * (reader/params.ts readParams), then its facts where it holds array members.
 */
const changeCall = (
	program: string,
	declared: ReadonlyArray<CallerParamDecl>,
	bound: ReadonlyMap<string, ParamValue>,
	members: ReadonlyArray<ArrayMember>
): ChangeCall =>
	Arr.isReadonlyArrayNonEmpty(members)
		? {
				kind: "facts",
				call: (facts, params) =>
					Result.flatMap(readParams(program, declared, params), (read) =>
						Result.map(toResult(memberFactsOf(facts, members)), (factsRead) => ({
							params: read,
							bound,
							members: factsRead
						}))
					)
			}
		: {
				kind: "params",
				call: (params) =>
					Result.map(readParams(program, declared, params), (read) => ({
						params: read,
						bound,
						members: noMemberFacts
					}))
			}

/** A ChangeSet's variants by its fill contexts, each leaf loaded. */
export type LoadedVariants =
	| { readonly kind: "change"; readonly change: LoadedChange }
	| {
			readonly kind: "split"
			readonly context: string
			readonly holding: LoadedVariants
			readonly lacking: LoadedVariants
	  }

/**
 * One member of a role's workload, loaded (served/forms.ts ServedMember): its name, its wire as generate committed it
 * (live/member.ts ServedWire), the JSON forms of its input and its events and the digest a client names them by, which
 * a call over HTTP is parsed and answered by, and what runs it, by its kind.
 */
export type LoadedMember = MemberForm<{
	readonly read: LoadedRead
	readonly page: LoadedPage
	readonly variants: LoadedVariants
}> & { readonly wire: ServedMember["wire"] }

/**
 * One role of the login, loaded: its name in the login, the PostgreSQL role each of its Dbs' transactions enters, the
 * contexts it declares, typed, which a token's claims decode through, its wire as generate committed it
 * (live/member.ts RoleWire), whose witness every member's errors are encoded by, and its workload's members in order.
 */
export interface LoadedRole {
	readonly name: string
	readonly installed: string
	readonly contexts: ReadonlyArray<TypedContext>
	readonly wire: ServedRoleForm["wire"]
	readonly members: ReadonlyArray<LoadedMember>
	/** A read's refusal by a domain its statements cast a value to (witness/classify.ts domainRefusal). */
	readonly domain: InstallationWitness["domain"]
}

/**
 * A served login, loaded: its declared name and its base's, the PostgreSQL role every session of its pool logs in as,
 * the fingerprint every Db's prologue guards the ledger with, the prologue's two texts, its sessions' startup options and
 * control texts, its roles in the login's order, and its installed tables (`tables`).
 */
export interface LoadedLogin {
	readonly login: string
	readonly base: string
	readonly role: string
	readonly fingerprint: SchemaFingerprint
	readonly prologue: PrologueStatements
	/** What every session of the login's pool sends that no program states (wire/pool.ts makePool). */
	readonly session: ServedSession
	readonly roles: Arr.NonEmptyReadonlyArray<LoadedRole>
	/** The installed tables its statements read and write, with their indexes, which its explains name plans by. */
	readonly tables: ServedTables
	/** The installation's live change source, which the login's live reads are woken by (served/forms.ts ServedLive). */
	readonly live: ServedLive
}

/** A read's decoder bound to `layouts` under `bind`, its refusal a defect of the compile that wrote the file. */
const boundReader = (
	read: Pick<ServedRead, "decoder">,
	layouts: Arr.NonEmptyReadonlyArray<ReadProgram["layouts"][number]>,
	bind: BindContext
): Result.Result<(row: Row) => DecodedRow, CompileError> =>
	toResult(recordsReader(read.decoder, layouts, bind))

/**
 * A ChangeSet's read-backs as a served file holds them, and its reads decoder bound to their Row's layout, once: a
 * layout the decoder cannot bind is a defect of the compile that wrote the file, its CompileError.
 */
const servedReads = (
	entry: WriteEntry,
	decoder: ServedChange["decoder"]
): Result.Result<BoundReads<unknown>, CompileError> => {
	const runs = entry.readBacks
	return Result.map(toResult(recordsReader(decoder, [runs.layout], entry.bind)), (read) => ({
		runs,
		read
	}))
}

/** A read, loaded under the codes `codes` and the bind context `bind`. */
const loadRead = (
	read: ServedRead,
	codes: Codebook,
	bind: BindContext
): Result.Result<LoadedRead, CompileError> => {
	const program = readProgram(read.source, codes)
	return Result.map(boundReader(read, program.layouts, bind), (reader) => ({
		params: read.params,
		codecs: paramCodecs(read.params, codes),
		program,
		read: reader,
		key: read.key,
		live: read.live,
		advice: read.advice
	}))
}

/** A paged member's page, loaded over its read's parameters. */
const loadPage = (
	page: ServedPage,
	read: ServedRead,
	codes: Codebook,
	bind: BindContext
): Result.Result<LoadedPage, CompileError> =>
	Result.gen(function* () {
		const runtime = pageRuntimeOf({ page, params: read.params, codes })
		const variant = (v: PageVariant) =>
			boundReader(read, runtime.artifact.requests[v].layouts, bind)
		return {
			runtime,
			reads: {
				first: yield* variant("first"),
				after: yield* variant("after"),
				last: yield* variant("last"),
				before: yield* variant("before"),
				at: yield* variant("at")
			},
			advice: page.advice
		}
	})

/**
 * A served file's program as its entry, branded as an installed plan's (apply/compile.ts WriteEntry): generate compiled
 * it under ParamSource `planned`, and a served compile under the snapshot's `recorded` parameter types
 * (served/compile.ts compileServed takes InstalledArtifacts), so the file a layer loads is the proof (loadChange). It
 * mints in the runtime the layer loads, so the runtime reaches no compile module for it.
 */
export const loadedEntry = (parts: WriteEntryParts): WriteEntry =>
	nominal<WriteEntryParts, WriteEntry>()(parts)

/** A ChangeSet compiled for one set of its fill contexts, loaded: its entry, read by its role's `witness`, its write
 * prepared against the file's closed relations, each call read as the program `name` its workload serves it under. */
const loadChange = (
	name: string,
	change: ServedChange,
	witness: WriteEntry["witness"],
	closed: ClosedTable,
	codes: Codebook,
	bind: BindContext,
	patterns: PatternReads
): Result.Result<LoadedChange, CompileError> => {
	const program = change.program
	const entry = loadedEntry({
		program: loadWrite(program, codes, closed, patterns),
		witness,
		readBacks: readBacks(change.readBacks, codes),
		codecs: paramCodecs(program.params, codes),
		bind
	})
	return Result.map(servedReads(entry, change.decoder), (reads) => ({
		entry,
		reads,
		call: changeCall(name, program.params, change.bound, change.members)
	}))
}

/** The variants of the ChangeSet `name`, each leaf loaded. */
const loadVariants = (
	name: string,
	variants: ServedVariants,
	witness: WriteEntry["witness"],
	closed: ClosedTable,
	codes: Codebook,
	bind: BindContext,
	patterns: PatternReads
): Result.Result<LoadedVariants, CompileError> => {
	switch (variants.kind) {
		case "change":
			return Result.map(
				loadChange(name, variants.change, witness, closed, codes, bind, patterns),
				(change): LoadedVariants => ({ kind: "change", change })
			)
		case "split":
			return Result.gen(function* () {
				const holding = yield* loadVariants(
					name,
					variants.holding,
					witness,
					closed,
					codes,
					bind,
					patterns
				)
				const lacking = yield* loadVariants(
					name,
					variants.lacking,
					witness,
					closed,
					codes,
					bind,
					patterns
				)
				return { kind: "split", context: variants.context, holding, lacking }
			})
	}
}

/** One member of a role's workload, loaded. */
const loadMember = (
	member: ServedMember,
	witness: WriteEntry["witness"],
	closed: ClosedTable,
	codes: Codebook,
	bind: BindContext,
	patterns: PatternReads
): Result.Result<LoadedMember, CompileError> => {
	switch (member.kind) {
		case "read":
			return Result.map(loadRead(member.read, codes, bind), (read): LoadedMember => ({
				name: member.name,
				wire: member.wire,
				kind: "read",
				read
			}))
		case "key":
			return Result.map(loadRead(member.read, codes, bind), (read): LoadedMember => ({
				name: member.name,
				wire: member.wire,
				kind: "key",
				fields: member.fields,
				read
			}))
		case "paged":
			return Result.gen(function* () {
				const read = yield* loadRead(member.read, codes, bind)
				const page = yield* loadPage(member.page, member.read, codes, bind)
				return { name: member.name, wire: member.wire, kind: "paged", read, page }
			})
		case "change":
			return Result.map(
				loadVariants(member.name, member.variants, witness, closed, codes, bind, patterns),
				(variants): LoadedMember => ({
					name: member.name,
					wire: member.wire,
					kind: "change",
					variants
				})
			)
	}
}

/** A member of a served file whose forms do not bind as a layer loads it: its role, its program and the refusal. */
export interface UnboundMember {
	readonly role: string
	readonly program: string
	readonly error: CompileError
}

/**
 * One role of the login, loaded under the file's above laws, the PostgreSQL role it enters `installed`: a member whose
 * forms do not bind refused at its program (UnboundMember).
 */
const loadRole = (
	role: ServedRoleForm,
	installed: string,
	file: ServedFile,
	closed: ClosedTable,
	codes: Codebook,
	bind: BindContext,
	patterns: PatternReads
): Result.Result<LoadedRole, UnboundMember> =>
	Result.gen(function* () {
		const witness = servedWitness(role.refusals, file.above, codes)
		const members: Array<LoadedMember> = []
		for (const member of role.members) {
			members.push(
				yield* Result.mapError(
					loadMember(member, witness, closed, codes, bind, patterns),
					(error): UnboundMember => ({ role: role.name, program: member.name, error })
				)
			)
		}
		return {
			name: role.name,
			installed,
			contexts: Arr.map(role.contexts, (context) => contextOver(context, context.fields, codes)),
			wire: role.wire,
			members,
			domain: witness.domain
		}
	})

/** A refusal of the served file at stage config. */
const refusedFile = (reason: ServedLoginRefused): OpenError => new OpenError({ reason })

/**
 * The PostgreSQL role the installation of role space `roles`, its DbConfig's (connection/config.ts ParsedConnection
 * `roles`), installs for the stem a served file names, or the DbConfig's refusal at its role prefix, which takes the
 * role past PostgreSQL's identifier limit (core/identity.ts roleInSpace).
 */
const installedRole = (roles: RoleSpace, stem: string): Result.Result<string, OpenError> => {
	const role = roleInSpace(roles, stem)
	return role.ok
		? Result.succeed(role.value)
		: Result.fail(
				new OpenError({
					reason: new DbConfigRefused(
						faultAt(["DbConfig"], "rolePrefix", {
							kind: "installedRole",
							role: role.error.role,
							limit: role.error.limit
						})
					)
				})
			)
}

/**
 * Every role of `file`, loaded in its order (loadRole), each installed under `installed`, the codebook of the file's own
 * rosters and the bind context of its codes: a member whose forms do not bind refused by `refused`.
 */
const rolesOf = <E>(
	file: ServedFile,
	installed: (stem: string) => Result.Result<string, E>,
	refused: (member: UnboundMember) => E
): Result.Result<Arr.NonEmptyReadonlyArray<LoadedRole>, E> =>
	Result.gen(function* () {
		const codes = rosterCodebook(file.rosters)
		const bind: BindContext = { options: rowOptions, names: codeNames(codes) }
		const patterns = ServedPatterns.of(file.matchers)
		/** The file's closed relations indexed for the host's reads, each once for the login (fill.ts closedTableOf). */
		const closed = closedTableOf(file.closed)
		const [first, ...rest] = file.roles
		const loaded = (served: ServedRoleForm) =>
			Result.flatMap(installed(served.installed), (role) =>
				Result.mapError(loadRole(served, role, file, closed, codes, bind, patterns), refused)
			)
		const head = yield* loaded(first)
		const roles: Arr.NonEmptyArray<LoadedRole> = [head]
		for (const served of rest) {
			const next = yield* loaded(served)
			roles.push(next)
		}
		return roles
	})

/**
 * Whether every form `file` holds binds as a layer loads it (rolesOf, its roles at their stems): the compile's check of
 * the served file it projects, the one binding of its decoders to its programs' layouts beside a layer's own load, a
 * member whose forms do not bind its UnboundMember.
 */
export const servedFileBinds = (file: ServedFile): Result.Result<void, UnboundMember> =>
	Result.map(
		rolesOf(file, Result.succeed, (unbound) => unbound),
		() => undefined
	)

/**
 * The served login a layer serves, loaded from its file as its served login read it (served/json.ts servedFile), for the
 * login named `name`, its roles installed in the role space `roles`, its DbConfig's: refused at stage config when the
 * file is another login's, or a role it names takes past PostgreSQL's identifier limit under the config's role prefix;
 * then everything its programs run, rebuilt under the codebook of its own rosters (see the header), each PostgreSQL
 * role its installed name. A form the file holds that its own compile would not bind is a refusal at stage schema,
 * which `grizzle check` keeps from any committed file.
 */
export const loadServed = (
	file: ServedFile,
	name: string,
	roles: RoleSpace
): Result.Result<LoadedLogin, OpenError> =>
	Result.gen(function* () {
		if (file.login !== name) {
			return yield* new ServedLoginRefused({ login: name, file: file.login }).pipe(
				refusedFile,
				Result.fail
			)
		}
		const role = yield* installedRole(roles, file.role)
		const loadedRoles = yield* rolesOf(
			file,
			(stem) => installedRole(roles, stem),
			(refused) => new OpenError({ reason: refused.error })
		)
		return {
			login: file.login,
			base: file.base,
			role,
			fingerprint: file.fingerprint,
			prologue: file.prologue,
			session: file.session,
			roles: loadedRoles,
			tables: file.tables,
			live: file.live
		}
	})
