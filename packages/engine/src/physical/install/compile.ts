import { appendAll } from "@bjornpagen/grizzle-text/base/array"
import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import { isAsciiDigit } from "@bjornpagen/grizzle-text/text"
import { installationOrder } from "#compiler/analysis/isolation/borrows.ts"
import type { CheckedSchema } from "#compiler/analysis/schema.ts"
import { type PlanAdvice, routineAdviceUnder } from "#compiler/core/advice.ts"
import { catchRefusal, KeyLedger, unwrap } from "#compiler/core/canonical.ts"
import type { InstalledWrite, LockOrder } from "#compiler/core/certificate.ts"
import { type CompileError, malformedDescription } from "#compiler/core/errors.ts"
import { maxIdentifierBytes } from "#compiler/core/identity.ts"
import {
	censusOf,
	DeclaredNamespace,
	type Identity,
	identifierOf
} from "#compiler/core/identity.ts"
import type { IdentityKind, LawId } from "#compiler/core/ids.ts"
import type { LibraryFn } from "#compiler/core/library.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import { compareStrings } from "#compiler/core/order.ts"
import { type Phases, phased } from "#compiler/core/phase.ts"
import { bookkeepingTables } from "#compiler/deploy/ledger/ledger.ts"
import { installedLocks, type RelationLocks } from "#compiler/deploy/locks/demand.ts"
import { type Codebook, firstCodebook } from "#compiler/ir/codes.ts"
import { programAt } from "#compiler/ir/desc.ts"
import {
	type AccessPath,
	type AskedIndexRequest,
	type IndexRequest,
	type InstallationManifest,
	roleDefaultStatements,
	type WorkloadAccess
} from "#compiler/ir/products.ts"
import type { RegexRef } from "#compiler/ir/scalar.ts"
import type { LawModel } from "#compiler/laws/model/model.ts"
import { type HeapBound, heapBoundsOf } from "#compiler/laws/model/heap-bounds.ts"
import type { LivePlan } from "#compiler/live/notify.ts"
import {
	applyEntryOf,
	type CompiledLoad,
	compiledLoads,
	type LoadProgram,
} from "#compiler/load/compile.ts"
import { deriveSourceOf } from "#compiler/load/derive.ts"
import { installCatalog } from "#compiler/physical/access/catalog.ts"
import { pathOf, uniquePaths, uniqueRequests } from "#compiler/physical/access/paths.ts"
import { addClock } from "#compiler/physical/ddl/clock.ts"
import { addClockGuards } from "#compiler/physical/ddl/clocked.ts"
import { addClosedRelations, addRosters } from "#compiler/physical/ddl/constants.ts"
import {
	InstallBuilder,
	type InstallSettings,
	type KeyedTable
} from "#compiler/physical/ddl/context.ts"
import { addCounts } from "#compiler/physical/ddl/counts.ts"
import {
	addDomains,
	addOutsideDomains,
	addParamDomains,
	addTextDomains,
	type ParamDeclaredDomain,
	type ParamDomainUse,
	type TextDomain
} from "#compiler/physical/ddl/domains.ts"
import { addTableStorage } from "#compiler/physical/ddl/fill.ts"
import { addFunctions } from "#compiler/physical/ddl/functions.ts"
import { addImmutableGuards, addTruncateGuards } from "#compiler/physical/ddl/immutable.ts"
import { addLibrary } from "#compiler/physical/ddl/library.ts"
import { addLiveSource } from "#compiler/physical/ddl/live.ts"
import { addLockProtocol } from "#compiler/physical/ddl/lock-protocol.ts"
import {
	addLoadApplies,
	type ApplyBodyRead,
	appliedResolver
} from "#compiler/physical/ddl/load-apply.ts"
import type { InstallNames } from "#compiler/physical/ddl/names.ts"
import { addDataStepRecheck, type InstalledRecheck } from "#compiler/physical/ddl/recheck.ts"
import { addWorlds, type InstalledLogin } from "#compiler/physical/ddl/roles.ts"
import { addRules, type EveryRowCheck, routineRequests } from "#compiler/physical/ddl/rules.ts"
import { addSeals } from "#compiler/physical/ddl/seal.ts"
import { addStamps } from "#compiler/physical/ddl/stamps.ts"
import { addTables } from "#compiler/physical/ddl/tables.ts"
import { addVariants } from "#compiler/physical/ddl/variants.ts"
import { wholeTables } from "#compiler/physical/ddl/whole.ts"
import { storedTablesExtension } from "#compiler/physical/derived/objects.ts"
import type { IndexSet } from "#compiler/physical/indexes/coverage.ts"
import {
	type PlannedIndex,
	planIndexes,
	reverseRequests
} from "#compiler/physical/indexes/engine.ts"
import type { IndexResolver, IndexServing } from "#compiler/physical/indexes/ref.ts"
import { commentsOf } from "#compiler/physical/install/comments.ts"
import type {
	InstallExtension,
	RoleOfLogin,
	ServedProgram
} from "#compiler/physical/install/extension.ts"
import {
	freshPlanSettings,
	type InstallBasis,
	type InstallPlan,
	type ParamSource,
	planInstallation
} from "#compiler/physical/install/plan.ts"
import { assertCreatesOwned } from "#compiler/physical/obligations/created.ts"
import type { NodeIdent } from "#compiler/physical/obligations/graph.ts"
import type { PlannedJudge } from "#compiler/physical/planned/graph.ts"
import { refinedConstantsExtension } from "#compiler/physical/refined/constants.ts"
import { type BorrowFacts, borrowFacts } from "#compiler/program/isolation/borrows.ts"
import { derivedUnitRelations } from "#compiler/program/isolation/input.ts"
import { isOwnedLevelOf, type Owned, ownedIdentities, rostersOf } from "#compiler/schema/own.ts"
import { printAdvice } from "#compiler/sql/advice.ts"
import type { ManifestStatement, ObjectName, SqlStatement } from "#compiler/sql/ast.ts"
import { nameKey } from "#compiler/sql/ast.ts"
import {
	bindRoutine,
	bindWholeRoutine,
	type BoundReads,
	type ReadCatalog
} from "#compiler/sql/bind.ts"
import type { IndexRef, PlanResolver } from "#compiler/sql/index-ref.ts"
import { AdviceScope } from "#compiler/sql/naming.ts"
import { planRequests, type ReadPlan, plannedPlan } from "#compiler/sql/plan.ts"
import type { AccessIndexRequest } from "#compiler/sql/requests.ts"

/** The settings the installation runs under (`InstallSettings`: the PostgreSQL schema; the vector extension's and
 * btree_gist's schemas; the logins over the schema), the
 * extensions it runs, in order, and the codes of the installation it compiles for. Index requests beyond the
 * law-maintenance ones come from an extension's contribution, as the workload's do (`workloadExtension`). */
export interface InstallOptions extends InstallSettings {
	readonly extensions: ReadonlyArray<InstallExtension>
	/** The installation's codes: every code a literal, a constant or a domain's CHECK holds, and every bit(n) width. */
	readonly codes: Codebook
}

/** The options of a fresh installation of `owned` under its declared name's identity, owned.installation, with the
 * vector extension in vector_ext and btree_gist in public (the local cluster's), on a database whose plan advice is
 * `planAdvice`, no login, no extension beyond the
 * built-in ones, and the first codebook, each roster's handles numbered from 0 with no hole. A caller that targets
 * another schema, installs logins, adds extensions or compiles for an installation with a history of codes states them
 * over these. */
export const installOptions = (owned: Owned, planAdvice: PlanAdvice): InstallOptions => {
	const fresh = freshPlanSettings(owned)
	return {
		levels: fresh.levels,
		vectorSchema: fresh.vectorSchema,
		extensionSchema: "public",
		logins: fresh.logins,
		planAdvice,
		extensions: [],
		codes: firstCodebook(rostersOf(owned))
	}
}

/** An installation: its plan (physical/install/plan.ts InstallPlan), under the settings it was admitted with, and the
 * objects built from it. */
export interface Installation extends InstallPlan {
	readonly settings: InstallSettings
	readonly manifest: InstallationManifest<ManifestStatement>
	/**
	 * Each object of the manifest's identity, by its manifest key (InstallObject `ident`): its kind, and the identities
	 * its schema, its relation and its own name were minted from, which an identifier alone does not tell apart (a
	 * relation Attribute's table and a field attribute's column are both `attribute`).
	 */
	readonly identified: ReadonlyMap<string, NodeIdent>
	/** The install script: every object's DDL in install order, each table created whole (physical/ddl/whole.ts
	 * wholeTables), as a first migration creates it, then the PUBLIC revokes, the logins' defaults and every installed
	 * object's COMMENT. */
	readonly statements: ReadonlyArray<SqlStatement>
	readonly textDomains: ReadonlyArray<TextDomain>
	readonly indexes: ReadonlyArray<PlannedIndex>
	/** Its indexes as coverage reads them (physical/indexes/coverage.ts IndexSet), which its snapshot records; their
	 * resolver (coverage.ts resolverOf), the one every compile of a read against the installation resolves it by; and its
	 * partial form (coverage.ts servingOf), what a migration's data step reads through, its requests planned no index. */
	readonly indexSet: IndexSet
	/**
	 * What a statement over each relation it stands with locks beside it, the deployment's bookkeeping tables among them,
	 * by the relation's printed name (deploy/locks/demand.ts installedLocks over `statements` and deploy/ledger/ledger.ts
	 * bookkeepingTables): its indexes, and the TOAST relations a write of it may take, which its snapshot's planned
	 * queries record (physical/planned/graph.ts PlannedRelation).
	 */
	readonly relationLocks: ReadonlyMap<string, RelationLocks>
	readonly resolve: IndexResolver
	readonly serving: IndexServing
	/** Every keyed table it creates (physical/ddl/context.ts KeyedTable), a head's and the sealed sessions', by the name
	 * its requests read it by: the table a request on one of them reads, which no relation's installed name is. */
	readonly keyedTables: ReadonlyArray<KeyedTable>
	/**
	 * Each stored table whose keys' finite domains bound its rows, with the most bytes a row takes
	 * (laws/model/heap-bounds.ts heapBoundsOf): what a reader prices a whole read of such a table by, at most its rows
	 * times its row bytes.
	 */
	readonly heapBounds: ReadonlyArray<HeapBound>
	/** What its planned graph decides the rule judge's and its captures' tests by (physical/ddl/rules.ts addRules
	 * `judge`, physical/planned/graph.ts PlannedJudge). */
	readonly judge: PlannedJudge
	/**
	 * What a statement bound against the installation reads of it (sql/bind.ts ReadCatalog): each stored table, its keys
	 * and the columns a B-tree holds, each role's view; the one catalog its routines are bound over, and a migration's
	 * data steps.
	 */
	readonly catalog: ReadCatalog
	/**
	 * Every routine the installation installs, each bound under a scope of its own (sql/bind.ts bindRoutine): its name,
	 * how its reads were bound (`reading`: `keyed`, each read of a second relation a probe by the row that binds it, or
	 * `whole`, a data step's re-check, every read whole or at the values it fixes and joined by a hash, sql/bind.ts
	 * BoundReads), and the plan of its statements, every index it reads through resolved, which its advice is printed
	 * from (CreateFunction `advice`). The queries PL/pgSQL hands the planner of it are its bound function's, printed
	 * where a reader asks for them (sql/bind.ts plannedOf), which no installation reads.
	 */
	readonly routines: ReadonlyArray<{
		readonly fn: ObjectName
		readonly reading: BoundReads["kind"]
		readonly plan: ReadPlan<IndexRef>
	}>
	/** The logins and their roles, in name order. */
	readonly worlds: ReadonlyArray<InstalledLogin>
	/** Every identity the installation named an object by, ownership's, the law model's and the installer's, each as
	 * often as it was minted: the census its comments passed. */
	readonly identities: ReadonlyArray<Identity<IdentityKind>>
	/**
	 * The installation's lock order and what every role may write (InstalledBorrows), which the snapshot records, so a
	 * served compile of one login from it alone proves and ranks its writes as generate did.
	 */
	readonly borrows: InstalledBorrows
	/** The live plan its extensions state, one (liveOf), whose footprint tables its live source publishes. */
	readonly live: LivePlan
	/**
	 * Each rule over a query's check over every row, by its law (physical/ddl/rules.ts addRules): the judge's statements
	 * over the transaction that writes every row, which the migration that adds the rule runs once (deploy/snapshot
	 * violation.ts lawChecks), each compiled where a migration first reads it.
	 */
	readonly ruleChecks: ReadonlyMap<LawId, EveryRowCheck>
	/**
	 * Each served program's access paths, by its login and its name, every read its bound statements make
	 * (physical/access/paths.ts pathOf), which the installation asked an index for: what the snapshot records of a
	 * program (Installation `served`), and `grizzle check` compares; and the requests they are the paths
	 * of, in their order, which the snapshot records as asked, each as the installation planned it.
	 */
	readonly programAccess: ReadonlyArray<{
		readonly login: string
		readonly program: string
		readonly paths: ReadonlyArray<AccessPath>
		readonly requests: ReadonlyArray<AccessIndexRequest>
	}>
	/**
	 * Each loaded member of its logins compiled to its load (load/compile.ts CompiledLoad), whose applies the
	 * installation installs as routines (physical/ddl/load-apply.ts), which generate prints into the member's load file.
	 */
	readonly loads: ReadonlyArray<CompiledLoad>
	/**
	 * Every body the installation's apply role runs, each loaded variant's open and apply, with the catalog it binds over
	 * (physical/ddl/load-apply.ts ApplyBodyRead): the role is granted exactly their needs (load-apply.ts applyNeeds), which
	 * a test reads the role's privileges against.
	 */
	readonly applyBodies: ReadonlyArray<ApplyBodyRead>
	/** Its served programs' access as the snapshot records it, read once off `programAccess` (servedAccess). */
	readonly served: {
		readonly access: WorkloadAccess
		readonly requests: ReadonlyArray<AccessIndexRequest>
	}
	/**
	 * The re-check a data step runs after its statements (physical/ddl/recheck.ts), "none" where no rule and no stored
	 * relation reads a closed relation: what a draft's Structure runs after the reviewer's data step
	 * (deploy/diff/diff.ts recheck), and the body of the function a custom migration's data step calls.
	 */
	readonly recheck: InstalledRecheck
}

/**
 * An installation's borrow facts: the one order every call takes its locks in, its judge's among them
 * (analysis/isolation/borrows.ts installationOrder), over the served writes' borrows its extensions state
 * (InstallExtension `borrows`), and what every role may write (InstalledWrite).
 */
export interface InstalledBorrows {
	readonly order: LockOrder
	readonly writes: ReadonlyArray<InstalledWrite>
	/**
	 * The installation's borrow facts over its whole law model, every level's laws among them (program/isolation/
	 * borrows.ts BorrowFacts): what every compile of every login proves its ChangeSets over, generate's and a served
	 * compile's from the snapshot alone alike.
	 */
	readonly facts: BorrowFacts
}

/**
 * The borrows the extensions state of the installation's served writes (InstallExtension `borrows`, the served
 * workload's alone), ordered with the judge's locks (installationOrder): an installation with no served workload orders
 * its judge's locks alone.
 */
const borrowsOf = (
	model: LawModel,
	names: InstallNames,
	extensions: ReadonlyArray<InstallExtension>
): InstalledBorrows => ({
	order: unwrap(
		installationOrder(
			model,
			extensions.flatMap((e) => e.borrows.members),
			derivedUnitRelations(model),
			names.codes.locks
		)
	),
	writes: extensions.flatMap((e) => e.borrows.writes),
	facts: borrowFacts({ laws: model, names })
})

/** Each role of the plan's logins, in login then role order. */
const installedRoles = (plan: InstallPlan): ReadonlyArray<RoleOfLogin> =>
	plan.logins.flatMap(({ login, roles }) =>
		roles.map(({ checked }) => ({ login: login.name, role: checked.world.role.name }))
	)

/**
 * `stated`, what the extensions state of roles, `what` each, once each of a role `installed` holds: one stated twice,
 * or of a role the plan does not install, is a defect of the caller that compiled the workload over other logins than
 * the installation's.
 */
const statedOnce = <R extends RoleOfLogin>(
	installed: ReadonlyArray<RoleOfLogin>,
	stated: ReadonlyArray<R>,
	what: string
): ReadonlyArray<R> => {
	for (const c of stated) {
		const same = stated.filter((d) => d.login === c.login && d.role === c.role)
		if (same.length > 1 || !installed.some((r) => r.login === c.login && r.role === c.role)) {
			defect(`one ${what} of role ${c.role} of login ${c.login}, a role it installs`)
		}
	}
	return stated
}

/**
 * The access of an installation's served programs, what the installation states (Installation `served`), the snapshot
 * records (deploy/snapshot/build.ts targetState) and `grizzle check` compares: each login's programs' paths, every read their bound statements make
 * (physical/install/compile.ts Installation `programAccess`), by login then program in code point order, each path once
 * in canonical order, every login the installation installs among them; and every program's requests once by their
 * paths, in the paths' canonical order (physical/access/paths.ts uniqueRequests), each as the installation asked an
 * index for it.
 */
const servedAccess = (
	installation: Pick<Installation, "worlds" | "programAccess">
): { readonly access: WorkloadAccess; readonly requests: ReadonlyArray<AccessIndexRequest> } => {
	const byLogin = new Map<string, Map<string, Array<AccessPath>>>(
		installation.worlds.map((w) => [w.name, new Map()] as const)
	)
	for (const p of installation.programAccess) {
		const programs = byLogin.getOrInsertComputed(p.login, () => new Map())
		appendAll(
			programs.getOrInsertComputed(p.program, () => []),
			p.paths
		)
	}
	const access: WorkloadAccess = Object.fromEntries(
		[...byLogin]
			.toSorted(([a], [b]) => compareStrings(a, b))
			.map(
				([login, programs]) =>
					[
						login,
						Object.fromEntries(
							[...programs]
								.toSorted(([a], [b]) => compareStrings(a, b))
								.map(([program, paths]) => [program, { paths: uniquePaths(paths) }] as const)
						)
					] as const
			)
	)
	return {
		access,
		requests: uniqueRequests(installation.programAccess.flatMap((p) => p.requests))
	}
}

/**
 * The one live plan of `extensions`: none where none of them serves a read; otherwise each footprint table any of them
 * states, once, by relation in code point order, with every field any of them routes it by, once, in code point order.
 */
const liveOf = (extensions: ReadonlyArray<InstallExtension>): LivePlan => {
	const plans = extensions.flatMap((e) => (e.live.kind === "reads" ? [e.live] : []))
	if (plans.length === 0) {
		return { kind: "none" }
	}
	const routes = new Map<string, Set<string>>()
	for (const table of plans.flatMap((plan) => plan.tables)) {
		const held = routes.getOrInsertComputed(table.relation, () => new Set<string>())
		for (const field of table.routes) {
			held.add(field)
		}
	}
	return {
		kind: "reads",
		tables: [...routes]
			.toSorted(([a], [b]) => compareStrings(a, b))
			.map(([relation, fields]) => ({ relation, routes: [...fields].toSorted(compareStrings) }))
	}
}

/**
 * A schema identifier the installation may create: a plain lowercase identifier, at most maxIdentifierBytes, outside
 * pg_.
 */
const admittedSchema = (name: string): boolean => {
	if (name.length === 0 || name.length > maxIdentifierBytes || name.startsWith("pg_")) {
		return false
	}
	for (let i = 0; i < name.length; i++) {
		const ch = name.charAt(i)
		const lower = ch >= "a" && ch <= "z"
		if (!(lower || ch === "_" || (i > 0 && isAsciiDigit(ch.charCodeAt(0))))) {
			return false
		}
	}
	return true
}

/** The settings of `options`, refused unless every schema identifier it names is one the installation may create, the
 * installed schema's being the naming door's, the extension schema lies outside the installed schema, which it outlives,
 * every unit holds a relation at some level of the installation (schema/own.ts ownUnits, which owns a level alone and
 * so cannot know), every login is over the installed schema, and the logins' and their roles' names convert apart: each one's
 * PostgreSQL role is `<schema>__<name>`, so they are one namespace of declared names (IdentifierCollision). */
export const admittedSettings = (
	owned: Owned,
	options: InstallSettings
): Result.Result<InstallSettings, CompileError> => {
	const at = SourceLoc(`installation of schema ${owned.name}`, [])
	const settings: InstallSettings = {
		levels: options.levels,
		vectorSchema: options.vectorSchema,
		extensionSchema: options.extensionSchema,
		logins: options.logins,
		planAdvice: options.planAdvice
	}
	for (const [what, name] of [
		["vector schema", settings.vectorSchema],
		["extension schema", settings.extensionSchema]
	] as const) {
		if (!admittedSchema(name)) {
			return Result.err(
				malformedDescription(
					at,
					`an admitted ${what} identifier; ${JSON.stringify(name)} is not one`
				)
			)
		}
	}
	if (settings.levels.length !== owned.levels.length) {
		return Result.err(
			malformedDescription(
				at,
				`a PostgreSQL schema for each of the ${owned.levels.length} levels of ${owned.name}; ${settings.levels.length} are given`
			)
		)
	}
	if (settings.levels.some((l) => identifierOf(l) === settings.extensionSchema)) {
		return Result.err(
			malformedDescription(
				at,
				"an extension schema outside the installed schemas, which outlives them"
			)
		)
	}
	const empty = [...owned.units.values()].find((u) => u.members.length === 0)
	if (empty !== undefined) {
		return Result.err(
			malformedDescription(
				empty.loc,
				`unit ${empty.name} holds no relation: no stored relation's primary key leads with its heading (${empty.heading.map((f) => f.field).join(", ")}), each field by name and type, in any order; key a relation by it, or remove the unit`
			)
		)
	}
	const roles = DeclaredNamespace.of(`the installation ${owned.name}'s login and role`)
	for (const login of settings.logins) {
		if (!isOwnedLevelOf(login.base, owned)) {
			return Result.err(
				malformedDescription(
					login.loc,
					`a login over a level of the installed schema ${owned.name}; login ${login.name} is over ${login.base.name}`
				)
			)
		}
		const named = [
			roles.declare(login.name, "login", login.loc),
			...login.roles.map((r) => roles.declare(r.name, "role", r.loc))
		]
		for (const n of named) {
			if (!n.ok) {
				return n
			}
		}
	}
	return Result.ok(settings)
}

/**
 * The types the programs `extensions` serve name over the installation's checked schema `checked`
 * (InstallExtension.params), every extension's once: what an installation plans from its served programs
 * (physical/install/plan.ts ParamSource `planned`).
 */
const servedParams = (
	extensions: ReadonlyArray<InstallExtension>,
	checked: CheckedSchema
): Result.Result<ParamSource, CompileError> =>
	catchRefusal((): ParamSource => {
		const patternDomains: Array<ParamDomainUse> = []
		const domains: Array<ParamDeclaredDomain> = []
		const typed: Array<ParamDeclaredDomain> = []
		const texts: Array<RegexRef> = []
		const library: Array<LibraryFn> = []
		for (const extension of new Set(extensions)) {
			const types = unwrap(extension.params(checked))
			appendAll(patternDomains, types.patternDomains)
			appendAll(domains, types.domains)
			appendAll(typed, types.typed)
			appendAll(texts, types.texts)
			appendAll(library, types.library)
		}
		return { kind: "planned", types: { patternDomains, domains, typed, texts, library } }
	})

/** The plan of the installation over `basis` under `settings` with `extensions`, the types their served programs cast
 * their parameters to among it (servedParams), a phase reported to `phases` (`installPlan`). */
export const servedPlan = (
	basis: InstallBasis,
	settings: InstallSettings,
	extensions: ReadonlyArray<InstallExtension>,
	phases: Phases
): Result.Result<InstallPlan, CompileError> =>
	phased(phases, { name: "installPlan", of: [] }, () =>
		Result.flatMap(servedParams(extensions, basis.model.checked), (params) =>
			planInstallation(basis, settings, params)
		)
	)

/**
 * The installation of `plan` (servedPlan) over `basis` under `options` and its admitted `settings`
 * (admittedSettings), the last step of an installation's compile (program/install.ts installationOver): its objects
 * built from the plan, those parameters' pattern domains and declared domains among them. The closed facts'
 * validation (`refinedConstantsExtension`) precedes the caller's extensions,
 * each once: a caller that lists one extension twice adds nothing twice. Each index it judges refused goes in `keys`;
 * its rules' checks and its index plan are phases reported to `phases` (`judge`, `indexes`).
 */
export const installationOfPlan = (
	basis: InstallBasis,
	options: Omit<InstallOptions, "codes">,
	settings: InstallSettings,
	plan: InstallPlan,
	keys: KeyLedger,
	phases: Phases
): Result.Result<Installation, CompileError> =>
	catchRefusal((): Installation => {
		const { owned, model, planned } = basis
		const borrows = borrowsOf(model, plan.names, options.extensions)
		const b = new InstallBuilder({
			owned,
			checked: plan.checked,
			model,
			names: plan.names,
			settings,
			library: plan.library,
			keys,
			order: borrows.order
		})
		const rosters = addRosters(b)
		const variants = addVariants(b)
		addClosedRelations(b, planned)
		addLibrary(b)
		const domains = [
			b.names.digestDomain,
			...rosters,
			...addTextDomains(b, plan.textPlans),
			...addDomains(b),
			...addOutsideDomains(b, plan.outsideDomains),
			...variants
		]
		const declared = addFunctions(b)
		const { keyIndexes, tables } = addTables(b)
		addLockProtocol(b)
		const clock = addClock(b)
		const stamps = addStamps(b, clock)
		addClockGuards(b, clock)
		addImmutableGuards(b)
		addSeals(b)

		const extensionRequests: Array<AskedIndexRequest> = []
		const programs: Array<ServedProgram> = []
		const loadPrograms: Array<LoadProgram> = []
		for (const extension of new Set([
			refinedConstantsExtension,
			...options.extensions,
			storedTablesExtension
		])) {
			const contribution = unwrap(extension.contribute(b))
			appendAll(extensionRequests, contribution.indexRequests)
			appendAll(programs, contribution.programs)
			appendAll(loadPrograms, contribution.loads)
		}
		/** The judge after the extensions, whose stored derived relations' tables its upkeep writes and its captures
		 * stand on. */
		const rules = phased(phases, { name: "judge", of: [] }, () => addRules(b))
		addTruncateGuards(b)
		addCounts(b)
		const recheck = addDataStepRecheck(b, rules.checks)
		const paramDomains = addParamDomains(b, plan.paramDomains)

		const live = liveOf(options.extensions)
		const worlds = addWorlds(
			b,
			stamps,
			{ tables, domains: [...domains, ...paramDomains] },
			plan.logins,
			statedOnce(
				installedRoles(plan),
				options.extensions.flatMap((e) => e.reaches),
				"served statement"
			),
			{ calls: options.extensions.flatMap((e) => e.calls), declared },
			options.extensions.flatMap((e) => e.worldViews)
		)
		addLiveSource(b, live)
		/**
		 * Every routine the installation installs, each bound under a scope of its own over the installation's catalog
		 * (sql/bind.ts bindRoutine): what each reads, the one derivation of the requests its reads make, a judge's
		 * function's asked as its requester asks them (physical/ddl/rules.ts routineRequests), every other's as the
		 * workload's, and of the advice it is planned under. A read of a statement that reads what it reads whole, once,
		 * the data step's re-check's (physical/ddl/recheck.ts), asks none: no index stands for it alone, so its block of
		 * whole reads is bound here not at all (sql/bind.ts AskedRoutine `readsWhole`) and its routine is bound once the
		 * indexes stand (`advised`), that read sought where one of them serves it.
		 */
		const catalog = installCatalog(b)
		/** Each loaded member's load, its statements bound over the catalog and the apply's own tables (load/compile.ts),
		 * after the judge, the re-check and the stored tables its refills write. */
		const loads = compiledLoads(
			b,
			deriveSourceOf({
				checked: plan.checked,
				laws: model,
				names: plan.names,
				statements: b.graph.statements()
			}),
			catalog,
			worlds.worlds,
			loadPrograms
		)
		/** Each loaded member's open and apply, installed as the apply role's (physical/ddl/load-apply.ts), before the
		 * installation's routines are bound, so each is bound and advised as every routine is. */
		const applied = addLoadApplies(b, loads, catalog, (form, args) => applyEntryOf(b, form, args))
		/** The catalog a routine binds over: an apply's own (load-apply.ts AppliedRoutine), every other the installation's. */
		const routineCatalog = (fn: { readonly name: ObjectName }) =>
			applied.routines.get(nameKey(fn.name))?.catalog ?? catalog
		const routines = new Map(
			b.graph
				.statements()
				.flatMap((s) =>
					s.kind === "createFunction"
						? [[s, bindRoutine(s, new AdviceScope(), routineCatalog(s))] as const]
						: []
				)
		)
		const routineAsks = [...routines].flatMap(([fn, bound]) => {
			const by = rules.requesters.get(nameKey(fn.name))
			const unplanned = applied.routines.get(nameKey(fn.name))?.unplanned
			const asked = planRequests(bound.kind === "bound" ? bound.routine.plan : bound.plan).filter(
				(r) => unplanned === undefined || !unplanned.has(r.relation)
			)
			return (by === undefined ? asked : routineRequests(b, by, asked)).map(
				(request): AskedIndexRequest => ({
					request,
					askedBy: [{ kind: "routine", routine: fn.name.name }]
				})
			)
		})
		/** Each served program's requests and their paths, every read its bound statements make (write/program/served.ts
		 * ServableWrite). */
		const stored = new Set(b.indexedViews().map((v) => v.relation))
		const programAccess = programs.map((p) => {
			const asked = p.plans.flatMap(planRequests)
			return {
				login: p.login,
				program: p.program,
				desc: p.desc,
				paths: asked.map((r) => pathOf(r, stored.has(r.relation))),
				requests: asked
			}
		})
		const requests = [
			...reverseRequests(b),
			...extensionRequests,
			...routineAsks,
			...programAccess.flatMap((p) =>
				p.requests.map((request): AskedIndexRequest => ({
					request,
					askedBy: [{ kind: "program", login: p.login, program: p.program, at: programAt(p.desc) }]
				}))
			)
		]
		const {
			indexes,
			set: indexSet,
			resolve,
			serving
		} = phased(phases, { name: "indexes", of: [] }, () =>
			unwrap(planIndexes(b, keyIndexes, requests))
		)
		addTableStorage(b, borrows.writes, indexes)
		/**
		 * Each routine with its plan resolved, each read with the columns it reads, a judge's by the law's request its
		 * requester asked it as (`routineAsks`), and its advice printed of it (sql/advice.ts printAdvice); one that reads
		 * what it reads whole, once, bound over the planned indexes (sql/bind.ts bindWholeRoutine), its keyed reads landing
		 * where they were planned and its whole ones sought where an index serves them, read whole beside their filters
		 * where none does.
		 */
		const advised = new Map(
			[...routines].map(([fn, asked]) => {
				const by = rules.requesters.get(nameKey(fn.name))
				/** The request a read of the routine asks index planning for: its own, or its requester's law's. */
				const askedAs = (r: AccessIndexRequest): IndexRequest | undefined =>
					by === undefined ? r : routineRequests(b, by, [r])[0]
				/** The request a read of the routine resolves by (`askedAs`), every one of a relation an index serves. */
				const resolvedAs = (r: AccessIndexRequest): IndexRequest =>
					defined(
						askedAs(r),
						`the request of ${fn.name.name}'s read of ${r.relation}, a relation an index serves`
					)
				const bound =
					asked.kind === "bound"
						? asked.routine
						: bindWholeRoutine(fn, new AdviceScope(), catalog, (r) => {
								const request = askedAs(r)
								return request !== undefined && serving(request) !== undefined
							})
				const installed: PlanResolver = {
					index: (r, needs) => resolve.index(resolvedAs(r), needs),
					pinned: (r, needs) => resolve.pinned(resolvedAs(r), needs)
				}
				const apply = applied.routines.get(nameKey(fn.name))
				const resolved = plannedPlan(
					bound.plan,
					apply === undefined ? installed : appliedResolver(apply, installed)
				)
				return [
					fn,
					{
						fn: {
							...bound.fn,
							advice: routineAdviceUnder[settings.planAdvice](printAdvice(resolved))
						},
						reading: asked.kind === "bound" ? "keyed" : "whole",
						plan: resolved
					}
				] as const
			})
		)

		const identities = [...ownedIdentities(owned), ...model.identities, ...b.named()]
		const census = unwrap(censusOf(identities))
		const ordered = b.graph.manifest({
			roleDefaults: worlds.roleDefaults,
			publicRevokes: worlds.publicRevokes
		})
		assertCreatesOwned(ordered.objects)
		const objects = ordered.objects.map((o) => ({
			...o,
			ddl: o.ddl.map((s) =>
				s.kind === "createFunction"
					? defined(advised.get(s), `the routine ${s.name.name}, bound`).fn
					: s
			)
		}))
		const created = objects.flatMap((o) => o.ddl)
		const comments = commentsOf(created, census)
		const manifest = { ...ordered, objects, comments }
		const statements = [
			...wholeTables(created),
			...worlds.publicRevokes,
			...roleDefaultStatements(worlds.roleDefaults),
			...comments
		]
		return {
			...plan,
			settings,
			manifest,
			identified: b.graph.identities(),
			statements,
			textDomains: plan.textPlans.map((p) => p.domain),
			indexes,
			indexSet,
			relationLocks: installedLocks([
				...statements,
				...bookkeepingTables.flatMap((table) => table.object(plan.names.schema).ddl)
			]),
			resolve,
			serving,
			heapBounds: heapBoundsOf(model.theory.relations),
			keyedTables: b.keyedTables().map((k) => ({
				relation: k.relation,
				table: k.table,
				fields: k.fields,
				key: k.key
			})),
			catalog,
			routines: [...advised.values()].map((r) => ({
				fn: r.fn.name,
				reading: r.reading,
				plan: r.plan
			})),
			worlds: worlds.worlds,
			identities,
			borrows,
			live,
			ruleChecks: rules.checks,
			judge: rules.judge,
			programAccess: programAccess.map(({ desc: _desc, ...access }) => access),
			served: servedAccess({ worlds: worlds.worlds, programAccess }),
			loads,
			applyBodies: applied.bodies,
			recheck
		}
	})
