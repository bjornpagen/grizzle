import { appendAll } from "@bjornpagen/grizzle-text/base/array"
import { type DefectLog, defect, defectsKept, defined } from "@bjornpagen/grizzle-text/base/invariant"
import { isNonEmpty } from "@bjornpagen/grizzle-text/base/nonempty"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import type { CheckedSchema, RealityWorld, RoleWorld } from "#compiler/analysis/schema.ts"
import { type AdmittedQuery, checkQuery } from "#compiler/check/index.ts"
import { CheckSession } from "#compiler/check/session.ts"
import { catchCompileError } from "#compiler/core/canonical.ts"
import { type CompileError, malformedDescription, ruleRefused, within } from "#compiler/core/errors.ts"
import { type LoginName, ProgramName, type RoleName } from "#compiler/core/ids.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import { compareStrings } from "#compiler/core/order.ts"
import { type Phases, phased, silentPhases } from "#compiler/core/phase.ts"
import { type ClockBinding, noClock, transactionClock } from "#compiler/ir/clock.ts"
import { noneWritten, servedQuery } from "#compiler/ir/derived.ts"
import {
	type ChangeSetDesc,
	type WorkloadDesc,
	callsThrough,
	decodeDesc,
	type ProgramDesc,
	type QueryDesc
} from "#compiler/ir/desc.ts"
import type {
	AccessKey,
	AccessPath,
	ParamDecl,
	ProgramAccess,
	WorkloadAccess
} from "#compiler/ir/products.ts"
import type { RelNode, RootedDag } from "#compiler/ir/rel.ts"
import type { LivePlan } from "#compiler/live/notify.ts"
import {
	analyzeLogical,
	checkerEvidence,
	type LogicalAnalysis,
	withLogicalMeta
} from "#compiler/logical/annotate.ts"
import {
	type Footprint,
	footprintOf,
	type RouteFacts,
	type Routes,
	routeFacts
} from "#compiler/logical/routes.ts"
import { keyJoinNormalDag } from "#compiler/lower/optimize/eliminate/index.ts"
import { allenNormalDag } from "#compiler/lower/optimize/simplify/allen.ts"
import type { WorkloadPhysical } from "#compiler/physical/access/extension.ts"
import { type RoleWorldViews, worldViewTypes } from "#compiler/physical/access/world-views.ts"
import { type ServedTypes, servedTogether, servedTypesOf } from "#compiler/physical/ddl/domains.ts"
import { namedLogin, namedRole } from "#compiler/physical/ddl/names.ts"
import type { RoleCall, RoleReach, ServedProgram } from "#compiler/physical/install/extension.ts"
import type { ParamSource } from "#compiler/physical/install/plan.ts"

import type { InstalledWrite, BorrowsAt } from "#compiler/core/certificate.ts"
import { ownCheck, type PriorCheck } from "#compiler/program/compile.ts"
import type { ParsedRole, SchemaInput, WorkloadSchema } from "#compiler/program/input.ts"
import {
	installationWrites,
	borrowFacts,
	installedBorrows,
	regroupedChanges
} from "#compiler/program/isolation/borrows.ts"
import {
	borrowRefused,
	certification,
	servedWrites
} from "#compiler/program/isolation/certification.ts"
import type { SchemaArtifacts } from "#compiler/program/schema.ts"
import {
	type ChangeLoginInput,
	type ChangeRefused,
	changeRefusedText,
	compilingLogin,
	type RoleViews,
	servableChanges,
	type ServableEntry,
	type ServableRole,
	type ServableVariants,
	variantsEntries
} from "#compiler/program/workload/change.ts"
import {
	type PlannedCheck,
	type PlannedFrontend,
	PlannedFrontends
} from "#compiler/program/workload/planned.ts"
import {
	loginReads,
	ReadCompiles,
	readPlansOf,
	readReachOf,
	RoleReaders,
	type RoleReads
} from "#compiler/program/workload/reads.ts"
import { loginRole, programsOn, runsOn } from "#compiler/program/workload/roles.ts"
import { type ParsedWorkload, parseWorkload } from "#compiler/program/workload/value.ts"
import { type InlinedQuery, inlineWorlds } from "#compiler/program/workload/world.ts"
import { hostArguments } from "#compiler/query/build/host.ts"
import { isLevelOf } from "#compiler/schema/levels.ts"
import { ownBuiltRole, type OwnedLogin, type OwnedRole } from "#compiler/schema/own.ts"
import { nameKey, type ObjectName } from "#compiler/sql/ast.ts"
import type { ReadPlan } from "#compiler/sql/plan.ts"
import { joinedReach } from "#compiler/sql/reach.ts"
import { type AccessIndexRequest, rowsText } from "#compiler/sql/requests.ts"
import { compileChangeSet, type WriteFrontend } from "#compiler/write/frontend/compile.ts"
import type { ServableWrite } from "#compiler/write/program/served.ts"
import type { LoadedWrite, LoadProgram } from "#compiler/load/compile.ts"
import { variantsMap } from "#compiler/served/variants.ts"

interface WorkloadOptions {
	/** The workload schema's artifacts, as the installation the plan extends names them. */
	readonly artifacts: SchemaArtifacts
}

/**
 * A workload as its plan reads it: one workload(...) built, parsed where its login admitted it (value.ts
 * ParsedWorkload), or a WorkloadDesc over the schema the plan names, which carries no program value, so it runs on no
 * role's reader (workloadReader). A value enters by plannedWorkload, once.
 */
export type PlannedWorkload =
	| { readonly kind: "parsed"; readonly workload: ParsedWorkload }
	| { readonly kind: "described"; readonly desc: WorkloadDesc }

/** A login's admitted workloads as its plan reads them (PlannedWorkload `parsed`). */
export const parsedWorkloads = (
	workloads: ReadonlyArray<ParsedWorkload>
): ReadonlyArray<PlannedWorkload> => workloads.map((workload) => ({ kind: "parsed", workload }))

/**
 * One login's workloads, as the migration generator and the layer plan them: the login's name and its workloads,
 * each parsed (PlannedWorkload).
 */
export interface LoginWorkloads {
	readonly login: LoginName
	readonly workloads: ReadonlyArray<PlannedWorkload>
}

/**
 * One login's workloads as generate plans them before its roles' change compile (planWorkload): the login owned over
 * its base, whose roles' world views its plan serves beside its programs (loginViewTypes), its roles as parsed, in the
 * login's order, on whose readers its served compile compiles its reads (reads.ts loginReads), its workloads, as
 * LoginWorkloads holds them, and the artifacts its programs are planned over, over the law model its served file
 * compiles over: the configured schema's for a login over its level, its level's for a login over a level below
 * (cli/generate.ts plannedLogins), so the plan reads each program as its served compile reads it and the front end it
 * keeps of a ChangeSet, and the check of a read, is the one that compile takes (planned.ts PlannedFrontends).
 */
export interface ServedLoginWorkloads {
	readonly login: OwnedLogin
	readonly roles: ReadonlyArray<ParsedRole>
	readonly workloads: ReadonlyArray<ParsedWorkload>
	readonly artifacts: SchemaArtifacts
}

/**
 * One login's workloads as the plan reads them (workloadPlanned): by the login's name, each over its artifacts, with
 * the roles its reads are checked on for their served compile (LoginReader), none for a plan no served compile follows.
 */
interface PlannedLoginWorkloads extends LoginWorkloads {
	readonly artifacts: SchemaArtifacts
	readonly readers: ReadonlyArray<LoginReader>
}

/**
 * A role of a login as a workload's plan reads its reads on it (workloadReader): as parsed, the role a workload runs on
 * (roles.ts programsOn); as the login owns it (roles.ts loginRole); and as its reads read it, its content's reader role
 * (reads.ts RoleReaders readerRole), the one its served compile reads through.
 */
interface LoginReader {
	readonly input: ParsedRole
	readonly owned: OwnedRole
	readonly reader: OwnedRole
}

/**
 * Where a workload's plan hands its served compile what that compile would make again (planned.ts PlannedFrontends):
 * each ChangeSet's front end over the role its workload runs on, and each read's check on the role whose reader its
 * served compile compiles it on (plannedRead).
 */
interface PlanKeep {
	readonly frontend: (planned: PlannedFrontend) => void
	readonly check: (planned: PlannedCheck) => void
}

export interface WorkloadPlan extends WorkloadPhysical {
	readonly schemaName: string
	/** Each login's query programs' footprints, by login, then program (WorkloadFootprints). */
	readonly footprints: WorkloadFootprints
	/** The live plan of every footprint (livePlanOf), which snapshot.json records as `live`. */
	readonly live: LivePlan
}

/**
 * The footprint of every query program of each login's workloads (ProgramFootprints), by the login's name: what each
 * read member of the login's served file routes a change by, on every role it runs on (loginPlans).
 */
export type WorkloadFootprints = ReadonlyMap<string, ProgramFootprints>

/** The footprint of each query program of a login's workloads (logical/routes.ts Footprint), by the program's name. */
export type ProgramFootprints = ReadonlyMap<string, Footprint>

/**
 * Whether a login serves a live read, by its programs' footprints `footprints`: its workload plans a live query
 * program, as every live read member does, a query, an ordered query, a paged read and a key's lookup alike, while a
 * ChangeSet and an answered read (a clocked one among them), answered at its call's instant and never
 * watched, plan none. A login that serves one watches, so its installation holds a live source (livePlanOf) and its
 * served file names it (adapter served/project.ts).
 */
export const servesRead = (footprints: ProgramFootprints): boolean => footprints.size > 0

interface ProgramIr {
	/** The program's roots: a query's root, or a ChangeSet's read-backs and laws. */
	readonly roots: ReadonlyArray<RelNode>
	/** The parameters it declares, whose patterns the installation gives a pattern domain each. */
	readonly params: ReadonlyArray<ParamDecl>
}

/**
 * One program's plan, as the database would compile it on the workload schema: the types it is served with, and a
 * query's footprint, read from its one checked IR (queryRead); a ChangeSet's and an answered query's types alone (one
 * read at its call's instant alone, `answered`, a clocked read's among them), since no read subscribes to a write and
 * no change wakes an answered read. What each program reads by index is its served compile's plans' to state
 * (servedWorkload), never its IR's. A ChangeSet over a role is the role's, whose statements write the base's tables.
 */
type ProgramPlan = {
	/**
	 * The types it is served with, read off its declared parameters and the nodes of its checked IR when it is planned
	 * (servedTypesOf): the plan holds them, never the IR, which a workload's plans held every one of until its last
	 * program was planned, each query's whole DAG beside the ChangeSet compiles that came after it (edullm's qti, 1 GB
	 * of the 4 GiB heap at its largest write's compile).
	 */
	readonly served: ServedTypes
} & (
	| { readonly kind: "query"; readonly footprint: Footprint }
	| { readonly kind: "answered" }
	| { readonly kind: "changeSet" }
)

/**
 * A program's plan, and a ChangeSet's front end with the clock binding it was compiled under, or a read's check on its
 * workload's reader (plannedRead): the front end or check its served compile reads again where it is the one that
 * compile makes (planned.ts PlannedFrontends), never the plan's, which holds no IR (ProgramPlan).
 */
type Planned =
	| {
			readonly kind: "read"
			readonly plan: ProgramPlan
			readonly checked: PriorCheck
	  }
	| {
			readonly kind: "write"
			readonly plan: ProgramPlan
			readonly frontend: WriteFrontend
			readonly clock: ClockBinding
	  }

/** The plan of the program `name`, `program`, of a workload read over `reads`, its reads checked on `reader`. */
const programPlan = (
	name: string,
	program: ProgramDesc,
	reads: WorkloadReads,
	clock: ClockBinding,
	reader: WorkloadReader
): Result.Result<Planned, CompileError> => {
	switch (program.kind) {
		case "query":
		case "answered": {
			const { kind, query } = program
			return Result.map(plannedRead(query, reads, clock, reader), ({ read, checked }): Planned => {
				const served = servedTypesOf(name, read.params, rowsIr(read).roots)
				switch (kind) {
					case "query":
						return {
							kind: "read",
							plan: {
								kind,
								served,
								footprint: installedFootprint(
									reads.artifacts.laws.checked,
									footprintOf(read.dag, read.facts, read.params)
								)
							},
							checked
						}
					case "answered":
						return { kind: "read", plan: { kind, served }, checked }
				}
			})
		}
		case "changeSet":
		case "loaded": {
			const world = reads.world
			return Result.map(
				changeSetIr(
					program.changeSet,
					world.kind === "role" ? world.checked : reads.artifacts.checked,
					reads,
					clock
				),
				({ ir, frontend }): Planned => ({
					kind: "write",
					plan: { kind: "changeSet", served: servedTypesOf(name, ir.params, ir.roots) },
					frontend,
					clock
				})
			)
		}
		case "clocked":
			return programPlan(name, program.program, reads, program.clock, reader)
	}
}

/**
 * A query of a workload over `schema`, read as its plan reads it (queryRead), under the base's artifacts `artifacts`:
 * what a test reads a program's footprint beside.
 */
export const workloadQueryRead = (
	query: QueryDesc,
	schema: SchemaInput,
	artifacts: SchemaArtifacts
): Result.Result<AnalyzedQuery, CompileError> =>
	Result.flatMap(workloadReads(schema, artifacts), (reads) => queryRead(query, reads, noClock))

/**
 * A query program's checked IR, as its access and its footprint are read: over the base, a query over a role reading
 * each world relation's definition (world.ts inlineWorlds), as rows (analyzedQuery).
 */
const queryRead = (
	query: QueryDesc,
	reads: WorkloadReads,
	clock: ClockBinding
): Result.Result<AnalyzedQuery, CompileError> =>
	analyzedQuery(overBase(query, inlinedOf(query, reads.world)), reads.artifacts.checked, clock)

/** A query of a workload over `world` as its base reads it: over a role, each world relation's definition inlined. */
const inlinedOf = (query: QueryDesc, world: WorkloadWorld): InlinedQuery =>
	world.kind === "role" ? inlineWorlds(query, world.checked) : { kind: "unchanged" }

/** The query the base reads of `query`, `inlined` its inlining: the inlined query, or the query itself. */
const overBase = (query: QueryDesc, inlined: InlinedQuery): QueryDesc =>
	inlined.kind === "inlined" ? inlined.query : query

/**
 * A query program's checked IR as its plan reads it (queryRead), with the check it hands the query's served compile on
 * its workload's reader `reader` (workloadReader). A query that reads no world relation of its role is checked once,
 * on the reader, the check its served compile makes (program/compile.ts compileQuery), and its IR read from that check
 * over the base's rows (analyzedOf), as the base's check of it reads: each relation it reads is one its role holds
 * whole, the base's own, so the two checks admit one DAG, and the base's is dropped. A query that reads a world
 * relation keeps the base's check of it with each world relation's definition inlined (world.ts inlineWorlds): its
 * footprint and access read the base relations that definition reads, a DAG the reader's check, which reads the
 * relation's view, is not; and the plan hands its served compile no check of it, since one made here would move that
 * compile's check into the plan, held across the gap between them, and save none. A reader that refuses the query
 * hands none either, and the query is checked over the base: its served compile meets the refusal itself.
 */
const plannedRead = (
	query: QueryDesc,
	reads: WorkloadReads,
	clock: ClockBinding,
	reader: WorkloadReader
): Result.Result<{ readonly read: AnalyzedQuery; readonly checked: PriorCheck }, CompileError> => {
	const base = reads.artifacts.checked
	const inlined = inlinedOf(query, reads.world)
	if (reader.kind === "reader" && inlined.kind === "unchanged") {
		const session = CheckSession.own()
		const admitted = checkQuery(reader.world, query, {
			read: "rows",
			label: "query",
			clock,
			session
		})
		if (admitted.ok) {
			return Result.map(analyzedOf(admitted.value, base), (read) => ({
				read,
				checked: {
					kind: "planned",
					checked: {
						over: reader.world,
						desc: query,
						read: "rows",
						clock,
						admitted: admitted.value,
						session
					}
				}
			}))
		}
	}
	return Result.map(analyzedQuery(overBase(query, inlined), base, clock), (read) => ({
		read,
		checked: ownCheck
	}))
}

/**
 * What a workload's plan checks its reads on (plannedRead): the reader of a role of its login (`reader`), by the role's
 * owned name, which keys the check it hands the served compile (planned.ts CheckKey `role`), and its reader's checked
 * schema over the base; or the base (`base`), where no role's reader checks them, and the plan hands its served compile
 * no check.
 */
type WorkloadReader =
	| {
			readonly kind: "reader"
			readonly role: RoleName
			readonly world: CheckedSchema<RoleWorld>
	  }
	| { readonly kind: "base" }

/** No role's reader: the plan checks a workload's reads over the base (WorkloadReader `base`). */
const baseReader: WorkloadReader = Object.freeze({ kind: "base" })

/**
 * The reader a workload's plan checks its reads on (WorkloadReader): the first of its login's roles `readers`, in the
 * login's order, the order its served compile compiles the reads on them in (reads.ts loginReads), that the workload
 * `input` runs on (roles.ts programsOn), a full role for a workload over a level, whose world holds every relation of
 * the base whole, so a check on its reader admits the query the base's check admits; with its writes erased
 * (reads.ts readerRole), checked over `schema`, the checked schema its served compile builds that reader's artifacts
 * over (reads.ts ReadCompiles readerOf), and so the one checked schema of that role (analysis/schema.ts
 * CheckedSchema roleOver). The base where no such role runs it, or its reader is refused: the plan checks its reads over it.
 */
const workloadReader = (
	input: PlannedWorkload,
	readers: ReadonlyArray<LoginReader>,
	schema: CheckedSchema<RealityWorld>
): WorkloadReader => {
	if (input.kind === "described") {
		return baseReader
	}
	const { workload } = input
	for (const reader of readers) {
		if (workload.schema.kind !== "role" && !reader.owned.full) {
			continue
		}
		if (!runsOn(reader.input, workload) || workload.programs.length === 0) {
			continue
		}
		const world = schema.roleOver(reader.reader)
		return world.ok ? { kind: "reader", role: reader.owned.name, world: world.value } : baseReader
	}
	return baseReader
}

/**
 * What a workload's programs are checked as: reality, or a role with its checked schema. Its programs' plans read the
 * role's world views from their change compiles' artifacts (ArtifactsWorld `role`), so these lower none.
 */
type WorkloadWorld =
	| { readonly kind: "reality" }
	| {
			readonly kind: "role"
			readonly role: OwnedRole
			readonly checked: CheckedSchema<RoleWorld>
	  }

/**
 * What every program of a workload is checked and planned over, read once for the workload: its world, and the base's
 * artifacts (its checked schema, derived analysis and law model).
 */
interface WorkloadReads {
	readonly world: WorkloadWorld
	readonly artifacts: SchemaArtifacts
}

const workloadReads = (
	schema: SchemaInput,
	artifacts: SchemaArtifacts
): Result.Result<WorkloadReads, CompileError> =>
	schema.kind === "role"
		? Result.flatMap(ownBuiltRole(schema.desc, artifacts.owned), (role) =>
				Result.flatMap(namedRole(role, artifacts.names.levelSchemas), () =>
					Result.map(artifacts.checked.roleOver(role), (checked): WorkloadReads => ({
						world: { kind: "role", role, checked },
						artifacts
					}))
				)
			)
		: Result.ok<WorkloadReads>({ world: { kind: "reality" }, artifacts })

/**
 * An analyzed query's IR as its served types are read: its root with every node's logical metadata
 * (logical/annotate.ts), and its parameters.
 */
const rowsIr = (analyzed: AnalyzedQuery): ProgramIr => ({
	roots: [withLogicalMeta(analyzed.dag, analyzed.analysis, (node) => node, new Set()).root],
	params: analyzed.params
})

/** A query's checked DAG in the normal forms its lowering reads it in, with its logical analysis and parameters. */
export interface AnalyzedQuery {
	/** The query as its lowering reads it (ir/derived.ts servedQuery), checked, before its normal forms. */
	readonly served: AdmittedQuery
	readonly dag: RootedDag
	readonly analysis: LogicalAnalysis
	/** What its footprint reads of each node's logical properties (logical/routes.ts RouteFacts), the rest dropped. */
	readonly facts: ReadonlyMap<RelNode, RouteFacts>
	readonly params: ReadonlyArray<ParamDecl>
}

/**
 * A query checked over `read`, read as rows, in the normal forms its optimized lowering states it in (its
 * filters in Allen normal form, eliminate/index.ts keyJoinNormalDag folding every two occurrences of a stored relation
 * joined on a key into one), with the logical analysis of that DAG under the checker's evidence: what its served types
 * (rowsIr) and a read program's footprint (logical/routes.ts footprintOf) are read from.
 */
const analyzedQuery = (
	query: QueryDesc,
	read: CheckedSchema,
	clock: ClockBinding
): Result.Result<AnalyzedQuery, CompileError> =>
	Result.flatMap(
		checkQuery(read, query, { read: "rows", label: "query", clock, session: CheckSession.own() }),
		(admitted) => analyzedOf(admitted, read)
	)

/**
 * `admitted`, a query checked as rows, its rows read over `read`'s (analyzedQuery), in the normal forms its optimized
 * lowering states it in, with the logical analysis of that DAG under the checker's evidence.
 */
const analyzedOf = (
	admitted: AdmittedQuery,
	read: CheckedSchema
): Result.Result<AnalyzedQuery, CompileError> => {
	/** Its rows as its lowering reads them (ir/derived.ts servedQuery), its stored derived relations by their tables. */
	const checked = servedQuery(admitted, read.rows(noneWritten))
	return Result.flatMap(allenNormalDag(checked.dag), (allen) =>
		Result.flatMap(keyJoinNormalDag(allen), (dag) => {
			const facts = new Map<RelNode, RouteFacts>()
			return Result.map(
				analyzeLogical(dag, checkerEvidence, {
					kind: "read",
					read: (node, props) => {
						facts.set(node, routeFacts(props))
					}
				}),
				(analysis): AnalyzedQuery => ({
					served: checked,
					dag,
					analysis,
					facts,
					params: checked.params
				})
			)
		})
	)
}

/**
 * A ChangeSet's IR over its checked schema, planned as if each context held its fact: an addition fills its fixed
 * fields from them; and the front end it is read from, the one the ChangeSet's served variant in which every fill
 * context holds a fact compiles (planned.ts PlannedFrontends).
 */
const changeSetIr = (
	changeSet: ChangeSetDesc,
	read: CheckedSchema,
	reads: WorkloadReads,
	clock: ClockBinding
): Result.Result<{ readonly ir: ProgramIr; readonly frontend: WriteFrontend }, CompileError> => {
	return Result.map(
		compileChangeSet(read, changeSet, {
			claims: { kind: "every" },
			laws: reads.artifacts.laws,
			views: reads.artifacts.views,
			codes: reads.artifacts.names.codes,
			clock,
			source: transactionClock
		}),
		(frontend) => ({ ir: { roots: frontend.ir.dag.roots, params: frontend.params }, frontend })
	)
}

/**
 * Each role of each login with its world views as its change compile's artifacts hold them (program/schema.ts
 * ArtifactsWorld `role`), which the installation creates from, lowering none again (physical/install/extension.ts
 * InstallExtension `worldViews`), by the login's name and the role's, in that order.
 */
const servedWorldViews = (
	changes: ServedWorkloadPlan["changes"],
	programs: ReadonlyArray<ServedProgram>
): ReadonlyArray<RoleWorldViews> =>
	[...changes]
		.toSorted(([a], [b]) => compareStrings(a, b))
		.flatMap(([login, roles]) => {
			/** The world view instances the login's programs read, each by its name's key. */
			const read = new Set(
				programs.flatMap((p) =>
					p.login === login ? p.plans.flatMap((plan) => plan.instances.map(nameKey)) : []
				)
			)
			return [...roles]
				.toSorted(([a], [b]) => compareStrings(a, b))
				.map(([role, r]): RoleWorldViews => {
					const world = r.artifacts.world
					/** Each view's instances its programs read, from its second, as far as the next is read. */
					const instances = world.views.flatMap((view) => {
						const out: Array<ObjectName> = []
						for (let k = 2; read.has(nameKey(view.binding.instance(k).name)); k += 1) {
							out.push(view.binding.instance(k).name)
						}
						return out
					})
					return { login, role, views: world.views, instances }
				})
		})

/**
 * Each login's served programs as the installation indexes them (physical/install/extension.ts ServedProgram), by the
 * login's name and the program's, in that order: the plan of each statement its served file may send, every role's
 * and, of a ChangeSet, every variant's (write/program/served.ts ServableWrite `plan`), of a read its read's and its
 * page's (reads.ts readPlansOf).
 */
const servedPrograms = (
	login: LoginName,
	workloads: ReadonlyArray<ParsedWorkload>,
	plans: ReadonlyArray<readonly [ProgramName, ReadonlyArray<ReadPlan<AccessIndexRequest>>]>
): ReadonlyArray<ServedProgram> => {
	/** Each program of the login's workloads by its name, with its Description (WorkloadProgram `desc`). */
	const descs = new Map(workloads.flatMap((w) => w.programs.map((p) => [p.name, p.desc] as const)))
	const byProgram = new Map<ProgramName, Array<ReadPlan<AccessIndexRequest>>>()
	for (const [program, of] of plans) {
		appendAll(
			byProgram.getOrInsertComputed(program, () => []),
			of
		)
	}
	return [...byProgram]
		.toSorted(([a], [b]) => compareStrings(a, b))
		.map(([program, programPlans]): ServedProgram => ({
			login,
			program,
			desc: defined(descs.get(program), `the program ${program} of login ${login}'s workloads`),
			plans: programPlans
		}))
}

/** The refusal of a login that holds a loaded member and more than one role (servedLoads). */
const loadedLoginRefusal = "a login of a loaded member holds one role: its load enters that role's claims"

/**
 * The loaded members of the login `login`'s workloads `workloads` (workload loaded), each with its write of each set of
 * its fill contexts as its one role `roles` holds it compiled (load/compile.ts LoadProgram); refused, at the login,
 * where the login holds a loaded member and more than one role, since a load enters its one role's claims.
 */
const servedLoads = (
	login: LoginName,
	workloads: ReadonlyArray<ParsedWorkload>,
	roles: ReadonlyMap<RoleName, ServableRole>
): Result.Result<ReadonlyArray<LoadProgram>, ChangeRefused> => {
	const loaded = workloads.flatMap((w) => w.programs.filter((p) => p.desc.kind === "loaded"))
	const [role, ...others] = roles.values()
	if (!isNonEmpty(loaded)) {
		return Result.ok([])
	}
	if (role === undefined || others.length > 0) {
		return Result.err({
			place: { kind: "login" },
			error: ruleRefused(SourceLoc("loaded", []), loadedLoginRefusal)
		})
	}
	return Result.ok(
		loaded.map(
			(p): LoadProgram => ({
				login,
				member: ProgramName(p.name),
				desc: p.desc,
				variants: variantsMap(
					defined(role.members.get(p.name), `the loaded member ${p.name} of login ${login}'s role`),
					(form): LoadedWrite => loadedWriteOf(form.entry.compiled)
				)
			})
		)
	)
}

/** A loaded member's compiled write as its load is compiled from (load/compile.ts LoadedWrite). */
const loadedWriteOf = (compiled: ServableWrite): LoadedWrite => {
	const load = compiled.load
	return load.kind === "load"
		? { load, written: compiled.frontend.written.map((r) => r.name), locks: compiled.locks }
		: defect("a loaded member's write compiled for its load")
}

/**
 * A workload a plan is given, parsed once (PlannedWorkload): a workload value workload(...) built, or a WorkloadDesc
 * with the schema it belongs to, the caller's value read once at the builder's boundary before it is decoded. A
 * Description carries no content of its schema, only the name it was recorded under, which the schema the caller names
 * must have.
 */
export const plannedWorkload = (
	input: unknown,
	schema: SchemaInput
): Result.Result<PlannedWorkload, CompileError> => {
	const workload = parseWorkload(input)
	if (workload !== undefined) {
		return Result.ok({ kind: "parsed", workload })
	}
	const read = catchCompileError(() => hostArguments("compileWorkload", [input]))
	if (!read.ok) {
		return Result.err(read.error)
	}
	return Result.flatMap(decodeDesc("workload", input), (desc) =>
		baseName(schema) === desc.schema
			? Result.ok({ kind: "described", desc })
			: Result.err(
					malformedDescription(
						SourceLoc("compileWorkload", []),
						`a workload over the schema ${baseName(schema)}, not over ${desc.schema}`
					)
				)
	)
}

/**
 * The schema a planned workload's programs are planned over, with its Description: a parsed workload's own, held to a
 * level of `schema`, the plan's, by content (schema/levels.ts isLevelOf), a role's base among them; a described one's,
 * `schema` itself, whose name its Description records (plannedWorkload).
 */
const workloadInput = (
	input: PlannedWorkload,
	schema: SchemaInput
): Result.Result<{ readonly schema: SchemaInput; readonly desc: WorkloadDesc }, CompileError> => {
	switch (input.kind) {
		case "described":
			return Result.ok({ schema, desc: input.desc })
		case "parsed": {
			const over = input.workload.schema
			return schema.kind !== "role" && isLevelOf(workloadContent(over), schema.content)
				? Result.ok({ schema: over, desc: input.workload.desc })
				: Result.err(
						malformedDescription(
							SourceLoc("compileWorkload", []),
							`a workload over a level of the schema ${baseName(schema)}, not over ${over.desc.name}`
						)
					)
		}
	}
}

/** The content of what a workload is over: a schema's own, a role's base's. */
const workloadContent = (over: WorkloadSchema) =>
	over.kind === "role" ? over.level.base : over.content

/**
 * Why a workload plan refused: one program of a workload, the checker's or its plan's refusal of it, with the workload
 * value it is a member of and its name there, which a login's compile places at the program on a role the workload runs
 * on (adapter/served/compile.ts planRefusal); or the plan itself (a value no workload(...) built, a workload's reads, a
 * role's write filter), its CompileError alone.
 */
export type WorkloadPlanRefused =
	| {
			readonly kind: "program"
			readonly workload: PlannedWorkload
			readonly program: ProgramName
			readonly error: CompileError
	  }
	| {
			readonly kind: "role"
			readonly login: LoginName
			readonly role: RoleName
			readonly error: CompileError
	  }
	| { readonly kind: "plan"; readonly error: CompileError }

/** The plan's own refusal, of no one program. */
const planRefused = (error: CompileError): WorkloadPlanRefused => ({ kind: "plan", error })

/** The name of the schema a workload plans: its schema's, or a role's base's. */
const baseName = (schema: SchemaInput): string =>
	schema.kind === "role" ? schema.desc.base.name : schema.desc.name

/**
 * Each program of `login`'s workloads, by name in code point order, with its plan (ProgramPlan), under its artifacts:
 * its access paths and statistics, what the snapshot records for the login and what `grizzle check` compares with it,
 * and a query's footprint.
 *
 * Each program is checked as the database would compile it, against its workload's schema: a query or ordered query by
 * the query checker, a ChangeSet by the write front end, a key by its lookup query. A program's own schema is a level
 * of its workload's by content, whatever name places either (workload() checks it, schema/levels.ts isLevelOf). Its
 * checked IR goes to the access-path extraction (physical/access/extract.ts), which applies the fixed form policy, a
 * query's with its filters in the Allen normal form its optimized lowering states them in
 * (lower/optimize/simplify/allen.ts), so a predicate between two ranges is read as its Allen mask's spelling, the key
 * arms a B-tree of either range's keys serves or the range formula a GiST index serves; a ChangeSet adds the primary key each written relation's statements match facts on, which its key
 * index serves. A query's footprint is read from the same IR (logical/routes.ts footprintOf): a program over a role
 * reads that role's world relations' definitions, and one over a level runs on full roles alone (roles.ts programsOn),
 * whose relations are the base's, whole, so it reads the base's relations on every role it runs on. A query that reads
 * no world relation is checked on its workload's reader (plannedRead), the check its served compile takes from `keep`.
 * A program the checker refuses is refused with its CompileError, at its path in the workload, naming the program and
 * its workload (WorkloadPlanRefused).
 */
const loginPlans = (
	login: PlannedLoginWorkloads,
	schema: SchemaInput,
	keep: PlanKeep
): Result.Result<ReadonlyArray<readonly [string, ProgramPlan]>, WorkloadPlanRefused> => {
	const programs: Array<readonly [string, ProgramPlan]> = []
	for (const input of login.workloads) {
		const planned = workloadPlans(login, input, schema, keep)
		if (!planned.ok) {
			return planned
		}
		appendAll(programs, planned.value)
	}
	return Result.ok(programs.toSorted(([a], [b]) => compareStrings(a, b)))
}

/**
 * Each program of one workload of `login` with its plan, in its record's order (loginPlans), each ChangeSet's front end
 * over the role its workload runs on handed to `keep` under its key (planned.ts FrontendKey), the one its served compile
 * on that role reads again; a ChangeSet of a workload over a level runs on full roles alone (roles.ts programsOn),
 * whose checked worlds its plan's front end over the base is none of, so none is kept. Each read's check on the
 * workload's reader (workloadReader), where its plan made one (plannedRead), is handed to `keep` under its key
 * (planned.ts CheckKey), the check its served compile on that role's reader would make.
 */
const workloadPlans = (
	login: PlannedLoginWorkloads,
	input: PlannedWorkload,
	schema: SchemaInput,
	keep: PlanKeep
): Result.Result<ReadonlyArray<readonly [string, ProgramPlan]>, WorkloadPlanRefused> => {
	const { artifacts } = login
	const workload = workloadInput(input, schema)
	if (!workload.ok) {
		return Result.err(planRefused(workload.error))
	}
	const reads = workloadReads(workload.value.schema, artifacts)
	if (!reads.ok) {
		return Result.err(planRefused(reads.error))
	}
	const reader = workloadReader(input, login.readers, artifacts.checked)
	const programs: Array<readonly [ProgramName, ProgramPlan]> = []
	for (const [key, program] of Object.entries(workload.value.desc.programs)) {
		const name = ProgramName(key)
		const planned = Result.mapError(
			programPlan(name, program, reads.value, noClock, reader),
			(e): WorkloadPlanRefused => ({
				kind: "program",
				workload: input,
				program: name,
				error: within(e, ["programs", name])
			})
		)
		if (!planned.ok) {
			return planned
		}
		const { value } = planned
		const world = reads.value.world
		if (value.kind === "write" && world.kind === "role") {
			keep.frontend({
				key: {
					laws: artifacts.laws,
					login: login.login,
					role: world.role.name,
					program: name,
					clock: value.clock,
					source: transactionClock
				},
				frontend: value.frontend
			})
		}
		if (value.kind === "read" && value.checked.kind === "planned" && reader.kind === "reader") {
			const { checked } = value.checked
			keep.check({
				key: {
					laws: artifacts.laws,
					login: login.login,
					role: reader.role,
					program: name,
					clock: checked.clock,
					read: checked.read
				},
				checked
			})
		}
		programs.push([name, value.plan])
	}
	return Result.ok(programs)
}

/**
 * `footprint` over the relations it reads as they are installed (analysis/schema.ts CheckedSchema installedAs): each
 * alias of one definition's table under its canonical relation, the one table a change reaches every reader of it
 * through, whichever alias it reads, a field routing where every alias's read fixes it to one parameter.
 */
const installedFootprint = (checked: CheckedSchema, footprint: Footprint): Footprint => {
	const tables = new Map<string, Routes>()
	for (const [relation, routes] of footprint.tables) {
		const installed = checked.installedAs(relation)
		const held = tables.get(installed)
		tables.set(
			installed,
			held === undefined
				? routes
				: new Map([...held].filter(([field, param]) => routes.get(field) === param))
		)
	}
	return { tables: new Map([...tables].toSorted(([a], [b]) => compareStrings(a, b))) }
}

/**
 * The footprint of a program's query, read as its plan reads it (programPlan, logical/routes.ts footprintOf): a query's
 * or a clocked query's, under its clock binding; none for an answered read or a ChangeSet, which no live read routes.
 */
const programFootprint = (
	program: ProgramDesc,
	reads: WorkloadReads,
	clock: ClockBinding
): Result.Result<ReadonlyArray<Footprint>, CompileError> => {
	switch (program.kind) {
		case "query":
			return Result.map(queryRead(program.query, reads, clock), (read) => [
				installedFootprint(
					reads.artifacts.laws.checked,
					footprintOf(read.dag, read.facts, read.params)
				)
			])
		case "answered":
		case "changeSet":
		case "loaded":
			return Result.ok([])
		case "clocked":
			return programFootprint(program.program, reads, program.clock)
	}
}

/**
 * The footprint of each query program of `login`'s workloads over `schema` (ProgramFootprints), under `artifacts`, as
 * its plan reads them (compileWorkload's `footprints`): what a served file compiled over a snapshot routes its live
 * reads by (adapter/served/compile.ts), whose ChangeSets that compile compiles itself, so no ChangeSet's front end is
 * compiled for its plan, where the whole workload plan compiled each a second time to read no footprint of it. A
 * program the checker refuses is refused as the plan refuses it (WorkloadPlanRefused).
 */
export const loginFootprints = (
	workloads: ReadonlyArray<ParsedWorkload>,
	schema: SchemaInput,
	artifacts: SchemaArtifacts
): Result.Result<ProgramFootprints, WorkloadPlanRefused> => {
	const footprints = new Map<string, Footprint>()
	for (const input of parsedWorkloads(workloads)) {
		const workload = workloadInput(input, schema)
		if (!workload.ok) {
			return Result.err(planRefused(workload.error))
		}
		const reads = workloadReads(workload.value.schema, artifacts)
		if (!reads.ok) {
			return Result.err(planRefused(reads.error))
		}
		for (const [key, program] of Object.entries(workload.value.desc.programs)) {
			const name = ProgramName(key)
			const read = programFootprint(program, reads.value, noClock)
			if (!read.ok) {
				return Result.err({
					kind: "program",
					workload: input,
					program: name,
					error: within(read.error, ["programs", name])
				})
			}
			for (const footprint of read.value) {
				footprints.set(name, footprint)
			}
		}
	}
	return Result.ok(new Map([...footprints].toSorted(([a], [b]) => compareStrings(a, b))))
}

/**
 * The live plan of an installation's logins (live/notify.ts LivePlan), the union of `footprints`: none where no login
 * serves a read (servesRead); otherwise every stored relation a footprint reads, authored or derived, each with every
 * field some footprint routes it by, in code point order of relations and of fields.
 */
const livePlanOf = (footprints: WorkloadFootprints): LivePlan => {
	if (![...footprints.values()].some(servesRead)) {
		return { kind: "none" }
	}
	const tables = new Map<string, Set<string>>()
	for (const programs of footprints.values()) {
		for (const footprint of programs.values()) {
			for (const [relation, routes] of footprint.tables) {
				const fields = tables.getOrInsertComputed(relation, () => new Set<string>())
				for (const field of routes.keys()) {
					fields.add(field)
				}
			}
		}
	}
	return {
		kind: "reads",
		tables: [...tables]
			.toSorted(([a], [b]) => compareStrings(a, b))
			.map(([relation, fields]) => ({ relation, routes: [...fields].toSorted(compareStrings) }))
	}
}

/**
 * The workload compiler: every login's programs checked, the types they are served with, and each query's footprint.
 *
 * compileWorkload reads the schema and the logins' workloads together, as the migration generator does: each login's
 * programs' plans (loginPlans), the types they cast their parameters to, which the installation installs, and each
 * query's footprint, whose union is the installation's live plan (livePlanOf). What a program reads by index is no part
 * of it: the served compile of each program (servedWorkload) binds its statements, and their plans' requests are the
 * only ones the installation asks an index for (physical/install/compile.ts), so a read no index serves is a missed
 * index.
 *
 * The workload installs nothing and gates no execution: a program the checker refuses is refused here with its
 * CompileError, naming the program and its workload (WorkloadPlanRefused), so a broken workload never drafts a
 * migration.
 *
 * The plan of `logins` over `schema`, parsed (program/schema.ts parseSchemaInput), every login's programs under the
 * options' artifacts.
 */
export const compileWorkload = (
	logins: ReadonlyArray<LoginWorkloads>,
	schema: SchemaInput,
	options: WorkloadOptions
): Result.Result<WorkloadPlan, WorkloadPlanRefused> =>
	workloadPlanned(
		logins.map((login) => ({ ...login, artifacts: options.artifacts, readers: [] })),
		schema,
		options,
		{ frontend: () => undefined, check: () => undefined },
		silentPhases
	)

/**
 * The plan of `logins` over `schema` (compileWorkload), each login's programs over its own artifacts
 * (ServedLoginWorkloads `artifacts`), with the front end it compiled of each ChangeSet of a workload over a role, and
 * the check it made of each read on the reader of the role its served compile compiles it on first (plannedRead), the
 * reader `readers` gives the role's content (reads.ts RoleReaders readerRole), which its served compile reads through
 * given the same `readers` (planned.ts PlannedFrontends): what the served compile of the logins over the same artifacts reads where it would
 * compile that front end or check that query again (servedWorkload), so a generate compiles each such ChangeSet's front
 * end once, a login's over a level below the configured schema's alike, and checks each such read once. compileWorkload
 * keeps none, and checks every read over the base, so a plan no served compile follows holds no front end or check
 * past its program's plan. Each login's programs are a phase reported to `phases` (`workloadLogin`). The plan serves
 * every role's world views beside the programs (loginViewTypes), since the roles' change compile lowers each view under
 * the artifacts planned from it; compileWorkload's, which no change compile follows, serves its programs alone. The
 * plan's schema is the options' artifacts', the configured schema's.
 */
export const planWorkload = (
	logins: ReadonlyArray<ServedLoginWorkloads>,
	schema: SchemaInput,
	options: WorkloadOptions,
	readers: RoleReaders,
	phases: Phases
): Result.Result<
	{ readonly plan: WorkloadPlan; readonly frontends: PlannedFrontends },
	WorkloadPlanRefused
> => {
	const views: Array<ServedTypes> = []
	const plannedLogins: Array<PlannedLoginWorkloads> = []
	for (const { login, roles, workloads, artifacts } of logins) {
		const types = loginViewTypes(login, artifacts)
		if (!types.ok) {
			return types
		}
		appendAll(views, types.value)
		const named = namedLogin(login, artifacts.names.levelSchemas)
		if (!named.ok) {
			return Result.err(planRefused(named.error))
		}
		plannedLogins.push({
			login: login.name,
			workloads: parsedWorkloads(workloads),
			artifacts,
			readers: roles.map((input) => {
				const owned = loginRole(input, login)
				const role = defined(
					named.value.roles.find((r) => r.owned === owned),
					`role ${owned.name} of login ${login.name}, which namedLogin named`
				)
				return { input, owned, reader: readers.readerRole(role, artifacts.checked) }
			})
		})
	}
	const frontends: Array<PlannedFrontend> = []
	const checks: Array<PlannedCheck> = []
	return Result.map(
		workloadPlanned(
			plannedLogins,
			schema,
			options,
			{
				frontend: (planned) => {
					frontends.push(planned)
				},
				check: (planned) => {
					checks.push(planned)
				}
			},
			phases
		),
		(plan) => ({
			plan: { ...plan, params: servedTogether([plan.params, ...views]) },
			frontends: new PlannedFrontends(frontends, checks)
		})
	)
}

/** The plan of `logins` over `schema`, each login's programs over its artifacts, each ChangeSet's front end over a role
 * and each read's check on its workload's reader handed to `keep` with its key, each login's programs reported to
 * `phases`; its schema the options' artifacts'. */
const workloadPlanned = (
	logins: ReadonlyArray<PlannedLoginWorkloads>,
	schema: SchemaInput,
	options: WorkloadOptions,
	keep: PlanKeep,
	phases: Phases
): Result.Result<WorkloadPlan, WorkloadPlanRefused> => {
	const footprints = new Map<string, ReadonlyMap<string, Footprint>>()
	const served: Array<ServedTypes> = []
	for (const login of [...logins].toSorted((a, b) => compareStrings(a.login, b.login))) {
		const programs = phased(phases, { name: "workloadLogin", of: [login.login] }, () =>
			loginPlans(login, schema, keep)
		)
		if (!programs.ok) {
			return programs
		}
		appendAll(
			served,
			programs.value.map(([, planned]) => planned.served)
		)
		footprints.set(
			login.login,
			new Map(
				programs.value.flatMap(([name, planned]) =>
					planned.kind === "query" ? [[name, planned.footprint] as const] : []
				)
			)
		)
	}
	return Result.ok({
		schema: options.artifacts.fingerprint,
		params: servedTogether(served),
		schemaName: baseName(schema),
		footprints,
		live: livePlanOf(footprints)
	})
}

/**
 * What the world views of each role of `login` need of the installation (worldViewTypes), its roles read over the
 * checked schema of its artifacts `artifacts` as its change compile reads them (program/schema.ts roleArtifacts), in its
 * roles' order: the types its plan serves beside its programs', since the role's compile lowers each view under the
 * artifacts planned from them. A role the checker refuses is refused at the role, as its change compile would refuse it.
 */
const loginViewTypes = (
	login: OwnedLogin,
	artifacts: SchemaArtifacts
): Result.Result<ReadonlyArray<ServedTypes>, WorkloadPlanRefused> => {
	const types: Array<ServedTypes> = []
	for (const role of login.roles) {
		const checked = artifacts.checked.roleOver(role)
		if (!checked.ok) {
			return Result.err({ kind: "role", login: login.name, role: role.name, error: checked.error })
		}
		types.push(worldViewTypes(checked.value))
	}
	return Result.ok(types)
}

/**
 * A login of the installation as generate compiles it, by its name: what its change members compile from
 * (ChangeLoginInput), and the view of each of its roles over its artifacts (RoleViews). Its roles' bases, and the
 * front ends they take from its plan (planned.ts PlannedFrontends take), are made where its change members compile and
 * die once they have (servedChanges), so none lives on through its certification and its reads' compile.
 */
export interface WorkloadLogin<S extends ParamSource = ParamSource> extends ChangeLoginInput<S> {
	readonly name: LoginName
	readonly views: RoleViews<S>
}

/**
 * The plan of an installation's logins as generate compiles them: their workloads' plan (compileWorkload), and every
 * role of every login with the ChangeSets of the login's workloads that run on it compiled over the artifacts its
 * login's served file compiles over (change.ts servableChanges), each flight borrow-checked at READ COMMITTED and ranked
 * under the installation's lock order (program/isolation/certification.ts), by the login's name, then the role's name
 * in it: what each login's served file projects; every served write's borrows, which the installation orders its locks,
 * its judge's among them, over (physical/install/extension.ts InstallExtension `borrows`); what every role may write
 * (program/isolation/borrows.ts installationWrites), which the snapshot records; and what every role's served
 * statements reach.
 */
export interface ServedWorkloadPlan<S extends ParamSource = ParamSource> extends WorkloadPlan {
	readonly changes: ReadonlyMap<LoginName, ReadonlyMap<RoleName, ServableRole<S>>>
	/** Every read member of every login compiled on each role it runs on (loginReads), by the login's name, then the
	 * role's: what each login's served file projects its reads from. */
	readonly reads: ReadonlyMap<LoginName, ReadonlyMap<RoleName, RoleReads>>
	readonly borrows: ReadonlyArray<BorrowsAt>
	readonly writes: ReadonlyArray<InstalledWrite>
	/** Every role with what its served statements reach (servedReaches), which the installation grants EXECUTE on every
	 * constant of, through the CHECKs of the domains they coerce into. */
	readonly reaches: ReadonlyArray<RoleReach>
	/** The roles whose served programs reach a declared function, each with the function (servedCalls), which the
	 * installation grants EXECUTE on the function. */
	readonly calls: ReadonlyArray<RoleCall>
	/** Every program of every login, its plans each statement its served file may send (servedPrograms), whose reads'
	 * requests the installation asks an index for. */
	readonly programs: ReadonlyArray<ServedProgram>
	/** Every loaded member of every login with its write of each set of its fill contexts (servedLoads), which the
	 * installation compiles to its load. */
	readonly loads: ReadonlyArray<LoadProgram>
	/** Every role of every login with its world views (servedWorldViews), which the installation creates them from. */
	readonly worldViews: ReadonlyArray<RoleWorldViews>
}

/** The plans of every read of a login's roles (loginReads), by program: every role's, in the roles' order. */
const readsPlans = (
	reads: ReadonlyMap<RoleName, RoleReads>
): ReadonlyArray<readonly [ProgramName, ReadonlyArray<ReadPlan<AccessIndexRequest>>]> =>
	[...reads.values()].flatMap((role) =>
		[...role].map(([program, read]) => [ProgramName(program), readPlansOf(read)] as const)
	)

/** The plans of every ChangeSet of a login's roles `roles`, by program: every variant's of every role's. */
const loginWrites = (
	roles: ReadonlyMap<RoleName, ServableRole>
): ReadonlyArray<readonly [ProgramName, ReadonlyArray<ReadPlan<AccessIndexRequest>>]> =>
	[...roles.values()].flatMap((role) =>
		[...role.members].map(
			([program, variants]) =>
				[
					ProgramName(program),
					variantsEntries(variants).map((entry) => entry.compiled.plan)
				] as const
		)
	)

/** The writes of a ChangeSet's variants, every form it may be served in. */
const variantWrites = (variants: ServableVariants): ReadonlyArray<ServableWrite> =>
	variantsEntries(variants).map((entry) => entry.compiled)

/**
 * Every role of `served` and `reads` with what every statement its served programs may send reaches (RoleReach): each
 * ChangeSet's in every form its certificates serve it (ServableWrite `reach`, its carriers' fills, read-backs and
 * admission among them), and each read's on the role (reads.ts readReachOf), in login then role order, a role sending
 * no statement none.
 */
const servedReaches = (
	served: ReadonlyMap<LoginName, ReadonlyMap<RoleName, ServableRole>>,
	reads: ReadonlyMap<LoginName, ReadonlyMap<RoleName, RoleReads>>
): ReadonlyArray<RoleReach> =>
	[...new Set([...served.keys(), ...reads.keys()])].toSorted(compareStrings).flatMap((login) => {
		const changes = served.get(login) ?? new Map<RoleName, ServableRole>()
		const read = reads.get(login) ?? new Map<RoleName, RoleReads>()
		return [...new Set([...changes.keys(), ...read.keys()])]
			.toSorted(compareStrings)
			.flatMap((role): ReadonlyArray<RoleReach> => {
				const reaches = [
					...[...(changes.get(role)?.members.values() ?? [])]
						.flatMap(variantWrites)
						.map((w) => w.reach),
					...[...(read.get(role)?.values() ?? [])].map(readReachOf)
				]
				return reaches.length > 0 ? [{ login, role, reach: joinedReach(reaches) }] : []
			})
	})

/**
 * The definition a statement of `role` evaluates where it reads the relation `relation` by its name, none where a table
 * holds its rows: a derived relation's of the role's base, stored or live alike, or the role's query entry's. The
 * lowering splices a live derived relation's definition into the statement, and a stored one's wherever its table does
 * not serve the read, a write's of one of its holders among them (analysis/schema.ts CheckedSchema serves); and
 * PostgreSQL expands a query entry's view into the statement. Each runs inside the statement as the role.
 */
const definitionsOf =
	(role: OwnedRole) =>
	(relation: string): QueryDesc | undefined => {
		const derived = role.base.relations[relation]
		if (derived?.kind === "derived") {
			return derived.desc.query
		}
		const entry = role.relations[relation]
		return entry?.kind === "world" ? entry.query : undefined
	}

/**
 * The roles of `logins`, each with every declared function the programs of the login's workloads that run on it reach,
 * by its name, in login, role and function order: each a program's Description calls, and each the definition of a
 * relation it reads calls, at any depth through the relations each definition reads (ir/desc.ts callsThrough,
 * `definitionsOf`). PostgreSQL checks EXECUTE against the role that runs a statement on every function the statement
 * evaluates, a view's among them, and a definition spliced into the statement, or a view expanded into it, calls its
 * functions there, a SECURITY DEFINER function's call among them. One reachability decides the grant whatever holds a
 * derived relation's rows: a stored relation's definition is read wherever its table does not serve the read, a
 * write's of one of its holders among them, and calls only immutable functions (analysis/derived/storage.ts), which
 * read no data, so a relation the installation moves between stored and live never moves a grant.
 */
const servedCalls = (logins: ReadonlyArray<WorkloadLogin>): ReadonlyArray<RoleCall> => {
	const out: Array<RoleCall> = []
	for (const login of logins) {
		for (const role of login.roles) {
			const functions = callsThrough(
				programsOn(role, login.workload).map((p) => p.desc),
				definitionsOf(loginRole(role, login.named.owned))
			)
			for (const fn of [...functions].toSorted(compareStrings)) {
				out.push({ login: login.name, role: role.desc.name, function: fn })
			}
		}
	}
	return out
}

/** The plan of the logins refused: the certification of their writes, or a login's change compile. */
export type ServedWorkloadRefused =
	| { readonly kind: "workload"; readonly error: CompileError }
	| { readonly kind: "login"; readonly login: LoginName; readonly refused: ChangeRefused }

/** A refusal of the logins' plan as a die reports it beside the defects met with it (core invariant.ts Defect). */
const servedRefusals = <A>(
	answer: Result.Result<A, ServedWorkloadRefused>
): ReadonlyArray<string> => {
	if (answer.ok) {
		return []
	}
	const refused = answer.error
	return [
		refused.kind === "workload"
			? refused.error.message
			: `login ${refused.login}, ${changeRefusedText(refused.refused)}`
	]
}

/**
 * Every login's change members compiled as servedWorkload proves them (program/isolation/borrows.ts regroupedChanges):
 * each login's roles' bases made once for both of its passes (change.ts compilingLogin) over its views, and dropped
 * when the regrouping answers, with every front end they took from the plan (planned.ts PlannedFrontends take), so
 * what lives on past it is the servable roles alone (change.ts ServableRole). Each login's change compile is a phase
 * reported to `phases` (`loginChanges`), its defect kept in `log` at its login.
 */
const servedChanges = <S extends ParamSource>(
	writes: ReadonlyArray<InstalledWrite>,
	logins: ReadonlyArray<WorkloadLogin<S>>,
	options: WorkloadOptions,
	phases: Phases,
	log: DefectLog
): Result.Result<
	{
		readonly changes: ReadonlyMap<LoginName, ReadonlyMap<RoleName, ServableRole<S>>>
		readonly writes: ReadonlyArray<InstalledWrite>
	},
	ServedWorkloadRefused
> => {
	const compiling = logins.map((login) => ({
		name: login.name,
		login: compilingLogin(login, login.views)
	}))
	const facts = borrowFacts(options.artifacts)
	return regroupedChanges<ServableEntry<S>, ServableRole<S>, ServedWorkloadRefused>(
		writes,
		(w) => installedBorrows(facts, w),
		(
			installation,
			kept
		): Result.Result<
			ReadonlyMap<LoginName, ReadonlyMap<RoleName, ServableRole<S>>>,
			ServedWorkloadRefused
		> => {
			const each = new Map<LoginName, ReadonlyMap<RoleName, ServableRole<S>>>()
			for (const { name, login } of compiling) {
				const roles = log.kept(`login ${name}`, () =>
					phased(phases, { name: "loginChanges", of: [name] }, () =>
						servableChanges(login, installation, phases, (role, program) =>
							kept(name, role, program)
						)
					)
				)
				if (!roles.ok) {
					continue
				}
				if (!roles.value.ok) {
					return Result.err({ kind: "login", login: name, refused: roles.value.error })
				}
				each.set(name, roles.value.value)
			}
			return Result.ok(each)
		}
	)
}

/**
 * The plan of `logins` as generate compiles it (ServedWorkloadPlan): `planned`, their workloads' plan, each login's
 * programs over its artifacts (planWorkload), then each login's change members, in the logins' order, each over the
 * artifacts the login's served file compiles over, which serve the plan's parameter types (WorkloadPhysical.params),
 * each flight proved and borrowed over what every role of every login may write (installationWrites,
 * installedBorrows), then their certification (program/isolation/certification.ts), then each login's reads compiled on
 * every role they run on (loginReads), each read compiled once for every role that reads alike over its login's
 * artifacts (reads.ts ReadCompiles) through `readers`, the RoleReaders the plan checked its reads on (planWorkload), so
 * each check it handed is the one the read's compile makes, every program's plans (`programs`) what the installation indexes and every
 * compiled read (`reads`) what the login's served file projects. Each login's change compile, the
 * certification and each login's reads are phases reported to `phases` (`loginChanges`, `certification`,
 * `loginReads`). Every member the certification refuses is refused at once (BorrowRefused) once every login's reads
 * compiled over the rest, and every defect a login's compile dies of is kept at its login and every login compiled
 * past it, each thrown as one, beside the refusal met, once the plan answers (core invariant.ts defectsKept): one run
 * of generate reports every refused member and every internal compiler error, each where it was met.
 */
export const servedWorkload = <S extends ParamSource>(
	planned: WorkloadPlan,
	logins: ReadonlyArray<WorkloadLogin<S>>,
	options: WorkloadOptions,
	readers: RoleReaders,
	phases: Phases
): Result.Result<ServedWorkloadPlan<S>, ServedWorkloadRefused> => {
	const writes = installationWrites(options.artifacts, logins)
	if (!writes.ok) {
		return Result.err({ kind: "workload", error: writes.error })
	}
	return defectsKept((log): Result.Result<ServedWorkloadPlan<S>, ServedWorkloadRefused> => {
		const compiled = servedChanges(writes.value, logins, options, phases, log)
		if (!compiled.ok) {
			return compiled
		}
		const changes = compiled.value.changes
		const calls = servedCalls(logins)
		const certified = phased(phases, { name: "certification", of: [] }, () =>
			certification(options.artifacts.laws, options.artifacts.names.codes.locks, changes)
		)
		if (!certified.ok) {
			return Result.err({ kind: "workload", error: certified.error })
		}
		const programs: Array<ServedProgram> = []
		const loads: Array<LoadProgram> = []
		const compiledReads = new Map<LoginName, ReadonlyMap<RoleName, RoleReads>>()
		const readCompiles = new ReadCompiles(readers)
		const compiledLogins = logins.filter((login) => changes.has(login.name))
		for (const login of compiledLogins.toSorted((a, b) => compareStrings(a.name, b.name))) {
			const roles = defined(
				certified.value.served.get(login.name),
				`the certified roles of login ${login.name}, a login it certified`
			)
			const reads = log.kept(`login ${login.name}`, () =>
				phased(phases, { name: "loginReads", of: [login.name] }, () =>
					loginReads(
						login.workload,
						roles,
						login.clock,
						login.artifacts,
						readCompiles,
						login.name,
						login.planned
					)
				)
			)
			if (!reads.ok) {
				continue
			}
			if (!reads.value.ok) {
				return Result.err({ kind: "login", login: login.name, refused: reads.value.error })
			}
			compiledReads.set(login.name, reads.value.value)
			const loaded = servedLoads(login.name, login.workload, roles)
			if (!loaded.ok) {
				return Result.err({ kind: "login", login: login.name, refused: loaded.error })
			}
			appendAll(loads, loaded.value)
			appendAll(
				programs,
				servedPrograms(login.name, login.workload, [
					...loginWrites(roles),
					...readsPlans(reads.value.value)
				])
			)
		}
		const refused = certified.value.refused
		if (isNonEmpty(refused)) {
			return Result.err({ kind: "workload", error: borrowRefused(refused, servedWrites) })
		}
		const { served, members } = certified.value
		return Result.ok<ServedWorkloadPlan<S>>({
			...planned,
			changes: served,
			reads: compiledReads,
			borrows: members,
			writes: compiled.value.writes,
			reaches: servedReaches(served, compiledReads),
			calls,
			programs,
			worldViews: servedWorldViews(served, programs),
			loads
		})
	}, servedRefusals)
}

/**
 * How one program of a login's workloads differs from what the snapshot records for the login: a program the snapshot
 * does not record, one it records that the workloads no longer hold, or one whose access paths moved.
 */
export type AccessDrift = { readonly program: ProgramName } & (
	| { readonly kind: "unrecorded" }
	| { readonly kind: "gone" }
	| { readonly kind: "moved" }
)

/** Whether two lists hold equal items in the same order. */
const sameList = <A>(
	a: ReadonlyArray<A>,
	b: ReadonlyArray<A>,
	same: (x: A, y: A) => boolean
): boolean =>
	a.length === b.length &&
	a.every((x, i) => {
		const y = b[i]
		return y !== undefined && same(x, y)
	})

const samePath = (a: AccessPath, b: AccessPath): boolean =>
	a.relation === b.relation &&
	a.derived === b.derived &&
	a.method === b.method &&
	a.use === b.use &&
	rowsText(a.rows) === rowsText(b.rows) &&
	sameList(a.keys.equality, b.keys.equality, sameKey) &&
	sameList(a.keys.ordered, b.keys.ordered, sameKey)

/** Whether two path keys name one field in one direction. */
const sameKey = (x: AccessKey, y: AccessKey): boolean => x.field === y.field && x.dir === y.dir

const sameAccess = (a: ProgramAccess, b: ProgramAccess): boolean =>
	sameList(a.paths, b.paths, samePath)

/**
 * Every program whose access differs from the record, in program name order: the workload's access paths (loginAccess)
 * against those the snapshot recorded for the login, none when the login is no key of it.
 * `grizzle check` reports each, naming the program and saying to run `grizzle generate`.
 */
export const accessDrift = (
	recorded: WorkloadAccess,
	login: LoginName,
	current: Readonly<Record<string, ProgramAccess>>
): ReadonlyArray<AccessDrift> => {
	const before = Object.hasOwn(recorded, login) ? recorded[login] : undefined
	const was: Readonly<Record<string, ProgramAccess>> = before ?? {}
	const names = [...new Set([...Object.keys(was), ...Object.keys(current)])].toSorted(
		compareStrings
	)
	return names.flatMap((name): ReadonlyArray<AccessDrift> => {
		const program = ProgramName(name)
		const a = Object.hasOwn(was, program) ? was[program] : undefined
		const b = Object.hasOwn(current, program) ? current[program] : undefined
		if (a === undefined) {
			return b === undefined ? [] : [{ kind: "unrecorded", program }]
		}
		if (b === undefined) {
			return [{ kind: "gone", program }]
		}
		return sameAccess(a, b) ? [] : [{ kind: "moved", program }]
	})
}

/** A drift's sentence, naming the login's program: what `grizzle check`'s finding says. */
export const accessDriftText = (login: LoginName, drift: AccessDrift): string => {
	const program = `program ${login}.${drift.program}`
	switch (drift.kind) {
		case "unrecorded":
			return `${program} is not in snapshot.json`
		case "gone":
			return `snapshot.json records ${program}, which no workload of the login holds`
		case "moved":
			return `${program} reads through other access paths than snapshot.json records`
	}
}
