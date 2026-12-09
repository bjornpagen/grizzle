import { Array as Arr, Data, Effect, Record as Rec, Result } from "effect"
import { typedContext, type TypedContext } from "#adapter/db/claims.ts"
import type { ChangeVariants, WorkloadForm } from "#adapter/db/workload.ts"
import { fromEngine, rowOptions, toResult } from "#adapter/engine.ts"
import { boundChangeForm, readFormOf, rowsFormOf, runtimeEntry } from "#adapter/served/forms.ts"
import { installationWitness } from "#adapter/served/refusals.ts"
import type { RoleBorrows, RoleContext } from "#adapter/served/role.ts"
import type { InstallationWitness } from "#adapter/witness/index.ts"
import type { LawsAbove } from "#adapter/witness/keylaw.ts"
import {
	type BorrowInstallation,
	borrowRefused,
	refusedMembers,
	type ChangeEntry,
	type ChangeRefused,
	compilingLogin,
	derivedUnitRelations,
	installationOrder,
	installationWrites,
	installedBorrows,
	loginChanges,
	noneKept,
	regroupedChanges,
	loginRole,
	noPlannedFrontends,
	programsOn,
	rankedRoles,
	readCalled,
	type RoleChanges,
	RoleViews,
	type ServableRole,
	servableRoles,
	type ServableVariants,
	variantsEntries,
	type WorkloadProgram,
	type LockOrder
} from "#compiler/plan/change.ts"
import {
	type AnyWorkload,
	baseArtifacts,
	type BaseInput,
	type BindContext,
	type BuiltSchema,
	catchRefusal,
	type ClockSource,
	type Codebook,
	codeNames,
	CompileError,
	defect,
	Engine,
	type InstalledArtifacts,
	type InstalledSource,
	type LoginDesc,
	malformedDescription,
	type NamedLogin,
	namedRole,
	noServedTypes,
	ownBuiltLogin,
	type Owned,
	ownedEntry,
	type OwnedLogin,
	type ParamSource,
	parseBuiltSchema,
	type PlannedFacts,
	type ParsedRole,
	parseRole,
	type QueryDesc,
	type SchemaArtifacts,
	type ServedTypes,
	silentPhases,
	SourceLoc,
	stemOf,
	transactionClock,
	type WorldStem
} from "#compiler/plan/common.ts"
import {
	type CompiledRead,
	type ReadTemplate,
	type RowsMember,
	templateFor,
	type IndexResolver,
	loginReads,
	ReadCompiles,
	RoleReaders,
	type RoleReads
} from "#compiler/plan/read.ts"
import {
	type CompileFacts,
	footprintOf,
	servedImportsOf,
	type PlanBasis,
	planBasis,
	type RealityReading,
	type RoleProgram
} from "#compiler/plan/serve.ts"

/**
 * One login's compile: every program of its workloads compiled for every role it runs on, what `grizzle generate`
 * commits as the login's served workload and `grizzle check` compiles again to compare. Compile time only: no runtime
 * module imports it.
 *
 * A login's compile refused: the role it was compiling, by its name in the login, the program of the login's workloads
 * that refused, none where the role's own artifacts, contexts or theory did, and the compiler's refusal.
 */
class WorkloadRefused extends Data.TaggedError("WorkloadRefused")<{
	readonly role: string
	readonly program: string | undefined
	readonly error: CompileError
}> {
	override get message(): string {
		const at =
			this.program === undefined
				? `role ${this.role}`
				: `program ${this.program} on role ${this.role}`
		return `${at} does not compile: ${this.error.message}`
	}
}

const loc = SourceLoc("login compile", [])

/**
 * The PostgreSQL role a Db of the role the artifacts were compiled for enters, as the artifacts compiled for it name it
 * (physical/ddl/names.ts worldNames); undefined for artifacts of reality. Every session of a login's pool logs in as
 * the login's role, and each of a Db's transactions enters its own role's by its prologue.
 */
const theoryRole = (artifacts: SchemaArtifacts): string | undefined =>
	artifacts.world.kind === "role" ? artifacts.world.names.role : undefined

/** A role's refusal of its own, before any program of it compiled. */
const roleRefused =
	(role: string) =>
	(error: CompileError): WorkloadRefused =>
		new WorkloadRefused({ role, program: undefined, error })

/**
 * A login as its compile reads it, every value of it read once, where the login was given: its Description; its base,
 * parsed (program/input.ts BaseInput); its roles, each parsed (program/input.ts ParsedRole), in its order, each by its
 * Description's name, which is its name in the login; its workloads; the parameter types it serves beside its workloads'
 * programs' (`stated`); and the relation values its base lists, which the records its served file carries hang off
 * (program/records.ts servedRecordsOf). A login value enters by builtLogin, its workloads as login(...) admitted them,
 * which held each role to the base, by content (schema/world.ts admitLogin); a login read from its Description has its
 * base read from its Owned, its roles read from theirs (program/input.ts roleOfDesc), no workload and no relation
 * value. Every role is compiled over the base the login's compilation owns once.
 */
export interface LoginInput {
	readonly desc: LoginDesc
	readonly base: BaseInput
	readonly roles: ReadonlyArray<ParsedRole>
	readonly workload: ReadonlyArray<AnyWorkload>
	/**
	 * The parameter types the login's workload plan serves beside the ones its programs state (physical/ddl/domains.ts
	 * ServedTypes), which the draft's plan serves as its programs' (cli/generate.ts plannedLogins): none for a login
	 * value, whose every served type a program of its workloads states. The one test addition left: an oracle case's
	 * query's parameter domains, its pattern domains and the domains outside its base, since the case's query is a
	 * checked DAG, which no workload value holds (test/support/oracle/install/drafted.ts oraclePlanUnder).
	 */
	readonly stated: ServedTypes
	readonly relations: ReadonlyArray<unknown>
}

/**
 * A login of a configured schema, as generate and check compile it: the login read where it was given (LoginInput),
 * from its value or its Description, and the login owned over its base's Owned (ownLoginOver).
 */
export interface ServedInput {
	readonly login: LoginInput
	readonly owned: OwnedLogin
}

/**
 * A login value login(...) built, read once where it is given (LoginInput), beside its base's built schema, which owns
 * the base once, and the stems the configuration holds to its role prefix: its own, and each role's, by its name in the
 * login, in its order.
 */
export interface BuiltLogin extends LoginInput {
	readonly base: BuiltSchema
	readonly stem: WorldStem
	readonly stems: ReadonlyArray<{ readonly name: string; readonly stem: WorldStem }>
}

/** The built login a value is, undefined for a value login(...) did not build. */
export const builtLogin = (value: unknown): BuiltLogin | undefined => {
	const entry = ownedEntry(value, "login")
	if (entry === undefined) {
		return undefined
	}
	const base = parseBuiltSchema(entry.value.base, loc)
	const listed = Rec.toEntries(entry.value.roles)
	const roles = Arr.map(listed, ([, r]) => parseRole(r.role, loc))
	return base.ok && Arr.every(roles, (r) => r.ok)
		? {
				desc: entry.desc,
				stem: stemOf(entry.value),
				base: base.value,
				roles: Arr.map(roles, (r) => r.value),
				stems: Arr.map(listed, ([name, r]) => ({ name, stem: stemOf(r.role) })),
				workload: entry.value.workload,
				stated: noServedTypes,
				relations: Rec.values(entry.value.base.relations)
			}
		: undefined
}

/**
 * The artifacts of a base over its plan's basis (physical/install/plan.ts PlanBasis), under its own installation, its
 * programs' parameters cast to the types `params` gives (program/schema.ts baseArtifacts): planned from the workload
 * generate plans the installation from, or recorded by the snapshot a served compile reads.
 */
export const artifactsOver = <S extends ParamSource>(
	basis: PlanBasis,
	params: S
): Engine.Result<SchemaArtifacts<S>, CompileError> => baseArtifacts(basis, params)

/**
 * The plan's basis of a login's base (physical/install/plan.ts PlanBasis), its law model compiled under the
 * installation's codes `codes` and the facts `derived` the installation records (physical/install/plan.ts planBasis):
 * the closed relations' constant names, so no closed relation's cells are packed, the foreign key graph's cycles, and
 * its whole set of text domains and library functions, so the base collects none of its own artifacts' objects again;
 * its checked schema read as `reading` says, within the installation where generate holds the installation's reading
 * (engine analysis/schema.ts RealityReading), so each level holds the installation's analysis by reference. What the
 * artifacts of a login's base are read over (artifactsUnder), and generate's, for a level below the configured schema,
 * built once before the workload's plan, which plans the level's logins over it as their served files compile them
 * (cli/generate.ts plannedLogins).
 */
export const basisUnder = (
	base: Owned,
	codes: Codebook,
	derived: CompileFacts,
	reading: RealityReading,
	served: ReadonlySet<QueryDesc>
): Engine.Result<PlanBasis, CompileError> =>
	planBasis(
		base,
		codes,
		derived.closed,
		derived.textDomains,
		derived.library,
		{
			kind: "recorded",
			cycles: derived.fkCycles,
			references: derived.references
		},
		reading,
		served
	)

/**
 * The artifacts of a login's base over its basis under the installation's facts (basisUnder), its programs' parameters
 * cast to the types the installation records: what every program of the login compiles against, read through its
 * role's views, a Db's from its snapshot's facts (compile.ts snapshotCompiled), the same facts generate's plan records
 * (plannedArtifacts) and compiles a login over a level below the configured schema under, so both compile it alike.
 */
export const artifactsUnder = (
	base: Owned,
	codes: Codebook,
	derived: CompileFacts & Pick<PlannedFacts, "params">,
	reading: RealityReading,
	served: ReadonlySet<QueryDesc>
): Engine.Result<InstalledArtifacts, CompileError> =>
	Engine.flatMap(
		basisUnder(base, codes, derived, reading, served),
		(basis): Engine.Result<InstalledArtifacts, CompileError> =>
			artifactsOver(basis, { kind: "recorded", installed: derived.params })
	)

/** A login owned over its base's Owned, which its roles are held to (login(...) held a built login's). */
export const ownLoginOver = (
	login: LoginInput,
	base: Owned
): Engine.Result<OwnedLogin, CompileError> => ownBuiltLogin(login.desc, base)

/**
 * What a login's workloads reach, over every program of them on each role of the login it runs on (programsOn): their
 * footprint, the relations they name (schema/reach.ts footprintOf), and their served imports, the closed imports the
 * installation serving them admits as stored canonical relations (schema/reach.ts servedImportsOf). A workload value no
 * workload(...) built is refused, as compiling the login's roles refuses it.
 */
export const workloadReach = ({
	login,
	owned
}: ServedInput): Effect.Effect<
	{ readonly footprint: ReadonlySet<string>; readonly served: ReadonlySet<QueryDesc> },
	WorkloadRefused
> =>
	Effect.gen(function* () {
		const programs: Array<RoleProgram> = []
		for (const role of login.roles) {
			const running = yield* Effect.mapError(
				fromEngine(programsOn(role, login.workload)),
				roleRefused(role.desc.name)
			)
			const ownedRole = loginRole(role, owned)
			for (const program of running) {
				programs.push({ role: ownedRole, program: program.desc })
			}
		}
		return { footprint: footprintOf(owned.base, programs), served: servedImportsOf(programs) }
	})

/**
 * A ChangeSet's variants as its login's change compile made them (program/workload/change.ts loginChanges), each entry
 * with its runtime's entry built over it, under the codes and witness decoding of the role's artifacts and its bind
 * context (served/forms.ts runtimeEntry), and its reads decoder bound to its read-backs' layout: a decoder that cannot
 * bind is the ChangeSet's CompileError. A split's lacking side binds first, the order its variants compiled in.
 */
const layerVariants = (
	role: RoleContext,
	witness: InstallationWitness,
	variants: ServableVariants<InstalledSource>
): Result.Result<ChangeVariants, CompileError> => {
	if (variants.kind === "form") {
		const entry = runtimeEntry(
			variants.entry,
			role.artifacts.names.codes,
			witness,
			role.bind,
			role.resolve
		)
		return Result.map(boundChangeForm(entry, variants.decoder), (form): ChangeVariants => ({
			kind: "form",
			form
		}))
	}
	return Result.gen(function* () {
		const lacking = yield* layerVariants(role, witness, variants.lacking)
		const holding = yield* layerVariants(role, witness, variants.holding)
		return { kind: "split", context: variants.context, holding, lacking }
	})
}

/**
 * The form of a read member that pages none, projected for `role` from its rows as the login's workload plan compiled
 * them for the role (engine program/workload/compile.ts loginReads): a query's or an ordered query's rows read as its
 * own, a key's as its relation's fact.
 */
const rowsMemberForm = (
	role: RoleContext,
	member: RowsMember,
	rows: ReadTemplate
): Result.Result<WorkloadForm, CompileError> => {
	switch (member.kind) {
		case "query":
		case "ordered": {
			const query = member.value
			return Result.map(
				rowsFormOf(role, query, rows, () => query.rows),
				(form): WorkloadForm => ({
					name: member.name,
					kind: "read",
					called: readCalled(member.desc),
					form
				})
			)
		}
		case "key": {
			const target = member.target
			const fact = target.relation.fact
			return Result.map(
				rowsFormOf(role, member.query, rows, () => fact),
				(form): WorkloadForm => ({
					name: member.name,
					kind: "key",
					called: readCalled(member.desc),
					fields: target.fields,
					form
				})
			)
		}
	}
}

/** The form of a read member, projected for `role` from its compile for the role (reads.ts CompiledRead). */
const readForm = (
	role: RoleContext,
	read: CompiledRead
): Result.Result<WorkloadForm, CompileError> => {
	switch (read.kind) {
		case "rows":
			return rowsMemberForm(role, read.member, read.rows)
		case "paged": {
			const { member } = read
			const query = member.value
			return Result.map(
				readFormOf(role, query, read, () => query.rows),
				(form): WorkloadForm => ({
					name: member.name,
					kind: "paged",
					called: readCalled(member.desc),
					form
				})
			)
		}
	}
}

/**
 * The form of one program of a role's workload, projected for the role from what the login's workload plan compiled of
 * it: a read's from its compile for the role, `reads`' (engine program/workload/compile.ts loginReads), a ChangeSet's
 * from its variants as the login's change compile made them, `changes`, the role's members, whose witness decoding is
 * `witness`. Nothing compiles here again.
 */
const programForm = (
	role: RoleContext,
	changes: ServableRole<InstalledSource>,
	reads: RoleReads,
	witness: InstallationWitness,
	program: WorkloadProgram
): Result.Result<WorkloadForm, CompileError> => {
	if (program.kind !== "changeSet") {
		const read = reads.get(program.name)
		if (read === undefined) {
			defect(`the compile of read program ${program.name}, which runs on its role`)
		}
		return readForm(role, read)
	}
	const compiled = changes.members.get(program.name)
	if (compiled === undefined) {
		defect(`the change compile of program ${program.name}, which runs on its role`)
	}
	return Result.map(layerVariants(role, witness, compiled), (variants): WorkloadForm => ({
		name: program.name,
		kind: "change",
		variants
	}))
}

/**
 * The workload of a role: every program of the login's workloads that runs on the role (programsOn), projected for the
 * role from its one compile, its reads' `reads`' and its ChangeSets' variants its login's change compile's, `changes`.
 * A program whose form does not project for the role is WorkloadRefused naming it, a read through an index the
 * snapshot does not hold among its refusals (deploy/snapshot/served.ts snapshotResolver, thrown where its advice
 * resolves it), and so is a workload value no workload(...) built, naming none.
 */
const compileRoleWorkload = (
	name: string,
	role: RoleContext,
	changes: ServableRole<InstalledSource>,
	reads: RoleReads,
	witness: InstallationWitness,
	workloads: ReadonlyArray<AnyWorkload>
): Result.Result<ReadonlyArray<WorkloadForm>, WorkloadRefused> =>
	Result.gen(function* () {
		const forms: Array<WorkloadForm> = []
		const running = yield* Result.mapError(
			toResult(programsOn(role.schema, workloads)),
			roleRefused(name)
		)
		for (const program of running) {
			forms.push(
				yield* toResult(
					catchRefusal(() => programForm(role, changes, reads, witness, program))
				).pipe(
					Result.flatMap((form) => form),
					Result.mapError(
						(error) => new WorkloadRefused({ role: name, program: program.name, error })
					)
				)
			)
		}
		return forms
	})

/**
 * The contexts the role declares (schema/own.ts OwnedRole.contexts), their fields typed against the base, each
 * with its codec under the installation's codes: a domain or roster a context names is the base's.
 */
const typedContexts = (
	artifacts: SchemaArtifacts
): Engine.Result<ReadonlyArray<TypedContext>, CompileError> => {
	const world = artifacts.world
	const contexts = world.kind === "role" ? Rec.values(world.named.owned.contexts) : []
	const checked = artifacts.checked
	return catchRefusal(() =>
		Arr.map(contexts, (context) =>
			typedContext(
				context,
				(field) => checked.fieldType(field, SourceLoc(`context ${context.name}`, [])),
				artifacts.names.codes
			)
		)
	)
}

/**
 * One role of a login, compiled: its compilation context (db/context.ts RoleContext), the role parsed where its login
 * was read among it; the PostgreSQL role a Db of it enters; the contexts it declares, typed, which a token's claims
 * decode through; and the programs of the login's workloads over it, compiled.
 */
export interface LayerRole extends RoleContext {
	readonly theory: string
	readonly contexts: ReadonlyArray<TypedContext>
	readonly workload: ReadonlyArray<WorkloadForm>
}

/**
 * One role of the login, parsed, and its artifacts read over the login's as its login's change compile read them,
 * `changes` (program/workload/change.ts RoleChanges), and the programs of the login's workloads over it projected,
 * its reads' from their compile for the role, `reads` (program/workload/compile.ts loginReads), its ChangeSets'
 * variants the change compile's, its decoders bound under `bind`: a role or program that does not project is
 * WorkloadRefused. Every program compiled against the role's artifacts, which read, of each relation the program
 * names, exactly what the installation's law model states.
 */
const layerRole = (
	name: string,
	changes: ServableRole<InstalledSource>,
	reads: RoleReads,
	workload: ReadonlyArray<AnyWorkload>,
	bind: BindContext,
	above: LawsAbove,
	clock: ClockSource,
	resolve: IndexResolver,
	borrows: LoginBorrows
): Effect.Effect<LayerRole, WorkloadRefused> =>
	Effect.gen(function* () {
		const refused = roleRefused(name)
		const { input, artifacts, names } = changes
		const theory = theoryRole(artifacts)
		if (theory === undefined) {
			return yield* refused(malformedDescription(loc, "a login's role built by role(...)"))
		}
		const role: RoleContext = {
			schema: input,
			declared: input.desc.base.name,
			role: input.desc,
			artifacts,
			compile: (query, request) =>
				Engine.map(templateFor(query, input, artifacts, request, undefined), (compiled) => ({
					compiled,
					artifacts
				})),
			witness: installationWitness(artifacts, above),
			bind,
			clock,
			resolve,
			borrows: { ...borrows, names }
		}
		const contexts = yield* Effect.mapError(fromEngine(typedContexts(artifacts)), refused)
		const forms = yield* Effect.fromResult(
			compileRoleWorkload(name, role, changes, reads, role.witness, workload)
		)
		return { ...role, theory, contexts, workload: forms }
	})

/** A login's change compile refused, as its compile names a refusal (WorkloadRefused). */
const changeRefused = (refused: ChangeRefused): WorkloadRefused => new WorkloadRefused(refused)

/**
 * `owned`'s roles named under the installation of `artifacts` (physical/ddl/names.ts namedRole), each in the login's
 * order: a role whose PostgreSQL role does not fit is refused as that role's, before any of the login compiles.
 */
export const namedLoginOver = (
	owned: OwnedLogin,
	artifacts: SchemaArtifacts
): Engine.Result<NamedLogin, WorkloadRefused> =>
	Engine.map(
		Engine.each(owned.roles, (role) =>
			Engine.mapError(namedRole(role, artifacts.names.levels), roleRefused(role.name))
		),
		(roles): NamedLogin => ({ owned, roles })
	)

/**
 * What a login's roles' writes are proved and ranked by (served/role.ts RoleBorrows, but the role's names): the login's
 * name, the installation's borrow facts and its lock order.
 */
export type LoginBorrows = Omit<RoleBorrows, "names">

/**
 * Every role of a login, each named under the login's artifacts `artifacts` (namedLoginOver) and then with its change
 * members compiled over them, each flight proved and borrowed over the installation's borrow facts `installation`,
 * their readings of the clock counting from `clock` (program/workload/change.ts loginChanges), by its name in the
 * login: what the login's compile reads of each role, once ranked under its installation's lock order (rankedOver). A
 * member a site of which no borrow proves is refused (BorrowRefused). Each role's view over `artifacts` is read from
 * `views` (program/workload/change.ts RoleViews): a fresh one for a login compiled once, a holder's own for a login it
 * compiles again and again under one snapshot (compile.ts SnapshotCompiler).
 */
export const loginChangesOver = <S extends ParamSource>(
	login: LoginInput,
	named: NamedLogin,
	artifacts: SchemaArtifacts<S>,
	installation: BorrowInstallation,
	clock: ClockSource,
	views: RoleViews<S>
): Effect.Effect<ReadonlyMap<string, RoleChanges<S>>, WorkloadRefused> =>
	Effect.mapError(
		fromEngine(
			Engine.flatMap(
				loginChanges(
					compilingLogin(
						{
							roles: login.roles,
							workload: login.workload,
							named,
							artifacts,
							clock,
							planned: noPlannedFrontends
						},
						views
					),
					installation,
					silentPhases,
					noneKept
				),
				(changes) =>
					Engine.mapError(proved(login.desc.name, changes), (error) => ({
						role: login.desc.name,
						program: undefined,
						error
					}))
			)
		),
		changeRefused
	)

/**
 * `changes`, refused at every member, in role and member order, a site of which no borrow proves, each with every such
 * site of it, as one refusal (BorrowRefused; refusedMembers, whose founders judge its sealed sweeps).
 */
const proved = <S extends ParamSource>(
	login: string,
	changes: ReadonlyMap<string, RoleChanges<S>>
): Engine.Result<ReadonlyMap<string, RoleChanges<S>>, CompileError> => {
	const refused = refusedMembers(
		Arr.flatMap([...changes], ([role, compiled]) =>
			Arr.flatMap([...compiled.members], ([member, variants]) =>
				Arr.map(variantsEntries(variants), (entry) => ({
					at: { login, role, member },
					facts: entry.compiled.locks
				}))
			)
		)
	)
	return Arr.isReadonlyArrayNonEmpty(refused)
		? Engine.err(borrowRefused(refused, "the login's served writes"))
		: Engine.ok(changes)
}

/** `changes`, a login's change compile, every write ranked under `order` (engine certification.ts rankedRoles). */
export const rankedOver = <S extends ParamSource>(
	login: string,
	changes: ReadonlyMap<string, RoleChanges<S>>,
	order: LockOrder
): Effect.Effect<ReadonlyMap<string, RoleChanges<S>>, WorkloadRefused> =>
	Effect.mapError(fromEngine(rankedRoles(changes, order)), (error) =>
		changeRefused({ role: login, program: undefined, error })
	)

/**
 * Every read member of `login`'s workloads compiled on each of its roles `roles` that it runs on, through the role's
 * reader over the login's artifacts `artifacts`, once for every role that reads alike (engine program/workload/reads.ts
 * ReadCompiles), its clocked readings counting from `clock` (engine program/workload/compile.ts loginReads), by the
 * role's name: what each role's served form projects its reads from (plannedLoginRoles), for a login no workload plan
 * compiled, so each read checks its own query (noPlannedFrontends). A read that does not compile is WorkloadRefused at its
 * role and program. Each role's reader is read from `readers` (RoleReaders): a fresh one for a login compiled once, a
 * holder's own for a login it compiles again and again under one snapshot (compile.ts SnapshotCompiler).
 */
export const loginReadsOver = (
	login: LoginInput,
	roles: ReadonlyMap<string, ServableRole<InstalledSource>>,
	artifacts: InstalledArtifacts,
	clock: ClockSource,
	readers: RoleReaders
): Effect.Effect<ReadonlyMap<string, RoleReads>, WorkloadRefused> =>
	Effect.mapError(
		fromEngine(
			loginReads(
				login.workload,
				roles,
				clock,
				artifacts,
				new ReadCompiles(readers),
				login.desc.name,
				noPlannedFrontends
			)
		),
		changeRefused
	)

/**
 * Every role of a login, each read over the login's artifacts `artifacts` with its change members as `changes` compiled
 * them (loginChangesOver), and every program of the login's workloads over it projected from its one compile (layerRole),
 * its reads' `reads`' (loginReadsOver, or generate's workload plan): the one compilation of a login's programs, which
 * `grizzle generate` commits and `grizzle check` compares. Nothing here owns or installs the base again: the login is
 * owned over the base's Owned (ownLoginOver) and every role reads the one installation. A role or program that does not
 * project is WorkloadRefused. Every role reads the one installation's codes, so the roles share one bind context, each
 * roster's names in code order.
 */
export const plannedLoginRoles = (
	login: LoginInput,
	changes: ReadonlyMap<string, ServableRole<InstalledSource>>,
	reads: ReadonlyMap<string, RoleReads>,
	artifacts: InstalledArtifacts,
	above: LawsAbove,
	clock: ClockSource,
	resolve: IndexResolver,
	borrows: LoginBorrows
): Effect.Effect<ReadonlyArray<LayerRole>, WorkloadRefused> => {
	const bind: BindContext = { options: rowOptions, names: codeNames(artifacts.names.codes) }
	return Effect.forEach(login.roles, (parsed) => {
		const name = parsed.desc.name
		const role = changes.get(name)
		const roleReads = reads.get(name)
		if (role === undefined || roleReads === undefined) {
			defect(`the change compile and the reads' of role ${name}, a role of its login`)
		}
		return layerRole(name, role, roleReads, login.workload, bind, above, clock, resolve, borrows)
	})
}

/**
 * Every role of a login compiled over the login's artifacts `artifacts` (plannedLoginRoles), its change members compiled
 * over them (loginChangesOver), proved over what the login's roles may write (installationWrites) and ranked under the
 * order their borrows and the judge's need (installationOrder), and its reads compiled over them (loginReadsOver), every
 * reading of the clock the transaction's, as generate compiles a login that is the installation's one.
 */
export const loginRoles = (
	{ login, owned }: ServedInput,
	artifacts: InstalledArtifacts,
	above: LawsAbove,
	resolve: IndexResolver
): Effect.Effect<ReadonlyArray<LayerRole>, WorkloadRefused> =>
	Effect.gen(function* () {
		const named = yield* fromEngine(namedLoginOver(owned, artifacts))
		const changeLogin = compilingLogin(
			{
				roles: login.roles,
				workload: login.workload,
				named,
				artifacts,
				clock: transactionClock,
				planned: noPlannedFrontends
			},
			new RoleViews(artifacts)
		)
		const atLogin = (error: CompileError) =>
			changeRefused({ role: login.desc.name, program: undefined, error })
		const writes = yield* Effect.mapError(
			fromEngine(installationWrites(artifacts, [changeLogin])),
			atLogin
		)
		const regrouped = yield* Effect.mapError(
			fromEngine(
				regroupedChanges<ChangeEntry<InstalledSource>, RoleChanges<InstalledSource>, ChangeRefused>(
					writes,
					(w) => installedBorrows(artifacts, w),
					(installation, kept) =>
						Engine.map(
							loginChanges(changeLogin, installation, silentPhases, (role, program) =>
								kept(login.desc.name, role, program)
							),
							(changes) => new Map([[login.desc.name, changes] as const])
						)
				)
			),
			changeRefused
		)
		const installation = installedBorrows(artifacts, regrouped.writes)
		const compiled = yield* Effect.mapError(
			fromEngine(
				proved(
					login.desc.name,
					regrouped.changes.get(login.desc.name) ??
						defect("the login's change compile, by its name")
				)
			),
			atLogin
		)
		const order = yield* Effect.mapError(
			fromEngine(
				installationOrder(
					artifacts.laws,
					Arr.flatMap([...compiled], ([role, changes]) =>
						Arr.flatMap([...changes.members], ([member, variants]) =>
							Arr.map(variantsEntries(variants), (entry) => ({
								at: { login: login.desc.name, role, member },
								borrows: entry.compiled.locks.borrows
							}))
						)
					),
					derivedUnitRelations(artifacts.laws)
				)
			),
			atLogin
		)
		const changes = yield* rankedOver(login.desc.name, compiled, order)
		const roles = servableRoles(changes)
		const reads = yield* loginReadsOver(
			login,
			roles,
			artifacts,
			transactionClock,
			new RoleReaders()
		)
		return yield* plannedLoginRoles(
			login,
			roles,
			reads,
			artifacts,
			above,
			transactionClock,
			resolve,
			{
				login: login.desc.name,
				installation,
				order
			}
		)
	})
