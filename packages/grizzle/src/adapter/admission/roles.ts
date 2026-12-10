import { Array as Arr, Option, String as Str } from "effect"
import { booleanCell, type CatalogQuery } from "#adapter/wire/statement.ts"
import type {
	ClusterRole,
	DefaultGrant,
	DefaultPrivilegesExpectation,
	ExpectedPolicy,
	ExpectedPrivilege,
	PrivilegeFamily,
	RoleExpectation
} from "#compiler/plan/catalog.ts"
import type { ParamText } from "#compiler/plan/common.ts"
import {
	C,
	emitCatalog,
	privilegeFamilies,
	privilegeFamilyNames,
	textArrayParam,
	textParam
} from "#compiler/plan/migrate.ts"

/**
 * The settings, privileges, attributes, memberships, members and policies statements the drift check runs for every login
 * and role the snapshot creates, and their comparison with what the target snapshot installs
 * (compiler/deploy/admission/roles.ts).
 *
 * Every statement is a catalog read, a catalog-read AST the engine prints (sql/catalog.ts), whose cells are never NULL.
 * The privileges statement takes the expected
 * privileges as four parallel text[] parameters (family, object, column, type) and answers only the differences:
 * PostgreSQL resolves each expected object to its OID, and a column to its number, judges what the role holds on every
 * object of the judged schemas through has_*_privilege (its own grants, PUBLIC's and every role it inherits from), a
 * column's privilege beside its table's as has_column_privilege where the table's has_table_privilege does not already
 * hold, and the two sets meet by OID. An expected object that does not resolve is a privilege the role does not hold.
 * On the current database it reads the role's own grants alone, from the database's ACL (aclexplode), each of the types
 * a database's family judges, since has_database_privilege would read PUBLIC's too, which publicDatabaseQuery judges
 * once for the database.
 *
 * Where a role's stored setting applies: the role's own, or the role's in this database alone.
 */
const settingScopes = ["role", "roleInDatabase"] as const
export type SettingScope = (typeof settingScopes)[number]

export interface StoredSetting {
	readonly scope: SettingScope
	readonly parameter: string
	readonly value: string
}

const noOid = C.literal(0n, "oid")
const settingRows = C.from("pg_db_role_setting", "d")
const settingTexts = C.fromFunction(
	C.catalogCall("unnest", [settingRows.col("setconfig")]),
	"s",
	["setting"],
	true
)

/** The stored settings of the role `role` names, its own and its own in the current database, one `name=value` per row
 * with its scope. */
const settingsOf = (role: C.CatalogExpr): CatalogQuery<StoredSetting> => ({
	sql: emitCatalog(
		C.query(
			[
				C.caseWhen(
					[{ when: C.eq(settingRows.col("setdatabase"), noOid), result: C.text("role") }],
					C.text("roleInDatabase")
				),
				C.asText(settingTexts.col("setting"))
			],
			[C.crossJoin(settingRows.item, settingTexts.item)],
			[
				C.eq(settingRows.col("setrole"), C.roleOid(role)),
				C.inList(settingRows.col("setdatabase"), [noOid, C.currentDatabaseOid(C.levels())])
			]
		)
	),
	what: "a setting's scope and its name=value",
	row: ([scopeText, setting]) => {
		const scope = Arr.findFirst(settingScopes, (s) => s === scopeText)
		if (Option.isNone(scope) || setting === undefined) {
			return undefined
		}
		const at = Str.indexOf("=")(setting)
		return Option.isSome(at) && at.value > 0
			? {
					scope: scope.value,
					parameter: Str.slice(0, at.value)(setting),
					value: Str.slice(at.value + 1)(setting)
				}
			: undefined
	}
})

/** The stored settings of the role $1 (settingsOf): every login's and role's, which the drift check holds to the snapshot's. */
export const settingsQuery: CatalogQuery<StoredSetting> = settingsOf(C.param(1, "text"))

/**
 * The stored settings of the session's own role (settingsOf): the migration identity's, whose own
 * session_preload_libraries decides which libraries its session loads apart from every login's (adapter/migrate/apply.ts).
 */
export const ownSettingsQuery: CatalogQuery<StoredSetting> = settingsOf(C.currentUser)

/**
 * A stored setting against the expected ones of its scope: one the scope requires and lacks, one it holds and does
 * not require, or one it holds at another value.
 */
export type SettingDifference =
	| {
			readonly kind: "missing"
			readonly scope: SettingScope
			readonly parameter: string
			readonly value: string
	  }
	| {
			readonly kind: "unexpected"
			readonly scope: SettingScope
			readonly parameter: string
			readonly value: string
	  }
	| {
			readonly kind: "differs"
			readonly scope: SettingScope
			readonly parameter: string
			readonly expected: string
			readonly observed: string
	  }

/**
 * Every difference between the stored settings of `scope` and the settings it holds exactly, `settings`: one of them
 * missing or at another value, and any other one.
 */
const scopeDifferences = (
	stored: ReadonlyArray<StoredSetting>,
	scope: SettingScope,
	settings: ReadonlyMap<string, string>
): ReadonlyArray<SettingDifference> => {
	const out: Array<SettingDifference> = []
	const have = new Map(
		Arr.map(
			Arr.filter(stored, (s) => s.scope === scope),
			(s) => [s.parameter, s.value]
		)
	)
	for (const [parameter, value] of settings) {
		const observed = have.get(parameter)
		if (observed === undefined) {
			out.push({ kind: "missing", scope, parameter, value })
		} else if (observed !== value) {
			out.push({ kind: "differs", scope, parameter, expected: value, observed })
		}
	}
	for (const [parameter, value] of have) {
		if (!settings.has(parameter)) {
			out.push({ kind: "unexpected", scope, parameter, value })
		}
	}
	return out
}

/**
 * The role's own defaults are exactly the snapshot's, and the role holds none in this database alone, which would take
 * precedence over its own at login.
 */
export const roleDifferences = (
	stored: ReadonlyArray<StoredSetting>,
	expectation: RoleExpectation<ClusterRole>
): ReadonlyArray<SettingDifference> => [
	...scopeDifferences(stored, "role", ownSettings(expectation)),
	...scopeDifferences(stored, "roleInDatabase", new Map())
]

/** A role's own defaults as the snapshot installs them: a login's, and a theory role's none. */
const ownSettings = (expectation: RoleExpectation<ClusterRole>): ReadonlyMap<string, string> => {
	switch (expectation.kind) {
		case "login":
			return expectation.settings
		case "theoryRole":
			return new Map()
	}
}

/** A privilege the role should hold and does not, or holds and should not. */
export interface PrivilegeDifference {
	readonly kind: "missing" | "unexpected"
	readonly family: PrivilegeFamily
	/**
	 * The object as the expectation names it (missing) or as PostgreSQL names it (unexpected), with a column
	 * privilege's column after a dot.
	 */
	readonly object: string
	/**
	 * Where the catalog holds the object: its schema and its own name, a relation's for a column's privilege, a
	 * schema's name for a schema's, and none of either for a database's, both empty.
	 */
	readonly schema: string
	readonly name: string
	readonly privilege: string
}

/** The privilege types PostgreSQL defines on a family, as a text[]. */
const typesArray = (family: PrivilegeFamily): C.CatalogExpr =>
	C.array(Arr.map(privilegeFamilies[family], C.text), "text")

/** The CTE of the judged schemas' namespace members (sql/catalog.ts namespaceMemberCte), $2 naming them. */
const judgedMembers = (): C.CatalogCte =>
	C.namespaceMemberCte(C.namespacesNamed(C.arrayParam(2, "text")))

/**
 * The CTE `relation(oid, relkind)`: every relation of the judged schemas $2, read once by their namespace members
 * (judgedMembers) with no filter of its own, so the table, column and sequence arms each filter its rows, never a scan
 * of pg_class a filter by kind would let the planner start from.
 */
const judgedRelation: C.PinnedArm = (() => {
	const m = C.namespaceMembers("pg_class", "m")
	return C.pinned(
		C.catalogCore([m.col("oid"), m.col("relkind")], [m.item], []),
		C.plan(["m_member", "m"], [["m", "pg_class_oid_index"]])
	)
})()

const judgedRelations = (): C.CatalogCte =>
	C.cte("relation", ["oid", "relkind"], C.select(judgedRelation.core))

/**
 * The grantee's oid, the role $1 names, quoted and resolved by to_regrole, a lookup of the role's syscache by its name
 * (pg_authid_rolname_index on a miss), never a read of pg_roles, whose plan would read pg_authid as its statistics
 * choose, every role of the cluster; NULL for a name no role holds, which every privilege function answers NULL of.
 */
const granteeOid = (): C.CatalogExpr =>
	C.cast(C.catalogCall("to_regrole", [C.catalogCall("quote_ident", [C.param(1, "text")])]), "oid")

/** The kinds of relation a table privilege applies to. */
const privilegedRelations = C.letters(["r", "p", "m", "v", "f"])

/** The privilege types of a family, one row each, as `p.t`. */
const typesOf = (family: PrivilegeFamily): C.CatalogSource =>
	C.fromFunction(C.catalogCall("unnest", [typesArray(family)]), "p", ["t"], false)

/**
 * Every privilege the role holds on the judged schemas $2, the other schemas $3, and each object of the judged schemas
 * of a family, as `(family, oid, column, type)`, the column empty but for a column's privilege; and each of a database's
 * family the role holds on the current database by a grant of its own (the module's header). The judged schemas'
 * objects are read by index probes keyed by their namespaces (judgedMembers), in proportion to the schemas' own
 * objects, and a type is one their dependencies reach, never a dependent one (an implicit array or a relation's row
 * type), which the read does not judge.
 */
const heldArms = (): readonly [C.PinnedArm, ...Array<C.PinnedArm>] => {
	const d = C.from("pg_database", "d")
	const x = C.fromFunction(
		C.catalogCall("aclexplode", [d.col("datacl")]),
		"x",
		["grantor", "grantee", "privilege_type", "is_grantable"],
		true
	)
	const n = C.from("pg_namespace", "n")
	const c = C.fromCte("relation", "c")
	const a = C.from("pg_attribute", "a")
	const t = C.namespaceMembers("pg_type", "t")
	const f = C.namespaceMembers("pg_proc", "f")
	const none = C.text("")
	const schema = typesOf("schema")
	const table = typesOf("table")
	const column = typesOf("column")
	const sequence = typesOf("sequence")
	const type = typesOf("type")
	const fn = typesOf("function")
	const schemasNamed = (names: C.CatalogExpr): C.PinnedArm =>
		C.pinned(
			C.catalogCore(
				[C.text("schema"), n.col("oid"), none, schema.col("t")],
				[C.crossJoin(n.item, schema.item)],
				[
					C.any(n.col("nspname"), names),
					C.catalogCall("has_schema_privilege", [granteeOid(), n.col("oid"), schema.col("t")])
				]
			),
			C.plan(["n"], [["n", "pg_namespace_nspname_index"]])
		)
	return [
		schemasNamed(C.arrayParam(2, "text")),
		schemasNamed(C.arrayParam(3, "text")),
		C.pinned(
			C.catalogCore(
				[C.text("table"), c.col("oid"), none, table.col("t")],
				[C.crossJoin(c.item, table.item)],
				[
					C.inList(c.col("relkind"), privilegedRelations),
					C.catalogCall("has_table_privilege", [granteeOid(), c.col("oid"), table.col("t")])
				]
			),
			C.plan(["c"], [])
		),
		C.pinned(
			C.catalogCore(
				[C.text("column"), c.col("oid"), C.asText(a.col("attname")), column.col("t")],
				[
					C.crossJoin(
						C.join(
							c.item,
							a.item,
							C.and([
								C.eq(a.col("attrelid"), c.col("oid")),
								C.gt(a.col("attnum"), C.literal(0n, "smallint")),
								C.not(a.col("attisdropped"))
							])
						),
						column.item
					)
				],
				[
					C.inList(c.col("relkind"), privilegedRelations),
					C.catalogCall("has_column_privilege", [
						granteeOid(),
						c.col("oid"),
						a.col("attnum"),
						column.col("t")
					]),
					C.not(C.catalogCall("has_table_privilege", [granteeOid(), c.col("oid"), column.col("t")]))
				]
			),
			C.plan(["c", "a", "p"], [["a", "pg_attribute_relid_attnum_index"]])
		),
		C.pinned(
			C.catalogCore(
				[C.text("sequence"), c.col("oid"), none, sequence.col("t")],
				[C.crossJoin(c.item, sequence.item)],
				[
					C.eq(c.col("relkind"), C.letter("S")),
					C.catalogCall("has_sequence_privilege", [granteeOid(), c.col("oid"), sequence.col("t")])
				]
			),
			C.plan(["c"], [])
		),
		C.pinned(
			C.catalogCore(
				[C.text("type"), t.col("oid"), none, type.col("t")],
				[C.crossJoin(t.item, type.item)],
				[C.catalogCall("has_type_privilege", [granteeOid(), t.col("oid"), type.col("t")])]
			),
			C.plan(["t_member", "t", "p"], [["t", "pg_type_oid_index"]])
		),
		C.pinned(
			C.catalogCore(
				[C.text("function"), f.col("oid"), none, fn.col("t")],
				[C.crossJoin(f.item, fn.item)],
				[C.catalogCall("has_function_privilege", [granteeOid(), f.col("oid"), fn.col("t")])]
			),
			C.plan(["f_member", "f", "p"], [["f", "pg_proc_oid_index"]])
		),
		C.pinned(
			C.catalogCore(
				[C.text("database"), d.col("oid"), none, C.asText(x.col("privilege_type"))],
				[C.crossJoin(d.item, x.item)],
				[
					C.eq(d.col("datname"), C.catalogCall("current_database", [])),
					C.eq(x.col("grantee"), granteeOid()),
					C.any(C.asText(x.col("privilege_type")), typesArray("database"))
				]
			),
			C.plan(["d"], [["d", "pg_database_datname_index"]])
		)
	]
}

/** The privileges read's held privileges, a UNION the statement plans first, and their advice (heldArms). */
const heldUnion = C.pinnedUnion(0, heldArms())

/**
 * The relation of an expected privilege `e`, found through the catalog by its schema and name, which needs no USAGE on
 * the role's schema, as a lookup by qualified name does.
 */
const relationOid = (names: C.Levels, e: C.CatalogSource): C.CatalogExpr => {
	const c = C.from("pg_class", "c")
	const n = C.from("pg_namespace", "n")
	const namespace = C.pinnedScalar(
		names,
		C.catalogCore([n.col("oid")], [n.item], [C.eq(n.col("nspname"), e.col("schema"))]),
		C.plan(["n"], [["n", "pg_namespace_nspname_index"]])
	)
	return C.pinnedScalar(
		names,
		C.catalogCore(
			[c.col("oid")],
			[c.item],
			[C.eq(c.col("relname"), e.col("name")), C.eq(c.col("relnamespace"), namespace)]
		),
		C.plan(["c"], [["c", "pg_class_relname_nsp_index"]])
	)
}

/**
 * The object an expected privilege `e` names; NULL when nothing of that name exists. A schema, a type of the installed
 * schema and a function of it resolve by their quoted qualified names, which needs no USAGE on a role's schema.
 */
const resolvedOid = (names: C.Levels, e: C.CatalogSource): C.CatalogExpr =>
	C.caseOfOrNull(e.col("family"), [
		{
			when: C.text("schema"),
			result: C.cast(C.catalogCall("to_regnamespace", [e.col("object")]), "oid")
		},
		{ when: C.text("table"), result: relationOid(names, e) },
		{ when: C.text("column"), result: relationOid(names, e) },
		{ when: C.text("sequence"), result: relationOid(names, e) },
		{
			when: C.text("type"),
			result: C.cast(C.catalogCall("to_regtype", [e.col("object")]), "oid")
		},
		{
			when: C.text("function"),
			result: C.cast(C.catalogCall("to_regprocedure", [e.col("object")]), "oid")
		},
		{ when: C.text("database"), result: C.currentDatabaseOid(names) }
	])

/** The current database's name, quoted as an identifier where it needs it, as a privilege difference names it. */
const databaseName: C.CatalogExpr = C.catalogCall("quote_ident", [
	C.asText(C.catalogCall("current_database", []))
])

/** A held object `h` as PostgreSQL names it, a column's after its relation's and a dot. */
const heldName = (h: C.CatalogSource): C.CatalogExpr => {
	const named = (type: "regnamespace" | "regtype" | "regprocedure" | "regclass"): C.CatalogExpr =>
		C.asText(C.cast(h.col("oid"), type))
	return C.caseOf(
		h.col("family"),
		[
			{ when: C.text("database"), result: databaseName },
			{ when: C.text("schema"), result: named("regnamespace") },
			{ when: C.text("type"), result: named("regtype") },
			{ when: C.text("function"), result: named("regprocedure") },
			{
				when: C.text("column"),
				result: C.concat([
					named("regclass"),
					C.text("."),
					C.catalogCall("quote_ident", [h.col("attname")])
				])
			}
		],
		named("regclass")
	)
}

/** The index that probes a namespaced catalog by its oid. */
const oidIndex = {
	pg_class: "pg_class_oid_index",
	pg_type: "pg_type_oid_index",
	pg_proc: "pg_proc_oid_index"
} as const satisfies { readonly [K in "pg_class" | "pg_type" | "pg_proc"]: C.CatalogIndex }

/**
 * Where the catalog holds a held object `h` (PrivilegeDifference schema and name): its namespace's name, or its own,
 * by its family's catalog; a schema's own name for both; empty for the database, which lives in no schema.
 */
const heldWhere = (names: C.Levels, h: C.CatalogSource, part: "schema" | "name"): C.CatalogExpr => {
	const n = C.from("pg_namespace", "n")
	const namespaceName = (oid: C.CatalogExpr): C.CatalogExpr =>
		C.pinnedScalar(
			names,
			C.catalogCore([C.asText(n.col("nspname"))], [n.item], [C.eq(n.col("oid"), oid)]),
			C.plan(["n"], [["n", "pg_namespace_oid_index"]])
		)
	const of = (
		catalog: "pg_class" | "pg_type" | "pg_proc",
		namespace: string,
		name: string
	): C.CatalogExpr => {
		const o = C.from(catalog, "o")
		return C.pinnedScalar(
			names,
			C.catalogCore(
				[part === "schema" ? namespaceName(o.col(namespace)) : C.asText(o.col(name))],
				[o.item],
				[C.eq(o.col("oid"), h.col("oid"))]
			),
			C.plan(["o"], [["o", oidIndex[catalog]]])
		)
	}
	const schema = (): C.CatalogExpr => namespaceName(h.col("oid"))
	const relation = (): C.CatalogExpr => of("pg_class", "relnamespace", "relname")
	return C.coalesce([
		C.caseOfOrNull(h.col("family"), [
			{ when: C.text("schema"), result: schema() },
			{ when: C.text("table"), result: relation() },
			{ when: C.text("column"), result: relation() },
			{ when: C.text("sequence"), result: relation() },
			{ when: C.text("type"), result: of("pg_type", "typnamespace", "typname") },
			{ when: C.text("function"), result: of("pg_proc", "pronamespace", "proname") }
		]),
		C.text("")
	])
}

/** Whether `a` and `b` name one privilege: its family, object, column and type. */
const samePrivilege = (a: C.CatalogSource, b: C.CatalogSource): C.CatalogExpr =>
	C.and([
		C.eq(a.col("family"), b.col("family")),
		C.eq(a.col("oid"), b.col("oid")),
		C.eq(a.col("attname"), b.col("attname")),
		C.eq(a.col("privilege"), b.col("privilege"))
	])

/**
 * The privileges of the role $1 on the judged schemas $2 and the other schemas $3 against the expected ones ($4
 * families, $5 objects, $6 columns, $7 types, $8 schemas, $9 names): every difference, none when they agree.
 */
const privilegesSelect = (): {
	readonly select: C.CatalogSelect
	readonly advice: ReadonlyArray<string>
} => {
	const u = C.fromRows(
		[
			C.catalogCall("unnest", [C.arrayParam(4, "text")]),
			C.catalogCall("unnest", [C.arrayParam(5, "text")]),
			C.catalogCall("unnest", [C.arrayParam(6, "text")]),
			C.catalogCall("unnest", [C.arrayParam(7, "text")]),
			C.catalogCall("unnest", [C.arrayParam(8, "text")]),
			C.catalogCall("unnest", [C.arrayParam(9, "text")])
		],
		"u",
		["f", "o", "c", "p", "s", "n"]
	)
	const e = C.fromCte("expected", "e")
	const x = C.fromCte("resolved", "x")
	const h = C.fromCte("held", "h")
	const names = C.levels()
	const resolved = C.catalogCore(
		[
			e.col("family"),
			e.col("object"),
			e.col("attname"),
			e.col("privilege"),
			resolvedOid(names, e),
			e.col("schema"),
			e.col("name")
		],
		[e.item],
		[]
	)
	const missing = C.catalogCore(
		[
			C.text("missing"),
			x.col("family"),
			C.caseOf(
				x.col("family"),
				[
					{
						when: C.text("column"),
						result: C.concat([
							x.col("object"),
							C.text("."),
							C.catalogCall("quote_ident", [x.col("attname")])
						])
					},
					{ when: C.text("database"), result: databaseName }
				],
				x.col("object")
			),
			x.col("privilege"),
			x.col("schema"),
			x.col("name")
		],
		[x.item],
		[C.notExists(C.anyRow([h.item], samePrivilege(h, x)))]
	)
	const unexpected = C.catalogCore(
		[
			C.text("unexpected"),
			h.col("family"),
			heldName(h),
			h.col("privilege"),
			heldWhere(names, h, "schema"),
			heldWhere(names, h, "name")
		],
		[h.item],
		[C.notExists(C.anyRow([x.item], samePrivilege(x, h)))]
	)
	const select = C.withCtes(
		[
			judgedMembers(),
			judgedRelations(),
			C.cte("held", ["family", "oid", "attname", "privilege"], heldUnion.select),
			C.cte(
				"expected",
				["family", "object", "attname", "privilege", "schema", "name"],
				C.query(
					[u.col("f"), u.col("o"), u.col("c"), u.col("p"), u.col("s"), u.col("n")],
					[u.item],
					[]
				)
			),
			C.cte(
				"resolved",
				["family", "object", "attname", "privilege", "oid", "schema", "name"],
				C.select(resolved)
			)
		],
		C.union([missing, unexpected])
	)
	return {
		select,
		advice: Arr.flatMap([resolved, missing, unexpected], (core) => C.sublinkAdvice(core))
	}
}

/** The privileges read and the advice of the catalog reads beside its held arms (privilegesSelect). */
const privileges = privilegesSelect()

/**
 * The advice the privileges read is planned under (privilegesSelect): its namespace members by the reference index,
 * its relations each by its oid, each of its held arms' probes, and each object's schema and name by their oids, so no
 * statistics state plans a scan of a catalog.
 */
export const privilegesAdvice: string = Arr.join(
	[
		C.namespaceMemberAdvice,
		...C.armAdvice(judgedRelation, "relation"),
		...heldUnion.advice,
		...privileges.advice
	],
	" "
)

/** The privileges of the role $1 against the expected ones (privilegesSelect): every difference. */
export const privilegesQuery: CatalogQuery<PrivilegeDifference> = {
	sql: emitCatalog(privileges.select),
	what: "a privilege difference",
	row: ([kindText, familyText, object, privilege, schema, name]) => {
		const kind =
			kindText === "missing" ? "missing" : kindText === "unexpected" ? "unexpected" : undefined
		const family = Arr.findFirst(privilegeFamilyNames, (f) => f === familyText)
		return kind === undefined ||
			Option.isNone(family) ||
			object === undefined ||
			privilege === undefined ||
			schema === undefined ||
			name === undefined
			? undefined
			: { kind, family: family.value, object, schema, name, privilege }
	}
}

/**
 * What PUBLIC holds on the current database, each of a database's family (privilegeFamilies) a difference, since no
 * installation leaves PUBLIC either: migrate's sign-in revokes CONNECT and TEMPORARY from it (sql/catalog.ts
 * signInBlock). A database whose ACL was never changed holds PostgreSQL's default one, which gives PUBLIC both
 * (acldefault), as a new database's NULL datacl stands for.
 */
export const publicDatabaseQuery: CatalogQuery<PrivilegeDifference> = (() => {
	const d = C.from("pg_database", "d")
	const x = C.fromFunction(
		C.catalogCall("aclexplode", [
			C.coalesce([d.col("datacl"), C.catalogCall("acldefault", [C.letter("d"), d.col("datdba")])])
		]),
		"x",
		["grantor", "grantee", "privilege_type", "is_grantable"],
		true
	)
	return {
		sql: emitCatalog(
			C.query(
				[C.asText(x.col("privilege_type")), databaseName],
				[C.crossJoin(d.item, x.item)],
				[
					C.eq(d.col("datname"), C.catalogCall("current_database", [])),
					C.eq(x.col("grantee"), noOid),
					C.any(C.asText(x.col("privilege_type")), typesArray("database"))
				]
			)
		),
		what: "a privilege type and a database name",
		row: ([privilege, object]) =>
			privilege === undefined || object === undefined
				? undefined
				: { kind: "unexpected", family: "database", object, schema: "", name: "", privilege }
	}
})()

/** The privileges statement's parameters for `expectation`'s role. */
export const privilegesParams = (
	expectation: RoleExpectation<ClusterRole>
): ReadonlyArray<ParamText> => [
	textParam(expectation.role),
	textArrayParam(expectation.schemas),
	textArrayParam(expectation.otherSchemas),
	textArrayParam(Arr.map(expectation.privileges, (p) => p.family)),
	textArrayParam(Arr.map(expectation.privileges, (p) => cellsOf(p).object)),
	textArrayParam(Arr.map(expectation.privileges, (p) => cellsOf(p).column)),
	textArrayParam(Arr.map(expectation.privileges, (p) => p.privilege)),
	textArrayParam(Arr.map(expectation.privileges, (p) => cellsOf(p).schema)),
	textArrayParam(Arr.map(expectation.privileges, (p) => cellsOf(p).name))
]

/**
 * A privilege's coordinates as the privileges statement's arrays lower them (privilegesQuery): its object's text,
 * schema and name, the current database's the empty text, which the statement reads as the database it runs in; and a
 * column privilege's column, the empty text for every other family, which the statement reads as the whole object's.
 */
const cellsOf = (
	p: ExpectedPrivilege
): {
	readonly object: string
	readonly schema: string
	readonly name: string
	readonly column: string
} => {
	switch (p.family) {
		case "database":
			return { object: "", schema: "", name: "", column: "" }
		case "column":
			return { ...p.on, column: p.column }
		case "schema":
		case "table":
		case "type":
		case "function":
			return { ...p.on, column: "" }
	}
}

/**
 * One side of a membership, over every pg_auth_members row of the pair (PostgreSQL keeps one per grantor, so a second
 * grant can add an option the first lacks): the other role, and whether any row inherits, lets the member SET ROLE, or
 * grants ADMIN.
 */
interface HeldGrant {
	readonly role: string
	readonly inherit: boolean
	readonly set: boolean
	readonly admin: boolean
}

const grantRow = (cells: ReadonlyArray<string>): HeldGrant | undefined => {
	const [role] = cells
	const i = booleanCell(cells, 1)
	const st = booleanCell(cells, 2)
	const a = booleanCell(cells, 3)
	return role === undefined || i === undefined || st === undefined || a === undefined
		? undefined
		: { role, inherit: i, set: st, admin: a }
}

const members = C.from("pg_auth_members", "m")

/** The other role of a pair, by its name, then the options of the pair's every row, aggregated. */
const grantTargets = (
	other: C.CatalogSource
): readonly [C.CatalogExpr, ...Array<C.CatalogExpr>] => [
	C.asText(other.col("rolname")),
	C.asText(C.catalogCall("bool_or", [members.col("inherit_option")])),
	C.asText(C.catalogCall("bool_or", [members.col("set_option")])),
	C.asText(C.catalogCall("bool_or", [members.col("admin_option")]))
]

const granted = C.from("pg_roles", "g")

/** The roles the role $1 is granted, each with its options over every grant. */
export const membershipsQuery: CatalogQuery<HeldGrant> = {
	sql: emitCatalog(
		C.select({
			...C.catalogCore(
				grantTargets(granted),
				[C.join(members.item, granted.item, C.eq(granted.col("oid"), members.col("roleid")))],
				[C.eq(members.col("member"), C.roleOid(C.param(1, "text")))]
			),
			groupBy: [granted.col("rolname")]
		})
	),
	what: "a granted role and its options over every grant",
	row: grantRow
}

const member = C.from("pg_roles", "u")

/** The owner of the schema named by `name`, NULL when there is none. */
const schemaOwnerOid = (name: C.CatalogExpr): C.CatalogExpr => {
	const n = C.from("pg_namespace", "n")
	return C.scalar(C.query([n.col("nspowner")], [n.item], [C.eq(n.col("nspname"), name)]))
}

/** A member of a role and its options over every grant (HeldGrant), and whether it is the migration identity, the
 * owner of the installed schema, which created the role. */
interface HeldMember extends HeldGrant {
	readonly identity: boolean
}

/**
 * The roles granted the role $1, each with its options over every grant, and whether it is the owner of the schema
 * $2, the migration identity: when a non-superuser creates a role, PostgreSQL grants the role to its creator WITH ADMIN
 * (and with INHERIT and SET as createrole_self_grant says), and the identity's adoption grants it INHERIT and SET
 * (sql/ast.ts AdoptRole).
 */
export const membersQuery: CatalogQuery<HeldMember> = {
	sql: emitCatalog(
		C.select({
			...C.catalogCore(
				[
					...grantTargets(member),
					C.asText(
						C.catalogCall("bool_or", [
							C.eq(members.col("member"), schemaOwnerOid(C.param(2, "text")))
						])
					)
				],
				[C.join(members.item, member.item, C.eq(member.col("oid"), members.col("member")))],
				[C.eq(members.col("roleid"), C.roleOid(C.param(1, "text")))]
			),
			groupBy: [member.col("rolname")]
		})
	),
	what: "a member, its options over every grant, and whether it is the migration identity",
	row: (cells) => {
		const grant = grantRow(cells)
		const identity = booleanCell(cells, 4)
		return grant === undefined || identity === undefined ? undefined : { ...grant, identity }
	}
}

/** A membership or a member the role should have and lacks, holds with other options, or holds and should not. */
export interface MembershipDifference {
	readonly kind: "missing" | "options" | "unexpected"
	readonly role: string
}

/** Whether a grant is held exactly WITH INHERIT FALSE, SET TRUE and no ADMIN, as a login holds its roles. */
const exact = (g: HeldGrant): boolean => !g.inherit && g.set && !g.admin

const grantDifferences = (
	held: ReadonlyArray<HeldGrant>,
	expected: ReadonlyArray<string>,
	tolerated: (g: HeldGrant) => boolean
): ReadonlyArray<MembershipDifference> => {
	const out: Array<MembershipDifference> = []
	for (const role of expected) {
		const found = Arr.findFirst(held, (h) => h.role === role)
		if (Option.isNone(found)) {
			out.push({ kind: "missing", role })
		} else if (!exact(found.value)) {
			out.push({ kind: "options", role })
		}
	}
	for (const h of held) {
		if (!expected.includes(h.role) && !tolerated(h)) {
			out.push({ kind: "unexpected", role: h.role })
		}
	}
	return out
}

/**
 * The role's memberships against the expected ones (compiler/deploy/admission/roles.ts). A role granted beyond them is
 * tolerated WITH SET FALSE and no ADMIN, which opens no SET ROLE path: what it passes on by inheritance the privileges
 * judge, so a role holding nothing in the installation, as the `rds_iam` an RDS IAM login authenticates by, may be
 * inherited, and one passing on any privilege or ownership there is refused by them.
 */
export const membershipDifferences = (
	held: ReadonlyArray<HeldGrant>,
	expectation: RoleExpectation<ClusterRole>
): ReadonlyArray<MembershipDifference> =>
	grantDifferences(held, membershipsOf(expectation), (g) => !g.set && !g.admin)

/** The roles a role is granted as the snapshot installs it: a login's theory roles, and a theory role's none. */
const membershipsOf = (expectation: RoleExpectation<ClusterRole>): ReadonlyArray<ClusterRole> => {
	switch (expectation.kind) {
		case "login":
			return expectation.memberships
		case "theoryRole":
			return []
	}
}

/** The roles granted a role as the snapshot installs it: a theory role's login, and a login's none. */
const membersOf = (expectation: RoleExpectation<ClusterRole>): ReadonlyArray<ClusterRole> => {
	switch (expectation.kind) {
		case "login":
			return []
		case "theoryRole":
			return expectation.members
	}
}

/**
 * The role's members against the expected ones: a theory role's login, a login's none. A member beyond them is
 * tolerated WITH INHERIT FALSE, SET FALSE and no ADMIN, so nothing but the login acts through the role; the migration
 * identity, which created the role and owns every object of the installation already, is judged apart (adoptionHeld).
 */
export const memberDifferences = (
	held: ReadonlyArray<HeldMember>,
	expectation: RoleExpectation<ClusterRole>
): ReadonlyArray<MembershipDifference> =>
	grantDifferences(
		Arr.filter(held, (h) => !h.identity),
		membersOf(expectation),
		(g) => !g.inherit && !g.set && !g.admin
	)

/**
 * Whether the migration identity holds the role as the snapshot expects it to: inheriting it, as it adopts every role
 * the installation creates (sql/ast.ts AdoptRole).
 */
export const adoptionHeld = (held: ReadonlyArray<HeldMember>): boolean =>
	Arr.some(held, (h) => h.identity && h.inherit)

/** A role's attributes as pg_roles holds them, its connection limit as the text of its rolconnlimit. */
interface RoleAttributes {
	readonly connections: string
	readonly login: boolean
	readonly inherit: boolean
	readonly superuser: boolean
	readonly createDb: boolean
	readonly createRole: boolean
	readonly replication: boolean
	readonly bypassRls: boolean
}

const roles = C.from("pg_roles", "r")

/** The attributes of the role $1: one row, none when it does not exist. */
export const attributesQuery: CatalogQuery<RoleAttributes> = {
	sql: emitCatalog(
		C.query(
			[
				C.asText(roles.col("rolconnlimit")),
				C.asText(roles.col("rolcanlogin")),
				C.asText(roles.col("rolinherit")),
				C.asText(roles.col("rolsuper")),
				C.asText(roles.col("rolcreatedb")),
				C.asText(roles.col("rolcreaterole")),
				C.asText(C.holdsReplicationRight(roles)),
				C.asText(roles.col("rolbypassrls"))
			],
			[roles.item],
			[C.eq(roles.col("rolname"), C.param(1, "text"))]
		)
	),
	what: "a role's attributes",
	row: ([connections, ...flags]) => {
		const [login, inherit, superuser, createDb, createRole, replication, bypassRls] = Arr.map(
			flags,
			(_, at) => booleanCell(flags, at)
		)
		return connections === undefined ||
			login === undefined ||
			inherit === undefined ||
			superuser === undefined ||
			createDb === undefined ||
			createRole === undefined ||
			replication === undefined ||
			bypassRls === undefined
			? undefined
			: { connections, login, inherit, superuser, createDb, createRole, replication, bypassRls }
	}
}

/** The attributes a role is judged by, by their CREATE ROLE spellings. */
export type RoleAttribute =
	| "LOGIN"
	| "INHERIT"
	| "SUPERUSER"
	| "CREATEDB"
	| "CREATEROLE"
	| "REPLICATION"
	| "BYPASSRLS"

/** An attribute as CREATE ROLE spells it held (`LOGIN`) or not (`NOLOGIN`). */
export const attributeSpelling = (attribute: RoleAttribute, held: boolean): string =>
	held ? attribute : `NO${attribute}`

/**
 * How the role stands otherwise than the snapshot installs it: it does not exist (`existence`), or it holds an
 * attribute otherwise (`attribute`), the snapshot's `expected` where the role holds the other, or a login's connection
 * limit otherwise (`connections`), the snapshot's and pg_roles.rolconnlimit's, -1 unbounded: a login is LOGIN
 * NOINHERIT CONNECTION LIMIT its declared count, a theory role NOLOGIN, whose limit no session meets, and neither is
 * SUPERUSER, CREATEDB, CREATEROLE or BYPASSRLS; only the decoder login holds the replication right (RoleExpectation
 * replication), the REPLICATION attribute or, on Amazon RDS, a membership in rds_replication, which grants it there.
 */
export type AttributeDifference =
	| { readonly kind: "existence" }
	| { readonly kind: "attribute"; readonly attribute: RoleAttribute; readonly expected: boolean }
	| { readonly kind: "connections"; readonly expected: string; readonly installed: string }

export const attributeDifferences = (
	held: ReadonlyArray<RoleAttributes>,
	expectation: RoleExpectation<ClusterRole>
): ReadonlyArray<AttributeDifference> => {
	const [a] = held
	if (a === undefined) {
		return [{ kind: "existence" }]
	}
	const out: Array<AttributeDifference> = []
	const want = (attribute: RoleAttribute, value: boolean, expected: boolean) => {
		if (value !== expected) {
			out.push({ kind: "attribute", attribute, expected })
		}
	}
	switch (expectation.kind) {
		case "login": {
			want("LOGIN", a.login, true)
			want("INHERIT", a.inherit, false)
			want("REPLICATION", a.replication, expectation.replication)
			const expected = `${expectation.connections}`
			if (a.connections !== expected) {
				out.push({ kind: "connections", expected, installed: a.connections })
			}
			break
		}
		case "theoryRole":
			want("LOGIN", a.login, false)
			want("REPLICATION", a.replication, false)
			break
	}
	want("SUPERUSER", a.superuser, false)
	want("CREATEDB", a.createDb, false)
	want("CREATEROLE", a.createRole, false)
	want("BYPASSRLS", a.bypassRls, false)
	return out
}

const classes = C.namespaceMembers("pg_class", "c")
const policies = C.from("pg_policy", "p")

/** The policies naming the role $1 on the tables of the installation's level schemas $2 (text[]), each by its table and
 * name: the schemas' tables read by their namespaces (sql/catalog.ts namespaceMemberCte), each one's policies by its
 * oid. */
export const policiesQuery: CatalogQuery<ExpectedPolicy> = {
	sql: emitCatalog(
		C.withCtes(
			[C.namespaceMemberCte(C.namespacesNamed(C.arrayParam(2, "text")))],
			C.query(
				[C.asText(classes.col("relname")), C.asText(policies.col("polname"))],
				[C.join(classes.item, policies.item, C.eq(policies.col("polrelid"), classes.col("oid")))],
				[C.any(C.roleOid(C.param(1, "text")), policies.col("polroles"))]
			)
		)
	),
	what: "a policy's table and name",
	row: ([table, name]) => (table === undefined || name === undefined ? undefined : { table, name })
}

/** A policy naming the role that the snapshot installs and the database lacks, or holds and the snapshot does not. */
export interface PolicyDifference {
	readonly kind: "missing" | "unexpected"
	readonly policy: ExpectedPolicy
}

const samePolicy = (a: ExpectedPolicy, b: ExpectedPolicy): boolean =>
	a.table === b.table && a.name === b.name

export const policyDifferences = (
	held: ReadonlyArray<ExpectedPolicy>,
	expectation: RoleExpectation<ClusterRole>
): ReadonlyArray<PolicyDifference> => {
	const expected = policiesOf(expectation)
	return [
		...Arr.map(
			Arr.filter(expected, (p) => !Arr.some(held, (h) => samePolicy(h, p))),
			(policy): PolicyDifference => ({ kind: "missing", policy })
		),
		...Arr.map(
			Arr.filter(held, (h) => !Arr.some(expected, (p) => samePolicy(h, p))),
			(policy): PolicyDifference => ({ kind: "unexpected", policy })
		)
	]
}

/** The policies naming a role as the snapshot installs it: a theory role's, and a login's none. */
const policiesOf = (expectation: RoleExpectation<ClusterRole>): ReadonlyArray<ExpectedPolicy> => {
	switch (expectation.kind) {
		case "login":
			return []
		case "theoryRole":
			return expectation.policies
	}
}

/** pg_default_acl's letter of each kind of object a default privilege applies to. */
const defaultObjectLetters = ["r", "S", "f", "T", "n", "L"] as const

type DefaultObjects = (typeof defaultObjectLetters)[number]

/** Each kind's name in a drift fact. */
const defaultObjects: Readonly<Record<DefaultObjects, string>> = {
	r: "tables",
	S: "sequences",
	f: "functions",
	T: "types",
	n: "schemas",
	L: "large objects"
}

/** A default privilege of the owner's future objects, as the catalog holds it: its scope, kind, grantee and privilege. */
export interface StoredDefaultGrant {
	readonly scope: DefaultGrant["scope"]
	readonly objects: DefaultObjects
	/** `PUBLIC`, or the grantee's name. */
	readonly grantee: string
	readonly privilege: string
}

/** pg_default_acl's letter of each kind ALTER DEFAULT PRIVILEGES names. */
const defaultObjectLetter: Readonly<Record<DefaultGrant["on"], DefaultObjects>> = {
	TABLES: "r",
	SEQUENCES: "S",
	FUNCTIONS: "f",
	TYPES: "T"
}

/**
 * The owner's default privileges granted to anyone but the owner, the owner the current role, the migration identity,
 * and the installation's schemas the one parameter (as text[]): in every schema, its global entry of each kind or,
 * for functions and types, PostgreSQL's own defaults where it has none (acldefault; the other kinds' grant nobody else
 * anything); in each schema, the entries that add to those.
 */
export const defaultPrivilegesQuery = (): CatalogQuery<StoredDefaultGrant> => {
	const owner = C.currentUser
	const schemas = C.arrayParam(1, "text")
	const r = C.from("pg_roles", "r")
	const o = C.fromCte("o", "o")
	const d = C.from("pg_default_acl", "d")
	const n = C.from("pg_namespace", "n")
	const t = C.fromValues([[C.letter("f")], [C.letter("T")]], "t", ["k"])
	const a = C.fromCte("acls", "a")
	const x = C.fromFunction(
		C.catalogCall("aclexplode", [a.col("acl")]),
		"x",
		["grantor", "grantee", "privilege_type", "is_grantable"],
		true
	)
	const global = C.eq(d.col("defaclnamespace"), noOid)
	const owned = C.eq(d.col("defaclrole"), o.col("oid"))
	return {
		sql: emitCatalog(
			C.withCtes(
				[
					C.cte("o", ["oid"], C.query([r.col("oid")], [r.item], [C.eq(r.col("rolname"), owner)])),
					C.cte(
						"acls",
						["scope", "objects", "acl"],
						C.union([
							C.catalogCore(
								[
									C.text(""),
									t.col("k"),
									C.coalesce([
										C.scalar(
											C.query(
												[d.col("defaclacl")],
												[d.item],
												[owned, global, C.eq(d.col("defaclobjtype"), t.col("k"))]
											)
										),
										C.catalogCall("acldefault", [t.col("k"), o.col("oid")])
									])
								],
								[C.crossJoin(o.item, t.item)],
								[]
							),
							C.catalogCore(
								[C.text(""), d.col("defaclobjtype"), d.col("defaclacl")],
								[C.join(d.item, o.item, owned)],
								[global, C.notInList(d.col("defaclobjtype"), C.letters(["f", "T"]))]
							),
							C.catalogCore(
								[C.asText(n.col("nspname")), d.col("defaclobjtype"), d.col("defaclacl")],
								[
									C.join(
										C.join(d.item, o.item, owned),
										n.item,
										C.eq(n.col("oid"), d.col("defaclnamespace"))
									)
								],
								[C.any(C.asText(n.col("nspname")), schemas)]
							)
						])
					)
				],
				C.query(
					[
						a.col("scope"),
						C.asText(a.col("objects")),
						C.caseWhen(
							[{ when: C.eq(x.col("grantee"), noOid), result: C.text("PUBLIC") }],
							C.asText(C.catalogCall("pg_get_userbyid", [x.col("grantee")]))
						),
						C.asText(x.col("privilege_type"))
					],
					[C.crossJoin(C.crossJoin(a.item, x.item), o.item)],
					[C.ne(x.col("grantee"), o.col("oid"))]
				)
			)
		),
		what: "a default privilege's scope, kind, grantee and privilege",
		row: ([scope, letter, grantee, privilege]) => {
			if (
				scope === undefined ||
				letter === undefined ||
				grantee === undefined ||
				privilege === undefined
			) {
				return undefined
			}
			const objects = Arr.findFirst(defaultObjectLetters, (k) => k === letter)
			return Option.isSome(objects)
				? {
						scope: scope === "" ? { kind: "everywhere" } : { kind: "schema", schema: scope },
						objects: objects.value,
						grantee,
						privilege
					}
				: undefined
		}
	}
}

/** The default privileges statement's parameters: the schemas. */
export const defaultPrivilegesParams = (
	expectation: DefaultPrivilegesExpectation
): ReadonlyArray<ParamText> => [textArrayParam(expectation.schemas)]

/** A default privilege the snapshot leaves and the catalog lacks, or one the catalog holds that it does not leave. */
export interface DefaultPrivilegeDifference {
	readonly kind: "missing" | "unexpected"
	readonly grant: StoredDefaultGrant
}

const storedOf = (g: DefaultGrant): StoredDefaultGrant => ({
	scope: g.scope,
	objects: defaultObjectLetter[g.on],
	grantee: g.grantee.kind === "PUBLIC" ? "PUBLIC" : g.grantee.name,
	privilege: g.privilege
})

/** A default grant as a drift fact names it: `<privilege> on <kind> to <grantee> in <scope>`, one text per grant. */
export const defaultGrantText = (g: StoredDefaultGrant): string =>
	`${g.privilege} on ${defaultObjects[g.objects]} to ${g.grantee} ${g.scope.kind === "everywhere" ? "in every schema" : `in schema ${g.scope.schema}`}`

/** The owner's stored default privileges against those the snapshot leaves (DefaultPrivilegesExpectation.left). */
export const defaultPrivilegeDifferences = (
	stored: ReadonlyArray<StoredDefaultGrant>,
	expectation: DefaultPrivilegesExpectation
): ReadonlyArray<DefaultPrivilegeDifference> => {
	const held = new Map(Arr.map(stored, (g) => [defaultGrantText(g), g] as const))
	const left = new Map(
		Arr.map(expectation.left, (g) => {
			const grant = storedOf(g)
			return [defaultGrantText(grant), grant] as const
		})
	)
	return [
		...Arr.flatMap([...left], ([text, grant]): ReadonlyArray<DefaultPrivilegeDifference> =>
			held.has(text) ? [] : [{ kind: "missing", grant }]
		),
		...Arr.flatMap([...held], ([text, grant]): ReadonlyArray<DefaultPrivilegeDifference> =>
			left.has(text) ? [] : [{ kind: "unexpected", grant }]
		)
	]
}
