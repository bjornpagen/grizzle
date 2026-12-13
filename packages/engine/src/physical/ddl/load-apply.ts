/**
 * A loaded member's open and apply, installed (BULK-SET LANDING 2): what a login calls to load documents, so a load is
 * its COPYs and one call, in one transaction, as the login, through functions of the installation's apply role
 * (identity.applyRole), never the owner's connection.
 *
 * - The apply role: one per installation, NOLOGIN, adopted by the owner (sql/ast.ts AdoptRole) to give it its
 *   functions, a member of no role and granted to none. It owns each variant's open and apply and the session tables its
 *   open creates, and holds exactly what their bodies read and write (`applyGrants`, sql/grants.ts statementNeeds), so
 *   the one code that runs as it is their fixed text: PostgreSQL refuses SET ROLE inside a SECURITY DEFINER function
 *   (guc.c, "cannot set parameter role within security-definer function"), and no login holds it.
 * - The open of a variant (`openFunction`): its session tables, its stages and its added tables, each made once a session
 *   as the apply role, ON COMMIT DELETE ROWS, no constraint and no index, a stage's INSERT granted to the login's world roles alone,
 *   so the login COPYs into a table it does not own and can neither alter, index, trigger nor drop.
 * - The apply of a variant (`applyFunction`), `__load_apply_<member>_<digest>(documents int4, fingerprint text, reserve int8)`, returning one row
 *   ("__end", "__at", "__refusals"): first the probe of every session table its body names (`stagesOwned`), each a
 *   plain temporary table of this session the apply role owns, else 42501, so no object a login put under a stage's name
 *   (DISCARD TEMP drops every temporary object of the session, whoever owns it: discard.c ResetTempTableNamespace) is
 *   read as the apply role; then the mark (`markSet`); then the body (load/body.ts applyBlock), its refills measured
 *   (`measured`); then SET CONSTRAINTS ALL IMMEDIATE, so every deferred event the apply queued fires under the mark; then
 *   the mark cleared (`markCleared`) and the row returned. The claims are the login's own prologue's, entered in the
 *   same transaction before its COPYs, the one way every Db transaction enters them.
 * - The mark (physical/ddl/definer.ts applyMark): the public `grizzle.apply` and the setting named under the
 *   installation's secret (physical/ddl/secret.ts), both `on` from the mark to its clearing, so no trigger that yields
 *   (definer.ts yieldToApply) acts on the apply's writes, and none of the login's after the call is let through: the
 *   clearing precedes the return, and an error reverts both with its (sub)transaction.
 *
 * @module
 */
import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import {
	concatNonEmpty,
	extendNonEmpty,
	flatMapNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import type { RoutineAdvice } from "#compiler/core/advice.ts"
import { identifierOf, identity } from "#compiler/core/identity.ts"
import type { TypeRef } from "#compiler/core/literal.ts"
import { compareStrings } from "#compiler/core/order.ts"
import type { TableHeld, TablePrivilege } from "#compiler/core/privilege.ts"
import { sqlstates } from "#compiler/core/sqlstate.ts"
import { derivedMapMaxBytes } from "#compiler/core/wire.ts"
import { type ApplyParts, applyBlock, applyVariables, type RefillBody } from "#compiler/load/body.ts"
import {
	type CompiledLoad,
	type CompiledLoadForm,
	loadVariants,
	withTemporary
} from "#compiler/load/compile.ts"
import type { InstallBuilder } from "#compiler/physical/ddl/context.ts"
import { applyMark } from "#compiler/physical/ddl/definer.ts"
import { revokeExecute } from "#compiler/physical/ddl/revoke.ts"
import { prefixAt, secretRead, secretRowAt } from "#compiler/physical/ddl/secret.ts"
import { enforcement, type Node } from "#compiler/physical/obligations/graph.ts"
import { noAdvice } from "#compiler/sql/advice.ts"
import {
	type Expr,
	type Grant,
	type GrantColumns,
	type NameKey,
	nameKey,
	type ObjectName,
	type PlFunction,
	type PlStatement,
	type Select,
	type LoadSessionTable,
} from "#compiler/sql/ast.ts"
import type { ReadCatalog } from "#compiler/sql/bind.ts"
import type { IndexRef, PlanResolver } from "#compiler/sql/index-ref.ts"
import {
	and,
	binary,
	call,
	cast,
	col,
	collationOf,
	eq,
	table as fromTable,
	lit,
	namedType,
	not,
	objectName,
	operandSelect,
	or,
	provedCore,
	provedSelect,
	target,
	types
} from "#compiler/sql/build.ts"
import { applyDatabaseGrants } from "#compiler/sql/catalog.ts"
import { type StatementNeeds, statementNeeds } from "#compiler/sql/grants.ts"
import { installedTypes } from "#compiler/sql/type-schemas.ts"


/** The installation's apply role: its name, and the object every function of it is created after. */
interface ApplyRole {
	readonly role: string
	readonly node: Node<"setup">
}

/**
 * The installation's apply role (the module's doc), created and adopted, with USAGE on each level's schema and the
 * installation's, and TEMPORARY on the database (sql/ast.ts DatabaseGrant), so its open makes the session's tables.
 */
const addApplyRole = (b: InstallBuilder): ApplyRole => {
	const named = identity.applyRole(identifierOf(b.settings.levels[0]))
	const role = b.name(named)
	const node = b.add(
		{
			kind: "applyRole",
			ident: { kind: "role", name: named },
			ddl: [
				{ kind: "createRole", name: role, attributes: { kind: "nologin" } },
				{ kind: "adoptRole", role },
				{
					kind: "grant",
					privileges: ["USAGE"],
					on: { kind: "SCHEMA", names: [b.schema, ...mapNonEmpty(b.names.levels, identifierOf)] },
					to: [{ kind: "role", name: role }]
				},
				{ kind: "databaseGrants", action: "grant", privileges: applyDatabaseGrants, role }
			],
			reasons: [enforcement(`the loads of schema ${b.owned.name}, which its logins call`)],
			phase: "setup"
		},
		b.levelNodes
	)
	return { role, node }
}

/** The ends of a load's apply (load/body.ts ApplyTerms `end`), the values of its type (`addLoadEnd`). */
const loadEnds = ["input", "cut", "refused", "recut"] as const

/** A load's apply's end type: its type, and the object every apply is created after. */
interface LoadEnd {
	readonly type: TypeRef
	readonly node: Node<"setup">
}

/**
 * The type a load's apply ends by (identity.loadEnd): a domain of text whose CHECK admits exactly `loadEnds`, so the
 * row an apply returns holds no other end, and the runner decodes it once at the wire (an end outside them a defect).
 */
const addLoadEnd = (b: InstallBuilder): LoadEnd => {
	const named = identity.loadEnd()
	b.name(named)
	b.name(identity.domainCheck(named))
	const node = b.addType(
		b.names.installation,
		named,
		{
			ddl: [
				{
					kind: "createDomain",
					name: { schema: b.schema, name: identifierOf(named) },
					base: types.text,
					collation: collationOf(types.text),
					constraints: [
						{
							kind: "check",
							name: identifierOf(identity.domainCheck(named)),
							predicate: or(
								mapNonEmpty(loadEnds, (end) =>
									eq({ kind: "domainValue" }, lit.text(end, types.text))
								)
							)
						}
					]
				}
			],
			reasons: [enforcement("the ends of a load's apply")]
		},
		[b.schemaNode]
	)
	return { type: namedType(installedTypes(b.schema), identifierOf(named), []), node }
}

/** The variables of a variant's apply beside the block's (load/body.ts applyVariables): the prefix, a set's text, and the
 * measure's walk (`measured`), and a stage's owner as the probe reads it (`stagesOwned`). */
const wrapperVariables = {
	prefix: "__prefix",
	set: "__set",
	owner: "__stage_owner",
	document: "__m_document",
	side: "__m_side",
	bytes: "__m_bytes",
	sum: "__m_sum",
	current: "__m_current"
} as const

const variable = (name: string): Expr => ({ kind: "plVar", name })

/** The SQLSTATE a refill's measure raises past jsonb's bound (`measured`), which the wrapper's guard catches alone. */
const recutState = sqlstates.grizzleDerivedRecut

/**
 * The read of the session table `name` into `__stage_owner`: where pg_class holds a relation of that name in this
 * session's temporary schema, read by the catalog's (relname, relnamespace) key, one index probe, whether it is a
 * plain temporary table the current user, the apply role, owns; and FOUND whether any stands, so no NULL tells absence.
 */
const ownerRead = (name: string): PlStatement => ({
	kind: "into",
	statement: provedSelect(
		"keyed",
		[
			target(
				and([
					eq(cast(col("c", "relkind"), types.text), lit.text("r", types.text)),
					eq(cast(col("c", "relpersistence"), types.text), lit.text("t", types.text)),
					eq(
						cast(call("pg_get_userbyid", [col("c", "relowner")]), types.text),
						cast({ kind: "user", name: "CURRENT_USER" }, types.text)
					)
				])
			)
		],
		[fromTable("pg_catalog", "pg_class", "c")],
		[
			eq(col("c", "relname"), lit.text(name, types.text)),
			eq(col("c", "relnamespace"), call("pg_my_temp_schema", []))
		]
	),
	into: [wrapperVariables.owner]
})

/** Whether the statement before it found a row (PL/pgSQL's FOUND). */
const found: Expr = { kind: "plSpecial", name: "FOUND" }

/** Whether the table `ownerRead` found is the apply role's own plain temporary table. */
const ownedByUs: Expr = variable(wrapperVariables.owner)

/** The refusal of a session table `name` that is no table the open made, 42501. */
const notOurs = (name: string): PlStatement => ({
	kind: "raise",
	message: `the load's session table ${name} is no table its open made`,
	using: [{ option: "ERRCODE", value: lit.text("insufficient_privilege", types.text) }]
})

/**
 * The probe of one session table `name` (the module's doc): its read (`ownerRead`), and 42501 where none stands or it
 * is no plain temporary table of this session the apply role, the current user, owns.
 */
const stageOwned = (name: string): ReadonlyArray<PlStatement> => [
	ownerRead(name),
	{
		kind: "if",
		branches: [
			{ condition: not(found), body: [notOurs(name)] },
			{ condition: not(ownedByUs), body: [notOurs(name)] }
		],
		else: []
	}
]

/** A session table's name in pg_temp (sql/ast.ts LoadSessionTable). */
const sessionTableName = (t: LoadSessionTable): string => {
	switch (t.kind) {
		case "stage":
			return t.copy.stage
		case "added":
			return t.added.name
		case "carrier":
			return t.carrier.name
	}
}

/**
 * The open of a variant (the module's doc) named `name`, making each of `tables` once a session: where none of its name
 * stands, created (sql/ast.ts PlStatement `createSessionTable`); where the apply role's stands, left; where any other
 * stands, 42501, so a table a login made under its name is never taken for the open's.
 */
const openFunction = (
	name: ObjectName,
	tables: NonEmptyReadonlyArray<LoadSessionTable>,
	inserters: NonEmptyReadonlyArray<string>
): PlFunction => ({
	kind: "createFunction",
	language: "plpgsql",
	runsUnder: "closedPath",
	name,
	params: [],
	returns: "void",
	volatility: "VOLATILE",
	parallel: "UNSAFE",
	security: "DEFINER",
	advice: noAdvice,
	body: {
		declare: [{ name: wrapperVariables.owner, type: types.boolean }],
		body: flatMapNonEmpty(tables, (t): NonEmptyReadonlyArray<PlStatement> => [
			ownerRead(sessionTableName(t)),
			{
				kind: "if",
				branches: [
					{
						condition: not(found),
						body: [{ kind: "createSessionTable", table: t, inserters }]
					},
					{ condition: not(ownedByUs), body: [notOurs(sessionTableName(t))] }
				],
				else: []
			}
		])
	}
})

/** The probe of every session table of `tables` (`stageOwned`), in their order. */
const stagesOwned = (tables: ReadonlyArray<string>): ReadonlyArray<PlStatement> =>
	tables.flatMap(stageOwned)

/** `__set := set_config(<name>, <value>, true)`: the transaction-local setting `name` stated `value`. */
const setTo = (name: Expr, value: string): PlStatement => ({
	kind: "assign",
	target: wrapperVariables.set,
	value: call("set_config", [name, lit.text(value, types.text), lit.bool(true)])
})

/** The name of the setting the mark states under the installation's prefix (definer.ts applyMark `suffix`). */
const secretMark: Expr = binary(
	"||",
	variable(wrapperVariables.prefix),
	lit.text(applyMark.suffix, types.text)
)

/** The mark (the module's doc): the prefix off the secret's row, then both settings on. */
const markSet = (secret: ObjectName): NonEmptyReadonlyArray<PlStatement> => [
	{
		kind: "into",
		statement: provedSelect(
			"oneRow",
			[{ expr: prefixAt("r1"), name: { kind: "derived" } }],
			[secretRead(secret, "r1")],
			[secretRowAt("r1")]
		),
		into: [wrapperVariables.prefix]
	},
	setTo(lit.text(applyMark.public, types.text), applyMark.on),
	setTo(secretMark, applyMark.on)
]

/** The mark cleared (the module's doc): both settings back to the empty text, the secret's first. */
const markCleared: ReadonlyArray<PlStatement> = [
	setTo(secretMark, ""),
	setTo(lit.text(applyMark.public, types.text), "")
]

/**
 * A refill's measure (load/compile.ts CompiledApply `refills` `measure`: rows of load_document, load_side and bytes)
 * walked once in side and document order, each side's running sum, and where one passes jsonb's container bound
 * (core/wire.ts derivedMapMaxBytes) at a document earlier than any found so far, the apply ends `recut` at that
 * document, its sum the refusal's bytes, and the state `recutState` raised, which undoes the writes: the runner applies
 * the documents before it next, and where that document is the apply's first, its share alone passes the bound and it
 * is refused as InputTooLarge `derived`.
 */
const measured = (measure: Select, end: TypeRef): ReadonlyArray<PlStatement> => {
	const v = wrapperVariables
	return [
		{ kind: "assign", target: v.sum, value: lit.int(0, types.bigint) },
		{ kind: "assign", target: v.current, value: lit.text("", types.text) },
		{
			kind: "forQuery",
			variables: [v.document, v.side, v.bytes],
			query: measure,
			body: [
				{
					kind: "if",
					branches: [
						{
							condition: binary("<>", variable(v.side), variable(v.current)),
							body: [
								{ kind: "assign", target: v.sum, value: lit.int(0, types.bigint) },
								{ kind: "assign", target: v.current, value: variable(v.side) }
							]
						}
					],
					else: []
				},
				{ kind: "assign", target: v.sum, value: binary("+", variable(v.sum), variable(v.bytes)) },
				{
					kind: "if",
					branches: [
						{
							condition: binary(
								">",
								variable(v.sum),
								lit.int(BigInt(derivedMapMaxBytes), types.bigint)
							),
							body: [
								{
									kind: "assign",
									target: applyVariables.end,
									value: cast(lit.text("recut", types.text), end)
								},
								{ kind: "assign", target: applyVariables.at, value: variable(v.document) },
								{
									kind: "assign",
									target: applyVariables.refusals,
									value: call("jsonb_build_array", [
										call("jsonb_build_object", [
											lit.text("document", types.text),
											variable(v.document),
											lit.text("bytes", types.text),
											variable(v.sum)
										])
									])
								},
								{
									kind: "raise",
									message: "a refill's change passes what one map holds",
									using: [{ option: "ERRCODE", value: lit.text(recutState, types.text) }]
								}
							]
						}
					],
					else: []
				}
			]
		}
	]
}

/** What a variant's apply is made of: its parts but the refills' measures, each refill's measure rows, and its tables. */
interface ApplyBody {
	readonly parts: Omit<ApplyParts, "refills" | "documents">
	readonly refills: ReadonlyArray<{ readonly statements: RefillBody["statements"]; readonly measure: Select }>
	/** Every session table the body names, by its name in pg_temp: its stages and its added tables. */
	readonly tables: ReadonlyArray<string>
	readonly advice: RoutineAdvice
}

/**
 * The apply's parameters: the input's count of documents (load/body.ts ApplyParts `documents`); the snapshot the
 * login's file was generated at, which its admission compares with the installation's head as a Db's enter does
 * (physical/ddl/ledger.ts snapshotAdmission), never a constant of a body the snapshot's own fingerprint digests; and its
 * borrow's reserve (write/borrow/apply.ts applyBorrow), which the planned graph of the finished installation states
 * and its load file carries.
 */
const applyParams = { documents: "documents", fingerprint: "fingerprint", reserve: "reserve" } as const

/** The types of the apply's parameters, in order (`applyParams`). */
const applyArgs: ReadonlyArray<TypeRef> = [types.integer, types.text, types.bigint]

/**
 * The apply of a variant (the module's doc) named `name`, of `body`, its end of the type `end` (identity.loadEnd), the
 * mark named under the installation's `secret`.
 */
const applyFunction = (
	name: ObjectName,
	body: ApplyBody,
	end: TypeRef,
	secret: ObjectName
): PlFunction => {
	const block = applyBlock(
		{
			...body.parts,
			documents: variable(applyParams.documents),
			refills: body.refills.map((r) => ({ statements: r.statements, measure: measured(r.measure, end) }))
		},
		{ end, refused: sqlstates.grizzleLoadRefused }
	)
	const v = wrapperVariables
	return {
		kind: "createFunction",
		language: "plpgsql",
		runsUnder: "closedPath",
		name,
		params: [
			{ name: applyParams.documents, type: types.integer },
			{ name: applyParams.fingerprint, type: types.text },
			{ name: applyParams.reserve, type: types.bigint }
		],
		returns: {
			table: [
				{ name: applyVariables.end, type: end },
				{ name: applyVariables.at, type: types.integer },
				{ name: applyVariables.refusals, type: types.jsonb }
			]
		},
		volatility: "VOLATILE",
		parallel: "UNSAFE",
		security: "DEFINER",
		advice: body.advice,
		body: {
			declare: [
				...block.declare,
				{ name: v.prefix, type: types.text },
				{ name: v.set, type: types.text },
				{ name: v.owner, type: types.boolean },
				{ name: v.document, type: types.integer },
				{ name: v.side, type: types.text },
				{ name: v.bytes, type: types.bigint },
				{ name: v.sum, type: types.bigint },
				{ name: v.current, type: types.text }
			],
			body: concatNonEmpty(
				stagesOwned(body.tables),
				extendNonEmpty(markSet(secret), [
				{
					kind: "guarded",
					body: block.body,
					sqlstate: recutState,
					handler: [{ kind: "assign", target: v.set, value: lit.text("", types.text) }]
				},
				{ kind: "setConstraints", timing: "immediate", constraints: "all" },
				...markCleared,
				{
					kind: "returnQuery",
					query: operandSelect(
						provedCore(
							"oneRow",
							[
								target(variable(applyVariables.end)),
								target(variable(applyVariables.at)),
								target(variable(applyVariables.refusals))
							],
							[],
							[]
						)
					)
				}
			])
			)
		}
	}
}

/**
 * The needs of the apply role (the module's doc): what every statement of `bodies` needs of each stored table its
 * catalog binds (sql/grants.ts statementNeeds), unioned: a table's privilege where any needs the table's, else the
 * columns each needs. A session's table is none of them (statementNeeds), the open that makes it the apply role's own.
 */
export const applyNeeds = (bodies: ReadonlyArray<ApplyBodyRead>): StatementNeeds => {
	const out = new Map<string, { readonly table: ObjectName; readonly held: Map<TablePrivilege, TableHeld> }>()
	for (const { statement, catalog } of bodies) {
		for (const [relation, needed] of statementNeeds(statement, catalog)) {
			const held = out.getOrInsertComputed(relation, () => ({ table: needed.table, held: new Map() })).held
			for (const [privilege, need] of needed.held) {
				const now = held.get(privilege)
				held.set(
					privilege,
					now === undefined
						? need
						: now.kind === "table" || need.kind === "table"
							? { kind: "table" }
							: { kind: "columns", columns: new Set([...now.columns, ...need.columns]) }
				)
			}
		}
	}
	return out
}

/**
 * The GRANTs of `needs` (`applyNeeds`) to the apply role `role`, each on the table as its bodies name it, in relation
 * order: a table's privilege where a need is the table's, DELETE always; a column privilege on exactly its columns.
 */
const applyGrants = (needs: StatementNeeds, role: string): ReadonlyArray<Grant | GrantColumns> =>
	[...needs]
		.toSorted(([x], [y]) => compareStrings(x, y))
		.flatMap(([, { table, held }]) =>
			[...held].flatMap(([privilege, h]): ReadonlyArray<Grant | GrantColumns> => {
				if (h.kind === "table" || privilege === "DELETE") {
					return [
						{
							kind: "grant",
							privileges: [privilege],
							on: { kind: "TABLE", names: [table] },
							to: [{ kind: "role", name: role }]
						}
					]
				}
				const [c0, ...cs] = [...h.columns].toSorted(compareStrings)
				return c0 === undefined
					? []
					: [{ kind: "grantColumns", privilege, table, columns: [c0, ...cs], to: role }]
			})
		)

/** The EXECUTE grant of a variant's open or apply `fn` to the world role `role` (its REVOKE from PUBLIC precedes it). */
const callable = (fn: ObjectName, args: ReadonlyArray<TypeRef>, role: string): ReadonlyArray<Grant> => [
	{
		kind: "grant",
		privileges: ["EXECUTE"],
		on: { kind: "FUNCTION", names: [{ ...fn, args }] },
		to: [{ kind: "role", name: role }]
	}
]

/**
 * An apply as the installation's routine binding reads it (`addLoadApplies`): the catalog it binds over, the
 * installation's with its form's session tables (load/compile.ts withTemporary), and the relations no index planning
 * serves (CompiledLoadForm `unplanned`), each a session table it reads whole or a sealed unit's founding table it reads
 * by the key it is created with (`keys`).
 */
export interface AppliedRoutine {
	readonly catalog: ReadCatalog
	readonly unplanned: ReadonlySet<string>
	readonly keys: ReadonlyMap<string, IndexRef>
}

/**
 * `resolve` for an apply's reads (AppliedRoutine): a read of a relation index planning serves resolved by it; a keyed
 * read of a founding table landing on the key the table is created with, its search pinned there; a read of a session
 * table, which no key serves, an internal error, since an apply reads each whole, the outer side of its joins.
 */
export const appliedResolver = (applied: AppliedRoutine, resolve: PlanResolver): PlanResolver => ({
	index: (request, needs) => {
		if (!applied.unplanned.has(request.relation)) {
			return resolve.index(request, needs)
		}
		const key = applied.keys.get(request.relation)
		return key === undefined
			? defect(`a keyed read of ${request.relation}, a table of a load no key of which serves it`)
			: { kind: "served", index: key }
	},
	pinned: (request, needs) => applied.unplanned.has(request.relation) || resolve.pinned(request, needs)
})

/** A body the apply role runs, an open or an apply, with the catalog it binds over: what its needs are read under
 * (`applyNeeds`). */
export interface ApplyBodyRead {
	readonly statement: PlFunction
	readonly catalog: ReadCatalog
}

/**
 * The installation's loads as `addLoadApplies` installs them: each apply as the routine binding reads it, by its name,
 * and every body the apply role runs with its catalog, which its grants are exactly the needs of (`applyNeeds`): what a
 * test of the role's privileges reads them by (physical/install/compile.ts Installation `applyBodies`).
 */
export interface InstalledApplies {
	readonly routines: ReadonlyMap<NameKey, AppliedRoutine>
	readonly bodies: ReadonlyArray<ApplyBodyRead>
}

/** What a variant's apply opens with, which the load's compile states of its form (load/body.ts ApplyParts): its
 * snapshot's admission and its borrow. */
export interface ApplyEntry {
	readonly admit: Expr
	readonly borrow: Expr
}

/**
 * Every loaded member of `loads`, installed (the module's doc): the apply role and the end type once, where any member
 * is loaded, then each variant's open and apply, created as the owner, handed to the apply role (sql/ast.ts
 * HandOverFunction) and callable by the member's loading role alone; then the apply role's grants, exactly what every
 * body needs (`applyNeeds`, `applyGrants`). Each variant's entry is `entryOf`'s. The
 * catalog each apply binds over, by its name, the installation's with the session's tables its form binds
 * (load/compile.ts withTemporary), which the installation's routine binding reads it by.
 */
export const addLoadApplies = (
	b: InstallBuilder,
	loads: ReadonlyArray<CompiledLoad>,
	catalog: ReadCatalog,
	entryOf: (
		form: CompiledLoadForm,
		args: { readonly fingerprint: Expr; readonly reserve: Expr }
	) => ApplyEntry
): InstalledApplies => {
	const bound = new Map<NameKey, AppliedRoutine>()
	const [first] = loads
	if (first === undefined) {
		return { routines: bound, bodies: [] }
	}
	const role = addApplyRole(b)
	const end = addLoadEnd(b)
	const secret = b.secret
	const bodies: Array<PlFunction> = []
	const functions: Array<Node<"validate">> = []
	for (const load of loads) {
		/** The role the login's calls run as, its one world role, which every statement of its flight runs under after its
		 * prologue's SET ROLE: a login that loads holds exactly one (program/workload/compile.ts servedLoads refuses one of
		 * more, since a load enters its one role's claims), so only it may call the member's open and apply and COPY into
		 * its stages. */
		const [world, ...more] = b.graph
			.statements()
			.flatMap((st) => (st.kind === "grantRole" && st.to === load.role ? [st.role] : []))
		const worlds: NonEmptyReadonlyArray<string> =
			world !== undefined && more.length === 0
				? [world]
				: defect(`login ${load.login}, which loads ${load.member}, enters one role, not ${1 + more.length}`)
		for (const { form, key } of loadVariants(load)) {
			const [t0, ...ts]: ReadonlyArray<LoadSessionTable> = [
				...form.stages.map((s): LoadSessionTable => ({ kind: "stage", copy: s.copy })),
				...form.tables.map((added): LoadSessionTable => ({ kind: "added", added })),
				...form.carriers.map((carrier): LoadSessionTable => ({ kind: "carrier", carrier }))
			]
			const tables: NonEmptyReadonlyArray<LoadSessionTable> =
				t0 === undefined ? defect(`the session tables of ${load.member}'s load, one stage at least`) : [t0, ...ts]
			const openNamed = identity.loadOpen(load.member, key)
			const applyNamed = identity.loadApply(load.member, key)
			const open = openFunction(objectName(b.schema, b.name(openNamed)), tables, worlds)
			const entry = entryOf(form, {
				fingerprint: variable(applyParams.fingerprint),
				reserve: variable(applyParams.reserve)
			})
			const apply = applyFunction(
				objectName(b.schema, b.name(applyNamed)),
				{
					parts: { ...form.apply, admit: entry.admit, borrow: entry.borrow },
					refills: form.apply.refills,
					tables: tables.map(sessionTableName),
					advice: noAdvice
				},
				end.type,
				secret.secret
			)
			bodies.push(open, apply)
			bound.set(nameKey(apply.name), {
				catalog: withTemporary(catalog, form.temporary),
				unplanned: form.unplanned,
				keys: form.keys
			})
			for (const [named, fn, args] of [
				[openNamed, open, []],
				[applyNamed, apply, applyArgs]
			] as const) {
				functions.push(
					b.add(
						{
							kind: "loadFunction",
							ident: b.qualified("function", named),
							ddl: [
								fn,
								revokeExecute(fn.name, args),
								{ kind: "handOverFunction", name: { ...fn.name, args }, owner: role.role },
								...worlds.flatMap((loading) => callable(fn.name, args, loading))
							],
							reasons: [enforcement(`the load of ${load.member} by login ${load.login}`)],
							phase: "validate"
						},
						[role.node, end.node, secret.node]
					)
				)
			}
		}
	}
	const read: ReadonlyArray<ApplyBodyRead> = bodies.map((fn) => ({
		statement: fn,
		catalog: bound.get(nameKey(fn.name))?.catalog ?? catalog
	}))
	const grants = applyGrants(applyNeeds(read), role.role)
	const [g0, ...gs] = grants
	if (g0 !== undefined) {
		b.add(
			{
				kind: "privileges",
				ident: { kind: "privileges", name: identity.applyRole(identifierOf(b.settings.levels[0])) },
				ddl: [
					g0,
					...gs,
					{
						kind: "grant",
						privileges: ["SELECT"],
						on: { kind: "TABLE", names: [secret.secret] },
						to: [{ kind: "role", name: role.role }]
					}
				],
				reasons: [enforcement(`the loads of schema ${b.owned.name}: exactly what their bodies read and write`)],
				phase: "publish"
			},
			[role.node, secret.node, ...functions]
		)
	}
	return { routines: bound, bodies: read }
}
