import { appendAll } from "@bjornpagen/grizzle-text/base/array"
import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	appendNonEmpty,
	extendNonEmpty,
	flatMapNonEmpty,
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import type { DerivedRelationAnalysis } from "#compiler/analysis/derived/analyze.ts"
import type { WorldAnalysis } from "#compiler/analysis/derived/world.ts"
import {
	type CheckedSchema,
	type CheckedEntry,
	type FilteredEntry,
	type RealityWorld,
	type RoleEntry,
	type RoleWorld,
	type RoleWrite,
	probesFounding,
	roleWriteRows
} from "#compiler/analysis/schema.ts"
import { withGenerationInputs } from "#compiler/analysis/theory/fill.ts"
import { hnswPolicy } from "#compiler/check/approximate/policy.ts"
import { installedCarrierUnder } from "#compiler/core/advice.ts"
import { canonicalEquals, catchRefusal, refuse, unwrap } from "#compiler/core/canonical.ts"
import type { CompileError } from "#compiler/core/errors.ts"
import {
	conversionOf,
	type Fitted,
	type Identity,
	identifierOf,
	identity,
	loginIdentity
} from "#compiler/core/identity.ts"
import type { Identifier } from "#compiler/core/ids.ts"
import type { TypeRef, TypeSchema } from "#compiler/core/literal.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import { compareStrings } from "#compiler/core/order.ts"
import {
	coversColumn,
	holdsColumn,
	type RoleGrants,
	type TableHeld,
	type TablePrivilege,
	updatesOf
} from "#compiler/core/privilege.ts"
import { changesThrough } from "#compiler/ir/copies.ts"
import { noneWritten } from "#compiler/ir/derived.ts"
import type { FieldDesc } from "#compiler/ir/desc.ts"
import type { EvidenceCatalog } from "#compiler/ir/evidence.ts"
import { type Family, isCopy } from "#compiler/ir/family.ts"
import type {
	ClosedTheoryRelation,
	LawField,
	NativeColumn,
	RelationInfo,
	TheoryRelation
} from "#compiler/ir/law.ts"
import { baseTypeRef, installedAt, missing } from "#compiler/ir/physical.ts"
import type { DeployPhase, LoginDefault, RoleDefaults } from "#compiler/ir/products.ts"
import type { HeadingColumn } from "#compiler/ir/rel.ts"
import { baseOf, type ScalarType } from "#compiler/ir/scalar.ts"
import { evidenceCatalog, modelViews } from "#compiler/laws/model/catalog.ts"
import type { LawModel, NamedNative } from "#compiler/laws/model/model.ts"
import { lawCatalog, servedCatalog } from "#compiler/physical/access/catalog.ts"
import {
	type RoleWorldViews,
	roleWorldViews,
	viewColumns,
	type WorldView
} from "#compiler/physical/access/world-views.ts"
import { namesConstant } from "#compiler/physical/ddl/constants.ts"
import type { InstallBuilder } from "#compiler/physical/ddl/context.ts"
import { revokedFromPublic } from "#compiler/physical/ddl/definer.ts"
import {
	emptyUse,
	structuralRegex,
	type TextColumnUse,
	type TypeUse,
	columnDomains,
	usedNodes
} from "#compiler/physical/ddl/domains.ts"
import type { InstalledFunction } from "#compiler/physical/ddl/functions.ts"
import { snapshotGuardFunction } from "#compiler/physical/ddl/ledger.ts"
import {
	type InstallNames,
	levelIn,
	type NamedRole,
	type RoleViewName,
	roleView
} from "#compiler/physical/ddl/names.ts"
import {
	claimsEntryFunction,
	claimsReaderFunction,
	sessionSealFunction
} from "#compiler/physical/ddl/session.ts"
import type { StampFunction } from "#compiler/physical/ddl/stamps.ts"
import { roleDefaultSettings, slaSettings } from "#compiler/physical/ddl/startup.ts"
import type { RoleCall, RoleReach } from "#compiler/physical/install/extension.ts"
import { enforcement, type Node, type ObjectSpec } from "#compiler/physical/obligations/graph.ts"
import type { EntryDeletes, HeadStanding } from "#compiler/schema/entry.ts"
import {
	levelPlacesIn,
	type OwnedEntry,
	type OwnedLogin,
	type OwnedRole,
	type OwnedWorldEntry
} from "#compiler/schema/own.ts"
import { noAdvice } from "#compiler/sql/advice.ts"
import type {
	ColumnPrivilege,
	Expr,
	FunctionName,
	Grant,
	GrantColumns,
	Grantee,
	ObjectName,
	PolicyAdmits,
	Privilege,
	RoleSetting,
	Select,
	SqlStatement,
	TextSetting,
	ManifestStatement
} from "#compiler/sql/ast.ts"
import { nameKey } from "#compiler/sql/ast.ts"
import {
	col,
	lit,
	namedType,
	objectName,
	or,
	param,
	provedSelect,
	qualifiedCall,
	table,
	target
} from "#compiler/sql/build.ts"
import { wholeViewAlias } from "#compiler/sql/naming.ts"
import { joinedReach, type Reach } from "#compiler/sql/reach.ts"
import { countsFunction, countsUnder } from "#compiler/write/borrow/counts.ts"
import { borrowFunction, escalatingBorrowFunction } from "#compiler/write/borrow/function.ts"
import { fieldColumns } from "#compiler/write/defined.ts"
import { composedAlone, renderMembership, renderProbes } from "#compiler/write/entry/render.ts"
import { endColumns } from "#compiler/write/family/statements.ts"
import {
	type OutsideProbe,
	probeIdentity,
	probeParams,
	relationUniques
} from "#compiler/write/insert/unique.ts"
import { refusalFunction } from "#compiler/write/refusal.ts"

/** A function a role executes beside its statements' own: a head's stamp function, or a declared function its served
 * programs reach. */
type CalledFunction = StampFunction | InstalledFunction

/**
 * What a role holds beside its statements' own objects: EXECUTE on each function it calls, each once. No role holds
 * any privilege on a head's table (physical/ddl/stamps.ts).
 */
interface Held {
	readonly called: ReadonlyArray<CalledFunction>
}

/**
 * The search settings as login defaults, for a login one of whose roles can name the vector type: pgvector's
 * strict-order iterative scan and its scan bound (check/approximate/policy.ts hnswPolicy), the two search settings
 * grizzle pins.
 */
export const searchPolicySettings: NonEmptyReadonlyArray<TextSetting> = [
	{ parameter: "hnsw.iterative_scan", value: hnswPolicy.iterativeScan },
	{ parameter: hnswPolicy.maxScanTuples.setting, value: String(hnswPolicy.maxScanTuples.value) }
]

/** The statement that loads the vector library in the migration session, so its `hnsw.*` parameters are known when the
 * login defaults store them: a call of one of its C functions on a vector it parses. */
const vectorLibraryLoad = (vectorSchema: TypeSchema): Select =>
	provedSelect(
		"oneRow",
		[
			target(
				qualifiedCall(
					{ kind: "qualified", schema: vectorSchema, name: "vector_dims", volatility: "IMMUTABLE" },
					[lit.text("[1]", namedType(vectorSchema, "vector", []))]
				)
			)
		],
		[],
		[]
	)

/**
 * One installed role, by its declared name: its theory role; each instance past its first of a query entry's view
 * its schema holds beside the view, one for each further time a statement of the workload reads the view (sql/bind.ts
 * Binder `#world`, ReadPlan `instances`), in entry then instance order; and each domain of the installation its served
 * statements name (RoleReach), a claim's, a parameter's or a cast's they coerce a value into among them, whose CHECKs
 * it is granted EXECUTE on what they call of (`roleExecutes`).
 */
export interface InstalledRole {
	readonly name: string
	readonly role: string
	readonly instances: ReadonlyArray<ObjectName>
	readonly coerces: ReadonlyArray<ObjectName>
}

/** One installed login, by its declared name: its PostgreSQL role, and its roles, in name order (addLogin). */
export interface InstalledLogin {
	readonly name: string
	readonly role: Identifier<"login">
	readonly roles: ReadonlyArray<InstalledRole>
}

export interface WorldsPlan {
	/** The logins' defaults, every login's fixed ones and then the search policy's, readied by the vector library's
	 * load (RoleDefaults). */
	readonly roleDefaults: ReadonlyArray<RoleDefaults<ManifestStatement>>
	readonly publicRevokes: ReadonlyArray<ManifestStatement>
	/** The logins, in name order. */
	readonly worlds: ReadonlyArray<InstalledLogin>
}

/** A field of a context an installed role reads, typed against the base: what the installation plans a claim's domain
 * for, which Db.open's admission validates the claim against. */
interface ContextField {
	readonly context: string
	readonly field: string
	readonly desc: FieldDesc
	readonly type: ScalarType
	readonly loc: SourceLoc
}

/** Every field of every context `roles` read (`OwnedRole.contexts`), typed against the base, a context's
 * fields in name order. */
export const contextFieldsOf = (
	checked: CheckedSchema,
	roles: ReadonlyArray<OwnedRole>
): Result.Result<ReadonlyArray<ContextField>, CompileError> =>
	catchRefusal(() =>
		roles.flatMap((role) =>
			Object.values(role.contexts).flatMap((context) =>
				Object.entries(context.fields)
					.toSorted(([a], [b]) => compareStrings(a, b))
					.map(([field, desc]): ContextField => {
						const loc = SourceLoc(`context ${context.name} of role ${role.name}`, [])
						return { context: context.name, field, desc, type: checked.fieldType(desc, loc), loc }
					})
			)
		)
	)

/** A role the installation installs, read against the installed schema: the identity its PostgreSQL role is named by,
 * the view each of its relations is named by (names.ts NamedRole views), and its checked schema over the installed base,
 * built once for every reader of the role. */
export interface CheckedRole {
	readonly theory: Fitted<"role">
	readonly views: NamedRole["views"]
	readonly checked: CheckedSchema<RoleWorld>
}

/** A login the installation installs, with each of its roles read against the installed schema, in the login's order. */
export interface CheckedLogin {
	readonly login: OwnedLogin
	readonly roles: ReadonlyArray<CheckedRole>
}

/** `role`, named under the installation (names.ts namedRole), read against the installed schema `base`: its identity,
 * then its checked schema over the base. */
export const checkedRole = (
	base: CheckedSchema<RealityWorld>,
	role: NamedRole
): Result.Result<CheckedRole, CompileError> =>
	Result.map(base.roleOver(role.owned), (checked) => ({
		theory: role.theory,
		views: role.views,
		checked
	}))

/** Every view column of a query entry a regex refinement types, as a use of its structural text domain: the definition
 * lowering casts such a column to its pattern's domain, so the domain must exist, and
 * it is planned with the schema's others (`planTextDomains`). Every context field an installed role reads that a
 * pattern refines is a use too, placed in use order by its context's and field's conversions, though a context names
 * no object: admission validates its claim against the domain. */
export const worldTextDomainUses = (
	fields: ReadonlyArray<ContextField>,
	roles: ReadonlyArray<CheckedRole>
): ReadonlyArray<TextColumnUse> => {
	const uses: Array<TextColumnUse> = []
	for (const f of fields) {
		const regex = structuralRegex(f.type)
		if (regex === undefined) {
			continue
		}
		uses.push({ regex, table: conversionOf(f.context), column: conversionOf(f.field) })
	}
	for (const { theory, checked } of roles) {
		for (const e of checked.entries) {
			if (e.kind !== "world") {
				continue
			}
			const view = identifierOf(roleView(theory, e.entry))
			for (const c of e.analysis.heading) {
				const regex = structuralRegex(c.type)
				if (regex === undefined) {
					continue
				}
				uses.push({ regex, table: view, column: identifierOf(identity.column(c.name)) })
			}
		}
	}
	return uses
}

/** What the installation of a base's worlds shares: the base checked, and the catalog a writable entry's membership and
 * a role's world views are lowered against. */
interface WorldsContext {
	readonly checked: CheckedSchema
	/** The schema's installed keys and containments, as every compilation sees them, with the derived relations'
	 * inherited keys; the transaction evidence context both lowerings run in admits only what holds at every statement. */
	readonly catalog: EvidenceCatalog
}

const worldsContext = (b: InstallBuilder): WorldsContext => {
	const checked = b.checked
	const catalog = evidenceCatalog({
		laws: b.model,
		views: modelViews(b.model)
	})
	return { checked, catalog }
}

type WholeEntry = Extract<OwnedEntry, { readonly kind: "whole" }>

/**
 * A role relation as the installation reads it: a whole entry over a stored relation with its theory relation, over a
 * closed relation with its theory relation, over a derived relation with its analysis, or a query entry.
 */
type RoleRelation =
	| {
			readonly kind: "stored"
			readonly entry: WholeEntry
			readonly relation: Extract<TheoryRelation, { readonly kind: "relation" }>
	  }
	| { readonly kind: "closed"; readonly entry: WholeEntry; readonly relation: ClosedTheoryRelation }
	| {
			readonly kind: "derived"
			readonly entry: WholeEntry
			readonly analysis: DerivedRelationAnalysis
	  }
	| { readonly kind: "world"; readonly entry: OwnedWorldEntry; readonly analysis: WorldAnalysis }

/** A relation of a role as the installation reads it: a whole entry by the kind of the base relation its checked schema
 * holds, the installed schema's own handle or analysis, or a query entry with its analysis. */
const roleRelation =
	(checked: CheckedSchema) =>
	(e: RoleEntry): RoleRelation => {
		if (e.kind === "world") {
			return { kind: "world", entry: e.entry, analysis: e.analysis }
		}
		const r = e.relation
		switch (r.kind) {
			case "relation":
				return { kind: "stored", entry: e.entry, relation: r }
			case "closed":
				return { kind: "closed", entry: e.entry, relation: r.relation }
			case "derived": {
				/** A role holds a derived relation whole only where its base stores it (schema/own.ts OwnedRole `wholeDerived`). */
				const holding = checked.holding(r.name)
				return {
					kind: "derived",
					entry: e.entry,
					analysis: defined(
						holding?.kind === "stored" ? holding.analysis : undefined,
						`the stored analysis of ${r.name}, which a role holds whole`
					)
				}
			}
		}
	}

/** One role relation's view: its CREATE VIEW, the graph objects it reads, and its columns' types. */
interface ViewPlan {
	readonly create: Extract<SqlStatement, { readonly kind: "createView" }>
	readonly reads: ReadonlyArray<Node<"setup" | "structure">>
	readonly heading: NonEmptyReadonlyArray<HeadingColumn>
}

/** The whole view of a whole entry, Direct SQL's read of it: every column of its table, in heading order, each closed
 * id with its decoded column after it, its table named by an alias of its own (sql/naming.ts wholeViewAlias); no
 * statement grizzle compiles reads it (addWholeViews). */
const wholeView = (
	b: InstallBuilder,
	name: ObjectName,
	relation: string,
	heading: NonEmptyReadonlyArray<HeadingColumn>,
	reads: ReadonlyArray<Node<"setup" | "structure">>
): ViewPlan => {
	const source = b.names.relation(relation)
	const alias = wholeViewAlias(source)
	const columns = viewColumns(
		b.names,
		(of) => b.name(of),
		heading,
		(c) => b.names.column(relation, c.name),
		(c) => col(alias, b.names.column(relation, c.name))
	)
	return {
		create: {
			kind: "createView",
			name,
			columns: mapNonEmpty(columns, (c) => c.name),
			/** Every row and column of what it reads: it hides nothing, so no barrier keeps a reader's quals out. */
			barrier: false,
			query: provedSelect(
				"keyed",
				columns.map((c) => target(c.value)),
				[table(source.schema, source.name, alias)],
				[]
			)
		},
		reads,
		heading
	}
}

/**
 * The view of a query entry, or its `k`-th instance past its first, named `name`, as its role's world view `view` states
 * it (physical/access/world-views.ts roleWorldViews): its body bound under its view scope, or the instance's under its
 * own (WorldView `instanceBody`), behind a security barrier, the facts of its definition, which hides the others, so a
 * barrier keeps a reader's quals after its own. Each identity its name, its columns and its decoded columns are named by
 * is named at the installation's door here (`b.name`), as every object's is.
 */
const worldViewPlan = (
	b: InstallBuilder,
	name: ObjectName,
	view: WorldView,
	k: number
): ViewPlan => {
	const named = k === 1 ? view.binding.name : view.binding.instance(k).name
	if (nameKey(name) !== nameKey(named)) {
		return missing(
			`physical: the world view ${name.schema}.${name.name}, which its role's compile named ${named.schema}.${named.name}`
		)
	}
	const analysis = view.analysis
	for (const c of analysis.heading) {
		b.name(identity.column(c.name))
		if (baseOf(c.type).carrier === "code") {
			b.name(identity.decodedColumn(c.name))
		}
	}
	return {
		create: {
			kind: "createView",
			name,
			columns: view.binding.columns,
			barrier: true,
			query: k === 1 ? view.bound : view.instanceBody(k)
		},
		reads: analysis.reads.flatMap((read) => b.readObjects(read)),
		heading: analysis.heading
	}
}

/** A whole entry over a stored relation or a stored derived relation: one a whole view reads. */
type ViewedWhole = Extract<RoleRelation, { readonly kind: "stored" | "derived" }>

/** The whole view of a relation a whole entry holds, named `name`: its table's every row and column, a stored derived
 * relation's table's among them. */
const wholeViewOf = (b: InstallBuilder, name: ObjectName, r: ViewedWhole): ViewPlan => {
	switch (r.kind) {
		case "stored":
			return wholeView(b, name, r.relation.name, r.relation.fields, b.readObjects(r.relation.name))
		case "derived":
			return wholeView(
				b,
				name,
				r.entry.relation.name,
				r.analysis.heading,
				b.readObjects(r.entry.relation.name)
			)
	}
}

/** A relation's whole view as the installation creates it, once, for every role holding the relation whole: its CREATE
 * VIEW, its node, its columns, and its level's schema of whole views, by name and node. */
interface WholeViewObject {
	readonly create: Extract<SqlStatement, { readonly kind: "createView" }>
	readonly node: Node<"publish">
	readonly heading: NonEmptyReadonlyArray<HeadingColumn>
	readonly schema: { readonly name: string; readonly node: Node<"publish"> }
}

/**
 * The whole views of the installation, Direct SQL's read of a relation a role holds whole (docs/access.md), by their
 * relations' declared names: one per stored relation or stored derived relation some role of `roles` holds whole,
 * named as that role's names name it (names.ts RoleViewName `whole`), the relation's name in its level's schema of whole
 * views, created once with that schema, owned by the owner. No statement grizzle compiles reads one: a role's
 * statements read the table itself (addRole holdWhole). A whole view is its relation's alone, the same view whichever
 * role holds it: every role holding the relation is granted SELECT on it (addRole), and no other.
 */
const addWholeViews = (
	b: InstallBuilder,
	roles: ReadonlyArray<CheckedRole>
): ReadonlyMap<string, WholeViewObject> => {
	/** Each whole view by its relation's name: its name, and its plan under the name it is created by. */
	const held = new Map<
		string,
		{
			readonly view: Extract<RoleViewName, { readonly kind: "whole" }>
			readonly plan: (name: ObjectName) => ViewPlan
		}
	>()
	for (const { views, checked } of roles) {
		for (const r of checked.entries.map(roleRelation(checked))) {
			if ((r.kind !== "stored" && r.kind !== "derived") || held.has(r.entry.name)) {
				continue
			}
			const view = views.get(r.entry.name)
			if (view?.kind !== "whole") {
				return missing(`physical: the whole entry ${r.entry.name} is named no whole view`)
			}
			held.set(r.entry.name, { view, plan: (name) => wholeViewOf(b, name, r) })
		}
	}
	const schemas = new Map<string, WholeViewObject["schema"]>()
	const out = new Map<string, WholeViewObject>()
	for (const [relation, { view, plan: planOf }] of [...held].toSorted(([x], [y]) =>
		compareStrings(x, y)
	)) {
		const schemaName = b.name(view.schema)
		const schema = schemas.getOrInsertComputed(schemaName, () => ({
			name: schemaName,
			node: b.add(
				{
					kind: "viewSchema",
					ident: { kind: "schema", name: view.schema },
					ddl: [{ kind: "createSchema", name: schemaName }],
					reasons: [enforcement(`the whole views of ${view.schema.display}`)],
					phase: "publish"
				},
				[]
			)
		}))
		const plan = planOf(objectName(schemaName, b.name(view.name)))
		const own = emptyUse()
		columnDomains(b, plan.heading, own)
		const node = b.add(
			{
				kind: "view",
				ident: { kind: "view", schema: view.schema, name: view.name },
				ddl: [plan.create],
				reasons: [enforcement(`the whole view of ${relation}`)],
				phase: "publish"
			},
			[schema.node, ...plan.reads, ...usedNodes(own)]
		)
		out.set(relation, { create: plan.create, node, heading: plan.heading, schema })
	}
	return out
}

/** A world function: a writable entry's filter function or one of its key and unique probes, its name and its object. */
interface WorldFunction {
	readonly name: FunctionName
	readonly spec: ObjectSpec<"publish">
}

/**
 * A writable entry's boolean function `named` of `params` (a filter or a probe): SQL, STABLE, SECURITY DEFINER, so it
 * reads its table and its membership as the owner, its value `body`, PUBLIC holding nothing on it; in Publish, the
 * enforcement of `what`.
 */
const worldFunction = (
	b: InstallBuilder,
	named: Identity<"filter" | "keyProbe" | "uniqueProbe">,
	params: ReadonlyArray<{ readonly column: string; readonly type: TypeRef }>,
	body: Expr,
	what: string
): WorldFunction => {
	const ident = b.name(named)
	const name: FunctionName = { schema: b.schema, name: ident, args: params.map((p) => p.type) }
	return {
		name,
		spec: {
			kind: "worldFunction",
			ident: b.qualified("function", named),
			ddl: [
				{
					kind: "createFunction",
					advice: noAdvice,
					language: "sql",
					name: objectName(b.schema, ident),
					volatility: "STABLE",
					parallel: "UNSAFE",
					security: "DEFINER",
					returns: "boolean",
					params: params.map((p) => ({ name: p.column, type: p.type })),
					body
				},
				revokedFromPublic(["ALL"], { kind: "FUNCTION", names: [name] })
			],
			reasons: [enforcement(what)],
			phase: "publish"
		}
	}
}

/**
 * One predicate a narrowed membership admits a row of T by: `filter` over T's row; `over` the same predicate over another
 * row, each field of T it `reads` given by `row`: a family's owner rows, by the columns its group and copies pair with
 * those fields (`translated`).
 */
interface Narrowing {
	readonly filter: Expr
	readonly reads: ReadonlyArray<LawField>
	readonly over: (row: (field: LawField) => Expr) => Expr
}

/**
 * The rows of T a writable entry holds, which its policy holds the role's reads and writes of T to: "every" row, for a
 * whole entry and for a query entry whose filter is none, which narrows nothing the role's grants do not; or a
 * "narrowed" set, the rows any of its `disjuncts` admits: a query entry's with a filter, its one predicate, and the owner
 * rows a role's member writes of several families may touch, each family's (`familyMembership`). Its disjuncts are a
 * set, each once by its structure (`narrowedBy`), so two families filtered alike are one predicate, and two memberships
 * are one where their sets are (`covers`).
 */
export type Membership =
	| { readonly kind: "every" }
	| { readonly kind: "narrowed"; readonly disjuncts: NonEmptyReadonlyArray<Narrowing> }

const everyRow: Membership = { kind: "every" }

/** Whether two predicates are one by their structure (canonicalEquals of their filters over T's row). */
const sameNarrowing = (x: Narrowing, y: Narrowing): boolean => canonicalEquals(x.filter, y.filter)

/** The narrowed membership of `disjuncts`, each once: a disjunct of the same structure as one before it is that one. */
const narrowedBy = (disjuncts: NonEmptyReadonlyArray<Narrowing>): Membership => {
	const [first, ...rest] = disjuncts
	return {
		kind: "narrowed",
		disjuncts: [
			first,
			...rest.filter((d, i) => ![first, ...rest.slice(0, i)].some((e) => sameNarrowing(d, e)))
		]
	}
}

/** A narrowed membership's predicate over T's row: its disjuncts' filters ORed. */
const narrowedFilter = (disjuncts: NonEmptyReadonlyArray<Narrowing>): Expr =>
	or(mapNonEmpty(disjuncts, (d) => d.filter))

/** A narrowed membership's predicate over another row (Narrowing `over`): its disjuncts' ORed. */
export const narrowedOver = (
	disjuncts: NonEmptyReadonlyArray<Narrowing>,
	row: (field: LawField) => Expr
): Expr => or(mapNonEmpty(disjuncts, (d) => d.over(row)))

/** What a writable entry's membership is lowered against: the base it is over, checked, and the schema's catalog, the
 * definitions' (WorldsContext). */
export interface MembershipContext {
	readonly checked: CheckedSchema
	readonly catalog: EvidenceCatalog
}

/**
 * The rows of T a role's writable entry `w` holds (Membership): every row for a whole entry and for a query entry whose
 * filter is none (analysis/schema.ts HeldRows); else the narrowed set, whose predicate over a row of T is the entry's
 * membership there (write/entry/render.ts renderMembership) where its filter reads T's row alone, and the role's filter
 * function's call at the fields of T it reads where it reads another relation, which runs as the owner. One
 * construction serves the installation, whose policy on T holds the role to it (`writePlan`, `addPolicy`), and
 * certification, which reads every read of T the role makes under it (program/isolation/member-facts.ts extractNames).
 */
export const entryMembership = (
	names: InstallNames,
	cx: MembershipContext,
	theory: Fitted<"role">,
	w: RoleWrite
): Membership => {
	const rows = roleWriteRows(w)
	if (rows.kind === "every") {
		return everyRow
	}
	const writable = rows.entry
	const relation = w.target.name
	const tableName = names.relation(relation)
	const column = (field: LawField): string => names.column(relation, field.name)
	const reads = writable.filter.fields
	const fn = identity.filter(theory, w.name).identifier
	const over = (row: (field: LawField) => Expr): Expr =>
		writable.filter.readsOther
			? qualifiedCall(
					{ kind: "qualified", schema: names.schema, name: fn, volatility: "STABLE" },
					reads.map((f) => row(f))
				)
			: unwrap(
					renderMembership(writable, {
						schema: cx.checked,
						names,
						catalog: cx.catalog,
						row: (f) => row(f),
						composing: composedAlone
					})
				)
	return narrowedBy([{ filter: over((f) => col(tableName.name, column(f))), reads, over }])
}

/**
 * The key and unique probes a role's filtered entry installs over its target T (see `addWorlds`), exactly those of T's
 * unique objects (write/insert/unique.ts RelationUniques.probes) its precheck calls (write/entry/precheck.ts). An entry
 * that holds every row of T has none: no fact of T is outside it for one to find (analysis/schema.ts HeldRows). The
 * installation creates each (`writePlan`); certification reads a call of each as reading nothing, the arbitration its
 * addition's insert makes (program/isolation/extract.ts CallReads `nothing`).
 */
export const entryProbes = (model: LawModel, entry: FilteredEntry): ReadonlyArray<OutsideProbe> =>
	relationUniques(
		defined(
			model.relations.get(entry.target.name),
			"a law model holds the laws of every ordinary relation, a writable entry's among them"
		)
	).probes

/** What one role's writable entry installs on its table: its membership, its filter function when its membership
 * reads another relation, its key and unique probes, and its privileges on the table. */
interface WritePlan {
	readonly membership: Membership
	/** The functions it installs: a query entry's filter function when it has one, then its key and unique probes. */
	readonly functions: ReadonlyArray<WorldFunction>
	readonly grants: ReadonlyArray<SqlStatement>
}

/** Whether a role holds column UPDATE on a head field of its writable entry over a mutable T: only on a free one. A key
 * field is the identity an update matches by, a written one is grizzle's family's, which a role that writes the family's
 * member holds UPDATE on as its member writer, or the database's, which PostgreSQL computes or the insert stamps, and a
 * claim-fixed one holds the claim's value in every fact of the world, so the privilege set enforces the world beside the
 * policy's WITH CHECK. */
const takesUpdate: Readonly<Record<HeadStanding, boolean>> = {
	free: true,
	written: false,
	claimFixed: false,
	keyed: false
}

/** The fields of the table a query entry writes that its role may update by its write list, which names an open
 * relation alone: each head field that takes UPDATE (`takesUpdate`). */
const updatableFields = (writable: CheckedEntry): ReadonlyArray<LawField> =>
	[...writable.head.values()].flatMap((h) => (takesUpdate[h.kind] ? [h.field] : []))

/** What a role's write of one entry holds on the table it writes, in the order a GRANT names them: SELECT and INSERT,
 * then UPDATE and DELETE, which only an entry of the write list holds. */
type EntryPrivileges = readonly [
	"SELECT",
	"INSERT",
	...ReadonlyArray<Exclude<TablePrivilege, "SELECT" | "INSERT">>
]

/**
 * The privileges a role's write of one entry holds on the table it writes, by the entry's mode, the one source its
 * grants are built from (`writePlan`) and the borrow rules read (`grantedPrivileges`). By the insert list, SELECT and
 * INSERT alone. By the write list, which names an open relation alone (schema/own.ts writeClosed), mutable inside a
 * unit, UPDATE where it may update a field, a whole entry or a query entry with an updatable field
 * (`updatableFields`), and DELETE where a delete through it deletes rows: a whole entry, or a query entry that is not
 * put-only (schema/entry.ts EntryDeletes).
 */
const entryPrivileges = (w: RoleWrite): EntryPrivileges => {
	switch (w.mode) {
		case "insert":
			return ["SELECT", "INSERT"]
		case "write": {
			if (w.kind === "whole") {
				return ["SELECT", "INSERT", "UPDATE", "DELETE"]
			}
			const updates: ReadonlyArray<"UPDATE"> = isNonEmpty(updatableFields(w.writable))
				? ["UPDATE"]
				: []
			return ["SELECT", "INSERT", ...updates, ...entryDeletes[w.writable.deletes]]
		}
	}
}

/** The DELETE a write list's query entry holds on its table, by what a delete through it does (EntryDeletes). */
const entryDeletes: Readonly<Record<EntryDeletes, ReadonlyArray<"DELETE">>> = {
	rows: ["DELETE"],
	none: []
}

/**
 * One grant a role's installation states on a base relation's table, by the relation's name, each column by its
 * installed identifier: `privileges` on the table, in the order a GRANT names them, or `privilege` on the columns named
 * alone. The one derivation of what a role holds on a table: its GRANTs (`writePlan`, `addRole`) print it, and its
 * RoleGrants (`roleGrants`) fold it.
 */
type TableGrant =
	| {
			readonly kind: "table"
			readonly relation: string
			readonly privileges: NonEmptyReadonlyArray<TablePrivilege>
	  }
	| {
			readonly kind: "columns"
			readonly relation: string
			readonly privilege: ColumnPrivilege
			readonly columns: NonEmptyReadonlyArray<string>
	  }

/**
 * `statements` with each column grant of one grantee, privilege and table one statement, the first of them, holding
 * every column the later ones name: a migration reads a column grant as one unit of its grantee, privilege and table,
 * its columns its value (deploy/diff/diff.ts grants), so a role's entry, family, whole-read and copy grants of one
 * privilege on one table print as the one grant PostgreSQL holds of them. Every other statement stands as it is.
 */
const unitedColumnGrants = (
	statements: ReadonlyArray<SqlStatement>
): ReadonlyArray<SqlStatement> => {
	const keyOf = (g: GrantColumns): string => `${g.to}\u0000${g.privilege}\u0000${nameKey(g.table)}`
	const united = new Map<string, NonEmptyReadonlyArray<string>>()
	for (const s of statements) {
		if (s.kind === "grantColumns") {
			united.set(
				keyOf(s),
				s.columns.reduce<NonEmptyReadonlyArray<string>>(
					(columns, c) => (columns.includes(c) ? columns : extendNonEmpty(columns, [c])),
					united.get(keyOf(s)) ?? [s.columns[0]]
				)
			)
		}
	}
	const printed = new Set<string>()
	return statements.flatMap((s): ReadonlyArray<SqlStatement> => {
		if (s.kind !== "grantColumns" || printed.has(keyOf(s))) {
			return s.kind === "grantColumns" ? [] : [s]
		}
		printed.add(keyOf(s))
		return [{ ...s, columns: defined(united.get(keyOf(s)), `the columns of ${keyOf(s)}`) }]
	})
}

/** The statement of a TableGrant to the role `to`, its relation by its installed table. */
const grantStatement =
	(b: InstallBuilder, to: string) =>
	(g: TableGrant): SqlStatement => {
		const installed = b.names.relation(g.relation)
		switch (g.kind) {
			case "table":
				return {
					kind: "grant",
					privileges: g.privileges,
					on: { kind: "TABLE", names: [installed] },
					to: [{ kind: "role", name: to }]
				}
			case "columns":
				return {
					kind: "grantColumns",
					privilege: g.privilege,
					table: installed,
					columns: g.columns,
					to
				}
		}
	}

/** The grant of `privilege` on `columns` of `relation`, none where `columns` is empty. */
const columnsGrant = (
	relation: string,
	privilege: ColumnPrivilege,
	columns: ReadonlyArray<string>
): ReadonlyArray<TableGrant> =>
	isNonEmpty(columns) ? [{ kind: "columns", relation, privilege, columns }] : []

/**
 * The grants a role's write of one entry holds on the table it writes (`entryPrivileges`). A whole entry's are on the
 * table. A query entry writes by column grants on its fields alone: SELECT of every field, then the drawn law columns
 * grizzle reads, a member's family statement reading its group's last index; INSERT of every column a write names,
 * every field but a generated one, the caller's and those grizzle writes for it (a family's drawn index and count, a
 * fold's accumulator), then the drawn law columns grizzle writes; UPDATE of its updatable fields where its
 * entry holds UPDATE; then DELETE on the table where it holds it. A generated field, which PostgreSQL computes, takes no
 * INSERT or UPDATE.
 */
const entryGrants = (
	natives: ReadonlyArray<NamedNative>,
	w: RoleWrite
): ReadonlyArray<TableGrant> => {
	const relation = w.target.name
	const held = entryPrivileges(w)
	if (w.kind === "whole") {
		return [{ kind: "table", relation, privileges: held }]
	}
	const fields = w.target.fields
	const drawn = drawnColumnsOf(natives, relation)
	const deletes: TableGrant = { kind: "table", relation, privileges: ["DELETE"] }
	return [
		...columnsGrant(relation, "SELECT", [...fields.map((f) => f.column), ...drawn]),
		...columnsGrant(relation, "INSERT", [
			...fields.filter((f) => f.writing.kind !== "generated").map((f) => f.column),
			...drawn
		]),
		...columnsGrant(
			relation,
			"UPDATE",
			held.includes("UPDATE") ? updatableFields(w.writable).map((f) => f.column) : []
		),
		...(held.includes("DELETE") ? [deletes] : [])
	]
}

const writePlan = (
	b: InstallBuilder,
	cx: WorldsContext,
	role: OwnedRole,
	theory: Fitted<"role">,
	w: RoleWrite
): WritePlan => {
	const written = w.target
	const grantee: NonEmptyReadonlyArray<Grantee> = [{ kind: "role", name: identifierOf(theory) }]
	const grant = (privileges: NonEmptyReadonlyArray<Privilege>, on: Grant["on"]): Grant => ({
		kind: "grant",
		privileges,
		on,
		to: grantee
	})
	const grants = entryGrants(b.natives, w).map(grantStatement(b, identifierOf(theory)))
	const rows = roleWriteRows(w)
	if (rows.kind === "every") {
		return { membership: everyRow, functions: [], grants }
	}
	const writable = rows.entry
	const relation = written.name
	const tableName = b.names.relation(relation)
	const column = (field: LawField): string => b.names.column(relation, field.name)
	/** The entry's probes (see `addWorlds`), exactly those of T's unique objects (write/insert/unique.ts
	 * RelationUniques.probes) an entry's precheck calls: whether T holds a fact that conflicts with the submitted values
	 * at one of its unique objects and lies outside the entry's membership, which the policy's own predicate decides
	 * over that row. One key probe per key of T, at the key's values (overlapping at a range field), and one unique probe
	 * per unique object of T no key subsumes, such as a key over a selected side, at the values of the fields it reads,
	 * within its guards on both sides. Each reads T and what the membership reads as the owner, as one rendering
	 * gives it to the installation and the borrow rules alike (write/entry/render.ts renderProbes). */
	const bodyOf = unwrap(
		renderProbes(writable, {
			schema: cx.checked,
			names: b.names,
			catalog: cx.catalog,
			dag: b.model.theory.dag,
			table: tableName,
			column,
			composing: composedAlone
		})
	)
	/** A probe by its identity of its parameters (write/insert/unique.ts probeIdentity, probeParams), each at its base
	 * type, true where a fact of T outside the entry meets them at its object (renderProbes). */
	const probe = (probed: OutsideProbe): WorldFunction => {
		const what =
			probed.kind === "key" ? "the keys" : `the unique object ${identifierOf(probed.object.named)}`
		const allocated = fieldColumns(probeParams(probed), (f, i) => ({
			column: column(f),
			type: baseTypeRef(b.names, f.type),
			position: i + 1
		}))
		const given = (field: LawField): Expr => {
			const p = allocated.of(field)
			return param(p.position, p.type)
		}
		return worldFunction(
			b,
			probeIdentity(theory, w.name, probed),
			allocated.columns,
			bodyOf(probed, given),
			`${what} of the writable entry ${role.name}.${w.name}`
		)
	}
	const probes = entryProbes(b.model, writable).map(probe)
	const probeGrants: ReadonlyArray<SqlStatement> = isNonEmpty(probes)
		? [grant(["EXECUTE"], { kind: "FUNCTION", names: mapNonEmpty(probes, (p) => p.name) })]
		: []
	const membership = entryMembership(b.names, cx, theory, w)
	if (!writable.filter.readsOther) {
		return { membership, functions: probes, grants: [...grants, ...probeGrants] }
	}
	/** The fields of T the membership reads, each with its column and its base type, the type the membership reads it
	 * at and the filter function's parameter's. */
	const fields = writable.filter.fields.map((field) => ({
		column: column(field),
		type: baseTypeRef(b.names, field.type)
	}))
	const body = unwrap(
		renderMembership(writable, {
			schema: cx.checked,
			names: b.names,
			catalog: cx.catalog,
			row: (f, position) => param(position + 1, baseTypeRef(b.names, f.type)),
			composing: composedAlone
		})
	)
	const filter = worldFunction(
		b,
		identity.filter(theory, w.name),
		fields,
		body,
		`the writable entry ${role.name}.${w.name}`
	)
	return {
		membership,
		functions: [filter, ...probes],
		grants: [
			...grants,
			grant(["EXECUTE"], { kind: "FUNCTION", names: [filter.name] }),
			...probeGrants
		]
	}
}

/** A role's writable entry as the row security of the table T it writes reads it, or its member writes as their
 * family's owner T's reads them (`translated`): T, the role and its object, what the policy is for, and the membership. */
interface Writer {
	readonly relation: string
	readonly role: Fitted<"role">
	readonly roleObject: Node<"publish">
	readonly entry: string
	readonly membership: Membership
}

/**
 * A role's read of a table it holds whole and holds no writer of every row on (addRole): under row security its
 * statements read every row of it, as its whole view showed them (addRowSecurity, `FOR SELECT ... USING (true)`), while
 * a narrowed writer of the role on it keeps its writes to its membership.
 */
type Reader = Pick<Writer, "relation" | "role" | "roleObject">

/**
 * The writers of every other table a role's grants let it write (roleTableGrants, the one list its GRANTs print), each a
 * writer of every row: a member whose copies of an owner the role updates its update rewrites (copyGrants), or one
 * whose successors its family statements set, columns its family's laws hold to their owner and their siblings, so no
 * row of one is the role's to choose. A table under row security, another role's filtered entry's, holds the role's
 * write of it to its policy, so every table the role writes has one (addRowSecurity), and none of its writes there
 * matches no row. A table one of the role's entries writes keeps that entry's writer alone (NARROWED-COPY-WRITER,
 * docs/open-work.md).
 */
const tableWriters = (
	role: string,
	{ role: named, roleObject }: Pick<Writer, "role" | "roleObject">,
	writers: ReadonlyArray<Writer>,
	grants: ReadonlyArray<TableGrant>
): ReadonlyArray<Writer> =>
	[...privilegesOf(foldGrants(grants))].flatMap(([relation, kinds]) =>
		(kinds.has("INSERT") || kinds.has("UPDATE") || kinds.has("DELETE")) &&
		!writers.some((w) => w.relation === relation)
			? [
					{
						relation,
						role: named,
						roleObject,
						entry: `${role}'s family writes and copies on ${relation}`,
						membership: everyRow
					}
				]
			: []
	)

/** What one role installs beyond its objects: whether it can name the vector type, its writable entries, whose
 * policies wait for every role's (`addRowSecurity`), and its own schema and its query entries' views in it, none where it
 * holds no query entry, which PUBLIC holds nothing on. */
interface RoleOutcome {
	readonly installed: InstalledRole
	readonly vector: boolean
	readonly writers: ReadonlyArray<Writer>
	readonly readers: ReadonlyArray<Reader>
	readonly schemas: ReadonlyArray<string>
	readonly views: ReadonlyArray<ObjectName>
}

/** The drawn law columns of `relation`, in the law model's order: columns the host writes beside the caller's fields. */
const drawnColumnsOf = (
	natives: ReadonlyArray<NamedNative>,
	relation: string
): ReadonlyArray<string> =>
	natives.flatMap(({ object: o }) =>
		o.kind === "LawColumn" && o.value.kind === "drawn" && o.relation.name === relation
			? [o.column]
			: []
	)

/**
 * The owner columns a member's writer selects on its owner beside its key (`OwnerHold`): its count, its ends
 * (`endColumns`), every column its owner axis carries into its members, which an appended or refilled member copies,
 * and every field a generated one among them is computed from (withGenerationInputs).
 */
const ownerReadColumns = (family: Family): ReadonlyArray<LawField> => {
	const out: Array<LawField> = [family.count]
	const add = (f: LawField): void => {
		if (!out.some((g) => g.name === f.name)) {
			out.push(f)
		}
	}
	for (const f of endColumns(family)) {
		add(f)
	}
	for (const pair of family.axes.owner) {
		if (pair.to.kind === "field") {
			add(pair.to.field)
		}
	}
	return withGenerationInputs(out)
}

/**
 * What a role that writes a member of a family holds on the family's owner O beyond what its own entries grant, and
 * nothing wider. Apart (`apart`), where the role writes O through no entry: column SELECT on its key, the owner fields
 * the group pairs with, and `ownerReadColumns`: its count, its ends and the fields its owner axis copies into members,
 * which the role writes into its own member rows; and column UPDATE, when O is mutable, on exactly what the recount of
 * each family whose member the role writes in full sets (write/family/additions.ts, removals.ts): its count and
 * `endColumns`, a closed member by its insert list, an open one by its write list (`fullyWrittenBy`). No UPDATE on an
 * immutable O, whose family is fixed when it is inserted, nor for a family whose open member the role names under its
 * insert list, which only adds that member's facts and changes nothing beside them, so its program is refused a recount
 * (write/program/insert-only.ts). None of O's other fields. Recounting (`recounting`), where its insert list names O
 * whole, whose table grant holds SELECT and INSERT and no UPDATE: the same column UPDATE, and no column SELECT, which
 * that table grant holds already, so no grant states a column privilege its table's of the same type holds, a fact the
 * catalog's privileges never state apart (adapter/admission/roles.ts reads a column's privilege only where its table's
 * does not hold). A role that writes O whole otherwise holds all of O already and takes none. `families` are the
 * families of O whose member it writes, in the law model's order; each column list is in O's field order.
 */
export type OwnerHold =
	| {
			readonly kind: "apart"
			readonly owner: RelationInfo
			readonly families: NonEmptyReadonlyArray<Family>
			readonly select: ReadonlyArray<LawField>
			readonly update: ReadonlyArray<LawField>
	  }
	| {
			readonly kind: "recounting"
			readonly owner: RelationInfo
			readonly families: NonEmptyReadonlyArray<Family>
			readonly update: ReadonlyArray<LawField>
	  }

/** The families of one owner a role holds (`heldFamilies`), and how its own grant holds that owner (`OwnerHold`). */
interface HeldFamilies {
	readonly families: NonEmptyReadonlyArray<Family>
	readonly own: OwnerHold["kind"]
}

/** The families whose members a role writes (`written`) and whose owner it does not write whole, a table grant holding
 * the owner then (`writePlan`), grouped by owner, in the law model's order of each owner's first family; but an owner
 * its insert list names whole, whose table grant holds no UPDATE, holds each family of it whose recount it makes here
 * too: a mutable owner's whose member it writes in full (`fullyWrittenBy`). */
const heldFamilies = (
	model: LawModel,
	written: ReadonlyArray<RoleWrite>
): ReadonlyArray<HeldFamilies> => {
	const writes = new Set(written.map((w) => w.target.name))
	/** How the role's own grant holds each owner it writes whole: all of it (`covered`), by its write list, or its rows'
	 * insertion alone (`inserted`), by its insert list. */
	const owned = new Map(
		written.flatMap((w) =>
			w.kind === "rows"
				? []
				: [[w.target.name, w.mode === "insert" ? "inserted" : "covered"] as const]
		)
	)
	const full = fullyWrittenBy(written)
	const held = (f: Family): boolean => {
		switch (owned.get(f.owner.name)) {
			case undefined:
				return true
			case "covered":
				return false
			case "inserted":
				return f.owner.mutable && full.has(f.member.name)
		}
	}
	const byOwner = new Map<string, NonEmptyReadonlyArray<Family>>()
	for (const f of model.families) {
		if (writes.has(f.member.name) && held(f)) {
			const at = byOwner.get(f.owner.name)
			byOwner.set(f.owner.name, at === undefined ? [f] : appendNonEmpty(at, f))
		}
	}
	return [...byOwner.values()].map((families) => ({
		families,
		own: owned.get(families[0].owner.name) === "inserted" ? "recounting" : "apart"
	}))
}

/**
 * The relations a role writes in full (`written`): each open one by its write list, and each closed one, whose facts its
 * insert list adds, the one way a closed relation is written. An open relation under its insert list is written short
 * of full: the role only adds its facts and changes nothing beside them.
 */
const fullyWrittenBy = (written: ReadonlyArray<RoleWrite>): ReadonlySet<string> =>
	new Set(written.flatMap((w) => (w.mode === "write" || !w.target.mutable ? [w.target.name] : [])))

/** What a role holds on `owner`, the owner of `held`'s families, `full` the relations it writes in full
 * (`fullyWrittenBy`, `OwnerHold`). */
const holdOn = (owner: RelationInfo, held: HeldFamilies, full: ReadonlySet<string>): OwnerHold => {
	const families = held.families
	const updated = new Set(
		owner.mutable
			? families.flatMap((f) =>
					full.has(f.member.name) ? [f.count.name, ...endColumns(f).map((c) => c.name)] : []
				)
			: []
	)
	const update = owner.fields.filter((field) => updated.has(field.name))
	if (held.own === "recounting") {
		return { kind: "recounting", owner, families, update }
	}
	const selected = new Set(
		families.flatMap((f) => [
			...f.group.map((g) => g.owner.name),
			...ownerReadColumns(f).map((c) => c.name)
		])
	)
	return {
		kind: "apart",
		owner,
		families,
		select: owner.fields.filter((field) => selected.has(field.name)),
		update
	}
}

/** The owners whose members a role writes (`written`), each with what the role holds on it (`OwnerHold`), in the law
 * model's order of their first family, each owner the relation its families name (ir/family.ts Family `owner`), an
 * ordinary relation of the schema. */
export const ownerHolds = (
	model: LawModel,
	written: ReadonlyArray<RoleWrite>
): ReadonlyArray<OwnerHold> =>
	heldFamilies(model, written).map((held) =>
		holdOn(held.families[0].owner, held, fullyWrittenBy(written))
	)

/**
 * The successor columns a role updates on the members it writes (write/family/written.ts seamUpdate), by member
 * relation: each family's successor ‹s›, no tree's, of a mutable owner the role recounts, whose member it writes in
 * full (`fullyWrittenBy`, the member writer's recount `ownerHolds` grants) or whose owner it writes whole with UPDATE,
 * where the family statements that append to and edit its groups set the successor of each group's member before the
 * slots they draw, the one stored member an append changes, as the recount sets the owner's count; none on a relation
 * the role's own grant holds UPDATE on whole. No field: the member's facts change no more than the owner's do, and a
 * closed member's immutability guard holds every field (physical/ddl/immutable.ts).
 */
const seamHolds = (
	model: LawModel,
	written: ReadonlyArray<RoleWrite>
): ReadonlyMap<string, NonEmptyReadonlyArray<string>> => {
	const writes = new Set(written.map((w) => w.target.name))
	const full = fullyWrittenBy(written)
	const whole = new Set(
		written.flatMap((w) =>
			w.kind !== "rows" && entryPrivileges(w).includes("UPDATE") ? [w.target.name] : []
		)
	)
	const out = new Map<string, NonEmptyReadonlyArray<string>>()
	for (const f of model.families) {
		const member = f.member.name
		const recounts = full.has(member) || whole.has(f.owner.name)
		if (
			f.shape.kind !== "tree" &&
			f.owner.mutable &&
			writes.has(member) &&
			recounts &&
			!whole.has(member)
		) {
			const at = out.get(member)
			out.set(member, at === undefined ? [f.next] : appendNonEmpty(at, f.next))
		}
	}
	return out
}

/**
 * The grants a role holds beyond its entries' own (`entryGrants`), on the relations of the families whose members it
 * writes: UPDATE of each member's successors it sets (`seamHolds`), then on each owner of `holds` (`ownerHolds`), SELECT of
 * the columns it reads beside its key and UPDATE of its count and ends where it recounts it.
 */
const familyGrants = (
	model: LawModel,
	written: ReadonlyArray<RoleWrite>,
	holds: ReadonlyArray<OwnerHold>
): ReadonlyArray<TableGrant> => [
	...[...seamHolds(model, written)].flatMap(([member, successors]) =>
		columnsGrant(member, "UPDATE", successors)
	),
	...holds.flatMap((h) => {
		const of = (fields: ReadonlyArray<LawField>): ReadonlyArray<string> =>
			fields.map((f) => f.column)
		return [
			...columnsGrant(h.owner.name, "SELECT", h.kind === "apart" ? of(h.select) : []),
			...columnsGrant(h.owner.name, "UPDATE", of(h.update))
		]
	})
]

/** Folds `g` into `out` (RoleGrants): a table grant holds every column of each of its privileges. */
const foldInto = (out: Map<string, Map<TablePrivilege, TableHeld>>, g: TableGrant): void => {
	const at = out.getOrInsertComputed(g.relation, () => new Map())
	const hold = (privilege: TablePrivilege, held: TableHeld): void => {
		const was = at.get(privilege)
		at.set(
			privilege,
			was === undefined
				? held
				: was.kind === "table" || held.kind === "table"
					? { kind: "table" }
					: { kind: "columns", columns: new Set([...was.columns, ...held.columns]) }
		)
	}
	switch (g.kind) {
		case "table":
			for (const p of g.privileges) {
				hold(p, { kind: "table" })
			}
			return
		case "columns":
			hold(g.privilege, { kind: "columns", columns: new Set(g.columns) })
			return
	}
}

/** `grants` folded by relation and privilege (`foldInto`). */
const foldGrants = (
	grants: ReadonlyArray<TableGrant>
): Map<string, Map<TablePrivilege, TableHeld>> => {
	const out = new Map<string, Map<TablePrivilege, TableHeld>>()
	for (const g of grants) {
		foldInto(out, g)
	}
	return out
}

/**
 * The grants a role's `base` grants (its entries' and families') close over along the chains of owner axes: for each
 * owner it updates, the copies that owner carries into a family's members (ir/copies.ts CopyHops), which its update
 * writes in the same statement (write/family/copies.ts): SELECT of the owner's group key and carried columns, which the
 * update returns, SELECT of the members' group and copies, which the copy write reaches and compares, and UPDATE of the
 * copies, every member that holds one mutable (laws/model/plan.ts `#ownerCopies`). Each column grant names only the
 * columns `base` and the closure before it do not hold.
 */
const copyGrants = (
	model: LawModel,
	base: ReadonlyArray<TableGrant>
): ReadonlyArray<TableGrant> => {
	const held = foldGrants(base)
	const added: Array<TableGrant> = []
	/** Grants `columns` of `relation` under `privilege` where it holds any of them not already, whether it did. */
	const holdsMore = (
		relation: string,
		privilege: ColumnPrivilege,
		columns: ReadonlyArray<string>
	): boolean => {
		const unheld = columns.filter((c) => !holdsColumn(held, relation, privilege, c))
		if (!isNonEmpty(unheld)) {
			return false
		}
		const grant: TableGrant = { kind: "columns", relation, privilege, columns: unheld }
		added.push(grant)
		foldInto(held, grant)
		return true
	}
	for (let grown = true; grown;) {
		grown = false
		for (const hops of model.copies.values()) {
			for (const hop of hops) {
				const owner = hop.family.owner
				const updates = held.get(owner.name)?.get("UPDATE")
				if (updates === undefined) {
					continue
				}
				const changes = changesThrough(owner, (c) => coversColumn(updates, nativeIdent(c)))
				const carried = hop.copies.filter((c) => changes(c.to))
				if (!isNonEmpty(carried)) {
					continue
				}
				const member = hop.family.member.name
				const copies = carried.map((c) => nativeIdent(c.from))
				const ownerRead = holdsMore(owner.name, "SELECT", [
					...hop.family.group.map((g) => g.owner.column),
					...carried.map((c) => nativeIdent(c.to))
				])
				const memberRead = holdsMore(member, "SELECT", [
					...hop.family.group.map((g) => g.member.column),
					...copies
				])
				const memberWrite = holdsMore(member, "UPDATE", copies)
				grown = grown || ownerRead || memberRead || memberWrite
			}
		}
	}
	return added
}

/**
 * The SELECT a role holds on the table of each relation it holds whole, `whole` (`heldWhole`), beyond what its entries
 * and families hold of it (`written`, `holds`; a whole writer's table SELECT holds every column): exactly the
 * relation's fields' columns, every row and column its whole view shows and no law column grizzle adds beside them, so
 * its statements read the table itself (physical/ddl/names.ts worldNames) and a call locks no view (PostgreSQL 19 locks
 * a view's range-table entry at every run of a cached plan, plancache.c AcquireExecutorLocks).
 */
const wholeGrants = (
	model: LawModel,
	written: ReadonlyArray<RoleWrite>,
	holds: ReadonlyArray<OwnerHold>,
	whole: ReadonlyArray<string>
): ReadonlyArray<TableGrant> => {
	const held = foldGrants([
		...written.flatMap((w) => entryGrants(model.natives, w)),
		...familyGrants(model, written, holds)
	])
	return whole.flatMap((relation) => {
		const r = defined(model.theory.relations[relation], `the relation ${relation}, held whole`)
		return r.kind === "closed"
			? missing(`physical: the closed relation ${relation} has no table a role holds whole`)
			: columnsGrant(
					relation,
					"SELECT",
					r.fields.map((f) => f.column).filter((c) => !holdsColumn(held, relation, "SELECT", c))
				)
	})
}

/**
 * The relations a role holds whole that it reads by their tables (`wholeGrants`): each whole entry's stored or stored
 * derived relation, and each anonymous canonical table it reads (`anonymousTables`), in that order.
 */
const heldWhole = (checked: CheckedSchema<RoleWorld>): ReadonlyArray<string> => [
	...checked.entries
		.map(roleRelation(checked))
		.flatMap((r) => (r.kind === "stored" || r.kind === "derived" ? [r.entry.name] : [])),
	...anonymousTables(checked).map((t) => t.name)
]

/**
 * The grants a role's entries (`entryGrants`, each its write plan's, `writePlan`), families (`familyGrants`) and whole
 * reads (`wholeGrants`) state, which its copy grants close over (`copyGrants`).
 */
const baseGrants = (
	model: LawModel,
	written: ReadonlyArray<RoleWrite>,
	holds: ReadonlyArray<OwnerHold>,
	whole: ReadonlyArray<string>
): ReadonlyArray<TableGrant> => [
	...written.flatMap((w) => entryGrants(model.natives, w)),
	...familyGrants(model, written, holds),
	...wholeGrants(model, written, holds, whole)
]

/**
 * Every grant a role's installation states on its base's tables (TableGrant), what its GRANTs print (`addRole`) and its
 * RoleGrants fold (`roleGrants`): its base grants (`baseGrants`), then their closure over the copies the owners it
 * updates carry (`copyGrants`).
 */
const roleTableGrants = (
	model: LawModel,
	written: ReadonlyArray<RoleWrite>,
	holds: ReadonlyArray<OwnerHold>,
	whole: ReadonlyArray<string>
): ReadonlyArray<TableGrant> => {
	const base = baseGrants(model, written, holds, whole)
	return [...base, ...copyGrants(model, base)]
}

/** The RoleGrants of a role over `model` (see RoleGrants), each column by its installed identifier: every grant its
 * installation states on its base's tables (`roleTableGrants`), folded. */
export const roleGrants = (model: LawModel, checked: CheckedSchema<RoleWorld>): RoleGrants => {
	const written = [...checked.world.writes.values()]
	return foldGrants(roleTableGrants(model, written, ownerHolds(model, written), heldWhole(checked)))
}

/** The installed identifier of a native column: a field's column, a law column's own. */
const nativeIdent = (c: NativeColumn): string => (c.kind === "field" ? c.field.column : c.column)

/**
 * Whether a role holds UPDATE on a column of a relation, as its grants hold it (`roleTableGrants`): what an UPDATE the
 * role runs may assign, its anchor among them (laws/model/generation.ts). Its whole reads grant SELECT alone
 * (`wholeGrants`), so its writes and families decide it.
 */
export const roleUpdates = (
	model: LawModel,
	world: RoleWorld
): ((relation: string, column: string) => boolean) => {
	const written = [...world.writes.values()]
	return updatesOf(foldGrants(roleTableGrants(model, written, ownerHolds(model, written), [])))
}

/**
 * The table privileges a role holds on each relation of its base, by the relation's name (`roleGrants`), a column
 * privilege counting as its table's. What the borrow rules read
 * (program/isolation/borrows.ts installationWrites), and a relation's guard with it.
 */
export const grantedPrivileges = (
	model: LawModel,
	checked: CheckedSchema<RoleWorld>
): ReadonlyMap<string, ReadonlySet<TablePrivilege>> => privilegesOf(roleGrants(model, checked))

/** The table privileges `grants` hold on each relation, a column privilege counting as its table's (`grantedPrivileges`). */
const privilegesOf = (grants: RoleGrants): ReadonlyMap<string, ReadonlySet<TablePrivilege>> =>
	new Map([...grants].map(([r, held]) => [r, new Set(held.keys())] as const))

/**
 * The canonical relations a role reads that its base names nowhere (analysis/derived/canonical.ts), an anonymous one or
 * a named one of a level above its base, each through its whole view, by name with their headings, in admission order:
 * each stored one whose table serves the role (analysis/schema.ts CheckedSchema serves), its definition reading only
 * relations the role sees whole (schema/own.ts roleSeesWhole), so its rows are a function of rows the role sees, and a
 * statement of the role reads its table wherever its form stands (ir/derived.ts servedDag). A role that sees a relation
 * one reads narrowed reads none of its table.
 */
const anonymousTables = (
	checked: CheckedSchema<RoleWorld>
): ReadonlyArray<{
	readonly name: string
	readonly heading: NonEmptyReadonlyArray<HeadingColumn>
}> =>
	[...checked.canonical.values()].flatMap((c) =>
		c.holding.kind === "stored" &&
		!Object.hasOwn(checked.world.role.base.relations, c.subject.name) &&
		checked.serves(c.subject.name, noneWritten)
			? [{ name: c.subject.name, heading: c.holding.analysis.heading }]
			: []
	)

/**
 * The field of a family's owner O that a field of its member reads as, for every member: a group field's paired owner
 * key field, or, for a copy, the field of O the owner axis carries into it. The owner axis's foreign key proves each
 * equal; undefined for any other field of the member.
 */
const ownerPaired = (f: Family, field: LawField): LawField | undefined =>
	f.group.find((g) => g.member.name === field.name)?.owner ??
	f.axes.owner
		.flatMap((p) =>
			p.from.kind === "field" && p.from.field.name === field.name && p.to.kind === "field"
				? [p.to.field]
				: []
		)
		.at(0)

/**
 * A member writer's membership on a family F's member as a predicate over F's owner O's row: the rows of O whose groups
 * it admits, the rows of O its family reads and counts may touch. Every field of the member the membership reads is
 * read as the field of O it pairs with (`ownerPaired`), so the predicate holds of O's row exactly when it holds of every
 * member O's group names, a first append's included. A membership reading any other field of the member is refused: no
 * predicate over O's row alone decides it, and one over O's members misses an owner whose first member is appended.
 */
const translated = (
	names: InstallNames,
	role: OwnedRole,
	entry: string,
	f: Family,
	m: Membership
): Membership => {
	if (m.kind === "every") {
		return everyRow
	}
	const paired = (field: LawField): LawField =>
		ownerPaired(f, field) ??
		refuse(
			"UnsupportedOperation",
			role.loc,
			`the role ${role.name} writes ${f.member.name} through ${entry}, a member of the family ${f.id.owner}.${f.id.count}, whose filter reads ${f.member.name}.${field.name}: a family's reads and count updates of ${f.owner.name} hold to the owners its writer's filter admits, and ${field.name} is neither a group field nor a field ${f.owner.name} copies into its members, so no predicate over ${f.owner.name}'s own row decides it; filter ${f.member.name} by ${f.group.map((g) => g.member.name).join(", ")} or a copy of ${f.owner.name}'s fields`
		)
	const ownerTable = names.relation(f.owner.name)
	return narrowedBy(
		mapNonEmpty(m.disjuncts, (d) => {
			const reads = d.reads.map(paired)
			const over = (row: (field: LawField) => Expr): Expr => d.over((field) => row(paired(field)))
			return {
				filter: over((field) => col(ownerTable.name, names.column(f.owner.name, field.name))),
				reads,
				over
			}
		})
	)
}

/** The rows of an owner a role's member writes of several of its families may touch: every row when one family's may,
 * else the rows any family's translated membership admits, the set of their disjuncts (`narrowedBy`): families filtered
 * alike are one predicate. */
const familyMembership = (ms: NonEmptyReadonlyArray<Membership>): Membership => {
	const narrowed = ms.flatMap((m) => (m.kind === "narrowed" ? [m] : []))
	if (narrowed.length < ms.length || !isNonEmpty(narrowed)) {
		return everyRow
	}
	return narrowedBy(flatMapNonEmpty(narrowed, (m) => m.disjuncts))
}

/**
 * The rows of `hold`'s owner O its role's member writes may touch (`familyMembership`), each family's member written
 * through the entry `writerOf` gives it, its membership translated onto O's row (`translated`): what the role's policy on
 * O holds it to where it writes O through no entry of its own, and what its own entry's membership on O must cover
 * where its member writes read O's rows (`readsOwnerRows`, `covers`). One construction serves the installation
 * (`addRole`) and certification, which reads every read of O the role makes under it (program/isolation/member-facts.ts
 * extractNames).
 */
export const holdMembership = (
	names: InstallNames,
	role: OwnedRole,
	hold: OwnerHold,
	writerOf: (member: string) => { readonly entry: string; readonly membership: Membership }
): Membership =>
	familyMembership(
		mapNonEmpty(hold.families, (f) => {
			const member = writerOf(f.member.name)
			return translated(names, role, member.entry, f, member.membership)
		})
	)

/**
 * Whether a role's member writes of `hold`'s families read its owner O's stored rows under the role's own policy on O,
 * which its entry's membership must then cover (`covers`): a mutable O's, whose family reads and count updates match
 * them, and a closed O's whose families' owner axes copy a column of it into their members (ir/family.ts isCopy), each
 * member's insert reading its copy off O's row, so one of a stored O the policy hides is refused on the copy's law
 * beside its family's. A closed O whose families copy none of its columns holds the role by its own policy alone,
 * whatever rows its families' writes touch: its family is fixed when it is inserted (docs/schema.md "A closed owner's
 * family is fixed when the owner is inserted"), so the role holds no UPDATE on it, and no stored row of it the policy
 * hides decides a member write's outcome. A member of an O its stratum inserts, through the entry, whose policy admits
 * it, is drawn on the host from the call's own rows (runtime/write/bind.ts freshOwners); one of a stored O breaks its
 * family's law, seen or hidden: its insert refuses it in the statement where its group holds stored members, read off
 * the member's own rows (write/family/additions.ts joinedArms), and O's deferred foreign key at the commit otherwise,
 * which PostgreSQL checks under no row security, as it checks a caller's field a containment rides the owner axis with.
 */
const readsOwnerRows = (hold: OwnerHold): boolean =>
	hold.owner.mutable || hold.families.some((f) => f.axes.owner.some((p) => isCopy(f, p.from)))

/**
 * Whether a role's own policy on an owner, its entry's membership `own`, already holds the rows its family writes
 * touch, `family`: every row, or the same predicate, the same set of disjuncts by their structure (Membership). Any
 * other pair is refused where its member writes read the owner's rows (`readsOwnerRows`), because no policy can state
 * it exactly.
 * The own policy alone, being narrower, hides owners the role's members name, so its family reads miss them and its
 * count updates match nothing. A second permissive policy ORed beside it is wider than the entry. PostgreSQL grants
 * columns per role per table, not per policy, so the role would read and update its owner entry's columns on owner
 * rows admitted only through the members' translated filter.
 */
const covers = (own: Membership, family: Membership): boolean =>
	own.kind === "every" ||
	(family.kind === "narrowed" &&
		own.disjuncts.length === family.disjuncts.length &&
		own.disjuncts.every((d) => family.disjuncts.some((e) => sameNarrowing(d, e))))

/**
 * The constants a role is granted EXECUTE on, with their objects: every one its statements evaluate, transitively
 * through constants' bodies and domains' base types and CHECKs (InstallBuilder.evaluated), since PostgreSQL checks
 * EXECUTE against the invoker. Its statements evaluate the domains its own statements name, those its columns are typed
 * by, which a write's casts coerce into; every statement on a table it writes or updates an owner's count
 * in, its columns' types and defaults, its CHECKs and generated columns, each cast to a domain in them included, and its
 * indexes' expressions; its policies' predicates; its views' columns, a closed id's decoded name among them; every
 * closed relation's constants, which its queries' closed reads call; every zone roster's names constant, which its
 * queries' Time.wall reads a zone's name from; every library function the installation installs, which its queries
 * may call; and what its served statements reach (`reached`, RoleReach): every type they name and every function they
 * call, read off the statements themselves, so a domain a statement coerces a value into, a claim's decoded into its
 * field's type, a parameter's or a carrier's column's among them, is evaluated whatever the role's relations hold.
 */
const roleExecutes = (
	b: InstallBuilder,
	use: TypeUse,
	written: ReadonlyArray<string>,
	policies: ReadonlyArray<Membership>,
	views: ReadonlyArray<SqlStatement>,
	reached: Pick<Reach, "calls" | "types">
): ReadonlyArray<{ readonly name: FunctionName; readonly node: Node<"setup"> }> =>
	b.evaluated({
		reached,
		statements: [...written.flatMap((relation) => b.evaluatedOn(relation)), ...views],
		predicates: policies.flatMap((m) =>
			m.kind === "narrowed" ? [narrowedFilter(m.disjuncts)] : []
		),
		domains: [...use.domains.values()].map((u) => u.name),
		constants: [
			...Object.values(b.owned.relations).flatMap((r) =>
				r.kind === "closedRelation" ? b.names.closed(r.name).functions.map((f) => f.name) : []
			),
			...Object.values(b.owned.relations).flatMap((r) =>
				r.kind === "closed" && r.roster.order === "zones"
					? [namesConstant(b, r.roster.closed).name]
					: []
			),
			...b.library.map((fn) => b.names.library(fn).name)
		]
	})

/** One role's theory role, its schema and query entries' views where it holds a query entry, its filter functions, key
 * and unique probes and grants, and its writable entries, whose policies `addRowSecurity` adds. A whole entry is read
 * through its relation's whole view (`whole`, addWholeViews), which the role is granted SELECT on, with USAGE on its
 * schema. A roster whole entry has no view: its handles are read as codes, typed by its domain, which the role uses. The
 * filter function a policy calls, then the probes, each come after every relation, type and function their statements
 * read. EXECUTE on what its served statements reach (`reached`), the CHECKs of every domain they coerce into among it,
 * is among its grants, and EXECUTE on each function of `held`. */
const addRole = (
	b: InstallBuilder,
	cx: WorldsContext,
	{ theory: named, views: viewNames, checked }: CheckedRole,
	whole: ReadonlyMap<string, WholeViewObject>,
	login: { readonly role: string; readonly object: Node<"publish"> },
	reached: Pick<Reach, "calls" | "types">,
	{ called: held }: Held,
	{ views: worldViews, instances: instancesRead }: Pick<RoleWorldViews, "views" | "instances">
): RoleOutcome => {
	const instances = new Set(instancesRead.map(nameKey))
	const role = checked.world.role
	const theory = b.name(named)
	const why = [enforcement(`role ${role.name}`)]
	const roleObject = b.add(
		{
			kind: "role",
			ident: { kind: "role", name: named },
			ddl: [
				{ kind: "createRole", name: theory, attributes: { kind: "nologin" } },
				{ kind: "adoptRole", role: theory }
			],
			reasons: why,
			phase: "publish"
		},
		[]
	)
	b.add(
		{
			kind: "membership",
			ident: { kind: "membership", name: named },
			ddl: [{ kind: "grantRole", role: theory, to: login.role }],
			reasons: why,
			phase: "publish"
		},
		[roleObject, login.object]
	)

	const use = emptyUse()
	const grants: Array<SqlStatement> = []
	/** The places among the installation's levels of the role's base's levels, the root's first, each by its name
	 * (schema/own.ts levelPlacesIn), never a prefix, which would hold a level beside the base's, and the schemas of
	 * those levels: its tables, rosters' domains and the installation's own objects, whichever its statements name, live
	 * in them, and no other level's. */
	const places = levelPlacesIn(role.base, b.owned)
	const levels = places.map((i) => installedAt(b.names.levels, i))
	const after: Array<Node<DeployPhase>> = [
		roleObject,
		...places.map((i) => installedAt(b.levelNodes, i))
	]
	const grantee: NonEmptyReadonlyArray<Grantee> = [{ kind: "role", name: theory }]
	const grant = (privileges: NonEmptyReadonlyArray<Privilege>, on: Grant["on"]): Grant => ({
		kind: "grant",
		privileges,
		on,
		to: grantee
	})

	/** The views it reads, each its relation's whole view or its own query entry's, and the schemas they are in, by name:
	 * each whole view's level's, then its own. */
	const read: Array<ObjectName> = []
	const viewStatements: Array<SqlStatement> = []
	const viewSchemas = new Map<string, Node<"publish">>()
	const queries: Array<Extract<RoleRelation, { readonly kind: "world" }>> = []
	/** The relation `name` the role holds whole, `heading` its columns, its statements reading its table itself by the
	 * SELECT its grants hold of it (`wholeGrants`): its heading's domains used, its table created before the role's
	 * grants. */
	const holdWhole = (name: string, heading: NonEmptyReadonlyArray<HeadingColumn>): void => {
		columnDomains(b, heading, use)
		appendAll(after, b.readObjects(name))
	}
	/** The whole view of the relation `name`, Direct SQL's read of it (docs/access.md), granted SELECT, created before the
	 * role's grants, with its schema; the role's statements read the table (holdWhole). */
	const readWhole = (name: string): void => {
		const view = defined(whole.get(name), `the whole view of ${name}`)
		holdWhole(name, view.heading)
		read.push(view.create.name)
		viewStatements.push(view.create)
		viewSchemas.set(view.schema.name, view.schema.node)
		after.push(view.node)
	}
	for (const r of checked.entries.map(roleRelation(checked))) {
		switch (r.kind) {
			case "closed":
				columnDomains(b, r.relation.fields, use)
				break
			case "stored":
			case "derived":
				readWhole(r.entry.name)
				break
			case "world":
				queries.push(r)
				break
		}
	}
	/** Each anonymous canonical table the role reads (`anonymousTables`), which no Direct SQL names, so it has no view:
	 * held whole, its table read by its statements alone. */
	const anonymous = anonymousTables(checked)
	for (const { name, heading } of anonymous) {
		holdWhole(name, heading)
	}
	/** Its own schema, of its query entries' views, which it holds exactly when it holds a query entry. */
	const ownSchema: Array<string> = []
	const ownViews: Array<ObjectName> = []
	const ownInstances: Array<ObjectName> = []
	if (isNonEmpty(queries)) {
		const schemaNamed = identity.roleSchema(named)
		const schema = b.name(schemaNamed)
		const schemaObject = b.add(
			{
				kind: "viewSchema",
				ident: { kind: "schema", name: schemaNamed },
				ddl: [{ kind: "createSchema", name: schema }],
				reasons: why,
				phase: "publish"
			},
			[]
		)
		viewSchemas.set(schema, schemaObject)
		ownSchema.push(schema)
		for (const r of queries) {
			const name = viewNames.get(r.entry.name)
			if (name?.kind !== "query") {
				return missing(`physical: the query entry ${role.name}.${r.entry.name} is named no view`)
			}
			const world = defined(
				worldViews.find((v) => v.entry === r.entry.name),
				`the world view of ${role.name}.${r.entry.name}`
			)
			/** The `k`-th instance of the view, `ident`, the view itself the first, created as its role's world reads it: the
			 * view, then each instance past it the workload reads, from the second, as far as the next is read. */
			const created = (k: number, ident: Identity<"roleView" | "roleViewInstance">): ObjectName => {
				const plan = worldViewPlan(b, objectName(schema, b.name(ident)), world, k)
				const columns = emptyUse()
				columnDomains(b, plan.heading, columns)
				const view = b.add(
					{
						kind: "view",
						ident: { kind: "view", schema: schemaNamed, name: ident },
						ddl: [plan.create],
						reasons: why,
						phase: "publish"
					},
					[schemaObject, ...plan.reads, ...usedNodes(columns)]
				)
				columnDomains(b, plan.heading, use)
				read.push(plan.create.name)
				ownViews.push(plan.create.name)
				viewStatements.push(plan.create)
				after.push(view)
				return plan.create.name
			}
			created(1, name.name)
			for (let k = 2; instances.has(nameKey(world.binding.instance(k).name)); k += 1) {
				ownInstances.push(created(k, identity.roleViewInstance(name.name, k)))
			}
		}
	}
	appendAll(after, viewSchemas.values())

	const writers: Array<Writer> = []
	const written = [...checked.world.writes.values()]
	for (const w of written) {
		const plan = writePlan(b, cx, role, named, w)
		const relation = w.target.name
		columnDomains(b, w.target.fields, use)
		appendAll(grants, plan.grants)
		after.push(b.table(relation))
		const functions = plan.functions.map((fn) => b.add(fn.spec, [b.schemaNode]))
		appendAll(after, functions)
		writers.push({
			relation,
			role: named,
			roleObject,
			entry: `${role.name}.${w.name}`,
			membership: plan.membership
		})
	}
	const holds = ownerHolds(b.model, written)
	const wholeHeld = heldWhole(checked)
	appendAll(
		grants,
		[
			...familyGrants(b.model, written, holds),
			...wholeGrants(b.model, written, holds, wholeHeld),
			...copyGrants(b.model, baseGrants(b.model, written, holds, wholeHeld))
		].map(grantStatement(b, theory))
	)
	for (const hold of holds) {
		const owner = hold.owner.name
		columnDomains(b, hold.update, use)
		after.push(b.table(owner))
		const membership = holdMembership(b.names, role, hold, (member) =>
			defined(
				writers.find((w) => w.relation === member),
				`the writer of ${member}, a member ${role.name} writes`
			)
		)
		const own = writers.find((w) => w.relation === owner)
		if (own === undefined) {
			writers.push({
				relation: owner,
				role: named,
				roleObject,
				entry: `${role.name}'s members of ${owner}'s families`,
				membership
			})
		} else if (readsOwnerRows(hold) && !covers(own.membership, membership)) {
			refuse(
				"UnsupportedOperation",
				role.loc,
				`the role ${role.name} writes ${owner} through ${own.entry}, whose filter narrows it, and members of its families ${hold.families.map((f) => `${f.id.owner}.${f.id.count}`).join(", ")}, whose reads and count updates of ${owner} hold to the owners its member writes admit, which ${own.entry}'s filter does not state: one policy holds the role on ${owner}, so filter ${owner} and its members alike, or write the members of ${owner} through another role`
			)
		}
	}
	for (const writer of tableWriters(
		role.name,
		{ role: named, roleObject },
		writers,
		roleTableGrants(b.model, written, holds, wholeHeld)
	)) {
		writers.push(writer)
	}
	/** Each table it holds whole and holds no writer of every row on, which it reads every row of under row security
	 * (Reader, addRowSecurity): a writer of every row's policy already admits them. */
	const readers: ReadonlyArray<Reader> = wholeHeld.flatMap((relation) =>
		writers.some((w) => w.relation === relation && w.membership.kind === "every")
			? []
			: [{ relation, role: named, roleObject }]
	)
	after.push(b.refusal, b.session.entry, b.session.reader)

	const privileges: Array<ManifestStatement> = [
		grant(["USAGE"], {
			kind: "SCHEMA",
			names: extendNonEmpty<string>(
				[b.schema, identifierOf(b.names.levels[0]), ...levels.slice(1).map(identifierOf)],
				[...viewSchemas.keys()]
			)
		})
	]
	if (use.vector) {
		privileges.push(grant(["USAGE"], { kind: "SCHEMA", names: [b.settings.vectorSchema] }))
	}
	if (isNonEmpty(read)) {
		privileges.push(grant(["SELECT"], { kind: "TABLE", names: read }))
	}
	appendAll(privileges, unitedColumnGrants(grants))
	privileges.push(grant(["EXECUTE"], { kind: "FUNCTION", names: [refusalFunction(b.schema)] }))
	privileges.push(
		grant(["EXECUTE"], {
			kind: "FUNCTION",
			names: [borrowFunction(b.schema), escalatingBorrowFunction(b.schema)]
		})
	)
	if (countsUnder[b.settings.planAdvice] === "held") {
		privileges.push(grant(["EXECUTE"], { kind: "FUNCTION", names: [countsFunction(b.schema)] }))
	}
	privileges.push(
		grant(["EXECUTE"], {
			kind: "FUNCTION",
			names: [claimsEntryFunction(b.schema), claimsReaderFunction(b.schema)]
		})
	)
	const executes = roleExecutes(
		b,
		use,
		[
			...written.map((w) => w.target.name),
			...holds.flatMap((h) => (isNonEmpty(h.update) ? [h.owner.name] : []))
		],
		writers.map((w) => w.membership),
		viewStatements,
		reached
	)
	if (isNonEmpty(executes)) {
		privileges.push(
			grant(["EXECUTE"], { kind: "FUNCTION", names: mapNonEmpty(executes, (e) => e.name) })
		)
	}
	if (isNonEmpty(held)) {
		privileges.push(
			grant(["EXECUTE"], { kind: "FUNCTION", names: mapNonEmpty(held, (h) => h.name) })
		)
	}
	/** The founded probe of each sealed unit the role probes (analysis/schema.ts probesFounding), which its writes'
	 * borrow statements call. */
	const founded = [...b.owned.units.values()]
		.filter((u) => u.sealed && isNonEmpty(u.members) && probesFounding(checked.world, u))
		.map((u) => b.foundedProbe(u.name))
	if (isNonEmpty(founded)) {
		privileges.push(
			grant(["EXECUTE"], { kind: "FUNCTION", names: mapNonEmpty(founded, (f) => f.name) })
		)
	}
	b.add(
		{
			kind: "privileges",
			ident: { kind: "privileges", name: named },
			ddl: privileges,
			reasons: why,
			phase: "publish"
		},
		[
			...after,
			...usedNodes(use),
			...executes.map((e) => e.node),
			...held.map((h) => h.node),
			...founded.map((f) => f.node)
		]
	)
	return {
		installed: {
			name: role.name,
			role: theory,
			instances: ownInstances,
			coerces: b.domainsNamed(reached.types)
		},
		vector: use.vector,
		writers,
		readers,
		schemas: ownSchema,
		views: ownViews
	}
}

const addLogin = (
	b: InstallBuilder,
	cx: WorldsContext,
	{ login, roles }: CheckedLogin,
	whole: ReadonlyMap<string, WholeViewObject>,
	reaches: ReadonlyArray<RoleReach>,
	held: (role: CheckedRole) => Held,
	worldViews: (role: CheckedRole) => Pick<RoleWorldViews, "views" | "instances">
): {
	readonly installed: InstalledLogin
	readonly vector: boolean
	readonly writers: RoleOutcome["writers"]
	readonly readers: RoleOutcome["readers"]
	readonly schemas: ReadonlyArray<string>
	readonly views: ReadonlyArray<ObjectName>
} => {
	const named = loginIdentity(levelIn(b.names.levelSchemas, login.base), login.name, login.loc)
	const role = b.name(named)
	const why = [enforcement(`login ${login.name}`)]
	const roleObject = b.add(
		{
			kind: "role",
			ident: { kind: "role", name: named },
			ddl: [
				{
					kind: "createRole",
					name: role,
					attributes: { kind: "login", connections: login.connections }
				},
				{ kind: "adoptRole", role }
			],
			reasons: why,
			phase: "publish"
		},
		[]
	)
	const to: Grant["to"] = [{ kind: "role", name: role }]
	b.add(
		{
			kind: "privileges",
			ident: { kind: "privileges", name: named },
			ddl: [
				{
					kind: "grant",
					privileges: ["USAGE"],
					on: { kind: "SCHEMA", names: [b.schema] },
					to
				},
				{
					kind: "grant",
					privileges: ["EXECUTE"],
					on: {
						kind: "FUNCTION",
						names: [
							snapshotGuardFunction(b.schema),
							sessionSealFunction(b.schema),
							claimsEntryFunction(b.schema),
							claimsReaderFunction(b.schema)
						]
					},
					to
				}
			],
			reasons: why,
			phase: "publish"
		},
		[roleObject, b.schemaNode, b.snapshotGuard, b.session.seal, b.session.entry, b.session.reader]
	)
	const outcomes = [...roles]
		.toSorted((x, y) => compareStrings(x.checked.world.role.name, y.checked.world.role.name))
		.map((r) =>
			addRole(
				b,
				cx,
				r,
				whole,
				{ role, object: roleObject },
				joinedReach(
					reaches.flatMap((c) =>
						c.login === login.name && c.role === r.checked.world.role.name ? [c.reach] : []
					)
				),
				held(r),
				worldViews(r)
			)
		)
	return {
		installed: {
			name: login.name,
			role,
			roles: outcomes.map((o) => o.installed)
		},
		vector: outcomes.some((o) => o.vector),
		writers: outcomes.flatMap((o) => o.writers),
		readers: outcomes.flatMap((o) => o.readers),
		schemas: outcomes.flatMap((o) => o.schemas),
		views: outcomes.flatMap((o) => o.views)
	}
}

/** A writer's policy predicate: TRUE for a writer that holds every row of T, and a narrowed one's membership. */
const predicateOf = (membership: Membership): Expr => {
	switch (membership.kind) {
		case "every":
			return lit.bool(true)
		case "narrowed":
			return narrowedFilter(membership.disjuncts)
	}
}

/** A policy of a role on a table, `named`, admitting `admits` (CreatePolicy), the enforcement of `what`, after the
 * table, the role and the filter function its predicate calls. */
const addPolicyOf = (
	b: InstallBuilder,
	holder: Reader,
	named: Identity<"policy">,
	admits: PolicyAdmits,
	what: string
): Node<"publish"> =>
	b.add(
		{
			kind: "policy",
			ident: {
				kind: "policy",
				schema: b.names.levelOf(holder.relation),
				relation: b.names.relationNamed(holder.relation),
				name: named
			},
			ddl: [
				{
					kind: "createPolicy",
					name: b.name(named),
					table: b.names.relation(holder.relation),
					role: identifierOf(holder.role),
					admits
				}
			],
			reasons: [enforcement(what)],
			phase: "publish"
		},
		[b.table(holder.relation), holder.roleObject]
	)

/** A writer's policy on the table it writes, named for its role and the table: `FOR ALL TO <role> USING (m) WITH CHECK
 * (m)`, m its predicate. */
const addPolicy = (b: InstallBuilder, w: Writer): Node<"publish"> =>
	addPolicyOf(
		b,
		w,
		identity.policy(w.role, w.relation),
		{ kind: "writes", filter: predicateOf(w.membership) },
		`the writable entry ${w.entry}`
	)

/** A reader's policy on the table it holds whole (Reader): `FOR SELECT TO <role> USING (true)`, every row, no write. */
const addReadPolicy = (b: InstallBuilder, r: Reader): Node<"publish"> =>
	addPolicyOf(
		b,
		r,
		identity.readPolicy(r.role, r.relation),
		{ kind: "reads" },
		`the whole read of ${r.relation}`
	)

/** Row security on each table some writer narrows, after every writer's and reader's policy on it, and on no other
 * table. Under row security a role with no policy on a table reads and writes none of its rows, so every writer of such
 * a table holds its policy, TRUE for one that holds every row, and every reader of it its read of every row (Reader). A
 * table no writer narrows has neither row security nor a policy: each policy would be TRUE, which admits exactly what
 * the role's grants admit, so the grants alone decide its reads and writes. */
const addRowSecurity = (
	b: InstallBuilder,
	writers: ReadonlyArray<Writer>,
	readers: ReadonlyArray<Reader>
): void => {
	const byTable = [...Map.groupBy(writers, (w) => w.relation)].toSorted(([x], [y]) =>
		compareStrings(x, y)
	)
	for (const [relation, on] of byTable) {
		if (on.every((w) => w.membership.kind === "every")) {
			continue
		}
		const policies = [
			...on.map((w) => addPolicy(b, w)),
			...readers.filter((r) => r.relation === relation).map((r) => addReadPolicy(b, r))
		]
		b.add(
			{
				kind: "rowSecurity",
				ident: b.qualifiedOf("rowSecurity", relation, b.names.relationNamed(relation)),
				ddl: [
					{
						kind: "alterTable",
						table: b.names.relation(relation),
						actions: [{ kind: "enableRowSecurity" }]
					}
				],
				reasons: [enforcement(`the writes of ${relation} through filtered query entries`)],
				phase: "publish"
			},
			[b.table(relation), ...policies]
		)
	}
}

/** Worlds: the logins over a schema, their roles, the whole views of the relations they hold whole, each role's schema
 * and query views, grants and policies, the writable entries' filter functions and key and unique probes, the logins'
 * defaults, and the PUBLIC revokes.
 *
 * Every name is minted at the naming door under the installation's identity (`worldNames`): a login's and a role's
 * PostgreSQL roles are cluster-wide. Every role it creates, a login or a theory role, is adopted by the migration
 * identity right after its CREATE ROLE, `GRANT <role> TO CURRENT_USER WITH INHERIT TRUE, SET TRUE` (sql/ast.ts
 * AdoptRole), so the identity, which PostgreSQL grants ADMIN alone on a role it creates, holds its privileges and
 * terminates its backends (`DROP DATABASE ... WITH (FORCE)`); the drift check expects it. Per login over the base, the
 * Publish phase emits:
 *
 * - `CREATE ROLE <login> LOGIN NOINHERIT`: the one credential of a pool, holding no privilege of its own but
 *   USAGE on the base schema, SELECT on the ledger and its head and EXECUTE on the snapshot guard: the fence every
 *   transaction of its Dbs takes as the login, the ledger's lock (deploy/ledger/ledger.ts), the head's read its entry
 *   admits it by, and the guard it calls where that read refuses (physical/ddl/ledger.ts snapshotAdmission);
 * - the login's defaults (`roleDefaultSettings`), as ALTER ROLE ... SET, which PostgreSQL applies at login and never on
 *   SET ROLE, over any default of the database's or the cluster's, and which every session of a login's pool sets
 *   again in its startup options (`loginStartupOptions`): `search_path = pg_catalog, pg_temp` (closedSearchPath), so
 *   no name a login's statement holds resolves through a path anyone else chose, `extra_float_digits = 1` (float text
 *   is shortest round-trip only when it is positive), `DateStyle = 'ISO, YMD'` (date_out writes YYYY-MM-DD, a date's
 *   host text) and lc_monetary, lc_numeric and lc_time at C.UTF-8; and its SLA (`slaSettings`),
 *   `idle_in_transaction_session_timeout = <milliseconds>` and `transaction_timeout` one millisecond past it, its own
 *   declaration's, so PostgreSQL ends a transaction of the login that outlives any call of it, and its locks with it,
 *   though its client is gone. For a login
 *   one of whose roles can name the vector type, the strict-order iterative scan too (`searchPolicySettings`): an
 *   `hnsw.*` parameter is a placeholder until the vector library is loaded in the session, and the migration
 *   identity, which is no superuser, may store one only after that (42501 before), so those defaults are a group of
 *   their own (ir/products.ts RoleDefaults) whose setup loads the library,
 *   `SELECT <ext>.vector_dims('[1]'::<ext>.vector)`, once: it installs nothing, and a migration runs it before the
 *   first of the group's defaults it stores or resets.
 *
 * Once for the installation (`addWholeViews`): for each stored relation or stored derived relation some role holds whole,
 * its whole view, `<wholeSchema>.<relation>`, in its level's schema of whole views, `CREATE SCHEMA <wholeSchema>` (`__<level>_<digest>`), each owned
 * by the owner, so it reads reality as the owner: every row and column of its table, which
 * hides nothing, so it is a plain view, which PostgreSQL flattens into the reader's query, pushing its quals to the
 * table's indexes, so a read through it reads the rows its quals reach. A whole view is its relation's alone, the same view
 * whichever role holds it, so it is created once and granted to every role holding the relation whole.
 *
 * Per role of a login:
 *
 * - `CREATE ROLE <role> NOLOGIN`, its theory role, and `GRANT <role> TO <login> WITH INHERIT FALSE, SET
 *   TRUE`: the login acts as the role only after SET ROLE, which each of the role's transactions does first;
 * - where it holds a query entry, its schema, `CREATE SCHEMA <role schema>`, owned by the owner, and in it one view per
 *   query entry, owned by the owner: its body, the role's world view (physical/access/world-views.ts), lowered as its role's view reads it (`lowerWorldView`),
 *   which reads a context where it stands, `CREATE VIEW ... WITH (security_barrier)`, so no qual a reader adds runs
 *   before its own and no error such a qual raises shows a row outside it. Every closed id column of a view, a whole
 *   view's or a query entry's, is followed by its decoded column, `<field>_name`, its roster's names constant's element
 *   at the code plus one. A roster whole entry has no view: every query reads a roster's handles as codes;
 * - per writable entry on a table T under row security (below), one policy on T, named for the role and T, `FOR ALL TO
 *   <role> USING (m) WITH CHECK (m)`, where m is the entry's membership (`renderMembership`): TRUE for a whole entry
 *   and for a query entry whose filter is none, and for any other query entry `fixed ∧ w` over T's row, an existence
 *   test of that one row, lowered in the transaction context as a view's definition is, which reads each other
 *   relation by its index at the values the row fixes. A membership that
 *   reads another relation is a function's,
 *   `<schema>.<filter>(<T's fields it reads>) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER`, owned by
 *   the owner, which reads reality, never the role's policies, and which the policy and each write's precheck call. One
 *   that reads none is the policy's own predicate. Either reads T's row by T's table name, `"<table>"."<column>"`,
 *   which no item inside the membership takes (a lowering aliases each of its own r<n>), so no column of
 *   T is read as another relation's column of that name;
 * - per writable query entry whose filter is a query, one key probe per key of T, primary and candidate, `<schema>.<key
 *   probe>(<the key's fields at their base types>) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER`, owned by the
 *   owner: whether T holds a fact at the submitted key values (overlapping at a range field) that lies outside the
 *   entry's membership, which the policy's own predicate decides over that row; and one unique probe, alike, per unique
 *   object of T no key subsumes (write/insert/unique.ts OutsideProbe), such as a key over a selected side, over the
 *   fields the object reads: whether such a fact conflicts with the submitted values there, within the object's
 *   predicate. A write's precheck calls each for the facts it submits and refuses a collision with a hidden fact under
 *   the object's law, in the same statement;
 * - its privileges: USAGE on its base's levels' schemas, on the schema of whole views of each relation it holds whole,
 *   on its own schema where it holds one, and on the vector extension's schema when a relation it reads or writes holds
 *   a vector column; on no domain; SELECT on the whole view of each relation it
 *   holds whole and on each of its query entries' views, and on no other view: USAGE on a schema only resolves its
 *   names, and PostgreSQL checks SELECT on each view's own grants, so what a role reads is exactly what it holds. For
 *   each writable entry on T, its grants (`entryGrants`): a whole entry's table SELECT and INSERT, and UPDATE and
 *   DELETE as well by the write list, which names an open relation alone, so a closed relation is never updated or
 *   deleted by privilege (immutable by default is pinned); a query entry's column SELECT on T's fields, column INSERT on
 *   every field but a generated one and on the law columns T's family draws, column UPDATE on its updatable head fields
 *   where its write list holds UPDATE, and DELETE by its write list where T owns no family (schema/entry.ts
 *   EntryDeletes);
 *   EXECUTE on its filter functions and key and unique probes. For each family whose member it writes, on the family's owner O, unless it
 *   writes O whole (`ownerHolds`): column SELECT on O's key, count, ends and the fields its owner axis copies into
 *   members, and, when O is mutable, column UPDATE on what its recount sets, O's count and ends, none on an immutable O, whose family is fixed at insert;
 *   where its insert list names O whole, that column UPDATE alone, its table grant holding SELECT.
 *   EXECUTE on the refusal function, to every role, whatever it writes: a write's statements refuse through it, a
 *   context source refuses an unreadable claims setting through it, and a read-back checks each bare child
 *   it delivers through it (lower/conservative/deliver.ts checkedAttachment), on any role, one that writes nothing among
 *   them; PostgreSQL checks EXECUTE on every function of a plan as the plan starts, a branch never taken included, and
 *   the function reads and writes nothing, so holding it confers nothing. EXECUTE on every constant its statements evaluate,
 *   through constants' bodies and domains' base types and CHECKs alike (`roleExecutes`): every type its served
 *   statements name and every function they call, read off the statements themselves (program/workload/compile.ts
 *   servedReaches), so each domain a statement coerces a value into, a claim decoded into its field's type, a
 *   parameter's, a carrier's column's or a cast's, is evaluated whatever its relations hold; the domains its relations'
 *   columns are typed by (`use.domains`), which a direct statement of the role coerces into, down a domain's base
 *   chain, roster, bits and structural text domains alike; every statement on a table it writes or updates an owner's
 *   count in, its column types, defaults, CHECKs, generated columns and index expressions, each cast to a domain in them
 *   included; its policies' predicates; its views' decoded columns; and every closed relation's constants, which its
 *   queries' closed reads call, and no other constant. No role holds USAGE on a domain:
 *   PostgreSQL checks it only where a statement creates an object of the type (PostgreSQL 19.0, 2026-11-23: a role
 *   holding none cast into a domain, bound a parameter of it, wrote a column of it, called a function of it and read
 *   its arrays, and was refused only a temporary table and a function naming it, 42501), and a role creates no object
 *   of one: a carrier travels in its transaction's settings (write/carriers), no object. TRUNCATE is granted to no
 *   one, and no role holds a privilege on a base table it does not write or own a member of. No theory role is granted
 *   TEMPORARY; each login is, by migrate's sign-in, for the COPY stages it makes as itself, and PUBLIC's, which
 *   PostgreSQL gives every database, the sign-in revokes (sql/catalog.ts signInBlock). EXECUTE on the stamp
 *   function of each head of a relation it holds INSERT on (physical/ddl/stamps.ts addStamps), which each of its inserts
 *   that stamps the head calls, each function named once; no role holds any privilege on a head's table.
 *
 * Row security is enabled on exactly the tables some role writes through a query entry with a filter, once their
 * policies stand, `ALTER TABLE ... ENABLE ROW LEVEL SECURITY`; its owner, the migration identity, bypasses it, and FORCE
 * is never used. A role that writes a family's member and not its owner O is one of O's writers there, its membership
 * on the member translated onto O through the group and the copies (`translated`): it reads and updates exactly the
 * owners whose groups its member writes admit, and a filter that reads any other field of the member is refused, as is
 * a narrowed entry on O that is not the members' translated filter. A table every writer of which holds every row has no
 * row security and no policy: each policy would be TRUE, and the grants already decide every write (`addRowSecurity`).
 *
 * For the schema as a whole: REVOKE ALL ... FROM PUBLIC on every level's schema and every schema of views, every table
 * and view and every domain, and each constant in its own object, so PUBLIC holds nothing on any
 * schema object; and
 * default-privilege resets so future objects grant nothing implicitly: ALTER DEFAULT PRIVILEGES FOR ROLE <owner> IN
 * SCHEMA <schema> REVOKE ALL ON TABLES and ON SEQUENCES FROM PUBLIC, and, because PostgreSQL adds per-schema default
 * ACLs to the global ones and cannot revoke the built-in PUBLIC EXECUTE on functions and USAGE on types per schema,
 * the global ALTER DEFAULT PRIVILEGES FOR ROLE <owner> REVOKE ALL ON FUNCTIONS and ON TYPES FROM PUBLIC. */
export const addWorlds = (
	b: InstallBuilder,
	stamps: ReadonlyMap<string, ReadonlyArray<StampFunction>>,
	revocable: Revocable,
	checkedLogins: ReadonlyArray<CheckedLogin>,
	reaches: ReadonlyArray<RoleReach>,
	calls: {
		readonly calls: ReadonlyArray<RoleCall>
		readonly declared: ReadonlyMap<string, InstalledFunction>
	},
	handed: ReadonlyArray<RoleWorldViews>
): WorldsPlan => {
	const logins = [...checkedLogins].toSorted((x, y) => compareStrings(x.login.name, y.login.name))
	const cx = worldsContext(b)
	/** Reality's catalog, which a role's world views not handed over are computed over (`worldViews`), walked once. */
	const reality = servedCatalog(
		lawCatalog(b.model, b.names),
		[],
		installedCarrierUnder[b.settings.planAdvice]
	)
	const whole = addWholeViews(
		b,
		logins.flatMap((l) => l.roles)
	)
	const loginDefaults: Array<LoginDefault> = []
	const searchDefaults: Array<LoginDefault> = []
	const worlds: Array<InstalledLogin> = []
	const schemas = [...new Set([...whole.values()].map((v) => v.schema.name))]
	const views = [...whole.values()].map((v) => v.create.name)
	const writers: Array<Writer> = []
	const readers: Array<Reader> = []
	for (const login of logins) {
		/** The functions a role calls, each once, by its object: the stamp function of each head of a relation its
		 * grants let it insert into (grantedPrivileges), which every insert of the relation that stamps the head calls,
		 * a scope's once however many of its clocks the role inserts, and each declared function its served programs
		 * reach. */
		const held = ({ checked }: CheckedRole): Held => {
			const role = checked.world.role
			const called = [
				...[...grantedPrivileges(b.model, checked)].flatMap(([relation, privileges]) =>
					privileges.has("INSERT") ? (stamps.get(relation) ?? []) : []
				),
				...calls.calls.flatMap((c) =>
					c.login === login.login.name && c.role === role.name
						? [defined(calls.declared.get(c.function), `the declared function ${c.function}`)]
						: []
				)
			]
			return { called: [...new Map(called.map((f) => [f.node, f] as const)).values()] }
		}
		/** A role's world views and the instances of them its workload reads: the ones its compile computed, which an
		 * extension hands over, else its views computed here by the one function of the role's world
		 * (physical/access/world-views.ts roleWorldViews), once, with no workload to read an instance of one. */
		const worldViews = (role: CheckedRole): Pick<RoleWorldViews, "views" | "instances"> =>
			handed.find(
				(h) => h.login === login.login.name && h.role === role.checked.world.role.name
			) ?? {
				views: roleWorldViews({
					names: b.names,
					evidence: cx.catalog,
					checked: role.checked,
					views: role.views,
					catalog: reality
				}),
				instances: []
			}
		const added = addLogin(b, cx, login, whole, reaches, held, worldViews)
		worlds.push(added.installed)
		appendAll(schemas, added.schemas)
		appendAll(views, added.views)
		appendAll(writers, added.writers)
		appendAll(readers, added.readers)
		const settings = (list: ReadonlyArray<RoleSetting>): ReadonlyArray<LoginDefault> =>
			list.map((setting) => ({ role: added.installed.role, setting }))
		appendAll(loginDefaults, settings([...roleDefaultSettings, ...slaSettings(login.login.sla)]))
		if (added.vector) {
			appendAll(searchDefaults, settings(searchPolicySettings))
		}
	}
	addRowSecurity(b, writers, readers)
	return {
		roleDefaults: [
			...(isNonEmpty(loginDefaults) ? [{ setup: [], defaults: loginDefaults }] : []),
			...(isNonEmpty(searchDefaults)
				? [{ setup: [vectorLibraryLoad(b.names.vectorSchema)], defaults: searchDefaults }]
				: [])
		],
		publicRevokes: publicRevokes(b, { ...revocable, schemas, views }),
		worlds
	}
}

/** What PUBLIC is revoked from beside the base schema: the tables, in the order the installation added them, and the
 * domains, each once, in their installed names' order (publicRevokes), since a domain is installed under the name its
 * definition gives it, which no declared name, nor the order a schema declares or reads it in, moves. A function's own
 * revoke is in its object's statements. */
export interface Revocable {
	readonly tables: ReadonlyArray<ObjectName>
	readonly domains: ReadonlyArray<ObjectName>
}

/** PUBLIC holds no privilege on any schema object, and the owner's future objects grant it nothing: every level's
 * schema, every schema of views, a level's of whole views and a role's of its query entries', every table and view, and
 * every domain. Each default-privilege reset is the
 * current role's, the migration identity's, which owns everything the installation creates. */
const publicRevokes = (
	b: InstallBuilder,
	objects: Revocable & {
		readonly schemas: ReadonlyArray<string>
		readonly views: ReadonlyArray<ObjectName>
	}
): ReadonlyArray<ManifestStatement> => {
	const from: NonEmptyReadonlyArray<Grantee> = [{ kind: "PUBLIC" }]
	const out: Array<ManifestStatement> = [
		{
			kind: "revoke",
			privileges: ["ALL"],
			on: {
				kind: "SCHEMA",
				names: extendNonEmpty(mapNonEmpty(b.names.levels, identifierOf), objects.schemas)
			},
			from
		}
	]
	const tables = [...objects.tables, ...objects.views]
	if (isNonEmpty(tables)) {
		out.push({ kind: "revoke", privileges: ["ALL"], on: { kind: "TABLE", names: tables }, from })
	}
	const domains = [
		...new Map(objects.domains.map((d) => [`${d.schema}\u0000${d.name}`, d] as const))
	]
		.toSorted(([x], [y]) => compareStrings(x, y))
		.map(([, d]) => d)
	if (isNonEmpty(domains)) {
		out.push({
			kind: "revoke",
			privileges: ["ALL"],
			on: { kind: "DOMAIN", names: domains },
			from
		})
	}
	for (const level of b.names.levels) {
		for (const on of ["TABLES", "SEQUENCES"] as const) {
			out.push({
				kind: "alterDefaultPrivileges",
				inSchema: identifierOf(level),
				privileges: ["ALL"],
				on,
				from
			})
		}
	}
	for (const on of ["FUNCTIONS", "TYPES"] as const) {
		out.push({
			kind: "alterDefaultPrivileges",
			inSchema: undefined,
			privileges: ["ALL"],
			on,
			from
		})
	}
	return out
}
