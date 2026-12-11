import { deepEquals } from "@bjornpagen/testing/assert"
import type { WildKind } from "@bjornpagen/testing/lsw"
import { Array as Arr, Brand } from "effect"
import type { Identity } from "#compiler/core/identity.ts"
import type { LawId } from "#compiler/core/ids.ts"
import type { Direction } from "#compiler/core/order.ts"
import type { HeadStanding } from "#compiler/schema/entry.ts"
import type { ObjectName } from "#compiler/sql/ast.ts"
import type { AmbientFeature } from "#test/support/ambient.ts"
import type { IdentifierFeature } from "#test/support/kernel/dict.ts"
import type { HostFact, HostSchema, HostState, HostValue } from "#test/support/laws/model.ts"
import { drawnReads } from "#test/support/worlds/generate/reads.ts"
import type { WriteForm } from "#test/support/worlds/model/session/forms.ts"
import type { Written } from "#test/support/worlds/model/session/writes.ts"

/**
 * The worlds model's shared vocabulary: what a base, an installation, a session, an action and an observation are, as
 * the model, the real-system executor, the generators, the drivers, the feature map and the suites all name them.
 *
 * The model is independent of grizzle's source: it reads no compiler representation. Laws are judged by the host law
 * model (test/support/laws/model.ts). Facts and values are that model's `HostFact` and `Value`.
 */
export type { HostFact, HostSchema, HostState, HostValue }

/** The domain a field's values are drawn from, as the base declares it. */
export type FieldDomain =
	| { readonly kind: "uuid" }
	| {
			readonly kind: "text"
			readonly pattern: string
			readonly flags: "u" | "su"
			/** Its pattern compiled, as the domain is built (text.ts textDomain). */
			readonly matcher: RegExp
			/** Its pool of values, drawn as the domain is built (text.ts textDomain). */
			readonly pool: Arr.NonEmptyReadonlyArray<string>
	  }
	| { readonly kind: "integer"; readonly bits: 16 | 32 | 64 }
	| { readonly kind: "boolean" }
	| { readonly kind: "handle"; readonly closed: string }
	| { readonly kind: "range"; readonly bits: 32 | 64 }
	| {
			readonly kind: "domain"
			readonly name: string
			readonly bits: 16 | 32 | 64
			readonly min: number
			readonly max: number
	  }

export interface FieldSpec {
	readonly name: string
	readonly domain: FieldDomain
}

/**
 * An ordinary relation of the base, by how its rows change: `immutable`, closed, its facts inserted and never changed,
 * an insertion at a key another row holds an exact repeat or that key's refusal; `raced`, closed and declared
 * race(R) (docs/errors-and-concurrency.md "Races"), an insertion at a key another row holds meeting that row whatever it
 * holds, which stays; or `mutable`, open in its unit, whose rows are also replaced in place and deleted.
 */
export interface RelationSpec {
	readonly name: string
	readonly fields: Arr.NonEmptyReadonlyArray<FieldSpec>
	readonly key: Arr.NonEmptyReadonlyArray<string>
	readonly mutability: "immutable" | "raced" | "mutable"
}

/**
 * A side of a law: a relation, its paired fields in pair order, and the field values its selector fixes, the
 * selection `select(R, (r) => Logic.and([Logic.eq(r.f, v), ...]))` states.
 */
export interface SideSpec {
	readonly relation: string
	readonly fields: Arr.NonEmptyReadonlyArray<string>
	readonly where: Readonly<Record<string, HostValue>>
}

/** A row check the host can evaluate: comparisons of a field with an integer literal, conjoined. */
export type RowPredicate =
	| {
			readonly kind: "compare"
			readonly field: string
			readonly op: ComparisonOp
			readonly value: number
	  }
	| { readonly kind: "and"; readonly parts: Arr.NonEmptyReadonlyArray<RowPredicate> }

export type ComparisonOp = "<" | "<=" | "=" | "<>" | ">=" | ">"

/**
 * A law as the base declares it, one arm per law family docs/schema.md "Rules" lists: a unique key (`key`), none of
 * whose fields is a range; a no-overlap key (`rangeKey`), a key with a range field; a row check; a foreign key; a
 * coverage.
 */
export type LawSpec =
	| {
			readonly kind: "key"
			readonly relation: string
			readonly fields: Arr.NonEmptyReadonlyArray<string>
	  }
	| {
			readonly kind: "rangeKey"
			readonly relation: string
			readonly scalars: ReadonlyArray<string>
			readonly range: string
			/** Where key() lists the range among the key's fields: before its scalars or after them. */
			readonly rangeAt: "first" | "last"
	  }
	| {
			readonly kind: "check"
			readonly name: string
			readonly relation: string
			readonly predicate: RowPredicate
	  }
	| { readonly kind: "contained"; readonly source: SideSpec; readonly target: SideSpec }
	| {
			readonly kind: "covered"
			readonly source: SideSpec
			readonly target: SideSpec
			readonly range: { readonly source: string; readonly target: string }
	  }

/** Where a context reads its fields in the verified token's payload: the top level, or one named claim object. */
type ClaimSource =
	| { readonly kind: "top-level" }
	| { readonly kind: "object"; readonly key: string }

/** A session context: at most one fact per Db, decoded from the verified token. */
export interface ContextSpec {
	readonly name: string
	readonly claim: ClaimSource
	readonly fields: Arr.NonEmptyReadonlyArray<FieldSpec>
}

/** A closed roster of the base. */
export interface ClosedSpec {
	readonly name: string
	readonly members: Arr.NonEmptyReadonlyArray<string>
}

export interface BaseSpec {
	readonly name: string
	readonly closed: ReadonlyArray<ClosedSpec>
	readonly relations: Arr.NonEmptyReadonlyArray<RelationSpec>
	readonly laws: ReadonlyArray<LawSpec>
	readonly contexts: ReadonlyArray<ContextSpec>
}

/**
 * A term of a rule: a variable, a JavaScript value, a roster's member as a typed constant (`X.handle("Member")`), or a
 * field of a context's fact.
 */
export type Term =
	| { readonly kind: "var"; readonly name: string }
	| { readonly kind: "literal"; readonly value: HostValue }
	| { readonly kind: "handle"; readonly closed: string; readonly member: string }
	| { readonly kind: "context"; readonly context: string; readonly field: string }

/** What an occurrence matches: an ordinary or closed relation of the base, or a context, each by its kind. */
export type Source = {
	readonly kind: "ordinary" | "closed" | "context"
	readonly name: string
}

/** One match of a rule: each named field bound to a term; unnamed fields are free. */
export interface Occurrence {
	readonly source: Source
	readonly fields: Readonly<Record<string, Term>>
}

export interface Comparison {
	readonly left: Term
	readonly op: ComparisonOp
	readonly right: Term
}

/**
 * One rule with set semantics: every match holds, no negated conjunction holds, every comparison holds; the head maps
 * each head field to a term. A shared variable is a join; a second rule of an entry is a union.
 */
export interface Rule {
	readonly matches: Arr.NonEmptyReadonlyArray<Occurrence>
	readonly negations: ReadonlyArray<Arr.NonEmptyReadonlyArray<Occurrence>>
	readonly comparisons: ReadonlyArray<Comparison>
	readonly head: Readonly<Record<string, Term>>
}

/** A role relation: a base relation held whole under its own name, or a query over the base installed as a view. */
export type EntrySpec =
	| { readonly kind: "whole"; readonly relation: string }
	| { readonly kind: "query"; readonly rules: Arr.NonEmptyReadonlyArray<Rule> }

export interface RoleSpec {
	readonly name: string
	readonly entries: Readonly<Record<string, EntrySpec>>
	readonly write: ReadonlyArray<string>
	/**
	 * The reads the role declares (DeclaredRead): drawn with the role (installSpec, generate/reads.ts drawnReads) or
	 * declared by its installation's fixture besides (declaring), declared in its login's workload where grizzle compiles
	 * them (execute/session.ts servedReads), so the installation holds every index and every world view instance each
	 * reads through, and the only reads of the role a read action draws (generate/reads.ts viaArms, generate/enumerate.ts).
	 */
	readonly reads: ReadonlyArray<DeclaredRead>
}

/**
 * A read a role declares of one of its entries, `entry`, besides a read of every row of each, which a read action
 * executes or compiles and its login's workload always declares (execute/session.ts servedReads): by the key; by the key
 * with one of its fields, `field`, left out, a read of every row agreeing at the rest; with another of the role's
 * relations attached by two fields of one domain; as the pairs two of its fields of one domain chain; or page by page
 * under an order, `order`.
 */
export interface DeclaredRead {
	readonly entry: string
	readonly read:
		| { readonly kind: "get" }
		| { readonly kind: "without"; readonly field: string }
		| Extract<ReadVia, { readonly kind: "attach" | "reach" }>
		| { readonly kind: "page"; readonly order: PageOrder }
}

export interface LoginSpec {
	readonly name: string
	readonly roles: Arr.NonEmptyReadonlyArray<string>
}

/** The worlds an installation is drawn with over its base: every role in exactly one login. */
export interface DrawnInstall {
	readonly base: BaseSpec
	readonly roles: Arr.NonEmptyReadonlyArray<DrawnRole>
	readonly logins: Arr.NonEmptyReadonlyArray<LoginSpec>
}

/** A role as an installation is drawn with it: its reads are drawn by installSpec (generate/reads.ts drawnReads). */
export type DrawnRole = Omit<RoleSpec, "reads">

/**
 * A base with its worlds, every role in exactly one login, the stranger's login and role last among them (stranger):
 * at least two logins, so a role's own login set aside leaves another whose layer an open meets (execute/index.ts
 * besides). Built only by installSpec.
 */
export type InstallSpec = {
	readonly base: BaseSpec
	readonly roles: Arr.NonEmptyReadonlyArray<RoleSpec>
	readonly logins: readonly [LoginSpec, LoginSpec, ...Array<LoginSpec>]
} & Brand.Brand<"InstallSpec">
const InstallSpec = Brand.nominal<InstallSpec>()

/**
 * The stranger every installation holds (installSpec): the login `outsider` of one role, `stranger`, which holds its
 * base's first relation whole and writes nothing, an ordinary login and role of the installation in every way the model
 * and the executor read one. Its names are short, so the PostgreSQL names `<schema>__outsider` and `<schema>__stranger`
 * fit 63 bytes under any schema a test installs (core/identity.ts IdentifierTooLong).
 */
export const stranger = { role: "stranger", login: "outsider" } as const

/**
 * The installation of `drawn` (InstallSpec): its base, its roles and the stranger's (stranger), whole over the base's
 * first relation, each with the reads it declares (generate/reads.ts drawnReads), and its logins and the stranger's, in
 * that order.
 */
export const installSpec = (drawn: DrawnInstall): InstallSpec => {
	const [first] = drawn.base.relations
	const role: DrawnRole = {
		name: stranger.role,
		entries: { [first.name]: { kind: "whole", relation: first.name } },
		write: []
	}
	const login: LoginSpec = { name: stranger.login, roles: [stranger.role] }
	const [drawnFirst, ...drawnRest] = drawn.logins
	const [second, ...more] = Arr.append(drawnRest, login)
	return InstallSpec({
		base: drawn.base,
		roles: Arr.map(Arr.append(drawn.roles, role), (r): RoleSpec => ({
			...r,
			reads: drawnReads(drawn.base, r)
		})),
		logins: [drawnFirst, second, ...more]
	})
}

/**
 * `install` with the role `role` declaring the reads `reads` besides those it declares: a read its fixture pins, which
 * the role's drawn reads may leave out (installSpec), each declared once.
 */
export const declaring = (
	install: InstallSpec,
	role: string,
	reads: ReadonlyArray<DeclaredRead>
): InstallSpec => {
	const [first, ...rest] = Arr.map(install.roles, (r): RoleSpec => {
		if (r.name !== role) {
			return r
		}
		const added = Arr.filter(reads, (d) => !Arr.some(r.reads, (held) => deepEquals(held, d)))
		return { ...r, reads: [...r.reads, ...added] }
	})
	return InstallSpec({ ...install, roles: [first, ...rest] })
}

/** The law identity the compiler gave one declared law. */
export interface LawIds {
	readonly kind: "key" | "rangeKey" | "check" | "contained" | "covered"
	readonly law: LawId
}

/** The names the compiler gave an installation, read back from it by the executor: never spelled by a test. */
export interface InstalledNames {
	/** The identity of the installed schema, which the naming door mints every installation-scoped name under: each
	 * role's schema, filter functions and key probes (core/identity.ts). */
	readonly installation: Identity<"schema">
	/** The root level's PostgreSQL schema, which holds what is the installation's own: its ledger and guard. */
	readonly schema: string
	/**
	 * The identity of each level's PostgreSQL schema, the root's first: the worlds stand on the last, whose identity the
	 * naming door mints each role's identity, its schema, filter functions and key probes under.
	 */
	readonly levels: Arr.NonEmptyReadonlyArray<Identity<"schema">>
	/** Each relation's table, in the schema of the level declaring it. */
	readonly tables: Readonly<Record<string, ObjectName>>
	readonly columns: Readonly<Record<string, Readonly<Record<string, string>>>>
	/** Each relation's primary-key law. A range primary key is a range-key law. */
	readonly primaryKeys: Readonly<Record<string, LawId>>
	/** The law identities of each `BaseSpec.laws` entry, aligned by index and of the same kind. */
	readonly laws: ReadonlyArray<LawIds>
	/**
	 * The CHECK laws of each domain and refined-text DOMAIN, by its domain's name, as PostgreSQL alone reports them to a
	 * direct writer or reader, by the domain and never the column (the installation's constraint map, every law the CHECK
	 * serves: a domain's one, a text domain's each field's it types): a written value
	 * outside a domain's range or a text's pattern passes grizzle's encoder (it checks the base type) and is refused
	 * by the domain's CHECK as its statement casts it, before row constraints and policies.
	 */
	readonly domains: Readonly<Record<string, Arr.NonEmptyReadonlyArray<LawId>>>
	/**
	 * Each stored relation's refined-text fields' own pattern laws, by relation and field: what a Db's refusal names,
	 * the host deciding the column whose value the shared DOMAIN refused.
	 */
	readonly patterns: Readonly<Record<string, Readonly<Record<string, LawId>>>>
	/** The PostgreSQL role of each grizzle role and login. */
	readonly roles: Readonly<Record<string, string>>
	readonly logins: Readonly<Record<string, string>>
	/** Each roster's handles by code, as the installation holds them: what a closed id's claim and column hold. */
	readonly codes: HandleCodes
	/**
	 * Each ordinary relation's declared keys, each by its fields, in the order the engine reads them for a witness: its
	 * primary key first, then each key a law declares (the compiled relation's keyNames).
	 */
	readonly keys: Readonly<Record<string, ReadonlyArray<Arr.NonEmptyReadonlyArray<string>>>>
}

/** Each roster's handles by code, by the roster's name: a removed handle's code a hole, "". */
export type HandleCodes = Readonly<Record<string, ReadonlyArray<string>>>

/**
 * Why a query entry cannot be written, restating the writable-entry rule of docs/access.md "Writing through a role" clause by clause: a field of the
 * target outside the head and outside its primary key that is not fixed is `field-not-fixed`; a primary-key field
 * neither in the head nor fixed is `key-not-determined`. Every other match, negation and comparison of a rule only
 * filters under set semantics, so no refusal names it.
 */
export type WritableRefusal =
	| "several-rules"
	| "no-supplier"
	| "head-term-not-own-field"
	| "field-not-fixed"
	| "key-not-determined"

/** How an insert through a writable entry fills a field of its target that the head does not carry. */
export type Fill =
	| { readonly kind: "literal"; readonly value: HostValue }
	| { readonly kind: "context"; readonly context: string; readonly field: string }

/**
 * A head field of a writable entry: the field of T it writes, and how an UPDATE in place of T's row stands toward it,
 * as grizzle's analysis classifies it (schema/entry.ts HeadField). `keyed`: in a key of T, its primary key or a key or
 * range key a law states, the identity an UPDATE matches by; it wins over the others. `claimFixed`: outside every key,
 * its head variable bound by a field of a positive context match of the rule (a head context term such as
 * `Session.sub`, or a variable a context match binds), so every fact of the world holds the claim's value there; one
 * bound to the claim only through a join is not. `free`: any other. A role holds column UPDATE on a query entry's free
 * head fields alone.
 */
export interface HeadField {
	readonly field: string
	readonly kind: HeadStanding
}

export type EntryClass =
	| {
			readonly kind: "writable"
			readonly target: string
			/** Each head field, the target field it supplies and its standing. */
			readonly head: Readonly<Record<string, HeadField>>
			readonly fills: Readonly<Record<string, Fill>>
	  }
	| { readonly kind: "read-only"; readonly reason: WritableRefusal }

/** The facts a session's claims hold, per context name; a context without a key has no fact. */
export type ContextFacts = Readonly<Record<string, HostFact>>

/** Where a stale value comes from. */
export type StaleSource =
	| "removed-user"
	| "left-organization"
	| "deleted-organization"
	| "previous-request"

/**
 * Why a wild token payload is wild. `refinement-edge`: a claim at the edge of its field's refinement, a text at its
 * pattern's or a domain's integer at its bounds, on either side, which the host's encoder admits and PostgreSQL judges.
 */
export type TokenWild =
	| "not-json"
	| "claim-object-missing"
	| "claim-object-null"
	| "claim-object-array"
	| "field-missing"
	| "field-wrong-type"
	| "unsafe-integer"
	| "int8-not-digits"
	| "lone-surrogate"
	| "nul-character"
	| "proto-key"
	| "huge-payload"
	| "refinement-edge"
	| "extra-fields"
	| "verify-throws"
	| "verify-not-object"

/** A token handed to `Db.open`: none, a live payload, a stale one, or a wild one. */
export type Token =
	| { readonly kind: "none" }
	| { readonly kind: "live"; readonly payload: Readonly<Record<string, unknown>> }
	| {
			readonly kind: "stale"
			readonly payload: Readonly<Record<string, unknown>>
			readonly source: StaleSource
	  }
	| { readonly kind: "wild"; readonly text: string; readonly wild: TokenWild }

/** A PostgreSQL role a direct writer names. */
export type RoleRef =
	| { readonly kind: "own"; readonly role: string }
	| { readonly kind: "other-login"; readonly role: string }
	| { readonly kind: "dropped"; readonly role: string }
	| { readonly kind: "nonexistent"; readonly name: string }
	| { readonly kind: "owner" }

/**
 * What a direct writer enters as its transaction's claims, under its session's seal (packages/engine/src/physical/ddl/
 * session.ts): its claims hold for the transaction alone.
 */
export type ClaimsSetting =
	| { readonly kind: "facts"; readonly facts: ContextFacts }
	| { readonly kind: "malformed"; readonly text: string }

/**
 * How a read of a context refuses a hand-set claim (packages/engine/src/sql/print.ts contextClaims): with a SQLSTATE
 * alone, 22P02 or 22003 for a claim no value of its base type, 23514 for a closed id's code its roster's domain refuses;
 * or on a law domain's CHECK as the claim is cast to it, 23514 on the domain's law, for a domain's integer past its
 * bounds or a text past its pattern.
 */
export type RefusedClaim =
	| { readonly kind: "state"; readonly sqlstate: ClaimRefusal }
	| {
			readonly kind: "check"
			readonly domain: Extract<FieldDomain, { readonly kind: "domain" | "text" }>
	  }

/**
 * One refusal a read of a context meets: its member holding other keys than the context's fields (22P02), or one of its
 * fields' claims, refused as its field's type is cast (RefusedClaim).
 */
export type ContextRefusal =
	| { readonly kind: "keys" }
	| {
			readonly kind: "claim"
			readonly field: string
			readonly domain: FieldDomain
			readonly refusal: RefusedClaim
	  }

/**
 * What PostgreSQL reads from a direct writer's claims setting (packages/engine/src/sql/print.ts claimsDocument,
 * contextClaims), parsed once where the setting enters (model/session/direct.ts settingRead): a claims document,
 * holding the facts of the contexts whose member holds exactly their fields, each value admitted by its field's type,
 * and the contexts whose member holds other keys or a value its type refuses, each with the refusals a read of it meets;
 * or no claims document, a setting never set or empty (DETAIL `c-`) or a text that is no claims document (`c[]`), which
 * every read of a claim refuses (22P02).
 */
export type ClaimsRead =
	| {
			readonly kind: "document"
			readonly facts: ContextFacts
			readonly refused: ReadonlyMap<string, Arr.NonEmptyReadonlyArray<ContextRefusal>>
	  }
	| { readonly kind: "unreadable" }

/** The claims a direct writer enters as it begins: none, or a setting, entered under its session's seal. */
export type ClaimsStart =
	| { readonly kind: "none" }
	| { readonly kind: "set"; readonly setting: ClaimsSetting }

/** A function the installation defines that a direct writer may try to call: no law function is one (fin.md §7). */
export type WorldFunction =
	| { readonly kind: "filter"; readonly role: string; readonly entry: string }
	| {
			readonly kind: "key-probe"
			readonly role: string
			readonly entry: string
			readonly key: number
	  }

export type Isolation = "serializable" | "repeatable read" | "read committed" | "read uncommitted"

/**
 * How a direct read of a role's view filters: not at all, or with a predicate that raises on one value of one field, so
 * a security-barrier view shows whether the world's filter runs before a caller's expression.
 */
export type ViewFilter =
	| { readonly kind: "none" }
	| { readonly kind: "raise-on"; readonly field: string; readonly value: HostValue }

/**
 * How a direct writer's INSERT resolves a conflict at its primary key: do nothing, or return the stored row or update it
 * where the writer's own predicate over the stored row holds, one that raises on one value of one field (ViewFilter), so
 * the conflict shows whether row security judges the stored row before the writer's expression. DO NOTHING has no such
 * predicate.
 */
export type ConflictResolution =
	| { readonly kind: "nothing" }
	| { readonly kind: "select" | "update"; readonly where: ViewFilter }

/** What a direct writer's prepared statement reads. */
export type PreparedRead =
	| { readonly kind: "view"; readonly role: string; readonly relation: string }
	| { readonly kind: "table"; readonly relation: string }

/** One statement of a direct SQL writer, inside a transaction it began. */
export type DirectStatement =
	| { readonly kind: "set-role"; readonly role: RoleRef }
	| { readonly kind: "reset-role" }
	| { readonly kind: "set-session-authorization"; readonly role: RoleRef }
	| { readonly kind: "set-claims"; readonly setting: ClaimsSetting }
	| {
			readonly kind: "select-view"
			readonly role: string
			readonly relation: string
			readonly filter: ViewFilter
	  }
	| { readonly kind: "select-table"; readonly relation: string; readonly filter: ViewFilter }
	| { readonly kind: "insert"; readonly relation: string; readonly fact: HostFact }
	| { readonly kind: "delete"; readonly relation: string; readonly key: HostFact }
	| {
			readonly kind: "update"
			readonly relation: string
			readonly key: HostFact
			readonly set: HostFact
	  }
	| { readonly kind: "truncate"; readonly relation: string }
	| { readonly kind: "call"; readonly fn: WorldFunction; readonly args: ReadonlyArray<HostValue> }
	| {
			readonly kind: "insert-on-conflict"
			readonly relation: string
			readonly fact: HostFact
			readonly onConflict: ConflictResolution
	  }
	| {
			readonly kind: "merge-delete"
			readonly relation: string
			readonly keys: ReadonlyArray<HostFact>
	  }
	| { readonly kind: "prepare"; readonly name: string; readonly read: PreparedRead }
	| { readonly kind: "execute-prepared"; readonly name: string }

/** A write through a role relation. */
export interface EntryOp {
	readonly relation: string
	readonly kind: "insert" | "delete" | "put"
	readonly facts: ReadonlyArray<HostFact>
}

export type TablePrivilege = "SELECT" | "INSERT" | "UPDATE" | "DELETE" | "TRUNCATE"

/**
 * A trigger the installation defines: an immutable relation's table's immutability guards, of its rows and of a
 * TRUNCATE (physical/ddl/immutable.ts), the only triggers grizzle installs for a base whose every law is native
 * (fin.md §7).
 */
export type TriggerRef = { readonly kind: "immutability-guard"; readonly relation: string }

/**
 * A perturbation standing in the catalog, with the world object it changed (catalog.ts perturbedObject), none where it
 * changed none: read once, against the installation it was made in, since the object outlives what named it there (a
 * whole entry's view, every holder's, stands after the role whose entry named it is dropped), so whether a later
 * migration rewrites it is a question of the object alone.
 */
export interface Tampered {
	readonly perturbation: CatalogPerturbation
	readonly object: string | undefined
}

/**
 * A change to the installed catalog behind grizzle's back. `Db.open` judges what a login can do (memberships, settings,
 * privileges, row security, the database's isolation); `grizzle drift` also judges catalog-only changes (defaults,
 * nullability, indexes, tables, rules, triggers, view and policy definitions).
 */
export type CatalogPerturbation =
	| { readonly kind: "membership-admin"; readonly login: string; readonly role: string }
	| { readonly kind: "membership-inherit"; readonly login: string; readonly role: string }
	| { readonly kind: "membership-revoked"; readonly login: string; readonly role: string }
	| {
			readonly kind: "membership-extra"
			readonly login: string
			readonly inherit: boolean
			readonly set: boolean
			readonly holds: "nothing" | "a-privilege"
	  }
	| { readonly kind: "member-extra"; readonly role: string; readonly set: boolean }
	| {
			readonly kind: "role-attribute"
			readonly role: string
			readonly attribute:
				| "SUPERUSER"
				| "BYPASSRLS"
				| "CREATEROLE"
				| "CREATEDB"
				| "REPLICATION"
				| "LOGIN"
				| "INHERIT"
	  }
	| {
			readonly kind: "role-setting"
			readonly who:
				| { readonly kind: "login"; readonly login: string }
				| { readonly kind: "role"; readonly role: string }
			readonly scope: "own" | "this-database"
			readonly change: "default-reset" | "default-changed" | "extra"
	  }
	| {
			readonly kind: "database-setting"
			readonly change: "isolation-changed" | "owner-setting"
	  }
	| {
			readonly kind: "row-security"
			readonly relation: string
			readonly state: "disabled" | "forced" | "enabled"
	  }
	| {
			readonly kind: "extra-grant"
			readonly role: string
			readonly relation: string
			readonly privilege: TablePrivilege
	  }
	| {
			readonly kind: "grant-revoked"
			readonly role: string
			readonly relation: string
			readonly privilege: TablePrivilege
	  }
	| {
			readonly kind: "extra-column-grant"
			readonly role: string
			readonly relation: string
			readonly field: string
			readonly privilege: "SELECT" | "INSERT" | "UPDATE"
	  }
	| {
			readonly kind: "inherited-grant"
			readonly role: string
			readonly relation: string
			readonly privilege: TablePrivilege
	  }
	| { readonly kind: "public-grant"; readonly relation: string }
	| { readonly kind: "policy-dropped"; readonly role: string; readonly entry: string }
	| { readonly kind: "policy-edited"; readonly role: string; readonly entry: string }
	| { readonly kind: "view-redefined"; readonly role: string; readonly entry: string }
	| { readonly kind: "function-redefined"; readonly fn: WorldFunction }
	| { readonly kind: "search-path-altered"; readonly fn: WorldFunction }
	| { readonly kind: "default-privileges"; readonly privilege: "EXECUTE" | "USAGE" }
	| { readonly kind: "column-default"; readonly relation: string; readonly field: string }
	| { readonly kind: "not-null-dropped"; readonly relation: string; readonly field: string }
	| { readonly kind: "extra-index"; readonly relation: string; readonly field: string }
	| { readonly kind: "extra-table" }
	| { readonly kind: "rewrite-rule"; readonly relation: string }
	| { readonly kind: "trigger-disabled"; readonly trigger: TriggerRef }

/** One key of an order a read asks for: a field of the relation read, ascending or descending. */
export interface OrderKey {
	readonly field: string
	readonly direction: Direction
}

/** A page's order: its keys, first to last, which grizzle completes with a key of the relation (ReadVia `page`). */
export type PageOrder = Arr.NonEmptyReadonlyArray<OrderKey>

/** Where a paged read starts: at the first page, then each after it, or at the last, then each before it. */
export type PageFrom = "first" | "last"

/**
 * How a Db reads a role relation: a program executed, `get` by a key, every page in turn under an order its fields
 * draw (which grizzle completes with a key of the relation, so a tie never splits or repeats a row across pages), a
 * compiled program, the relation with another of the role's relations attached to each row as an array (the child's
 * rows whose field `child` equals the row's `parent`, delivered without that field), or every pair of values of two
 * fields of one domain the relation's rows chain, read by a recursive query over the relation.
 */
export type ReadVia =
	| { readonly kind: "execute" }
	| { readonly kind: "get"; readonly key: HostFact }
	| {
			readonly kind: "page"
			readonly size: number
			readonly order: PageOrder
			readonly from: PageFrom
	  }
	| { readonly kind: "compile" }
	| {
			readonly kind: "attach"
			readonly relation: string
			readonly parent: string
			readonly child: string
	  }
	| { readonly kind: "reach"; readonly from: string; readonly to: string }

/**
 * The snapshot the opening role's login layer is given (DbConfig): the installation's own, an older version's, or
 * another schema's. The layer compares nothing with it and Db.open contacts nothing, so a Db opens on either of the
 * others too, and every one of its calls that sends SQL meets the snapshot guard (docs/operations.md "Deploying").
 */
export type SnapshotRef = "current" | "stale" | "foreign"

/** Where a JavaScript caller hands grizzle a value its types refuse. */
export type WildSite =
	| { readonly kind: "open-role" }
	| { readonly kind: "open-token"; readonly role: string }
	| {
			readonly kind: "session"
			readonly session: number
			readonly call: "read" | "apply"
	  }

/**
 * How a migration reaches the database: applied whole, a run stopped part-way (the runner's session ends after a file
 * commits, leaving the folder pending), or edited by hand.
 */
export type MigrationHow = "complete" | "half-applied" | "hand-edited"

/** One step of the world: the model predicts it, the executor performs it on the real system. */
export type Action =
	| {
			readonly kind: "open-db"
			readonly role: RoleRef
			readonly token: Token
			readonly snapshot: SnapshotRef
	  }
	| {
			readonly kind: "read"
			readonly session: number
			readonly relation: string
			readonly via: ReadVia
	  }
	| {
			readonly kind: "apply"
			readonly session: number
			readonly strata: Arr.NonEmptyReadonlyArray<Arr.NonEmptyReadonlyArray<EntryOp>>
			readonly reads: ReadonlyArray<string>
	  }
	| { readonly kind: "close"; readonly session: number }
	| {
			readonly kind: "direct-begin"
			readonly login: string
			readonly isolation: Isolation
			readonly start: DirectStart
	  }
	| { readonly kind: "direct"; readonly session: number; readonly statement: DirectStatement }
	| {
			readonly kind: "direct-end"
			readonly session: number
			readonly end: "commit" | "rollback"
	  }
	| { readonly kind: "interrupt"; readonly session: number }
	| { readonly kind: "migrate"; readonly to: InstallSpec; readonly how: MigrationHow }
	| { readonly kind: "tamper"; readonly perturbation: CatalogPerturbation }
	| { readonly kind: "drift" }
	| { readonly kind: "wild"; readonly at: WildSite; readonly wild: WildKind }

export type ActionKind = Action["kind"]

/** The SQLSTATEs the README names for direct writers and for the laws; any other is `other`. */
export type SqlState =
	| "42501"
	| "23505"
	| "23503"
	| "23514"
	| "23000"
	| "23P01"
	| "40001"
	| "40P01"
	| "22P02"
	| "22003"
	| "22023"
	| "428C9"
	| "other"

/**
 * What refuses a token (docs/errors-and-concurrency.md "Errors and outcomes"): Db.open's own parse, a token that is no token68, a
 * TokenMalformed, before verify runs; its match to the role, a token where the role reads no context or none where it
 * reads one, a TokenUnmatched, before verify runs too; verify, its refusal or throw a TokenRefused; the payload verify
 * returns, no object, a PayloadRefused; or the claims, a ClaimRefused.
 */
export type TokenRefuser = "malformed" | "unmatched" | "verify" | "payload" | "claims"

/**
 * The stage `Db.open` reports, as grizzle names it, in the order it checks them, all on the host: the role value and
 * the snapshot its login layer was given (`schema`), the token's parse, the role, then the token's verify and claims;
 * at stage token, with what refused it: `token:malformed` a TokenMalformed (a token that is no token68, refused before
 * the role's layer is found and before verify runs), `token:unmatched` a TokenUnmatched (a token the role does not
 * take, refused before verify runs), `token:verify` a TokenRefused, `token:payload` a PayloadRefused
 * (a payload that is no object, whatever contexts the role reads), `token:claims` a ClaimRefused (a
 * payload that does not decode through the role's contexts). Db.open contacts nothing, so no stage judges the database.
 */
export type ModelOpenStage = "role" | "schema" | `token:${TokenRefuser}`

/** Why a migration was refused before it changed anything: a committed file its offline parse refused, a hand-edited
 * file, a ledger out of step, or drift after it. */
export type MigrationRefusal = "input" | "edited" | "ledger" | "order" | "credentials" | "drift"

/** Why a Db's call met a catalog its snapshot does not describe: a migration in progress, or one completed past it. */
export type ModelStaleReason = "migrating" | "migrated"

/**
 * Why grizzle refused a call transiently (TransientFailure `reason`): a concurrent transaction's work met it, a deadlock,
 * the shared lock table full of other transactions' locks, a commit that moved a row the call keyed its locks by before it held them (LookupMoved), a commit at a key a put
 * deleted, or a fact committed at a key after an insert's snapshot (UnseenOccupant). Each needs a transaction that
 * overlaps the call and commits or waits while it runs, which no world's one action at a time holds (step.ts dbCall),
 * so the model predicts none of them, and an observed one is unexplained.
 */
type TransientReason =
	| "Deadlock"
	| "LockTableFull"
	| "LookupMoved"
	| "PutTargetConflict"
	| "UnseenOccupant"

/** A read-back: a role relation over the post-change state, and the change's own delta on it. */
export interface ReadBack {
	readonly relation: string
	readonly rows: ReadonlyArray<HostFact>
	readonly delta: {
		readonly inserted: ReadonlyArray<HostFact>
		readonly deleted: ReadonlyArray<HostFact>
	}
}

/** A refusal's witness: the violating facts' keys, shown only to a role holding the witness relation whole. */
export type Witness =
	| { readonly kind: "shown"; readonly keys: ReadonlyArray<HostFact> }
	| { readonly kind: "withheld" }

/**
 * The installed object a refusal names as refusing its law (types/changeset RefusingObject), in the model's words: a
 * constraint on a relation's table, by the relation (`constraint`), which the executor reads back only where the
 * installation's constraint of that name on that table discharges the refused law; any other object, a domain's CHECK,
 * a write statement or a generated column's NOT NULL (`other`); or, in a prediction, an object the model leaves open
 * (`open`), to the path the server takes. The model names the object of a refusal grizzle decides on the host, a
 * same-key conflict among a ChangeSet's facts: the key's constraint on its target's table, which PostgreSQL's refusal of
 * the same write names.
 */
export type RefusedBy =
	| { readonly kind: "constraint"; readonly relation: string }
	| { readonly kind: "other" }
	| { readonly kind: "open" }

/** A read a borrow refusal names (ActionOutcome `borrow-refused`): its role, its relation, and its unit's fields it leaves. */
export interface BorrowRead {
	readonly role: string
	readonly relation: string
	readonly missing: ReadonlyArray<string>
}

/**
 * What one action did, as the model predicts it and the executor observes it. Rows and keys compare as keyed sets, and
 * an observation that repeats one agrees with no prediction.
 */
export type ActionOutcome =
	| { readonly kind: "opened"; readonly session: number; readonly verifyCalls: 0 | 1 }
	| { readonly kind: "open-refused"; readonly stage: ModelOpenStage; readonly verifyCalls: 0 | 1 }
	| { readonly kind: "rows"; readonly rows: ReadonlyArray<HostFact> }
	| {
			readonly kind: "applied"
			readonly outcome: "accepted" | "unchanged"
			readonly reads: ReadonlyArray<ReadBack>
	  }
	| {
			readonly kind: "invariant-rejected"
			readonly law: LawId
			readonly witness: Witness
			readonly by: RefusedBy
	  }
	| {
			readonly kind: "law-refused"
			readonly sqlstate: SqlState
			/**
			 * The laws PostgreSQL's refusal names, by the constraint it reports: observed, every law that constraint serves
			 * (the installation's constraintToLaw); expected, the laws the model finds broken, each among them.
			 */
			readonly laws: Arr.NonEmptyReadonlyArray<LawId>
			readonly witness: Witness
	  }
	| { readonly kind: "encoding-refused" }
	| { readonly kind: "outside-world"; readonly relation: string }
	| { readonly kind: "compile-refused" }
	| {
			/**
			 * A migration to an installation whose writes make reads grizzle cannot borrow, which its compile refuses
			 * (core/errors.ts BorrowRefused) before anything reaches the database, each read by its role and its relation,
			 * with the fields of its unit's key it leaves unheld (`missing`). Expected, every read the model holds at no
			 * lock key (session/writes.ts unborrowedSites), an open relation's missing its unit's field, an immutable one's
			 * none; observed, every fault of every member the refusal names, a `key` fault's missing fields, any other's
			 * none. They agree as sets by role and relation, each relation's missing fields one set (step.ts matched).
			 */
			readonly kind: "borrow-refused"
			readonly reads: Arr.NonEmptyReadonlyArray<BorrowRead>
	  }
	| { readonly kind: "resource-bound" }
	| { readonly kind: "transient"; readonly reason: TransientReason }
	| { readonly kind: "commit-unknown" }
	| { readonly kind: "interrupted" }
	| { readonly kind: "refused"; readonly sqlstate: SqlState }
	| { readonly kind: "migration-refused"; readonly stage: MigrationRefusal }
	| {
			readonly kind: "migration-law-refused"
			/**
			 * A migration stopped at a statement that refused a law of the installation its folder lands: any code of class
			 * 23, under the law's identity, as migrate names the laws it reports (adapter/migrate/apply.ts brokenLaws, or the
			 * identity a check grizzle runs itself raises under), each law by its place in the base (host.ts
			 * judgedSchemaOf): the README names no SQLSTATE a migration's refusal raises, so the law refused is the whole of
			 * it. Observed, the laws the run reported, every law its refusing constraint serves, at least one of them broken;
			 * allowed, every law the folder's data breaks, whichever statement meets its data first.
			 */
			readonly laws: Arr.NonEmptyReadonlyArray<LawId>
	  }
	| {
			/**
			 * A migration stopped at a statement over an object the catalog lacks or already holds, which a change outside
			 * any migration dropped or made (adapter/migrate/errors.ts StatementFailed drifted), its file rolled back and its
			 * report telling the operator the installation may have drifted, with `grizzle drift` to see what changed.
			 */
			readonly kind: "migration-drifted"
	  }
	| { readonly kind: "handle-refused" }
	| { readonly kind: "stale-snapshot"; readonly reason: ModelStaleReason }
	| { readonly kind: "ok" }
	| { readonly kind: "drift"; readonly objects: ReadonlyArray<string> }

/**
 * What only the real system can show and the model never predicts: a hidden value in an error, notice or witness, or
 * the two artifacts of one read disagreeing. Either one is a failed run.
 */
export type Defect =
	| {
			readonly kind: "leak"
			readonly field: "message" | "detail" | "hint" | "where" | "notice" | "witness"
			readonly token: string
	  }
	| { readonly kind: "artifacts-disagree" }

/** What one action did on the real system: an outcome the model can predict, or a defect it never allows. */
export type Observation = ActionOutcome | Defect

/**
 * What the executor reads from a session's connection to check the real system entered the state the model claims. An
 * aborted transaction refuses every statement, so it shows nothing but that it is aborted. `claims` is "" when no claims
 * are set: PostgreSQL spells an unset placeholder and an ended transaction-local setting alike.
 */
export type Probe =
	| { readonly transaction: "aborted" }
	| {
			readonly transaction: "idle" | "in-transaction"
			readonly currentUser: string
			readonly claims: string
	  }

/**
 * The installation a Db's snapshot describes, at its version, with its names and host schema: grizzle judges a call on
 * the host by it, before any SQL, and the call's prologue refuses as `migrated` once the state's version moved past it.
 */
interface Snapshotted {
	readonly version: number
	readonly install: InstallSpec
	readonly names: InstalledNames
	readonly host: HostSchema
}

/**
 * What the snapshot guard of a Db's every transaction holds the ledger to: its snapshot's version (`held`), or a
 * snapshot no migration of the installation lands (`never`: an older version's, another schema's), whose calls the
 * guard always refuses.
 */
export type SnapshotGuard = "held" | "never"

/**
 * Whether PostgreSQL admits every refined claim of a Db's facts where a statement reads it (`admitted`), or refuses one
 * (`refused`): Db.open judges no claim against the database, so a Db opens either way.
 */
type ClaimsJudged = "admitted" | "refused"

/**
 * A Db: its login and role, the facts its claims decode to and whether PostgreSQL admits them, its pooled connection,
 * the snapshot it was opened with and what its guard holds the ledger to.
 */
export interface DbSessionState {
	readonly kind: "db"
	readonly login: string
	readonly role: string
	readonly facts: ContextFacts
	readonly claims: ClaimsJudged
	readonly connection: number
	readonly snapshot: Snapshotted
	readonly guard: SnapshotGuard
}

/**
 * Who a direct writer begins its transaction as and the claims it sets, the README's direct-writer shape in one move:
 * its login or one of its login's roles (SET ROLE), and its claims' entry or none, sent right after BEGIN
 * (startStatements), so the facts inside, outside and hidden from a role's world, and a login's statements under claims
 * it holds, are one statement away.
 */
export interface DirectStart {
	readonly current: DirectSessionState["current"]
	readonly claims: ClaimsStart
}

/** A direct SQL writer inside the one transaction it began: who it acts as, the claims it set, and what it sees. */
export interface DirectSessionState {
	readonly kind: "direct"
	readonly login: string
	readonly current: { readonly kind: "login" } | { readonly kind: "role"; readonly role: string }
	/** The claims it set, and what PostgreSQL reads from them (ClaimsRead), parsed once as the setting entered. */
	readonly claims:
		| { readonly kind: "none" }
		| { readonly kind: "set"; readonly setting: ClaimsSetting; readonly read: ClaimsRead }
	readonly isolation: Isolation
	readonly transaction: "open" | "aborted"
	/** The state the transaction sees: reality when it began, with its own statements applied; COMMIT makes it reality. */
	readonly view: HostState
	/** The reads this session prepared, by name; a direct session lives one transaction, and so do they. */
	readonly prepared: Readonly<Record<string, PreparedRead>>
	/**
	 * Every statement its direct actions sent the transaction, in order (BEGIN's own take on a role and set claims, which
	 * the session's world shows): what a refusal at COMMIT, which judges them, may quote (docs/errors-and-concurrency.md "Errors and outcomes": the
	 * values a statement was given), and what the transaction sends again when it is begun again (drive/index.ts
	 * answered).
	 */
	readonly sent: ReadonlyArray<DirectStatement>
}

/** A session as the model tracks it: a Db, a direct writer, or one closed. */
export type ModelSession =
	| DbSessionState
	| DirectSessionState
	| { readonly kind: "closed"; readonly was: "db" | "direct" }

/** What a pooled connection still carries between transactions: nothing, when grizzle is correct. */
interface ConnectionState {
	readonly login: string
	readonly leftover:
		| { readonly kind: "clean" }
		| { readonly kind: "role"; readonly role: string }
		| { readonly kind: "claims"; readonly text: string }
}

/**
 * Where the schema's ledger stands on the first pending folder: `unfinished` once it holds the folder's row, which the
 * runner records with the folder's first committed file, or, when that first file runs outside a transaction (new enum
 * labels, concurrent indexes), in a transaction of its own before the file's statements; `untouched` while it holds no
 * row of it, a first file that runs in a transaction having failed or been killed before it committed, so the catalog
 * is exactly the installation's. While a folder is unfinished every Db call and every Db.open is refused (docs/operations.md
 * "Deploying").
 */
export type LedgerStanding = "untouched" | "unfinished"

/**
 * The migrations directory: every folder applied, or the last folders installing a drafted version that a run stopped
 * part-way through (at a law statement its data breaks, or by a run that stopped). Each file is its own transaction, so
 * the files before that point stay committed and recorded. The pending folders run oldest first: a later migrate or
 * drift resumes them, landing each whose data holds and stopping at the first that breaks.
 */
type MigrationsState =
	| { readonly kind: "applied" }
	| {
			readonly kind: "pending"
			readonly folders: Arr.NonEmptyReadonlyArray<InstallSpec>
			readonly ledger: LedgerStanding
	  }

/** The whole world as the model sees it. */
/** An entry of a role, by its name, with how the installation's base classes it (model/host.ts classifyEntry). */
export interface ClassedEntry {
	readonly name: string
	readonly entry: EntrySpec
	readonly classified: EntryClass
	/**
	 * A writable query entry's one rule and the index of its supplying occurrence, by which a fact of its target is
	 * judged a member (model/host.ts isMember); undefined for a whole entry and a read-only one.
	 */
	readonly supply: { readonly rule: Rule; readonly supplier: number } | undefined
}

/**
 * A role of the installation as its base classes it, once per installation (model/session/writes.ts installedRoles):
 * each entry classed, and the relations its write list writes through them, in that list's order.
 */
export interface InstalledRole {
	readonly entries: ReadonlyArray<ClassedEntry>
	readonly written: ReadonlyArray<Written>
}

export interface ModelState {
	readonly install: InstallSpec
	readonly names: InstalledNames
	readonly host: HostSchema
	/** Each role of `install`, by its name, as the base classes it: what every call reads its entries and writes by. */
	readonly roles: Readonly<Record<string, InstalledRole>>
	readonly reality: HostState
	readonly sessions: ReadonlyArray<ModelSession>
	readonly connections: ReadonlyArray<ConnectionState>
	readonly tampered: ReadonlyArray<Tampered>
	/**
	 * The installation's version: it advances when a migration to another installation completes, and stays when one
	 * lands the installation it replaces, whose snapshot is the same.
	 */
	readonly version: number
	/**
	 * The version whose migration created each installed login's PostgreSQL role, 0 for the first installation's: a
	 * login a migration drops and a later one creates again is another role (a migration drops a removed login and
	 * declines every rename, so it never carries one over), and a Db opened before holds a connection of no role.
	 */
	readonly loginsCreated: Readonly<Record<string, number>>
	readonly migrations: MigrationsState
}

/** One allowed outcome of an action and the state it leads to; an action may allow several (nature's choices). */
export interface Branch {
	readonly observation: ActionOutcome
	readonly next: ModelState
}

/**
 * What a landed migration's state follows from: the installation it landed, whose names are the compiler's to give, and
 * the state it leads to under them (step.ts settle).
 */
interface Landing {
	readonly install: InstallSpec
	readonly complete: (names: InstalledNames) => ModelState
}

/** One allowed outcome of a migration that lands an installation, the state it leads to awaiting that one's names. */
interface Landed {
	readonly observation: ActionOutcome
	readonly landing: Landing
}

/** One allowed outcome of an action: a branch, or, for a run that lands an installation, a landing awaiting its names. */
export type Allowed = Branch | Landed

/** The invariants every state and every observation must keep. */
export type InvariantName =
	| "laws-hold"
	| "no-hidden-value"
	| "claims-end-with-transaction"
	| "role-ends-with-transaction"
	| "login-isolation"
	| "deleted-means-gone"
	| "least-privilege"

export interface InvariantViolation {
	readonly invariant: InvariantName
	readonly detail: string
}

/** Every kind of invalid input, by name, so a suite can require that each was drawn. */
export type InvalidKind =
	| `token:${TokenWild}`
	| `token:stale:${StaleSource}`
	| `claims:${ClaimsSetting["kind"]}`
	| `role:${Exclude<RoleRef["kind"], "own">}`
	| "fact:law-broken"
	| "fact:outside-world"
	| "fact:hidden-key-collision"
	| "fact:hidden-reference"
	| "fact:deleted-reference"
	| "fact:duplicate-in-input"
	| "fact:domain-refused"
	| "handle:closed-db"
	| "handle:closed-direct"
	| "handle:wrong-kind"
	| "handle:other-role"
	| "handle:other-login"
	| "handle:stale-snapshot"
	| "handle:foreign-snapshot"
	| "handle:stale-db"
	| "handle:refused-read-argument"
	| `handle:wild-${WildKind}`
	| `catalog:${CatalogPerturbation["kind"]}`
	| "migration:half-applied"
	| "migration:hand-edited"
	| "migration:law-over-violating-data"
	| "migration:roster-removal-held"
	| "migration:roster-reorder"
	| "install:unwritable-write"
	| "install:two-writes-one-relation"
	| "install:unborrowable-write"
	| `isolation:${Exclude<Isolation, "read committed">}`
	| "session:interrupted"
	| "session:after-refusal"

/** Whether a fact is in the session's world, visible outside it, or hidden from it. */
export type Membership = "inside" | "outside-visible" | "hidden"

export type ClaimState = "absent" | "matching" | "not-matching" | "malformed"

export type Writer = "db" | "direct-role" | "direct-login"

export type ObjectKind =
	| "view"
	| "barrier-view"
	| "policy"
	| "filter-function"
	| "key-probe"
	| "grant"
	| "revoke"
	| "membership"

/**
 * The closed feature vocabulary of the worlds suites: an operation in a situation with its outcome, a world object and
 * what was shown of it, an invalid input drawn, an invariant checked, the ambient session the case's owner sessions
 * started under, a feature of a name the installation drew from the kernel dictionary, and a base object or a role
 * entry named after a PostgreSQL type; how a read
 * went (its path, the key a page's order is completed by and where it starts, an attachment that nested rows, a
 * recursive read that chained past one step, a range read through a world, a context field of a domain decoded from
 * the token and read); the SQLSTATE a direct writer's read met for a hand-set claim its field's type refuses, by the
 * field's domain; how each read-back stood to the change; the law family a refused write met, the path it took and
 * what its witness showed; and the shape of relation an accepted write through a world changed.
 */
export type WorldFeature =
	| AmbientFeature
	| `name:${IdentifierFeature}`
	| "catalog-type name"
	| `op:${ActionKind}:${Membership}:${ClaimState}:${Writer}:${ActionOutcome["kind"]}`
	| `object:${ObjectKind}:${"hidden-row-absent" | "raise-suppressed" | "conflict-raise-suppressed" | "accepted-inside" | "refused-outside" | "attempt-refused" | "witness-shown" | "witness-withheld"}`
	| `invalid:${InvalidKind}`
	| `invariant:${InvariantName}`
	| `deletion:${"base-gone" | "world-gone"}`
	| `via:${ReadVia["kind"]}`
	| "get:no-key"
	| "get:outside-domain"
	| `page:${PageKey}:${PageFrom}`
	| "attach:nested"
	| "reach:chained"
	| "reach:union-refused"
	| "read:range"
	| `claim:${ClaimDomain}`
	| `claim-refused:${ClaimDomain}:${ClaimRefusal}`
	| `claim-refused-read:${RefinedClaim}:${ClaimReadAt}`
	| "claim-unread:negation"
	| `readback:${ReadBackClass}`
	| `law:${LawFamily}:${LawPath}:${Witness["kind"]}`
	| `write:${WriteShape}:${RelationSpec["mutability"]}:${"entry" | "whole"}:${EntryOp["kind"]}`
	| `strata:${"one" | "union" | "sequence" | "refused-order"}`
	| `form:${WriteForm}:${Membership}`
	| AdditionFeature
	| `migration:${MigrationKind}:${ActionOutcome["kind"]}`
	| `migration-over:${CatalogPerturbation["kind"]}`
	| `connection:${"shared-by-roles" | "after-commit" | "after-unchanged" | "after-invariant-rejected" | "after-outside-world" | "after-compile-refused" | "after-stale-snapshot"}`

/**
 * The key grizzle completes a page's order with, by the relation paged: a key it proves of a role's entry short of its
 * whole heading (a table's primary key, through a whole entry or a query entry that keeps it); or the whole heading, a
 * set's own key.
 */
export type PageKey = "proven-key" | "heading-key"

/**
 * How a read-back's delta stands to the change, by docs/reads-and-writes.md "Writes"' rule (session/apply.ts deltaOf): `untouched`, the
 * change writes nothing the relation's definition reads, so its delta is empty; `written`, the relation is written and
 * the change writes nothing else its definition reads, so its delta is its target's; `beside`, a whole entry over a
 * target the change writes through another entry, whose delta is the target's own; `undetermined`, any other, whose
 * rows moving in or out depend on more than the change, which grizzle refuses when the ChangeSet compiles.
 */
export type ReadBackClass = "untouched" | "written" | "beside" | "undetermined"

/**
 * The family of the law a refusal names (docs/schema.md "Rules"): a key or a no-overlap key (a primary or a candidate one), a
 * row check, a domain's or a pattern's domain CHECK, a containment, or a coverage.
 */
export type LawFamily = "key" | "range-key" | "check" | "domain" | "contained" | "covered"

/**
 * How a refused write reached its law: a Db's ChangeSet writing through a query entry, a partial world, or through whole
 * entries alone; or a direct writer's statement as the role it took on.
 */
export type LawPath = "entry" | "whole" | "direct"

/**
 * A shape of relation a write through a world meets: keyed WITHOUT OVERLAPS (a range in its primary key), or a pure set
 * (every field in its primary key).
 */
export type WriteShape = "range-key" | "pure-set"

/** The domain kinds a context field takes (docs/access.md "Permissions"): never a range. */
type ClaimDomain = Exclude<FieldDomain["kind"], "range">

/**
 * The SQLSTATEs a hand-set claim its field refuses meets where a statement reads it (docs/access.md "Direct SQL access"): no
 * value of its type, an integer past its range, a value its domain, pattern or roster refuses.
 */
export type ClaimRefusal = Extract<SqlState, "22P02" | "22003" | "23514">

/** The domain kinds of a refined claim, the ones whose refusal is 23514: a domain, a pattern and a roster. */
export type RefinedClaim = Extract<ClaimDomain, "domain" | "text" | "handle">

/** Where a statement reads a claim: delivered into an output column, or only in a filter. */
export type ClaimReadAt = "output" | "filter"

/** An applied insertion, by the role relation it goes through: a whole entry or a query entry (docs/reads-and-writes.md "Writes"). */
export type AdditionFeature = `addition:${"whole" | "entry"}`

/**
 * What a migration changes, as its (migration kind, verdict) feature reads it: a roster grown by a handle, a roster
 * losing one (a hole its VALIDATE judges), a roster declared out of its codes' order (D1), a law added, or the
 * installation otherwise.
 */
const MIGRATION_KINDS = [
	"roster-growth",
	"roster-removal",
	"roster-reorder",
	"law-added",
	"install"
] as const

export type MigrationKind = (typeof MIGRATION_KINDS)[number]

/** The weights a run draws its actions with: swarm testing draws a fresh set per run. */
export type ActionWeights = Readonly<Record<ActionKind, number>>

/** Live, stale and wild shares of every drawn input, drawn per run. */
export interface ValidityWeights {
	readonly live: number
	readonly stale: number
	readonly wild: number
}

/** The bounds of the exhaustive box. */
export interface SmallScope {
	readonly relations: number
	readonly rules: number
	readonly contexts: number
	readonly subjects: number
	readonly facts: number
	readonly depth: number
}
