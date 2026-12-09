import {
	type DefectLog,
	defect,
	defectsKept,
	defined
} from "@bjornpagen/grizzle-text/base/invariant"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import type { BorrowInstallation } from "#compiler/analysis/isolation/borrows.ts"
import type { CheckedSchema } from "#compiler/analysis/schema.ts"
import type { RowDecoder } from "#compiler/core/decoder.ts"
import { type CompileError, malformedDescription } from "#compiler/core/errors.ts"
import type { LoginName, RoleName } from "#compiler/core/ids.ts"
import type { SchemaFingerprint } from "#compiler/core/ids.ts"
import { once } from "#compiler/core/lazy.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import { type Phases, phased } from "#compiler/core/phase.ts"
import type { ClockBinding, ClockSource } from "#compiler/ir/clock.ts"
import type { NamedLogin, NamedRole } from "#compiler/physical/ddl/names.ts"
import type { ParamSource } from "#compiler/physical/install/plan.ts"
import { levelSchema, type ParsedRole, parseOver } from "#compiler/program/input.ts"
import type { ExtractNames } from "#compiler/program/isolation/extract.ts"
import { compiledFacts, extractNames } from "#compiler/program/isolation/member-facts.ts"
import {
	type RealityArtifacts,
	type RoleArtifacts,
	roleArtifacts,
	type SchemaArtifacts
} from "#compiler/program/schema.ts"
import type { PlannedFrontends } from "#compiler/program/workload/planned.ts"
import { loginRole, programsOn } from "#compiler/program/workload/roles.ts"
import type { ParsedWorkload, WorkloadProgram } from "#compiler/program/workload/value.ts"
import { writeOptionsOf } from "#compiler/program/write-world.ts"
import { parseChangeSet, type ParsedChangeSet } from "#compiler/write/changeset/value.ts"
import type { WriteFrontend } from "#compiler/write/frontend/compile.ts"
import { fillContexts } from "#compiler/write/frontend/entry.ts"
import type { WriteNames } from "#compiler/write/insert/statement.ts"
import {
	type CompiledWrite,
	type LockPlan,
	type PreparedWrite,
	type PrepareWriteOptions,
	prepareWrite,
	preparedWrite
} from "#compiler/write/program/compile.ts"
import { type ServableWrite, servableWrite } from "#compiler/write/program/served.ts"

/**
 * A ChangeSet compiled for a role: its write program as it compiled, the value parsed whole, the parameters its member
 * binds to the database's clock, the fingerprint of the schema it compiled against and the installed names it read,
 * and where the types its parameters are cast to come from, its artifacts' ParamSource `S` (program/schema.ts
 * SchemaArtifacts `params`), which only an InstalledSource lets run. What a served file projects of it
 * (served/project.ts), and what the shell's runtime entry is built over.
 */
export interface ChangeEntry<S extends ParamSource = ParamSource> extends PreparedEntry<S> {
	readonly compiled: CompiledWrite
}

/** A ChangeSet prepared for a role: what its entry is compiled from (ChangeEntry), its write prepared once
 * (write/program/compile.ts PreparedWrite). */
interface PreparedEntry<S extends ParamSource> {
	readonly params: S
	/** The write its entry compiles from, made once (write/program/compile.ts prepareWrite). */
	readonly prepared: PreparedWrite
	readonly change: ParsedChangeSet
	readonly clock: ClockBinding
	/** Where its readings of the clock count from (write/program/compile.ts CompileWriteOptions `source`). */
	readonly source: ClockSource
	readonly schema: SchemaFingerprint
	readonly names: WriteNames
}

/**
 * A workload ChangeSet's variants, one entry `E` for each set of its fill contexts that may hold a fact, since a write
 * into a query entry compiles for the contexts a Db's claims hold (write/frontend/entry.ts): one entry with the
 * ChangeSet's reads decoder, or a split on one context into the variants for a Db holding a fact of it and one lacking
 * it. Each entry is compiled (ChangeEntry, CompiledVariants), or as a served file reads it (ServableEntry,
 * ServableVariants).
 */
export type Variants<E> =
	| { readonly kind: "form"; readonly entry: E; readonly decoder: RowDecoder<unknown> }
	| {
			readonly kind: "split"
			readonly context: string
			readonly holding: Variants<E>
			readonly lacking: Variants<E>
	  }

/** A workload ChangeSet compiled for each set of its fill contexts that may hold a fact (Variants, ChangeEntry). */
export type CompiledVariants<S extends ParamSource = ParamSource> = Variants<ChangeEntry<S>>

/** `variants` with each entry `f`'s of it, in the same splits. */
const variantsMap = <A, B>(variants: Variants<A>, f: (entry: A) => B): Variants<B> =>
	variants.kind === "form"
		? Object.freeze({ kind: "form", entry: f(variants.entry), decoder: variants.decoder })
		: Object.freeze({
				kind: "split",
				context: variants.context,
				holding: variantsMap(variants.holding, f),
				lacking: variantsMap(variants.lacking, f)
			})

/**
 * A first compile's members a compile keeps (program/isolation/borrows.ts regroupedChanges): a ChangeSet's variants by
 * its login's, its role's and its own name, as an earlier compile of the login made them, where that compile's proof
 * is the one this compile would make; none for every other, which this compile makes.
 */
export type KeptMembers<E> = (
	login: LoginName,
	role: RoleName,
	program: string
) => Variants<E> | undefined

/** A login's members a compile keeps (KeptMembers), by its role's name and the ChangeSet's. */
export type RoleKept<E> = (role: RoleName, program: string) => Variants<E> | undefined

/** No member kept: every member compiles. */
export const noneKept = <E>(): Variants<E> | undefined => undefined

/** The entries of `variants`, every form of its splits, holding side first. */
export const variantsEntries = <E>(variants: Variants<E>): ReadonlyArray<E> =>
	variants.kind === "form"
		? [variants.entry]
		: [...variantsEntries(variants.holding), ...variantsEntries(variants.lacking)]

/**
 * A ChangeSet compiled for a role as its runtime entry and the served file that holds it read it: its entry with its
 * write servable (write/program/compile.ts ServableWrite), and no prepared write, so none of its compile's front end,
 * analysis, schedule or placement. A ChangeEntry is one, holding those besides.
 */
export interface ServableEntry<S extends ParamSource = ParamSource> {
	readonly params: S
	readonly change: ParsedChangeSet
	readonly clock: ClockBinding
	readonly source: ClockSource
	readonly schema: SchemaFingerprint
	readonly names: WriteNames
	readonly compiled: ServableWrite
}

/** A workload ChangeSet's variants with each entry servable (Variants, ServableEntry). */
export type ServableVariants<S extends ParamSource = ParamSource> = Variants<ServableEntry<S>>

/**
 * One role of a login with its change members compiled, each a ChangeSet of the login's workloads that runs on it, by
 * the program's name, its variants' entries `E`: compiled (RoleChanges) or as a served file reads them (ServableRole).
 */
export interface RoleMembers<S extends ParamSource, E> {
	readonly input: ParsedRole
	readonly named: NamedRole
	/** Its base's artifacts over every relation, read through its views, as its login's (ChangeLogin `artifacts`). */
	readonly artifacts: RoleArtifacts<S>
	/** The names its statements are read back by (member-facts.ts extractNames), its view's (RoleView). */
	readonly names: ExtractNames
	readonly members: ReadonlyMap<string, Variants<E>>
}

/**
 * One role of a login with its change members compiled: the role parsed, its owned role as the installation named it,
 * its artifacts over its login's, and each ChangeSet of the login's workloads that runs on it, by the program's name,
 * its variants compiled once.
 */
export type RoleChanges<S extends ParamSource = ParamSource> = RoleMembers<S, ChangeEntry<S>>

/**
 * One role of a login with its change members as its served file reads them (RoleMembers, ServableEntry): what a
 * generate holds of a role once each member has compiled.
 */
export type ServableRole<S extends ParamSource = ParamSource> = RoleMembers<S, ServableEntry<S>>

/** `entry` as its served file reads it (ServableEntry), its compiled write servable and its prepared write dropped. */
export const servableEntry = <S extends ParamSource>(entry: ChangeEntry<S>): ServableEntry<S> =>
	Object.freeze({
		params: entry.params,
		change: entry.change,
		clock: entry.clock,
		source: entry.source,
		schema: entry.schema,
		names: entry.names,
		compiled: servableWrite(entry.compiled)
	})

/** `role` with each change member's entry `f`'s of it. */
export const rolesEntries = <S extends ParamSource, A, B>(
	role: RoleMembers<S, A>,
	f: (entry: A) => B
): RoleMembers<S, B> =>
	Object.freeze({
		input: role.input,
		named: role.named,
		artifacts: role.artifacts,
		names: role.names,
		members: new Map([...role.members].map(([name, v]) => [name, variantsMap(v, f)] as const))
	})

/**
 * `role`, compiled, as its served file reads it (ServableRole): every change member's entry servable, so the role holds
 * none of its compiles' artifacts, front ends, analyses, schedules, placements or prepared writes.
 */
export const servableRole = <S extends ParamSource>(role: RoleChanges<S>): ServableRole<S> =>
	rolesEntries(role, servableEntry)

/** Each of a login's roles, compiled, by its name, as its served file reads it (servableRole). */
export const servableRoles = <S extends ParamSource>(
	roles: ReadonlyMap<RoleName, RoleChanges<S>>
): ReadonlyMap<RoleName, ServableRole<S>> =>
	new Map([...roles].map(([name, role]) => [name, servableRole(role)] as const))

const applyLoc = SourceLoc("db.apply", [])

/**
 * The parsed ChangeSet of a value, or the refusal of a value that is not one, or of one built over a schema that is no
 * level of the role's, or that reads a relation the role holds scoped other than row by row (program/input.ts
 * levelSchema), before any SQL.
 */
export const parsedChange = (
	role: ParsedRole,
	changes: unknown
): Result.Result<ParsedChangeSet, CompileError> => {
	const change = parseChangeSet(changes)
	if (change === undefined) {
		return Result.err(
			malformedDescription(
				applyLoc,
				"a ChangeSet value built by ChangeSet.empty, union or sequence"
			)
		)
	}
	return Result.flatMap(parseOver(change.over.value), (carried) =>
		Result.map(levelSchema(carried, role, applyLoc), () => change)
	)
}

/**
 * A parsed ChangeSet compiled against `artifacts`, a role's or reality's, for the contexts `claims` holds a fact of, its
 * flight proved and borrowed by `locks` (write/program/compile.ts LockPlan), each parameter `clock` names bound to the
 * database's clock, its readings counting from `source` (write/program/compile.ts CompileWriteOptions `clock`,
 * `source`).
 */
export const compileParsed = <S extends ParamSource>(
	artifacts: SchemaArtifacts<S>,
	change: ParsedChangeSet,
	claims: ReadonlySet<string>,
	locks: LockPlan,
	clock: ClockBinding,
	source: ClockSource
): Result.Result<ChangeEntry<S>, CompileError> =>
	Result.flatMap(preparedParsed(artifacts, change, claims, clock, source), (prepared) =>
		entryOf(prepared, prepared.prepared.compile(locks))
	)

/** A parsed ChangeSet prepared against `artifacts` for the contexts `claims` holds a fact of (compileParsed's, before
 * its level). */
const preparedParsed = <S extends ParamSource>(
	artifacts: SchemaArtifacts<S>,
	change: ParsedChangeSet,
	claims: ReadonlySet<string>,
	clock: ClockBinding,
	source: ClockSource
): Result.Result<PreparedEntry<S>, CompileError> =>
	preparedFrom(artifacts, change, claims, clock, source, (schema, options) =>
		prepareWrite(schema, change.desc, options)
	)

/**
 * A parsed ChangeSet prepared against `artifacts` for the contexts `claims` holds a fact of (preparedParsed), its write
 * prepared by `prepare` from the checked schema and options a compile of it reads: compiled from its Description, or
 * over the front end a plan compiled of it (planned.ts PlannedFrontends).
 */
const preparedFrom = <S extends ParamSource>(
	artifacts: SchemaArtifacts<S>,
	change: ParsedChangeSet,
	claims: ReadonlySet<string>,
	clock: ClockBinding,
	source: ClockSource,
	prepare: (
		schema: CheckedSchema,
		options: PrepareWriteOptions
	) => Result.Result<PreparedWrite, CompileError>
): Result.Result<PreparedEntry<S>, CompileError> => {
	const world = artifacts.world
	return Result.map(
		prepare(
			world.kind === "role" ? world.checked : artifacts.checked,
			writeOptionsOf(artifacts, { kind: "facts", present: claims }, clock, source)
		),
		(prepared): PreparedEntry<S> => ({
			params: artifacts.params,
			prepared,
			change,
			clock,
			source,
			schema: artifacts.fingerprint,
			names: artifacts.names
		})
	)
}

/** A prepared ChangeSet's entry, its prepared write compiled (write/program/compile.ts PreparedWrite) as `write`. */
const entryOf = <S extends ParamSource>(
	entry: PreparedEntry<S>,
	write: Result.Result<CompiledWrite, CompileError>
): Result.Result<ChangeEntry<S>, CompileError> =>
	Result.map(write, (compiled): ChangeEntry<S> => ({
		params: entry.params,
		prepared: entry.prepared,
		change: entry.change,
		clock: entry.clock,
		source: entry.source,
		schema: entry.schema,
		names: entry.names,
		compiled
	}))

/**
 * The variants of a workload ChangeSet (CompiledVariants) before they compile: each form's entry prepared once, where its
 * member's front end phase first reads it (PreparedEntry), and compiled from it.
 */
type PreparedVariants<S extends ParamSource> =
	| {
			readonly kind: "form"
			readonly entry: () => Result.Result<PreparedEntry<S>, CompileError>
			readonly decoder: RowDecoder<unknown>
	  }
	| {
			readonly kind: "split"
			readonly context: string
			readonly holding: PreparedVariants<S>
			readonly lacking: PreparedVariants<S>
	  }

/**
 * Where a form's front end comes from: compiled from its ChangeSet's Description, or the front end a workload's plan
 * compiled under every context's claims (planned.ts PlannedFrontends), which only the form in which every fill context
 * holds a fact reads, its claims admitting every entry the ChangeSet writes as the plan's do.
 */
type FrontendSource =
	| { readonly kind: "compiled" }
	| { readonly kind: "planned"; readonly frontend: WriteFrontend }

const compiledFrontend: FrontendSource = Object.freeze({ kind: "compiled" })

/**
 * The variants of a workload ChangeSet, `member`, parsed where its workload was built (value.ts WorkloadProgram), for a
 * role over its artifacts `artifacts`, over the fill contexts `undecided`, the contexts after them already decided to
 * hold or lack a fact, `holding` those that hold one, in the fill contexts' order, each form's entry prepared where it
 * is first read (PreparedVariants), the form in which every context holds one over `frontend`, each other form's front
 * end compiled. The member's level was held to its workload's where the workload was built, and its workload's to the
 * role where the role's programs were read (roles.ts programsOn), so its ChangeSet compiles against the role.
 */
const preparedVariants = <S extends ParamSource>(
	artifacts: SchemaArtifacts<S>,
	member: ChangeMember,
	source: ClockSource,
	undecided: ReadonlyArray<string>,
	holding: ReadonlyArray<string>,
	frontend: FrontendSource
): PreparedVariants<S> => {
	const context = undecided.at(-1)
	if (context === undefined) {
		const claims = new Set(holding)
		const { change, clock } = member
		const entry = once(() =>
			frontend.kind === "planned"
				? preparedFrom(artifacts, change, claims, clock, source, (schema, options) =>
						preparedWrite(schema, frontend.frontend, options)
					)
				: preparedParsed(artifacts, change, claims, clock, source)
		)
		return { kind: "form", entry, decoder: member.value.reads }
	}
	const before = undecided.slice(0, -1)
	return {
		kind: "split",
		context,
		holding: preparedVariants(artifacts, member, source, before, [context, ...holding], frontend),
		lacking: preparedVariants(artifacts, member, source, before, holding, compiledFrontend)
	}
}

/** A ChangeSet of a workload, as its workload parsed it (value.ts WorkloadProgram `changeSet`). */
type ChangeMember = Extract<WorkloadProgram, { readonly kind: "changeSet" }>

/**
 * Prepared variants compiled, each form's flight proved and borrowed by `locks` (write/program/compile.ts LockPlan): each
 * split compiles its lacking side first, so the entries compile in the order of the subsets of the fill contexts counted
 * with the first context as the lowest digit, and the first refusal in that order refuses them all. Each compile places
 * its write itself (write/program/compile.ts PreparedWrite.compile), so its placement, the deduplication plan and the
 * physical analysis of the write's whole DAG its facts read, dies with the compile.
 */
const variantsCompiled = <S extends ParamSource>(
	variants: PreparedVariants<S>,
	locks: LockPlan
): Result.Result<CompiledVariants<S>, CompileError> => {
	switch (variants.kind) {
		case "form":
			return Result.map(
				Result.flatMap(variants.entry(), (prepared) =>
					entryOf(prepared, prepared.prepared.compile(locks))
				),
				(entry): CompiledVariants<S> => ({ kind: "form", entry, decoder: variants.decoder })
			)
		case "split":
			return Result.flatMap(variantsCompiled(variants.lacking, locks), (lacking) =>
				Result.map(variantsCompiled(variants.holding, locks), (held): CompiledVariants<S> => ({
					kind: "split",
					context: variants.context,
					holding: held,
					lacking
				}))
			)
	}
}

/** Prepared variants each prepared (PreparedVariants `entry`), lacking side first, or the first refusal in that order. */
const variantsPrepared = <S extends ParamSource>(
	variants: PreparedVariants<S>
): Result.Result<void, CompileError> => {
	switch (variants.kind) {
		case "form":
			return Result.map(variants.entry(), () => undefined)
		case "split":
			return Result.flatMap(variantsPrepared(variants.lacking), () =>
				variantsPrepared(variants.holding)
			)
	}
}

/**
 * A login as its change members compile: its roles, parsed where the login was read (program/input.ts ParsedRole), in
 * its order, each by its Description's name, which is its name in the login; its workloads; the login owned over its
 * base's Owned with every role named under the installation (physical/ddl/names.ts namedLogin); and the artifacts its
 * served file compiles over, its base's over every relation, which cast its programs' parameters to the types its
 * installation installs (program/schema.ts baseArtifacts). Every role was named before the login compiles, so no change
 * compile meets a role name the installation cannot create.
 */
export interface ChangeLoginInput<S extends ParamSource = ParamSource> {
	readonly roles: ReadonlyArray<ParsedRole>
	/** Its workloads, as its login admitted them (program/workload/login.ts loginWorkloads). */
	readonly workload: ReadonlyArray<ParsedWorkload>
	readonly named: NamedLogin
	readonly artifacts: RealityArtifacts<S>
	/** Where its change members' readings of the clock count from: the transaction's for every served file `grizzle
	 * generate` writes, a moved clock's for a test's (ir/clock.ts ClockSource). */
	readonly clock: ClockSource
	/** The front ends a workload's plan compiled beside it (planned.ts PlannedFrontends): each change member's variant
	 * in which every fill context holds a fact reads its key's there, where its compile would build that one. */
	readonly planned: PlannedFrontends
}

/**
 * A login as its change members compile (ChangeLoginInput), with each role's base (RoleBase), its view over the login's
 * artifacts (RoleView), made where a compile first reads it and held for the login's life: every pass over its roles
 * (program/isolation/borrows.ts regroupedChanges) reads one base per role, so every read-back of a role's members is
 * lowered under one PhysicalNames (write/readback/lower.ts `Lowered`), where each pass made its own.
 */
export interface ChangeLogin<S extends ParamSource = ParamSource> extends ChangeLoginInput<S> {
	readonly base: (role: ParsedRole) => Result.Result<RoleBase<S>, ChangeRefused>
}

/**
 * A role named under its login's installation (names.ts namedRole) as its members compile over its login's artifacts:
 * its artifacts read through its views (program/schema.ts roleArtifacts) and the names its statements are read back by
 * (member-facts.ts extractNames). It reads neither the login's workloads nor its clock.
 */
export interface RoleView<S extends ParamSource = ParamSource> {
	readonly artifacts: RoleArtifacts<S>
	readonly names: ExtractNames
}

/**
 * The view of each role over the login's artifacts `artifacts` (RoleView), by its NamedRole, made where a compile first
 * reads it and held for the holder's life: a compile of the login's change members reads a role's once
 * (compilingLogin), and a holder of several compiles of one login under one snapshot, each its own workloads, gives
 * each the one RoleViews, so the roles' views are made once for all of them (adapter/served/compile.ts
 * SnapshotCompiler), where each compile made every role's again.
 */
export class RoleViews<S extends ParamSource = ParamSource> {
	readonly artifacts: RealityArtifacts<S>
	readonly #views = new Map<NamedRole, Result.Result<RoleView<S>, CompileError>>()

	constructor(artifacts: RealityArtifacts<S>) {
		this.artifacts = artifacts
	}

	/** The view of `named` (RoleView): its artifacts' refusal first, then its names'. */
	of(named: NamedRole): Result.Result<RoleView<S>, CompileError> {
		return this.#views.getOrInsertComputed(named, () =>
			Result.flatMap(roleArtifacts(named, this.artifacts), (artifacts) =>
				Result.map(extractNames(artifacts), (names): RoleView<S> => ({ artifacts, names }))
			)
		)
	}
}

/**
 * `input` as its change members compile (ChangeLogin), each role's base made once, where it is first read, its view
 * read from `views`, a RoleViews over the input's artifacts: a fresh one for a login compiled once, a holder's own for
 * a login it compiles again and again under one snapshot (adapter/served/compile.ts SnapshotCompiler).
 */
export const compilingLogin = <S extends ParamSource>(
	input: ChangeLoginInput<S>,
	views: RoleViews<S>
): ChangeLogin<S> => {
	if (views.artifacts !== input.artifacts) {
		defect("a login's role views over the artifacts its change members compile over")
	}
	const bases = new Map<ParsedRole, Result.Result<RoleBase<S>, ChangeRefused>>()
	const login: ChangeLogin<S> = {
		...input,
		base: (role) => bases.getOrInsertComputed(role, () => roleBase(role, login, views))
	}
	return login
}

/**
 * Where a login's workload compile places a refusal: the login itself (its borrows, its lock order, the writes its
 * roles may make), one of its roles (the role's artifacts, contexts or PostgreSQL role), or one program of a role, each
 * by its name in the login.
 */
export type WorkloadPlace =
	| { readonly kind: "login" }
	| { readonly kind: "role"; readonly role: string }
	| { readonly kind: "program"; readonly role: string; readonly program: string }

/** A place's words, as a refusal's message names it. */
export const workloadPlaceText = (place: WorkloadPlace): string => {
	switch (place.kind) {
		case "login":
			return "the login"
		case "role":
			return `role ${place.role}`
		case "program":
			return `program ${place.program} on role ${place.role}`
	}
}

/** A login's change compile refused at `place` (WorkloadPlace), and the compiler's refusal. */
export interface ChangeRefused {
	readonly place: WorkloadPlace
	readonly error: CompileError
}

/** A refusal at its place as a die reports it beside the defects met with it (core invariant.ts Defect). */
export const changeRefusedText = (refused: ChangeRefused): string =>
	`${workloadPlaceText(refused.place)}: ${refused.error.message}`

/** Each refusal of `answer`, a compile's that may refuse, as changeRefusedText writes it: none where it compiled. */
export const changeRefusals = <A>(answer: Result.Result<A, ChangeRefused>): ReadonlyArray<string> =>
	answer.ok ? [] : [changeRefusedText(answer.error)]

/**
 * One role of `login` before its change members compile: the role parsed, its owned role as the installation named it,
 * its artifacts over its login's, and each ChangeSet of the login's workloads that runs on it, its variants over its
 * fill contexts prepared where its member's compile begins (`prepare`, PreparedMember) and compiled from them.
 */
export interface RoleBase<S extends ParamSource> {
	readonly input: ParsedRole
	readonly named: NamedRole
	readonly artifacts: RoleArtifacts<S>
	readonly names: ExtractNames
	readonly programs: ReadonlyArray<{
		readonly name: string
		readonly prepare: () => Result.Result<PreparedMember<S>, CompileError>
	}>
}

/**
 * A ChangeSet of a role prepared, its variants each prepared (PreparedVariants), and what compiles them
 * (`variantsCompiled`). Its member's compile holds it, the only thing that does, so each prepared write lives from its
 * preparation to its member's compile and no longer: a role's compile holds one member's at a time.
 */
interface PreparedMember<S extends ParamSource> {
	readonly compile: (locks: LockPlan) => Result.Result<CompiledVariants<S>, CompileError>
}

/** One role of `login` before its change members compile (RoleBase), its view read from `views` (RoleViews). */
const roleBase = <S extends ParamSource>(
	role: ParsedRole,
	login: ChangeLoginInput<S>,
	views: RoleViews<S>
): Result.Result<RoleBase<S>, ChangeRefused> => {
	const refused = (error: CompileError): ChangeRefused => ({
		place: { kind: "role", role: role.desc.name },
		error
	})
	const owned = loginRole(role, login.named.owned)
	const named = defined(
		login.named.roles.find((r) => r.owned === owned),
		`role ${owned.name} of login ${login.named.owned.name}, which namedLogin named`
	)
	const view = views.of(named)
	if (!view.ok) {
		return Result.err(refused(view.error))
	}
	const { artifacts, names } = view.value
	return Result.ok({
		input: role,
		named,
		artifacts,
		names,
		programs: programsOn(role, login.workload).flatMap((program) => {
			if (program.kind !== "changeSet") {
				return []
			}
			const planned = login.planned.take({
				laws: artifacts.laws,
				login: login.named.owned.name,
				role: owned.name,
				program: program.name,
				clock: program.clock,
				source: login.clock
			})
			return [
				{
					name: program.name,
					prepare: () => {
						const variants = preparedVariants(
							artifacts,
							program,
							login.clock,
							fillContexts(owned.writes, program.desc.changeSet),
							[],
							planned === undefined ? compiledFrontend : { kind: "planned", frontend: planned }
						)
						return Result.map(variantsPrepared(variants), (): PreparedMember<S> => ({
							compile: (locks) => variantsCompiled(variants, locks)
						}))
					}
				}
			]
		})
	})
}

/**
 * `base`'s change members compiled, each a phase reported to `phases`, prepared (`frontEnd`) and then compiled
 * (`changeSet`), each member's flight proved and borrowed over `installation` (write/program/compile.ts LockPlan), its
 * facts read back by the role's names (program/isolation/member-facts.ts compiledFacts), or the first that refuses; each
 * entry kept as `keep` makes it in its member's phase, so a member's compile holds only what `keep` keeps of it past the
 * next member's, and its prepared write (PreparedMember) dies with its compile. A member whose compile dies of a defect
 * is kept in `log` at its role and program, and the members go on without it (core invariant.ts DefectLog), so the
 * login's compile reports every member's defect.
 */
const membersOf = <S extends ParamSource, E>(
	name: string,
	base: RoleBase<S>,
	installation: BorrowInstallation,
	phases: Phases,
	keep: (entry: ChangeEntry<S>) => E,
	kept: (program: string) => Variants<E> | undefined,
	log: DefectLog
): Result.Result<RoleMembers<S, E>, ChangeRefused> => {
	const members = new Map<string, Variants<E>>()
	for (const program of base.programs) {
		const earlier = kept(program.name)
		if (earlier !== undefined) {
			members.set(program.name, earlier)
			continue
		}
		const compiled = log.kept(`role ${name}, program ${program.name}`, () => {
			const prepared = phased(phases, { name: "frontEnd", of: [name, program.name] }, () =>
				program.prepare()
			)
			if (!prepared.ok) {
				return prepared
			}
			const locks: LockPlan = {
				installation,
				facts: (artifact) => compiledFacts(program.name, artifact, base.names)
			}
			return phased(phases, { name: "changeSet", of: [name, program.name] }, () =>
				Result.map(prepared.value.compile(locks), (variants) => variantsMap(variants, keep))
			)
		})
		if (!compiled.ok) {
			continue
		}
		if (!compiled.value.ok) {
			return Result.err({
				place: { kind: "program", role: name, program: program.name },
				error: compiled.value.error
			})
		}
		members.set(program.name, compiled.value.value)
	}
	return Result.ok({
		input: base.input,
		named: base.named,
		artifacts: base.artifacts,
		names: base.names,
		members
	})
}

/**
 * Every role of a login, by its name in the login, in its order, each with the ChangeSets of the login's workloads that
 * run on it compiled once over its artifacts, each flight proved and borrowed over the installation's borrow facts
 * `installation` (program/isolation/borrows.ts borrowInstallationOf), each entry kept as `keep` makes it: whole
 * (RoleChanges) for a compile that reads them past the served file, servable (ServableRole) for generate's, which keeps
 * no compile past its member's. A role or program that does not compile is ChangeRefused. Each ChangeSet's preparation
 * and its compile are phases reported to `phases` (`frontEnd`, `changeSet`). Every member's defect is thrown as one once
 * every role compiled, at its role and program, beside the refusal it met (core invariant.ts defectsKept).
 */
const loginMembers = <S extends ParamSource, E>(
	login: ChangeLogin<S>,
	installation: BorrowInstallation,
	phases: Phases,
	keep: (entry: ChangeEntry<S>) => E,
	kept: RoleKept<E>
): Result.Result<ReadonlyMap<RoleName, RoleMembers<S, E>>, ChangeRefused> =>
	defectsKept((log): Result.Result<ReadonlyMap<RoleName, RoleMembers<S, E>>, ChangeRefused> => {
		const roles = new Map<RoleName, RoleMembers<S, E>>()
		for (const parsed of login.roles) {
			const role = Result.flatMap(login.base(parsed), (base) =>
				membersOf(
					parsed.desc.name,
					base,
					installation,
					phases,
					keep,
					(program) => kept(parsed.desc.name, program),
					log
				)
			)
			if (!role.ok) {
				return role
			}
			roles.set(parsed.desc.name, role.value)
		}
		return Result.ok(roles)
	}, changeRefusals)

/** Every role of a login with its change members compiled whole (loginMembers, RoleChanges). */
export const loginChanges = <S extends ParamSource>(
	login: ChangeLogin<S>,
	installation: BorrowInstallation,
	phases: Phases,
	kept: RoleKept<ChangeEntry<S>>
): Result.Result<ReadonlyMap<RoleName, RoleChanges<S>>, ChangeRefused> =>
	loginMembers(login, installation, phases, (entry) => entry, kept)

/** Every role of a login with its change members as its served file reads them (loginMembers, ServableRole). */
export const servableChanges = <S extends ParamSource>(
	login: ChangeLogin<S>,
	installation: BorrowInstallation,
	phases: Phases,
	kept: RoleKept<ServableEntry<S>>
): Result.Result<ReadonlyMap<RoleName, ServableRole<S>>, ChangeRefused> =>
	loginMembers(login, installation, phases, servableEntry, kept)
