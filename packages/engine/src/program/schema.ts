import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import { isNonEmpty, mapNonEmpty } from "@bjornpagen/grizzle-text/base/nonempty"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import {
	type CheckedSchema,
	checkedReality,
	type RealityWorld,
	type RoleWorld
} from "#compiler/analysis/schema.ts"
import { catchCompileError, settled } from "#compiler/core/canonical.ts"
import { CompileError } from "#compiler/core/errors.ts"
import { type HeldName, identifierOf } from "#compiler/core/identity.ts"
import type { LawId, SchemaFingerprint } from "#compiler/core/ids.ts"
import { Lazy } from "#compiler/core/lazy.ts"
import type { Codebook } from "#compiler/ir/codes.ts"
import type { NativeColumn, RelationInfo } from "#compiler/ir/law.ts"
import type { PhysicalNames } from "#compiler/ir/physical.ts"
import { rosterOf, type ScalarType } from "#compiler/ir/scalar.ts"
import { evidenceCatalog, modelViews, type ViewEvidence } from "#compiler/laws/model/catalog.ts"
import {
	changedBy,
	compileLaws,
	type ConstraintLaw,
	type LawModel
} from "#compiler/laws/model/model.ts"
import { lawCatalog, type ServedCatalog, servedCatalog } from "#compiler/physical/access/catalog.ts"
import { roleWorldViews, type WorldView } from "#compiler/physical/access/world-views.ts"
import {
	type InstalledParams,
	structuralRegex,
	textDomainNames,
	type TextDomainNames
} from "#compiler/physical/ddl/domains.ts"
import {
	type InstallNames,
	roleReadNames,
	sentNames,
	type SentNames,
	type WorldNames,
	type NamedRole,
	namedRole,
	worldNames
} from "#compiler/physical/ddl/names.ts"
import { checkedRole } from "#compiler/physical/ddl/roles.ts"
import {
	basisOf,
	domainChain,
	freshPlanSettings,
	type InstallPlan,
	unserved,
	type ParamSource,
	type PlanBasis,
	planInstallation
} from "#compiler/physical/install/plan.ts"
import type { SchemaEvaluation } from "#compiler/program/evaluate.ts"
import type { BuiltSchema, SchemaInput } from "#compiler/program/input.ts"
import type { SchemaLaws } from "#compiler/program/laws.ts"
import type { FamilyInserts } from "#compiler/program/preview.ts"
import { usesLaws } from "#compiler/runtime/write/laws.ts"
import { type Owned, own } from "#compiler/schema/own.ts"
import type { RecordedLaw } from "#compiler/types/changeset/changeset.ts"
import { type UnmatchedQuery, unmatchedQueryOf } from "#compiler/write/unmatched.ts"

/**
 * What a schema contributes to compiling its queries: the owned schema and its fingerprint, the physical names of its
 * installed objects, its law model, its views' unique indexes, and the evidence catalog of both (program).
 *
 * The names are the installation's own (physical/ddl/names.ts InstallNames): relations, columns, roster domains and
 * codes, closed constants, declared domains and the structural `__text_` domains, under the PostgreSQL schema the
 * installation targets, so the queries address exactly the objects a migration installs. They are read from the
 * fresh installation's plan (physical/install/plan.ts planInstallation), which is pure, given the installation's codes,
 * and builds no DDL. The evidence catalog resolves every declared key and containment to its
 * installed constraint (catalog.ts).
 *
 * A schema is reality, a schema(...) value, or a role, a role(...) value: a role's artifacts are its base's, read through
 * the role's views (physical/ddl/names.ts roleReadNames), with its world relations keyed as their definitions prove
 * (analysis/derived/world.ts). A program over a role's base runs on the role when the role holds every relation of its
 * base whole (a full role), by the level rule (levelSchema).
 */
export interface SchemaArtifacts<
	S extends ParamSource = ParamSource,
	W extends ArtifactsWorld = ArtifactsWorld
> {
	/**
	 * Where the types its programs cast their parameters to come from (physical/install/plan.ts ParamSource), the plan's
	 * own: only artifacts an installation stands behind (InstalledArtifacts) compile a program that runs.
	 */
	readonly params: S
	/** Reality's owned schema, a role's base's for a role, and its fingerprint, its top level's in the snapshot. */
	readonly owned: Owned
	readonly fingerprint: SchemaFingerprint
	/** The installed names of reality: the tables a write's statements write. */
	readonly names: InstallNames
	/** The names a query reads its relations under: reality's own (sentNames), or a role's views (roleReadNames), its
	 * contexts read as a statement a Db sends reads them (ir/physical.ts ClaimsReading `entered`). */
	readonly reads: SentNames<PhysicalNames>
	/** What the artifacts read as: reality, or a role with its checked schema and its installed names. */
	readonly world: W
	readonly laws: LawModel
	/**
	 * Reality's checked schema, a role's base's for a role: it read every derived relation's definition when it was
	 * built and holds each stored one's analysis, in creation order (CheckedSchema `derived`).
	 */
	readonly checked: CheckedSchema<RealityWorld>
	/**
	 * What its derived relations prove: each one's inherited keys with the unique index its view is installed with,
	 * which the evidence catalog resolves a view's key to, and the containments each definition draws.
	 */
	readonly views: ViewEvidence
	/** Every installed constraint with its owner and the law a violation reports, described (physical/install
	 * InstallPlan). */
	readonly constraintLaws: ReadonlyArray<ConstraintLaw>
	/** Every law of the theory with its description (physical/install InstallPlan). */
	readonly theoryLaws: InstallPlan["theoryLaws"]
	/** Every law a violation can report, by its LawId, as an outcome names it (physical/install InstallPlan). */
	readonly described: ReadonlyMap<LawId, RecordedLaw>
	/**
	 * The catalog every statement compiled over the artifacts is bound over (sql/bind.ts ReadCatalog): the
	 * installation's tables and whole views, walked once with the base's artifacts (physical/access/catalog.ts
	 * lawCatalog), and a role's world views beside them (servedCatalog).
	 */
	readonly catalog: ServedCatalog
}

/**
 * A ParamSource an installation stands behind: `planned` from the programs it serves, or `recorded` by its snapshot.
 * Every type a statement compiled under it casts a parameter to is one that installation installs, which `unserved`
 * never promises: it names a pattern parameter's own domain freely and installs nothing.
 */
export type InstalledSource = Exclude<ParamSource, { readonly kind: "unserved" }>

/**
 * The artifacts of an installation that stands behind them (InstalledSource): what every program that runs is compiled
 * over (adapter/served/role.ts RoleContext), so PostgreSQL never meets a cast to a type its installation lacks.
 */
export type InstalledArtifacts = SchemaArtifacts<InstalledSource>

/**
 * What a compilation reads as: reality, or a role over its base, with its world views (physical/access/world-views.ts
 * roleWorldViews), computed once with the role's artifacts, which every statement of the role reads them by and the
 * installation creates them from.
 */
export type ArtifactsWorld = RealityArtifactsWorld | RoleArtifactsWorld

/** Reality as a compilation reads it: the base's own tables. */
export interface RealityArtifactsWorld {
	readonly kind: "reality"
}

/** A role over its base as a compilation reads it, with its checked schema, its installed names and its world views. */
export interface RoleArtifactsWorld {
	readonly kind: "role"
	/** The role as its installation names it (physical/ddl/names.ts NamedRole), its owned role its `owned`. */
	readonly named: NamedRole
	readonly checked: CheckedSchema<RoleWorld>
	readonly names: WorldNames
	readonly views: ReadonlyArray<WorldView>
}

/**
 * The artifacts of reality, an owned schema over its basis (baseArtifacts, plannedArtifacts): what every role over it
 * reads through its views (roleArtifacts) and what a write or read over the base itself compiles against.
 */
export type RealityArtifacts<S extends ParamSource = ParamSource> = SchemaArtifacts<
	S,
	RealityArtifactsWorld
>

/** The artifacts of a role, its base's read through its views (roleArtifacts): what every program of it compiles over. */
export type RoleArtifacts<S extends ParamSource = ParamSource> = SchemaArtifacts<
	S,
	RoleArtifactsWorld
>

interface SchemaArtifactOptions {
	/**
	 * The installation's codes (ir/codes.ts): the snapshot's for a layer, the drafted ones for generate, the first
	 * codebook for a fresh installation. Codes are history, so the schema alone never determines them, and every code
	 * literal and bit(n) width the artifacts hold reads them.
	 */
	readonly codes: Codebook
}

/**
 * The law model of an owned schema that every installation of it plans over, planned. The program
 * layer's compile ends here, so every unrepresentable key the model met is refused here, all at once
 * (core/canonical.ts settled).
 */
const plannedModel = (owned: Owned): Result.Result<LawModel, CompileError> =>
	Result.flatMap(compileLaws(owned, { kind: "planned" }), (model) =>
		settled(model.unrepresentable, Result.ok(model))
	)

/**
 * What the program layer holds of a built schema value whose law model compiles: the model (plannedModel), and the
 * family inserts every preview and facts decoder of the value reads (program/preview.ts FamilyInserts) and its laws as
 * lawsOf and its siblings read them (program/laws.ts SchemaLaws), each computed where it is first read (core/lazy.ts).
 */
export interface CompiledSchema {
	readonly model: LawModel
	readonly inserts: Lazy<FamilyInserts>
	readonly laws: Lazy<SchemaLaws>
}

/**
 * What the program layer holds of a built schema value, each part made where it is first read (core/lazy.ts): its
 * CompiledSchema or its CompileError, which every reader of the value but the host's evaluator reads; the checked
 * schema the host's evaluator reads (`reachedSchema`), or its CompileError; and what every host evaluator over the
 * value reads of it (program/evaluate.ts SchemaEvaluation, `schemaEvaluationOf`), so a row one evaluator admits every
 * other evaluates.
 */
interface BuiltState {
	readonly compiled: Lazy<Result.Result<CompiledSchema, CompileError>>
	readonly reached: Lazy<Result.Result<CheckedSchema, CompileError>>
	readonly evaluation: Lazy<SchemaEvaluation>
}

/**
 * The one place program state attaches to a schema value: each built schema value's BuiltState, by the value, made where
 * the value is first read, a built schema being immutable, so every reader of one schema value in a process
 * (insertPreview, factsDecoder, lawsOf and its siblings, the schema's artifacts) reads one model, one set of family
 * inserts and one set of laws, and every rowEvaluator over it one checked schema. A schema value is made in schema/,
 * which names no law model, so the program layer holds its state by the value, as schema/protocol.ts `owned` holds
 * every built value's entry: a WeakMap holds nothing alive and is never enumerated.
 */
const built = new WeakMap<object, BuiltState>()

/** The state of a built schema's value (`built`), made where the value is first read. */
const stateOf = (schema: BuiltSchema): BuiltState =>
	built.getOrInsertComputed(schema.value, () =>
		Object.freeze({
			compiled: new Lazy<Result.Result<CompiledSchema, CompileError>>(),
			reached: new Lazy<Result.Result<CheckedSchema, CompileError>>(),
			evaluation: new Lazy<SchemaEvaluation>()
		})
	)

/** The compiled state of a built schema (`built`): the law model, planned, of the Owned the schema's
 * value holds (levels.ts BuiltSchemaContent). */
export const compiledSchema = (schema: BuiltSchema): Result.Result<CompiledSchema, CompileError> =>
	stateOf(schema).compiled.read(() =>
		Result.map(Result.flatMap(schema.content.owned(), plannedModel), (model): CompiledSchema =>
			Object.freeze({ model, inserts: new Lazy<FamilyInserts>(), laws: new Lazy<SchemaLaws>() })
		)
	)

/**
 * The checked schema the host's evaluator reads a built schema by (program/evaluate.ts rowEvaluatorOver), held by the
 * value (`built`), so every evaluator over it reads one: reality's reading of the Owned the value holds, `reached`
 * (analysis/schema.ts RealityReading), whose derived relations below its top level are each admitted where an
 * evaluation first reads it, as the law model's admission admits it. Its CompileError where ownership refuses the
 * schema, every unrepresentable key ownership met at once (core/canonical.ts settled), or where a stored or closed
 * relation of any level, or a derived relation its top level declares or checks, is refused.
 */
const reachedSchema = (schema: BuiltSchema): Result.Result<CheckedSchema, CompileError> =>
	stateOf(schema).reached.read(() =>
		Result.flatMap(schema.content.owned(), (owned) =>
			settled(owned.unrepresentable, checkedReality(owned, { kind: "reached" }))
		)
	)

/**
 * What every host evaluator of a built schema reads of it (program/evaluate.ts SchemaEvaluation), held by the value
 * (`built`) and made by `make` over its checked schema (reachedSchema) where its first evaluator is, so every
 * evaluator over the value reads one; the checked schema's CompileError where it refuses.
 */
export const schemaEvaluationOf = (
	schema: BuiltSchema,
	make: (checked: CheckedSchema) => SchemaEvaluation
): Result.Result<SchemaEvaluation, CompileError> =>
	Result.map(reachedSchema(schema), (checked) =>
		stateOf(schema).evaluation.read(() => make(checked))
	)

/** The law model of a built schema, the one its compiled state holds (compiledSchema). */
export const builtLawModel = (schema: BuiltSchema): Result.Result<LawModel, CompileError> =>
	Result.map(compiledSchema(schema), (c) => c.model)

/**
 * The artifacts of a schema under the target identifiers: those of the Owned the schema owns to, over its law model, a
 * built schema's the one its value holds (builtLawModel), and for a role its base's read through its views
 * (roleArtifacts). Each call plans them: their holder (the layer, generate, describe) computes them once and hands them
 * to every compilation over the schema.
 */
export const schemaArtifacts = (
	schema: SchemaInput,
	options: SchemaArtifactOptions
): Result.Result<SchemaArtifacts, CompileError> => {
	const over = (model: LawModel) =>
		Result.flatMap(basisOf(model, options.codes), (basis) => baseArtifacts(basis, unserved))
	switch (schema.kind) {
		case "built":
			return Result.flatMap(builtLawModel(schema), over)
		case "role":
			return Result.flatMap(schema.level.owned(), (role) =>
				Result.flatMap(Result.flatMap(plannedModel(role.base), over), (base) =>
					Result.flatMap(namedRole(role, base.names.levelSchemas), (named) =>
						roleArtifacts(named, base)
					)
				)
			)
		case "owned":
			return Result.flatMap(plannedModel(schema.owned), over)
		case "desc":
			return Result.flatMap(Result.flatMap(own(schema.desc), plannedModel), over)
	}
}

/**
 * What a plan records of the domains and functions its installation installs, as snapshot.json's derived facts record
 * them (deploy/snapshot/build.ts derivedOf): its text domains by their names, its library functions and the types it
 * casts its served parameters to. What a level below the configured schema compiles under (adapter/served/login.ts
 * artifactsUnder), its domains and functions the installation's whole set, as a Db over that level reads them from the
 * snapshot, so no level collects its own artifacts' objects again (physical/install/plan.ts artifactObjects).
 */
export interface PlannedFacts {
	readonly textDomains: TextDomainNames
	readonly library: InstallPlan["library"]
	readonly params: InstalledParams
}

/**
 * The artifacts of an owned schema under the target identifiers, read from the plan of its fresh installation over its
 * basis (the law model and the closed constants' names under the installation's codes, physical/install/plan.ts
 * PlanBasis: a Db's from its snapshot, planBasis, everyone else's planned, installBasis), which builds no DDL and packs
 * no cell, its programs' parameters cast to the types `params` gives (ParamSource): planned from the programs it serves,
 * or recorded by its snapshot, with what the plan records of the domains and functions it installs (PlannedFacts).
 * What the artifacts of every role over it read through their views (roleArtifacts). Their holder (the layer,
 * generate) computes them once for a schema and hands them to every role and every compilation over the schema;
 * generate installs its draft over the same basis.
 */
export const plannedArtifacts = <S extends ParamSource>(
	basis: PlanBasis,
	params: S
): Result.Result<
	{ readonly artifacts: RealityArtifacts<S>; readonly facts: PlannedFacts },
	CompileError
> =>
	Result.map(planInstallation(basis, freshPlanSettings(basis.owned), params), (plan) => {
		const artifacts: RealityArtifacts<S> = {
			params,
			owned: plan.owned,
			fingerprint: plan.owned.fingerprint,
			names: plan.names,
			reads: sentNames(plan.names),
			world: reality,
			laws: basis.model,
			checked: plan.checked,
			views: modelViews(plan.laws),
			constraintLaws: plan.constraintLaws,
			theoryLaws: plan.theoryLaws,
			described: plan.described,
			catalog: servedCatalog(lawCatalog(basis.model, plan.names), [])
		}
		return {
			artifacts,
			facts: {
				textDomains: textDomainNames(plan.textPlans),
				library: plan.library,
				params: plan.installedParams
			}
		}
	})

/** The artifacts of an owned schema over its basis, its programs' parameters cast to the types `params` gives
 * (plannedArtifacts). */
export const baseArtifacts = <S extends ParamSource>(
	basis: PlanBasis,
	params: S
): Result.Result<RealityArtifacts<S>, CompileError> =>
	Result.map(plannedArtifacts(basis, params), (planned) => planned.artifacts)

const reality: RealityArtifactsWorld = Object.freeze({ kind: "reality" })

/**
 * A role's artifacts, the role named under its base's installation (names.ts namedRole): its base's (baseArtifacts),
 * which compile nothing again, read through the role's views, its world relations keyed by their definitions.
 */
export const roleArtifacts = <S extends ParamSource>(
	named: NamedRole,
	base: RealityArtifacts<S>
): Result.Result<RoleArtifacts<S>, CompileError> => {
	const role = named.owned
	const read = checkedRole(base.checked, named)
	if (!read.ok) {
		return read
	}
	const names = worldNames(named, base.names)
	const reads = catchCompileError(() => roleReadNames(base.names, names, role))
	if (!reads.ok) {
		return reads
	}
	const views = catchCompileError(() =>
		roleWorldViews({
			names: base.names,
			evidence: evidenceCatalog({ laws: base.laws, views: base.views }),
			checked: read.value.checked,
			views: named.views,
			catalog: base.catalog
		})
	)
	if (!views.ok) {
		return views
	}
	const artifacts: RoleArtifacts<S> = {
		...base,
		reads: reads.value,
		world: { kind: "role", named, checked: read.value.checked, names, views: views.value },
		catalog: servedCatalog(
			base.catalog.law,
			views.value.map((v) => v.binding)
		)
	}
	return Result.ok(artifacts)
}

/**
 * What a role's write statements judge a value by, the one input of what they can raise (raisableOf): `written`, every
 * relation they change (schema/reach.ts writesOf), whose column types judge each value written there; and `cast`, the
 * type of every other value a statement casts to its type wherever it runs, which judges it whole: each claim of a
 * context the role reads (sql/print.ts contextClaims) and each scalar parameter its writes declare (lower/conservative
 * paramTypeRef).
 */
export interface Judged {
	readonly written: ReadonlySet<string>
	readonly cast: ReadonlyArray<ScalarType>
}

/**
 * What the writes of a role can raise of its artifacts, by what they judge (Judged): each table constraint and rule
 * trigger on a written relation, which a write there breaks, each stored derived relation the judge keeps from a written
 * one at COMMIT written with it (laws/model/model.ts changedBy); each foreign key or PERIOD foreign key into one, which a
 * delete or a key's update there meets; each domain constraint whole whose domain a cast value's type meets (its
 * domain chain's domains and its pattern's), and otherwise with its uses narrowed to the written relations' columns,
 * which a value written there breaks, kept while one stays, its laws theirs; each law of the theory reading a written
 * relation, which a write statement's refusal raises; the written relations, whose keys a refusal's DETAIL decodes; and the rosters typing a column
 * of them or a cast value, by declared name, whose code or bits domain such a value meets. A write meets no other constraint and raises no other law: no foreign
 * key writes a row, a copy write reaches no relation writesOf does not close over, a rule's trigger fires only on its own table, and every literal is
 * judged by its type before it is served.
 */
export interface Raisable {
	readonly constraintLaws: ReadonlyArray<ConstraintLaw>
	readonly theoryLaws: SchemaArtifacts["theoryLaws"]
	readonly relations: ReadonlyArray<RelationInfo>
	/**
	 * The witness query of each deferred foreign key it can raise at COMMIT (write/unmatched.ts) whose table and target
	 * the role reads whole (`readsWhole`), whose relation is among `relations`, so the key it names decodes.
	 */
	readonly unmatched: ReadonlyArray<UnmatchedQuery>
	readonly rosters: ReadonlySet<HeldName>
}

/**
 * Of the constraint law `c`, what a write of `tables` can raise: a table's constraint whose owner is one of them or that
 * is a foreign key `into` names under its table; a rule's trigger under every table it names it on wherever its law is
 * `raised`, a law that reads a written table, since its judge names one table of the rule, a whole rule its unit's
 * holder (physical/ddl/rules.ts raiseOf), which need not be one the write wrote; a domain's CHECK whole where its domain
 * is one of `cast`, and otherwise with its uses narrowed to `tables` and its laws to theirs, kept while one stays.
 */
const raisableConstraint = (
	c: ConstraintLaw,
	tables: ReadonlySet<string>,
	into: ReadonlyMap<string, ReadonlySet<string>>,
	cast: ReadonlySet<string>,
	raised: ReadonlySet<LawId>
): ReadonlyArray<ConstraintLaw> => {
	switch (c.kind) {
		case "check":
		case "unique":
		case "foreignKey":
		case "seal":
			return tables.has(c.owner) || into.get(c.owner)?.has(c.name) === true ? [c] : []
		case "trigger":
			return c.laws.some((l) => raised.has(l.law)) ? [c] : []
		case "domainConstraint": {
			if (cast.has(c.owner)) {
				return [c]
			}
			const uses = c.uses.filter((u) => tables.has(u.table))
			return isNonEmpty(uses) ? [{ ...c, laws: usesLaws(uses), uses }] : []
		}
	}
}

/**
 * The domains a value cast to `t` meets under `names`: each domain's of its chain, outermost first, and the text
 * domain of its pattern where it is a refined text outside any domain (structuralRegex); a domain over a refined
 * text carries the pattern in its own domain's CHECK, which names no text domain.
 */
const castDomains = (names: InstallNames, t: ScalarType): ReadonlyArray<string> => {
	const text = structuralRegex(t)
	return [
		...domainChain(t).map((domain) => names.domain(domain).name),
		...(text === undefined ? [] : [names.textDomain(text).name])
	]
}

/**
 * Whether the artifacts' writes read every row and column of a relation's table: reality's all of them; a role's each
 * relation it writes by a whole entry, its table SELECT behind a policy that admits every row (physical/ddl/roles.ts
 * writePlan). A deferred foreign key's witness query (write/unmatched.ts) runs as the role on such tables alone: the
 * key it names is of a row the role selects itself, so it reveals nothing the role cannot read, and every target row
 * is in its sight, so a row it names unmatched is unmatched. A role that reads the table or the target narrowed, a
 * query entry's policy or columns, or not at all, is served no witness query, and its refusal at COMMIT is
 * `unreported`, as PostgreSQL's own DETAIL states no key to a role that cannot read it.
 */
const readsWhole = (world: ArtifactsWorld): ((relation: string) => boolean) => {
	if (world.kind === "reality") {
		return () => true
	}
	const whole = new Set<string>(
		[...world.named.owned.writes.values()].flatMap((w) =>
			w.kind === "whole" ? [w.relation.name] : []
		)
	)
	return (relation) => whole.has(relation)
}

/**
 * The witness query (write/unmatched.ts) of each deferred foreign key of `artifacts`, and of each deferred containment
 * its probes hold (laws/model/model.ts HeldBy), whose park's trigger refuses at COMMIT under the rule's name, on a
 * relation `written` holds of,
 * which COMMIT judges and a write there meets, whose table and target the artifacts read whole (`readsWhole`): the row
 * it names is of a relation the write changes. A key a write meets only by deleting from its target, which leaves a row
 * of a relation it does not change unmatched, has none.
 */
export const unmatchedOf = (
	artifacts: Pick<SchemaArtifacts, "laws" | "names" | "world">,
	written: (relation: string) => boolean
): ReadonlyArray<UnmatchedQuery> => {
	const whole = readsWhole(artifacts.world)
	const relations = artifacts.laws.theory.relations
	/** A deferred containment its probes hold, as the witness query reads it: its two relations, its fields paired. */
	const probed = artifacts.laws.rules.flatMap((r): ReadonlyArray<UnmatchedQuery> => {
		const rule = r.rule
		if (rule.kind !== "contained" || r.holder.kind !== "probes" || r.holder.timing !== "deferred") {
			return []
		}
		const relation = relations[rule.from.relation]
		const target = relations[rule.to.relation]
		if (relation?.kind !== "relation" || target?.kind !== "relation") {
			return []
		}
		const fieldOf = (of: RelationInfo, name: string): NativeColumn => ({
			kind: "field",
			field: defined(
				of.fields.find((f) => f.name === name),
				"a containment's term is a field of its side's relation"
			)
		})
		const pairs = mapNonEmpty(rule.from.terms, (t, i) => ({
			source: fieldOf(relation, t.field),
			target: fieldOf(target, defined(rule.to.terms[i], "a containment pairs its terms").field)
		}))
		return written(relation.name) && whole(relation.name) && whole(target.name)
			? [
					unmatchedQueryOf(artifacts.names, identifierOf(r.named), {
						kind: "ForeignKey",
						relation,
						target,
						pairs
					})
				]
			: []
	})
	return [
		...artifacts.laws.natives.flatMap((n) =>
			n.namespace === "constraint" &&
			(n.object.kind === "PeriodForeignKey" ||
				(n.object.kind === "ForeignKey" && n.object.deferrable)) &&
			written(n.object.relation.name) &&
			whole(n.object.relation.name) &&
			whole(n.object.target.name)
				? [unmatchedQueryOf(artifacts.names, identifierOf(n.named), n.object)]
				: []
		),
		...probed
	]
}

/** What writes judging `judged` can raise of `artifacts` (`Raisable`). */
export const raisableOf = (
	artifacts: Pick<
		SchemaArtifacts,
		"constraintLaws" | "theoryLaws" | "laws" | "checked" | "names" | "world"
	>,
	judged: Judged
): Raisable => {
	/** The relations the writes change by their COMMIT: those their statements change, and each stored derived relation
	 * the judge's phase A keeps from them (laws/model/model.ts changedBy), whose UNIQUE and CHECK refuse there. */
	const written = changedBy(artifacts.laws.theory.upkeeps, judged.written)
	const relations = [...artifacts.checked.relations.values()].filter((r) => written.has(r.name))
	/** The tables the writes change: each changed ordinary relation's and each changed stored derived relation's. */
	const tables = new Set<string>([
		...relations.map((r) => r.ident),
		...Object.values(artifacts.laws.theory.relations).flatMap((r) =>
			r.kind === "stored" && written.has(r.name) ? [r.ident] : []
		)
	])
	const into = new Map<string, Set<string>>()
	for (const n of artifacts.laws.natives) {
		if (
			n.namespace !== "constraint" ||
			(n.object.kind !== "ForeignKey" && n.object.kind !== "PeriodForeignKey") ||
			!written.has(n.object.target.name)
		) {
			continue
		}
		const named = into.getOrInsertComputed(n.owner, () => new Set<string>())
		named.add(identifierOf(n.named))
	}
	const unmatched = unmatchedOf(artifacts, (relation) => written.has(relation))
	const cast = new Set(judged.cast.flatMap((t) => castDomains(artifacts.names, t)))
	const raised = new Set(
		artifacts.laws.theory.laws.flatMap((l) => (l.reads.isDisjointFrom(written) ? [] : [l.id]))
	)
	const typed = [...relations.flatMap((r) => r.fields.map((f) => f.type)), ...judged.cast]
	return {
		constraintLaws: artifacts.constraintLaws.flatMap((c) =>
			raisableConstraint(c, tables, into, cast, raised)
		),
		theoryLaws: artifacts.theoryLaws.filter((l) => raised.has(l.law)),
		relations,
		unmatched,
		rosters: new Set(typed.flatMap((t) => rosterOf(t)?.closed ?? []))
	}
}
