import type { ReadonlyTupleMap } from "@bjornpagen/grizzle-text/base/tuple-map"
import { assert } from "@bjornpagen/testing/assert"
import { regex } from "arkregex"
import { Array as Arr, Equal, Option, Order, String as Str } from "effect"
import type { StoredTableColumn } from "#compiler/sql/ast.ts"
import { printType } from "#compiler/sql/print.ts"
import type {
	Catalog,
	CatalogGrant,
	CatalogMembership,
	CatalogPublishedTable,
	CatalogType
} from "#test/support/catalog/read.ts"

/**
 * What a function of the installation is, by the object that installs it, which decides how it is installed and who
 * may execute it: a world's function (a writable query entry's filter function, key probe or unique probe), the
 * refusal function, the borrow function, the snapshot guard, the session seal (physical/ddl/session.ts), which every
 * login executes and no role, the claims entry and reader (`claims`), which every login and world role execute, a rule
 * over a query's trigger function, a head's stamp
 * function (physical/ddl/stamps.ts), or a constant: a
 * roster's names constant, which only a view's decoded closed id reads; a roster's live-codes constant, read by the
 * CHECK of each of `domains`, its roster's domain and its sets' where a set is typed over it; or a closed relation's or
 * a side's constant, named by its content's digest.
 */
export type InstalledFunction =
	| {
			/** A world's function, a writable entry's filter function, key probe or unique probe, of the one world role
			 * whose entry it serves (identity.filter, keyProbe, uniqueProbe): only the writer executes it, as a flight
			 * of the role's writes runs its statements as the writer (physical/ddl/writer.ts), and the role reads none. */
			readonly kind: "world"
			readonly role: string
	  }
	| {
			/**
			 * A declared function (physical/ddl/functions.ts), of its declared volatility, as pg_proc spells it, and its
			 * declared null input, strict (pg_proc.proisstrict) or called on NULL input.
			 */
			readonly kind: "declared"
			readonly volatility: "i" | "s" | "v"
			readonly strict: boolean
			/** Its pinned search_path, pg_catalog first and pg_temp last (sql/print.ts declaredSearchPath). */
			readonly path: ReadonlyArray<string>
	  }
	| { readonly kind: "refusal" }
	| { readonly kind: "borrow" }
	| {
			/** The installation's moved clock (physical/ddl/clock.ts `__now_moved`), a definer no role and no login holds
			 * EXECUTE on. */
			readonly kind: "clock"
	  }
	| {
			/** The installation's clock's reading (physical/ddl/clock.ts `__now`), an invoker with no SET clause, which
			 * PostgreSQL inlines, no role and no login holding EXECUTE on it: a login that held it would move the clock. */
			readonly kind: "clockReading"
	  }
	| { readonly kind: "snapshotGuard" }
	| { readonly kind: "sessionSeal" }
	| { readonly kind: "claims" }
	| { readonly kind: "immutableGuard" }
	| { readonly kind: "rule" }
	| {
			/**
			 * The rule judge's prefix (physical/ddl/rules.ts addJudgePrefix): STABLE, so no plan folds the prefix it
			 * returns, and executable by no one but its owner.
			 */
			readonly kind: "judgePrefix"
	  }
	| { readonly kind: "stamp" }
	| { readonly kind: "names" }
	| { readonly kind: "live"; readonly domains: ReadonlyArray<string> }
	| {
			/** A closed relation's constant, the relation's own when `declared`, read by the CHECKs and generated columns
			 * of `tables`, directly or through the row functions and constants they call (installed.ts tableCallers). */
			readonly kind: "closedConstant"
			readonly declared: boolean
			readonly tables: ReadonlyArray<string>
	  }
	| {
			/**
			 * A table's row function (physical/ddl/row-functions.ts), a PL/pgSQL function of the columns it reads, or a
			 * function of grizzle's library (physical/ddl/library.ts), an SQL function of its parameters, STRICT where its
			 * host term is: either of the shape its CREATE states, which the CHECKs and generated columns of `tables` call
			 * on each row they write.
			 */
			readonly kind: "rowFunction" | "libraryFunction"
			readonly shape: StatedShape
			readonly tables: ReadonlyArray<string>
	  }

/**
 * What a function's CREATE states of its shape, which the catalog holds of it exactly: its language, its parameters'
 * names in order, whether it is STRICT, and its SET clauses as pg_proc.proconfig spells them, a PL/pgSQL row
 * function's the closed search_path, an SQL function's none; every such function IMMUTABLE, owned by the owner and not
 * SECURITY DEFINER.
 */
export interface StatedShape {
	readonly language: "sql" | "plpgsql"
	readonly params: ReadonlyArray<string>
	readonly strict: boolean
	readonly config: ReadonlyArray<string>
}

/**
 * What a trigger of the installation is: an immutable relation's table's guard of its rows, or the TRUNCATE guard every
 * relation's and stored relation's table carries (physical/ddl/immutable.ts), a constraint trigger deferred to COMMIT (a rule over a
 * query's on a table its query reads, the judge's arm on its log, a sealed unit's or a clock's guard), or a statement
 * trigger with transition tables (the set judge's capture of one event on a table a query reads, a seal's or a
 * clock's insert test).
 */
type TriggerKind = "immutable rows" | "truncate" | "constraint" | "transition"

/**
 * A trigger of the installation as its CREATE states it, what the catalog holds of it (read.ts CatalogTrigger) beyond
 * its kind's shape (verify.ts triggerPosture) but its WHEN's text, which the drift check holds to the snapshot's: its
 * kind, its pg_trigger.tgtype exactly (its level, timing and events), the function it runs, by schema and name, the
 * columns of an UPDATE OF (tgattr, by name, sorted), and whether it has a WHEN (tgqual).
 */
export interface ExpectedTrigger {
	readonly kind: TriggerKind
	readonly type: number
	readonly function: { readonly schema: string; readonly name: string }
	readonly columns: ReadonlyArray<string>
	readonly qualified: boolean
}

/**
 * What a table of the installation is, by the object that creates it, which decides who may hold what on it: an
 * authored relation's (`mutable`, the only kind a non-owner role may UPDATE whole; `successors`, each family's
 * successor column ‹s› on it as a member, a family of a mutable owner but a tree: the one column of an immutable
 * relation a non-owner role may UPDATE, which its family statements set on the member an append follows,
 * physical/ddl/roles.ts seamHolds); a stored derived relation's, which only the rule judge's upkeep writes, its whole
 * view reads as its owner and a role holding it whole reads by column SELECT; a table of the migrations ledger, its folders' or its files' (`part`), each of which the
 * live source publishes, its folders' the one every login reads, or its head, which every login reads and nothing
 * publishes (LedgerPart); another of grizzle's bookkeeping tables (deploy/ledger/ledger.ts bookkeepingTables), the
 * rule judge's secret among them (physical/ddl/rules.ts); a head's (physical/ddl/stamps.ts), written by its stamp
 * function alone; a sealed unit's founding table (physical/ddl/seal.ts), written by its root's founding stamp and read
 * by its members' seal guards; the rule judge's marker (physical/ddl/rules.ts addRules), written by its captures as
 * their definer; or the live
 * source's secret (physical/ddl/live.ts), which the decoder login alone reads.
 */
/**
 * A table of the migrations ledger: its folders', which the live source publishes and every login reads (the fence
 * locks it); its files', which the live source publishes; its head, which every login reads (every Db transaction's
 * entry, physical/ddl/ledger.ts snapshotAdmission) and nothing publishes.
 */
type LedgerPart = "folders" | "files" | "head"

export type InstalledTable =
	| {
			readonly kind: "authored"
			readonly mutable: boolean
			readonly successors: ReadonlySet<string>
	  }
	| {
			/** A stored derived relation's table, each column of the type and collation its heading declares (sql/ast.ts
			 * StoredTableColumn), as the record holds it, and each role that reads it whole, by the columns it holds SELECT
			 * on: exactly its heading's (physical/ddl/roles.ts wholeGrants). */
			readonly kind: "stored"
			readonly readers: ReadonlyMap<string, ReadonlySet<string>>
			readonly columns: ReadonlyArray<StoredTableColumn>
	  }
	| { readonly kind: "ledger"; readonly part: LedgerPart }
	| { readonly kind: "bookkeeping" }
	| { readonly kind: "head" }
	| { readonly kind: "founding" }
	| { readonly kind: "judgeMarker" }
	| { readonly kind: "liveSecret" }

export interface ErasureExpectation {
	/** Every table the installation creates, by its name, as what it is: the only tables it holds. */
	readonly tables: ReadonlyMap<string, InstalledTable>
	/** Every function the installation includes, by its name, as what it is. */
	readonly functions: ReadonlyMap<string, InstalledFunction>
	/**
	 * The installation's function owner (physical/ddl/functions.ts), where it declares a function: the one role besides
	 * the owner that owns an object of it, its declared functions, which holds USAGE on its schemas and EXECUTE on
	 * what it owns and nothing else.
	 */
	readonly functionOwner: Option.Option<string>
	/**
	 * The installation's writer (physical/ddl/writer.ts addWriter), every installation's: the role its flight functions
	 * run as, which holds of the installation's objects only what a generation's grants hold (writerMay), USAGE on its
	 * schemas, its tables' SELECT, INSERT, UPDATE and DELETE, its functions' EXECUTE and its domains' USAGE, and logs in
	 * as no one.
	 */
	readonly writer: string
	/** The row types of its declared functions' headings, by name: the only composite types of the schema. */
	readonly rowTypes: ReadonlySet<string>
	/** Every trigger the installation includes but PostgreSQL's internal ones, by its table and its name. */
	readonly triggers: ReadonlyTupleMap<readonly [string, string], ExpectedTrigger>
	/** The tables some world's entry narrows: the only ones with row security, and the only ones with policies. */
	readonly rowSecure: ReadonlySet<string>
	/** Each login, by its PostgreSQL role. */
	readonly logins: ReadonlyMap<string, ExpectedLogin>
	/** The query entries' views, `<world schema>.<view>`: the only security_barrier views. */
	readonly barrierViews: ReadonlySet<string>
	/** The world roles holding a query entry: the only ones whose own schema stands, of their query entries' views. */
	readonly queryWorlds: ReadonlySet<string>
	/**
	 * Each relation's whole view, `<schema of whole views>.<view>`, with the world roles holding the relation whole: the
	 * only views of a level's schema of whole views, each plain, granted SELECT to exactly those roles, its schema USAGE
	 * to exactly the roles holding one of its views.
	 */
	readonly wholeViews: ReadonlyMap<string, ReadonlySet<string>>
	/**
	 * Each world role's types no view or table of it shows, by its PostgreSQL role (domainUsers): each roster it holds
	 * whole, its roster's domain, which its reads of the roster's handles are typed by; and each domain its served
	 * statements coerce a value into, a claim's, a parameter's or a cast's (physical/ddl/roles.ts InstalledRole
	 * `coerces`).
	 */
	readonly heldTypes: ReadonlyMap<string, ReadonlyArray<TypeName>>
	/**
	 * The installation's live source (physical/ddl/live.ts): none, or its decoder login, which holds USAGE on the schema
	 * and SELECT on the secret (InstalledTable `liveSecret`) and nothing else, and its publication, the one publication
	 * of a table of the installation, which publishes its footprint tables and, where the ledger stands, the ledger's
	 * folders and files.
	 */
	readonly liveSource:
		| { readonly kind: "none" }
		| {
				readonly kind: "source"
				readonly decoder: string
				readonly publication: string
		  }
}

/**
 * One login of the installation: its worlds' roles, each also its world's schema.
 */
interface ExpectedLogin {
	readonly roles: ReadonlySet<string>
	/** The most any one call of the login may take, in milliseconds, as it declares it (login(...)'s `sla`). */
	readonly slaMillis: number
}

/** An object of the installation a problem names: a relation is a table of the schema. */
type CatalogObject =
	| { readonly kind: "schema"; readonly name: string }
	| { readonly kind: "relation"; readonly name: string }
	| { readonly kind: "column"; readonly relation: string; readonly column: string }
	| { readonly kind: "domain"; readonly name: string }
	| { readonly kind: "function"; readonly name: string }
	| { readonly kind: "world"; readonly name: string }
	| { readonly kind: "view"; readonly world: string; readonly name: string }

/** Which side of a role's memberships a problem reads: the roles it is a member of, or its members. */
type MembershipSide = "memberOf" | "members"

/**
 * One way an installed catalog departs from the erasure ledger's shape, by the rule it breaks and the catalog facts that
 * break it. A membership problem carries the membership as the side it reads holds it, `role` its other role.
 */
export type ErasureProblem =
	| { readonly kind: "publicHolds"; readonly object: CatalogObject; readonly privilege: string }
	| {
			/** A grant to a role but the owner WITH GRANT OPTION, which lets the role pass the privilege on. */
			readonly kind: "grantOption"
			readonly object: CatalogObject
			readonly grantee: string
			readonly privilege: string
	  }
	| {
			readonly kind: "loginHolds"
			readonly object: CatalogObject
			readonly login: string
			readonly privilege: string
	  }
	| {
			readonly kind: "loginLacks"
			readonly object: CatalogObject
			readonly login: string
			readonly privilege: string
	  }
	| {
			readonly kind: "strangerHolds"
			readonly object: CatalogObject
			readonly grantee: string
			readonly privilege: string
	  }
	| {
			readonly kind: "roleHolds"
			readonly object: CatalogObject
			readonly role: string
			readonly privilege: string
	  }
	| {
			/** A role that reads a stored table whole lacks SELECT on a column of its heading (InstalledTable `readers`). */
			readonly kind: "roleLacks"
			readonly object: CatalogObject
			readonly role: string
			readonly privilege: string
	  }
	| { readonly kind: "truncate"; readonly relation: string; readonly grantee: string }
	| { readonly kind: "immutableUpdate"; readonly object: CatalogObject; readonly grantee: string }
	| { readonly kind: "foreignRelation"; readonly relation: string; readonly relkind: string }
	| { readonly kind: "unexpectedTable"; readonly table: string }
	| {
			readonly kind: "storedColumnType"
			readonly table: string
			readonly column: string
			readonly declared: string
			readonly installed: string
	  }
	| { readonly kind: "unexpectedSequence"; readonly sequence: string }
	| { readonly kind: "decoderLacks"; readonly object: CatalogObject; readonly privilege: string }
	| { readonly kind: "strangerPublished"; readonly publication: string; readonly table: string }
	| { readonly kind: "ledgerUnpublished"; readonly publication: string; readonly table: string }
	| { readonly kind: "misowned"; readonly object: CatalogObject; readonly owner: string }
	| { readonly kind: "rowSecurityUnneeded"; readonly table: string }
	| { readonly kind: "rowSecurityMissing"; readonly table: string }
	| { readonly kind: "rowSecurityForced"; readonly table: string }
	| { readonly kind: "domainNotNull"; readonly domain: string }
	| { readonly kind: "notSecurityDefiner"; readonly function: string }
	| { readonly kind: "searchPathUnfixed"; readonly function: string }
	| { readonly kind: "notInlinable"; readonly function: string }
	| {
			readonly kind: "volatility"
			readonly function: string
			readonly required: "IMMUTABLE" | "STABLE" | "VOLATILE"
	  }
	| {
			readonly kind: "nullInput"
			readonly function: string
			readonly required: "STRICT" | "CALLED ON NULL INPUT"
	  }
	| {
			readonly kind: "worldFunctionExecutors"
			readonly function: string
			readonly role: string
			readonly executors: ReadonlyArray<string>
	  }
	| { readonly kind: "foreignFunction"; readonly function: string }
	| { readonly kind: "triggerDisabled"; readonly trigger: string; readonly table: string }
	| { readonly kind: "foreignTrigger"; readonly trigger: string; readonly table: string }
	| {
			readonly kind: "guardMissing"
			readonly table: string
			readonly guard: "immutable rows" | "truncate"
	  }
	| {
			/** A trigger installed otherwise than its CREATE states (ExpectedTrigger): `reason` names the fact. */
			readonly kind: "malformedTrigger"
			readonly trigger: string
			readonly table: string
			readonly reason: string
	  }
	| { readonly kind: "enumLabels"; readonly count: number }
	| {
			/** A constant installed otherwise than as one: a function of arguments, VOLATILE or STABLE, SECURITY DEFINER,
			 * with a SET clause (which keeps PostgreSQL from inlining it), or not owned by the owner. */
			readonly kind: "constantShape"
			readonly function: string
			readonly reason: string
	  }
	| {
			/** A row function or a library function installed otherwise than its CREATE states (StatedShape): of another
			 * language, arguments, strictness or SET clause, VOLATILE or STABLE, SECURITY DEFINER, or not owned by the
			 * owner. */
			readonly kind: "statedShape"
			readonly function: string
			readonly reason: string
	  }
	| {
			/** A constant whose EXECUTE holders are not exactly the world roles whose USAGE, views or other constants call
			 * it: PostgreSQL checks EXECUTE on a function a domain's CHECK or a view calls against the invoker. */
			readonly kind: "constantExecutors"
			readonly function: string
			readonly missing: ReadonlyArray<string>
			readonly extra: ReadonlyArray<string>
	  }
	| {
			/** A roster's or a set's domain whose one CHECK does not read exactly its constant. */
			readonly kind: "domainCheckCalls"
			readonly domain: string
			readonly expected: string
			readonly calls: ReadonlyArray<ReadonlyArray<string>>
	  }
	| { readonly kind: "inertPolicy"; readonly policy: string; readonly table: string }
	| { readonly kind: "policyCommand"; readonly policy: string; readonly table: string }
	| {
			readonly kind: "policyRoles"
			readonly policy: string
			readonly table: string
			readonly roles: ReadonlyArray<string>
	  }
	| { readonly kind: "policyPredicates"; readonly policy: string; readonly table: string }
	| { readonly kind: "foreignType"; readonly type: string }
	| { readonly kind: "elevated"; readonly role: string }
	| { readonly kind: "loginCannotLogIn"; readonly role: string }
	| { readonly kind: "loginInherits"; readonly role: string }
	| {
			readonly kind: "membershipOptions"
			readonly role: string
			readonly side: MembershipSide
			readonly membership: CatalogMembership
	  }
	| {
			readonly kind: "membershipBeyond"
			readonly role: string
			readonly side: MembershipSide
			readonly membership: CatalogMembership
	  }
	| {
			readonly kind: "membershipMissing"
			readonly role: string
			readonly side: MembershipSide
			readonly other: string
	  }
	| { readonly kind: "loginDatabaseSetting"; readonly role: string; readonly setting: string }
	| { readonly kind: "worldRoleLogsIn"; readonly role: string }
	| { readonly kind: "functionOwnerLogsIn"; readonly role: string }
	| { readonly kind: "writerLogsIn"; readonly role: string }
	| { readonly kind: "roleSetting"; readonly role: string; readonly setting: string }
	| { readonly kind: "undeclaredRole"; readonly role: string }
	| { readonly kind: "inheritsOwner"; readonly role: string }
	| {
			readonly kind: "inheritsPrivilege"
			readonly role: string
			readonly from: string
			readonly object: CatalogObject
			readonly privilege: string
	  }
	| { readonly kind: "roleMissing"; readonly role: string }
	| { readonly kind: "orphanWorld"; readonly world: string }
	| {
			readonly kind: "strayWorldGrant"
			readonly object: CatalogObject
			readonly grantee: string
			readonly privilege: string
	  }
	| { readonly kind: "worldFunction"; readonly world: string; readonly function: string }
	| { readonly kind: "worldType"; readonly world: string; readonly type: string }
	| {
			readonly kind: "worldRelationKind"
			readonly world: string
			readonly relation: string
			readonly relkind: string
	  }
	| {
			/** A view whose reloptions are not exactly its kind's: a query entry's security_barrier alone, a whole view's
			 * none. */
			readonly kind: "viewOptions"
			readonly world: string
			readonly view: string
			readonly options: ReadonlyArray<string>
	  }
	| { readonly kind: "worldMissing"; readonly role: string }
	| { readonly kind: "worldViewUndeclared"; readonly world: string; readonly view: string }
	| { readonly kind: "wholeViewUndeclared"; readonly view: string }
	| { readonly kind: "wholeViewMissing"; readonly view: string }
	| {
			readonly kind: "wholeGrantMissing"
			readonly object: CatalogObject
			readonly role: string
			readonly privilege: string
	  }
	| { readonly kind: "defaultAclMissing"; readonly objectType: "f" | "T" }
	| {
			readonly kind: "defaultAclPublic"
			readonly schema: Option.Option<string>
			readonly objectType: string
			readonly privilege: string
	  }

/** The problem, unless the rule holds. */
const unless = (holds: boolean, problem: ErasureProblem): ReadonlyArray<ErasureProblem> =>
	holds ? [] : [problem]

const allowed = {
	table: new Set(["SELECT", "INSERT", "DELETE", "UPDATE"]),
	column: new Set(["SELECT", "INSERT", "UPDATE"]),
	usage: new Set(["USAGE"]),
	function: new Set(["EXECUTE"]),
	ledger: new Set(["SELECT"]),
	none: new Set<string>()
} as const

/** The search path every function grizzle installs fixes. */
const fixedSearchPath = "search_path=pg_catalog, pg_temp"

type Table = Catalog["tables"][number]
type Fn = Catalog["functions"][number]
type Trigger = Catalog["triggers"][number]
type Policy = Catalog["policies"][number]
type Role = Catalog["roles"][number]
type World = Catalog["worlds"][number]

/** A grant on one object of the installation. */
interface HeldGrant extends CatalogGrant {
	readonly object: CatalogObject
}

const on = (object: CatalogObject, grants: ReadonlyArray<CatalogGrant>): ReadonlyArray<HeldGrant> =>
	Arr.map(grants, (g) => ({
		object,
		grantee: g.grantee,
		privilege: g.privilege,
		grantable: g.grantable
	}))

const columnGrants = (t: Table): ReadonlyArray<HeldGrant> =>
	Arr.map(t.columnGrants, (g) => ({
		object: { kind: "column", relation: t.name, column: g.column },
		grantee: g.grantee,
		privilege: g.privilege,
		grantable: g.grantable
	}))

/**
 * Every grant on an object of the installation: the schema, its relations and their columns, domains and functions,
 * each world's schema and views, and each level's schema of whole views and its views.
 */
const heldGrants = (catalog: Catalog): ReadonlyArray<HeldGrant> => [
	...on({ kind: "schema", name: catalog.schema }, catalog.schemaGrants),
	...Arr.flatMap(catalog.tables, (t) => [
		...on({ kind: "relation", name: t.name }, t.grants),
		...columnGrants(t)
	]),
	...Arr.flatMap(catalog.domains, (d) => on({ kind: "domain", name: d.name }, d.grants)),
	...Arr.flatMap(catalog.functions, (f) => on({ kind: "function", name: f.name }, f.grants)),
	...Arr.flatMap([...catalog.worlds, ...catalog.wholes], (w) => [
		...on({ kind: "world", name: w.name }, w.grants),
		...Arr.flatMap(w.relations, (v) => on({ kind: "view", world: w.name, name: v.name }, v.grants))
	])
]

/** What judging one catalog reads beside the catalog itself. */
interface Judging {
	readonly catalog: Catalog
	readonly expect: ErasureExpectation
	readonly owner: string
	/** Every world's role the expectation declares. */
	readonly worldRoles: ReadonlySet<string>
	/** Every role the expectation declares, as what it is. */
	readonly roles: ReadonlyMap<string, DeclaredRole>
}

/**
 * Every grant names the owner, a world role holding only what its object allows, or a login holding what admission and
 * a Db transaction take as the login (`forLogins`: USAGE on the schema, SELECT on the ledger and its head, EXECUTE on
 * the snapshot guard, nothing elsewhere); PUBLIC holds nothing.
 */
const grantProblems = (
	j: Judging,
	held: ReadonlyArray<HeldGrant>,
	privileges: ReadonlySet<string>,
	forLogins: ReadonlySet<string>
): ReadonlyArray<ErasureProblem> =>
	Arr.flatMap(held, (g): ReadonlyArray<ErasureProblem> => {
		if (g.grantee === j.owner) {
			return []
		}
		if (g.grantee === "PUBLIC") {
			return [{ kind: "publicHolds", object: g.object, privilege: g.privilege }]
		}
		if (j.expect.logins.has(g.grantee)) {
			return unless(forLogins.has(g.privilege), {
				kind: "loginHolds",
				object: g.object,
				login: g.grantee,
				privilege: g.privilege
			})
		}
		if (g.grantee === j.expect.writer) {
			return unless(writerMay(g), {
				kind: "strangerHolds",
				object: g.object,
				grantee: g.grantee,
				privilege: g.privilege
			})
		}
		if (Option.contains(j.expect.functionOwner, g.grantee)) {
			return unless(functionOwnerMay(j, g), {
				kind: "strangerHolds",
				object: g.object,
				grantee: g.grantee,
				privilege: g.privilege
			})
		}
		if (!j.worldRoles.has(g.grantee)) {
			return [
				{ kind: "strangerHolds", object: g.object, grantee: g.grantee, privilege: g.privilege }
			]
		}
		return unless(privileges.has(g.privilege), {
			kind: "roleHolds",
			object: g.object,
			role: g.grantee,
			privilege: g.privilege
		})
	})

/** What the function owner may hold: USAGE on the schema, and EXECUTE on a declared function, which it owns. */
const functionOwnerMay = (j: Judging, g: HeldGrant): boolean =>
	(g.object.kind === "schema" && g.privilege === "USAGE") ||
	(g.object.kind === "function" &&
		g.privilege === "EXECUTE" &&
		j.expect.functions.get(g.object.name)?.kind === "declared")

/**
 * What the writer may hold of the installation's objects: what a generation's grants hold (physical/ddl/writer.ts
 * writerGrants, WriterGrant), USAGE on a schema or a domain, a table's SELECT, INSERT, UPDATE or DELETE, a column's of
 * them, and a function's EXECUTE; never TRUNCATE, REFERENCES, TRIGGER, MAINTAIN or CREATE.
 */
const writerMay = (g: HeldGrant): boolean => {
	switch (g.object.kind) {
		case "schema":
		case "domain":
			return g.privilege === "USAGE"
		case "relation":
		case "column":
			return ["SELECT", "INSERT", "UPDATE", "DELETE"].includes(g.privilege)
		case "function":
			return g.privilege === "EXECUTE"
		case "world":
		case "view":
			return false
	}
}

/** The name of a volatility as pg_proc.provolatile spells it. */
const volatilityNames = { i: "IMMUTABLE", s: "STABLE", v: "VOLATILE" } as const

/** A name PostgreSQL's quote_identifier leaves unquoted: lower case letters, digits, underscores and dollar signs. */
const plainIdentifier = regex("^[a-z_][a-z0-9_$]*$")

/**
 * The search_path a declared function pins (physical/ddl/functions.ts, sql/print.ts declaredSearchPath): pg_catalog, its
 * own schema, its level's, which is the root's only for a function the root declares, then the installation's where its
 * body names a variant's types and its level is not the root's, pg_temp, as PostgreSQL stores it in pg_proc.proconfig,
 * each name quoted only where it must be.
 */
const searchPathConfig = (path: ReadonlyArray<string>): string =>
	`search_path=${Arr.join(
		Arr.map(path, (schema) =>
			plainIdentifier.test(schema) ? schema : `"${Str.replaceAll('"', '""')(schema)}"`
		),
		", "
	)}`

/** Each login holds what admission and a Db transaction take as the login. */
const loginLacks = (
	j: Judging,
	object: CatalogObject,
	grants: ReadonlyArray<CatalogGrant>,
	privilege: string
): ReadonlyArray<ErasureProblem> =>
	Arr.flatMap([...j.expect.logins.keys()], (login) =>
		unless(
			Arr.some(grants, (g) => g.grantee === login && g.privilege === privilege),
			{ kind: "loginLacks", object, login, privilege }
		)
	)

/** What `t` is to the installation, none for a relation it does not create (InstalledTable). */
const tableOf = (j: Judging, t: Table): Option.Option<InstalledTable> =>
	t.kind === "r" ? Option.fromUndefinedOr(j.expect.tables.get(t.name)) : Option.none()

/**
 * What a world role may hold on a table, and on a column of it, by what the table is (InstalledTable), the one reading
 * of a world's grants on a relation: a table's privileges on an authored relation's; nothing on any other, a head's
 * among them, which only grizzle's own functions, its migrations or the judge write and only the owner, its views, the
 * logins (the ledger) or the decoder (the secret) read, but a stored table's column SELECT its readers hold
 * (`storedReaderHolds`).
 */
const worldPrivileges = (table: InstalledTable): WorldPrivileges => {
	switch (table.kind) {
		case "authored":
			return { table: allowed.table, column: allowed.column }
		case "stored":
		case "head":
		case "ledger":
		case "bookkeeping":
		case "founding":
		case "judgeMarker":
		case "liveSecret":
			return { table: allowed.none, column: allowed.none }
	}
}

/** Whether every login reads a table of the ledger (LedgerPart): its folders, which every Db transaction's fence locks,
 * and its head, which every Db transaction's entry reads (physical/ddl/ledger.ts snapshotAdmission). */
const loginsReadLedger = (part: LedgerPart): boolean => {
	switch (part) {
		case "folders":
		case "head":
			return true
		case "files":
			return false
	}
}

/** Whether the live source publishes a table of the ledger (LedgerPart): its folders and its files, every migration's
 * record, never its head. */
const ledgerPublished = (part: LedgerPart): boolean => {
	switch (part) {
		case "folders":
		case "files":
			return true
		case "head":
			return false
	}
}

/** Whether every login reads `table` (loginsReadLedger): a table of the ledger's alone. */
const loginsRead = (table: InstalledTable): boolean =>
	table.kind === "ledger" && loginsReadLedger(table.part)

/** Whether a column grant on a stored table is one a role reading it whole holds: SELECT on a column of its heading
 * (InstalledTable `readers`, physical/ddl/roles.ts wholeGrants). */
const storedReaderHolds = (table: InstalledTable, g: HeldGrant): boolean =>
	table.kind === "stored" &&
	g.privilege === "SELECT" &&
	g.object.kind === "column" &&
	(table.readers.get(g.grantee)?.has(g.object.column) ?? false)

/** Each column of its heading a role reading a stored table whole lacks SELECT on (InstalledTable `readers`). */
const storedReaderLacks = (t: Table, table: InstalledTable): ReadonlyArray<ErasureProblem> =>
	table.kind !== "stored"
		? []
		: Arr.flatMap([...table.readers], ([role, columns]) =>
				Arr.flatMap([...columns], (column) =>
					unless(
						Arr.some(
							t.columnGrants,
							(g) => g.grantee === role && g.column === column && g.privilege === "SELECT"
						),
						{
							kind: "roleLacks",
							object: { kind: "column", relation: t.name, column },
							role,
							privilege: "SELECT"
						}
					)
				)
			)

/** Whether the live source publishes `table` among the installation's: an authored table, a stored derived relation's,
 * or a table of the ledger it publishes (ledgerPublished). */
const sourcePublished = (table: InstalledTable): boolean => {
	switch (table.kind) {
		case "authored":
		case "stored":
			return true
		case "ledger":
			return ledgerPublished(table.part)
		case "bookkeeping":
		case "head":
		case "founding":
		case "judgeMarker":
		case "liveSecret":
			return false
	}
}

/** What a login may hold on a table: SELECT on a table every login reads (loginsRead), nothing on any other. */
const loginPrivileges = (table: InstalledTable): ReadonlySet<string> =>
	loginsRead(table) ? allowed.ledger : allowed.none

/**
 * What a non-owner's grant on a table or a column of it confers: no TRUNCATE, UPDATE only on an authored mutable
 * relation's or of a family's successor column of an authored relation (InstalledTable `successors`).
 */
const conferredProblems = (
	j: Judging,
	t: Table,
	table: InstalledTable,
	g: HeldGrant
): ReadonlyArray<ErasureProblem> => {
	if (g.grantee === j.owner) {
		return []
	}
	if (g.privilege === "TRUNCATE") {
		return [{ kind: "truncate", relation: t.name, grantee: g.grantee }]
	}
	if (g.privilege === "UPDATE") {
		return unless(
			table.kind === "authored" &&
				(table.mutable || (g.object.kind === "column" && table.successors.has(g.object.column))),
			{
				kind: "immutableUpdate",
				object: g.object,
				grantee: g.grantee
			}
		)
	}
	return []
}

/** Whether `g` is the decoder login's SELECT on the live secret, its one grant on a relation. */
const decoderReads = (j: Judging, table: InstalledTable, g: HeldGrant): boolean =>
	table.kind === "liveSecret" &&
	j.expect.liveSource.kind === "source" &&
	g.grantee === j.expect.liveSource.decoder &&
	g.privilege === "SELECT"

/** What a world role may hold on a table, and on a column of it. */
interface WorldPrivileges {
	readonly table: ReadonlySet<string>
	readonly column: ReadonlySet<string>
}

/**
 * One catalog relation: a relation of a kind grizzle never installs, a materialized view among them, or a table it does
 * not create, each drift in itself, reported once as such and never judged as a grizzle table; or a table it creates,
 * judged by what it is (InstalledTable).
 */
const tableProblems = (j: Judging, t: Table): ReadonlyArray<ErasureProblem> => {
	if (t.kind !== "r") {
		return [{ kind: "foreignRelation", relation: t.name, relkind: t.kind }]
	}
	return Option.match(tableOf(j, t), {
		onNone: (): ReadonlyArray<ErasureProblem> => [{ kind: "unexpectedTable", table: t.name }],
		onSome: (table) => installedTableProblems(j, t, table)
	})
}

/** A type as PostgreSQL's format_type and grizzle's printer spell it: each identifier unquoted, and pg_catalog's types
 * unqualified, as format_type prints them where pg_catalog is on the path. */
const unquoted = (text: string): string =>
	Str.replaceAll("pg_catalog.", "")(Str.replaceAll('"', "")(text))

/**
 * Each column of a stored table whose installed type, typmod or collation is not the one its heading declares
 * (StoredTableColumn): the type as format_type prints atttypid and atttypmod, the collation as pg_attribute.attcollation
 * names it where the heading states one. So a stored column holds its declared domain, CHECK and all, its typmod and
 * its collation, whatever PostgreSQL would resolve its definition's output to.
 */
const storedColumnProblems = (
	t: Table,
	columns: ReadonlyArray<StoredTableColumn>
): ReadonlyArray<ErasureProblem> =>
	Arr.flatMap(columns, (c): ReadonlyArray<ErasureProblem> => {
		const held = Arr.findFirst(t.columns, (x) => x.name === c.name)
		const declared = `${unquoted(printType(c.type))}${c.collation === "default" ? "" : ` COLLATE ${c.collation.schema}.${c.collation.name}`}`
		const installed = Option.match(held, {
			onNone: () => "no column",
			onSome: (x) =>
				`${unquoted(x.type.formatted)}${c.collation === "default" ? "" : ` COLLATE ${Option.getOrElse(x.collation, () => "none")}`}`
		})
		return declared === installed
			? []
			: [{ kind: "storedColumnType", table: t.name, column: c.name, declared, installed }]
	})

const installedTableProblems = (
	j: Judging,
	t: Table,
	table: InstalledTable
): ReadonlyArray<ErasureProblem> => {
	const relation: CatalogObject = { kind: "relation", name: t.name }
	const held = on(relation, t.grants)
	const own = Arr.filter(held, (g) => !decoderReads(j, table, g))
	const columns = columnGrants(t)
	const world = worldPrivileges(table)
	return [
		...(table.kind === "stored" ? storedColumnProblems(t, table.columns) : []),
		...unless(t.owner === j.owner, { kind: "misowned", object: relation, owner: t.owner }),
		...unless(
			t.rowSecurity === j.expect.rowSecure.has(t.name),
			t.rowSecurity
				? { kind: "rowSecurityUnneeded", table: t.name }
				: { kind: "rowSecurityMissing", table: t.name }
		),
		...unless(!t.forceRowSecurity, { kind: "rowSecurityForced", table: t.name }),
		...grantProblems(j, own, world.table, loginPrivileges(table)),
		...grantProblems(
			j,
			Arr.filter(columns, (g) => !storedReaderHolds(table, g)),
			world.column,
			allowed.none
		),
		...storedReaderLacks(t, table),
		...(loginsRead(table) ? loginLacks(j, relation, t.grants, "SELECT") : []),
		...unless(table.kind !== "liveSecret" || Arr.some(held, (g) => decoderReads(j, table, g)), {
			kind: "decoderLacks",
			object: relation,
			privilege: "SELECT"
		}),
		...Arr.flatMap([...own, ...columns], (g) => conferredProblems(j, t, table, g))
	]
}

/** Whether `p` publishes a table of the installation, one of its level schemas' (read.ts publishedTables), whose kind
 * `published` admits. */
const publishesOf = (
	j: Judging,
	p: CatalogPublishedTable,
	published: (table: InstalledTable) => boolean
): boolean => Option.exists(Option.fromUndefinedOr(j.expect.tables.get(p.table)), published)

/**
 * What the database's publications publish of the installation: only the live source's publication publishes a table of
 * it, and only an authored table, a stored derived relation's or a table of the ledger, never the secret; and where a
 * table of the ledger stands, that publication publishes it, so every migration applied reaches the leader.
 */
const publicationProblems = (j: Judging): ReadonlyArray<ErasureProblem> => {
	const source = j.expect.liveSource
	const sourcePublishes = (p: CatalogPublishedTable): boolean =>
		source.kind === "source" &&
		p.publication === source.publication &&
		publishesOf(j, p, sourcePublished)
	const stranger = Arr.flatMap(j.catalog.publishedTables, (p) =>
		unless(sourcePublishes(p), {
			kind: "strangerPublished",
			publication: p.publication,
			table: `${p.schema}.${p.table}`
		})
	)
	if (source.kind === "none") {
		return stranger
	}
	return [
		...stranger,
		...Arr.flatMap(j.catalog.tables, (t) =>
			unless(
				!Option.exists(
					tableOf(j, t),
					(table) => table.kind === "ledger" && ledgerPublished(table.part)
				) ||
					Arr.some(
						j.catalog.publishedTables,
						(p) =>
							p.publication === source.publication &&
							p.table === t.name &&
							publishesOf(j, p, (table) => table.kind === "ledger" && ledgerPublished(table.part))
					),
				{ kind: "ledgerUnpublished", publication: source.publication, table: t.name }
			)
		)
	]
}

/**
 * A SECURITY DEFINER function grizzle installs, owned by the owner, its search_path fixed: a world's function is STABLE
 * and executable by the writer alone; every other is VOLATILE, and is the refusal function, a retirable
 * unit's hold or retirement, the borrow function or a head's stamp function (EXECUTE to world roles alone), the
 * snapshot guard and the session seal (EXECUTE to every login and no role), the claims entry and reader (EXECUTE to every
 * login and world role), or a law function (EXECUTE to no one); the rule judge's prefix is STABLE, EXECUTE to no
 * one. A function the installation does not include is
 * foreign, and judged as one that grants EXECUTE to no one.
 */
const functionProblems = (j: Judging, f: Fn): ReadonlyArray<ErasureProblem> => {
	const object: CatalogObject = { kind: "function", name: f.name }
	const held = on(object, f.grants)
	/** The roles that may execute it; PUBLIC is judged by grantProblems. */
	const executors = new Set(
		Arr.flatMap(f.grants, (g) =>
			g.grantee === j.owner || g.grantee === "PUBLIC" ? [] : [g.grantee]
		)
	)
	const installed = [
		...unless(f.owner === j.owner, { kind: "misowned", object, owner: f.owner }),
		...unless(f.securityDefiner, { kind: "notSecurityDefiner", function: f.name }),
		...unless(Arr.contains(f.config, fixedSearchPath), {
			kind: "searchPathUnfixed",
			function: f.name
		})
	]
	const definer = [
		...installed,
		...unless(f.volatility === "v", { kind: "volatility", function: f.name, required: "VOLATILE" })
	]
	const expected = j.expect.functions.get(f.name)
	if (expected === undefined) {
		return [
			...definer,
			{ kind: "foreignFunction", function: f.name },
			...grantProblems(j, held, allowed.none, allowed.none)
		]
	}
	switch (expected.kind) {
		case "clockReading":
			return [
				...unless(f.owner === j.owner, { kind: "misowned", object, owner: f.owner }),
				...unless(!f.securityDefiner && f.config.length === 0, {
					kind: "notInlinable",
					function: f.name
				}),
				...unless(f.volatility === "v", {
					kind: "volatility",
					function: f.name,
					required: "VOLATILE"
				}),
				...grantProblems(j, held, allowed.none, allowed.none)
			]
		case "declared":
			return [
				...unless(Option.contains(j.expect.functionOwner, f.owner), {
					kind: "misowned",
					object,
					owner: f.owner
				}),
				...unless(f.securityDefiner, { kind: "notSecurityDefiner", function: f.name }),
				...unless(Arr.contains(f.config, searchPathConfig(expected.path)), {
					kind: "searchPathUnfixed",
					function: f.name
				}),
				...unless(f.volatility === expected.volatility, {
					kind: "volatility",
					function: f.name,
					required: volatilityNames[expected.volatility]
				}),
				...unless(f.strict === expected.strict, {
					kind: "nullInput",
					function: f.name,
					required: expected.strict ? "STRICT" : "CALLED ON NULL INPUT"
				}),
				...grantProblems(j, held, allowed.function, allowed.none)
			]
		case "world":
			return [
				...installed,
				...unless(f.volatility === "s", {
					kind: "volatility",
					function: f.name,
					required: "STABLE"
				}),
				...grantProblems(j, held, allowed.function, allowed.none),
				...unless(executors.size === 1 && executors.has(j.expect.writer), {
					kind: "worldFunctionExecutors",
					function: f.name,
					role: expected.role,
					executors: Arr.sort([...executors], Order.String)
				})
			]
		case "refusal":
		case "borrow":
		case "stamp":
			return [...definer, ...grantProblems(j, held, allowed.function, allowed.none)]
		case "snapshotGuard":
		case "sessionSeal":
			return [
				...definer,
				...grantProblems(j, held, allowed.none, allowed.function),
				...loginLacks(j, object, f.grants, "EXECUTE")
			]
		case "claims":
			return [
				...definer,
				...grantProblems(j, held, allowed.function, allowed.function),
				...loginLacks(j, object, f.grants, "EXECUTE")
			]
		case "immutableGuard":
		case "rule":
		case "clock":
			return [...definer, ...grantProblems(j, held, allowed.none, allowed.none)]
		case "judgePrefix":
			return [
				...installed,
				...unless(f.volatility === "s", {
					kind: "volatility",
					function: f.name,
					required: "STABLE"
				}),
				...grantProblems(j, held, allowed.none, allowed.none)
			]
		case "names":
		case "live":
		case "closedConstant":
			return [
				...constantShapeProblems(j, f),
				...grantProblems(j, held, allowed.function, allowed.none),
				...constantExecutorProblems(j, f, expected)
			]
		case "rowFunction":
		case "libraryFunction":
			return [
				...statedShapeProblems(j, f, expected.shape),
				...grantProblems(j, held, allowed.function, allowed.none),
				...constantExecutorProblems(j, f, expected)
			]
	}
}

/**
 * A row function or a library function holds the shape its CREATE states (StatedShape): its language, its arguments
 * exactly its parameters in order, STRICT exactly where stated, its SET clauses exactly the stated ones, IMMUTABLE,
 * owned by the owner and not SECURITY DEFINER.
 */
const statedShapeProblems = (
	j: Judging,
	f: Fn,
	stated: StatedShape
): ReadonlyArray<ErasureProblem> => {
	const shape = (holds: boolean, reason: string) =>
		unless(holds, { kind: "statedShape", function: f.name, reason })
	const named = Arr.map(
		f.args === "" ? [] : Str.split(f.args, ", "),
		(arg) => Str.split(arg, " ")[0]
	)
	return [
		...shape(f.owner === j.owner, `owned by ${f.owner}`),
		...shape(f.language === stated.language, `of language ${f.language}, not ${stated.language}`),
		...shape(
			named.length === stated.params.length &&
				Arr.every(named, (name, i) => name === stated.params[i]),
			`of arguments (${f.args}), not (${Arr.join(stated.params, ", ")})`
		),
		...shape(f.strict === stated.strict, f.strict ? "STRICT" : "not STRICT"),
		...shape(f.volatility === "i", `of volatility ${f.volatility}`),
		...shape(!f.securityDefiner, "SECURITY DEFINER"),
		...shape(
			f.config.length === stated.config.length &&
				Arr.every(f.config, (c, i) => c === stated.config[i]),
			`with SET ${Arr.join(f.config, ", ")}, not ${Arr.join(stated.config, ", ")}`
		)
	]
}

/**
 * A constant is a SQL function of no argument, IMMUTABLE, owned by the owner, neither SECURITY DEFINER nor carrying a
 * SET clause, so PostgreSQL inlines it and folds a call of it at plan time (sql/ast.ts CreateConstant).
 */
const constantShapeProblems = (j: Judging, f: Fn): ReadonlyArray<ErasureProblem> => {
	const shape = (holds: boolean, reason: string) =>
		unless(holds, { kind: "constantShape", function: f.name, reason })
	return [
		...shape(f.owner === j.owner, `owned by ${f.owner}`),
		...shape(f.language === "sql", `of language ${f.language}, not sql`),
		...shape(f.args === "", `of arguments (${f.args})`),
		...shape(f.volatility === "i", `of volatility ${f.volatility}`),
		...shape(!f.securityDefiner, "SECURITY DEFINER"),
		...shape(f.config.length === 0, `with SET ${Arr.join(f.config, ", ")}`)
	]
}

/** The world roles whose views call the function `name`: each world's role is its schema's name, and each whole view's
 * readers are the roles holding its relation whole. */
const viewCallers = (j: Judging, name: string): ReadonlySet<string> =>
	new Set([
		...Arr.flatMap(j.catalog.worlds, (w) =>
			Arr.some(w.relations, (v) => Arr.contains(v.calls, name)) ? [w.name] : []
		),
		...Arr.flatMap(j.catalog.wholes, (w) =>
			Arr.flatMap(w.relations, (v) =>
				Arr.contains(v.calls, name)
					? [...(j.expect.wholeViews.get(`${w.name}.${v.name}`) ?? [])]
					: []
			)
		)
	])

/** The world roles that insert into or update any of `tables`, whose CHECKs PostgreSQL evaluates as the invoker. */
const tableWriters = (j: Judging, tables: ReadonlyArray<string>): ReadonlySet<string> =>
	new Set(
		Arr.flatMap(j.catalog.tables, (t) =>
			t.kind === "r" && Arr.contains(tables, t.name)
				? Arr.flatMap([...t.grants, ...t.columnGrants], (g) =>
						(g.privilege === "INSERT" || g.privilege === "UPDATE") && j.worldRoles.has(g.grantee)
							? [g.grantee]
							: []
					)
				: []
		)
	)

/** A type by its schema and name. */
type TypeName = Pick<CatalogType, "schema" | "name">

/**
 * Whether a type of the catalog rests on the domain `domain`: the domain itself, or a domain of the installation's
 * levels based on it down its chain.
 */
const restingOn = (j: Judging, domain: string): ((type: TypeName) => boolean) => {
	const bases = new Map<string, string>(
		Arr.flatMap(j.catalog.domains, (d) =>
			j.catalog.levels.includes(d.base.schema) ? [[d.name, d.base.name] as const] : []
		)
	)
	const restsOn = (name: string): boolean =>
		name === domain ||
		Option.match(Option.fromUndefinedOr(bases.get(name)), {
			onNone: () => false,
			onSome: restsOn
		})
	return (type) => j.catalog.levels.includes(type.schema) && restsOn(type.name)
}

/**
 * The tables of the schema with a column whose type rests on the domain `domain` (restingOn): a write of one coerces
 * into the domain, which runs its CHECK as the invoker, a generated column's included.
 */
const tablesOn = (j: Judging, domain: string): ReadonlyArray<string> => {
	const rests = restingOn(j, domain)
	return Arr.flatMap(j.catalog.tables, (t) =>
		Arr.some(t.columns, (c) => rests(c.type)) ? [t.name] : []
	)
}

/**
 * The world roles that use the domain `domain`, whose CHECK's constants each runs as the invoker (restingOn): each
 * holding SELECT on a view, its world's or a whole view, with a column resting on it; INSERT, UPDATE or SELECT on a
 * whole table with such a column, or INSERT or UPDATE on such a column; a whole closed relation, a roster, whose
 * type rests on it; or a served statement coercing a value into a type resting on it (ErasureExpectation `heldTypes`). A SELECT on a column alone, a family owner's key or copied field
 * its members' writer reads, is no use of its domain.
 */
const domainUsers = (j: Judging, domain: string): ReadonlySet<string> => {
	const rests = restingOn(j, domain)
	const world = (g: CatalogGrant): ReadonlyArray<string> =>
		j.worldRoles.has(g.grantee) ? [g.grantee] : []
	return new Set([
		...Arr.flatMap([...j.catalog.worlds, ...j.catalog.wholes], (w) =>
			Arr.flatMap(w.relations, (v) =>
				Arr.some(v.columns, (c) => rests(c.type))
					? Arr.flatMap(v.grants, (g) => (g.privilege === "SELECT" ? world(g) : []))
					: []
			)
		),
		...Arr.flatMap(j.catalog.tables, (t) => {
			const resting = new Set<string>(
				Arr.flatMap(t.columns, (c) => (rests(c.type) ? [c.name] : []))
			)
			if (resting.size === 0) {
				return []
			}
			return [
				...Arr.flatMap(t.grants, (g) =>
					g.privilege === "INSERT" || g.privilege === "UPDATE" || g.privilege === "SELECT"
						? world(g)
						: []
				),
				...Arr.flatMap(t.columnGrants, (g) =>
					(g.privilege === "INSERT" || g.privilege === "UPDATE") && resting.has(g.column)
						? world(g)
						: []
				)
			]
		}),
		...Arr.flatMap([...j.expect.heldTypes], ([role, types]) =>
			Arr.some([...types], rests) ? [role] : []
		)
	])
}

/** The world roles holding EXECUTE on the function `name`. */
const executorsOf = (j: Judging, name: string): ReadonlySet<string> =>
	new Set(
		Arr.flatMap(j.catalog.functions, (f) =>
			f.name === name
				? Arr.flatMap(f.grants, (g) =>
						g.privilege === "EXECUTE" && j.worldRoles.has(g.grantee) ? [g.grantee] : []
					)
				: []
		)
	)

/**
 * EXECUTE on a constant goes exactly to the world roles that call it as invokers (§3.12, "Role views"): a live
 * constant's, a hex literal that calls nothing, to the roles that use its roster's and its bits domains, whose CHECKs
 * call it (`domainUsers`), and the roles that insert into or update a table with a column whose type rests on one of
 * them (`tablesOn`), a generated column's of a containment selected by a set among them, which no field of the writer's
 * relations need type; a names constant's to the roles whose views decode a closed id through it; a declared closed
 * relation's own constant's to every world role, since
 * a role holds every closed relation of its base but a roster (analysis/schema.ts CheckedSchema) and its queries' closed
 * reads call the relation's constants as the invoker; and any closed constant's to the roles whose views call it and
 * the roles that insert into or update a table whose CHECK or generated column calls it, a law's CHECK alone reading
 * a constant of no declared relation; a row function's to the writers of the tables whose CHECKs and generated columns
 * call it, and a library function's to every world role, which physical/ddl/library.ts grants it to, a role's reads
 * computing it as its writes do.
 */
const constantExecutorProblems = (
	j: Judging,
	f: Fn,
	expected: Extract<
		InstalledFunction,
		{ readonly kind: "names" | "live" | "closedConstant" | "rowFunction" | "libraryFunction" }
	>
): ReadonlyArray<ErasureProblem> => {
	const required = new Set<string>(viewCallers(j, f.name))
	switch (expected.kind) {
		case "live":
			for (const domain of expected.domains) {
				for (const r of [...domainUsers(j, domain), ...tableWriters(j, tablesOn(j, domain))]) {
					required.add(r)
				}
			}
			break
		case "names":
			break
		case "closedConstant":
			if (expected.declared) {
				for (const r of j.worldRoles) {
					required.add(r)
				}
			}
			for (const r of tableWriters(j, expected.tables)) {
				required.add(r)
			}
			break
		case "rowFunction":
			for (const r of tableWriters(j, expected.tables)) {
				required.add(r)
			}
			break
		case "libraryFunction":
			for (const r of j.worldRoles) {
				required.add(r)
			}
			break
	}
	const held = executorsOf(j, f.name)
	const missing = Arr.sort(
		Arr.filter([...required], (r) => !held.has(r)),
		Order.String
	)
	const extra = Arr.sort(
		Arr.filter([...held], (r) => !required.has(r)),
		Order.String
	)
	return unless(missing.length === 0 && extra.length === 0, {
		kind: "constantExecutors",
		function: f.name,
		missing,
		extra
	})
}

/** A roster's and a set's domain has one CHECK, which calls exactly its roster's live-codes constant (pg_depend). */
const rosterDomainProblems = (j: Judging): ReadonlyArray<ErasureProblem> =>
	Arr.flatMap([...j.expect.functions], ([name, f]) =>
		f.kind !== "live"
			? []
			: Arr.flatMap(f.domains, (domainName) => {
					const domain = Arr.findFirst(j.catalog.domains, (d) => d.name === domainName)
					const calls = Option.match(domain, {
						onNone: () => [],
						onSome: (d) => Arr.map(d.constraints, (c) => c.calls)
					})
					return unless(
						calls.length === 1 && Arr.every(calls, (c) => c.length === 1 && c[0] === name),
						{
							kind: "domainCheckCalls",
							domain: domainName,
							expected: name,
							calls
						}
					)
				})
	)

/** pg_trigger.tgtype's bits: a row trigger, BEFORE, its events, and INSTEAD OF. */
export const tgtype = {
	row: 1,
	before: 2,
	insert: 4,
	delete: 8,
	update: 16,
	truncate: 32,
	instead: 64
} as const

/** The transition tables a statement trigger AFTER one event references, as PostgreSQL allows them: an INSERT's new
 * rows, a DELETE's old rows, an UPDATE's both (sql/print.ts transitionReferences). */
const transitionsOf = {
	insert: { old: false, new: true },
	update: { old: true, new: true },
	delete: { old: true, new: false }
} as const

/** The one event of `type` among an INSERT, an UPDATE and a DELETE, none for a type of no such event or of two. */
const singleEvent = (type: number): Option.Option<keyof typeof transitionsOf> => {
	const events = Arr.filter(
		["insert", "update", "delete"] as const,
		(e) => (type & tgtype[e]) !== 0
	)
	return events.length === 1 && (type & tgtype.truncate) === 0 ? Arr.head(events) : Option.none()
}

/**
 * What a trigger of each kind is, whatever its CREATE states: an immutability guard, a BEFORE trigger of its rows'
 * UPDATE and DELETE on an authored immutable relation's table alone, or a TRUNCATE guard, a BEFORE trigger of a
 * TRUNCATE on an authored relation's table or a stored relation's (guarded), no constraint; a constraint
 * trigger, a row trigger AFTER its events, DEFERRABLE INITIALLY DEFERRED, of no transition table; a transition
 * trigger, a statement trigger AFTER one event, referencing exactly that event's transition tables (`transitionsOf`),
 * no constraint and no WHEN. The reason each departure is, none for a trigger of its kind.
 */
const triggerPosture = (j: Judging, t: Trigger, kind: TriggerKind): ReadonlyArray<string> => {
	const after = (t.type & (tgtype.before | tgtype.instead)) === 0
	const row = (t.type & tgtype.row) !== 0
	const deferred = t.constraint && t.deferrable && t.deferred
	const unconstrained = !t.constraint && !t.deferrable && !t.deferred
	const noTransitions = !t.oldTable && !t.newTable
	const reasons = (held: ReadonlyArray<readonly [boolean, string]>): ReadonlyArray<string> =>
		Arr.flatMap(held, ([holds, reason]) => (holds ? [] : [reason]))
	switch (kind) {
		case "immutable rows":
		case "truncate":
			return reasons([
				[
					t.type ===
						(kind === "immutable rows"
							? tgtype.row + tgtype.before + tgtype.delete + tgtype.update
							: tgtype.before + tgtype.truncate),
					`a guard of tgtype ${t.type}`
				],
				[
					Option.exists(Option.fromUndefinedOr(j.expect.tables.get(t.table)), (table) =>
						guarded(table).includes(kind)
					),
					`a guard of ${kind} on a table that carries none`
				],
				[
					unconstrained && noTransitions,
					"a guard that is a constraint or references transition tables"
				]
			])
		case "constraint":
			return reasons([
				[
					row && after,
					`a constraint trigger of tgtype ${t.type}, not a row trigger AFTER its events`
				],
				[deferred, "a constraint trigger not DEFERRABLE INITIALLY DEFERRED"],
				[noTransitions, "a constraint trigger referencing transition tables"]
			])
		case "transition":
			return reasons([
				[
					!row && after,
					`a transition trigger of tgtype ${t.type}, not a statement trigger AFTER its event`
				],
				[
					Option.exists(
						singleEvent(t.type),
						(e) => t.oldTable === transitionsOf[e].old && t.newTable === transitionsOf[e].new
					),
					"a transition trigger not of one event referencing exactly that event's transition tables"
				],
				[unconstrained && !t.qualified, "a transition trigger that is a constraint or has a WHEN"]
			])
	}
}

/**
 * Every trigger is enabled, and is PostgreSQL's internal foreign-key trigger or one the installation creates on its
 * table under its name (ErasureExpectation `triggers`), of its kind's shape (`triggerPosture`) and as its CREATE states
 * it (ExpectedTrigger): its tgtype, its function, its UPDATE OF columns and whether it has a WHEN. No other trigger
 * exists.
 */
const triggerProblems = (j: Judging, t: Trigger): ReadonlyArray<ErasureProblem> => {
	const enabled = unless(t.enabled === "O", {
		kind: "triggerDisabled",
		trigger: t.name,
		table: t.table
	})
	if (t.internal) {
		return enabled
	}
	const expected = j.expect.triggers.get([t.table, t.name])
	if (expected === undefined) {
		return [...enabled, { kind: "foreignTrigger", trigger: t.name, table: t.table }]
	}
	const stated = (holds: boolean, reason: string): ReadonlyArray<string> => (holds ? [] : [reason])
	return [
		...enabled,
		...Arr.map(
			[
				...triggerPosture(j, t, expected.kind),
				...stated(t.type === expected.type, `of tgtype ${t.type}, not ${expected.type}`),
				...stated(
					t.functionSchema === expected.function.schema && t.function === expected.function.name,
					`running ${t.functionSchema}.${t.function}, not ${expected.function.schema}.${expected.function.name}`
				),
				...stated(
					Arr.makeEquivalence(Str.Equivalence)(t.columns, expected.columns),
					`of UPDATE OF (${Arr.join(t.columns, ", ")}), not (${Arr.join(expected.columns, ", ")})`
				),
				...stated(t.qualified === expected.qualified, t.qualified ? "with a WHEN" : "with no WHEN")
			],
			(reason): ErasureProblem => ({
				kind: "malformedTrigger",
				trigger: t.name,
				table: t.table,
				reason
			})
		)
	]
}

/**
 * The guards a table carries (physical/ddl/immutable.ts): an authored immutable relation's its rows' guard, which takes
 * no UPDATE or DELETE of a fact the laws read as never removed; every table a law, a capture, a row probe, the judge or
 * an upkeep reads the TRUNCATE guard, since a TRUNCATE fires none of them: an authored relation's, a stored relation's,
 * a head, a founding table and the judge's marker; none on the ledger's, grizzle's bookkeeping, the judge's secret
 * among them, or the live source's secret.
 */
const guarded = (table: InstalledTable): ReadonlyArray<"immutable rows" | "truncate"> => {
	switch (table.kind) {
		case "authored":
			return table.mutable ? ["truncate"] : ["immutable rows", "truncate"]
		case "stored":
		case "head":
		case "founding":
		case "judgeMarker":
			return ["truncate"]
		case "ledger":
		case "bookkeeping":
		case "liveSecret":
			return []
	}
}

/** Every table carries each guard it is owed (`guarded`): a table without one takes the write that guard refuses. */
const guardMissing = (j: Judging): ReadonlyArray<ErasureProblem> =>
	Arr.flatMap(j.catalog.tables, (t) =>
		Option.match(tableOf(j, t), {
			onNone: () => [],
			onSome: (table) =>
				Arr.flatMap(guarded(table), (kind) =>
					unless(
						Arr.some(
							j.catalog.triggers,
							(g) =>
								g.table === t.name &&
								Option.exists(
									Option.fromUndefinedOr(j.expect.triggers.get([g.table, g.name])),
									(e) => e.kind === kind
								)
						),
						{ kind: "guardMissing", table: t.name, guard: kind }
					)
				)
		})
	)

/**
 * Every policy is on a table with row security, where it is not inert, and is permissive, of one world role: a writable
 * entry's FOR ALL policy, named after its role, whose USING and WITH CHECK are one predicate; or a whole read's FOR
 * SELECT policy, named apart from its role, whose USING is true and which checks no write (physical/ddl/roles.ts
 * Reader).
 */
const policyProblems = (j: Judging, p: Policy): ReadonlyArray<ErasureProblem> => {
	const reads = p.command === "r"
	return [
		...unless(j.expect.rowSecure.has(p.table), {
			kind: "inertPolicy",
			policy: p.name,
			table: p.table
		}),
		...unless((p.command === "*" || reads) && p.permissive, {
			kind: "policyCommand",
			policy: p.name,
			table: p.table
		}),
		...unless(
			p.roles.length === 1 &&
				Arr.every(p.roles, (r) => j.worldRoles.has(r) && (reads ? r !== p.name : r === p.name)),
			{
				kind: "policyRoles",
				policy: p.name,
				table: p.table,
				roles: p.roles
			}
		),
		...unless(
			reads
				? Option.contains(p.using, "true") && Option.isNone(p.check)
				: Option.exists(p.using, (u) => Option.exists(p.check, (c) => c === u)),
			{ kind: "policyPredicates", policy: p.name, table: p.table }
		)
	]
}

/** A membership of a login in its world's role, seen from either side: SET ROLE to it, nothing inherited through it. */
const exact = (m: CatalogMembership) => !m.inherit && m.set && !m.admin
/** An extra membership of the role opens no SET ROLE path; what it passes on by inheritance is judged on its own. */
const noSetRole = (m: CatalogMembership) => !m.set && !m.admin
/** An extra member acts through the role in no way. */
const inert = (m: CatalogMembership) => !m.inherit && !m.set && !m.admin

/** The memberships of one side: each of `expected` held exactly, every other one `tolerated`. */
const membershipProblems = (
	role: string,
	side: MembershipSide,
	rows: ReadonlyArray<CatalogMembership>,
	expected: ReadonlySet<string>,
	tolerated: (m: CatalogMembership) => boolean
): ReadonlyArray<ErasureProblem> => [
	...Arr.flatMap(rows, (m) =>
		expected.has(m.role)
			? unless(exact(m), { kind: "membershipOptions", role, side, membership: m })
			: unless(tolerated(m), { kind: "membershipBeyond", role, side, membership: m })
	),
	...Arr.flatMap([...expected], (other) =>
		unless(
			Arr.some(rows, (m) => m.role === other),
			{ kind: "membershipMissing", role, side, other }
		)
	)
]

/** What a declared role inherits stays its own: no role it inherits from is the owner or holds what it does not. */
const inheritanceProblems = (
	j: Judging,
	held: ReadonlyArray<HeldGrant>,
	r: Role
): ReadonlyArray<ErasureProblem> =>
	Arr.flatMap(r.inherits, (from) => [
		...unless(from !== j.owner, { kind: "inheritsOwner", role: r.name }),
		...Arr.flatMap(held, (g) =>
			unless(
				g.grantee !== from ||
					Arr.some(
						held,
						(o) =>
							o.grantee === r.name &&
							o.privilege === g.privilege &&
							Equal.equals(o.object, g.object)
					),
				{ kind: "inheritsPrivilege", role: r.name, from, object: g.object, privilege: g.privilege }
			)
		)
	])

/**
 * What a role of the installation is: a login, of its worlds' roles; a world's role, of the logins that SET ROLE to it;
 * the function owner; or the live source's decoder login.
 */
type DeclaredRole =
	| { readonly kind: "login"; readonly roles: ReadonlySet<string> }
	| { readonly kind: "world"; readonly logins: ReadonlySet<string> }
	| { readonly kind: "functionOwner" }
	| { readonly kind: "writer" }
	| { readonly kind: "decoder" }

/** Every role the expectation declares, by its PostgreSQL role (DeclaredRole). */
const declaredRoles = (expect: ErasureExpectation): ReadonlyMap<string, DeclaredRole> => {
	const out = new Map<string, DeclaredRole>()
	const declare = (name: string, role: DeclaredRole): void => {
		assert.ok(!out.has(name), `the installation declares its role ${name} once`)
		out.set(name, role)
	}
	for (const [login, { roles }] of expect.logins) {
		declare(login, { kind: "login", roles })
	}
	const worlds = new Set(Arr.flatMap([...expect.logins.values()], (login) => [...login.roles]))
	for (const world of worlds) {
		declare(world, {
			kind: "world",
			logins: new Set(
				Arr.flatMap([...expect.logins], ([login, { roles }]) => (roles.has(world) ? [login] : []))
			)
		})
	}
	for (const owner of Option.toArray(expect.functionOwner)) {
		declare(owner, { kind: "functionOwner" })
	}
	declare(expect.writer, { kind: "writer" })
	if (expect.liveSource.kind === "source") {
		declare(expect.liveSource.decoder, { kind: "decoder" })
	}
	return out
}

/** Each setting `r` stores, for every database or this one alone, as one no such role stores. */
const settingProblems = (r: Role, settings: ReadonlyArray<string>): ReadonlyArray<ErasureProblem> =>
	Arr.map(settings, (setting): ErasureProblem => ({ kind: "roleSetting", role: r.name, setting }))

/**
 * A role of the catalog against what the installation declares it (DeclaredRole), none elevated: a login logs in,
 * inherits nothing by default, stores no setting for this database alone (its defaults are installed.ts's), and is a
 * member of exactly its worlds' roles; a world's role and the function owner cannot log in, a world's role has exactly
 * its logins as members, the function owner none; the decoder login logs in, inherits nothing, and is a member of no
 * role and has none; neither of the last three stores any setting. A role the installation does not declare is
 * undeclared.
 */
const roleProblems = (
	j: Judging,
	held: ReadonlyArray<HeldGrant>,
	r: Role
): ReadonlyArray<ErasureProblem> => {
	const declared = j.roles.get(r.name)
	/** No elevated attribute but the decoder login's replication right, which its listeners decode by (sql/catalog.ts
	 * ReplicationGrant: the REPLICATION attribute, or a membership in rds_replication, inherited and never SET). */
	const elevated = unless(
		!(
			r.superuser ||
			r.createRole ||
			r.createDb ||
			(r.replication && declared?.kind !== "decoder") ||
			r.bypassRls
		),
		{
			kind: "elevated",
			role: r.name
		}
	)
	if (declared === undefined) {
		return [...elevated, { kind: "undeclaredRole", role: r.name }]
	}
	const inherited = inheritanceProblems(j, held, r)
	switch (declared.kind) {
		case "login":
			return [
				...elevated,
				...unless(r.login, { kind: "loginCannotLogIn", role: r.name }),
				...unless(!r.inherit, { kind: "loginInherits", role: r.name }),
				...membershipProblems(r.name, "memberOf", r.memberOf, declared.roles, noSetRole),
				...membershipProblems(r.name, "members", r.members, new Set(), inert),
				...Arr.map(r.databaseConfig, (setting): ErasureProblem => ({
					kind: "loginDatabaseSetting",
					role: r.name,
					setting
				})),
				...inherited
			]
		case "world":
			return [
				...elevated,
				...unless(!r.login, { kind: "worldRoleLogsIn", role: r.name }),
				...membershipProblems(r.name, "memberOf", r.memberOf, new Set(), noSetRole),
				...membershipProblems(r.name, "members", r.members, declared.logins, inert),
				...settingProblems(r, [...r.config, ...r.databaseConfig]),
				...inherited
			]
		case "functionOwner":
			return [
				...elevated,
				...unless(!r.login, { kind: "functionOwnerLogsIn", role: r.name }),
				...membershipProblems(r.name, "memberOf", r.memberOf, new Set(), noSetRole),
				...membershipProblems(r.name, "members", r.members, new Set(), inert),
				...settingProblems(r, [...r.config, ...r.databaseConfig]),
				...inherited
			]
		case "writer":
			return [
				...elevated,
				...unless(!r.login, { kind: "writerLogsIn", role: r.name }),
				...membershipProblems(r.name, "memberOf", r.memberOf, new Set(), noSetRole),
				...membershipProblems(r.name, "members", r.members, new Set(), inert),
				...settingProblems(r, [...r.config, ...r.databaseConfig]),
				...inherited
			]
		case "decoder":
			return [
				...elevated,
				...unless(r.login, { kind: "loginCannotLogIn", role: r.name }),
				...unless(!r.inherit, { kind: "loginInherits", role: r.name }),
				...membershipProblems(r.name, "memberOf", r.memberOf, new Set(), noSetRole),
				...membershipProblems(r.name, "members", r.members, new Set(), inert),
				...settingProblems(r, [...r.config, ...r.databaseConfig]),
				...inherited
			]
	}
}

/** A query entry's view's reloptions, as pg_class.reloptions spells them: security_barrier alone. */
const barrierOptions: ReadonlyArray<string> = ["security_barrier=true"]

/** A view's reloptions are exactly `options`: a query entry's view's barrierOptions, a whole view's none. */
const viewOptionProblems = (
	w: World,
	v: World["relations"][number],
	options: ReadonlyArray<string>
): ReadonlyArray<ErasureProblem> =>
	unless(Arr.makeEquivalence(Str.Equivalence)(v.options, options), {
		kind: "viewOptions",
		world: w.name,
		view: v.name,
		options: v.options
	})

const worldViewProblems = (
	j: Judging,
	w: World,
	v: World["relations"][number]
): ReadonlyArray<ErasureProblem> => {
	const object: CatalogObject = { kind: "view", world: w.name, name: v.name }
	if (!j.expect.barrierViews.has(`${w.name}.${v.name}`)) {
		return [{ kind: "worldViewUndeclared", world: w.name, view: v.name }]
	}
	return [
		...unless(v.kind === "v", {
			kind: "worldRelationKind",
			world: w.name,
			relation: v.name,
			relkind: v.kind
		}),
		...unless(v.owner === j.owner, { kind: "misowned", object, owner: v.owner }),
		...viewOptionProblems(w, v, barrierOptions),
		...Arr.flatMap(v.grants, (g) =>
			unless(g.grantee === j.owner || (g.grantee === w.name && g.privilege === "SELECT"), {
				kind: "strayWorldGrant",
				object,
				grantee: g.grantee,
				privilege: g.privilege
			})
		)
	]
}

/**
 * A world is a schema of a role holding a query entry, owned by the owner, holding only its query entries' views, each
 * security_barrier, and granting USAGE on itself and SELECT on its views to its own role alone. A schema of a role that
 * holds no query entry, or of no role, is an orphan.
 */
const worldProblems = (j: Judging, w: World): ReadonlyArray<ErasureProblem> => {
	if (!j.expect.queryWorlds.has(w.name)) {
		return [{ kind: "orphanWorld", world: w.name }]
	}
	const object: CatalogObject = { kind: "world", name: w.name }
	return [
		...unless(w.owner === j.owner, { kind: "misowned", object, owner: w.owner }),
		...Arr.flatMap(w.grants, (g) =>
			unless(g.grantee === j.owner || (g.grantee === w.name && g.privilege === "USAGE"), {
				kind: "strayWorldGrant",
				object,
				grantee: g.grantee,
				privilege: g.privilege
			})
		),
		...Arr.map(w.functions, (f): ErasureProblem => ({
			kind: "worldFunction",
			world: w.name,
			function: f
		})),
		...Arr.map(w.types, (t): ErasureProblem => ({ kind: "worldType", world: w.name, type: t })),
		...Arr.flatMap(w.relations, (v) => worldViewProblems(j, w, v))
	]
}

/**
 * A level's schema of whole views is owned by the owner and holds only whole views, each a plain view owned by the
 * owner (it hides nothing) of a relation some world role holds whole; it grants USAGE on itself to exactly the roles
 * holding one of its views, and SELECT on each view to exactly the roles holding its relation whole.
 */
const wholeProblems = (j: Judging, w: World): ReadonlyArray<ErasureProblem> => {
	const object: CatalogObject = { kind: "world", name: w.name }
	const readersOf = (view: string): ReadonlySet<string> =>
		j.expect.wholeViews.get(`${w.name}.${view}`) ?? new Set()
	const users = new Set(Arr.flatMap(w.relations, (v) => [...readersOf(v.name)]))
	/** The grants of `on`, each the owner's or `privilege` to one of `holders`, and each of `holders` granted it. */
	const granted = (
		on: CatalogObject,
		grants: ReadonlyArray<CatalogGrant>,
		privilege: string,
		holders: ReadonlySet<string>
	): ReadonlyArray<ErasureProblem> => [
		...Arr.flatMap(grants, (g) =>
			unless(g.grantee === j.owner || (g.privilege === privilege && holders.has(g.grantee)), {
				kind: "strayWorldGrant",
				object: on,
				grantee: g.grantee,
				privilege: g.privilege
			})
		),
		...Arr.flatMap([...holders], (role) =>
			unless(
				Arr.some(grants, (g) => g.grantee === role && g.privilege === privilege),
				{ kind: "wholeGrantMissing", object: on, role, privilege }
			)
		)
	]
	return [
		...unless(w.owner === j.owner, { kind: "misowned", object, owner: w.owner }),
		...granted(object, w.grants, "USAGE", users),
		...Arr.map(w.functions, (f): ErasureProblem => ({
			kind: "worldFunction",
			world: w.name,
			function: f
		})),
		...Arr.map(w.types, (t): ErasureProblem => ({ kind: "worldType", world: w.name, type: t })),
		...Arr.flatMap(w.relations, (v): ReadonlyArray<ErasureProblem> => {
			const view: CatalogObject = { kind: "view", world: w.name, name: v.name }
			if (!j.expect.wholeViews.has(`${w.name}.${v.name}`)) {
				return [{ kind: "wholeViewUndeclared", view: `${w.name}.${v.name}` }]
			}
			return [
				...unless(v.kind === "v", {
					kind: "worldRelationKind",
					world: w.name,
					relation: v.name,
					relkind: v.kind
				}),
				...unless(v.owner === j.owner, { kind: "misowned", object: view, owner: v.owner }),
				...viewOptionProblems(w, v, []),
				...granted(view, v.grants, "SELECT", readersOf(v.name))
			]
		})
	]
}

/**
 * The owner's default privileges grant PUBLIC nothing on future functions and types: both global entries exist, since
 * PostgreSQL deletes one that returns to the built-in default, and no entry of its names a PUBLIC grant.
 */
const defaultAclProblems = (j: Judging): ReadonlyArray<ErasureProblem> => [
	...Arr.flatMap(["f", "T"] as const, (objectType) =>
		unless(
			Arr.some(
				j.catalog.defaultAcls,
				(d) => d.role === j.owner && Option.isNone(d.schema) && d.objectType === objectType
			),
			{ kind: "defaultAclMissing", objectType }
		)
	),
	...Arr.flatMap(j.catalog.defaultAcls, (d): ReadonlyArray<ErasureProblem> =>
		d.role === j.owner
			? Arr.flatMap(d.grants, (g) =>
					unless(g.grantee !== "PUBLIC", {
						kind: "defaultAclPublic",
						schema: d.schema,
						objectType: d.objectType,
						privilege: g.privilege
					})
				)
			: []
	)
]

/**
 * The erasure-ledger catalog verifier (test/support/catalog).
 *
 * Given an installed catalog and what the schema declares, it lists every way the catalog departs from what a
 * PostgreSQL expert sharing grizzle's opinions would install and from the scope its installation declares, each as the
 * rule it breaks and the facts that break it. Which object is which is the expectation's, read from the installation
 * (installed.ts installedScope, by the manifest's object kinds) or from the naming door (declared.ts), never from a list
 * of names here:
 *
 * - only the tables the installation creates exist, each as what it is (InstalledTable): authored relations', stored
 *   derived relations', the migrations ledger and grizzle's other bookkeeping tables, heads, sealed units' foundings,
 *   the rule judge's log and the live source's secret; no materialized view, plain view, foreign table, sequence (grizzle mints no ids,
 *   10a0cd919), or other type beyond domains and row types, and no pg_enum row: a roster is a smallint domain;
 * - the only functions are the refusal function, the borrow function and the snapshot guard, owned by the owner,
 *   SECURITY DEFINER, VOLATILE, with `search_path = pg_catalog, pg_temp`; the
 *   worlds' functions (each writable query entry's filter function and key and unique probes), owned by the owner,
 *   SECURITY DEFINER, STABLE, with the same search_path; and the constants, each named by its content's digest, a SQL function of no
 *   argument, IMMUTABLE, owned by the owner, neither SECURITY DEFINER nor carrying a SET clause: a roster's names
 *   constant, the live-codes constant derived from it, and a closed relation's constants, each one the installation
 *   creates (installed.ts constantsOf), a function of a constant's name it does not create foreign. EXECUTE goes to no one on
 *   a law function, to world roles alone on the refusal function and the borrow function, to exactly the logins on the snapshot guard,
 *   which every Db transaction calls as its login, to the one role whose entry it serves on a world's function, and on
 *   a constant to exactly the world
 *   roles that call it as invokers: through a domain whose CHECK reads it that a column or a closed relation it uses is
 *   typed by (domainUsers), a view that decodes through it, or another constant derived from it;
 * - a roster's domain and a set's domain each have one CHECK, which calls exactly their constant;
 * - the only triggers are PostgreSQL's internal foreign-key triggers and those the installation creates, each on its
 *   table (ExpectedTrigger), enabled and of its kind's shape (triggerPosture): the immutability guards, on an
 *   immutable authored relation's table alone, which carries both; the constraint triggers, row triggers AFTER their
 *   events, deferred; the transition triggers, statement triggers AFTER one event, referencing exactly its transition
 *   tables; each of the tgtype, function, UPDATE OF columns and WHEN its CREATE states;
 * - a table the installation does not expect is drift in itself, reported once as such, never judged as a grizzle
 *   table;
 * - the grant shape: PUBLIC holds nothing on any schema object, and no grantee but the owner holds a privilege WITH
 *   GRANT OPTION; a login holds exactly USAGE on the schema, SELECT on the
 *   migrations ledger and EXECUTE on the snapshot guard, which Db.open's admission and every Db transaction take as the
 *   login; the live
 *   source's decoder login holds exactly USAGE on the schema and SELECT on the live secret, which its listeners and its
 *   leader read; and every other grant is the owner's or a world's role's; no role but the owner holds UPDATE, of the
 *   table or of a column, on an immutable relation (immutable by default is pinned) but a family's successor column
 *   its member's writers set (InstalledTable `successors`), or TRUNCATE on any relation
 *   (TRUNCATE fires no row trigger and would bypass the laws); a table grants only SELECT, INSERT, DELETE and UPDATE,
 *   a column SELECT, INSERT and UPDATE, a place's head SELECT and DELETE and its columns nothing, and every other table,
 *   a stored derived relation's, the ledger, a bookkeeping table, a head, a founding, the judge's log and the secret,
 *   nothing to any world's role (worldPrivileges); the schema grants
 *   USAGE, and a domain nothing to anyone but its owner: PostgreSQL checks a type's USAGE only where a statement creates
 *   an object of it, and a role creates none of a domain, its carriers holding their values' session types
 *   (ir/physical.ts sessionTypeRef);
 * - row security is enabled exactly on the tables some world's entry narrows, never forced, and only those tables carry
 *   policies: one per world role that writes the table, a permissive FOR ALL policy named after that role, whose USING
 *   and WITH CHECK are one predicate, `true` for a role whose entry holds every row, and one per world role that holds
 *   the table whole and writes no row of it whole, a permissive FOR SELECT policy USING true; a table every world writes
 *   whole has neither, its grants alone deciding its reads and writes;
 * - every world `<schema>__<role>` is the schema of a role holding a query entry, owned by the owner, that holds only
 *   its query entries' views, each owned by the owner and of the one option security_barrier, and grants USAGE on itself and SELECT on
 *   its views to its own role alone; a schema of a role holding none stands nowhere;
 * - every level's schema of whole views, `__<level>`, is owned by the owner and holds only the whole views of its
 *   relations some world role holds whole, each plain (it hides nothing: no option) and owned by the owner, granting SELECT on
 *   each to exactly the roles holding its relation whole and USAGE on itself to exactly the roles holding one of its
 *   views, so a role reads exactly the relations it holds;
 * - every declared login and world role, the function owner and the decoder login is installed, and none holds an
 *   elevated attribute (SUPERUSER, CREATEDB, CREATEROLE, REPLICATION, BYPASSRLS) but the decoder its replication right
 *   (DeclaredRole, roleProblems); every login logs in, inherits nothing by default, stores no setting for this
 *   database alone, is a member of exactly its own worlds' roles, each WITH INHERIT FALSE, SET TRUE and no ADMIN, and
 *   has no member; every world role cannot log in, stores no setting (SET ROLE applies none), is a member of no role,
 *   and has exactly its logins as members, with those options, the owner's membership aside, which PostgreSQL grants
 *   the non-superuser that creates a role. A membership beyond these is tolerated when it opens no SET ROLE path: a
 *   role's extra membership WITH SET FALSE and no ADMIN, as an RDS IAM login holds `rds_iam`, and an extra member WITH
 *   INHERIT FALSE, SET FALSE and no ADMIN. What a declared role holds by inheritance is judged as its effective
 *   privileges, which must stay exactly its own: no role it inherits from is the owner, or holds a privilege on an
 *   object of the installation the declared role does not hold itself;
 * - the owner's default privileges grant PUBLIC nothing on future functions and types: its global entries for both
 *   exist, because PostgreSQL deletes one that returns to the built-in default, and name no PUBLIC grant.
 */
export const verifyErasure = (
	catalog: Catalog,
	expect: ErasureExpectation
): ReadonlyArray<ErasureProblem> => {
	const j: Judging = {
		catalog,
		expect,
		owner: catalog.owner,
		worldRoles: new Set(Arr.flatMap([...expect.logins.values()], (login) => [...login.roles])),
		roles: declaredRoles(expect)
	}
	const schema: CatalogObject = { kind: "schema", name: catalog.schema }
	const held = heldGrants(catalog)
	const schemaHeld = on(schema, catalog.schemaGrants)
	const decoderUses = (g: HeldGrant): boolean =>
		expect.liveSource.kind === "source" &&
		g.grantee === expect.liveSource.decoder &&
		g.privilege === "USAGE"
	return [
		...grantProblems(
			j,
			Arr.filter(schemaHeld, (g) => !decoderUses(g)),
			allowed.usage,
			allowed.usage
		),
		...unless(expect.liveSource.kind === "none" || Arr.some(schemaHeld, decoderUses), {
			kind: "decoderLacks",
			object: schema,
			privilege: "USAGE"
		}),
		...loginLacks(j, schema, catalog.schemaGrants, "USAGE"),
		...Arr.flatMap(catalog.tables, (t) => tableProblems(j, t)),
		...publicationProblems(j),
		...Arr.map(catalog.sequences, (q): ErasureProblem => ({
			kind: "unexpectedSequence",
			sequence: q.name
		})),
		...unless(catalog.enumLabels === 0, { kind: "enumLabels", count: catalog.enumLabels }),
		...Arr.flatMap(catalog.domains, (d) => [
			...grantProblems(
				j,
				on({ kind: "domain", name: d.name }, d.grants),
				allowed.none,
				allowed.none
			),
			...unless(!d.notNull, { kind: "domainNotNull", domain: d.name })
		]),
		...Arr.flatMap(catalog.functions, (f) => functionProblems(j, f)),
		...Arr.flatMap(catalog.triggers, (t) => triggerProblems(j, t)),
		...guardMissing(j),
		...rosterDomainProblems(j),
		...Arr.flatMap(catalog.policies, (p) => policyProblems(j, p)),
		...Arr.flatMap(catalog.otherTypes, (type): ReadonlyArray<ErasureProblem> =>
			unless(j.expect.rowTypes.has(type), { kind: "foreignType", type })
		),
		...Arr.flatMap(catalog.roles, (r) => roleProblems(j, held, r)),
		...Arr.flatMap(held, (g) =>
			unless(g.grantee === j.owner || !g.grantable, {
				kind: "grantOption",
				object: g.object,
				grantee: g.grantee,
				privilege: g.privilege
			})
		),
		...Arr.flatMap([...j.roles.keys()], (role) =>
			unless(
				Arr.some(catalog.roles, (r) => r.name === role),
				{ kind: "roleMissing", role }
			)
		),
		...Arr.flatMap(catalog.worlds, (w) => worldProblems(j, w)),
		...Arr.flatMap([...expect.queryWorlds], (role) =>
			unless(
				Arr.some(catalog.worlds, (w) => w.name === role),
				{ kind: "worldMissing", role }
			)
		),
		...Arr.flatMap(catalog.wholes, (w) => wholeProblems(j, w)),
		...Arr.flatMap([...expect.wholeViews.keys()], (view) =>
			unless(
				Arr.some(catalog.wholes, (w) =>
					Arr.some(w.relations, (v) => `${w.name}.${v.name}` === view)
				),
				{ kind: "wholeViewMissing", view }
			)
		),
		...defaultAclProblems(j)
	]
}
