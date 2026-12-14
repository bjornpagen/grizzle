import { Array as Arr, Order, Record as Rec, Result } from "effect"
import type { WorkloadForm } from "#adapter/db/workload.ts"
import { toEngine, toResult } from "#adapter/engine.ts"
import { applyLockHeldRead } from "#adapter/migrate/apply-lock.ts"
import type { RowsForm } from "#adapter/reader/reader.ts"
import { servedPageOf } from "#adapter/served/forms.ts"
import type { LayerRole, LoginSurface } from "#adapter/served/login.ts"
import { refusalsOf as servedRefusals } from "#adapter/served/refusals.ts"
import { type LawsAbove, lawsAbove } from "#adapter/witness/keylaw.ts"
import {
	closedNamed,
	type ClosedRows,
	countsUnder,
	guardedRelations,
	projectWrite,
	type Repeat,
	repeatOfVariants,
	type WriteAdvice,
	type ReadCalled,
	type ServableVariants,
	type ServableWrite,
	type ServedWrite,
	variantsEntries,
	variantsTraverse,
	writeAdvice
} from "#compiler/plan/change.ts"
import {
	type CallerParamDecl,
	type ClockParamDecl,
	type CompileError,
	defect,
	type Identifier,
	identifierOf,
	type InstallationKey,
	type InstalledSource,
	type LawId,
	type LoginDesc,
	loginStem,
	prepared,
	raisableOf,
	readGaps,
	type ScalarType,
	type SchemaArtifacts,
	servedLiveOf,
	servedSession,
	writesOf
} from "#compiler/plan/common.ts"
import {
	plannedEntry,
	fenceQuery,
	memberWire,
	type PlannedSession,
	type ProgramFootprints,
	roleWire,
	sealQuery,
	servedMatchers,
	servedMembers,
	servedRosters,
	type UnservedMember,
	writeReserve
} from "#compiler/plan/migration.ts"
import {
	pageKey,
	type ServableRows,
	servableAdvice,
	servedReadLive,
	servedRead,
	type IndexResolver
} from "#compiler/plan/read.ts"
import {
	enterStatement,
	ledgerStatements,
	type ServedAbove,
	type ServedChange,
	type ServedContext,
	type ServedFile,
	type ServedKey,
	type ServedMember,
	type ServedMemberForm,
	type ServedRead,
	type ServedReadLive,
	type ServedRecords,
	type ServedRefusals,
	type ServedRoleForm,
	type ServedSnapshot,
	type ServedTable,
	type ServedTables,
	type ServedVariants,
	type SnapshotTables,
	type ServedLive,
	type UnsourcedLogin,
	type RefusedProgram,
	refusedProgram,
	readableOver
} from "#compiler/plan/serve.ts"

/**
 * A login's compile as its served file holds it (packages/engine/src/served/forms.ts ServedFile): what `grizzle
 * generate` writes and `grizzle check` compares, from the one compile of the login's roles (served/login.ts plannedLoginRoles)
 * under the snapshot it serves. Compile time only: a layer reads the file, never this.
 *
 * What a login's compile is: its Description, the snapshot it compiles under, at its base's level, and its roles, each
 * with its programs compiled.
 */
export interface CompiledServed {
	readonly login: LoginDesc
	/**
	 * The targets of the installation's committed folders, in folder order, each its fingerprint's hex, the last this
	 * compile's snapshot's own (repeats kept, a custom folder's target its predecessor's): what the Db's entry tells the
	 * snapshot guard a head is an ancestor of the Db by (engine deploy/ledger/ledger.ts enterStatement), Behind rather than
	 * Migrated.
	 */
	readonly chain: Arr.NonEmptyReadonlyArray<string>
	/** How the login is served beyond its served file (login.ts LoginSurface), which its catalogue is written for. */
	readonly surface: LoginSurface
	readonly snapshot: ServedSnapshot
	readonly roles: ReadonlyArray<LayerRole>
	/**
	 * The declared names of the relations its programs read and write (schema/reach.ts footprintOf, login.ts
	 * workloadReach).
	 */
	readonly footprint: ReadonlySet<string>
	/**
	 * Each query program's footprint, by name, as the workload plan read it (program/workload/compile.ts
	 * WorkloadFootprints), which its served read routes changes by on every role it runs on.
	 */
	readonly footprints: ProgramFootprints
	/** The records its base lists over its footprint (served/forms.ts ServedFile records). */
	readonly records: ReadonlyMap<string, ServedRecords>
}

/**
 * The installed tables of the relations in `readable` (deploy/snapshot/types.ts SnapshotTables, engine
 * analysis/derived/canonical.ts readableOver), each with
 * the name of every index PostgreSQL holds on it, in code-unit order, by schema and name (ServedTables): what an explain
 * of the login's members names a plan by. The planner may scan any of a readable table's indexes, whatever level's law
 * or access asked for it, and no table outside them: a relation the statements name, read through a role's views,
 * stands for the base relations its entry reads, a derived one for what its definition reads (schema/reach.ts
 * footprintOf), and a stored canonical relation's table is read where its form stands. Each index's reasons stay in
 * snapshot.json, which generate reads and no layer loads.
 */
const tablesOf = (installed: SnapshotTables, readable: ReadonlySet<string>): ServedTables => {
	const out: Record<string, Readonly<Record<string, ServedTable>>> = {}
	for (const [schema, tables] of Rec.toEntries(installed)) {
		const kept = Arr.filterMap(Rec.toEntries(tables), ([name, table]) =>
			readable.has(table.relation)
				? Result.succeed([
						name,
						{ relation: table.relation, indexes: Arr.sort(Rec.keys(table.indexes), Order.String) }
					] as const)
				: Result.failVoid
		)
		if (Arr.isReadonlyArrayNonEmpty(kept)) {
			out[schema] = Rec.fromEntries(kept)
		}
	}
	return out
}

/** The key a read's rows are delivered under where no page keys them: its rows' own (engine program/served.ts templateKey). */
const ownKey = (rows: ServableRows): ServedKey => rows.key

/**
 * A rows form's read, served: its rows as the workload plan projected them (engine program/served.ts ServableRows), its
 * decoder's form, the key its rows are delivered under, its rows' own (ownKey) unless a page's is given, and how it is
 * called, `live` (served/forms.ts
 * ServedReadLive), refused as UninstalledIndex where its advice reads through an index the installation `resolve`
 * resolves by does not hold.
 */
const readOf = (
	form: RowsForm<unknown>,
	live: ServedReadLive,
	key: (rows: ServableRows) => ServedKey,
	resolve: IndexResolver
): Result.Result<ServedRead, CompileError> => {
	const { rows } = form
	return Result.map(toResult(servableAdvice(rows, resolve)), (advice) =>
		servedRead(rows, form.decoder(), key(rows), live, advice)
	)
}

/**
 * A ChangeSet's variants, served: each compiled change its program, projected at the level it was compiled for, its
 * role's (write/program/served.ts projectWrite), its read-backs, its reads decoder's form, the values its
 * declaration bound and the array members a call supplies (servedMembers), or every reason no call can serve it
 * (UnservedMember: a bound value with no canonical text, two array members of one relation), or UninstalledIndex where
 * its advice reads through an index the installation does not hold.
 */
const variantsOf = (
	variants: ServableVariants<InstalledSource>,
	resolve: IndexResolver,
	projected: (compiled: ServableWrite, advice: WriteAdvice) => ServedWrite
): Result.Result<ServedVariants, UnservedMember | CompileError> =>
	toResult(
		variantsTraverse(variants, ({ entry, decoder }) => {
			const compiled = entry.compiled
			return toEngine(
				Result.gen(function* () {
					const members = yield* toResult(
						servedMembers(compiled.binding.members, entry.change.opaque)
					)
					const advice = yield* toResult(writeAdvice(compiled, resolve))
					const change: ServedChange = {
						program: projected(compiled, advice),
						readBacks: compiled.readBacks,
						decoder: decoder.form,
						bound: entry.change.values,
						members
					}
					return change
				})
			)
		})
	)

/**
 * One workload member of a role, served: a read's and a key's read, a paged read's read beside its page, served under
 * the advice the installation gives its plans and on its read's delivered spine, its rows keyed by the page's order, and a ChangeSet's variants. A read
 * is called as its member is (liveOf): answered, with no footprint, since no change wakes it; or live, woken by its
 * footprint, the workload plan's for its program, among `footprints`, named as installed under `names`.
 */
const memberOf = (
	member: WorkloadForm,
	footprints: ProgramFootprints,
	names: SchemaArtifacts["names"],
	resolve: IndexResolver,
	projected: (compiled: ServableWrite, advice: WriteAdvice) => ServedWrite
): Result.Result<ServedMemberForm, UnservedMember | CompileError> => {
	const { name } = member
	const liveOf = (called: ReadCalled): ServedReadLive => {
		switch (called) {
			case "answered":
				return { kind: "answered" }
			case "live": {
				const read = footprints.get(name)
				if (read === undefined) {
					defect(
						`the footprint of query program ${name}, a live query of its login's workload plan`
					)
				}
				return servedReadLive(read, names)
			}
		}
	}
	switch (member.kind) {
		case "read":
			return Result.map(
				readOf(member.read.form, liveOf(member.read.called), ownKey, resolve),
				(read): ServedMemberForm => ({ name, kind: "read", read })
			)
		case "key":
			return Result.map(
				readOf(member.read.form, liveOf(member.read.called), ownKey, resolve),
				(read): ServedMemberForm => ({ name, kind: "key", fields: member.fields, read })
			)
		case "paged":
			return Result.gen(function* () {
				const page = yield* servedPageOf(member.page, resolve)
				const read = yield* readOf(
					member.read.form,
					liveOf(member.read.called),
					() => pageKey(page),
					resolve
				)
				return { name, kind: "paged", read, page }
			})
		case "change":
			return Result.map(
				variantsOf(member.variants, resolve, projected),
				(variants): ServedMemberForm => ({
					name,
					kind: "change",
					variants
				})
			)
	}
}

/** A role's contexts, served: each one's name, source and typed fields. */
const contextsOf = (role: LayerRole): ReadonlyArray<ServedContext> =>
	Arr.map(role.contexts, (c) => ({
		name: c.name,
		source: c.source,
		fields: Arr.map(c.fields, (f) => ({ name: f.name, type: f.type }))
	}))

/** Each compiled write of a ChangeSet's variants. */
const variantsWrites = (
	variants: ServableVariants<InstalledSource>
): ReadonlyArray<ServableWrite> => Arr.map(variantsEntries(variants), (entry) => entry.compiled)

/**
 * What a repeat of a call of each ChangeSet of `roles`' workloads does, by its program's name, over every variant it
 * compiled to (write/program/repeat.ts repeatOfVariants): what an MCP door, whose login serves one role, states of
 * each write tool.
 */
export const workloadRepeats = (roles: ReadonlyArray<LayerRole>): ReadonlyMap<string, Repeat> =>
	new Map(
		Arr.flatMap(
			Arr.flatMap(roles, (role) => role.workload),
			(member: WorkloadForm): ReadonlyArray<readonly [string, Repeat]> =>
				member.kind === "change"
					? [
							[
								member.name,
								repeatOfVariants(Arr.map(variantsWrites(member.variants), (w) => w.repeat))
							] as const
						]
					: []
		)
	)

/**
 * The closed relations a login's served writes evaluate, each once by name (served/forms.ts ServedFile closed): every
 * one a write's binding or witness names, drawn from the schema the write compiled over (runtime/write/fill.ts closedTableOf), in
 * the order the roles, their members and their variants first name it.
 */
const closedOfLogin = (roles: ReadonlyArray<LayerRole>): ReadonlyMap<string, ClosedRows> => {
	const table = new Map<string, ClosedRows>()
	for (const role of roles) {
		for (const member of role.workload) {
			if (member.kind === "change") {
				for (const write of variantsWrites(member.variants)) {
					const named = [
						...write.binding.evaluation.closed,
						...write.binding.witness.evaluation.closed
					]
					const missing = Arr.dedupe(Arr.filter(named, (name) => !table.has(name)))
					for (const [name, indexed] of closedNamed(missing, write.frontend.schema.closedTable())) {
						table.set(name, indexed.closed)
					}
				}
			}
		}
	}
	return table
}

/**
 * The classifier of a role, as data (served/refusals.ts refusalsOf), cut to what its members' writes can raise
 * (program/schema.ts raisableOf) by what they judge (Judged): every relation its compiled writes write and every
 * relation those writes change besides them, a family's owner and members (schema/reach.ts writesOf), which
 * raisableOf reads with the stored derived relations the judge keeps from them at COMMIT; and for each
 * compiled write, the type of each claim of a context the role reads and of each scalar parameter it declares, which
 * its statements cast to it. Beside them, every relation a guard of its compiled writes reads held
 * (write/borrow/plan.ts guardedRelations), which its moved lookup's refusal names, written by the role or not. A role
 * whose members write nothing judges nothing and guards nothing, so it classifies nothing.
 */
const refusalsOf = (role: LayerRole): ServedRefusals => {
	const writes = Arr.flatMap(role.workload, (member) =>
		member.kind === "change" ? variantsWrites(member.variants) : []
	)
	const claims = Arr.flatMap(role.contexts, (context) =>
		Arr.map(context.fields, (field) => field.type)
	)
	const params = Arr.flatMap(role.workload, memberParams)
	const clocked = Arr.flatMap(role.workload, memberClocked)
	return servedRefusals(
		role.artifacts,
		raisableOf(role.artifacts, {
			written: writesOf(
				role.artifacts.owned,
				Arr.flatMap(writes, (write) => Arr.map(write.frontend.written, (r) => r.name))
			),
			cast: [
				...(writes.length === 0 ? [] : claims),
				...Arr.flatMap(params, paramTypes),
				...Arr.map(clocked, (param) => param.type)
			]
		}),
		params,
		new Set(guardedRelations(Arr.flatMap(writes, (write) => write.locks.borrows)))
	)
}

/**
 * The types a declared parameter's values are cast to as its statements bind them: a scalar's, each field's of a
 * relation's; none of a pattern parameter's, an ARE of plain text.
 */
const paramTypes = (param: CallerParamDecl): ReadonlyArray<ScalarType> => {
	switch (param.kind) {
		case "scalar":
			return [param.type]
		case "relation":
			return Arr.map(param.heading, (c) => c.type)
		case "pattern":
			return []
	}
}

/**
 * The parameters a member declares that a call supplies, each of whose values PostgreSQL checks against its
 * refinement's domain as it binds it: a read's, a key's, a page's, and every variant's of a ChangeSet.
 */
const memberParams = (member: WorkloadForm): ReadonlyArray<CallerParamDecl> => {
	switch (member.kind) {
		case "read":
		case "key":
			return member.read.form.rows.params
		case "paged":
			return [...member.read.form.rows.params, ...member.page.params]
		case "change":
			return Arr.flatMap(variantsWrites(member.variants), (write) => write.params)
	}
}

/**
 * The parameters a member binds to the database's clock, each of whose readings PostgreSQL checks against its
 * declared domain as its statement casts it: a read's, which binds some where its member is clocked, and every
 * variant's of a ChangeSet.
 */
const memberClocked = (member: WorkloadForm): ReadonlyArray<ClockParamDecl> => {
	switch (member.kind) {
		case "read":
		case "key":
		case "paged":
			return member.read.form.rows.clocked
		case "change":
			return Arr.flatMap(variantsWrites(member.variants), (write) => write.clocked)
	}
}

/**
 * One role of the login, served: its name, its PostgreSQL role, its level, its contexts, its classifier, its wire, read
 * off its classifier once (live/member.ts roleWire), and its members, each read with its footprint among the login's,
 * `footprints`, and each with its wire, read off its form once (live/member.ts memberWire), which a member whose shape
 * no wire spells refuses. Every refusal of a member's projection, a member no call can serve (UnservedMember), whose
 * advice reads through an index the snapshot does not hold (UninstalledIndex) or whose shape no wire spells, is refused
 * at its program (RefusedProgram).
 */
const roleOf = (
	role: LayerRole,
	footprints: ProgramFootprints,
	snapshot: ServedSnapshot,
	chain: Arr.NonEmptyReadonlyArray<string>
): Result.Result<ServedRoleForm, RefusedProgram> =>
	Result.gen(function* () {
		const name = role.schema.desc.name
		const schema = role.artifacts.names.schema
		const session: PlannedSession = {
			seal: sealQuery(schema),
			prologue: plannedEntry(schema, snapshot.planAdvice, chain),
			fence: fenceQuery(schema)
		}
		const projected = (compiled: ServableWrite, advice: WriteAdvice): ServedWrite =>
			projectWrite(
				compiled,
				advice,
				writeReserve(snapshot.derived.planned, session, compiled),
				countsUnder[snapshot.planAdvice],
				session.fence
			)
		const forms = yield* Result.all(
			Arr.map(role.workload, (member) =>
				Result.mapError(
					memberOf(member, footprints, role.artifacts.names, role.resolve, projected),
					refusedProgram(name, member.name)
				)
			)
		)
		const refusals = refusalsOf(role)
		const wire = roleWire({ refusals }, schema)
		const members = yield* Result.all(
			Arr.map(forms, (form) =>
				toResult(memberWire(form, name, schema, wire)).pipe(
					Result.map((own): ServedMember => ({ ...form, wire: own })),
					Result.mapError(refusedProgram(name, form.name))
				)
			)
		)
		return {
			name,
			installed: role.theory,
			contexts: contextsOf(role),
			refusals,
			wire,
			members
		}
	})

/** One kind of owner's constraints above as a served file holds them: each one serving a law of `laws`, with those of
 * its laws alone (`cut`, which gives none where it serves none), under its owner, an owner none of whose constraints
 * serves one left out. */
const reportingAbove = <E>(
	owned: Readonly<Record<string, Readonly<Record<string, E>>>>,
	cut: (entry: E) => E | undefined
): Readonly<Record<string, Readonly<Record<string, E>>>> =>
	Rec.fromEntries(
		Arr.flatMap(Rec.toEntries(owned), ([owner, named]) => {
			const reporting = Arr.flatMap(Rec.toEntries(named), ([name, served]) => {
				const kept = cut(served)
				return kept === undefined ? [] : [[name, kept] as const]
			})
			return reporting.length === 0 ? [] : [[owner, Rec.fromEntries(reporting)] as const]
		})
	)

/** Those of `served` that are laws of `laws`, none where none is. */
const aboveOf = (
	served: Arr.NonEmptyReadonlyArray<LawId>,
	laws: LawsAbove["laws"]
): Arr.NonEmptyReadonlyArray<LawId> | undefined => {
	const above = Arr.filter(served, (law) => laws.has(law))
	return Arr.isReadonlyArrayNonEmpty(above) ? above : undefined
}

/**
 * The laws above a login's base as its served file holds them: every level schema, the laws of the levels above, and
 * the constraints above that report one of those laws. A violation reads the constraints above only where the role's
 * own tables name none, and names by them only a law of a level above (witness/keylaw.ts keyLawsOf lawsOf), so a
 * constraint reporting any other law is none a served Db reads.
 */
const servedAbove = (above: LawsAbove): ServedAbove => ({
	schemas: above.schemas,
	constraints: {
		tables: reportingAbove(above.constraints.tables, (c) => {
			const laws = aboveOf(c.laws, above.laws)
			return laws === undefined ? undefined : { kind: c.kind, laws }
		}),
		domains: reportingAbove(above.constraints.domains, (laws) => aboveOf(laws, above.laws))
	},
	laws: above.laws
})

/** How a member's read is called (served/forms.ts ServedReadLive), where it is a read; none for a write. */
const readLiveOf = (member: ServedMemberForm): ServedReadLive | undefined => {
	switch (member.kind) {
		case "read":
		case "key":
		case "paged":
			return member.read.live
		case "change":
			return undefined
	}
}

/** A live read of a login, a read's, a key's or a paged read's that is no answered read: its role, its program, its watch. */
interface LiveRead {
	readonly role: string
	readonly program: string
	readonly live: Exclude<ServedReadLive, { readonly kind: "answered" }>
}

/** Every live read of `roles`, in role and member order: an answered read registers no watch, and is none. */
const liveReadsOf = (roles: ReadonlyArray<ServedRoleForm>): ReadonlyArray<LiveRead> =>
	Arr.flatMap(roles, (role) =>
		Arr.flatMap(role.members, (member): ReadonlyArray<LiveRead> => {
			const live = readLiveOf(member)
			return live === undefined || live.kind === "answered"
				? []
				: [{ role: role.name, program: member.name, live }]
		})
	)

/**
 * The login's live source as its served file holds it, decided from its live reads (liveReadsOf) alone: none where it
 * has none; where it has one, the installation's source (engine program/live.ts servedLiveOf), whose version notice
 * ends each of its watches at a migration, a constant read's too, so an installation with no source is the login's
 * refusal (UnsourcedLogin); and a routed read's footprint the source does not decode, its tables and routing columns
 * (readGaps), the refusal of the first such read's program (RefusedProgram, UncoveredRead).
 */
const loginLive = (
	reads: ReadonlyArray<LiveRead>,
	key: InstallationKey,
	internals: Identifier<"schema">,
	source: ServedSnapshot["derived"]["live"]
): Result.Result<ServedLive, UnsourcedLogin | RefusedProgram> => {
	const [first] = reads
	if (first === undefined) {
		return Result.succeed({ kind: "none" })
	}
	if (source.kind === "none") {
		return Result.fail({
			_tag: "UnsourcedLogin",
			read: { role: first.role, program: first.program }
		})
	}
	for (const read of reads) {
		const [gap, ...gaps] = read.live.kind === "routed" ? readGaps(source, read.live.footprint) : []
		if (gap !== undefined) {
			return Result.fail(
				refusedProgram(read.role, read.program)({ _tag: "UncoveredRead", gaps: [gap, ...gaps] })
			)
		}
	}
	return Result.succeed(servedLiveOf(key, internals, source))
}

/**
 * The served file of a login's compile (see the header): the login, the snapshot fingerprint it compiled under, its
 * base and that level's index, its PostgreSQL role, its base's schema and the prologue's and session's texts, its live
 * source, the codes of exactly the rosters its roles read, the laws above its base, and its roles. A ledger or login
 * role the naming door refuses is its CompileError, at the login; a program whose projection is refused, a workload
 * ChangeSet no call can serve, a member read through an index the snapshot does not hold, a shape no wire spells, or a
 * live read the snapshot's live source does not serve, a watching login's over a snapshot with no source among them,
 * its RefusedProgram, at the program; a live read over an installation with no live source, UnsourcedLogin, at the
 * login. Its live source is decided from its live reads alone (loginLive): a login with no live read, every read of
 * it answered or none at all, holds none and needs none; every other holds the installation's source, whose version
 * notice ends each of its watches at a migration, a constant read's too.
 */
export const servedFileOf = (
	compiled: CompiledServed
): Result.Result<ServedFile, CompileError | RefusedProgram | UnsourcedLogin> =>
	Result.gen(function* () {
		const { login, snapshot } = compiled
		const [first, ...rest] = compiled.roles
		if (first === undefined) {
			defect("a compiled login holds a role")
		}
		const schema = first.artifacts.names.schema
		const ledger = yield* toResult(ledgerStatements(schema))
		const entry = yield* toResult(enterStatement(schema, snapshot.planAdvice, compiled.chain))
		const fitted = yield* toResult(loginStem(login, snapshot.key))
		const role = identifierOf(fitted)
		const roles = yield* Result.all([
			roleOf(first, compiled.footprints, snapshot, compiled.chain),
			...Arr.map(rest, (layered) => roleOf(layered, compiled.footprints, snapshot, compiled.chain))
		])
		const used = servedRosters(roles)
		const live = yield* loginLive(liveReadsOf(roles), snapshot.key, schema, snapshot.derived.live)
		return {
			login: login.name,
			key: snapshot.key,
			fingerprint: snapshot.fingerprint,
			base: login.base.name,
			level: snapshot.level,
			role,
			schema,
			connections: login.connections,
			sla: login.sla,
			prologue: {
				seal: {
					call: ledger.seal.text,
					placed: ledger.sealPlaced.text,
					transition: applyLockHeldRead(snapshot.key)
				},
				fence: prepared(ledger.fence),
				enter: prepared(entry),
				planAdvice: snapshot.planAdvice
			},
			session: servedSession,
			live,
			rosters: new Map(
				Arr.map(
					Arr.filter([...snapshot.codes.rosters], ([name]) => used.has(name)),
					([name, codec]) => [name, codec.codes] as const
				)
			),
			matchers: servedMatchers(roles),
			closed: closedOfLogin(compiled.roles),
			above: servedAbove(lawsAbove(snapshot)),
			tables: tablesOf(
				snapshot.derived.tables,
				readableOver(first.artifacts.checked.canonical, compiled.footprint)
			),
			roles,
			records: compiled.records
		}
	})
