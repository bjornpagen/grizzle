import { Array as Arr, Data, Effect, Record as Rec } from "effect"
import { typedContext, type TypedContext } from "#adapter/db/claims.ts"
import type { WorkloadForm } from "#adapter/db/workload.ts"
import { fromEngine } from "#adapter/engine.ts"
import { rowsFormOf } from "#adapter/served/forms.ts"
import {
	type BorrowInstallation,
	borrowRefused,
	refusedMembers,
	type ChangeRefused,
	compilingLogin,
	loginChanges,
	noneKept,
	loginRole,
	noPlannedFrontends,
	programsOn,
	rankedRoles,
	readCalled,
	type RoleChanges,
	RoleViews,
	type ServableRole,
	type ServableVariants,
	variantsEntries,
	type MemberAt,
	type WorkloadPlace,
	workloadPlaceText,
	type WorkloadProgram,
	type LockOrder
} from "#compiler/plan/change.ts"
import {
	baseArtifacts,
	type BaseInput,
	type BuiltSchema,
	catchRefusal,
	type ClockSource,
	type Codebook,
	CompileError,
	defect,
	Engine,
	type RealityArtifacts,
	type InstalledSource,
	type LoginDesc,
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
	type RoleArtifacts,
	type SchemaArtifacts,
	type ServedTypes,
	silentPhases,
	SourceLoc,
	worldStemOf,
	type WorldStem,
	type RoleName,
	type ParsedMcp,
	parseMcpLogin
} from "#compiler/plan/common.ts"
import type { PlanAdvice } from "#compiler/plan/common.ts"
import {
	type CompiledRead,
	type ReadTemplate,
	type RowsMember,
	type IndexResolver,
	loginReads,
	loginWorkloads,
	type ParsedWorkload,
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
 * A login's compile refused at `place` (program/workload/change.ts WorkloadPlace): the login, a role whose own
 * artifacts, contexts or theory refused, or one program of a role; and the compiler's refusal.
 */
class WorkloadRefused extends Data.TaggedError("WorkloadRefused")<{
	readonly place: WorkloadPlace
	readonly error: CompileError
}> {
	override get message(): string {
		return `${workloadPlaceText(this.place)} does not compile: ${this.error.message}`
	}
}

const loc = SourceLoc("login compile", [])

/** A role's refusal of its own, before any program of it compiled. */
const roleRefused =
	(role: string) =>
	(error: CompileError): WorkloadRefused =>
		new WorkloadRefused({ place: { kind: "role", role }, error })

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
	readonly workload: ReadonlyArray<ParsedWorkload>
	/** How the login is served beyond its served file (LoginSurface). */
	readonly surface: LoginSurface
	/**
	 * The parameter types the login's workload plan serves beside the ones its programs state (physical/ddl/domains.ts
	 * ServedTypes), which the draft's plan serves as its programs' (cli/generate.ts plannedLogins): none for a login
	 * value, whose every served type a program of its workloads states. The one test addition left: an oracle case's
	 * query's parameter domains, its pattern domains and the domains outside its base, since the case's query is a
	 * checked DAG, which no workload value holds (test/support/oracle/install/drafted.ts oraclePlanUnder).
	 */
	readonly stated: ServedTypes
}

/**
 * How a login is served beyond its served file: plainly, or through an MCP door (mcp(login, declaration)), whose
 * declaration a configuration lists in place of the login, and whose catalogue generate writes beside its served file
 * (packages/openapi/src/mcp.ts).
 */
export type LoginSurface =
	| { readonly kind: "plain" }
	| { readonly kind: "mcp"; readonly mcp: ParsedMcp }

/** The surface of a login read from its Description, or listed as itself: plain. */
export const plainSurface: LoginSurface = { kind: "plain" }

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

/**
 * The built login a value is: a login(...) value, served plainly, or a door mcp(...) made (program/workload/mcp.ts),
 * its login served through it, whose workloads are the login's and, after them, the door's admission read
 * (ParsedMcp `admission`), so its served file serves the admission as a program of its role; undefined for any other
 * value.
 */
export const builtLogin = (value: unknown): BuiltLogin | undefined => {
	const door = parseMcpLogin(value)
	const entry = ownedEntry(door === undefined ? value : door.login, "login")
	if (entry === undefined) {
		return undefined
	}
	const base = parseBuiltSchema(entry.value.base, loc)
	const listed = Rec.toEntries(entry.value.roles)
	const roles = Arr.map(listed, ([, r]) => parseRole(r.role, loc))
	const workload = loginWorkloads(entry.value)
	return base.ok && Arr.every(roles, (r) => r.ok) && workload !== undefined
		? {
				desc: entry.desc,
				stem: worldStemOf(entry.value),
				base: base.value,
				roles: Arr.map(roles, (r) => r.value),
				stems: Arr.map(listed, ([name, r]) => ({ name, stem: worldStemOf(r.role) })),
				workload: door === undefined ? workload : [...workload, door.mcp.admission],
				surface: door === undefined ? plainSurface : { kind: "mcp", mcp: door.mcp },
				stated: noServedTypes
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
	params: S,
	planAdvice: PlanAdvice
): Engine.Result<RealityArtifacts<S>, CompileError> => baseArtifacts(basis, params, planAdvice)

/**
 * The plan's basis of a login's base (physical/install/plan.ts PlanBasis), its law model compiled under the
 * installation's codes `codes` and the facts `derived` the installation records (physical/install/plan.ts planBasis):
 * the closed relations' constant names, so no closed relation's cells are packed, the foreign key graph's cycles, and
 * its whole set of text domains and library functions, so the base collects none of its own artifacts' objects again;
 * its checked schema read as `reading` says, within the installation where generate holds the installation's reading
 * (engine analysis/schema.ts RealityReading), so each level holds the installation's analysis by reference, or under
 * the reach the installation recorded (recordedReading). What the
 * artifacts of a login's base are read over (artifactsUnder), and generate's, for a level below the configured schema,
 * built once before the workload's plan, which plans the level's logins over it as their served files compile them
 * (cli/generate.ts plannedLogins).
 */
export const basisUnder = (
	base: Owned,
	codes: Codebook,
	derived: CompileFacts,
	reading: RealityReading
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
		reading
	)

/**
 * A login's base read under the reach the installation recorded (engine schema/reach.ts ServedReach `recorded`): the
 * canonical forms the installation stores (`derived`'s `storedForms`), decided when generate compiled every login
 * together, and `imports`, the login's own programs' closed imports, so a compile of the login from the snapshot stores
 * exactly what the installation stores, whatever its own workload reaches.
 */
export const recordedReading = (
	derived: CompileFacts,
	imports: ReadonlySet<QueryDesc>
): RealityReading => ({
	kind: "analyzed",
	reach: {
		kind: "recorded",
		stored: new Map(Arr.map(derived.storedForms, (f) => [f.form, f.reason] as const)),
		imports
	}
})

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
	planAdvice: PlanAdvice
): Engine.Result<RealityArtifacts<InstalledSource>, CompileError> =>
	Engine.flatMap(
		basisUnder(base, codes, derived, reading),
		(basis): Engine.Result<RealityArtifacts<InstalledSource>, CompileError> =>
			artifactsOver(basis, { kind: "recorded", installed: derived.params }, planAdvice)
	)

/** A login owned over its base's Owned, which its roles are held to (login(...) held a built login's). */
export const ownLoginOver = (
	login: LoginInput,
	base: Owned
): Engine.Result<OwnedLogin, CompileError> => ownBuiltLogin(login.desc, base)

/** Every program of a login's workloads, each with the role of the login it runs on (programsOn). */
export const loginPrograms = ({ login, owned }: ServedInput): ReadonlyArray<RoleProgram> => {
	const programs: Array<RoleProgram> = []
	for (const role of login.roles) {
		const ownedRole = loginRole(role, owned)
		for (const program of programsOn(role, login.workload)) {
			programs.push({ role: ownedRole, program: program.desc })
		}
	}
	return programs
}

/**
 * What a login's workloads reach, over every program of them on each role of the login it runs on (loginPrograms):
 * their footprint, the relations they name (schema/reach.ts footprintOf), and their served imports, the closed imports
 * the installation serving them admits as stored canonical relations (schema/reach.ts servedImportsOf).
 */
export const workloadReach = (
	input: ServedInput
): {
	readonly footprint: ReadonlySet<string>
	readonly served: ReadonlySet<QueryDesc>
} => {
	const programs = loginPrograms(input)
	return { footprint: footprintOf(input.owned.base, programs), served: servedImportsOf(programs) }
}

/**
 * The form of a read member that pages none, from its rows as the login's workload plan compiled them for the role
 * (engine program/workload/compile.ts loginReads): a query's or an ordered query's rows read as its own, a key's as its
 * relation's fact.
 */
const rowsMemberForm = (member: RowsMember, rows: ReadTemplate): WorkloadForm => {
	switch (member.kind) {
		case "query":
		case "ordered": {
			const query = member.value
			return {
				name: member.name,
				kind: "read",
				read: { called: readCalled(member.desc), form: rowsFormOf(query, rows, () => query.rows) }
			}
		}
		case "key": {
			const target = member.target
			const fact = target.relation.fact
			return {
				name: member.name,
				kind: "key",
				fields: target.fields,
				read: { called: readCalled(member.desc), form: rowsFormOf(member.query, rows, () => fact) }
			}
		}
	}
}

/** The form of a read member, from its compile for the role (reads.ts CompiledRead). */
const readForm = (read: CompiledRead): WorkloadForm => {
	switch (read.kind) {
		case "rows":
			return rowsMemberForm(read.member, read.rows)
		case "paged": {
			const { member } = read
			const query = member.value
			return {
				name: member.name,
				kind: "paged",
				read: {
					called: readCalled(member.desc),
					form: rowsFormOf(query, read.rows, () => query.rows)
				},
				page: { compiled: read.page.compiled, template: read.page.page }
			}
		}
	}
}

/**
 * The form of one program of a role's workload, from what the login's workload plan compiled of it: a read's from its
 * compile for the role, `reads`' (engine program/workload/compile.ts loginReads), a ChangeSet's its variants as the
 * login's change compile made them, `changes`, the role's members. Nothing compiles or binds here.
 */
const programForm = (
	changes: ServableRole<InstalledSource>,
	reads: RoleReads,
	program: WorkloadProgram
): WorkloadForm => {
	if (program.kind !== "changeSet") {
		const read = reads.get(program.name)
		if (read === undefined) {
			defect(`the compile of read program ${program.name}, which runs on its role`)
		}
		return readForm(read)
	}
	const compiled = changes.members.get(program.name)
	if (compiled === undefined) {
		defect(`the change compile of program ${program.name}, which runs on its role`)
	}
	return { name: program.name, kind: "change", variants: compiled }
}

/**
 * The workload of a role: every program of the login's workloads that runs on the role (programsOn) but a loaded one,
 * its form from its one compile, its reads' `reads`' and its ChangeSets' variants its login's change compile's,
 * `changes`; and each loaded member (workload loaded), its variants the change compile's, which no Db serves and its
 * load file holds (LayerLoad).
 */
const compileRoleWorkload = (
	role: ParsedRole,
	changes: ServableRole<InstalledSource>,
	reads: RoleReads,
	workloads: ReadonlyArray<ParsedWorkload>
): { readonly workload: ReadonlyArray<WorkloadForm>; readonly loads: ReadonlyArray<LayerLoad> } => {
	const programs = programsOn(role, workloads)
	return {
		workload: Arr.map(
			Arr.filter(programs, (program) => program.desc.kind !== "loaded"),
			(program) => programForm(changes, reads, program)
		),
		loads: Arr.flatMap(programs, (program): ReadonlyArray<LayerLoad> => {
			if (program.desc.kind !== "loaded") {
				return []
			}
			const compiled = changes.members.get(program.name)
			if (compiled === undefined) {
				defect(`the change compile of loaded member ${program.name}, which runs on its role`)
			}
			return [{ name: program.name, variants: compiled }]
		})
	}
}

/**
 * A loaded member of a role (workload loaded): its name and its ChangeSet's variants as the login's change compile made
 * them, which its load file projects beside the installation's compile of its load (adapter/served/project.ts loadsOf).
 */
export interface LayerLoad {
	readonly name: string
	readonly variants: ServableVariants<InstalledSource>
}

/**
 * The contexts the role declares (schema/own.ts OwnedRole.contexts), their fields typed against the base, each
 * with its codec under the installation's codes: a domain or roster a context names is the base's.
 */
const typedContexts = (
	artifacts: RoleArtifacts
): Engine.Result<ReadonlyArray<TypedContext>, CompileError> => {
	const contexts = Rec.values(artifacts.world.named.owned.contexts)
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
export interface LayerRole {
	/** The role value, parsed where its login was read among it (served/role.ts RoleContext `schema`). */
	readonly schema: ParsedRole
	/** The role's artifacts, its base's read through its views, as the login's change compile read them. */
	readonly artifacts: RoleArtifacts<InstalledSource>
	/** The index each read of the role's programs reaches through, as the snapshot's installation resolves it. */
	readonly resolve: IndexResolver
	/** The role's installed PostgreSQL role, which a Db of it enters. */
	readonly theory: string
	readonly contexts: ReadonlyArray<TypedContext>
	readonly workload: ReadonlyArray<WorkloadForm>
	/** Its loaded members (LayerLoad), which no Db of it serves. */
	readonly loads: ReadonlyArray<LayerLoad>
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
	workload: ReadonlyArray<ParsedWorkload>,
	resolve: IndexResolver
): Effect.Effect<LayerRole, WorkloadRefused> =>
	Effect.gen(function* () {
		const refused = roleRefused(name)
		const { input, artifacts } = changes
		/**
		 * The PostgreSQL role a Db of the role enters, as its artifacts name it (physical/ddl/names.ts worldNames): every
		 * session of a login's pool logs in as the login's role, and each of a Db's transactions enters its own role's
		 * by its prologue.
		 */
		const theory = artifacts.world.names.role
		const contexts = yield* Effect.mapError(fromEngine(typedContexts(artifacts)), refused)
		const forms = compileRoleWorkload(input, changes, reads, workload)
		return {
			schema: input,
			artifacts,
			resolve,
			theory,
			contexts,
			workload: forms.workload,
			loads: forms.loads
		}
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
			Engine.mapError(namedRole(role, artifacts.names.levelSchemas), roleRefused(role.name))
		),
		(roles): NamedLogin => ({ owned, roles })
	)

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
	artifacts: RealityArtifacts<S>,
	installation: BorrowInstallation,
	clock: ClockSource,
	views: RoleViews<S>
): Effect.Effect<ReadonlyMap<RoleName, RoleChanges<S>>, WorkloadRefused> =>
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
					Engine.mapError(proved(login.desc.name, changes), (error): ChangeRefused => ({
						place: { kind: "login" },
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
	changes: ReadonlyMap<RoleName, RoleChanges<S>>
): Engine.Result<ReadonlyMap<RoleName, RoleChanges<S>>, CompileError> => {
	const refused = refusedMembers(
		Arr.flatMap([...changes], ([role, compiled]) =>
			Arr.flatMap([...compiled.members], ([member, variants]) =>
				Arr.map(variantsEntries(variants), (entry) => ({
					at: { login, role, member: { kind: "workload", name: member } } satisfies MemberAt,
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
	changes: ReadonlyMap<RoleName, RoleChanges<S>>,
	order: LockOrder
): Effect.Effect<ReadonlyMap<RoleName, RoleChanges<S>>, WorkloadRefused> =>
	Effect.mapError(fromEngine(rankedRoles(changes, order)), (error) =>
		changeRefused({ place: { kind: "login" }, error })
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
	roles: ReadonlyMap<RoleName, ServableRole<InstalledSource>>,
	artifacts: RealityArtifacts<InstalledSource>,
	clock: ClockSource,
	readers: RoleReaders
): Effect.Effect<ReadonlyMap<RoleName, RoleReads>, WorkloadRefused> =>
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
	resolve: IndexResolver
): Effect.Effect<ReadonlyArray<LayerRole>, WorkloadRefused> =>
	Effect.forEach(login.roles, (parsed) => {
		const name = parsed.desc.name
		const role = changes.get(name)
		const roleReads = reads.get(name)
		if (role === undefined || roleReads === undefined) {
			defect(`the change compile and the reads' of role ${name}, a role of its login`)
		}
		return layerRole(name, role, roleReads, login.workload, resolve)
	})
