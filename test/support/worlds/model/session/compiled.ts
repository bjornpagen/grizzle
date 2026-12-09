/**
 * What PostgreSQL holds of a role's world objects in an installation: each one's statement as grizzle compiles and prints
 * it, which the worlds model reads where a migration's world change turns on it (catalog.ts worldObjects). A role's
 * view, filter function or key probe is lowered under the installation's keys and containments, and its statement says
 * what the lowering proves (a DISTINCT dropped where a key makes the rows a set), which the model has no lowering of its
 * own to restate: it reads the statement, and states only which objects there are and what each reads. How many
 * instances of a query entry's view the role's workload reads (viewInstances) is its reads' lowering's as well, so the
 * model reads those off the compile too, as it reads which tables a migration's files read off its draft (rowSteps).
 */

import { Array as Arr, Effect, Option, Order } from "effect"
import { fromEngine } from "#adapter/engine.ts"
import { identifierOf, identity } from "#compiler/core/identity.ts"
import { draftedStatements } from "#compiler/deploy/diff/plan.ts"
import { heldOf } from "#compiler/deploy/diff/privileges.ts"
import type { BoundDraft } from "#compiler/deploy/render/advise.ts"
import { emptySnapshot } from "#compiler/deploy/snapshot/read.ts"
import { recordedDdl, sameRecord, samePrinted } from "#compiler/deploy/snapshot/recorded.ts"
import type { DeploySnapshot } from "#compiler/deploy/snapshot/types.ts"
import {
	directView,
	type NamedRole,
	namedRole,
	type WorldNames,
	worldNames
} from "#compiler/physical/ddl/names.ts"
import { partRecheck, recheckBlock } from "#compiler/physical/ddl/recheck.ts"
import type { Installation } from "#compiler/physical/install/compile.ts"
import { ownRole } from "#compiler/schema/own.ts"
import { roleDescOf } from "#compiler/schema/world.ts"
import { nameKey, type ObjectName, type SqlStatement } from "#compiler/sql/ast.ts"
import { printStatement } from "#compiler/sql/print.ts"
import { identityHooks, Transform } from "#compiler/sql/transform.ts"
import { succeeded } from "#test/support/assert.ts"
import { installationNamesOf } from "#test/support/kernel/naming.ts"
import { noDeclarations } from "#test/support/migrate/kit.ts"
import { buildInstall, type Built } from "#test/support/worlds/execute/build.ts"
import { nextVersion, plannedVersion } from "#test/support/worlds/execute/catalog.ts"
import { samePlain } from "#test/support/worlds/model/session/state.ts"
import type { InstallSpec } from "#test/support/worlds/model/types.ts"

/**
 * Where a role's world object stands among an installation's statements: its view of a role relation (a whole entry's
 * relation or a query entry's name), the `k`-th instance of a query entry's view, from the second (viewInstances), its
 * policy on a table it writes, its read policy on a table it holds whole (physical/ddl/roles.ts Reader), a written
 * query entry's filter function, or its key probe over a key of its target.
 */
export type WorldLocus =
	| { readonly kind: "view"; readonly relation: string }
	| { readonly kind: "instance"; readonly entry: string; readonly k: number }
	| { readonly kind: "policy"; readonly target: string }
	| { readonly kind: "read-policy"; readonly target: string }
	| { readonly kind: "filter"; readonly entry: string }
	| { readonly kind: "key-probe"; readonly entry: string; readonly key: ReadonlyArray<string> }

/** The schema every installation is compiled under to be read here: one name, so two versions' statements compare. */
const compiledSchema = "worlds_model"

/**
 * An installation compiled as `grizzle generate` compiles a first version (execute/catalog.ts plannedVersion), and the
 * snapshot its folder leaves, which a folder to another installation is drafted over (rowSteps).
 */
interface Compiled {
	readonly built: Built
	readonly installation: Installation
	readonly snapshot: DeploySnapshot
}

/** Each installation's compile, made once per InstallSpec value, as baseBuild builds it once. */
const compiles = new WeakMap<InstallSpec, Compiled>()

const compiledOf = (install: InstallSpec): Compiled => {
	const known = compiles.get(install)
	if (known !== undefined) {
		return known
	}
	const compiled = Effect.gen(function* () {
		const built = yield* buildInstall(install, compiledSchema)
		const { plan, generated } = yield* plannedVersion(
			built.base,
			built.drafting,
			compiledSchema,
			emptySnapshot({ schemaName: compiledSchema, schema: compiledSchema }),
			{ step: 0, declarations: noDeclarations }
		)
		return { built, installation: plan.installation, snapshot: generated.snapshot }
	}).pipe(Effect.orDie, Effect.runSync)
	compiles.set(install, compiled)
	return compiled
}

/** A role of a compiled installation, named under the installation's levels. */
const namedOf = (compiled: Compiled, role: string): NamedRole => {
	const value = compiled.built.roles[role]
	const desc = value === undefined ? undefined : roleDescOf(value)
	if (desc === undefined) {
		throw new Error(`the worlds model reads role ${role}, which the installation does not build`)
	}
	const owned = fromEngine(ownRole(desc)).pipe(Effect.orDie, Effect.runSync)
	return succeeded(namedRole(owned, compiled.installation.names.levelSchemas), `role ${role} named`)
}

/** The names of a role's world objects in a compiled installation. */
const namesOf = (compiled: Compiled, role: string): WorldNames =>
	worldNames(namedOf(compiled, role), compiled.installation.names)

/**
 * The name of the `k`-th instance of a role's query entry's view, from the second, in the view's schema
 * (core/identity.ts roleViewInstance, physical/access/world-views.ts `instance`); none for an entry it reads whole.
 */
const instanceName = (named: NamedRole, entry: string, k: number): ObjectName | undefined => {
	const view = named.views.get(entry)
	return view?.kind === "query"
		? {
				schema: identifierOf(view.schema),
				name: identifierOf(identity.roleViewInstance(view.name, k))
			}
		: undefined
}

const sameName = (a: ObjectName, b: ObjectName): boolean =>
	a.schema === b.schema && a.name === b.name

/** Whether a statement creates the world object at `locus` of the role `named`. */
const creates = (compiled: Compiled, named: NamedRole, locus: WorldLocus) => {
	const names = worldNames(named, compiled.installation.names)
	return (s: SqlStatement): boolean => {
		switch (locus.kind) {
			case "view": {
				const view = directView(named, compiled.installation.names)(locus.relation)
				return s.kind === "createView" && sameName(s.name, view)
			}
			case "instance": {
				const name = instanceName(named, locus.entry, locus.k)
				return s.kind === "createView" && name !== undefined && sameName(s.name, name)
			}
			case "policy":
				return (
					s.kind === "createPolicy" &&
					s.name === names.role &&
					sameName(s.table, compiled.installation.names.relation(locus.target))
				)
			case "read-policy":
				return (
					s.kind === "createPolicy" &&
					s.admits.kind === "reads" &&
					s.role === names.role &&
					sameName(s.table, compiled.installation.names.relation(locus.target))
				)
			case "filter":
				return (
					s.kind === "createFunction" && sameName(s.name, names.filterFunction(locus.entry, []))
				)
			case "key-probe":
				return (
					s.kind === "createFunction" &&
					sameName(s.name, names.keyProbe(locus.entry, locus.key, []))
				)
		}
	}
}

/** A world object's place, as a defect names it. */
const locusText = (locus: WorldLocus): string => {
	switch (locus.kind) {
		case "view":
			return `view of ${locus.relation}`
		case "instance":
			return `instance ${locus.k} of the view of ${locus.entry}`
		case "policy":
			return `policy on ${locus.target}`
		case "read-policy":
			return `read policy on ${locus.target}`
		case "filter":
			return `filter function of ${locus.entry}`
		case "key-probe":
			return `key probe of ${locus.entry} over (${Arr.join(locus.key, ", ")})`
	}
}

/**
 * The statement PostgreSQL holds of a role's world object in an installation, as grizzle prints it: the one statement
 * that creates it. The model names only objects the installation creates, so one it names that has none is a defect of
 * the model.
 */
export const heldStatement = (install: InstallSpec, role: string, locus: WorldLocus): string => {
	const compiled = compiledOf(install)
	const statement = Arr.findFirst(
		compiled.installation.statements,
		creates(compiled, namedOf(compiled, role), locus)
	)
	if (Option.isNone(statement)) {
		throw new Error(
			`the worlds model names the ${locusText(locus)} of role ${role}, which the installation does not create`
		)
	}
	return printStatement(statement.value)
}

/**
 * The instances of a role's query entry's view an installation creates past the view itself, the first, each by its
 * place `k` from the second (physical/ddl/roles.ts, core/identity.ts roleViewInstance): a statement of the role's
 * workload reads the view through an instance of its own each time past the first it reads it (sql/bind.ts Binder
 * `#world`), and the installation creates each instance up to the furthest one a statement reads. How often a
 * statement reads the view is its lowering's (an anchored page seeks it once per run of one direction of its completed
 * order, lower/shapes/page/seek.ts, so a key that settles the order before its direction turns leaves it one seek),
 * which the model has no lowering of its own to restate, so it reads them off the compile.
 */
export const viewInstances = (
	install: InstallSpec,
	role: string,
	entry: string
): ReadonlyArray<number> => {
	const compiled = compiledOf(install)
	const named = namedOf(compiled, role)
	const created = (k: number): boolean =>
		Arr.some(
			compiled.installation.statements,
			creates(compiled, named, { kind: "instance", entry, k })
		)
	const from = (k: number): ReadonlyArray<number> => (created(k) ? [k, ...from(k + 1)] : [])
	return from(2)
}

/** An object a statement creates or a GRANT names, by its kind and its schema-qualified name, a function's argument types
 * aside, as a world function is named once. */
const objectNamed = (kind: "TABLE" | "FUNCTION", name: ObjectName): string =>
	`${kind} ${name.schema}.${name.name}`

/**
 * The privileges a role holds in an installation on what no migration creates again under it: each privilege of each
 * GRANT to its role (deploy/diff/privileges.ts heldOf) and each column grant to it, but those on its world objects, a
 * view of it or a world function, which a migration grants right after it creates them, again or anew, and drops with
 * them (deploy/diff/diff.ts regrantWorld). A migration whose role holds other ones here drafts its grants and revokes in
 * Publish.
 */
export const standingGrants = (install: InstallSpec, role: string): ReadonlyArray<string> => {
	const compiled = compiledOf(install)
	const names = namesOf(compiled, role)
	const worlds = new Set(
		Arr.flatMap(compiled.installation.manifest.objects, (o) =>
			o.kind === "view" || o.kind === "worldFunction"
				? Arr.flatMap(o.ddl, (d) =>
						d.kind === "createView"
							? [objectNamed("TABLE", d.name)]
							: d.kind === "createFunction"
								? [objectNamed("FUNCTION", d.name)]
								: []
					)
				: []
		)
	)
	const held = Arr.flatMap(compiled.installation.statements, (s): ReadonlyArray<string> =>
		s.kind === "grant"
			? Arr.flatMap(heldOf(s), (h) =>
					h.grantee.kind === "role" &&
					h.grantee.name === names.role &&
					!(
						(h.object.kind === "TABLE" || h.object.kind === "FUNCTION") &&
						worlds.has(objectNamed(h.object.kind, h.object.name))
					)
						? [h.key]
						: []
				)
			: s.kind === "grantColumns" && s.to === names.role
				? [`${s.privilege} ${s.table.schema}.${s.table.name} (${Arr.join(s.columns, ",")})`]
				: []
	)
	return Arr.sort(Arr.dedupe(held), Order.String)
}

/**
 * The indexes an installation creates of its own (physical/indexes/engine.ts PlannedIndex, `created`), each by its
 * relation, its name and its definition (`shape`): an access index a role's read or a world object asks for, beside the
 * key and enforcement indexes its laws install. Its name hashes its definition and the columns its requests filter
 * beside it (core/identity.ts accessIndex), so two installations can name one definition otherwise.
 */
export const createdIndexes = (
	install: InstallSpec
): ReadonlyArray<{
	readonly relation: string
	readonly name: string
	readonly shape: ReadonlyArray<unknown>
}> =>
	Arr.flatMap(compiledOf(install).installation.indexes, (i) =>
		i.index.kind === "created"
			? [
					{
						relation: i.relation,
						name: i.index.name,
						shape: [i.relation, i.method, i.keys, i.unique, i.rows]
					}
				]
			: []
	)

/**
 * The created indexes a folder from `from` to `to` builds, renames and drops (createdIndexes), as generate pairs the
 * indexes of each table by definition (deploy/diff/declared.ts pairedParts): each of `from` with one of `to` of its own
 * name first, then with one of another name and the same definition, each taken once. A pair of two names is `renamed`
 * in Setup, never built again; one of `to` paired with none is `built` (deploy/diff/diff.ts index), and one of `from`
 * paired with none `dropped` (removed).
 */
export const indexChanges = (
	from: InstallSpec,
	to: InstallSpec
): {
	readonly built: ReadonlyArray<{ readonly relation: string; readonly name: string }>
	readonly renamed: ReadonlyArray<{ readonly relation: string; readonly name: string }>
	readonly dropped: ReadonlyArray<{ readonly relation: string; readonly name: string }>
} => {
	const before = createdIndexes(from)
	const pool = new Map(Arr.map(createdIndexes(to), (i) => [i.name, i] as const))
	const take = (name: string): boolean => pool.delete(name)
	const unnamed = Arr.filter(before, (b) => !take(b.name))
	const paired = Arr.flatMap(unnamed, (b) => {
		const found = Option.getOrUndefined(
			Arr.findFirst([...pool.values()], (i) => samePlain(i.shape, b.shape))
		)
		return found !== undefined && take(found.name) ? [{ from: b, to: found }] : []
	})
	return {
		built: [...pool.values()],
		renamed: Arr.map(paired, (p) => p.to),
		dropped: Arr.filter(unnamed, (b) => !Arr.some(paired, (p) => p.from === b))
	}
}

/**
 * The table storage a folder from `from` to `to` sets and resets: each table's storage parameters are derived from its
 * row's widths and the indexes and writes the compile plans (physical/ddl/fill.ts addTableStorage), which the model has
 * no layout of its own to restate, so it reads each installation's tableStorage objects as it reads its indexes
 * (createdIndexes). One `to` holds that `from` holds under no record alike, storage anew or another, is `set` in
 * Structure; one `from` holds that `to` does not is `reset` among Publish's removals (deploy/diff/diff.ts, a
 * tableStorage's create and its drop).
 */
export const tableStorageChanges = (
	from: InstallSpec,
	to: InstallSpec
): { readonly set: boolean; readonly reset: boolean } => {
	const storage = (install: InstallSpec) =>
		Arr.filter(compiledOf(install).installation.manifest.objects, (o) => o.kind === "tableStorage")
	const before = storage(from)
	const after = storage(to)
	return {
		set: Arr.some(
			after,
			(now) =>
				!Arr.some(
					before,
					(was) => was.ident === now.ident && sameRecord({ ddl: recordedDdl(was) }, now)
				)
		),
		reset: Arr.some(before, (was) => !Arr.some(after, (now) => now.ident === was.ident))
	}
}

/** Each installation's maintenance indexes (maintenanceIndexes), by its laws' places among its base's laws, read once
 * per value. */
const maintenance = new WeakMap<InstallSpec, ReadonlyArray<ReadonlyArray<string>>>()

/**
 * The indexes the maintenance of the law at `at` among an installation's base's laws reads through, by name, in name
 * order: each the installation holds, a key's or enforcement's or one it created, among whose requests is a read of that
 * law's maintenance (ir/law.ts LawIndexRequest justified by the law), where index planning landed it
 * (physical/indexes/engine.ts), a key's index before a created one. A judged law's are its judge's reads
 * (physical/ddl/rules.ts routineRequests), which the judge's advice names (sql/advice.ts), so a migration whose two
 * installations land them on other indexes changes the judge's record and creates it again (deploy/diff/diff.ts
 * ruleJudge); a foreign key's is its reverse lookup (engine.ts reverseRequests).
 */
export const maintenanceIndexes = (install: InstallSpec, at: number): ReadonlyArray<string> => {
	const known = maintenance.get(install)
	if (known !== undefined) {
		return known[at] ?? []
	}
	const compiled = compiledOf(install)
	const names = installationNamesOf(compiled.installation)
	const read = Arr.map(compiled.built.laws, (statement) => {
		const law = names.lawOf(statement)
		return Arr.sort(
			Arr.flatMap(compiled.installation.indexes, (i) =>
				Arr.some(
					i.requests,
					(r) =>
						r.role === "lawMaintenance" &&
						r.justification.kind === "law" &&
						r.justification.law === law
				)
					? [i.index.name]
					: []
			),
			Order.String
		)
	})
	maintenance.set(install, read)
	return read[at] ?? []
}

/** The kinds of a role's world objects: what holds no data and is created again whenever it changes. */
const worldKinds: ReadonlySet<string> = new Set(["view", "worldFunction", "policy"])

/**
 * Whether a migration from `from` to `to` keeps a world object whose record alone changes: a view, a world function or
 * a policy both installations create under one name, whose statements print alike while their records differ, a select
 * core's proof of its rows (sql/ast.ts RowsProof), which prints nothing, the one difference. PostgreSQL holds the same
 * object, so the draft keeps it (deploy/diff/diff.ts sameRead, deploy/snapshot/recorded.ts samePrinted).
 */
export const keepsRecordOnlyChange = (from: InstallSpec, to: InstallSpec): boolean => {
	const before = compiledOf(from).installation.manifest.objects
	return Arr.some(compiledOf(to).installation.manifest.objects, (now) => {
		const was = Arr.findFirst(
			before,
			(o) => worldKinds.has(o.kind) && o.kind === now.kind && o.ident === now.ident
		)
		if (Option.isNone(was)) {
			return false
		}
		const recorded = { ddl: recordedDdl(was.value) }
		return samePrinted(recorded, now) && !sameRecord(recorded, now)
	})
}

/**
 * What a statement of a migration's file does that row security judges, by the relation it does it to: reads its rows
 * (`reads`), or turns its row security on or off (`row-security`).
 */
type RowStep =
	| { readonly kind: "reads"; readonly relation: string }
	| { readonly kind: "row-security"; readonly relation: string; readonly enabled: boolean }

/** The row steps of each folder's files (rowSteps), by the installations it is drafted from and to, drafted once. */
const rowStepsDrafted = new WeakMap<
	InstallSpec,
	WeakMap<InstallSpec, ReadonlyArray<ReadonlyArray<RowStep>>>
>()

/**
 * The row steps of each file of the folder `grizzle generate` drafts from one installation to another, in the files'
 * order, each file's in its own, read off the files as generate writes them (deploy/render/advise.ts AdvisedFile), the
 * folder drafted over the first installation's snapshot (execute/catalog.ts nextVersion), each statement's as its kind
 * states them (statementRowSteps):
 * - a query, a data step's (`step`) or a law's violation check, reads each table it reads FROM, at any depth:
 *   PostgreSQL applies row security to each table a query reads (rewriteHandler.c fireRIRrules);
 * - a CREATE FUNCTION of an SQL body reads each table its body reads FROM: PostgreSQL's SQL validator rewrites the body
 *   as the function is created (pg_proc.c fmgr_sql_validator, under check_function_bodies), as a query's run does;
 * - an ALTER TABLE that enables or disables a table's row security turns it on or off.
 * Every other statement runs no query over a table's rows that row security judges: DDL, a PL/pgSQL body, which the
 * validator only parses, a view's query and a policy's expression, which PostgreSQL stores unrewritten, a constant,
 * whose body reads no table, a CREATE INDEX's or a VALIDATE's scan of a table, a foreign key's validation
 * (ri_triggers.c, run as the table's owner under SECURITY_NOFORCE_RLS), a grant. A statement that writes rows, which
 * would run the table's triggers, a declared function, whose body is the application's text and none of grizzle's, or
 * a read of a table no relation of either installation is, a view's among them, is one no world drafts, and a defect
 * of the model here.
 */
export const rowSteps = (
	from: InstallSpec,
	to: InstallSpec
): ReadonlyArray<ReadonlyArray<RowStep>> =>
	rowStepsDrafted
		.getOrInsertComputed(from, () => new WeakMap())
		.getOrInsertComputed(to, () => draftedRowSteps(from, to))

/** The row steps of each file of a folder (rowSteps), drafted anew. */
const draftedRowSteps = (
	from: InstallSpec,
	to: InstallSpec
): ReadonlyArray<ReadonlyArray<RowStep>> => {
	const before = compiledOf(from)
	const after = compiledOf(to)
	const { generated } = nextVersion(
		after.built.base,
		after.built.drafting,
		compiledSchema,
		before.snapshot,
		1
	).pipe(Effect.orDie, Effect.runSync)
	const tables = new Map(
		Arr.flatMap(
			[
				[from, before],
				[to, after]
			] as const,
			([install, compiled]) =>
				Arr.map(
					install.base.relations,
					(r) => [nameKey(compiled.installation.names.relation(r.name)), r.name] as const
				)
		)
	)
	/** A draft that changes nothing has no file, so no row step. */
	const files = generated.change === "none" ? [] : generated.files
	return Arr.map(files, (advised) => {
		const relationOf = (table: ObjectName): string => {
			const relation = tables.get(nameKey(table))
			if (relation === undefined) {
				throw new Error(
					`the worlds model: ${advised.file.name} names ${table.schema}.${table.name}, no relation of either installation`
				)
			}
			return relation
		}
		return Arr.flatMap(advised.drafts, (draft) =>
			draftRowSteps(draft, advised.file.name, relationOf)
		)
	})
}

/** The row steps of a draft as its file `file` writes it (rowSteps), each table named by its relation. */
const draftRowSteps = (
	draft: BoundDraft,
	file: string,
	relationOf: (table: ObjectName) => string
): ReadonlyArray<RowStep> => {
	switch (draft.kind) {
		case "step":
			return statementRowSteps(draft.statement, file, relationOf)
		case "violation":
			return readsOf((t) => t.plBlock(draft.block), relationOf)
		case "reviewerRecheck":
			return readsOf((t) => t.plBlock(recheckBlock(partRecheck(draft.part))), relationOf)
		case "fill":
			throw new Error(
				`the worlds model: ${file} drafts a fill, which writes rows and runs their triggers`
			)
		case "statement":
		case "alteration":
		case "loss":
		case "confirm":
		case "zones":
			return Arr.flatMap(draftedStatements(draft), (s) => statementRowSteps(s, file, relationOf))
	}
}

/** The row steps of a statement its file `file` writes (rowSteps), by its kind, each kind stating its own. */
const statementRowSteps = (
	s: SqlStatement,
	file: string,
	relationOf: (table: ObjectName) => string
): ReadonlyArray<RowStep> => {
	switch (s.kind) {
		case "select":
			return readsOf((t) => t.statement(s), relationOf)
		case "createFunction":
			return s.language === "sql" ? readsOf((t) => t.expr(s.body), relationOf) : []
		case "alterTable":
			return Arr.flatMap(s.actions, (a): ReadonlyArray<RowStep> =>
				a.kind === "enableRowSecurity" || a.kind === "disableRowSecurity"
					? [
							{
								kind: "row-security",
								relation: relationOf(s.table),
								enabled: a.kind === "enableRowSecurity"
							}
						]
					: []
			)
		case "insert":
		case "update":
		case "delete":
		case "merge":
		case "fillStored":
			throw new Error(
				`the worlds model: ${file} drafts a ${s.kind}, which writes rows and runs their triggers`
			)
		case "createDeclaredFunction":
			throw new Error(
				`the worlds model: ${file} declares a function, whose body is the application's text, none of grizzle's`
			)
		case "revokeConnect":
		case "adoptRole":
		case "alterDefaultPrivileges":
		case "alterDomain":
		case "alterRole":
		case "alterRowType":
		case "begin":
		case "comment":
		case "commit":
		case "createConstant":
		case "createConstraintTrigger":
		case "createDomain":
		case "createExtension":
		case "createImmutableGuardTrigger":
		case "createIndex":
		case "createJudgeMarker":
		case "createSecret":
		case "createPolicy":
		case "createPublication":
		case "createRole":
		case "createRowType":
		case "createSchema":
		case "createStoredTable":
		case "storedTableShape":
		case "createTable":
		case "createTransitionTrigger":
		case "createView":
		case "drop":
		case "dropFunction":
		case "dropIndex":
		case "dropPolicy":
		case "dropPublication":
		case "alterPublication":
		case "dropTrigger":
		case "endHolders":
		case "grant":
		case "grantColumns":
		case "grantRole":
		case "guardBracket":
		case "swapCaptures":
		case "handOverFunction":
		case "lockTable":
		case "packConstant":
		case "rename":
		case "renameColumn":
		case "renameConstraint":
		case "replaceConstant":
		case "revoke":
		case "revokeRole":
		case "rollback":
		case "setConstraintsImmediate":
		case "stubConstant":
			return []
	}
}

/** Each table a statement reads FROM, at any depth, by its relation, met by a walk of the statement (sql/transform.ts). */
const readsOf = (
	walk: (t: Transform) => unknown,
	relationOf: (table: ObjectName) => string
): ReadonlyArray<RowStep> => {
	const read: Array<RowStep> = []
	walk(
		new Transform({
			...identityHooks,
			fromSource: (source) => {
				if (source.kind === "table" || source.kind === "read" || source.kind === "probe") {
					read.push({ kind: "reads", relation: relationOf(source.table) })
				}
				return source
			}
		})
	)
	return read
}
