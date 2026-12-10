/**
 * An installation's compile, the program layer's: what every caller compiles an installation by, over the physical
 * layer's steps (physical/install/compile.ts admittedSettings, servedPlan, installationOfPlan), so it can be compiled
 * over what only the program layer reads.
 */
import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import { isNonEmpty } from "@bjornpagen/grizzle-text/base/nonempty"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import { KeyLedger, orThrow } from "#compiler/core/canonical.ts"
import type { CompileError } from "#compiler/core/errors.ts"
import { compareIdentities, type Identity } from "#compiler/core/identity.ts"
import type { IdentityKind, LawId } from "#compiler/core/ids.ts"
import { compareStrings } from "#compiler/core/order.ts"
import { type Phases, silentPhases } from "#compiler/core/phase.ts"
import { bookkeepingTables } from "#compiler/deploy/ledger/ledger.ts"
import { undischargedLaws } from "#compiler/laws/model/model.ts"
import {
	admittedSettings,
	type Installation,
	installationOfPlan,
	installOptions,
	type InstallOptions,
	servedPlan
} from "#compiler/physical/install/compile.ts"
import {
	basisOf,
	conservativeBasis,
	type InstallBasis,
	installBasis
} from "#compiler/physical/install/plan.ts"
import { lawModel } from "#compiler/program/laws.ts"
import { type Owned, type OwnedRelation, wholeViewOf } from "#compiler/schema/own.ts"
import type { ManifestStatement, ObjectName } from "#compiler/sql/ast.ts"
import type { AnySchema } from "#compiler/types/schema/schema.ts"

/**
 * The installation over a basis (physical/install/plan.ts installBasis) under the settings and extensions of
 * `options`, whose codes are the basis's (compileInstallation): every law of its theory discharged, its settings
 * admitted (physical/install/compile.ts admittedSettings), its plan (servedPlan: planInstallation with the types its
 * extensions' served programs cast their parameters to), then its objects built from the plan (installationOfPlan),
 * each index it judges refused settled in one key ledger at the end. Its plan, its rules' checks and its index plan
 * are phases reported to `phases` (`installPlan`, `judge`, `indexes`).
 */
export const installationOver = (
	basis: InstallBasis,
	options: Omit<InstallOptions, "codes">,
	phases: Phases
): Result.Result<Installation, CompileError> => {
	const undischarged = undischargedLaws(basis.model)
	if (isNonEmpty(undischarged)) {
		defect(
			`an installation discharges every law of its theory: no native object holds, no migration checks and no rule trigger judges ${undischarged.join(", ")}`
		)
	}
	const keys = new KeyLedger(basis.model.unrepresentable)
	return keys.settle(
		Result.flatMap(admittedSettings(basis.owned, options), (settings) =>
			Result.flatMap(servedPlan(basis, settings, options.extensions, phases), (plan) =>
				installationOfPlan(basis, options, settings, plan, keys, phases)
			)
		)
	)
}

/** The installation of an owned schema, under the policy it was owned under, for the installation that holds
 * `options.codes`: the obligation graph of every native object, each with its DDL, its reasons and its phase, in a
 * deterministic install order; the manifest; the planned indexes with their merged provenance; and the install script,
 * its statements as SQL trees, printed only where they are sent or drafted. It is pure: no database, no clock, no file.
 *
 * The steps follow the dependency order: the namespace and the refusal function every write statement that can refuse
 * raises through; the isolation default and guard; each roster's names constant and domains and each closed
 * relation's constants (physical/ddl/constants.ts), the structural text domains and the declared domains; the declared
 * functions, their row types and their owner (physical/ddl/functions.ts); the tables with their identities and their column checks (physical/ddl/column-checks.ts), a range's shape, width
 * and domain-endpoint checks among them, which every installation carries because a range's storage is never optional;
 * the tags, keys, CHECKs and references the law model specialized; the validation of every closed payload with a nontrivial refinement
 * (`refinedConstantsExtension`), which every installation carries because the compiler relies on a closed fact's
 * membership only once PostgreSQL has validated it; then the caller's extensions; then the law-maintenance and workload
 * indexes, deduplicated against the key indexes; then, in Publish, the worlds: the logins, their roles with their
 * schemas, views, grants and policies, the logins' defaults, and the PUBLIC revokes. An extension of btree_gist precedes
 * any range key or GiST index with a scalar component.
 *
 * Every constraint it installs, with the law a violation reports, is its plan's (InstallPlan.constraintLaws), which no
 * extension adds to. A derived relation that no extension claims is
 * reported in `deferred`: the natives are installed, and the caller decides whether the installation is complete
 * enough for its purpose.
 *
 * The script is one transaction run as the migration identity, the owner; on a fresh schema every table is empty, so
 * ordinary CREATE INDEX serves. */
export const compileInstallation = (
	owned: Owned,
	options: InstallOptions
): Result.Result<Installation, CompileError> =>
	Result.flatMap(installBasis(owned, options.codes, new Set()), (basis) =>
		installationOver(basis, options, silentPhases)
	)

/**
 * The law oracle's conservative installation of `owned`: compileInstallation's under `options`, over the law model that
 * discharges every rule over a query by its deferred constraint triggers (laws/model/model.ts conservativeLaws), a rule
 * that lowers to foreign keys among them, as the write oracle's conservative realization keeps every boundary the
 * optimized artifact elides. Its laws are the installation's laws under the same identities, so a write each
 * installation refuses names one law through its own constraint map. No generate, snapshot or served artifact reads it.
 */
export const conservativeInstallation = (
	owned: Owned,
	options: InstallOptions
): Result.Result<Installation, CompileError> =>
	Result.flatMap(conservativeBasis(owned, options.codes), (basis) =>
		installationOver(basis, options, silentPhases)
	)

/** A PostgreSQL identifier an installation names an object by, with the identity it spells out (core/identity.ts
 * Identity `display`). */
export interface InstalledIdentifier {
	readonly identifier: string
	readonly display: string
}

/** The whole view a role reads `relation` through where it holds it whole: a stored relation's, a roster's and a
 * derived relation's (schema/own.ts wholeViewOf), none for a closed relation, which no role holds. */
const wholeViewsOf = (relation: OwnedRelation): ReadonlyArray<Identity<"wholeView">> => {
	switch (relation.kind) {
		case "relation":
		case "closed":
		case "derived":
			return [wholeViewOf(relation)]
		case "closedRelation":
			return []
	}
}

/**
 * installedIdentifiersOf(schema): every PostgreSQL identifier the fresh installation of a schema built by schema(...)
 * or schema.extend names an object by (physical/install/compile.ts Installation `identities`, the census its COMMENTs
 * pass and `grizzle names` reads): its levels' schemas, tables and columns, keys, checks and constraints, indexes,
 * domains, constants and functions, readable or hashed; and the whole view each relation a role may hold whole is read
 * through, which an installation creates where a login's role holds it. Each identity once, in the naming door's order
 * of identities (compareIdentities), with what it spells out. A test of a library that derives names holds each to
 * PostgreSQL's identifier by it. It throws CompileError for a value lawsOf refuses and for a schema whose installation
 * does not compile.
 */
export const installedIdentifiersOf = (schema: AnySchema): ReadonlyArray<InstalledIdentifier> => {
	const installation = orThrow(
		Result.flatMap(lawModel(schema, "installedIdentifiersOf"), (model) => {
			const options = installOptions(model.owned, "pinned")
			return Result.flatMap(basisOf(model, options.codes), (basis) =>
				installationOver(basis, options, silentPhases)
			)
		})
	)
	const identities: ReadonlyArray<Identity<IdentityKind>> = [
		...installation.identities,
		...Object.values(installation.owned.relations).flatMap(wholeViewsOf)
	]
	const distinct = new Map(identities.map((i) => [i.canonical, i] as const))
	return [...distinct.values()]
		.toSorted(compareIdentities)
		.map((i) => Object.freeze({ identifier: i.identifier, display: i.display }))
}

/**
 * What an installed object is, by the identity it is named for (core/identity.ts): its kind, as the naming door mints
 * it (core/ids.ts IdentityKind: `table` for a relation's table, `head` and `unitHead` for a clock's or a unit's head,
 * `ruleLog` for the rule judge's log, `ruleJudge`, `ruleCapture`, `storedUpkeep`, `clockGuard` and so on), and what it
 * spells out (`display`: "relation Graded", "head table of unit Learner").
 */
export interface MappedIdentity {
	readonly kind: IdentityKind
	readonly display: string
}

/**
 * A constraint of an installed table, by its name, and each law a violation of it reports: `native`, an object
 * PostgreSQL holds on the table and checks itself (a key, a CHECK, a foreign key, a unique index, a seal trigger); or
 * `judged`, a rule's name on a table it reads, which the rule judge decides at COMMIT and no object of PostgreSQL's
 * holds (laws/model/model.ts TableConstraintLaw `trigger`).
 */
export interface MappedConstraint {
	readonly kind: "native" | "judged"
	readonly constraint: string
	readonly laws: ReadonlyArray<LawId>
}

/**
 * An installed table, a stored derived relation's and the rule judge's log among them: its PostgreSQL schema and name,
 * which a measure and a plan name it by, what it is (MappedIdentity), and every constraint and constraint trigger the
 * law model and the installer give it, by name in code-unit order, with the laws each discharges.
 */
export interface MappedTable extends MappedIdentity {
	readonly schema: string
	readonly table: string
	readonly constraints: ReadonlyArray<MappedConstraint>
}

/**
 * An installed function or constant: its PostgreSQL schema and name, what it is (MappedIdentity), and the advice it
 * plans its statements under, a PL/pgSQL function's (sql/advice.ts), none for one PostgreSQL inlines or an
 * application declares.
 */
export interface MappedFunction extends MappedIdentity {
	readonly schema: string
	readonly function: string
	readonly advice: { readonly kind: "advised"; readonly advice: string } | { readonly kind: "none" }
}

/**
 * An installation as data (installationMapOf): its tables and its functions, each by schema then name in code-unit
 * order.
 */
export interface InstallationMap {
	readonly tables: ReadonlyArray<MappedTable>
	readonly functions: ReadonlyArray<MappedFunction>
}

/** The name an object of `name` takes in an InstallationMap's order: its schema, then its name. */
const mapKey = (name: ObjectName): string => `${name.schema}\u0000${name.name}`

/**
 * The advice a function's object plans its statements under: its PL/pgSQL function's, none for one PostgreSQL inlines
 * or an application declares, for one installed under no advice (core/advice.ts Unadvised), and for a constant.
 */
const adviceOf = (ddl: ReadonlyArray<ManifestStatement>): MappedFunction["advice"] => {
	const [advice] = ddl.flatMap((s) =>
		s.kind === "createFunction" && s.language === "plpgsql" && typeof s.advice === "string"
			? [s.advice]
			: []
	)
	return advice === undefined ? { kind: "none" } : { kind: "advised", advice }
}

/**
 * installationMapOf(schema): the fresh installation of a schema built by schema(...) or schema.extend as data, compiled
 * as installedIdentifiersOf compiles it: each table its statements create (a relation's, a stored derived relation's,
 * a head's, the rule judge's log, the live source's secret) and each of the deployment's bookkeeping tables in its root
 * schema (deploy/ledger/ledger.ts bookkeepingTables: the migrations ledger, its files and head, the drift proofs), with
 * what it is and the laws each of its constraints and constraint
 * triggers discharges (physical/install/plan.ts constraintLaws); and each function and constant, with what it is and its
 * advice. Each object is mapped by the identity the naming door minted it from (Installation `identified`), never by
 * its identifier, which a column, a check or a table of another schema may share. A test or a budget names what a measure or a plan touched by it (adapter/served/measure.ts names a table by
 * its schema and name), never by an object's COMMENT or a pattern of its name. It throws CompileError for a value
 * lawsOf refuses and for a schema whose installation does not compile.
 */
export const installationMapOf = (schema: AnySchema): InstallationMap => {
	const installation = orThrow(
		Result.flatMap(lawModel(schema, "installationMapOf"), (model) => {
			const options = installOptions(model.owned, "pinned")
			return Result.flatMap(basisOf(model, options.codes), (basis) =>
				installationOver(basis, options, silentPhases)
			)
		})
	)
	const what = (name: Identity<IdentityKind>): MappedIdentity => ({
		kind: name.kind,
		display: name.display
	})
	const constraints = new Map<string, Array<MappedConstraint>>()
	for (const entry of installation.constraintLaws) {
		switch (entry.kind) {
			case "check":
			case "unique":
			case "foreignKey":
			case "seal":
			case "trigger": {
				const of = constraints.get(entry.owner) ?? []
				of.push({
					kind: entry.kind === "trigger" ? "judged" : "native",
					constraint: entry.name,
					laws: entry.laws.map((l) => l.law)
				})
				constraints.set(entry.owner, of)
				break
			}
			case "domainConstraint":
				break
		}
	}
	const tables: Array<MappedTable> = []
	const functions: Array<MappedFunction> = []
	const table = (installedIn: string, name: Identity<IdentityKind>): void => {
		tables.push({
			...what(name),
			schema: installedIn,
			table: name.identifier,
			constraints: (constraints.get(name.identifier) ?? []).toSorted((a, b) =>
				compareStrings(a.constraint, b.constraint)
			)
		})
	}
	for (const object of installation.manifest.objects) {
		const ident = defined(
			installation.identified.get(object.ident),
			`the identity of the manifest's object ${object.ident}`
		)
		if (ident.kind === "table") {
			table(ident.schema.identifier, ident.name)
		} else if (ident.kind === "function") {
			functions.push({
				...what(ident.name),
				schema: ident.schema.identifier,
				function: ident.name.identifier,
				advice: adviceOf(object.ddl)
			})
		}
	}
	for (const bookkeeping of bookkeepingTables) {
		table(installation.names.schema, bookkeeping.identity)
	}
	const byName =
		<T extends { readonly schema: string }>(of: (t: T) => string) =>
		(a: T, b: T) =>
			compareStrings(
				mapKey({ schema: a.schema, name: of(a) }),
				mapKey({ schema: b.schema, name: of(b) })
			)
	return Object.freeze({
		tables: Object.freeze(tables.toSorted(byName((t) => t.table))),
		functions: Object.freeze(functions.toSorted(byName((f) => f.function)))
	})
}
