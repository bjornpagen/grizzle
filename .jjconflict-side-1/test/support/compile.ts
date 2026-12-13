import * as Result from "@bjornpagen/grizzle-text/base/result"
import { Array as Arr, Option, Record as Rec } from "effect"
import { type AdmittedQuery, admitQuery } from "#compiler/check/index.ts"
import { parameterNormalizer, positionalColumns } from "#compiler/codec/recordset.ts"
import type { CompileError } from "#compiler/core/errors.ts"
import {
	type Identity,
	identifierOf,
	identity,
	nameFaultText,
	parseSchemaName
} from "#compiler/core/identity.ts"
import { LoginName } from "#compiler/core/ids.ts"
import type { ParamId } from "#compiler/core/ids.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import type { Param } from "#compiler/core/wire.ts"
import { noClock, transactionClock } from "#compiler/ir/clock.ts"
import { type Codebook, firstCodebook } from "#compiler/ir/codes.ts"
import {
	type SchemaDesc as EngineSchemaDesc,
	levelOrder,
	type QueryDesc
} from "#compiler/ir/desc.ts"
import type { TemplateContext } from "#compiler/ir/evidence.ts"
import type { LogicalQuery, NormalFacts, ParamDecl, StatementSpec } from "#compiler/ir/products.ts"
import type { NodeOf, RelKind, RelNode } from "#compiler/ir/rel.ts"
import { evidenceCatalog } from "#compiler/laws/model/catalog.ts"
import { loweringEvidence, SharedAnalyses } from "#compiler/logical/annotate.ts"
import type { Env, LowerContext, NodeLowerer } from "#compiler/lower/conservative/context.ts"
import { lowerConservative } from "#compiler/lower/conservative/index.ts"
import {
	type ConservativeParamSlot,
	conservativeInput
} from "#compiler/lower/conservative/types.ts"
import {
	annotatedInput,
	lowerOptimized,
	type LowerOptimizedOptions,
	type OptimizedProgram,
	lowerComposed
} from "#compiler/lower/optimize/pipeline.ts"
import { catalogLowerers } from "#compiler/lower/shapes/catalog/native.ts"
import { sentStatement } from "#compiler/lower/shapes/index.ts"
import type { SentStatement, StatementParts } from "#compiler/lower/shapes/index.ts"
import { type ServedTypes, servedTypesOf } from "#compiler/physical/ddl/domains.ts"
import { namedRole } from "#compiler/physical/ddl/names.ts"
import type { Installation, InstallOptions } from "#compiler/physical/install/compile.ts"
import {
	basisOf,
	installBasis,
	type ParamSource,
	unserved
} from "#compiler/physical/install/plan.ts"
import { paramInputText } from "#test/support/wire.ts"

import {
	compileQuery,
	type NamedSchema,
	ownCheck,
	ownSchema,
	type QueryTemplate,
	querySchema,
	type SchemaChoice
} from "#compiler/program/compile.ts"
import { queryInput, parseSchemaInput, type SchemaInput } from "#compiler/program/input.ts"

import { silentPhases } from "#compiler/core/phase.ts"
import { installationOver } from "#compiler/program/install.ts"
import {
	baseArtifacts,
	type InstalledArtifacts,
	roleArtifacts,
	type SchemaArtifacts
} from "#compiler/program/schema.ts"
import { writeOptionsOf } from "#compiler/program/write-world.ts"

import { defined } from "@bjornpagen/testing/assert"
import { type InstalledWrite, writePrivileges } from "#compiler/core/certificate.ts"
import { FactTally } from "#compiler/core/text.ts"
import { resolveVariables } from "#compiler/deploy/render/variables.ts"
import { borrowFacts, installedBorrows } from "#compiler/program/isolation/borrows.ts"
import { compiledFacts, extractNames } from "#compiler/program/isolation/member-facts.ts"
import {
	compileWorkload,
	type LoginWorkloads,
	type PlannedWorkload,
	plannedWorkload,
	type WorkloadPlan
} from "#compiler/program/workload/compile.ts"
import type { BoundStatement } from "#compiler/runtime/write/bind.ts"
import type { FlightWrite } from "#compiler/runtime/write/flight.ts"
import { type Owned, own, ownRole, rostersOf } from "#compiler/schema/own.ts"
import type { ServedReach } from "#compiler/schema/reach.ts"
import {
	type Cte,
	cteColumns,
	type OperandSelect,
	type Select,
	type SqlStatement,
	ctesOfWith
} from "#compiler/sql/ast.ts"
import { col, cteRef, provedCore, select, target } from "#compiler/sql/build.ts"
import { printCommands } from "#compiler/sql/print.ts"
import { inertVisitor, visitSelect } from "#compiler/sql/transform.ts"
import type { AnySchema } from "#compiler/types/schema/schema.ts"
import type { AnyRole } from "#compiler/types/schema/world.ts"
import type { FrontendOptions } from "#compiler/write/frontend/compile.ts"
import type { CompileWriteOptions, LockPlan } from "#compiler/write/program/compile.ts"
import { sentParam, stageColumnTexts } from "#test/support/arrays.ts"
import { succeeded } from "#test/support/assert.ts"
import { type OracleTemplate, withConservative } from "#test/support/conservative.ts"
import { checkedLowering, templateLowering } from "#test/support/oracle/verify/index.ts"

/**
 * The codes a test compiles a schema's artifacts under: a fresh installation's, each roster's handles numbered by
 * position (ir/codes.ts firstCodebook over the schema's rosters), or an installation's own, which a migrated one with a
 * hole or a re-added handle needs, since codes are history and no schema alone determines them.
 */
export type TestCodes =
	| { readonly kind: "first" }
	| { readonly kind: "installed"; readonly codes: Codebook }

/** A fresh installation's codes, whatever schema they are drawn for. */
export const firstCodes: TestCodes = { kind: "first" }

/** An installation's own codes: what a test that installed or migrated the schema compiles under. */
export const installedCodes = (codes: Codebook): TestCodes => ({ kind: "installed", codes })

/**
 * A query compiled the way the runtime compiles it, for tests that compile a query directly: its schema's artifacts
 * (installed under the allocation `installation`, under the codes `codes` names, when the test installs under names
 * and codes of its own), for the context, read as rows or a page as the options state;
 * testCompile states the runtime's own for a fresh installation, and a test spreads it with what it changes. A query
 * over a role is checked against that role, as the runtime checks it. Every field is stated.
 */
export interface TestCompileOptions {
	readonly context: TemplateContext
	readonly read: "rows" | "page"
	readonly installation: Identity<"schema"> | undefined
	readonly codes: TestCodes
}

/** The names and codes a schema's artifacts are compiled under. */
type TestNaming = Pick<TestCompileOptions, "installation" | "codes">

/** The runtime's compilation of a fresh installation: the snapshot context, rows, the declared schema's own names. */
export const testCompile: TestCompileOptions = {
	context: "snapshot",
	read: "rows",
	installation: undefined,
	codes: firstCodes
}

/** The schema an input's artifacts are computed over, owned: a role's base, or the schema itself. */
const ownedOf = (input: SchemaInput): Result.Result<Owned, CompileError> => {
	switch (input.kind) {
		case "owned":
			return Result.ok(input.owned)
		case "role":
			return Result.map(ownRole(input.desc), (role) => role.base)
		case "built":
		case "desc":
			return own(input.desc)
	}
}

/** The codebook `codes` names for `input`'s schema: the installation's own, or a fresh installation's of its rosters. */
export const codebookFor = (
	input: SchemaInput,
	codes: TestCodes
): Result.Result<Codebook, CompileError> =>
	codes.kind === "installed"
		? Result.ok(codes.codes)
		: Result.map(ownedOf(input), (owned) => firstCodebook(rostersOf(owned)))

/**
 * A schema value a test hands the compiler, before it is parsed: one the schema builders made (schema(...),
 * schema.extend(...)), a role, an owned schema, or a Description. The compiler's door parses it once (program/schema.ts
 * parseSchemaInput); a parsed SchemaInput is never one, and goes to inputArtifacts.
 */
export type FixtureSchema = AnySchema | AnyRole | Owned | EngineSchemaDesc<object>

/** The front end's options as compileWrite states them for reality over `schemaValue`: every context's fact held, and the
 * keys of its views as its artifacts know them. */
export const frontendOptions = (schemaValue: FixtureSchema): FrontendOptions => {
	const artifacts = succeeded(testArtifacts(schemaValue, testCompile))
	return {
		claims: { kind: "every" },
		laws: artifacts.laws,
		views: artifacts.views,
		codes: artifacts.names.codes,
		clock: noClock,
		source: transactionClock
	}
}

/**
 * The artifacts of `schema`, parsed once as the runtime parses it (parseSchemaInput), under the test's naming
 * (inputArtifacts).
 */
export const testArtifacts = (
	schema: FixtureSchema,
	naming: TestNaming
): Result.Result<SchemaArtifacts, CompileError> =>
	Result.flatMap(parseSchemaInput(schema), (input) => inputArtifacts(input, naming))

/**
 * The artifacts of a parsed schema input under `naming`: its declared levels' own schemas, or every level renamed under
 * the allocation `naming.installation` names (allocatedDesc), as the real-install harness installs it.
 */
export const inputArtifacts = (
	input: SchemaInput,
	naming: TestNaming
): Result.Result<SchemaArtifacts, CompileError> =>
	Result.flatMap(codebookFor(input, naming.codes), (codes) =>
		naming.installation === undefined
			? servedArtifacts(input, codes)
			: allocatedArtifacts(input, identifierOf(naming.installation), codes, unserved, fixtureReach)
	)

/**
 * The artifacts of a parsed schema input under its declared levels' own names and `codes`, storing every derived
 * relation that can be stored (fixtureReach), as schemaArtifacts plans them otherwise.
 */
const servedArtifacts = (
	input: SchemaInput,
	codes: Codebook
): Result.Result<SchemaArtifacts, CompileError> => {
	const over = (owned: Owned) =>
		Result.flatMap(installBasis(owned, codes, fixtureReach(owned)), (basis) =>
			baseArtifacts(basis, unserved, "pinned")
		)
	switch (input.kind) {
		case "role":
			return Result.flatMap(input.level.owned(), (role) =>
				Result.flatMap(over(role.base), (base) =>
					Result.flatMap(namedRole(role, base.names.levelSchemas), (named) =>
						roleArtifacts(named, base)
					)
				)
			)
		case "built":
			return Result.flatMap(input.content.owned(), over)
		case "owned":
			return over(input.owned)
		case "desc":
			return Result.flatMap(own(input.desc), over)
	}
}

/**
 * The artifacts of a parsed schema input as the installation `installation` installs it: every level renamed under its
 * allocation, under its codes, their programs' parameters cast to the types it installs (ParamSource `recorded`,
 * Installation.installedParams, what its snapshot.json records), so a program compiled over them casts a parameter
 * only to a type the installation installs or is refused as UninstalledDomain where it compiles. What a harness that
 * runs what it compiles reads (InstalledArtifacts), as a served compile under the installation's snapshot does.
 */
export const installedArtifacts = (
	input: SchemaInput,
	installation: Installation
): Result.Result<InstalledArtifacts, CompileError> =>
	allocatedArtifacts(
		input,
		identifierOf(installation.names.installation),
		installation.names.codes,
		{
			kind: "recorded",
			installed: installation.installedParams
		},
		() => ({ kind: "recorded", stored: installation.checked.storedForms, imports: new Set() })
	)

/**
 * The artifacts of `input` with every level of its schema, a role's base among them, renamed under `allocated`, their
 * programs' parameters cast to the types `params` gives (physical/install/plan.ts ParamSource), storing what `reach`
 * gives each owned level (schema/reach.ts ServedReach): an installation's own, recorded, or every derived relation's.
 */
const allocatedArtifacts = <S extends ParamSource>(
	input: SchemaInput,
	allocated: string,
	codes: Codebook,
	params: S,
	reach: (owned: Owned) => ServedReach
): Result.Result<SchemaArtifacts<S>, CompileError> => {
	const over = (owned: Owned) =>
		Result.flatMap(installBasis(owned, codes, reach(owned)), (basis) =>
			baseArtifacts(basis, params, "pinned")
		)
	return input.kind === "role"
		? Result.flatMap(
				ownRole({ ...input.desc, base: allocatedDesc(input.desc.base, allocated) }),
				(role) =>
					Result.flatMap(over(role.base), (base) =>
						Result.flatMap(namedRole(role, base.names.levelSchemas), (named) =>
							roleArtifacts(named, base)
						)
					)
			)
		: Result.flatMap(own(allocatedDesc(input.desc, allocated)), over)
}

/**
 * The reach of programs that read every derived relation of `owned` and import `imports` (schema/reach.ts ServedReach
 * `programs`): what a test whose subject is the engine's admission of stored relations states, so each relation that can
 * be stored is, where a test of an installation states its logins' programs instead (servedReachOf).
 */
export const everyDerivedServed = (owned: Owned, imports: ReadonlySet<QueryDesc>): ServedReach => ({
	kind: "programs",
	derived: new Set(
		Arr.flatMap(Rec.values(owned.relations), (r) => (r.kind === "derived" ? [r.name] : []))
	),
	imports
})

/**
 * What a fixture that states no login serves: every derived relation of `owned`, importing nothing (everyDerivedServed),
 * so each relation that can be stored is, as a fixture whose subject is a stored relation reads it. A fixture whose
 * subject is what its logins' programs keep stored states them instead (test/support/serving.ts).
 */
export const fixtureReach = (owned: Owned): ServedReach => everyDerivedServed(owned, new Set())

/**
 * The installation of `owned` under `options` storing what a fixture that states no login serves (fixtureReach): over
 * the basis that reach gives (physical/install/plan.ts installBasis), as generate compiles one over its logins' reach.
 */
export const fixtureInstallation = (
	owned: Owned,
	options: InstallOptions
): Result.Result<Installation, CompileError> =>
	Result.flatMap(installBasis(owned, options.codes, fixtureReach(owned)), (basis) =>
		installationOver(basis, options, silentPhases)
	)

/**
 * The declared name the level at `depth` of a schema takes under the allocation `allocated`, the substrate's unique name
 * for one installation, the root at depth 0: the root's is the allocation itself, and each level above it is the
 * allocation and its depth, so every level's PostgreSQL schema, and every role over it, is the allocation's alone. A test
 * that rebuilds a level to open it rebuilds it under this name.
 */
export const levelNameAt = (allocated: string, depth: number): string =>
	depth === 0 ? allocated : `${allocated}_${depth}`

/**
 * A description with every level declared under its allocated name (levelNameAt), each by its place in the
 * description's level order (ir/desc.ts levelOrder), each once.
 */
export const allocatedDesc = (desc: EngineSchemaDesc, allocated: string): EngineSchemaDesc => {
	const order = levelOrder(desc)
	const places = new Map(Arr.map(order, (level, i) => [level.name, i] as const))
	const done = new Map<string, EngineSchemaDesc>()
	const allocate = (level: EngineSchemaDesc): EngineSchemaDesc =>
		done.getOrInsertComputed(level.name, () => ({
			...level,
			name: levelNameAt(allocated, defined(places.get(level.name), "a level's place")),
			bases: Arr.map(level.bases, allocate)
		}))
	return allocate(desc)
}

/**
 * The PostgreSQL schemas of `levels` allocated under `installation`, the root's first: the root's is the allocation,
 * each level above it the allocation and its depth (levelNameAt).
 */
export const allocatedLevels = (
	installation: Identity<"schema">,
	levels: Arr.NonEmptyReadonlyArray<unknown>
): Arr.NonEmptyReadonlyArray<Identity<"schema">> =>
	Arr.map(levels, (_, depth) => {
		if (depth === 0) {
			return installation
		}
		const name = parseSchemaName(`${identifierOf(installation)}_${depth}`)
		if (!name.ok) {
			throw new Error(
				`the allocated level name of ${installation.display} at ${depth}: ${nameFaultText(name.error)}`
			)
		}
		return identity.schema(name.value)
	})

/**
 * A schema value parsed as the compiler's entry points take it, a test's fixture schema among them; a value that does
 * not parse fails the test.
 */
export const schemaInputOf = (schema: FixtureSchema): SchemaInput => {
	const parsed = parseSchemaInput(schema)
	if (!parsed.ok) {
		throw new Error(`a schema value: ${parsed.error.message}`)
	}
	return parsed.value
}

/**
 * The template of `query` over `schema` (querySchema: undefined is the query's own schema), the schema parsed here as
 * the compiler's boundary parses a caller's, against the artifacts of the schema it reads, computed for this query.
 */
export const compileTemplate = (
	query: unknown,
	schema: FixtureSchema | undefined,
	options: TestCompileOptions
): Result.Result<OracleTemplate, CompileError> =>
	Result.flatMap(parsedSchema(schema), (input) => compileInputTemplate(query, input, options))

/**
 * The template of `query` over the schema `named` names (querySchema: `own` is the query's own schema), as compileTemplate
 * compiles it: for a schema value a test parsed at its own boundary, a value the compiler's door may refuse.
 */
export const compileInputTemplate = (
	query: unknown,
	named: NamedSchema,
	options: TestCompileOptions
): Result.Result<OracleTemplate, CompileError> =>
	Result.flatMap(inputChoice(query, named), (choice) =>
		Result.flatMap(inputArtifacts(choice.schema, options), (artifacts) =>
			templateOver(choice.source, artifacts, options)
		)
	)

/** A fixture schema parsed once at the compiler's door and named, or none for a query read over its own. */
const parsedSchema = (
	schema: FixtureSchema | undefined
): Result.Result<NamedSchema, CompileError> =>
	schema === undefined
		? Result.ok(ownSchema)
		: Result.map(parseSchemaInput(schema), (parsed): NamedSchema => ({
				kind: "named",
				schema: parsed
			}))

/**
 * The template of `query` over `schema`, as compileTemplate compiles it, against `artifacts`: the artifacts of the
 * schema it reads (testArtifacts under `options`), which a caller compiling many queries over one fixture schema
 * computes once, as a named value, and passes to each.
 */
export const compileTemplateOver = (
	query: unknown,
	schema: FixtureSchema | undefined,
	artifacts: SchemaArtifacts,
	options: TestCompileOptions
): Result.Result<OracleTemplate, CompileError> =>
	Result.flatMap(templateChoice(query, schema), (choice) =>
		templateOver(choice.source, artifacts, options)
	)

/** The query's level choice (querySchema), `schema` parsed as the compiler's boundary parses a caller's. */
const templateChoice = (
	query: unknown,
	schema: FixtureSchema | undefined
): Result.Result<SchemaChoice, CompileError> =>
	Result.flatMap(parsedSchema(schema), (input) => inputChoice(query, input))

/** The query's level choice (querySchema) over the schema `named` names (`own`: the query's own). */
const inputChoice = (
	query: unknown,
	named: NamedSchema
): Result.Result<SchemaChoice, CompileError> =>
	Result.flatMap(queryInput(query), (parsed) => querySchema(parsed, named))

/** A query's template against the artifacts of the schema it reads, its lowering checked. */
const templateOver = (
	source: Parameters<typeof compileQuery>[0],
	artifacts: SchemaArtifacts,
	options: TestCompileOptions
): Result.Result<OracleTemplate, CompileError> => {
	const template = Result.flatMap(
		compileQuery(
			source,
			{
				context: options.context,
				artifacts,
				read: options.read,
				clock: noClock,
				source: transactionClock
			},
			ownCheck
		),
		(compiled) => withConservative(compiled, artifacts.reads)
	)
	if (!template.ok) {
		return template
	}
	checkedLowering(templateLowering(template.value, options.context, evidenceCatalog(artifacts)))
	return template
}

/**
 * The options a write compiles under over `artifacts`, as the workload planner builds them (program/write-world.ts
 * writeOptionsOf): the world they are the artifacts of, reality or a role's, its installed names written and read and
 * the catalog they serve, every context's fact held, the derived relations' keys, its clocked readings the
 * transaction's, its flight proved over an installation every relation of which some role may write by every privilege
 * (writeLocks) (write/program/compile.ts CompileWriteOptions).
 */
export const writeOver = (artifacts: SchemaArtifacts): CompileWriteOptions => ({
	...writeOptionsOf(artifacts, { kind: "every" }, noClock, transactionClock),
	locks: writeLocks(artifacts)
})

/**
 * The lock plan a test's write compiles under over `artifacts` (write/program/compile.ts LockPlan): the borrow facts of
 * an installation every stored relation of which some role may insert, update and delete by direct SQL
 * (core/certificate.ts WrittenBy `direct`), the most any installation's roles may write, so a write proves every borrow
 * any installation of its schema would make it take (locksOver).
 */
export const writeLocks = (artifacts: SchemaArtifacts): LockPlan =>
	locksOver(
		artifacts,
		Arr.flatMap(Rec.values(artifacts.owned.relations), (r) =>
			r.kind === "relation"
				? [
						{
							relation: r.name,
							privileges: writePrivileges,
							by: { kind: "direct" as const, roles: ["(a test's writer)"] as const }
						}
					]
				: []
		)
	)

/**
 * The lock plan a write compiles under over `artifacts` in an installation whose roles may write `writes`
 * (write/program/compile.ts LockPlan): its borrow facts (program/isolation/borrows.ts installedBorrows), as a served
 * compile proves its members over the writes its snapshot records (adapter/served/compile.ts), and its facts read back
 * by the artifacts' names (member-facts.ts extractNames).
 */
export const locksOver = (
	artifacts: SchemaArtifacts,
	writes: ReadonlyArray<InstalledWrite>
): LockPlan => {
	const names = extractNames(artifacts)
	if (!names.ok) {
		throw new Error(`the names of the artifacts' installation: ${names.error.message}`)
	}
	return {
		installation: installedBorrows(borrowFacts(artifacts), writes),
		facts: (artifact) => compiledFacts("(a test's write)", artifact, names.value)
	}
}

/**
 * One login's workloads as a test gives them: the login's name and its workloads, each a workload value
 * (program/workload/value.ts) or a WorkloadDesc over the schema the test names, parsed where the plan is given them
 * (program/workload/compile.ts plannedWorkload).
 */
interface TestLoginWorkloads {
	readonly login: string
	readonly workloads: ReadonlyArray<unknown>
}

/**
 * Logins' workloads planned the way the generator plans them, over `schema`, against its artifacts under the test's
 * naming, with no world's write filter to plan: a fixture's worlds are full roles, whose filters are true.
 */
export const compileTestWorkload = (
	logins: ReadonlyArray<TestLoginWorkloads>,
	schema: FixtureSchema,
	naming: TestNaming
): Result.Result<WorkloadPlan, CompileError> =>
	Result.flatMap(parseSchemaInput(schema), (input) => compileInputWorkload(logins, input, naming))

/**
 * Logins' workloads planned over the parsed schema input `input` (compileTestWorkload): for a schema value a test
 * parsed at its own boundary, a value the compiler's door may refuse.
 */
export const compileInputWorkload = (
	logins: ReadonlyArray<TestLoginWorkloads>,
	input: SchemaInput,
	naming: TestNaming
): Result.Result<WorkloadPlan, CompileError> =>
	Result.flatMap(plannedLogins(logins, input), (planned) =>
		Result.flatMap(inputArtifacts(input, naming), (artifacts) =>
			Result.mapError(compileWorkload(planned, input, { artifacts }), (r) => r.error)
		)
	)

/** Each login's workloads parsed over `schema` (plannedWorkload), or the first refusal. */
const plannedLogins = (
	logins: ReadonlyArray<TestLoginWorkloads>,
	schema: SchemaInput
): Result.Result<ReadonlyArray<LoginWorkloads>, CompileError> => {
	const out: Array<LoginWorkloads> = []
	for (const { login, workloads } of logins) {
		const planned: Array<PlannedWorkload> = []
		for (const w of workloads) {
			const parsed = plannedWorkload(w, schema)
			if (!parsed.ok) {
				return parsed
			}
			planned.push(parsed.value)
		}
		out.push({ login: LoginName(login), workloads: planned })
	}
	return Result.ok(out)
}

/**
 * The types the declared parameters `params` of the one program `program` cast them to (physical/ddl/domains.ts
 * servedTypesOf, over the parameters alone): each pattern parameter's own pattern domain and each domain outside the
 * base, what an oracle case's login states beside its workload (oracle/install/drafted.ts oraclePlanUnder).
 */
export const declaredTypes = (program: string, params: ReadonlyArray<ParamDecl>): ServedTypes =>
	servedTypesOf(program, params, [])

/**
 * The artifacts of the installation that serves the one program `program`, whose declared parameters are `params`, over
 * `artifacts`' law model and codes: planned as generate plans the installation of a workload (physical/install/plan.ts
 * ParamSource `planned`), with the types those parameters cast to (declaredTypes) and nothing else of a workload, so a
 * write compiled over them (program/write-world.ts writeOptionsOf) names only a pattern domain or domain the
 * installation installs, and the catalog stays the bare migration's otherwise.
 */
export const servingArtifacts = (
	artifacts: SchemaArtifacts,
	program: string,
	params: ReadonlyArray<ParamDecl>
): Result.Result<SchemaArtifacts, CompileError> =>
	Result.flatMap(basisOf(artifacts.laws, artifacts.names.codes), (basis) =>
		baseArtifacts(basis, { kind: "planned", types: declaredTypes(program, params) }, "pinned")
	)

/**
 * A generated query, which no checker handed over, admitted as the optimized lowering takes it (check/index.ts
 * admitQuery): a case the admission rule refuses is refused here, as the checker refuses its description.
 */
export const admitGenerated = (query: LogicalQuery): Result.Result<AdmittedQuery, CompileError> =>
	admitQuery(query, SourceLoc("generated query", []))

/**
 * The optimized program of a query, admitted (`admitGenerated`) and lowered as a query template (program/compile.ts) or a
 * derived relation's definition (physical/derived/definition.ts) lowers it, and checked against the kernel's verification of a lowering
 * (oracle/verify checkedLowering): aligned with the conservative program the same names lower.
 */
export const lowerAligned = (
	query: LogicalQuery,
	kind: "query" | "derivedDefinition",
	options: Omit<LowerOptimizedOptions, "subject">
): Result.Result<OptimizedProgram, CompileError> =>
	Result.flatMap(
		lowerConservative(conservativeInput(query), {
			names: options.names,
			params: query.params,
			subject: { kind: "query" }
		}),
		(conservative) =>
			Result.map(
				Result.flatMap(admitGenerated(query), (q) =>
					Result.flatMap(
						annotatedInput(
							q,
							new SharedAnalyses(loweringEvidence(options.context, options.catalog), () => true)
						),
						(input) =>
							kind === "query"
								? lowerOptimized(input, { ...options, subject: { kind } })
								: Result.map(
										lowerComposed(input, { ...options, subject: { kind } }),
										(composed): OptimizedProgram => ({
											...composed,
											statement: sentStatement(composed.statement, options.binding)
										})
									)
					)
				),
				(optimized) => {
					checkedLowering({
						optimized,
						alignment: { kind: "aligned", conservative },
						context: options.context,
						catalog: options.catalog
					})
					return optimized
				}
			)
	)

/**
 * What a statement's relation placeholders are normalized under (paramTexts): the declared parameters of the template or
 * write program it belongs to, and the codes that template was compiled under.
 */
interface TemplateDeclarations {
	readonly params: ReadonlyArray<ParamDecl>
	readonly codes: Codebook
}

/**
 * The declarations of `template`, compiled from `query` over `schema` (undefined: the query's own) under `naming`
 * (compileTemplate): its declared parameters, and the codebook its schema's artifacts were compiled under.
 */
export const declaredOf = (
	template: QueryTemplate,
	query: unknown,
	schema: FixtureSchema | undefined,
	naming: TestNaming
): TemplateDeclarations => {
	const codes = Result.flatMap(parsedSchema(schema), (parsed) =>
		Result.flatMap(queryInput(query), (input) =>
			Result.flatMap(querySchema(input, parsed), (choice) =>
				codebookFor(choice.schema, naming.codes)
			)
		)
	)
	if (!codes.ok) {
		throw new Error(`the codes of a compiled template: ${codes.error.message}`)
	}
	return { params: template.params, codes: codes.value }
}

/** Whether a value is iterated by the runtime iteration protocol: an object with an iterator method. */
const isIterable = (value: unknown): value is Iterable<unknown> =>
	typeof value === "object" &&
	value !== null &&
	Symbol.iterator in value &&
	typeof value[Symbol.iterator] === "function"

/**
 * The placeholders of a query statement's spec, each as its statement binds it, a text or a binary parameter
 * (core/wire.ts Param), from the caller's parameter values by declared name, each encoded by the spec's own encoder;
 * every placeholder of a query statement is a declared parameter. A relation parameter's input is normalized once,
 * under its declared heading (codec/recordset.ts parameterNormalizer), as an execution normalizes it, and each of its
 * placeholders writes its own array of that one set: a text or bytes column's as a binary array.
 */
export const paramValues = (
	spec: Pick<StatementSpec, "paramSlots">,
	params: Readonly<Record<string, unknown>>,
	declared: TemplateDeclarations
): ReadonlyArray<string | Param> => {
	const normalized = new Map<ParamId, NormalFacts>()
	/** The relation parameter `param`'s input, normalized the first time a placeholder asks for it. */
	const relationInput = (param: ParamId): NormalFacts => {
		const known = normalized.get(param)
		if (known !== undefined) {
			return known
		}
		const decl = Option.getOrUndefined(
			Arr.findFirst(declared.params, (d) => d.id === param && d.kind === "relation")
		)
		if (decl?.kind !== "relation") {
			throw new Error(`encode ${param}: no relation parameter of that name is declared`)
		}
		const value = params[decl.name]
		if (!isIterable(value)) {
			throw new Error(`encode ${param}: a relation parameter's input is an iterable of facts`)
		}
		const normal = parameterNormalizer({
			relation: decl.name,
			slot: { kind: "slot", name: decl.name },
			columns: positionalColumns(decl.heading),
			codes: declared.codes
		})(value, new FactTally())
		if (!normal.ok) {
			throw new Error(`encode ${param}: ${normal.error._tag}`)
		}
		normalized.set(param, normal.value)
		return normal.value
	}
	return Arr.map(spec.paramSlots, (slot): string | Param => {
		switch (slot.kind) {
			case "scalar": {
				const encoded = slot.encode(params[slot.param])
				if (!encoded.ok) {
					throw new Error(`encode ${slot.param}: ${encoded.error.message}`)
				}
				return encoded.value
			}
			case "relation": {
				return sentParam(slot.encode(relationInput(slot.param), slot.part))
			}
			case "member":
			case "nestedRows":
			case "admission":
			case "page":
			case "lock":
				throw new Error(
					`a query statement's placeholder is a declared parameter, not a ${slot.kind} placeholder`
				)
		}
	})
}

/**
 * The placeholder texts of a query statement's spec (paramValues), for a test that sends every placeholder as text,
 * EXPLAIN EXECUTE's arguments among them: a bytes or text column's array, which its statement binds in binary, as the
 * array literal PostgreSQL's input function reads into the same array (wire.ts paramInputText).
 */
export const paramTexts = (
	spec: Pick<StatementSpec, "paramSlots">,
	params: Readonly<Record<string, unknown>>,
	declared: TemplateDeclarations
): ReadonlyArray<string> =>
	Arr.map(paramValues(spec, params, declared), (param) =>
		typeof param === "string" ? param : paramInputText(param)
	)

/**
 * Statements as `grizzle generate` drafts them and `grizzle migrate` sends them: each printed as its commands
 * (sql/print.ts printCommands), one PostgreSQL command each, as migrate splits a file where the scanner ends each
 * (deploy/render/markers.ts splitStatements), so a statement behind the database lock is two; each role of the
 * installation named by its variable and the database by DBNAME (deploy/render/variables.ts). A drafted script is no
 * list of texts, so no harness path sends it as it is: filledSql is the one way from it to PostgreSQL, one command a
 * message, and its statements are read only to compare texts.
 */
export interface DraftedScript {
	readonly statements: ReadonlyArray<string>
}

/** `statements` printed as `grizzle generate` drafts them, each as its commands (DraftedScript). */
const drafted = (statements: ReadonlyArray<SqlStatement>): DraftedScript => ({
	statements: Arr.flatMap(statements, (statement) => printCommands(statement))
})

/** An installation's script as `grizzle generate` drafts it, in install order (drafted). */
export const draftedSql = (installation: Installation): DraftedScript =>
	drafted(installation.statements)

/**
 * A drafted script as `grizzle migrate` sends it into `database`: each statement's variables filled through the
 * product's one door (deploy/render/variables.ts resolveVariables) under the stems role space, every harness
 * installation's. A drafted statement whose variables do not fill is a defect.
 */
export const filledSql = (script: DraftedScript, database: string): ReadonlyArray<string> =>
	Arr.map(script.statements, (statement) => {
		const filled = resolveVariables(statement, { database, roles: { kind: "stems" } })
		if (!filled.ok) {
			throw new Error(`a drafted statement's variable does not fill: ${filled.error.kind}`)
		}
		return filled.value
	})

/** `statements` printed as `grizzle generate` drafts them and filled as `grizzle migrate` sends them into `database`. */
export const filledStatements = (
	statements: ReadonlyArray<SqlStatement>,
	database: string
): ReadonlyArray<string> => filledSql(drafted(statements), database)

/** An installation's script as `grizzle migrate` sends it into `database` (draftedSql, filledSql). */
export const installationSql = (
	installation: Installation,
	database: string
): ReadonlyArray<string> => filledSql(draftedSql(installation), database)

/** The catalog kind table's entry at a node's kind, which the table's mapped type gives that kind's node. */
const catalogLowerer = <K extends RelKind>(
	node: NodeOf<K>,
	cx: LowerContext,
	env: Env
): OperandSelect => {
	const lower: NodeLowerer<K> = catalogLowerers[node.kind]
	return lower(node, cx, env)
}

/**
 * The catalog lowering as one dispatch (lower/shapes/catalog/native.ts catalogLowerers): a node to its kind's plug-in
 * of the conservative table with the catalog's native targets in place of its refusals of the internal kinds.
 */
export const catalogDispatch = (node: RelNode, cx: LowerContext, env: Env): OperandSelect =>
	catalogLowerer(node, cx, env)

/**
 * The items a stratum's family additions statement reads of column `part` of a relation's nested rows
 * (write/family/nesting.ts sentLayout), as the call's COPY of their stage streams them (`flight`'s stage that column fills,
 * write/program/stages.ts), copied before the first statement of `sent` that reads it: the rows, in the order the walk
 * filled them.
 */
export const nestedRowsColumn = (
	flight: FlightWrite,
	sent: ReadonlyArray<BoundStatement>,
	relation: string,
	part: number
): ReadonlyArray<string> => {
	for (const stage of flight.stages.values()) {
		const at = Arr.findFirstIndex(
			stage.fills,
			(fill) => fill.kind === "nestedRows" && fill.relation === relation && fill.part === part
		)
		if (Option.isNone(at)) {
			continue
		}
		for (const s of sent) {
			const step = Arr.findFirst(succeeded(s.stages()), (one) => one.stage === stage.texts)
			if (Option.isSome(step)) {
				return stageColumnTexts(step.value, at.value)
			}
		}
	}
	throw new Error(`no statement carries ${relation}'s nested rows`)
}

/** A program's one statement as the tests read it: its AST, and how its rows divide into parts. */
interface ProgramStatement {
	readonly parts: StatementParts<ConservativeParamSlot>
	readonly statement: SentStatement<ConservativeParamSlot>
}

/**
 * The statement ASTs an optimized program shows a reader: its one part's statement as the lowering built it, before
 * its executable form casts its outputs to text; or its one statement of tagged parts (shapes/index.ts StatementParts).
 */
export const programAsts = (program: ProgramStatement): Arr.NonEmptyReadonlyArray<Select> =>
	program.parts.kind === "one" ? [program.parts.delivered.ast] : [program.statement.ast]

/**
 * The CTE of a statement of tagged parts that part `tag`'s arm reads (lower/parts.ts taggedParts): the part's
 * executable query, under the name and columns its arm reads.
 */
const partCte = (statement: Select, tag: number): Cte => {
	const arms = statement.body.kind === "setOp" ? statement.body.arms : [statement.body]
	const arm = arms[tag]
	const from = arm?.kind === "core" ? arm.from[0] : undefined
	const cte =
		from?.kind === "cte"
			? Arr.findFirst(ctesOfWith(statement.with), (c) => c.name === from.name)
			: Option.none()
	if (Option.isNone(cte)) {
		throw new Error(`the CTE the arm of part ${tag} reads`)
	}
	return cte.value
}

/**
 * The query each part of a program computes, by its tag: its one part as lowered; or, of a statement of tagged parts,
 * the CTE its tag's arm reads (partCte), the part's executable query, which may read the statement's other CTEs, the
 * queries its parts share.
 */
export const partQueries = (program: ProgramStatement): ReadonlyArray<OperandSelect> => {
	const parts = program.parts
	if (parts.kind === "one") {
		return [parts.delivered.ast]
	}
	return Arr.map(parts.parts, (_, tag) => {
		const query = partCte(program.statement.ast, tag).query
		if (query.kind !== "select") {
			throw new Error(`a query as part ${tag}'s CTE`)
		}
		return query
	})
}

/**
 * Each part of a program as a statement of its own, by its tag, as the shape readers read one: its one part as lowered;
 * or, of a statement of tagged parts, every row of the CTE its tag's arm reads (partCte) under that CTE alone, its reads
 * of the statement's other CTEs left as they are: a shape to read, never a statement to send.
 */
export const partSelects = (program: ProgramStatement): ReadonlyArray<Select> => {
	const parts = program.parts
	if (parts.kind === "one") {
		return [parts.delivered.ast]
	}
	return Arr.map(parts.parts, (_, tag) => {
		const cte = partCte(program.statement.ast, tag)
		return {
			...select(
				provedCore(
					"keyed",
					Arr.map(cteColumns(cte), (c) => target(col(cte.name, c))),
					[cteRef(cte.name)],
					[]
				)
			),
			with: { kind: "ctes", recursive: false, ctes: [cte] }
		}
	})
}

/**
 * The queries part `tag` of a program computes: its own (partQueries), and each CTE of its statement it reads, by name,
 * and those they read in turn, the rows a statement of tagged parts holds once for several of its parts.
 */
const partReads = (program: ProgramStatement, tag: number): ReadonlyArray<OperandSelect> => {
	const own = partQueries(program)[tag]
	if (own === undefined) {
		throw new Error(`the query of part ${tag}`)
	}
	const ctes = new Map(
		Arr.flatMap(ctesOfWith(program.statement.ast.with), (cte) =>
			cte.query.kind === "select" ? [[cte.name, cte.query] as const] : []
		)
	)
	const seen = new Set<string>()
	const out: Array<OperandSelect> = [own]
	const visit = (q: OperandSelect): void => {
		visitSelect(q, {
			...inertVisitor,
			fromItem: (item) => {
				if (item.kind !== "cte" || seen.has(item.name)) {
					return
				}
				seen.add(item.name)
				const read = ctes.get(item.name)
				if (read !== undefined) {
					out.push(read)
					visit(read)
				}
			}
		})
	}
	visit(own)
	return out
}

/**
 * Whether part `tag` of a program holds a WITH RECURSIVE at any depth of the queries it computes (partReads): the
 * lowering nests a recursion's WITH RECURSIVE inside a derived table under any consumer node, so a query's top level
 * alone does not show it, and a statement of tagged parts holds the rows several parts read as one CTE of its own.
 */
export const partRecursive = (program: ProgramStatement, tag: number): boolean => {
	let recursive = false
	for (const query of partReads(program, tag)) {
		visitSelect(query, {
			...inertVisitor,
			with: (w) => {
				recursive ||= w.recursive
			}
		})
	}
	return recursive
}

/**
 * The statement delivering only part `tag`'s rows of a program, its placeholders the program's: the program's
 * statement itself where it has one part; otherwise its WITH, and every row of the CTE the part's arm reads (partCte),
 * so PostgreSQL computes the part and the CTEs it reads alone.
 */
export const partStatement = (program: ProgramStatement, tag: number): Select => {
	const ast = program.statement.ast
	if (program.parts.kind === "one") {
		return ast
	}
	const cte = partCte(ast, tag)
	return {
		...select(
			provedCore(
				"keyed",
				Arr.map(cteColumns(cte), (c) => target(col(cte.name, c))),
				[cteRef(cte.name)],
				[]
			)
		),
		with: ast.with
	}
}
