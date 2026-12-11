import { openApiText } from "@bjornpagen/grizzle-openapi/openapi"
import type { TextChunks } from "@bjornpagen/grizzle-text/chunks"
import { Array as Arr, Effect, Option } from "effect"
import { fromEngine } from "#adapter/engine.ts"
import { generationOver, type LoginFlights } from "#adapter/served/flights.ts"
import { servedFileBinds } from "#adapter/served/load.ts"
import {
	artifactsUnder,
	loginChangesOver,
	loginReadsOver,
	namedLoginOver,
	plannedLoginRoles,
	rankedOver,
	recordedReading,
	type ServedInput,
	workloadReach
} from "#adapter/served/login.ts"
import { type CompiledServed, loginFlights, servedFileOf } from "#adapter/served/project.ts"
import {
	type BorrowInstallation,
	type FlightGeneration,
	type ChangeRefused,
	installedBorrows,
	recordedChanges,
	runsOn,
	type RoleChanges,
	RoleViews,
	type ServableRole,
	servableRoles,
	type UnrecordedWrite,
	type WorkloadPlace
} from "#compiler/plan/change.ts"
import {
	type ClockSource,
	type CompileError,
	Engine,
	type RealityArtifacts,
	type InstalledSource,
	type NamedLogin,
	once,
	type QueryDesc,
	rostersOf,
	servedRecordsOf,
	transactionClock,
	type RoleName
} from "#compiler/plan/common.ts"
import {
	loginFootprints,
	type ProgramFootprints,
	servedText,
	type UnservedMember,
	type WorkloadPlanRefused
} from "#compiler/plan/migration.ts"
import { type ParsedWorkload, RoleReaders, type RoleReads } from "#compiler/plan/read.ts"
import {
	type DecodedSnapshot,
	decodedSnapshot,
	installedRoles,
	type ServedSnapshot,
	servedOverBase,
	servedCodebook,
	type ServedFile,
	snapshotResolver,
	type UncoveredRead,
	type UninstalledRole,
	type RefusedProgram,
	refusedProgram,
	type UnsourcedLogin
} from "#compiler/plan/serve.ts"

/**
 * The compile of a login's workload refused, at `place`, for `error`: a CompileError, a workload ChangeSet no served
 * file can hold, with every reason (served/unserved.ts UnservedMember), a watched read whose footprint the snapshot's
 * live source does not decode, with every part of it the source does not (served/forms.ts UncoveredRead), or a role
 * the snapshot's installation does not install (deploy/snapshot/served.ts UninstalledRole), or a ChangeSet compiled from
 * the snapshot alone whose writes the installation records no served ChangeSet making (program/isolation/borrows.ts
 * UnrecordedWrite).
 */
export interface ServedRefusal {
	readonly place: WorkloadPlace
	readonly error:
		| CompileError
		| UnservedMember
		| UncoveredRead
		| UnsourcedLogin
		| UninstalledRole
		| UnrecordedWrite
}

/**
 * A login compiled under a snapshot alone (snapshotCompiled): its served compile, and each of its roles with its
 * ChangeSets as they compiled, whole (program/workload/change.ts RoleChanges), its compiled writes' put choices and
 * schedules among them, which a test reads beside the file its served compile projects, by the role's name in the
 * login.
 */
export interface SnapshotCompiled extends CompiledServed {
	readonly changes: ReadonlyMap<RoleName, RoleChanges<InstalledSource>>
	/** The installation's borrow facts, which a ChangeSet compiled now through a role is proved over (roleContextOf). */
	readonly installation: BorrowInstallation
}

const atLogin = (error: CompileError | UnservedMember | UnsourcedLogin): ServedRefusal => ({
	place: { kind: "login" },
	error
})

/**
 * Where a login's compile places its workload plan's refusal (program/workload/compile.ts WorkloadPlanRefused): one
 * program's at the program, on the first role of the login, in its order, that its workload runs on (programsOn), where
 * that role's own compile of its workload would refuse it; the plan's own, and a program of a workload no role of the
 * login runs, at the login.
 */
export const planRefusal = (login: ServedInput, refused: WorkloadPlanRefused): ServedRefusal => {
	if (refused.kind === "plan") {
		return atLogin(refused.error)
	}
	if (refused.kind === "role") {
		return { place: { kind: "role", role: refused.role }, error: refused.error }
	}
	const { workload } = refused
	return Option.match(
		Arr.findFirst(
			login.login.roles,
			(role) =>
				workload.kind === "parsed" &&
				runsOn(role, workload.workload) &&
				workload.workload.programs.length > 0
		),
		{
			onNone: () => atLogin(refused.error),
			onSome: (runs) => ({
				place: { kind: "program", role: runs.desc.name, program: refused.program },
				error: refused.error
			})
		}
	)
}

/** A refusal of the login's compile, at the place it names (adapter/served/login.ts). */
export const atPlace = (refused: ChangeRefused): ServedRefusal => ({
	place: refused.place,
	error: refused.error
})

/**
 * What `login` serves of `snapshot`, a snapshot.json decoded once (deploy/snapshot/served.ts decodedSnapshot): read at
 * the level `login` is over (servedAt), its codes read as the codebook of the rosters the login's base declares
 * (ir/codes.ts servedCodebook), so a snapshot that is no snapshot of the base, an older release's whose roster has
 * grown since among them, is refused before anything compiles under its codes.
 */
const servedFor = (
	login: ServedInput,
	snapshot: DecodedSnapshot
): Engine.Result<ServedSnapshot, CompileError> =>
	Engine.flatMap(servedOverBase(snapshot, login.login.base.desc.name), (served) =>
		Engine.map(servedCodebook(served.codes, rostersOf(login.owned.base)), () => served)
	)

/**
 * What an application's DbLayer reads of `snapshot`, the snapshot.json beside `login`'s served file (servedFor); one
 * that does not read so is refused at the login.
 */
const servedOf = (
	login: ServedInput,
	snapshot: DecodedSnapshot
): Effect.Effect<ServedSnapshot, ServedRefusal> =>
	Effect.mapError(fromEngine(servedFor(login, snapshot)), atLogin)

/**
 * What a login's served compile reads of the installation beside its snapshot, each made once by its caller: the base's
 * artifacts, and the declared names of the relations the login's programs read and write (login.ts workloadReach).
 */
interface CompiledOver {
	readonly artifacts: RealityArtifacts<InstalledSource>
	readonly footprint: ReadonlySet<string>
}

/**
 * The one compile of a login's workload: what `grizzle generate` writes to `migrations/<schema>/served/<login>.json`,
 * what `grizzle check` compiles again and holds the committed file to, byte for byte, and what an application's
 * DbLayer serves. Nothing a login's runtime loads imports it (fallow's adapter-install zone).
 *
 * `login` compiles under `served`, the snapshot.json it is committed beside read as DbLayer.make reads it (servedOf)
 * over the login's base's level, the last of its own levels: its recorded codes and the laws of the levels above the
 * login's base. Every role of the
 * login compiles over `artifacts`, its base's, compiled under those codes over every relation (program/schema.ts
 * baseArtifacts), every program of the login's workloads that runs on the role once, so no law model is compiled for
 * the login. Its ChangeSets are
 * the login's change compile's, `changes`, compiled once over the same artifacts, each flight borrow-checked at READ
 * COMMITTED and ranked under the installation's lock order (program/workload/change.ts loginChanges,
 * program/isolation/certification.ts), and its reads `reads`, each compiled once for its role over the
 * same artifacts (program/workload/compile.ts loginReads), whose served forms are projected advised by the indexes the
 * snapshot records, none compiled again. A role's refusals are cut to what its programs' writes can raise,
 * and the snapshot's installed tables to the login's footprint (served/project.ts).
 * generate and check both compile from the snapshot.json text the draft lays out, so the drafted snapshot and the
 * committed one are one input, and a login compiles to one served file.
 */
const compileServed = Effect.fn("compileServed")(function* (
	login: ServedInput,
	served: ServedSnapshot,
	over: CompiledOver,
	changes: ReadonlyMap<string, ServableRole<InstalledSource>>,
	reads: ReadonlyMap<string, RoleReads>,
	footprints: ProgramFootprints
) {
	const { artifacts, footprint } = over
	/** The installation's indexes its snapshot records, the one resolver of every read the login's programs make. */
	const resolve = snapshotResolver(served, (relation) => artifacts.checked.installedAs(relation))
	const roles = yield* plannedLoginRoles(login.login, changes, reads, resolve)
	return {
		login: login.login.desc,
		snapshot: served,
		roles,
		footprint,
		footprints,
		records: servedRecordsOf(login.login.base.content, footprint)
	}
}, Effect.mapError(atPlace))

/**
 * A login's served file, as generate writes it to `served/<login>.json`: its login's declared name and the canonical
 * text (served/json.ts servedText) of the served file its compile is (compileServed, then adapter/served/project.ts
 * servedFileOf); and the login's OpenAPI document, read off that file alone (packages/openapi/src/openapi.ts
 * openApiText), which generate writes to `openapi/<login>.json`. check compares both byte for byte. The served file's
 * value is no part of it: what reads a login's file reads its text, and the value dies once its texts are made, where an
 * entry held it beside them until every login's was written (metis's suite installation: the served round grew by about
 * 730 MiB over its 28 logins, its largest file's text 83 MB).
 */
export interface ServedEntry {
	readonly login: string
	/** The served file's text and the OpenAPI document's, each as its chunks (grizzle-text TextChunks), never joined. */
	readonly text: TextChunks
	readonly openapi: TextChunks
}

/** A refusal of the projection: a refused program's at its program (RefusedProgram), any other at the login. */
const projectionRefusal = (
	refused: CompileError | RefusedProgram | UnsourcedLogin
): ServedRefusal =>
	refused._tag === "RefusedProgram"
		? {
				place: { kind: "program", role: refused.role, program: refused.program },
				error: refused.error
			}
		: atLogin(refused)

/**
 * The served file a login's compile projects (adapter/served/project.ts servedFileOf), checked to bind as a layer
 * loads it (load.ts servedFileBinds, a member whose forms do not bind refused at its program): what generate writes and
 * an application's DbLayer serves, so a live read whose footprint its snapshot's live source does not decode is refused,
 * and an answered one, which no change wakes, needs none of it.
 */
export const projectedFile = (
	compiled: CompiledServed,
	generation: FlightGeneration
): Effect.Effect<ServedFile, ServedRefusal> =>
	Effect.gen(function* () {
		const file = yield* servedFileOf(compiled, generation).pipe(
			Effect.fromResult,
			Effect.mapError(projectionRefusal)
		)
		yield* servedFileBinds(file).pipe(
			Effect.fromResult,
			Effect.mapError((unbound) =>
				projectionRefusal(refusedProgram(unbound.role, unbound.program)(unbound.error))
			)
		)
		return file
	})

/**
 * The served file a login's compile projects (`projectedFile`), its writes called as `generation` names their flights,
 * with its canonical text and its OpenAPI document's.
 */
const servedEntryOf = Effect.fn("servedEntryOf")(function* (
	compiled: CompiledServed,
	generation: FlightGeneration
) {
	const file = yield* projectedFile(compiled, generation)
	const text = yield* Effect.mapError(fromEngine(servedText(file)), atLogin)
	const openapi = yield* Effect.mapError(fromEngine(openApiText(file)), atLogin)
	return { login: compiled.login.name, text, openapi }
})

/**
 * The served file of `login` under `snapshot`, the snapshot.json beside it decoded once (servedOf), compiled over its base's
 * artifacts `artifacts`, its ChangeSets as `changes` compiled and ranked them over those artifacts, its reads as `reads`
 * compiled them for each role, and its read programs' footprints as
 * `footprints` read them (compileServed, then `servedEntryOf`).
 */
export const servedEntry = (
	login: ServedInput,
	snapshot: DecodedSnapshot,
	planned: PlannedServed,
	generation: FlightGeneration
): Effect.Effect<ServedEntry, ServedRefusal> =>
	Effect.flatMap(compiledLogin(login, snapshot, planned), (compiled) =>
		servedEntryOf(compiled, generation)
	)

/**
 * What a login's served file compiles over (`compiledLogin`): its base's artifacts, its ChangeSets as the workload plan
 * compiled and ranked them, its reads as it compiled them for each role, and its read programs' footprints.
 */
export interface PlannedServed {
	readonly artifacts: RealityArtifacts<InstalledSource>
	readonly changes: ReadonlyMap<string, ServableRole<InstalledSource>>
	readonly reads: ReadonlyMap<string, RoleReads>
	readonly footprints: ProgramFootprints
}

/** The compile of `login` under `snapshot`, decoded once (servedOf), over what `planned` holds (compileServed). */
const compiledLogin = (
	login: ServedInput,
	snapshot: DecodedSnapshot,
	planned: PlannedServed
): Effect.Effect<CompiledServed, ServedRefusal> =>
	Effect.gen(function* () {
		const served = yield* servedOf(login, snapshot)
		const { footprint } = workloadReach(login)
		return yield* compileServed(
			login,
			served,
			{ artifacts: planned.artifacts, footprint },
			planned.changes,
			planned.reads,
			planned.footprints
		)
	})

/**
 * The flights of `login`'s served file under `snapshot` (adapter/served/project.ts loginFlights), compiled as its served
 * file compiles (`compiledLogin`), and what each one's write reaches: what the schema's generation of flights is made of
 * before any login's served file names it.
 */
export const servedFlights = (
	login: ServedInput,
	snapshot: DecodedSnapshot,
	planned: PlannedServed
): Effect.Effect<LoginFlights, ServedRefusal> =>
	Effect.flatMap(compiledLogin(login, snapshot, planned), ownFlights)

/** The flights of a login's compile (loginFlights), each with what its write reaches. */
const ownFlights = (compiled: CompiledServed): Effect.Effect<LoginFlights, ServedRefusal> =>
	loginFlights(compiled).pipe(Effect.fromResult, Effect.mapError(projectionRefusal))

/**
 * A generation of one login's flights alone (served/flights.ts generationOver), under the snapshot it compiled against,
 * its base's root schema its installation's: the generation a served file compiled in process names, which no migrate
 * installs unless the schema's flights are the login's alone.
 */
export const ownGeneration = (
	compiled: CompiledServed
): Effect.Effect<FlightGeneration, ServedRefusal> =>
	Effect.flatMap(ownFlights(compiled), (flights) =>
		Effect.mapError(
			fromEngine(
				generationOver(
					{
						root: compiled.snapshot.base[0],
						levels: [
							...compiled.snapshot.base,
							...Arr.map(compiled.snapshot.above, (l) => l.schema)
						],
						fingerprint: compiled.snapshot.fingerprint,
						grants: { kind: "inProcess" }
					},
					[flights]
				)
			),
			atLogin
		)
	)

/** The served file of a login's compile in process (`servedEntryOf`), under its own generation (`ownGeneration`). */
export const ownServedEntry = (
	compiled: CompiledServed
): Effect.Effect<ServedEntry, ServedRefusal> =>
	Effect.flatMap(ownGeneration(compiled), (generation) => servedEntryOf(compiled, generation))

/**
 * What every compile of a login under one snapshot (SnapshotCompiler) whose workloads reach one set of served imports
 * reads alike: the installation's artifacts compiled from what the snapshot records over every relation and those
 * imports (artifactsUnder), the login's roles named under them (namedLoginOver), the installation's borrow facts over
 * them, and each role's view and reader over them (program/workload/change.ts RoleViews, program/workload/reads.ts
 * RoleReaders), each made where a compile first reads it.
 */
interface ImportsOver {
	readonly served: ReadonlySet<QueryDesc>
	readonly over: Engine.Result<
		{
			readonly artifacts: RealityArtifacts<InstalledSource>
			readonly named: Engine.Result<NamedLogin, ChangeRefused>
			readonly installation: BorrowInstallation
			readonly views: RoleViews<InstalledSource>
			readonly readers: RoleReaders
		},
		CompileError
	>
}

/** Whether two sets of served imports hold the same imports. */
const sameImports = (a: ReadonlySet<QueryDesc>, b: ReadonlySet<QueryDesc>): boolean =>
	a.size === b.size && a.isSubsetOf(b)

/**
 * The compiles of one login under one snapshot alone, each of the login with workloads of its own in place of its own
 * (`compiled`, snapshotCompiled's), and each counting its readings of the clock from a clock of its own: what reads
 * the snapshot and builds the login's roles over it once for all of them, the snapshot decoded and read at the login's
 * level once (servedOf), and, for each set of served imports its compiles' workloads reach, the artifacts over them,
 * the login's roles named under them, the installation's borrow facts and each role's view and reader over them once
 * (ImportsOver), so a test that compiles a login's programs one at a time under its snapshot compiles each role's views
 * once, where each compile compiled every role's again. Every compile refuses where snapshotCompiled refuses, in its
 * order, and compiles to the file a compile of its own compiles to.
 */
export interface SnapshotCompiler {
	readonly compiled: (
		workload: ReadonlyArray<ParsedWorkload>,
		clock: ClockSource
	) => Effect.Effect<SnapshotCompiled, ServedRefusal>
}

/** The compiles of `input` under `snapshot` (SnapshotCompiler). */
export const snapshotCompiler = (input: ServedInput, snapshot: unknown): SnapshotCompiler => {
	const servedSnapshot = once(() =>
		Engine.flatMap(decodedSnapshot(snapshot), (decoded) => servedFor(input, decoded))
	)
	const overs: Array<ImportsOver> = []
	const overOf = (served: ServedSnapshot, imports: ReadonlySet<QueryDesc>): ImportsOver["over"] => {
		const known = Arr.findFirst(overs, (o) => sameImports(o.served, imports))
		if (Option.isSome(known)) {
			return known.value.over
		}
		const over = Engine.map(
			artifactsUnder(
				input.owned.base,
				served.codes,
				served.derived,
				recordedReading(served.derived, imports)
			),
			(artifacts) => ({
				artifacts,
				named: namedLoginOver(input.owned, artifacts),
				installation: installedBorrows(served.derived.borrows.facts, served.derived.borrows.writes),
				views: new RoleViews(artifacts),
				readers: new RoleReaders()
			})
		)
		overs.push({ served: imports, over })
		return over
	}
	return {
		compiled: Effect.fn("snapshotCompiled")(function* (
			workload: ReadonlyArray<ParsedWorkload>,
			clock: ClockSource
		): Effect.fn.Return<SnapshotCompiled, ServedRefusal> {
			const login: ServedInput =
				workload === input.login.workload
					? input
					: { ...input, login: { ...input.login, workload } }
			const served = yield* Effect.mapError(fromEngine(servedSnapshot()), atLogin)
			const reach = workloadReach(login)
			const over = yield* Effect.mapError(fromEngine(overOf(served, reach.served)), atLogin)
			yield* Effect.mapError(
				fromEngine(
					installedRoles(
						served,
						login.login.desc.name,
						Arr.map(login.login.roles, (r) => r.desc.name)
					)
				),
				(uninstalled): ServedRefusal => ({
					place: { kind: "role", role: uninstalled.role },
					error: uninstalled
				})
			)

			const named = yield* Effect.mapError(fromEngine(over.named), atPlace)
			yield* Effect.mapError(
				fromEngine(
					recordedChanges(
						over.artifacts.laws,
						over.installation,
						{
							name: login.login.desc.name,
							roles: login.login.roles,
							workload: login.login.workload
						},
						named
					)
				),
				(unrecorded): ServedRefusal => ({
					place: { kind: "program", role: unrecorded.role, program: unrecorded.program },
					error: unrecorded.error
				})
			)
			const unranked = yield* Effect.mapError(
				loginChangesOver(login.login, named, over.artifacts, over.installation, clock, over.views),
				atPlace
			)
			const changes = yield* Effect.mapError(
				rankedOver(unranked, served.derived.borrows.order),
				atPlace
			)
			const footprints = yield* Effect.mapError(
				fromEngine(loginFootprints(login.login.workload, login.login.base, over.artifacts)),
				(refused) => planRefusal(login, refused)
			)
			const roles = servableRoles(changes)
			const reads = yield* Effect.mapError(
				loginReadsOver(login.login, roles, over.artifacts, clock, over.readers),
				atPlace
			)
			const compiled = yield* compileServed(
				login,
				served,
				{ artifacts: over.artifacts, footprint: reach.footprint },
				roles,
				reads,
				footprints
			)
			return { ...compiled, changes, installation: over.installation }
		})
	}
}

/**
 * The compile of `login` under `snapshot` alone, no installation compiled beside it: the installation's artifacts
 * compiled from what the snapshot records (its codes, its closed relations' constant names, its text domains, its
 * foreign key graph's cycles and the types it casts its served parameters to) over every relation, the law model
 * generate compiles from the schema, then the login over them (compileServed), each role's ChangeSets proved over what
 * every role of the installation may write and ranked under its lock order, both of which the snapshot records
 * (SnapshotDerived `borrows`), as generate's served file serves them, and each role's reads compiled once over them (login.ts loginReadsOver), its query
 * programs' footprints as its workload's plan reads them (loginFootprints, which plans no ChangeSet: the login's compile
 * compiled them), every reading of the clock its clocked reads and ChangeSets
 * make counting from `clock`: its roles, each with its workload's programs compiled, which a test reads beside the file
 * they project (a change form's compiled entry, its put choices among it). A role the snapshot records no install of
 * (SnapshotDerived `roles`) is refused at the role as UninstalledRole; a ChangeSet that writes beyond the writes the
 * installation records its served ChangeSets making (SnapshotDerived `borrows`), every member generate proved having
 * been proved over them, at its role and program as UnrecordedWrite (program/isolation/borrows.ts recordedChanges); a
 * program that casts a parameter to
 * a type the snapshot's installation does not install is refused at its role and program as UninstalledDomain. The one
 * compile of a SnapshotCompiler of its own.
 */
export const snapshotCompiled = (
	login: ServedInput,
	snapshot: unknown,
	clock: ClockSource
): Effect.Effect<SnapshotCompiled, ServedRefusal> =>
	snapshotCompiler(login, snapshot).compiled(login.login.workload, clock)

/**
 * The served file of `login` under `snapshot` alone (`snapshotCompiled`, then `servedEntryOf`), every reading of the
 * clock the transaction's: an application's test's compile (adapter/public/compile.ts compileServed).
 */
export const snapshotServedEntry = (
	login: ServedInput,
	snapshot: unknown
): Effect.Effect<ServedEntry, ServedRefusal> =>
	Effect.flatMap(snapshotCompiled(login, snapshot, transactionClock), ownServedEntry)
