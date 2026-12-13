import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import { utf8Text } from "@bjornpagen/grizzle-text/decode"
import {
	Array as Arr,
	Effect,
	Option,
	Record as Rec,
	Redacted,
	type Scope,
	String as Str
} from "effect"
import { TokenRefused } from "#adapter/errors/failures.ts"
import type { OpenOptions } from "#adapter/types/db.ts"
import type { DbConfigShape, DbConnection, ServedClock, ServedLogin } from "#adapter/types/layer.ts"
import type { Json } from "#compiler/core/canonical.ts"
import { jsonText, trusted, trustedJson } from "#compiler/core/trusted.ts"
import { unclocked, type WriteMode } from "#compiler/ir/desc.ts"
import type { Installation } from "#compiler/physical/install/compile.ts"
import { tokenReadingOf } from "#compiler/plan/runtime.ts"
import { login } from "#compiler/program/workload/login.ts"
import { workload, parseWorkload } from "#compiler/program/workload/value.ts"
import {
	type AnyClosed,
	type AnyContext,
	type AnyDerived,
	type AnyLogin,
	type AnyRelation,
	type AnyRoster,
	type AnySchema,
	type Role,
	role,
	wholeWritesOf
} from "#compiler/public/schema.ts"
import type { ServedRoleForm } from "#compiler/served/forms.ts"
import type { DeclaredContexts, RoleRelations, RoleWrites } from "#compiler/types/schema/world.ts"
import { soleWorldOf } from "#test/support/kernel/naming.ts"
import { clusterPool, loginPassword, type SqlError } from "#test/support/pg.ts"
import { owning } from "#test/support/policy.ts"
import { writesOf } from "#test/support/role-writes.ts"
import type { SubstrateWorld } from "#test/support/substrate/session.ts"
import { Substrate, type TemplateBinding } from "#test/support/substrate/substrate.ts"

/** A schema whose relations are reality's own: what a full role holds whole. */
type Reality = AnySchema & {
	readonly relations: Readonly<Record<string, AnyRelation | AnyClosed | AnyDerived>>
}

/** A relation of a schema no role holds: a closed relation, whose rows are its constants, and a derived relation, which
 * a role reads through the relations its definition reads. */
type Unheld = { readonly kind: "closedRelation" } | { readonly kind: "derived" }

/**
 * The relations of `base` a role can hold: every one but its closed relations, which have no extent in the database,
 * only their constants, and its derived relations, which a role reads through the relations their definitions read.
 */
export const heldRelations = <B extends Reality>(base: B): HeldOf<B> =>
	trusted<HeldOf<B>>(
		Rec.filter(base.relations, (r) => r.kind !== "closedRelation" && r.kind !== "derived")
	)

/**
 * The relations of B a role can hold, by their own names and values: B's relation map but its closed and derived
 * relations, so a map of any relations holds any relation or roster.
 */
type HeldOf<B extends Reality> = {
	readonly [K in keyof B["relations"] as B["relations"][K] extends Unheld ? never : K]: Exclude<
		B["relations"][K],
		Unheld
	>
}

/**
 * What a test opens a world through: a schema's full world, the DbLayer of an installation's login, and the token a
 * test's identity provider issues.
 *
 * A schema's full world is the role `app` holding every relation of the schema whole but its closed and live derived
 * relations, writing every ordinary relation as the schema declares it, inserting into each closed one and changing
 * each open one (wholeWritesOf), and declaring the contexts its claims hold (`contexts`, none for a world no program of
 * which matches a context), in the login `server`, whose workload is the test's programs over the
 * role, each a member a Db of the role runs by its name (`db.workload.<name>`): reality itself, so every program over the
 * schema runs on it. A closed relation has no extent in the database, only its constants, so no role holds it; a roster
 * does, as its code column; a live derived relation's rows are its definition's over the relations the role holds. It is typed by no
 * particular schema (its relations are any relations), so a program over the schema is a program over one of its levels
 * whatever the schema's name. A fixture that needs more than one role states its own.
 *
 * A test token is the JSON text of the payload it stands for, in base64url (tokenText, a token68 as every door reads
 * one), and testVerify, every test layer's verify, decodes it: any other token is a TokenRefused, as a verifier's refusal
 * is. So a test states the claims it opens a Db with by value,
 * and what grizzle decodes from them is grizzle's own, through the role's contexts.
 *
 * The full world of `base` whose login's workload holds `programs` over its role (see the header): `{}` for a world a
 * test only installs, or opens on a path that runs no workload member. The programs may be written over the fixture a
 * test declared rather than over `base`, the fixture rebuilt under its installed name: a level is its content, not its
 * name (program/schema.ts levelSchema), so the workload and the login are the builders workload(...) and login(...)
 * run, beneath the public types' checks, which read a program's schema by name and the programs' names off a type P
 * fullWorld holds as a parameter. The one workload of the login, over its one role, is what login(...) admits.
 */
export const fullWorld = <
	B extends Reality,
	const P extends Readonly<Record<string, unknown>>,
	const C extends ReadonlyArray<AnyContext>
>(
	base: B,
	programs: P,
	contexts: C
) => writingWorld(base, programs, contexts, wholeWritesOf(base))

/**
 * The relations the ChangeSets among `programs` write, as a role's writes (RoleWrites), read off each one's Description as
 * the write compiler judges a role's writes (write/frontend/compile.ts targetOf, refuseNestedOutsideRole, unitBelow):
 * an insert member's relation inserted into, and every member of an ordered family its nesting reaches, at any depth,
 * whose rows travel nested in order under their owner's; a put's or a delete's relation changed, and a delete of a
 * unit's root (a relation that owns a family, a tree's its own, and is no other family's member) every member of a
 * family owned below it, transitively, which its rows take with them; and a write of a family's member, but one nested
 * under its owner's insert or below a unit's root deleted, changes its owner's row at its group, its count, ends and
 * accumulators, so an open owner is changed (program/isolation/borrows.ts ServedWrites; a counted member's insert where
 * the role only inserts into its owner is OutsideRole). A relation changed is in the write list alone, which inserts
 * too. Each program is read as a workload over `base` reads it (program/workload/value.ts), a clocked one its
 * ChangeSet; a read writes nothing.
 */
export const programWrites = (
	base: Reality,
	programs: Readonly<Record<string, unknown>>
): RoleWrites => {
	const owned = owning(base)
	/** Each non-tree family's owner and member; a tree's relation only owns its own family. */
	const families = Arr.flatMap(owned.statements, ({ statement: s }) =>
		s.kind === "family"
			? [{ owner: s.slots.owner, member: s.member.relation, ordered: s.order === "ordered" }]
			: []
	)
	const owners = new Set([
		...Arr.map(families, (f) => f.owner),
		...Arr.flatMap(owned.statements, ({ statement: s }) =>
			s.kind === "tree" ? [s.member.relation] : []
		)
	])
	const members = new Set(Arr.map(families, (f) => f.member))
	/** `from` and every member of a family `follows` admits owned by one reached, transitively. */
	const reached = (
		from: string,
		follows: (f: (typeof families)[number]) => boolean
	): ReadonlyArray<string> => {
		const out = [from]
		for (const owner of out) {
			for (const f of families) {
				if (f.owner === owner && follows(f) && !out.includes(f.member)) {
					out.push(f.member)
				}
			}
		}
		return out
	}
	const described = defined(parseWorkload(workload(base, programs)), "the programs' workload")
	const written = Arr.flatMap(Rec.values(described.desc.programs), (program) => {
		const of = unclocked(program)
		return of.kind === "changeSet" ? Arr.flatMap(of.changeSet.strata, (s) => s.members) : []
	})
	/** The open owners of the families `member` is a member of, whose rows a write of it updates at its group. */
	const open = new Set(
		Arr.flatMap(owned.statements, ({ statement: s }) => (s.kind === "mutable" ? [s.relation] : []))
	)
	const updatedOwners = (member: string): ReadonlyArray<string> =>
		Arr.flatMap(families, (f) => (f.member === member && open.has(f.owner) ? [f.owner] : []))
	return listsOf(
		Arr.flatMap(written, (m) => (m.op === "insert" ? reached(m.relation, (f) => f.ordered) : [])),
		Arr.flatMap(written, (m) => {
			switch (m.op) {
				case "insert":
					return updatedOwners(m.relation)
				case "put":
				case "update":
					return [m.relation, ...updatedOwners(m.relation)]
				case "delete":
					return owners.has(m.relation) && !members.has(m.relation)
						? reached(m.relation, () => true)
						: [m.relation, ...updatedOwners(m.relation)]
			}
		})
	)
}

/** A role's writes of the relations it inserts into and changes: each once, in code point order, a relation changed
 * written by `write` alone, which inserts too. */
const listsOf = (insert: Iterable<string>, write: Iterable<string>): RoleWrites => {
	const changed = new Set(write)
	return writesOf(
		Arr.sort(
			Arr.filter(Arr.dedupe(Arr.fromIterable(insert)), (r) => !changed.has(r)),
			Str.Order
		),
		Arr.sort(Arr.fromIterable(changed), Str.Order)
	)
}

/** The names `writes` takes to `mode`. */
const namesUnder = (writes: RoleWrites, mode: WriteMode): ReadonlyArray<string> =>
	Arr.flatMap(Rec.toEntries(writes), ([name, m]) => (m === mode ? [name] : []))

/** Two roles' writes as one role's (listsOf). */
export const mergedWrites = (a: RoleWrites, b: RoleWrites): RoleWrites =>
	listsOf(
		[...namesUnder(a, "insert"), ...namesUnder(b, "insert")],
		[...namesUnder(a, "write"), ...namesUnder(b, "write")]
	)

/**
 * The world of `base` fullWorld is, but its role writing only `writes`, the relations it inserts into (`insert`) and
 * changes (`write`): a world whose programs read a relation no role writes, which its test loads as the owner, so
 * that read changes under no call (seals.ts ReadSeal `unwritten`) where a role writing it would race the read under
 * READ COMMITTED.
 */
export const writingWorld = <
	B extends Reality,
	const P extends Readonly<Record<string, unknown>>,
	const C extends ReadonlyArray<AnyContext>
>(
	base: B,
	programs: P,
	contexts: C,
	writes: RoleWrites
) => {
	/** Built over any relations, which the role builder checks; the role is then typed by B's own relations (HeldOf). */
	const reality: Reality = base
	const relations = trusted<Readonly<Record<string, AnyRelation | AnyRoster | AnyDerived>>>(
		heldRelations(reality)
	)
	const declared: ReadonlyArray<AnyContext> = contexts
	const app = trusted<
		Role<B, "app", RoleRelations<HeldOf<B>>, string, string, DeclaredContexts<C>, C[number]>
	>(role(reality, "app", relations, { writes, contexts: declared, scope: {} }))
	return {
		app,
		server: login(base, "server", [app], {
			connections: 1000,
			sla: { millis: 600_000 },
			workload: [workload(app, programs)]
		})
	}
}
/** The full world of a schema of B's relations whose login's workload holds P, as fullWorld types it. */
export type FullWorld<
	B extends Reality = Reality,
	P extends Readonly<Record<string, unknown>> = Readonly<Record<string, unknown>>,
	C extends ReadonlyArray<AnyContext> = readonly []
> = ReturnType<typeof fullWorld<B, P, C>>

/**
 * The token of a payload's `text`, as every door reads a token (adapter/db/token.ts parseToken, a token68): the text's
 * UTF-8 bytes in base64url (RFC 4648 section 5), as a JWT's segments are, so Db.open and an HTTP call accept it alike.
 */
export const tokenText = (text: string): string =>
	Buffer.from(utf8.encode(text)).toString("base64url")

/**
 * The bytes a base64url text spells (RFC 4648 section 5, unpadded), or none for a text that is no canonical base64url:
 * the platform's decoding, which skips what it cannot read, held to the text its bytes encode back to.
 */
const base64urlBytes = (text: string): Uint8Array | undefined => {
	const bytes = Buffer.from(text, "base64url")
	return bytes.toString("base64url") === text ? bytes : undefined
}

/** The token of `payload`: its JSON text, as a token (tokenText). */
export const tokenOf = (payload: Json): string => tokenText(jsonText(payload))

const utf8 = new TextEncoder()

/**
 * Every test layer's verify: the payload the JSON text a token spells holds (tokenText), or a TokenRefused for a token
 * that spells no UTF-8 text or a text that holds no JSON as written. Its bytes are read as the UTF-8 they are
 * (grizzle-text utf8.ts), so a byte order mark before the JSON, which JSON.parse refuses, is no JSON.
 */
export const testVerify = (token: string): Effect.Effect<unknown, TokenRefused> => {
	const bytes = base64urlBytes(token)
	if (bytes === undefined) {
		return Effect.fail(new TokenRefused({ cause: "the token spells no base64url text" }))
	}
	const text = utf8Text(bytes)
	return text === undefined
		? Effect.fail(new TokenRefused({ cause: "the token spells no UTF-8 text" }))
		: Effect.try({
				try: () => trustedJson<unknown>(text),
				catch: (cause) => new TokenRefused({ cause })
			})
}

/** The served role `role` of `login`'s file: a role the file holds no form of is a defect of the test. */
const roleForm = (login: ServedLogin<AnyLogin, "transaction">, role: string): ServedRoleForm =>
	defined(
		Arr.findFirst(login.file.roles, (r) => r.name === role).pipe(Option.getOrUndefined),
		`the served role ${role} of login ${login.name}`
	)

/**
 * The options a Db of `role` of `login` opens with, as an application opening that role passes them: `token` where the
 * role reads a token's context, none where it reads none (plan/runtime.ts tokenReadingOf, the reading Db.open matches
 * them to). The role's own type decides them in an application; a test over any role reads them off its served form,
 * which DbLayer.make loaded. A role that declares an attested context opens with the facts its server states, which a
 * test of it states itself, so it is no role of this helper's.
 */
export const openingFor = <R>(
	login: ServedLogin<AnyLogin, "transaction">,
	role: string,
	token: string
): OpenOptions<R> => {
	const form = roleForm(login, role)
	if (Arr.some(form.contexts, (context) => context.source.kind === "attested")) {
		throw new Error(
			`role ${role} declares an attested context: its test states the facts its server attests`
		)
	}
	return trusted<OpenOptions<R>>(tokenReadingOf(form.contexts).kind === "token" ? { token } : {})
}

/**
 * The DbConfig of `login` over `connection`, as an application serving it states it: the connection, the test pool over
 * the login (clusterPool), the login and,
 * where a role of the login reads a token's context (plan/runtime.ts tokenReadingOf), testVerify, which DbLayer.make
 * holds the config to (types/layer.ts DbConfigShape). The login's own type decides the verify in an application; a
 * test over any login reads it off the served file.
 */
export const servedConfigOf = <L, C extends ServedClock>(
	connection: DbConnection,
	login: ServedLogin<L, C>
): DbConfigShape<L> & { readonly login: ServedLogin<L, C> } =>
	trusted<DbConfigShape<L> & { readonly login: ServedLogin<L, C> }>({
		...connection,
		pool: clusterPool(login),
		login,
		...(Arr.some(login.file.roles, (role) => tokenReadingOf(role.contexts).kind === "token")
			? { verify: testVerify }
			: {})
	})

/**
 * The one world of an installation compiled with oracleOwnedLogin (oracle/install/real.ts), as a direct SQL writer
 * takes it on: the login's credentials and its full role's theory role.
 */
export const oracleWorld = (
	installation: Installation
): Effect.Effect<SubstrateWorld, SqlError, Substrate | Scope.Scope> =>
	Effect.gen(function* () {
		const sole = soleWorldOf(installation)
		const s = yield* Substrate
		return {
			login: yield* s.login(sole.login),
			role: sole.role,
			installation: installation.names.schema
		}
	})

/**
 * oracleWorld of an installation a template's build ran (script-template.ts scriptTemplate), as a case over a clone of
 * it takes it on: the login's password the one the build's allocations derived for it (substrate/templates.ts
 * templatePassword), which every worker derives from the member's owner password.
 */
export const templateOracleWorld = (
	installation: Installation,
	binding: TemplateBinding
): SubstrateWorld => {
	const sole = soleWorldOf(installation)
	return {
		login: {
			role: sole.login,
			password: Redacted.make(loginPassword(binding.cluster, sole.login))
		},
		role: sole.role,
		installation: installation.names.schema
	}
}
